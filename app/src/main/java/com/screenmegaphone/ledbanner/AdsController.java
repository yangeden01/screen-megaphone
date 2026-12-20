package com.screenmegaphone.ledbanner;

import android.app.Activity;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.webkit.WebView;
import android.widget.FrameLayout;

import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdListener;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.RequestConfiguration;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;

import java.util.Arrays;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * AdMob 廣告（規則見 CLAUDE.md「廣告規則」）：
 * <ul>
 *   <li>橫幅：放在設定頁內容裡。網頁回報佔位區塊的位置，原生 AdView 疊在那個位置上；
 *       捲動中、被遮住或全螢幕時隱藏並暫停自動更新。</li>
 *   <li>插頁：只在離開全螢幕時判斷。這次全螢幕在前景顯示滿 20 秒才放；上次插頁後 5 分鐘內不放。
 *       在設定頁閒置時預先載入（不在全螢幕中載入，載入廣告很吃效能，會讓跑馬燈卡頓），
 *       離開時沒載好就略過，不讓使用者等。</li>
 *   <li>先經 Google 同意聲明（UMP），可以要求廣告後才初始化 SDK。</li>
 * </ul>
 * debug 版與未填正式 ID 的 release 版一律使用 Google 測試廣告（app/build.gradle）。
 */
final class AdsController {
    private static final String TAG = "ScreenMegaphoneAds";

    static final long MIN_FULLSCREEN_MS = 20_000L;          // 全螢幕至少 20 秒才放插頁
    static final long INTERSTITIAL_COOLDOWN_MS = 5 * 60_000L; // 插頁冷卻 5 分鐘
    private static final long SHOW_DELAY_MS = 800L;         // 離開全螢幕後等畫面穩定再放
    private static final long ROTATION_SETTLE_MS = 700L;    // 轉向後至少等這麼久
    private static final int MAX_SHOW_RETRIES = 5;
    private static final int BANNER_MAX_HEIGHT_DP = 120;
    private static final long PRELOAD_DELAY_MS = 3_000L;      // 回到設定頁後等一下再載入
    private static final long BANNER_RELOAD_DELAY_MS = 1_000L; // 離開全螢幕後再換新尺寸的橫幅
    private static final long INTERSTITIAL_MAX_AGE_MS = 55 * 60_000L; // 插頁載入後 1 小時失效

    private static final String PREFS = "ads";
    private static final String PREF_LAST_INTERSTITIAL = "lastInterstitialAt";

    /**
     * 測試裝置的 AdMob 裝置 ID（Eden 的手機與平板）。從 Play 版 App 開啟時的 logcat 取得
     * （"Use RequestConfiguration.Builder().setTestDeviceIds(...)" 那一行），ID 隨簽章不同。
     * 2026-12-12：S25 與平板 Tab S8+ 已改在 AdMob 後台「設定 › 測試裝置」以廣告 ID 登記（同帳戶共用），
     * 後台登記即會收到測試廣告；這裡的程式端清單是第二道保險，取得 logcat ID 後再補。
     */
    private static final List<String> TEST_DEVICE_IDS = Arrays.asList(
        // "XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX", // Samsung S25（待取得）
        // "XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX", // 平板（待取得）
    );

    private final Activity activity;
    private final FrameLayout root;
    private final WebView webView;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final SharedPreferences prefs;
    private final ConsentInformation consentInformation;
    private final AtomicBoolean sdkInitStarted = new AtomicBoolean(false);

    private boolean sdkReady = false;
    private boolean resumed = false;
    private boolean destroyed = false;

    // 橫幅
    private AdView bannerView;
    private int bannerWidthDp = 0;
    private int pendingBannerWidthDp = 0;
    private boolean bannerLoaded = false;
    private boolean bannerShown = false;

    // 插頁
    private InterstitialAd interstitialAd;
    private boolean interstitialLoading = false;
    private long interstitialLoadedAt = 0;
    private final Runnable preloadRunnable = this::preloadInterstitial;
    private final Runnable bannerReloadRunnable = () -> {
        if (this.pendingBannerWidthDp > 0 && !this.fullscreenActive) loadBanner(this.pendingBannerWidthDp);
    };
    private boolean fullscreenActive = false;
    private boolean skipNextInterstitial = false;
    private long fullscreenAccumMs = 0;
    private long fullscreenSegmentStart = -1;
    private long lastConfigChangeAt = 0;
    private Runnable pendingShow;
    private boolean showingFullScreenAd = false;

