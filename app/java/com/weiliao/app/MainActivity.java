package com.weiliao.app;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.util.Base64;
import android.app.Activity;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

public class MainActivity extends Activity {

    private static final String TAG = "WeiLiao";
    private WebView web;
    private TextView logView;
    private final StringBuilder log = new StringBuilder();

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try {
            buildUi();
        } catch (Throwable t) {
            Log.e(TAG, "init failed", t);
            showFatal(t);
        }
    }

    private void buildUi() {
        // 使用系统状态栏（铺满屏幕、显示真实时间/信号/电量），不遮挡内容
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        getWindow().setBackgroundDrawableResource(android.R.color.black);
        if (Build.VERSION.SDK_INT >= 21) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            getWindow().setStatusBarColor(0xFFF7F7F7);
            getWindow().setNavigationBarColor(0xFFFFFFFF);
        }
        int uiFlags = 0;
        if (Build.VERSION.SDK_INT >= 23) {
            uiFlags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;      // 深色状态栏图标
        }
        if (Build.VERSION.SDK_INT >= 26) {
            uiFlags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;  // 深色导航栏图标
        }
        getWindow().getDecorView().setSystemUiVisibility(uiFlags);

        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);

        // 诊断日志区（默认隐藏，出错时展开，方便用户截图反馈）
        logView = new TextView(this);
        logView.setTextColor(0xFFFFFFFF);
        logView.setBackgroundColor(0xCC000000);
        logView.setTextSize(11);
        logView.setPadding(16, 16, 16, 16);
        logView.setTextIsSelectable(true);
        logView.setVisibility(View.GONE);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.addView(web, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        root.addView(logView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        try {
            s.setAllowFileAccessFromFileURLs(true);
            s.setAllowUniversalAccessFromFileURLs(true);
        } catch (Throwable ignored) {}
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setAllowContentAccess(true);
        s.setLoadsImagesAutomatically(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        try { s.setTextZoom(100); } catch (Throwable ignored) {}
        if (Build.VERSION.SDK_INT >= 21) {
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }
        if (Build.VERSION.SDK_INT >= 19) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                log("页面加载完成: " + url);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (Build.VERSION.SDK_INT >= 23 && error != null) {
                    log("资源加载失败: " + request.getUrl() + " code=" + error.getErrorCode()
                            + " " + error.getDescription());
                }
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                log("渲染进程崩溃，尝试重建 WebView");
                view.postDelayed(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            if (web != null) {
                                web.destroy();
                            }
                        } catch (Throwable ignored) {}
                        buildUi();
                    }
                }, 300);
                return true;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage cm) {
                if (cm != null) {
                    log("JS " + cm.messageLevel() + ": " + cm.message()
                            + " @" + cm.sourceId() + ":" + cm.lineNumber());
                }
                return true;
            }
        });

        web.addJavascriptInterface(new Bridge(this, web), "AndroidBridge");

        log("WebView UA: " + s.getUserAgentString());
        web.loadUrl("file:///android_asset/www/index.html");
        log("已请求加载 index.html");

        // 12 秒还没出页面，就把日志亮出来，便于用户截图
        web.postDelayed(new Runnable() {
            @Override
            public void run() {
                web.evaluateJavascript("(function(){return !!(window.__booted);})()", value -> {
                    if (value != null && value.contains("true")) {
                        logView.setVisibility(View.GONE);
                    } else {
                        log("⚠ 页面 12 秒未完成初始化，以上为诊断信息");
                        logView.setVisibility(View.VISIBLE);
                    }
                });
            }
        }, 12000);
    }

    /* ---------------- 相册选图（头像） ---------------- */

    private String pendingImageReqId;
    private static final int REQ_PICK_IMAGE = 2001;

    public void pickImage(String reqId) {
        pendingImageReqId = reqId;
        try {
            Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
            intent.setType("image/*");
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            startActivityForResult(Intent.createChooser(intent, "选择头像"), REQ_PICK_IMAGE);
        } catch (Throwable t) {
            pendingImageReqId = null;
            emitImageFail(reqId, "无法打开相册");
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_PICK_IMAGE) return;
        final String reqId = pendingImageReqId;
        pendingImageReqId = null;
        if (resultCode != RESULT_OK || data == null || data.getData() == null) {
            emitImageFail(reqId, "没有选择图片");
            return;
        }
        final Uri uri = data.getData();
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    Bitmap bmp = decodeScaled(uri, 512);
                    if (bmp == null) { emitImageFail(reqId, "图片读取失败"); return; }
                    ByteArrayOutputStream bos = new ByteArrayOutputStream();
                    bmp.compress(Bitmap.CompressFormat.JPEG, 88, bos);
                    String b64 = Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP);
                    String dataUrl = "data:image/jpeg;base64," + b64;
                    emitImagePicked(reqId, dataUrl);
                } catch (Throwable t) {
                    Log.w(TAG, "pick image fail", t);
                    emitImageFail(reqId, "图片处理失败");
                }
            }
        }).start();
    }

    private Bitmap decodeScaled(Uri uri, int maxSize) throws Exception {
        InputStream in = getContentResolver().openInputStream(uri);
        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inJustDecodeBounds = true;
        BitmapFactory.decodeStream(in, null, opts);
        if (in != null) in.close();

        int sample = 1;
        int w = opts.outWidth, h = opts.outHeight;
        while (w / sample > maxSize * 2 || h / sample > maxSize * 2) sample *= 2;

        BitmapFactory.Options opts2 = new BitmapFactory.Options();
        opts2.inSampleSize = sample;
        InputStream in2 = getContentResolver().openInputStream(uri);
        Bitmap bmp = BitmapFactory.decodeStream(in2, null, opts2);
        if (in2 != null) in2.close();
        if (bmp == null) return null;

        int bw = bmp.getWidth(), bh = bmp.getHeight();
        float scale = Math.min(1f, (float) maxSize / Math.max(bw, bh));
        if (scale < 1f) {
            Bitmap scaled = Bitmap.createScaledBitmap(bmp,
                    Math.round(bw * scale), Math.round(bh * scale), true);
            if (scaled != bmp) bmp.recycle();
            bmp = scaled;
        }
        return bmp;
    }

    private void emitImagePicked(final String reqId, final String dataUrl) {
        if (reqId == null || web == null) return;
        final String js = "window.__img&&window.__img.picked(" + JSONObject.quote(reqId) + "," + JSONObject.quote(dataUrl) + ")";
        web.post(new Runnable() {
            @Override
            public void run() {
                try { web.evaluateJavascript(js, null); } catch (Throwable ignored) {}
            }
        });
    }

    private void emitImageFail(final String reqId, final String msg) {
        if (reqId == null || web == null) return;
        final String js = "window.__img&&window.__img.fail(" + JSONObject.quote(reqId) + "," + JSONObject.quote(msg) + ")";
        web.post(new Runnable() {
            @Override
            public void run() {
                try { web.evaluateJavascript(js, null); } catch (Throwable ignored) {}
            }
        });
    }

    private void log(String line) {
        Log.i(TAG, line);
        if (log.length() > 6000) log.delete(0, 2000);
        log.append(line).append('\n');
        if (logView != null) {
            logView.post(new Runnable() {
                @Override
                public void run() {
                    logView.setText(log.toString());
                }
            });
        }
    }

    private void showFatal(Throwable t) {
        try {
            ScrollView sv = new ScrollView(this);
            TextView tv = new TextView(this);
            tv.setTextColor(Color.WHITE);
            tv.setBackgroundColor(Color.BLACK);
            tv.setTextSize(12);
            tv.setPadding(24, 60, 24, 24);
            tv.setText("启动失败，请把这段内容截图发给开发者：\n\n"
                    + t.getClass().getName() + "\n" + t.getMessage() + "\n\n"
                    + android.util.Log.getStackTraceString(t));
            tv.setTextIsSelectable(true);
            sv.addView(tv);
            setContentView(sv);
        } catch (Throwable ignored) {
        }
    }

    @Override
    public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript("(window.__UI&&window.__UI.depth)?window.__UI.depth():0", value -> {
            int depth = 0;
            try { depth = Integer.parseInt(value.replace("\"", "").trim()); } catch (Throwable ignored) {}
            if (depth > 0) web.evaluateJavascript("window.__UI.back()", null);
            else finish();
        });
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            try { web.loadUrl("about:blank"); web.destroy(); } catch (Throwable ignored) {}
            web = null;
        }
        super.onDestroy();
    }
}
