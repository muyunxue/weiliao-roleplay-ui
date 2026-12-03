package com.weiliao.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Iterator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * JS <-> 原生 桥：
 *  - kvGet/kvSet : 持久化（SharedPreferences）
 *  - aiStream    : OpenAI 兼容接口的流式请求（避开 CORS，可自定义 Header）
 */
public class Bridge {

    private static final String TAG = "WeiliaoBridge";
    private static final String PREFS = "weiliao";

    private final Context ctx;
    private final Activity activity;
    private final WebView webView;
    private final SharedPreferences sp;
    private final ExecutorService pool = Executors.newCachedThreadPool();

    public Bridge(Activity activity, WebView webView) {
        this.activity = activity;
        this.ctx = activity.getApplicationContext();
        this.webView = webView;
        this.sp = this.ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** 打开系统相册选图（结果由 MainActivity 处理并回调 window.__img） */
    @JavascriptInterface
    public void pickImage(String reqId) {
        try {
            if (activity instanceof MainActivity) {
                ((MainActivity) activity).pickImage(reqId);
            }
        } catch (Throwable t) {
            Log.w(TAG, "pickImage fail", t);
        }
    }

    /* ---------------- 键值存储 ---------------- */

    @JavascriptInterface
    public String kvGet(String key) {
        try {
            return sp.getString(key, null);
        } catch (Throwable t) {
            return null;
        }
    }

    @JavascriptInterface
    public void kvSet(String key, String value) {
        try {
            sp.edit().putString(key, value).commit();
        } catch (Throwable t) {
            Log.w(TAG, "kvSet fail", t);
        }
    }

    @JavascriptInterface
    public void kvRemove(String key) {
        sp.edit().remove(key).commit();
    }

    /* ---------------- 剪贴板 ---------------- */

    @JavascriptInterface
    public void copyText(String text) {
        try {
            ClipboardManager cm = (ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) {
                cm.setPrimaryClip(ClipData.newPlainText("weiliao", text == null ? "" : text));
            }
        } catch (Throwable t) {
            Log.w(TAG, "copyText fail", t);
        }
    }

    /** 把 SSE 正文里的若干 data 行拼成完整文本（服务端仍回 SSE 时兜底） */
    private static String fromSseBody(String body) {
        if (body == null) return null;
        StringBuilder sb = new StringBuilder();
        String[] lines = body.split("\r?\n");
        for (int i = 0; i < lines.length; i++) {
            String ln = lines[i].trim();
            if (!ln.startsWith("data:")) continue;
            String data = ln.substring(5).trim();
            if ("[DONE]".equals(data)) continue;
            String d = extractDelta(data);
            if (d != null) sb.append(d);
        }
        return sb.length() == 0 ? null : sb.toString();
    }

    private void emitOnce(final String id, final String text, final String err) {
        if (webView == null) return;
        final String js = (err == null)
                ? "window.__ai&&window.__ai.once(" + JSONObject.quote(id) + "," + JSONObject.quote(text == null ? "" : text) + ")"
                : "window.__ai&&window.__ai.onceErr(" + JSONObject.quote(id) + "," + JSONObject.quote(err) + ")";
        webView.post(new Runnable() {
            @Override
            public void run() {
                try { webView.evaluateJavascript(js, null); } catch (Throwable ignored) {}
            }
        });
    }

    /** 非流式一次性补全（走原生，避免 file:// 页面的 CORS 限制） */
    @JavascriptInterface
    public void aiOnce(final String id, final String url, final String headersJson, final String bodyJson) {
        pool.execute(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection conn = null;
                try {
                    JSONObject headers = new JSONObject(headersJson == null ? "{}" : headersJson);
                    byte[] payload = bodyJson.getBytes("UTF-8");
                    conn = (HttpURLConnection) new URL(url).openConnection();
                    conn.setRequestMethod("POST");
                    conn.setConnectTimeout(30000);
                    conn.setReadTimeout(180000);
                    conn.setDoOutput(true);
                    conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                    java.util.Iterator<String> it = headers.keys();
                    while (it.hasNext()) {
                        String k = it.next();
                        if ("Content-Type".equalsIgnoreCase(k)) continue;
                        if ("Content-Length".equalsIgnoreCase(k)) continue;
                        conn.setRequestProperty(k, headers.optString(k));
                    }
                    java.io.OutputStream os = conn.getOutputStream();
                    os.write(payload);
                    os.flush();
                    os.close();

                    int code = conn.getResponseCode();
                    InputStream is = (code >= 200 && code < 300) ? conn.getInputStream() : conn.getErrorStream();
                    String body = readAll(is);
                    if (code < 200 || code >= 300) {
                        String msg = body == null ? "" : body;
                        if (msg.length() > 300) msg = msg.substring(0, 300);
                        emitOnce(id, null, "HTTP " + code + "：" + msg);
                        return;
                    }
                    String text = extractContent(body);
                    if (text == null || text.trim().isEmpty()) text = fromSseBody(body);
                    emitOnce(id, text == null ? "" : text, null);
                } catch (Throwable t) {
                    Log.w(TAG, "aiOnce fail", t);
                    emitOnce(id, null, String.valueOf(t.getMessage()));
                } finally {
                    if (conn != null) conn.disconnect();
                }
            }
        });
    }

    /* ---------------- 流式 AI 请求 ---------------- */

    @JavascriptInterface
    public void aiStream(final String id, final String url, final String headersJson, final String bodyJson) {
        pool.execute(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection conn = null;
                try {
                    byte[] payload = bodyJson.getBytes("UTF-8");
                    conn = (HttpURLConnection) new URL(url).openConnection();
                    conn.setRequestMethod("POST");
                    conn.setConnectTimeout(20000);
                    conn.setReadTimeout(180000);
                    conn.setDoOutput(true);
                    conn.setUseCaches(false);

                    JSONObject headers = new JSONObject(headersJson == null ? "{}" : headersJson);
                    Iterator<String> it = headers.keys();
                    while (it.hasNext()) {
                        String k = it.next();
                        conn.setRequestProperty(k, headers.optString(k));
                    }

                    OutputStream os = conn.getOutputStream();
                    os.write(payload);
                    os.flush();
                    os.close();

                    int code = conn.getResponseCode();
                    if (code < 200 || code >= 300) {
                        String err = readAll(conn.getErrorStream());
                        emitError(id, "HTTP " + code + (err.isEmpty() ? "" : "：" + cut(err, 300)));
                        return;
                    }

                    String contentType = conn.getContentType();
                    boolean sse = contentType == null || contentType.toLowerCase().contains("event-stream");

                    if (!sse) {
                        String body = readAll(conn.getInputStream());
                        String text = extractContent(body);
                        if (text != null && !text.isEmpty()) emitChunk(id, text);
                        emitFinish(id);
                        return;
                    }

                    BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), "UTF-8"));
                    String line;
                    boolean got = false;
                    int sseCount = 0;
                    while ((line = br.readLine()) != null) {
                        line = line.trim();
                        if (line.isEmpty() || !line.startsWith("data:")) continue;
                        String data = line.substring(5).trim();
                        if (sseCount < 3) {
                            Log.i(TAG, "SSE#" + sseCount + " " + (data.length() > 220 ? data.substring(0, 220) : data));
                            sseCount++;
                        }
                        if ("[DONE]".equals(data)) break;
                        String delta = extractDelta(data);
                        if (delta != null && !delta.isEmpty()) {
                            got = true;
                            emitChunk(id, delta);
                        }
                    }
                    br.close();
                    if (!got) {
                        // 没有增量时，兜底再抛一次错误，便于前端提示
                        Log.w(TAG, "stream finished without any delta");
                    }
                    emitFinish(id);
                } catch (Throwable t) {
                    emitError(id, t.getClass().getSimpleName() + "：" + String.valueOf(t.getMessage()));
                } finally {
                    if (conn != null) conn.disconnect();
                }
            }
        });
    }

    /** 只接受真正的字符串内容；JSON null / 非字符串一律返回 null（关键：不能返回 "null"） */
    private static String stringContent(JSONObject obj) {
        if (obj == null) return null;
        Object v = obj.opt("content");
        if (v == null || v == JSONObject.NULL) return null;
        if (v instanceof String) {
            String s = (String) v;
            if (s.isEmpty()) return null;
            String t = s.trim();
            if ("null".equalsIgnoreCase(t) || "undefined".equalsIgnoreCase(t)) return null;
            return s;
        }
        if (v instanceof JSONArray) {
            // 少数服务商把 content 做成 [{type:"text",text:"..."}] 数组
            StringBuilder sb = new StringBuilder();
            JSONArray arr = (JSONArray) v;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject part = arr.optJSONObject(i);
                if (part == null) continue;
                Object t = part.opt("text");
                if (t instanceof String) sb.append((String) t);
            }
            return sb.length() == 0 ? null : sb.toString();
        }
        return null;
    }

    private static String extractDelta(String jsonLine) {
        try {
            JSONObject o = new JSONObject(jsonLine);
            JSONArray choices = o.optJSONArray("choices");
            if (choices == null || choices.length() == 0) return null;
            JSONObject choice = choices.optJSONObject(0);
            if (choice == null) return null;
            JSONObject delta = choice.optJSONObject("delta");
            if (delta != null) {
                String s = stringContent(delta);
                if (s != null) return s;
            }
            JSONObject msg = choice.optJSONObject("message");
            if (msg != null) return stringContent(msg);
            return null;
        } catch (Throwable t) {
            return null;
        }
    }

    private static String extractContent(String body) {
        try {
            JSONObject o = new JSONObject(body);
            JSONArray choices = o.optJSONArray("choices");
            if (choices == null || choices.length() == 0) return null;
            JSONObject choice = choices.optJSONObject(0);
            if (choice == null) return null;
            String s = stringContent(choice.optJSONObject("message"));
            if (s != null) return s;
            return stringContent(choice.optJSONObject("delta"));
        } catch (Throwable t) {
            return null;
        }
    }

    private static String readAll(InputStream in) {
        if (in == null) return "";
        StringBuilder sb = new StringBuilder();
        BufferedReader br = null;
        try {
            br = new BufferedReader(new InputStreamReader(in, "UTF-8"));
            String l;
            while ((l = br.readLine()) != null) sb.append(l).append('\n');
        } catch (Throwable ignored) {
        } finally {
            try { if (br != null) br.close(); } catch (Throwable ignored) {}
        }
        return sb.toString();
    }

    private static String cut(String s, int n) {
        if (s == null) return "";
        s = s.replace("\n", " ").trim();
        return s.length() <= n ? s : s.substring(0, n) + "…";
    }

    /* ---------------- 回调到 JS ---------------- */

    private void emitChunk(final String id, final String text) {
        final String js = "window.__ai&&window.__ai.chunk(" + JSONObject.quote(id) + "," + JSONObject.quote(text) + ")";
        runJs(js);
    }

    private void emitFinish(final String id) {
        final String js = "window.__ai&&window.__ai.finish(" + JSONObject.quote(id) + ")";
        runJs(js);
    }

    private void emitError(final String id, final String msg) {
        final String js = "window.__ai&&window.__ai.error(" + JSONObject.quote(id) + "," + JSONObject.quote(msg) + ")";
        runJs(js);
    }

    private void runJs(final String js) {
        webView.post(new Runnable() {
            @Override
            public void run() {
                try {
                    if (Build.VERSION.SDK_INT >= 19) webView.evaluateJavascript(js, null);
                    else webView.loadUrl("javascript:" + js);
                } catch (Throwable t) {
                    Log.w(TAG, "runJs fail", t);
                }
            }
        });
    }

    @JavascriptInterface
    public String deviceInfo() {
        try {
            JSONObject o = new JSONObject();
            o.put("model", Build.MODEL);
            o.put("manufacturer", Build.MANUFACTURER);
            o.put("sdk", Build.VERSION.SDK_INT);
            return o.toString();
        } catch (Throwable t) {
            return "{}";
        }
    }
}