    AdsController(Activity activity, FrameLayout root, WebView webView) {
        this.activity = activity;
        this.root = root;
        this.webView = webView;
        this.prefs = activity.getSharedPreferences(PREFS, Activity.MODE_PRIVATE);
        this.consentInformation = UserMessagingPlatform.getConsentInformation(activity);
    }

    // ── 生命週期 ─────────────────────────────────────────────

    /** Activity onCreate 時呼叫：先取得同意聲明，再初始化 SDK */
    void start() {
        ConsentRequestParameters params = new ConsentRequestParameters.Builder().build();
        consentInformation.requestConsentInfoUpdate(activity, params,
            () -> UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity, formError -> {
                if (formError != null) {
                    Log.w(TAG, "Consent form: " + formError.getErrorCode() + " " + formError.getMessage());
                }
                initSdkIfAllowed();
                notifyPrivacyOptions();
            }),
            requestError -> {
                Log.w(TAG, "Consent info update: " + requestError.getErrorCode() + " " + requestError.getMessage());
                initSdkIfAllowed();
                notifyPrivacyOptions();
            });
        // 上次已同意過的話不用等這次更新
        initSdkIfAllowed();
    }

    void onResume() {
        resumed = true;
        if (fullscreenActive && fullscreenSegmentStart < 0) {
            fullscreenSegmentStart = SystemClock.elapsedRealtime();
        }
        if (bannerView != null && bannerShown) bannerView.resume();
        if (!fullscreenActive && !showingFullScreenAd) schedulePreload();
    }

    void onPause() {
        resumed = false;
        handler.removeCallbacks(preloadRunnable);
        accumulateFullscreenTime();
        cancelPendingShow();
        if (bannerView != null) bannerView.pause();
    }

    /** 插頁（或同意聲明以外的全螢幕廣告）正在顯示：LauncherActivity 此時不可呼叫 pauseTimers() */
    boolean isShowingFullScreenAd() {
        return showingFullScreenAd;
    }

    void onConfigurationChanged() {
        lastConfigChangeAt = SystemClock.elapsedRealtime();
    }

    void onDestroy() {
        destroyed = true;
        cancelPendingShow();
        handler.removeCallbacks(preloadRunnable);
        handler.removeCallbacks(bannerReloadRunnable);
        if (bannerView != null) {
            bannerView.destroy();
            bannerView = null;
        }
        interstitialAd = null;
    }

    /** 網頁載入完成後呼叫，把目前狀態補送給網頁 */
    void onPageFinished() {
        notifyPrivacyOptions();
        if (bannerLoaded && bannerView != null && bannerView.getAdSize() != null) {
            dispatchBannerHeight(bannerView.getAdSize().getHeight());
        }
    }

    private void initSdkIfAllowed() {
        if (!consentInformation.canRequestAds() || !sdkInitStarted.compareAndSet(false, true)) return;
        RequestConfiguration config = MobileAds.getRequestConfiguration().toBuilder()
            .setTestDeviceIds(TEST_DEVICE_IDS)
            // 目標對象尚未確認（CLAUDE.md 阻擋條件 4），先限制為 T 級以下的廣告內容
            .setMaxAdContentRating(RequestConfiguration.MAX_AD_CONTENT_RATING_T)
            .build();
        MobileAds.setRequestConfiguration(config);
        new Thread(() -> MobileAds.initialize(activity, status -> handler.post(() -> {
            if (destroyed) return;
            sdkReady = true;
            if (pendingBannerWidthDp > 0 && !fullscreenActive) loadBanner(pendingBannerWidthDp);
            schedulePreload();
        }))).start();
    }

    // ── 網頁呼叫（已切到 UI 執行緒） ─────────────────────────

    void requestBanner(int widthDp) {
        if (widthDp <= 0 || destroyed) return;
        // SDK 還沒好、或在全螢幕中（例如旋轉讓版位寬度改變）：先記下，等回到設定頁再載入，
        // 避免載入廣告搶效能讓跑馬燈卡頓
        if (!sdkReady || fullscreenActive) {
            if (bannerView == null || widthDp != bannerWidthDp) pendingBannerWidthDp = widthDp;
            return;
        }
        if (bannerView != null && widthDp == bannerWidthDp) return;
        loadBanner(widthDp);
    }

    void setBannerSlot(boolean visible, float left, float top, float width, float height) {
        if (bannerView == null) return;
        boolean show = visible && bannerLoaded && !fullscreenActive && resumed;
        if (show) {
            float density = activity.getResources().getDisplayMetrics().density;
            int adWidthPx = bannerView.getAdSize() != null
                ? bannerView.getAdSize().getWidthInPixels(activity) : bannerView.getWidth();
            bannerView.setTranslationX(left * density + Math.max(0f, (width * density - adWidthPx) / 2f));
            bannerView.setTranslationY(top * density);
            if (!bannerShown) {
                bannerView.setVisibility(View.VISIBLE);
                bannerView.resume();
                bannerShown = true;
            }
        } else {
            hideBanner();
        }
    }

    /** 從「日月記得」帶文字進來的這一次，離開全螢幕時不放插頁；之後照原本規則。 */
    void skipNextInterstitial() {
        skipNextInterstitial = true;
        cancelPendingShow();
    }

    void setFullscreenActive(boolean active) {
        if (active == fullscreenActive) return;
        if (active) {
            fullscreenActive = true;
            fullscreenAccumMs = 0;
            fullscreenSegmentStart = resumed ? SystemClock.elapsedRealtime() : -1;
            cancelPendingShow();
            hideBanner();
            // 全螢幕中不載入任何廣告（載入很吃效能，會讓跑馬燈卡頓）
            handler.removeCallbacks(preloadRunnable);
            handler.removeCallbacks(bannerReloadRunnable);
        } else {
            accumulateFullscreenTime();
            fullscreenActive = false;
            boolean skip = skipNextInterstitial;
            skipNextInterstitial = false;
            if (!skip && fullscreenAccumMs >= MIN_FULLSCREEN_MS && cooldownPassed()) {
                scheduleInterstitial(0);
            } else {
                schedulePreload();
            }
            if (pendingBannerWidthDp > 0) handler.postDelayed(bannerReloadRunnable, BANNER_RELOAD_DELAY_MS);
        }
    }

    boolean isPrivacyOptionsRequired() {
        return consentInformation.getPrivacyOptionsRequirementStatus()
            == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;
    }

    void showPrivacyOptions() {
        UserMessagingPlatform.showPrivacyOptionsForm(activity, formError -> {
            if (formError != null) Log.w(TAG, "Privacy options: " + formError.getMessage());
        });
    }

    // ── 橫幅 ─────────────────────────────────────────────

    private void loadBanner(int widthDp) {
        if (bannerView != null) {
            root.removeView(bannerView);
            bannerView.destroy();
        }
        bannerWidthDp = widthDp;
        pendingBannerWidthDp = 0;
        bannerLoaded = false;
        bannerShown = false;

        final AdView view = new AdView(activity);
        view.setAdUnitId(BuildConfig.ADMOB_BANNER_ID);
        view.setAdSize(AdSize.getInlineAdaptiveBannerAdSize(widthDp, BANNER_MAX_HEIGHT_DP));
        view.setVisibility(View.INVISIBLE);
        view.setAdListener(new AdListener() {
            @Override
            public void onAdLoaded() {
                if (view != bannerView) return;
                bannerLoaded = true;
                // 還沒出現在畫面上之前先暫停自動更新，等網頁回報版位可見才恢復
                if (!bannerShown) view.pause();
                AdSize size = view.getAdSize();
                dispatchBannerHeight(size != null ? size.getHeight() : 50);
            }

            @Override
            public void onAdFailedToLoad(LoadAdError error) {
                if (view != bannerView) return;
                Log.w(TAG, "Banner failed: " + error.getCode() + " " + error.getMessage());
                bannerLoaded = false;
                hideBanner();
                dispatchBannerHeight(0);
            }
        });
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT,
            Gravity.TOP | Gravity.START);
        root.addView(view, lp);
        bannerView = view;
        view.loadAd(new AdRequest.Builder().build());
    }

    private void hideBanner() {
        if (bannerView != null && bannerShown) {
            bannerView.setVisibility(View.INVISIBLE);
            bannerView.pause();
            bannerShown = false;
        }
    }

    private void dispatchBannerHeight(int heightDp) {
        evaluate("window.dispatchEvent(new CustomEvent('sm-banner',{detail:{height:" + heightDp + "}}));");
    }

    private void notifyPrivacyOptions() {
        evaluate("window.dispatchEvent(new CustomEvent('sm-privacy',{detail:{required:"
            + isPrivacyOptionsRequired() + "}}));");
    }

    private void evaluate(String js) {
        handler.post(() -> {
            if (!destroyed) webView.evaluateJavascript(js, null);
        });
    }

    // ── 插頁 ─────────────────────────────────────────────

    private void accumulateFullscreenTime() {
        if (fullscreenActive && fullscreenSegmentStart >= 0) {
            fullscreenAccumMs += SystemClock.elapsedRealtime() - fullscreenSegmentStart;
            fullscreenSegmentStart = -1;
        }
    }

    private boolean cooldownPassed() {
        long last = prefs.getLong(PREF_LAST_INTERSTITIAL, 0);
        long elapsed = System.currentTimeMillis() - last;
        // 手機時間被往回調時 elapsed 會是負的，視為已過冷卻
        return last == 0 || elapsed < 0 || elapsed >= INTERSTITIAL_COOLDOWN_MS;
    }

    /** 在設定頁閒置一下後預先載入插頁（全螢幕中不載入） */
    private void schedulePreload() {
        handler.removeCallbacks(preloadRunnable);
        if (!fullscreenActive && !destroyed) handler.postDelayed(preloadRunnable, PRELOAD_DELAY_MS);
    }

    private void preloadInterstitial() {
        if (interstitialAd != null && SystemClock.elapsedRealtime() - interstitialLoadedAt > INTERSTITIAL_MAX_AGE_MS) {
            interstitialAd = null; // 過期的插頁不能放，丟掉重載
        }
        if (!sdkReady || interstitialAd != null || interstitialLoading || destroyed
            || fullscreenActive || !resumed || showingFullScreenAd) return;
        interstitialLoading = true;
        InterstitialAd.load(activity, BuildConfig.ADMOB_INTERSTITIAL_ID, new AdRequest.Builder().build(),
            new InterstitialAdLoadCallback() {
                @Override
                public void onAdLoaded(InterstitialAd ad) {
                    interstitialLoading = false;
                    interstitialAd = ad;
                    interstitialLoadedAt = SystemClock.elapsedRealtime();
                }

                @Override
                public void onAdFailedToLoad(LoadAdError error) {
                    interstitialLoading = false;
                    interstitialAd = null;
                    Log.w(TAG, "Interstitial failed: " + error.getCode() + " " + error.getMessage());
                }
            });
    }

    private void scheduleInterstitial(final int attempt) {
        cancelPendingShow();
        pendingShow = () -> {
            pendingShow = null;
            tryShowInterstitial(attempt);
        };
        handler.postDelayed(pendingShow, SHOW_DELAY_MS);
    }

    private void cancelPendingShow() {
        if (pendingShow != null) {
            handler.removeCallbacks(pendingShow);
            pendingShow = null;
        }
    }

    private void tryShowInterstitial(int attempt) {
        // 又回到全螢幕、App 不在前景、或沒有廣告：這次不放，不讓使用者等
        if (interstitialAd != null && SystemClock.elapsedRealtime() - interstitialLoadedAt > INTERSTITIAL_MAX_AGE_MS) {
            interstitialAd = null;
            schedulePreload();
        }
        if (destroyed || fullscreenActive || !resumed || interstitialAd == null || !cooldownPassed()) return;
        // 剛轉向（例如轉回直向自動離開全螢幕）：等畫面轉完再放
        boolean rotating = SystemClock.elapsedRealtime() - lastConfigChangeAt < ROTATION_SETTLE_MS;
        if (rotating || !activity.hasWindowFocus()) {
            if (attempt < MAX_SHOW_RETRIES) scheduleInterstitial(attempt + 1);
            return;
        }
        InterstitialAd ad = interstitialAd;
        interstitialAd = null;
        ad.setFullScreenContentCallback(new FullScreenContentCallback() {
            @Override
            public void onAdShowedFullScreenContent() {
                prefs.edit().putLong(PREF_LAST_INTERSTITIAL, System.currentTimeMillis()).apply();
            }

            @Override
            public void onAdDismissedFullScreenContent() {
                showingFullScreenAd = false;
                if (activity instanceof LauncherActivity) ((LauncherActivity) activity).restoreImmersive();
                schedulePreload();
            }

            @Override
            public void onAdFailedToShowFullScreenContent(AdError error) {
                showingFullScreenAd = false;
                schedulePreload();
                Log.w(TAG, "Interstitial failed to show: " + error.getCode() + " " + error.getMessage());
            }
        });
        hideBanner();
        showingFullScreenAd = true;
        ad.show(activity);
    }
}
