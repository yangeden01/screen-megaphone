// Android App 內由原生層（LauncherActivity）注入的 JS 介面 window.ScreenMegaphoneAndroid。
// 網頁版沒有這個物件，所有呼叫都要先檢查，沒有就不做事。
// 方法都是選用的：舊版 App 只有 setKeepScreenOn。

export interface AndroidBridge {
  /** 全螢幕時讓螢幕常亮 */
  setKeepScreenOn?(on: boolean): void;
  /** 通知原生層進出全螢幕（插頁廣告計時、全螢幕時隱藏橫幅） */
  setFullscreenActive?(active: boolean): void;
  /** 依版位寬度（CSS px＝dp）載入橫幅廣告；載入結果以 window 事件 'sm-banner' 回傳高度 */
  requestBanner?(widthDp: number): void;
  /** 回報橫幅版位在畫面上的位置（CSS px）；visible=false 時原生層隱藏並暫停橫幅 */
  setBannerSlot?(visible: boolean, left: number, top: number, width: number, height: number): void;
  /** 是否需要提供「廣告隱私設定」入口（歐盟等地區的同意聲明） */
  isPrivacyOptionsRequired?(): boolean;
  /** 開啟 Google 同意聲明的隱私設定表單 */
  showPrivacyOptions?(): void;
  /** 取出（並清除）從「日月記得」帶進來的文字；沒有時回傳空字串 */
  consumeShowText?(): string;
  /** 打開另一個自家 App，沒裝就開 Google Play 商店頁 */
  openOwnApp?(id: string): void;
  /** 打開郵件 App 並填好收件人、主旨、版本與手機型號；沒有郵件 App 就複製信箱 */
  openFeedback?(subject: string, body: string, copied: string): void;
}

export function getAndroidBridge(): AndroidBridge | null {
  const w = window as unknown as { ScreenMegaphoneAndroid?: AndroidBridge };
  return w.ScreenMegaphoneAndroid ?? null;
}

/** 原生層送給網頁的事件名稱（LauncherActivity 以 evaluateJavascript 觸發） */
export const SHOW_TEXT_EVENT = 'sm-show-text'; // App 已開著時又帶了文字進來
export const BANNER_EVENT = 'sm-banner'; // detail: { height: number }（0＝沒有廣告，版位收起）
export const PRIVACY_EVENT = 'sm-privacy'; // detail: { required: boolean }
