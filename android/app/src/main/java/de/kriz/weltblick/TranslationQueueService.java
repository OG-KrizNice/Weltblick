package de.kriz.weltblick;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.IBinder;
import android.os.PowerManager;
import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

public final class TranslationQueueService extends Service {
    private static final String CHANNEL = "translations";
    private static final int NOTICE = 24;
    private static final Uri ENGINE = Uri.parse("content://de.kriz.sprachassistent.app.weltblick");
    private static final Object LOCK = new Object();
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private boolean draining;
    private static volatile String activeTranslation = "";

    private static android.content.SharedPreferences store(Context context) {
        return context.getSharedPreferences("translation-queue", MODE_PRIVATE);
    }

    private static JSONArray load(Context context) throws Exception {
        return new JSONArray(store(context).getString("jobs", "[]"));
    }

    private static void save(Context context, JSONArray jobs) throws IOException {
        if (!store(context).edit().putString("jobs", jobs.toString()).commit()) {
            throw new IOException("Die Warteschlange konnte nicht gespeichert werden.");
        }
    }

    private static int find(JSONArray jobs, String id) throws Exception {
        for (int i = 0; i < jobs.length(); i++) if (id.equals(jobs.getJSONObject(i).getString("id"))) return i;
        return -1;
    }

    private static boolean active(String status) {
        return status.equals("queued") || status.equals("running") || status.equals("cancelling");
    }

    private static int batteryPercent(Context context) {
        return context.getSystemService(android.os.BatteryManager.class)
            .getIntProperty(android.os.BatteryManager.BATTERY_PROPERTY_CAPACITY);
    }

    private static boolean batteryLow(Context context) {
        int percent = batteryPercent(context);
        return percent >= 0 && percent < 10;
    }

    static JSONObject usage(Context context) throws Exception {
        synchronized (LOCK) {
            JSONArray jobs = load(context);
            int headlines = 0, articles = 0, cancelled = 0, errors = 0, pendingHeadlines = 0, pendingParts = 0;
            int headlineSamples = 0, articleSamples = 0;
            long headlineMillis = 0, articleMillis = 0;
            for (int i = 0; i < jobs.length(); i++) {
                JSONObject job = jobs.getJSONObject(i);
                boolean title = job.optBoolean("titleOnly");
                String status = job.getString("status");
                if ("done".equals(status)) { if (title) headlines++; else articles++; }
                if ("cancelled".equals(status)) cancelled++;
                if ("error".equals(status)) errors++;
                if (active(status)) {
                    if (title) pendingHeadlines++;
                    else pendingParts += job.getJSONArray("parts").length() - job.getJSONArray("output").length();
                }
                if (title) {
                    headlineSamples += job.optInt("samples");
                    headlineMillis += job.optLong("milliseconds");
                } else {
                    articleSamples += job.optInt("samples");
                    articleMillis += job.optLong("milliseconds");
                }
            }
            return new JSONObject().put("battery", batteryPercent(context)).put("paused", batteryLow(context))
                .put("activeTranslation", activeTranslation)
                .put("headlines", headlines).put("articles", articles).put("cancelled", cancelled).put("errors", errors)
                .put("pendingHeadlines", pendingHeadlines).put("pendingParts", pendingParts)
                .put("headlineSamples", headlineSamples).put("headlineMillis", headlineMillis)
                .put("articleSamples", articleSamples).put("articleMillis", articleMillis);
        }
    }

    static void enqueueHeadlines(Context context, JSONArray entries) throws Exception {
        if (entries.length() > 2000) throw new IllegalArgumentException("Zu viele Schlagzeilen");
        synchronized (LOCK) {
            JSONArray jobs = load(context);
            java.util.Map<String, JSONObject> existing = new java.util.HashMap<>();
            for (int i = 0; i < jobs.length(); i++) {
                JSONObject job = jobs.getJSONObject(i);
                existing.put(job.getString("id"), job);
            }
            boolean changed = false;
            for (int i = 0; i < entries.length(); i++) {
                JSONObject entry = entries.getJSONObject(i);
                String key = entry.getString("key");
                String title = entry.getString("title");
                if (!key.matches("[a-f0-9]{24}:[a-f0-9]{24}") || title.isBlank() || title.length() > 400) continue;
                String id = "headline:" + key;
                JSONObject job = existing.get(id);
                if (job != null) {
                    if (!"error".equals(job.optString("status"))) continue;
                    job.put("status", "queued").remove("error");
                } else {
                    job = new JSONObject().put("id", id).put("titleOnly", true)
                        .put("parts", new JSONArray().put(title)).put("output", new JSONArray()).put("status", "queued");
                    existing.put(id, job);
                    jobs.put(job);
                }
                changed = true;
            }
            if (changed) save(context, jobs);
        }
    }

