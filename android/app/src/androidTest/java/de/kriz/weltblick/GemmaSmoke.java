package de.kriz.weltblick;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import org.json.JSONArray;
import org.json.JSONObject;

/** Paired-device smoke test. Both apps must be signed with the paired release certificate. */
public class GemmaSmoke extends Instrumentation {
    private boolean queueTest;

    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        queueTest = arguments != null && "true".equals(arguments.getString("queue"));
        start();
    }

    @Override public void onStart() {
        if (queueTest) {
            runQueueTest();
            return;
        }
        Bundle result = new Bundle();
        try {
            Uri endpoint = Uri.parse("content://de.kriz.sprachassistent.app.weltblick");
            var resolver = getTargetContext().getContentResolver();
            Bundle status = resolver.call(endpoint, "status", null, null);
            if (status == null || !status.getBoolean("ready")) {
                throw new IllegalStateException("Gemma ist auf dem Gerät nicht vollständig installiert.");
            }
            Bundle article = new Bundle();
            article.putString("text", "On Tuesday the city council of Bonn approved a proposal to plant 200 trees in public parks. The city plans to begin planting in November.");
            Bundle response = resolver.call(endpoint, "translate", null, article);
            String summary = response == null ? null : response.getString("summary");
            if (summary == null || !summary.contains("Bonn") || !summary.contains("200") || !summary.toLowerCase(java.util.Locale.ROOT).contains("bäum")) {
                throw new IllegalStateException(response == null ? "Keine Antwort." :
                    response.getString("error", "Die Antwort enthält Ort und Zahl nicht vollständig."));
            }
            result.putString("summary", summary);
            finish(Activity.RESULT_OK, result);
        } catch (Exception error) {
            result.putString("error", error.toString());
            finish(Activity.RESULT_CANCELED, result);
        }
    }

    private JSONObject job(String articleId) throws Exception {
        return new JSONObject().put("articleId", articleId).put("revision", "abcdefabcdefabcdefabcdef")
            .put("headline", "Weltblick Gerätetest")
            .put("parts", new JSONArray().put("Bonn plants 200 trees")
                .put("On Tuesday the city council of Bonn approved a proposal to plant 200 trees in public parks."));
    }

    private JSONObject state(Context context, String id) throws Exception {
        JSONArray jobs = TranslationQueueService.snapshot(context);
        for (int i = 0; i < jobs.length(); i++) {
            JSONObject item = jobs.getJSONObject(i);
            if (item.getString("id").equals(id)) return item;
        }
        throw new IllegalStateException("Testauftrag fehlt.");
    }

    private void runQueueTest() {
        Bundle result = new Bundle();
        Context context = getTargetContext();
        String articleA = "abcabcabcabcabcabcabcabc";
        String articleB = "987987987987987987987987";
        String idA = articleA + ":abcdefabcdefabcdefabcdef";
        String idB = articleB + ":abcdefabcdefabcdefabcdef";
        try {
            startActivitySync(new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            JSONArray initial = TranslationQueueService.snapshot(context);
            for (int i = 0; i < initial.length(); i++) {
                if (java.util.Set.of("queued", "running", "cancelling").contains(initial.getJSONObject(i).getString("status"))) {
                    throw new IllegalStateException("Es laufen bereits Nutzeraufträge.");
                }
            }
            TranslationQueueService.enqueue(context, job(articleA));
            TranslationQueueService.enqueue(context, job(articleB));
            TranslationQueueService.change(context, idA, false);
            if (!"cancelled".equals(state(context, idA).getString("status"))) throw new IllegalStateException("Warteauftrag wurde nicht abgebrochen.");
            TranslationQueueService.change(context, idA, true);
            JSONArray reordered = TranslationQueueService.snapshot(context);
            if (!idA.equals(reordered.getJSONObject(reordered.length() - 1).getString("id"))) {
                throw new IllegalStateException("Auftrag wurde nicht hinten eingereiht.");
            }
            TranslationQueueService.startIfNeeded(context);
            for (int i = 0; i < 100 && !"running".equals(state(context, idB).getString("status")); i++) SystemClock.sleep(50);
            if (!"running".equals(state(context, idB).getString("status"))) throw new IllegalStateException("Kein aktiver Auftrag.");
            TranslationQueueService.change(context, idB, false);
            if (!"cancelling".equals(state(context, idB).getString("status"))) throw new IllegalStateException("Aktiver Auftrag stoppt nicht.");
            getUiAutomation().executeShellCommand("input keyevent KEYCODE_HOME").close();
            for (int i = 0; i < 360; i++) {
                JSONObject a = state(context, idA);
                JSONObject b = state(context, idB);
                if ("error".equals(a.getString("status"))) throw new IllegalStateException(a.optString("error"));
                if ("done".equals(a.getString("status")) && "cancelled".equals(b.getString("status"))) {
                    JSONObject german = TranslationQueueService.result(context, idA);
                    if (german == null || !german.getString("body").contains("200")) throw new IllegalStateException("Übersetzung fehlt.");
                    result.putString("result", "Warteauftrag abgebrochen und hinten eingereiht. Aktiver Auftrag gestoppt. Folgeauftrag wurde im Hintergrund übersetzt.");
                    finish(Activity.RESULT_OK, result);
                    return;
                }
                SystemClock.sleep(500);
            }
            throw new IllegalStateException("Zeitlimit für Hintergrundtest erreicht.");
        } catch (Exception error) {
            result.putString("error", error.toString());
            finish(Activity.RESULT_CANCELED, result);
        } finally {
            try {
                var store = context.getSharedPreferences("translation-queue", Context.MODE_PRIVATE);
                JSONArray all = new JSONArray(store.getString("jobs", "[]"));
                JSONArray keep = new JSONArray();
                for (int i = 0; i < all.length(); i++) {
                    JSONObject item = all.getJSONObject(i);
                    if (!idA.equals(item.getString("id")) && !idB.equals(item.getString("id"))) keep.put(item);
                }
                store.edit().putString("jobs", keep.toString()).commit();
            } catch (Exception ignored) { }
        }
    }
}

