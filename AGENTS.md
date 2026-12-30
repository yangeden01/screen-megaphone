# AGENTS.md — 螢幕大聲公（Screen Megaphone）

> **本檔是 Claude Code 與 Codex 共用的專案說明正本。** `CLAUDE.md` 只引用本檔，不另寫內容；要改規則一律改這裡。文中「Claude Code 維護」泛指兩者。分工：Claude 負責產品決策、視覺與動畫方向、UX 判斷；Codex 負責實作、調參、測試、debug、封測紀錄（見全域 `~/.codex/AGENTS.md` 的任務分流）。兩者不同時修改同一批檔案。

> **目前現況與待做**：Notion 工程筆記 › App 現況 › [螢幕大聲公 - LED 跑馬燈應援](https://www.notion.so/42f0442df2d881539dc4dc6292bdb9e3)（所有入口共用，負責顧問小架）。開工前先讀；完成會改變 App 狀態的工作（合併、發版、送審、審核結果、封測人數、AdMob 狀態）後，照「App 現況｜維護規則」更新該頁。程式與固定決定仍以本檔為準。

依 GitHub `yangeden01/screen-megaphone` 的程式碼與提交紀錄整理，日期 2026-11-21。`main` 為 `c527870`（v1.0.2 / versionCode 3）；2026-11-21 起由 Claude Code 維護。

Play 正式版：**20 (1.0.14)**，2026-12-29 送審 100%，2026-12-30 查公開商店頁已上架（控管型發布關閉，審過自動上架）。**21 (1.0.15)** 於 2026-12-30 發布到內部測試軌，同日送審正式版 100%（審過自動公開）。更早 **19 (1.0.13)** 於 2026-12-25 公開。前一版 **18 (1.0.12)** 於 2026-12-15 送審、分階段推出 20%，為第一個含 AdMob 廣告的正式版；同次送審含資料安全性、廣告 ID 聲明、十語商店文案，並停用只剩舊版 3 (1.0.2) 的封閉測試 Alpha 軌（該版沒有 AD_ID 權限，會讓 Play 擋下廣告 ID 聲明）。15 (1.0.9) 於 2026-11-24 全面推出（無廣告）。14 (1.0.8) 於 2026-11-23 升級正式版，為第一個用新上傳金鑰簽署的版本。更早：10 (1.0.4) 於 2026-11-21 推出；再前一版約 2026-11-19 發布，安裝 10。1.0.5～1.0.7 未單獨上架。

上架範圍（2026-11-24 Play Console 截圖）：正式版發布到 **178 個國家/地區**，裝置類型為手機、平板電腦、Desktop（Googlebook）、Android XR；當時正式版安裝次數 13。

未驗證：Play App Signing 設定。雲端環境已允許 `dl.google.com`（2026-12-07），可自行下載 Android SDK（`/opt/android-sdk`，cmdline-tools＋platform 36＋build-tools 36.0.0，容器回收後要重裝）並跑 `./gradlew assembleDebug`；release 版本機沒有上傳金鑰，只能編譯到簽署前。以下標「待確認」的項目，第一次有 Play Console 截圖或資訊時要更新本檔。

## 工作規則

1. **不得影響已上架的 App 與已安裝的使用者。** 套件名 `com.screenmegaphone.ledbanner` 與簽署金鑰不可更動；變更要能從舊版直接升級。
2. **使用者要求修改時才改程式、CI 或 repo。** 檢查發現問題時只回報，不主動修改。
3. 未經確認不得提交到 `main`、部署、刪除或覆蓋資料。修改先推到 `claude/*`、`ccr-*`（Claude）或 `codex/*`（Codex）工作分支，再由使用者決定是否合併。
4. 不得顯示、提交或分享 API Key、密碼、Secret 與簽署金鑰（含其密碼）。
5. 使用繁體中文。修改前先檢查現況，修改後執行必要測試（至少 `npm run lint`、`npm run build`）。
6. 工作告一段落前要推送；雲端環境閒置後會被回收，未推送的修改會遺失。
7. AI Studio 時期留下的自動化（自動 push、自動產生金鑰）不再適用，一律以本檔為準。

## 來源與交接

- 本 App 原本在 Google AI Studio 製作，由 AI Studio 推送到 GitHub；提交到 `c527870` 為止都來自 AI Studio。
- 2026-11-21 起改由 Claude Code 維護，**GitHub 是唯一的正本**。AI Studio 不會讀回 GitHub 上的新修改，若再從 AI Studio 推送，會蓋掉之後的修改，所以不要再用 AI Studio 改這個 App。
- AI Studio 專案保留當備份，不要刪除。AI Studio 遺留的檔案（`metadata.json`、`.env.example`、`dev-dist/`、`bun.lock`）已於 v1.0.8 移除；對話截圖已於 v1.0.5 移除（git 歷史中仍在）。

## 架構

**單一 WebView Activity 載入 APK 內的離線網頁**，不依賴任何伺服器。原本由 Bubblewrap 產生的 TWA 專案，v1.0.8 起已移除所有 TWA 元件、`androidbrowserhelper`、`twa-manifest.json`。

- 前端 `src/`：React 19、Vite 8、Tailwind 4、canvas-confetti。主畫面 `App.tsx`，跑馬燈繪製 `components/MarqueeCanvas.tsx`，全螢幕 `FullscreenDisplay.tsx`。
- 多語系 `src/i18n/translations.ts`：en、ja、ko、zh-TW、zh-CN，依裝置語言自動切換（其他語言一律顯示英文），可手動切換。新增文字要五種語言都補。2026-12-04 決定：App 介面暫不增加語言，先做商店頁多語系；之後依 Play Console 各國安裝數據再決定（候選：西、葡〔巴西〕、印尼、越、泰；泰文需另打包字體）。
- Android `app/`：Java。`LauncherActivity.java` 以 `WebViewAssetLoader` 載入 `https://appassets.androidplatform.net/assets/web/index.html`，並處理橫向全螢幕（含瀏海）。
- `app/src/main/assets/web/` 是建置產物，**不進 git**（列在 `.gitignore`）。`npm run build` 會先清空再把 `dist/` 複製進去，所以本機或 CI 跑 Gradle 前一定要先 `npm run build`。
- **字體離線打包**：`scripts/gen-fonts.mjs` 在 `npm run build`／`dev` 時把 `@fontsource/*` 的 woff2 複製到 `public/fonts/`（不進 git），`index.html` 載入 `fonts/fonts.css`。不從 Google Fonts 載入。不能改成在 CSS 裡 import 交給 Vite 打包：約 900 個 `@font-face` 會讓 rolldown 堆疊溢位。新增字體要同步改 `scripts/gen-fonts.mjs` 與 `src/utils/fontHelper.ts`。
- **字體裁切**（v1.0.9 起）：`gen-fonts.mjs` 用 `subset-font` 只保留常用字——中文字體 Big5 常用字＋GB2312、日文 JIS X 0208 第一水準（不含第二水準）、韓文 KS X 1001 的 2,350 音節；另外一律保留拉丁、標點、假名、全形字元與 `src/` 內出現的所有字。不在表內的字改用備援字體（Noto Sans TC → 系統字體），不會變方塊。字體 17.7 MB → 約 12 MB。結果有快取（`public/fonts/.stamp`），沒變就不重做；第一次約 30 秒。
- 繁中的書法（Ma Shan Zheng）、可愛（ZCOOL KuaiLe）是簡體字型，部分繁體字（例如「應」）沒有字形，會退回粗黑體。
- **字級**：滑桿值（36–130，沿用舊儲存值）換算成「文字高度佔畫面短邊的比例」50%–90%（`fontSizeToHeightRatio`），預覽與全螢幕同比例；置中、閃爍、來回模式若太寬會縮小到 92% 畫面寬。強制橫向是把畫布排成「視窗高 × 視窗寬」再轉 90 度。
- **設定畫面淨空區**：App 一律沉浸式滿版，設定畫面要自己避開前鏡頭與手勢列。`LauncherActivity` 依系統 insets（Android 11+ 取狀態列／導覽列〔即使隱藏〕與挖孔的最大值；9–10 取挖孔安全範圍與手勢區）寫入 CSS 變數 `--sm-safe-top/bottom/left/right`，`App.tsx` 的頂部列、底部按鈕列與外框用它留白；網頁版預設為 `env(safe-area-inset-*)`。全螢幕展示畫面不套用，維持滿版。起因：Samsung S25 前鏡頭遮住語言切換（2026-12-07）。
- **跑馬燈繪圖效能（SMG-14，2026-12-15）**：`MarqueeCanvas.tsx` 的發光、模糊、陰影（霓虹 4 層光暈、3D 描邊的立體陰影、純淨平滑的陰影、外框）只在設定或尺寸改變時預繪成圖（光暈用 0.5 倍解析度，單邊上限 8192），每一格只貼圖＋畫清晰的字身；LED 點陣的亮點分布預先算好 4 種次格位移，每格不再 `getImageData`。字寬、字型每次設定只算一次。全螢幕亮度 100% 時不套 CSS filter。**不要再在每一格的繪圖迴圈裡用 `shadowBlur`、`measureText`、`getImageData`**。S25 實測全螢幕每秒格數：霓虹 20～24 → 約 109、點陣 29 → 約 50、純淨 58 → 約 108、3D 描邊約 57。
- **從「日月記得」帶文字進來（LED 展示）**：自訂 action `com.screenmegaphone.ledbanner.action.SHOW_TEXT`＋`EXTRA_TEXT`（不出現在系統分享清單）。直接橫向全螢幕，就緒前以黑畫面蓋住；離開後設定頁帶入這段文字可以接著改（Eden，2026-12-20）；沒有改就不寫進 `localStorage`，重新啟動後仍是使用者自己的文字，動手改了才存（`src/utils/guestText.ts`、`App.tsx` 的 `shown`／`commitConfig`）。這一次離開全螢幕**不放插頁**，之後照原本規則；離開後先回直式，手機拿正才恢復依方向旋轉。在日月記得按了但還沒安裝（或版本太舊）的人：裝好或更新後 24 小時內第一次打開時，`WaitingText.java` 向手機上的日月記得取回那段文字（每次安裝／更新只問一次、最多等 1.5 秒；不經過 Google Play）。其餘進入方式不得改變。檢查：`node --experimental-strip-types scripts/verify-guest-text.ts`。
- **全螢幕點畫面**：只叫出控制列，不暫停跑馬燈（暫停只用控制列的按鈕；設定頁的預覽仍可點擊暫停）。控制列隱藏時透明按鈕仍在原位，第一下點擊只叫出控制列、不觸發按鈕（2026-12-07 使用者要求）。
- **相關 App 連結**（2026-12-29 Eden：用 App 帶 App）：頁面最下面、橫幅廣告之後，中間留大間距避免誤點廣告（`src/components/OwnApps.tsx`、`LauncherActivity` 的 `openOwnApp`）。只放 Google Play 已公開的自家 App，裝了直接開、沒裝開商店頁；新增一個要同時加 manifest 的 `<queries>`，並更新 Notion「App 關聯表」。不做橫幅、不自動跳窗。
- **意見回饋**（2026-12-29 Eden：所有 App 都用 harrelson.yang@gmail.com）：相關 App 連結下面，打開郵件 App 並填好版本與手機型號，沒有郵件 App 就複製信箱（文字在 `translations.ts`，信箱在 `LauncherActivity` 的 `openFeedback`；`OwnApps.tsx` 顯示的信箱也要一起改）。隱私權政策的信箱同一個，四個檔案內容要一樣。
- **螢幕常亮**：Android WebView 不支援網頁 Wake Lock API，所以 `LauncherActivity` 提供 JS 介面 `ScreenMegaphoneAndroid.setKeepScreenOn(bool)`，`src/hooks/useWakeLock.ts` 在 App 內優先使用它；只在全螢幕時開啟。App 切到背景時會暫停 WebView。
- `vite.config.ts` 用 `@vitejs/plugin-legacy`（Chrome ≥ 60、Android ≥ 7），舊版 WebView 黑屏問題靠它處理，不要移除（它需要 `terser`）。
- `vite-plugin-pwa`：Service Worker 只在網頁版註冊（`src/main.tsx`）；在 Android App 內（偵測 `window.ScreenMegaphoneAndroid`）不註冊，並清掉舊版本留下的 Service Worker 與快取。
- WebView 不開任何 file:// / content:// 存取權限（網頁經 `WebViewAssetLoader` 的 https 虛擬網域載入）。主題 `AppTheme`（`res/values/styles.xml`）為不透明深色背景。
- AGP 8.9.1、JDK 17、compileSdk/targetSdk 36、minSdk 24。
- 沒有後端。網頁本身只從 APK 載入、不連外部網址；只有 AdMob SDK 會連網（正式版從 18 / 1.0.12 起）。15 / 1.0.9 以前的正式版沒有廣告、不連網，這只是當時的現況，**不是產品定位**。
- **2026-12-07 決定：要接 AdMob 廣告。**「無廣告、完全離線」是先前的誤解，不得當成賣點或拿來反對加廣告。AdSense／AdMob 帳戶 11/11 起停權 29 天，預計 12/10 左右恢復，要以後台實際狀態為準；確認復權前只能用測試廣告。
- **廣告規則（2026-12-07 使用者確認，源自 2026-11-08 AI Studio 版 `e788547` 的設計）**：
  - 主畫面（設定頁）保留一條橫幅廣告，**放在頁面內容裡**：設定面板（彈幕調校／範本／收藏）下方，要往下捲才看到，跟舊版模擬廣告同位置。**不固定在畫面底部、不貼著「開啟全螢幕」按鈕**，以免誤點（2026-12-07 使用者確認）。全螢幕展示時不顯示。
  - 實作注意：AdMob 橫幅是原生 View，不會跟著 WebView 捲動。做法是網頁留一個佔位區塊，透過 `ScreenMegaphoneAndroid` 回報它的位置，原生 AdView 跟著移動，捲出畫面就隱藏；沒有廣告時佔位區塊收起。要先做原型確認捲動是否順暢。
  - 插頁廣告只在**離開全螢幕時**判斷：這次全螢幕連續顯示 **≥ 20 秒**才放一次；< 20 秒視為還在調整設定，不放。展示途中不插廣告。
  - **冷卻 5 分鐘**：上次插頁後 5 分鐘內不再放。
  - 時間只算 App 在前景的時間（關螢幕、切背景不算）。自動橫向進入、轉回直向、返回鍵離開都套同一規則。
  - **全螢幕中不載入任何廣告**：插頁改在設定頁閒置 3 秒後預先載入（App 開啟、離開全螢幕、插頁關閉、回到前景時），載入後 55 分鐘內有效；旋轉造成的橫幅重載也延到離開全螢幕 1 秒後。起因：2026-12-07 S25 實測，進全螢幕或在全螢幕中轉向時跑馬燈卡約 10 秒（廣告載入與網頁共用 WebView 繪圖程序，會搶效能）。離開時還沒載好就略過，不讓使用者等。可開影片素材，但長度與可略過時間由 Google 決定。
  - 由網頁經 `ScreenMegaphoneAndroid` 通知原生層進出全螢幕，Java 端計時並顯示 AdMob。debug 版一律用測試廣告單元，自己的裝置設為測試裝置，絕不點自己的廣告。
  - **實作（2026-12-07，測試廣告）**：
    - 原生：`AdsController.java`（UMP 同意聲明 → 初始化 SDK、橫幅、插頁計時與冷卻）；`LauncherActivity` 以 `FrameLayout` 包 WebView，`ScreenMegaphoneAndroid` 新增 `setFullscreenActive`、`requestBanner`、`setBannerSlot`、`isPrivacyOptionsRequired`、`showPrivacyOptions`。冷卻時間存在 SharedPreferences（`ads`／`lastInterstitialAt`），重開 App 不會重設。
    - 網頁：`src/components/AdBannerSlot.tsx`（版位、可見性判斷：捲動停 200 ms、整塊在畫面內、四角與中心用 `elementFromPoint` 確認沒被蓋住），`src/utils/androidBridge.ts`（介面型別），`App.tsx` 依 `isFullscreen` 呼叫 `setFullscreenActive`。原生回傳用 window 事件 `sm-banner`（高度，0＝收起）、`sm-privacy`。
    - 廣告 ID 在 `app/build.gradle` 開頭：debug 一律 Google 測試 ID；release 只有 `admobRelease` 三個正式 ID 都填了才用正式廣告，否則也是測試廣告。測試裝置 ID 填在 `AdsController.TEST_DEVICE_IDS`。廣告內容分級暫限 T（目標對象確認後再調）。
    - SDK：`play-services-ads` 25.5.0、`user-messaging-platform` 4.0.0。合併後權限：INTERNET、ACCESS_NETWORK_STATE、AD_ID、ACCESS_ADSERVICES_*、WAKE_LOCK；WorkManager 帶進的 FOREGROUND_SERVICE 與 SystemForegroundService 已在 Manifest 以 `tools:node="remove"` 移除（避免 Play 要求前景服務聲明）。
    - **注意 `WebView.pauseTimers()` 是全 App 共用的**：插頁廣告顯示時 `LauncherActivity` 會進 onPause，若照常 pauseTimers，廣告自己的 WebView 也被凍住、按 X 關不掉（2026-12-07 S25 實測）。廣告顯示期間（`AdsController.isShowingFullScreenAd()`）不呼叫 pauseTimers。
    - **S25 實機驗證（2026-12-07，`161e52a`，CI APK）**：插頁可按 X 關閉、進全螢幕與全螢幕中轉向不再卡頓、全螢幕點畫面不暫停，使用者回報都已解決；橫幅（捲動時隱藏、停下後出現、被蓋住時隱藏）、20 秒門檻、5 分鐘冷卻也確認正常。測試廣告版的功能實機驗證全部通過。
    - 聲明文字已備妥（2026-12-07，未送出）：隱私權政策四份改為中英雙語並寫明 AdMob 蒐集項目；商店文案十語刪「完全離線」；Play「含廣告」、廣告 ID、資料安全性的填法整理在 `store-assets/play-ads-declarations.md`（依 Google 官方 25.5.0 資料揭露頁）。2026-12-15 已隨正式版 18 貼到 Play 並送審（資料刪除機制答「否」；AI 素材聲明頁面選項被鎖定，未為任何素材加 AI 標籤）。
    - 2026-12-12：正式 ID 已填（AdMob 後台新增 App 與橫幅、插頁兩個單元）；S25 與 Tab S8+ 已在 AdMob 後台登記為測試裝置（程式端 TEST_DEVICE_IDS 仍空，是第二道保險）。app-ads.txt 靠 Play 商店頁的開發人員網站 https://yangeden01.github.io 驗證，2026-12-14 已通過；2026-12-25 AdMob 狀態為「就緒、已啟用廣告放送」。
    - 尚未完成（舊紀錄）：測試裝置 ID、目標對象確認（影響隱私權政策兒童段與廣告設定）、Play 上隱私權政策網址是哪一個（待 Eden 確認）。
    - 備忘：Google 官方頁標示 Mobile Ads SDK（Legacy）已進入維護模式，建議改用 GMA Next-Gen SDK；目前 25.5.0 仍是官方資料揭露頁所列版本，可以照用，之後再評估是否遷移。

## 建置

```bash
npm install
```

```bash
npm run lint
```

```bash
npm run build
```

```bash
./gradlew bundleRelease assembleRelease
```

- `npm run build` 含 `mkdir -p`、`cp -r`，Windows 要用 Git Bash。
- 打包進 APK 的網頁約 14 MB，其中字體約 12 MB（五種語言，v1.0.6 起離線打包，v1.0.9 起裁切為常用字；之前約 18 MB）；程式本身約 1.2 MB。
- 本機需要 JDK 17 與 Android SDK 36。

CI：`.github/workflows/build-android-aab.yml`，`main` push 或手動 dispatch 觸發，建置 AAB 與 APK 放在 Artifacts（`screen-megaphone-google-play-aab`、`screen-megaphone-phone-apk`，保留 30 天）。**不會上傳 Play。**

## 簽署

- 必須使用 Play App Signing（上傳 AAB 必備）；CI 簽的是**上傳金鑰**，不是應用程式簽署金鑰。
- 上傳金鑰只放在 GitHub Secrets：`SIGNING_KEYSTORE_BASE64`、`SIGNING_STORE_PASSWORD`、`SIGNING_KEY_ALIAS`、`SIGNING_KEY_PASSWORD`。workflow 解碼到 `$RUNNER_TEMP`，再透過 `SIGNING_KEYSTORE_PATH` 等環境變數交給 `app/build.gradle`。**沒有 Secrets 時 CI 直接失敗**，不會用其他金鑰簽署。
- 現行上傳金鑰：alias `upload`，SHA-256 `B9:14:83:D1…7F:47:C4:AE`（SHA1 `53:51:CE:E2…`），2026-11-21 產生，原檔由使用者自行保管。
- 舊上傳金鑰 `release.keystore`（SHA-256 `F0:EE:FB:34…`，SHA1 `07:6E:4A:05…`）曾連同密碼放在公開 repo，已於 2026-11-21 向 Play 申請重設並從 repo 刪除（git 歷史中仍在，但 Play 已不接受）。
- 重設生效時間：2026-11-23 14:36:58 UTC（台北 22:37）。已驗證：1.0.8 用新金鑰簽署，Play 於 2026-11-23 接受上傳。
- 本機不簽署 release 版；要上傳一律用 CI 產出的 AAB。CI 的「Show Signing Certificate Fingerprint」步驟會印出 SHA-256，上傳前核對。
- 不得更換應用程式簽署金鑰。金鑰或密碼不得寫進 repo（`.gitignore` 已排除 `*.keystore`、`*.jks`）。

## 版本

- versionCode / versionName 只寫在 `app/build.gradle`；CI 不會自動遞增。
- 程式碼目前 21 / 1.0.15（2026-12-30：窄螢幕頁首「Full Screen」按鈕不再被切掉 SMG-03；同日發布到內部測試軌，Note10+ 從 Play 更新驗證通過，並送審正式版 100%）。20 / 1.0.14（2026-12-29：頁面最下面加「相關 App 連結」；同日發布到內部測試軌並送審正式版 100%，正式簽章版在平板 Tab S8+ 測過）。19 / 1.0.13（2026-12-20：接收「日月記得」選取的文字直接全螢幕展示，2026-12-20 內部測試軌發布、S25 驗證通過；2026-12-25 送審並公開，推出 100%）。18 / 1.0.12（2026-12-15：全螢幕時返回鍵只離開全螢幕 SMG-01），2026-12-15 內部測試軌發布、S25 驗證通過，同日送審正式版（20%）。17 / 1.0.11（2026-12-15：全螢幕跑馬燈效能 SMG-14）已上內部測試軌（2026-12-15），S25 驗證通過。16 / 1.0.10（2026-12-12：接 AdMob 正式廣告，正式 ID 已填；App ID `ca-app-pub-7732369001198376~4756850571`）已上內部測試軌（2026-12-12），未送正式版。15 / 1.0.9（字體裁切為常用字，APK 縮小約 6 MB）曾為正式版（2026-11-24 起）。14 / 1.0.8 曾為正式版（清理：移除 TWA 殘留、關閉 WebView 檔案存取、App 內不用 Service Worker、移除未用套件與字串）。13 / 1.0.7（全螢幕字自動放大、修正強制橫向）。12 / 1.0.6（效能、離線字體、螢幕常亮）。11 / 1.0.5（清除截圖與舊建置檔）。1.0.5～1.0.7 只在 main 上，未單獨上架；1.0.8 包含全部。Play 已用到 21；下一次上傳用 22。Play 已用過 versionCode 4（2026-11-21 上傳內部測試時被拒），實際最大值不明，所以直接跳到 10。下次上傳若再被拒就繼續往上加，並把 Play 實際用到的數字記在這裡。
- 1.0.4 的內容與原本準備的 1.0.3 相同（移除模擬廣告與上架教學）。

## 現況與風險（依優先順序，只回報，待使用者決定）

1. ~~上傳金鑰外洩~~：2026-11-21 已重設上傳金鑰、CI 改用 Secrets、刪除 `release.keystore` 與寫死的密碼。2026-11-23 起新金鑰已正常使用。
2. ~~模擬廣告~~：v1.0.3 已移除。真的 AdMob 已決定要接（2026-12-07），須在 Android 原生層加 SDK。
3. ~~APK 內含個人截圖~~：v1.0.5 已移除（AI Studio 截圖、`.aistudio/`）。Play 商店圖片移到 repo 根目錄 `store-assets/`，不再打包進 APK。舊截圖仍留在 git 歷史，要徹底清除需改寫歷史，未處理。
4. ~~上架教學卡片~~：v1.0.3 已移除；未使用的翻譯字串於 v1.0.8 清除。
5. ~~舊建置產物累積~~：v1.0.5 已改成每次建置先清空，且不再提交建置產物。
6. 樣式名稱寫死在程式：`SavedBanners.tsx`、`TemplatePicker.tsx` 的點陣／霓虹／雙色／簡約標籤只分中文與英文，日、韓介面會顯示英文 LED／Neon／3D／Clean。要修就移進 `translations.ts`。
7. 尚未驗證：使用者輸入泰文、阿拉伯文等字體未收錄的文字時（改用系統字體），跑馬燈顯示是否正常；阿拉伯文這類由右往左的文字未測。

## 商店頁文案

- 正本：`store-assets/play-listing.md`（2026-12-04 併入 main，`f35d20e`）。10 種語言：繁中（建議預設）、英、日、韓、簡中，以及西（es-419）、葡（pt-BR）、印尼、越、泰；後五種的完整說明末行註明 App 介面為英文。
- 經 ChatGPT 兩輪審閱（Notion AI Discussion AIDISC-140，已結案），使用者核准後套用。30 個欄位都在 Play 上限（名稱 30／簡短 80／完整 4000 字元）內；pt-BR、vi 名稱剛好 30。貼上時保持 NFC，韓文、越文若被轉成 NFD 會超過 80。
- 2026-12-15 已貼到 Play Console（十語完整說明；名稱與簡短說明原本就一致），資料安全性也已依 `store-assets/play-ads-declarations.md` 填，隨正式版 18 送審。待使用者處理：母語者校稿（至少日、韓、泰）。
- 文案只寫實際功能，不用「最好、第一、免費」等字眼；車窗用途一律寫「停車時」。功能有增減時要同步改這份文案。「完全離線、不需要網路」已於 2026-12-07 為含廣告版本刪除。
- Notion AI Discussion 的 Webhook 排程沒有這個 repo 的寫入權限（推送會 403）；要改 repo 請在有權限的 Claude 對話中處理。

## 上架流程

1. 通過 `npm run lint`、`npm run build`。
2. 遞增 `app/build.gradle` 的 versionCode、versionName。
3. 推送到 `main`（經使用者同意），等 CI 成功。
4. 在 CI 的「Show Signing Certificate Fingerprint」步驟確認 SHA-256 與 Play Console 的上傳金鑰一致。
5. 從 Artifacts 下載 `screen-megaphone-google-play-aab`，先上傳內部測試軌。
6. 實機驗證：開啟不黑屏、橫向全螢幕、跑馬燈、五種語言、舊版升級。
7. 升級到正式版，分階段發布。
8. 使用者可見或資料相關變更要同步更新 `privacy.html`、`privacy-policy.html`（根目錄與 `public/` 各一份）、資料安全表單與 `store-assets/play-listing.md`。

## AI 協作規則

- 同一時間只允許一個 AI 修改本專案；Codex 和 Claude Code 不可同時改同一個 App。
- 開工前（Codex、Claude，電腦、雲端、手機都一樣）先 `git fetch`，再看目前分支與 `git status`。本機比 GitHub 舊就先更新（`git pull --ff-only`）；有其他人的未提交修改，停止並回報，不要覆蓋。
- 開工前一定要查「施工中」和「中途接手」的牌子（見下面兩節）。
- Codex 使用自己的 `codex/...` 分支，不直接修改 `main`。
- Codex 可以推送自己的 `codex/...` 分支，不用每次問（Eden 2026-12-28）；Claude 的工作分支見「中途接手」。除此之外，未經 Eden 明確同意，不合併、不推送、不發版、不送審。
- Claude 照 SOP-002 可以直接提交和推送；合併 Codex 的分支、發版、送審仍要 Eden 同意。
- Codex 不改 App 版本號（versionCode、versionName 等），發版時由 Claude 統一升。
- Codex 完成後回報修改內容、測試結果與分支名稱，等待 Claude 檢查。Claude 檢查後，才決定是否合併。
- 一個任務完成並確認交接前，不要讓另一個 AI 接手修改同一個 App。

### 施工中（GitHub 上的 `codex/...` 分支就是牌子）

1. **每個 AI 動手修改前先查：** `git ls-remote --heads origin "refs/heads/codex/*"`。有列出分支，就是 Codex 有還沒合併的修改：先不要改，主動告訴 Eden「Codex 有一個還沒合併的修改（分支名稱），要我先檢查嗎？」。只有接著做同一件事的 Codex，或 Eden 請來檢查它的 Claude，可以繼續。查詢失敗就說查不到，不要當成沒有。
2. **Codex 開工時掛牌：** 從最新的 `main` 開 `codex/<主題>`，先做一個空提交再推送：`git commit --allow-empty -m "[skip ci] codex: 開始 <主題>"`、`git push -u origin codex/<主題>`。推送失敗就停下來告訴 Eden，不要先改。
3. **Codex 做到一段落就推送**，每個提交訊息都用 `[skip ci]` 開頭，避免自動建置。
4. **Claude 合併前** 先 `git fetch`，比對兩邊有沒有改到同一個地方，再請 Eden 同意。用 `git merge --no-ff`，合併訊息照平常寫，不加 `[skip ci]`。
5. **摘牌：** 合併並推送後，或 Eden 決定放棄後，刪掉 GitHub 上那個 `codex/...` 分支。還沒合併的分支，沒有 Eden 同意不可以刪。

### 中途接手（Claude 額度用完、換 Codex 接著做）

1. **Claude 掛牌：** 不是一次就能改完推送的工作，一律在工作分支做，不在 `main` 做。開工先提交並推送，每做完一小段再推送一次，提交訊息寫 `[skip ci] claude: WIP <主題>｜下一步：<接著要做什麼>`。推送自己的工作分支不用每次問（Eden 2026-12-28）；推送失敗就告訴 Eden。做完或放棄時，最後一個提交寫 `[skip ci] claude: 完成 <主題>` 或 `[skip ci] claude: 放棄 <主題>` 並推送，牌子就摘下。
2. **每個 AI 動手修改前也要查 Claude 的牌子：** `git fetch --prune origin "+refs/heads/*:refs/remotes/origin/*"`，再執行 `git log --remotes=origin --no-walk --decorate --oneline --grep="claude: WIP"`。有列出來就先不要改，告訴 Eden「Claude 有一個做到一半的修改（分支、下一步），要接手嗎？」。正在做同一件事的 Claude 可以繼續。
3. **Eden 對 Codex 說「接手 Claude 的工作」時：** 先查第 2 點的牌子，再用 `git worktree list`、`git status`、`git log --branches --not --remotes --oneline` 找這台電腦上沒提交或沒推送的修改。列出找到什麼、打算接哪一個，不只一個就請 Eden 選。
4. **接手方式：** 從 Claude 的分支另開 `codex/<主題>`，照「施工中」掛牌後接著做；不改、不刪 Claude 原本的分支。
5. **有沒提交的修改：** 先列出檔案給 Eden 看，他同意後，才在原資料夾開 `codex/<主題>` 分支，把這些修改原樣存成一個提交再接著做。不覆蓋、不還原、不丟掉；金鑰、密碼和私人資料不可以提交。
6. 接手後，本檔其他限制照舊：只由 Claude 做的項目不接，不合併、不發版、不送審。回報寫明從哪個提交接手、做了什麼、還剩什麼。
7. **Claude 額度恢復後：** 先檢查 Codex 接手的部分，再繼續；不要從自己的舊分支接著改。

這個專案在 GitHub 上是公開的：所有分支、提交訊息和檔案別人都看得到，不可寫入私人資料。