    static JSONArray headlineResults(Context context, long since) throws Exception {
        synchronized (LOCK) {
            JSONArray jobs = load(context);
            JSONArray results = new JSONArray();
            for (int i = 0; i < jobs.length(); i++) {
                JSONObject job = jobs.getJSONObject(i);
                if (job.optBoolean("titleOnly") && "done".equals(job.optString("status")) && job.optLong("finishedAt") >= since) {
                    results.put(new JSONObject().put("key", job.getString("id").substring("headline:".length()))
                        .put("title", job.getJSONArray("output").getString(0)).put("finishedAt", job.getLong("finishedAt")));
                }
            }
            return results;
        }
    }

    static JSONArray snapshot(Context context) throws Exception {
        synchronized (LOCK) {
            JSONArray jobs = load(context);
            JSONArray result = new JSONArray();
            for (int i = 0; i < jobs.length(); i++) {
                JSONObject job = jobs.getJSONObject(i);
                if (job.optBoolean("titleOnly")) continue;
                JSONObject item = new JSONObject();
                for (String key : new String[]{"id", "status", "headline", "articleId", "revision", "error"}) {
                    if (job.has(key)) item.put(key, job.get(key));
                }
                int completed = job.getJSONArray("output").length();
                item.put("completed", completed);
                item.put("total", job.has("parts") ? job.getJSONArray("parts").length() : completed);
                item.put("requeue", job.optBoolean("requeue"));
                result.put(item);
            }
            return result;
        }
    }

    static JSONObject result(Context context, String id) throws Exception {
        synchronized (LOCK) {
            JSONArray jobs = load(context);
            int index = find(jobs, id);
            if (index < 0) return null;
            JSONObject job = jobs.getJSONObject(index);
            if (!"done".equals(job.getString("status"))) return null;
            JSONArray output = job.getJSONArray("output");
            StringBuilder body = new StringBuilder();
            for (int i = 1; i < output.length(); i++) {
                if (i > 1) body.append("\n\n");
                body.append(output.getString(i));
            }
            return new JSONObject().put("revision", job.getString("revision")).put("title", output.getString(0))
                .put("basis", "Zugänglicher Artikeltext").put("body", body.toString());
        }
    }

    static void enqueue(Context context, JSONObject request) throws Exception {
        String articleId = request.getString("articleId");
        String revision = request.getString("revision");
        if (!articleId.matches("[a-f0-9]{24}") || !revision.matches("[a-f0-9]{24}")) {
            throw new IllegalArgumentException("Unbekannter Artikel.");
        }
        String id = articleId + ":" + revision;
        JSONArray parts = request.getJSONArray("parts");
        if (parts.length() < 2 || parts.length() > 2000) throw new IllegalArgumentException("Der Artikeltext hat eine ungültige Länge.");
        for (int i = 0; i < parts.length(); i++) {
            if (parts.getString(i).isBlank() || parts.getString(i).length() > 2200) {
                throw new IllegalArgumentException("Ungültiger Textabschnitt.");
            }
        }
        synchronized (LOCK) {
            JSONArray jobs = load(context);
            int index = find(jobs, id);
            if (index >= 0) return;
            jobs.put(new JSONObject().put("id", id).put("articleId", articleId).put("revision", revision)
                .put("headline", request.getString("headline")).put("parts", parts)
                .put("output", new JSONArray()).put("status", "queued"));
            save(context, jobs);
        }
    }

    static void change(Context context, String id, boolean retry) throws Exception {
        synchronized (LOCK) {
            JSONArray jobs = load(context);
            int index = find(jobs, id);
            if (index < 0) return;
            JSONObject job = jobs.getJSONObject(index);
            String status = job.getString("status");
            if (retry && status.equals("cancelling")) {
                job.put("requeue", true);
            } else if (retry && (status.equals("cancelled") || status.equals("error"))) {
                jobs.remove(index);
                job.put("status", "queued").remove("error");
                jobs.put(job);
            } else if (!retry && (status.equals("queued") || status.equals("running") || status.equals("cancelling"))) {
                job.put("status", status.equals("queued") ? "cancelled" : "cancelling").remove("requeue");
            }
            save(context, jobs);
        }
    }

