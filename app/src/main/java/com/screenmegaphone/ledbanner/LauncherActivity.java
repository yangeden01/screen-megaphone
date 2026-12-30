package com.screenmegaphone.ledbanner;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.OrientationEventListener;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;
import androidx.webkit.WebViewAssetLoader;

public class LauncherActivity extends Activity {
    private static final String TAG = "ScreenMegaphone";
    private static final String FEEDBACK_EMAIL = "harrelson.yang@gmail.com";
    private static final java.util.List<String> OWN_APPS = java.util.Arrays.asList(
            "com.bilingo.radio", "com.edenyang.videojot", "com.edenyang.engtools");
    private WebView webView;
    private AdsController ads;

    // 網頁正在全螢幕展示時，返回鍵只離開全螢幕、回到設定頁（SMG-01），不關掉 App
    private boolean webFullscreen = false;

    // 「日月記得」選字後的「LED 展示」：帶文字進來，直接橫向全螢幕。沒有這個 action 就維持原本流程。
    static final String ACTION_SHOW_TEXT = "com.screenmegaphone.ledbanner.action.SHOW_TEXT";
    private static final int SHOW_TEXT_MAX = 500;
    private volatile String pendingShowText = "";
    private boolean showingText = false;
    private View showTextCover;
    private OrientationEventListener uprightListener;
    private final Runnable removeShowTextCover = () -> {
        if (showTextCover != null && showTextCover.getParent() != null) {
            ((ViewGroup) showTextCover.getParent()).removeView(showTextCover);
        }
        showTextCover = null;
    };
    private OnBackInvokedCallback exitFullscreenBackCallback;

    // 設定畫面的淨空區（CSS px = dp），由系統 insets 計算後寫入網頁的 --sm-safe-* 變數
    private int safeTopDp, safeBottomDp, safeLeftDp, safeRightDp;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // 螢幕常亮只在全螢幕舉牌時開啟：由網頁透過 ScreenMegaphoneAndroid.setKeepScreenOn() 控制，
        // 編輯畫面維持系統預設的自動關螢幕，避免耗電。

        // Immersive full-screen display without title bar
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().setFlags(
            WindowManager.LayoutParams.FLAG_FULLSCREEN,
            WindowManager.LayoutParams.FLAG_FULLSCREEN
        );

