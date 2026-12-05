package de.kriz.weltblick;

import android.app.Activity;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.Settings;
import android.provider.OpenableColumns;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

public final class GitHubUpdate {
    private static final String REPO = "OG-KrizNice/Weltblick";
    private static final String API = "https://api.github.com/repos/" + REPO + "/releases/latest";
    private static final String FILE = "weltblick-update.apk";
    private static final int LIMIT = 30 * 1024 * 1024;
    private static final String MIME = "application/vnd.android.package-archive";
    private final Activity activity;
    private Candidate candidate;
    record Candidate(String version, URI binary, String digest, long size) {}

    GitHubUpdate(Activity activity) { this.activity=activity; }

    private PackageInfo installed() throws Exception {
        return activity.getPackageManager().getPackageInfo(activity.getPackageName(), PackageManager.GET_SIGNING_CERTIFICATES);
    }
    static int compareVersions(String a, String b) {
        String[] x=a.split("\\."), y=b.split("\\.");
        if(x.length!=3 || y.length!=3 || !a.matches("[0-9]{1,6}\\.[0-9]{1,6}\\.[0-9]{1,6}") ||
            !b.matches("[0-9]{1,6}\\.[0-9]{1,6}\\.[0-9]{1,6}")) throw new IllegalArgumentException();
        for(int i=0;i<3;i++){int c=Integer.compare(Integer.parseInt(x[i]),Integer.parseInt(y[i]));if(c!=0)return c;}
        return 0;
    }
    private static boolean allowed(URI uri, boolean asset) {
        String host=uri.getHost();
        return "https".equals(uri.getScheme()) && uri.getPort()==-1 && uri.getUserInfo()==null &&
            (asset ? Set.of("github.com","release-assets.githubusercontent.com","objects.githubusercontent.com").contains(host) :
                "api.github.com".equals(host));
    }
    private static HttpsURLConnection connect(URI initial, boolean asset) throws Exception {
        URI target=initial;
        for(int i=0;i<4;i++){
            if(!allowed(target,asset))throw new SecurityException();
            HttpsURLConnection c=(HttpsURLConnection)new URL(target.toASCIIString()).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(12000);
            c.setReadTimeout(15000);
            c.setRequestProperty("User-Agent","Weltblick-Updater");
            c.setRequestProperty("Accept",asset ? "application/octet-stream" : "application/vnd.github+json");
            int status;
            try {status=c.getResponseCode();} catch(Exception e){c.disconnect();throw e;}
            if(status==200)return c;
            String location=c.getHeaderField("Location");
            c.disconnect();
            if(!asset || status<300 || status>399 || location==null)throw new IllegalStateException();
            target=target.resolve(location);
        }
        throw new SecurityException();
    }
    synchronized JSONObject check() throws Exception {
        candidate=null;
        String old=installed().versionName;
        HttpsURLConnection c=connect(URI.create(API),false);
        JSONObject release;
        try(var stream=c.getInputStream();var out=new ByteArrayOutputStream()){
            byte[] buf=new byte[8192];int n;
            while((n=stream.read(buf))>=0){
                if(out.size()+n>1_000_000)throw new SecurityException();
                out.write(buf,0,n);
            }
            release=new JSONObject(out.toString(StandardCharsets.UTF_8.name()));
        }finally{c.disconnect();}
        String tag=release.getString("tag_name");
        if(release.optBoolean("draft") || release.optBoolean("prerelease") || !tag.startsWith("v"))throw new SecurityException();
        String version=tag.substring(1);
        JSONObject status=new JSONObject().put("installed",old);
        if(compareVersions(version,old)<=0)return status;
        String filename="Weltblick-"+version+"-Android.apk";
        String link="https://github.com/"+REPO+"/releases/download/"+tag+"/"+filename;
        var assets=release.getJSONArray("assets");
        for(int i=0;i<assets.length();i++){
            JSONObject a=assets.getJSONObject(i);
            String digest=a.optString("digest");
            long size=a.optLong("size");
            if(filename.equals(a.optString("name")) && link.equals(a.optString("browser_download_url")) &&
               size>0 && size<=LIMIT && digest.matches("sha256:[a-f0-9]{64}")){
                candidate=new Candidate(version,URI.create(link),digest.substring(7),size);
                return status.put("available",version);
            }
        }
        throw new SecurityException();
    }
    private static Set<String> signers(PackageInfo p) throws Exception {
        if(p.signingInfo==null)throw new SecurityException();
        var values=p.signingInfo.getApkContentsSigners();
        if(values==null || values.length==0)throw new SecurityException();
        Set<String> hashes=new HashSet<>();
        MessageDigest sha=MessageDigest.getInstance("SHA-256");
        for(var signature:values)hashes.add(hex(sha.digest(signature.toByteArray())));
        return hashes;
    }
    static String hex(byte[] bytes) {
        StringBuilder s=new StringBuilder(bytes.length*2);
        for(byte b:bytes)s.append(Character.forDigit((b&255)>>>4,16)).append(Character.forDigit(b&15,16));
        return s.toString();
    }
    synchronized String install(String version) throws Exception {
        Candidate update=candidate;
        if(update==null || !update.version().equals(version))throw new SecurityException();
        if(!activity.getPackageManager().canRequestPackageInstalls()){
            Intent setting=new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+activity.getPackageName()));
            activity.runOnUiThread(() -> { if(!activity.isDestroyed())activity.startActivity(setting); });
            return "permission";
        }
        File partial=File.createTempFile("update-",".apk",activity.getCacheDir());
        try {
            MessageDigest sha=MessageDigest.getInstance("SHA-256");
            HttpsURLConnection c=connect(update.binary(),true);
            long count=0;
            try(var in=c.getInputStream();var out=new FileOutputStream(partial)){
                byte[] buf=new byte[32768];int n;
                while((n=in.read(buf))>=0){
                    count+=n;
                    if(count>LIMIT || count>update.size())throw new SecurityException();
                    out.write(buf,0,n);sha.update(buf,0,n);
                }
            }finally{c.disconnect();}
            if(count!=update.size() || !hex(sha.digest()).equals(update.digest()))throw new SecurityException();
            PackageInfo old=installed();
            PackageInfo fresh=activity.getPackageManager().getPackageArchiveInfo(partial.getAbsolutePath(),PackageManager.GET_SIGNING_CERTIFICATES);
            if(fresh==null || !old.packageName.equals(fresh.packageName) ||
                fresh.getLongVersionCode()<=old.getLongVersionCode() || !update.version().equals(fresh.versionName) ||
                !signers(old).equals(signers(fresh)))throw new SecurityException();
            File verified=new File(activity.getCacheDir(),FILE);
            Files.move(partial.toPath(),verified.toPath(),StandardCopyOption.REPLACE_EXISTING,StandardCopyOption.ATOMIC_MOVE);
            Uri uri=Uri.parse("content://"+activity.getPackageName()+".update/"+FILE);
            Intent installer=new Intent(Intent.ACTION_VIEW).setDataAndType(uri,MIME).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            activity.runOnUiThread(() -> {
                if(!activity.isDestroyed())try {activity.startActivity(installer);}
                catch(android.content.ActivityNotFoundException ignored) { }
            });
            return "opened";
        }finally{if(partial.exists())Files.deleteIfExists(partial.toPath());}
    }

    public static final class VerifiedProvider extends ContentProvider {
        @Override public boolean onCreate(){return true;}
        private File file(Uri uri) {
            if(!("/"+FILE).equals(uri.getPath()) || getContext()==null ||
                !(getContext().getPackageName()+".update").equals(uri.getAuthority()))throw new SecurityException();
            return new File(getContext().getCacheDir(),FILE);
        }
        @Override public String getType(Uri uri){file(uri);return MIME;}
        @Override public ParcelFileDescriptor openFile(Uri uri,String mode) throws FileNotFoundException {
            if(!"r".equals(mode))throw new SecurityException();
            return ParcelFileDescriptor.open(file(uri),ParcelFileDescriptor.MODE_READ_ONLY);
        }
        @Override public Cursor query(Uri uri,String[] projection,String selection,String[] args,String sort) {
            File f=file(uri);
            String[] keys=projection==null?new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE}:projection;
            MatrixCursor c=new MatrixCursor(keys,1);
            Object[] r=Arrays.stream(keys).map(k->OpenableColumns.DISPLAY_NAME.equals(k)?FILE:OpenableColumns.SIZE.equals(k)?f.length():null).toArray();
            c.addRow(r);return c;
        }
        @Override public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
        @Override public int update(Uri u,ContentValues v,String s,String[] a){throw new UnsupportedOperationException();}
        @Override public int delete(Uri u,String s,String[] a){throw new UnsupportedOperationException();}
    }
}