    static void startIfNeeded(Context context) throws Exception {
        synchronized (LOCK) {
            JSONArray jobs = load(context);
            for (int i = 0; i < jobs.length(); i++) {
                if (active(jobs.getJSONObject(i).getString("status"))) {
                    context.startForegroundService(new Intent(context, TranslationQueueService.class));
                    return;
                }
            }
        }
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public void onCreate() {
        super.onCreate();
        getSystemService(NotificationManager.class).createNotificationChannel(
            new NotificationChannel(CHANNEL, "Übersetzungswarteschlange", NotificationManager.IMPORTANCE_LOW));
    }

    private Notification notification(String status) {
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return new Notification.Builder(this, CHANNEL).setSmallIcon(android.R.drawable.stat_notify_sync)
            .setContentTitle("Weltblick · Übersetzungen").setContentText(status).setOngoing(true)
            .setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE)).build();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        startForeground(NOTICE, notification("Warteschlange wird verarbeitet"));
        if (!draining) {
            draining = true;
            worker.execute(this::drain);
        }
        return START_STICKY;
    }

    private JSONObject next() throws Exception {
        synchronized (LOCK) {
            JSONArray jobs = load(this);
            JSONObject headline = null;
            for (int i = 0; i < jobs.length(); i++) {
                JSONObject job = jobs.getJSONObject(i);
                String status = job.getString("status");
                if (status.equals("cancelling")) {
                    finishCancellation(jobs, i, job);
                    save(this, jobs);
                    return next();
                }
                if (status.equals("queued") || status.equals("running")) {
                    if (job.optBoolean("titleOnly")) {
                        if (headline == null) headline = job;
                        continue;
                    }
                    job.put("status", "running");
                    save(this, jobs);
                    return job;
                }
            }
            if (headline != null) {
                headline.put("status", "running");
                save(this, jobs);
            }
            return headline;
        }
    }

    private static void finishCancellation(JSONArray jobs, int index, JSONObject job) throws Exception {
        if (job.optBoolean("requeue")) {
            jobs.remove(index);
            job.put("status", "queued").remove("requeue");
            jobs.put(job);
        } else {
            job.put("status", "cancelled");
        }
    }

    private void update(String id, String answer, String error, long duration) throws Exception {
        synchronized (LOCK) {
            JSONArray jobs = load(this);
            int i = find(jobs, id);
            if (i < 0) return;
            JSONObject job = jobs.getJSONObject(i);
            if ("cancelling".equals(job.getString("status"))) {
                finishCancellation(jobs, i, job);
            } else if (error != null) {
                job.put("status", "error").put("error", error);
            } else {
                JSONArray output = job.getJSONArray("output");
                output.put(answer);
                job.put("samples", job.optInt("samples") + 1);
                job.put("milliseconds", job.optLong("milliseconds") + duration);
                if (output.length() == job.getJSONArray("parts").length()) {
                    job.put("status", "done");
                    if (job.optBoolean("titleOnly")) job.put("finishedAt", System.currentTimeMillis());
                    job.remove("parts");
                }
            }
            save(this, jobs);
        }
    }

    private void drain() {
        PowerManager.WakeLock wake = getSystemService(PowerManager.class)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "weltblick:translations");
        wake.acquire(60 * 60 * 1000L);
        try {
            JSONObject job;
            while ((job = next()) != null) {
                if (batteryLow(this)) {
                    if (wake.isHeld()) wake.release();
                    getSystemService(NotificationManager.class).notify(NOTICE, notification("Pausiert · Akku unter 10 %"));
                    do { Thread.sleep(15000); } while (batteryLow(this));
                    wake.acquire(60 * 60 * 1000L);
                    continue;
                }
                String id = job.getString("id");
                long started = android.os.SystemClock.elapsedRealtime();
                String result = null;
                String error = null;
                try {
                    int part = job.getJSONArray("output").length();
                    JSONArray parts = job.getJSONArray("parts");
                    getSystemService(NotificationManager.class).notify(NOTICE,
                        notification(job.optBoolean("titleOnly") ? "Schlagzeilen werden übersetzt" :
                            "Abschnitt " + (part + 1) + " von " + parts.length()));
                    Bundle args = new Bundle();
                    args.putString("text", parts.getString(part));
                    activeTranslation = job.optBoolean("titleOnly") ? "headline" : "article";
                    Bundle response = getContentResolver().call(ENGINE, "translate", null, args);
                    if (response == null) throw new IOException("Sprachassistent 0.2.7 oder neuer wird benötigt.");
                    if (response.containsKey("error")) throw new IOException(response.getString("error"));
                    result = response.getString("summary");
                    if (result == null || result.isBlank()) throw new IOException("Gemma hat keinen Text geliefert.");
                } catch (IllegalArgumentException | SecurityException unavailable) {
                    error = "Sprachassistent 0.2.7 oder neuer und das Gemma-Modell werden benötigt.";
                } catch (Exception failed) {
                    error = failed.getMessage() == null ? "Übersetzung fehlgeschlagen." : failed.getMessage();
                } finally {
                    activeTranslation = "";
                }
                update(id, result, error, android.os.SystemClock.elapsedRealtime() - started);
            }
        } catch (Exception failure) {
            android.util.Log.e("Weltblick", "Übersetzungswarteschlange", failure);
        } finally {
            if (wake.isHeld()) wake.release();
            new android.os.Handler(getMainLooper()).post(() -> {
                draining = false;
                if (worker.isShutdown()) return;
                try {
                    synchronized (LOCK) {
                        JSONArray jobs = load(this);
                        for (int i = 0; i < jobs.length(); i++) {
                            if (active(jobs.getJSONObject(i).getString("status"))) {
                                draining = true;
                                worker.execute(this::drain);
                                return;
                            }
                        }
                    }
                } catch (Exception ignored) { }
                stopForeground(STOP_FOREGROUND_REMOVE);
                stopSelf();
            });
        }
    }

    @Override public void onDestroy() {
        worker.shutdownNow();
        super.onDestroy();
    }
}
