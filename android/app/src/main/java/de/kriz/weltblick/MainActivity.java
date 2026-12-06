package de.kriz.weltblick;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.graphics.Color;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

public class MainActivity extends Activity {
    private static final String APP_HOST = "weltblick.local";
    private static final Set<String> IMAGE_HOSTS = Set.of("i.guim.co.uk", "media.guim.co.uk",
        "i.cbc.ca", "images.radio-canada.ca", "s.france24.com", "ichef.bbci.co.uk",
        "images.wsj.net", "assets.bwbx.io", "images.ft.com", "cdn.arstechnica.net",
        "a.espncdn.com", "onecms-res.cloudinary.com");
    private static final Set<String> SOURCES = Set.of("theguardian.com", "france24.com", "cbc.ca",
        "ft.com", "bloomberg.com", "wsj.com", "feeds.a.dj.com", "reuters.com",
        "asia.nikkei.com", "scmp.com", "focustaiwan.tw", "bafin.de", "bundeskartellamt.de",
        "ec.europa.eu", "unternehmensregister.de", "bundesanzeiger.de", "insolvenzbekanntmachungen.de", "eqs-news.com",
        "bbc.com", "bbc.co.uk", "bbci.co.uk", "aljazeera.com", "channelnewsasia.com", "africanews.com",
        "agenciabrasil.ebc.com.br", "carbonbrief.org", "sciencedaily.com", "nasa.gov", "arstechnica.com",
        "spectrum.ieee.org", "therobotreport.com", "techcrunch.com", "github.blog", "blog.github.com", "espn.com",
        "tagesschau.de", "deutschlandfunk.de", "mdr.de", "hessenschau.de", "rbb24.de", "ndr.de", "n-tv.de",
        "spiegel.de", "taz.de", "golem.de", "merkur.de", "ruhr24.de");
    private static final Map<String, String> ASSETS = Map.ofEntries(
        Map.entry("/", "android.html"), Map.entry("/style.css", "style.css"), Map.entry("/feed.css", "feed.css"),
        Map.entry("/feed.js", "feed.js"), Map.entry("/android.js", "android.js"), Map.entry("/sources.mjs", "sources.mjs"),
        Map.entry("/app-language.mjs", "app-language.mjs"), Map.entry("/app-update.mjs", "app-update.mjs"), Map.entry("/weltblick.svg", "weltblick.svg"),
        Map.entry("/app-theme.mjs", "app-theme.mjs"), Map.entry("/app-theme.css", "app-theme.css"),
        Map.entry("/canva-themes.mjs", "canva-themes.mjs"),
        Map.entry("/news.mjs", "news.mjs"), Map.entry("/article-window.mjs", "article-window.mjs"), Map.entry("/feed-rules.mjs", "feed-rules.mjs"),
        Map.entry("/article-access.mjs", "article-access.mjs"), Map.entry("/world-sources.mjs", "world-sources.mjs"),
        Map.entry("/german-sources.mjs", "german-sources.mjs"), Map.entry("/dequelle.txt", "dequelle.txt")
    );
    private final ExecutorService work = Executors.newFixedThreadPool(3);
    private WebView web;
    private GitHubUpdate updater;
    private ValueCallback<Uri[]> themeFile;
    private static final int PICK_THEME = 41;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        updater = new GitHubUpdate(this);
        int systemBars = getColor(R.color.system_bars);
        getWindow().setStatusBarColor(systemBars);
        getWindow().setNavigationBarColor(systemBars);
        web = new WebView(this);
        web.setBackgroundColor(systemBars);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    WebChromeClient.FileChooserParams parameters) {
                if(themeFile != null) themeFile.onReceiveValue(null);
                themeFile = callback;
                try {
                    Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    picker.addCategory(Intent.CATEGORY_OPENABLE);
                    picker.setType("application/json");
                    startActivityForResult(picker, PICK_THEME);
                } catch (android.content.ActivityNotFoundException ignored) {
                    themeFile = null;
                    callback.onReceiveValue(null);
                }
                return true;
            }
        });
        web.addJavascriptInterface(new NativeBridge(), "WeltblickNative");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (APP_HOST.equals(uri.getHost()) && "https".equals(uri.getScheme())) return false;
                if (request.isForMainFrame() && "https".equals(uri.getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                    catch (android.content.ActivityNotFoundException ignored) { }
                }
                return true;
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (APP_HOST.equals(url.getHost()) && "/picture".equals(url.getPath())) {
                    try {
                        Download picture = download(url.getQueryParameter("url"), true);
                        return new WebResourceResponse(picture.mime(), null, 200, "OK",
                            Map.of("Cache-Control", "public, max-age=3600", "X-Content-Type-Options", "nosniff"),
                            new java.io.ByteArrayInputStream(picture.bytes()));
                    } catch (Exception ignored) { }
                }
                String file = APP_HOST.equals(url.getHost()) ? ASSETS.get(url.getPath()) : null;
                if (file != null) {
                    try {
                        String type = file.endsWith(".css") ? "text/css" :
                            file.endsWith(".html") ? "text/html" : file.endsWith(".svg") ? "image/svg+xml" :
                            file.endsWith(".txt") ? "text/plain" : "text/javascript";
                        return new WebResourceResponse(type, "utf-8", 200, "OK", Map.of(
                            "Content-Security-Policy", "default-src 'self'; base-uri 'none'; form-action 'none'; frame-src 'none'",
                            "X-Content-Type-Options", "nosniff"), getAssets().open(file));
                    } catch (Exception ignored) { }
                }
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Map.of(),
                    new java.io.ByteArrayInputStream(new byte[0]));
            }
        });
        setContentView(web);
        var bars = getWindow().getInsetsController();
        int lightBars = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS |
            android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
        boolean night = (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK)
            == android.content.res.Configuration.UI_MODE_NIGHT_YES;
        if (bars != null) bars.setSystemBarsAppearance(night ? 0 : lightBars, lightBars);
        web.loadUrl("https://" + APP_HOST + "/");
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == PICK_THEME && themeFile != null) {
            ValueCallback<Uri[]> callback = themeFile;
            themeFile = null;
            Uri file = resultCode == RESULT_OK && data != null ? data.getData() : null;
            callback.onReceiveValue(file == null ? null : new Uri[]{file});
        }
    }

    private boolean allowed(URI uri, boolean picture) {
        String host = uri.getHost();
        return host != null && "https".equals(uri.getScheme()) && uri.getPort() == -1 && uri.getUserInfo() == null &&
            ((picture && IMAGE_HOSTS.contains(host)) ||
             SOURCES.stream().anyMatch(source -> host.equals(source) || host.endsWith("." + source)));
    }

    private record Download(byte[] bytes, String mime) {}

    private Download download(String address, boolean picture) throws Exception {
        URI uri = URI.create(address);
        for (int attempt = 0; attempt < 4; attempt++) {
            if (!allowed(uri, picture)) throw new IllegalArgumentException("Unzulässige Quellenadresse");
            HttpsURLConnection connection = (HttpsURLConnection) uri.toURL().openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(12000);
            connection.setReadTimeout(12000);
            connection.setRequestProperty("User-Agent", "Weltblick/0.1 Android");
            try {
                int status = connection.getResponseCode();
                if (status >= 300 && status < 400) {
                    String target = connection.getHeaderField("Location");
                    if (target == null) throw new java.io.IOException("Ungültige Weiterleitung");
                    uri = uri.resolve(target);
                    continue;
                }
                if (status != 200) throw new java.io.IOException("HTTP " + status);
                String type = connection.getContentType();
                String mime = type == null ? "" : type.split(";", 2)[0].trim().toLowerCase(java.util.Locale.ROOT);
                if (picture && !Set.of("image/jpeg", "image/png", "image/webp", "image/avif").contains(mime)) {
                    throw new java.io.IOException("Unbekanntes Bildformat");
                }
                try (var stream = connection.getInputStream(); var output = new ByteArrayOutputStream()) {
                    byte[] buffer = new byte[8192];
                    int length;
                    while ((length = stream.read(buffer)) != -1) {
                        if (output.size() + length > 3_000_000) throw new java.io.IOException("Antwort zu groß");
                        output.write(buffer, 0, length);
                    }
                    return new Download(output.toByteArray(), mime);
                }
            } finally { connection.disconnect(); }
        }
        throw new java.io.IOException("Zu viele Weiterleitungen");
    }

    @Override protected void onResume() {
        super.onResume();
        try { TranslationQueueService.startIfNeeded(this); }
        catch (Exception ignored) { }
    }

    private void startTranslations() throws Exception {
        TranslationQueueService.startIfNeeded(this);
        if (android.os.Build.VERSION.SDK_INT >= 33 && !getPreferences(MODE_PRIVATE).getBoolean("asked-notifications", false)) {
            runOnUiThread(() -> {
                if (getPreferences(MODE_PRIVATE).getBoolean("asked-notifications", false)) return;
                getPreferences(MODE_PRIVATE).edit().putBoolean("asked-notifications", true).apply();
                requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 3);
            });
        }
    }

    private static boolean hexColor(String value) {
        return value != null && value.matches("#[0-9A-Fa-f]{6}");
    }
    private class NativeBridge {
        @JavascriptInterface public void themeBars(String status, String statusText, String navigation, String navigationText) {
            if (!(hexColor(status) && hexColor(statusText) && hexColor(navigation) && hexColor(navigationText))) return;
            runOnUiThread(() -> {
                if (isDestroyed()) return;
                getWindow().setStatusBarColor(Color.parseColor(status));
                getWindow().setNavigationBarColor(Color.parseColor(navigation));
                var controller = getWindow().getInsetsController();
                int sb = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS;
                int nb = android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                int appearance = (Color.luminance(Color.parseColor(statusText)) < .5f ? sb : 0) |
                    (Color.luminance(Color.parseColor(navigationText)) < .5f ? nb : 0);
                if (controller != null) controller.setSystemBarsAppearance(appearance, sb | nb);
            });
        }

        @JavascriptInterface public void update(String id,String method,String input) {
            if(id==null || !id.matches("u[0-9a-f-]{36}"))return;
            work.execute(() -> {
                JSONObject result = new JSONObject();
                try {
                    switch(method) {
                        case "check" -> result.put("value",updater.check());
                        case "install" -> result.put("value",updater.install(input));
                        default -> throw new IllegalArgumentException();
                    }
                } catch(Exception problem) { try{result.put("error",true);}catch(Exception ignored){} }
                String script="window.weltblickUpdateResult("+JSONObject.quote(id)+","+result+")";
                runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript(script, null); });
            });
        }
        @JavascriptInterface public String hash(String value) {
            try {
                byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
                StringBuilder hash = new StringBuilder();
                for (byte b : digest) hash.append(String.format(java.util.Locale.ROOT, "%02x", b & 0xff));
                return hash.toString();
            } catch (Exception error) { throw new IllegalStateException(error); }
        }

        @JavascriptInterface public void request(int id, String method, String input) {
            work.execute(() -> {
                JSONObject result = new JSONObject();
                try {
                    switch (method) {
                        case "download" -> result.put("value", new String(download(input, false).bytes(), StandardCharsets.UTF_8));
                        case "headlines-enqueue" -> {
                            TranslationQueueService.enqueueHeadlines(MainActivity.this, new org.json.JSONArray(input));
                            startTranslations();
                        }
                        case "headlines-results" -> result.put("value", TranslationQueueService.headlineResults(MainActivity.this, Long.parseLong(input)));
                        case "usage" -> result.put("value", TranslationQueueService.usage(MainActivity.this));
                        case "queue" -> result.put("value", TranslationQueueService.snapshot(MainActivity.this));
                        case "result" -> result.put("value", TranslationQueueService.result(MainActivity.this, input));
                        case "enqueue" -> {
                            TranslationQueueService.enqueue(MainActivity.this, new JSONObject(input));
                            startTranslations();
                        }
                        case "cancel" -> TranslationQueueService.change(MainActivity.this, input, false);
                        case "retry" -> {
                            TranslationQueueService.change(MainActivity.this, input, true);
                            startTranslations();
                        }
                        default -> throw new IllegalArgumentException("Unbekannte Anfrage");
                    }
                } catch (Exception error) {
                    try { result.put("error", error.getMessage() == null ? "Anfrage fehlgeschlagen." : error.getMessage()); }
                    catch (Exception ignored) { }
                }
                String script = "window.weltblickNativeResult(" + id + "," + result + ")";
                runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript(script, null); });
            });
        }
    }

    @Override protected void onDestroy() {
        if(themeFile != null) { themeFile.onReceiveValue(null); themeFile = null; }
        work.shutdownNow();
        web.destroy();
        super.onDestroy();
    }
}