        // Allow drawing edge-to-edge behind the camera cutout / notch in landscape mode
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }

        hideSystemUI();

        // Use Google official WebViewAssetLoader to safely load local assets via HTTPS virtual domain
        final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
            .build();

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#09090b"));

        // Match parent dimensions completely without borders or padding
        ViewGroup.LayoutParams layoutParams = new ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        );
        webView.setLayoutParams(layoutParams);
        webView.setPadding(0, 0, 0, 0);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        // 網頁經 WebViewAssetLoader 以 https 虛擬網域載入，不需要任何 file:// 或 content:// 存取權限；
        // 全部關閉，避免被 Play 安全掃描標記
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        // 根版面：WebView 滿版，AdMob 橫幅（原生 View）由 AdsController 疊在網頁回報的版位上
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#09090b"));
        root.addView(webView);
        ads = new AdsController(this, root, webView);

        // 給 App 內建網頁用的介面：螢幕常亮（WebView 不支援網頁 Wake Lock API）與廣告
        webView.addJavascriptInterface(new ScreenBridge(), "ScreenMegaphoneAndroid");

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage consoleMessage) {
                Log.d(TAG, "[Console] " + consoleMessage.message() + " (" + consoleMessage.sourceId() + ":" + consoleMessage.lineNumber() + ")");
                return true;
            }
        });

        // App 一律沉浸式滿版（狀態列、導覽列隱藏），設定畫面要自己避開前鏡頭與手勢列
        webView.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                updateSafeInsets(insets);
                return v.onApplyWindowInsets(insets);
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                pushSafeInsetsToWeb();
                if (ads != null) ads.onPageFinished();
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                WebResourceResponse response = assetLoader.shouldInterceptRequest(request.getUrl());
                if (response != null) {
                    return response;
                }
                return super.shouldInterceptRequest(view, request);
            }

            @SuppressWarnings("deprecation")
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, String url) {
                WebResourceResponse response = assetLoader.shouldInterceptRequest(Uri.parse(url));
                if (response != null) {
                    return response;
                }
                return super.shouldInterceptRequest(view, url);
            }

            @Override
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                Log.e(TAG, "WebView error: " + description + " for " + failingUrl);
            }
        });

        // Load virtual https URL served directly from APK assets folder
        // 重建或從最近使用清單回來時，舊的 intent 還在，不可以再展示一次
        boolean fresh = savedInstanceState == null
            && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0;
        boolean withText = fresh && takeShowText(getIntent());
        if (!withText && fresh) withText = showText(WaitingText.take(this));

        webView.loadUrl("https://appassets.androidplatform.net/assets/web/index.html");

        setContentView(root);
        if (withText) coverForShowText();
        ads.start();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (takeShowText(intent)) {
            coverForShowText();
            if (webView != null) webView.evaluateJavascript("window.dispatchEvent(new Event('sm-show-text'));", null);
        }
    }

    /** 記下帶進來的文字並轉成橫向；不是 SHOW_TEXT 或沒有內容時回傳 false。 */
    private boolean takeShowText(Intent intent) {
        if (intent == null || !ACTION_SHOW_TEXT.equals(intent.getAction())) return false;
        return showText(intent.getStringExtra(Intent.EXTRA_TEXT));
    }

    private boolean showText(String text) {
        if (text == null || text.trim().isEmpty()) return false;
        pendingShowText = text.length() > SHOW_TEXT_MAX ? text.substring(0, SHOW_TEXT_MAX) : text;
        showingText = true;
        ads.skipNextInterstitial();
        stopUprightListener();
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        return true;
    }

    /**
     * 離開這一次展示：先回直式，手機拿正後恢復原本「依手機方向旋轉」。
     * 直接恢復的話，手機平放時會停在橫向；仍打橫時網頁又會自動進全螢幕。平板常橫放，直接恢復。
     */
    private void portraitUntilUpright() {
        stopUprightListener();
        if (getResources().getConfiguration().smallestScreenWidthDp >= 600) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR);
            return;
        }
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        uprightListener = new OrientationEventListener(this) {
            @Override
            public void onOrientationChanged(int degrees) {
                if (degrees == ORIENTATION_UNKNOWN || (degrees > 30 && degrees < 330)) return;
                stopUprightListener();
                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR);
            }
        };
        if (uprightListener.canDetectOrientation()) {
            uprightListener.enable();
        } else {
            stopUprightListener();
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR);
        }
    }

    private void stopUprightListener() {
        if (uprightListener != null) uprightListener.disable();
        uprightListener = null;
    }

    /** 全螢幕就緒前用黑畫面蓋住，不露出設定頁與旋轉過程；網頁沒有回應時最多蓋 8 秒。 */
    private void coverForShowText() {
        if (showTextCover == null) {
            showTextCover = new View(this);
            showTextCover.setBackgroundColor(Color.BLACK);
            showTextCover.setClickable(true);
            addContentView(showTextCover, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        }
        showTextCover.removeCallbacks(removeShowTextCover);
        showTextCover.postDelayed(removeShowTextCover, 8000);
    }

    /**
     * 依系統 insets 計算設定畫面上下左右要留的淨空區。
     * Android 11+：狀態列、導覽列（即使目前隱藏）與鏡頭挖孔取最大範圍；
     * Android 9–10：鏡頭挖孔的安全範圍，加上 Android 10 的手勢區；更舊的版本沒有挖孔，不留。
     */
    private void updateSafeInsets(WindowInsets insets) {
        int top = 0, bottom = 0, left = 0, right = 0;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            android.graphics.Insets bars = insets.getInsetsIgnoringVisibility(
                WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            top = bars.top;
            bottom = bars.bottom;
            left = bars.left;
            right = bars.right;
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            android.view.DisplayCutout cutout = insets.getDisplayCutout();
            if (cutout != null) {
                top = cutout.getSafeInsetTop();
                bottom = cutout.getSafeInsetBottom();
                left = cutout.getSafeInsetLeft();
                right = cutout.getSafeInsetRight();
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                bottom = Math.max(bottom, insets.getMandatorySystemGestureInsets().bottom);
            }
        }
        float density = getResources().getDisplayMetrics().density;
        safeTopDp = Math.round(top / density);
        safeBottomDp = Math.round(bottom / density);
        safeLeftDp = Math.round(left / density);
        safeRightDp = Math.round(right / density);
        pushSafeInsetsToWeb();
    }

    private void pushSafeInsetsToWeb() {
        if (webView == null) return;
        String js = "(function(s){"
            + "s.setProperty('--sm-safe-top','" + safeTopDp + "px');"
            + "s.setProperty('--sm-safe-bottom','" + safeBottomDp + "px');"
            + "s.setProperty('--sm-safe-left','" + safeLeftDp + "px');"
            + "s.setProperty('--sm-safe-right','" + safeRightDp + "px');"
            + "})(document.documentElement.style);";
        webView.evaluateJavascript(js, null);
    }

    private class ScreenBridge {
        @JavascriptInterface
        public void setKeepScreenOn(final boolean on) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (on) {
                        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    } else {
                        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    }
                }
            });
        }

        // ── 廣告（規則與計時都在 AdsController；這裡只切到 UI 執行緒） ──

        @JavascriptInterface
        public void setFullscreenActive(final boolean active) {
            runOnUiThread(() -> {
                setWebFullscreen(active);
                if (!active && showingText && pendingShowText.isEmpty()) {
                    showingText = false;
                    portraitUntilUpright();
                }
                ads.setFullscreenActive(active);
            });
        }

        @JavascriptInterface
        public String consumeShowText() {
            String text = pendingShowText;
            pendingShowText = "";
            if (!text.isEmpty()) runOnUiThread(() -> {
                if (showTextCover == null) return;
                showTextCover.removeCallbacks(removeShowTextCover);
                showTextCover.postDelayed(removeShowTextCover, 900);
            });
            return text;
        }

        @JavascriptInterface
        public void requestBanner(final int widthDp) {
            runOnUiThread(() -> ads.requestBanner(widthDp));
        }

        @JavascriptInterface
        public void setBannerSlot(final boolean visible, final float left, final float top,
                                  final float width, final float height) {
            runOnUiThread(() -> ads.setBannerSlot(visible, left, top, width, height));
        }

        @JavascriptInterface
        public boolean isPrivacyOptionsRequired() {
            return ads.isPrivacyOptionsRequired();
        }

        @JavascriptInterface
        public void showPrivacyOptions() {
            runOnUiThread(() -> ads.showPrivacyOptions());
        }

        /** 「相關 App 連結」：打開 App，沒裝就開商店頁。只接受清單內的套件；referrer 不含使用者資料。 */
        @JavascriptInterface
        public void openOwnApp(final String id) {
            if (!OWN_APPS.contains(id)) return;
            runOnUiThread(() -> {
                String page = "details?id=" + id + "&referrer=utm_source%3Dmegaphone%26utm_medium%3Dsettings";
                Intent[] ways = {
                    getPackageManager().getLaunchIntentForPackage(id),
                    new Intent(Intent.ACTION_VIEW, Uri.parse("market://" + page)).setPackage("com.android.vending"),
                    new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/" + page)),
                };
                for (Intent way : ways) {
                    if (way == null) continue;
                    try {
                        startActivity(way);
                        return;
                    } catch (RuntimeException e) {
                        Log.w(TAG, "openOwnApp " + id, e);
                    }
                }
            });
        }

        /** 「意見回饋」：打開郵件 App 並填好內容，寄不寄由使用者決定；沒有郵件 App 就複製信箱。 */
        @JavascriptInterface
        public void openFeedback(final String subject, final String body, final String copied) {
            String mail = "mailto:" + FEEDBACK_EMAIL + "?subject=" + Uri.encode(fillFeedback(subject))
                + "&body=" + Uri.encode(fillFeedback(body));
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_SENDTO, Uri.parse(mail)));
                } catch (RuntimeException e) {
                    getSystemService(ClipboardManager.class)
                        .setPrimaryClip(ClipData.newPlainText(FEEDBACK_EMAIL, FEEDBACK_EMAIL));
                    Toast.makeText(LauncherActivity.this, fillFeedback(copied), Toast.LENGTH_LONG).show();
                }
            });
        }

        private String fillFeedback(String text) {
            return text.replace("{version}", BuildConfig.VERSION_NAME)
                .replace("{phone}", Build.MANUFACTURER + " " + Build.MODEL)
                .replace("{android}", Build.VERSION.RELEASE)
                .replace("{email}", FEEDBACK_EMAIL);
        }
    }

    /** 插頁廣告關閉後恢復沉浸式全螢幕 */
    void restoreImmersive() {
        hideSystemUI();
    }

    @Override
    protected void onPause() {
        // 切到背景時暫停網頁動畫與計時器，避免在背景持續繪圖耗電
        if (webView != null) {
            webView.onPause();
            // pauseTimers() 會暫停「整個 App 所有 WebView」的 JS 計時器，包含 AdMob 插頁廣告自己的 WebView；
            // 插頁顯示時本 Activity 也會進 onPause，若照常暫停，廣告會凍住、按 X 關不掉（2026-12-07 S25 實測）。
            if (ads == null || !ads.isShowingFullScreenAd()) {
                webView.pauseTimers();
            }
        }
        if (ads != null) ads.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.resumeTimers();
            webView.onResume();
        }
        if (ads != null) ads.onResume();
    }

    private void hideSystemUI() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
            View decorView = getWindow().getDecorView();
            decorView.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN
            );
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (ads != null) ads.onConfigurationChanged();
        hideSystemUI();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemUI();
        }
    }

    /**
     * 記下網頁是否在全螢幕。Android 13 以上用 OnBackInvokedCallback 攔返回鍵：
     * targetSdk 36 起預設啟用預測返回，Android 16 以上不再呼叫 onBackPressed。
     */
    private void setWebFullscreen(boolean active) {
        webFullscreen = active;
        if (Build.VERSION.SDK_INT < 33) return;
        OnBackInvokedDispatcher dispatcher = getOnBackInvokedDispatcher();
        if (active && exitFullscreenBackCallback == null) {
            exitFullscreenBackCallback = this::requestExitFullscreen;
            dispatcher.registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, exitFullscreenBackCallback);
        } else if (!active && exitFullscreenBackCallback != null) {
            dispatcher.unregisterOnBackInvokedCallback(exitFullscreenBackCallback);
            exitFullscreenBackCallback = null;
        }
    }

    /** 通知網頁離開全螢幕；網頁照「離開全螢幕」流程處理（插頁廣告規則相同） */
    private void requestExitFullscreen() {
        if (webView != null) {
            webView.evaluateJavascript("window.dispatchEvent(new Event('sm-back'));", null);
        }
    }

    @Override
    public void onBackPressed() {
        if (webFullscreen) {
            requestExitFullscreen();
            return;
        }
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        stopUprightListener();
        if (ads != null) ads.onDestroy();
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }
}
