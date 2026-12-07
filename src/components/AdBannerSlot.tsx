import React, { useEffect, useRef, useState } from 'react';
import { getAndroidBridge, BANNER_EVENT, PRIVACY_EVENT } from '../utils/androidBridge';

interface AdBannerSlotProps {
  /** 全螢幕展示中：一律不顯示橫幅 */
  suspended: boolean;
  privacyLabel: string;
}

// 捲動停止多久後才把橫幅放回來（捲動中原生橫幅跟不上網頁位置，先隱藏）
const SCROLL_SETTLE_MS = 200;
// 版面變動（切換分頁、展開選單）不會觸發捲動事件，定時再檢查一次
const RECHECK_MS = 400;

/**
 * 設定頁內容裡的橫幅廣告版位（CLAUDE.md 廣告規則）。
 * AdMob 橫幅是原生 View，疊在 WebView 上；這裡只留佔位區塊並回報位置。
 * 只有「捲動已停、整塊在畫面內、沒有被頂部列／底部按鈕列／選單／對話框蓋住」時才顯示，
 * 避免橫幅蓋到設定按鈕造成誤點。沒有廣告時高度為 0，版位收起。
 * 網頁版（沒有 Android 介面）不顯示任何東西。
 */
export const AdBannerSlot: React.FC<AdBannerSlotProps> = ({ suspended, privacyLabel }) => {
  const bridge = getAndroidBridge();
  const hasBanner = !!(bridge?.requestBanner && bridge?.setBannerSlot);
  const slotRef = useRef<HTMLDivElement>(null);
  const [bannerHeight, setBannerHeight] = useState(0);
  const [privacyRequired, setPrivacyRequired] = useState(() => {
    try {
      return !!bridge?.isPrivacyOptionsRequired?.();
    } catch {
      return false;
    }
  });
  const suspendedRef = useRef(suspended);
  suspendedRef.current = suspended;

  // 原生層回報：橫幅載入結果、是否需要隱私設定入口
  useEffect(() => {
    if (!bridge) return;
    const onBanner = (e: Event) => {
      const h = Number((e as CustomEvent<{ height: number }>).detail?.height) || 0;
      setBannerHeight(Math.max(0, h));
    };
    const onPrivacy = (e: Event) => {
      setPrivacyRequired(!!(e as CustomEvent<{ required: boolean }>).detail?.required);
    };
    window.addEventListener(BANNER_EVENT, onBanner);
    window.addEventListener(PRIVACY_EVENT, onPrivacy);
    return () => {
      window.removeEventListener(BANNER_EVENT, onBanner);
      window.removeEventListener(PRIVACY_EVENT, onPrivacy);
    };
  }, [bridge]);

  // 依版位寬度要求橫幅；寬度改變（旋轉、平板分割畫面）時重新要求
  useEffect(() => {
    if (!hasBanner || !slotRef.current) return;
    let lastWidth = 0;
    const request = () => {
      const width = Math.floor(slotRef.current?.getBoundingClientRect().width ?? 0);
      if (width > 0 && Math.abs(width - lastWidth) >= 2) {
        lastWidth = width;
        bridge!.requestBanner!(width);
      }
    };
    request();
    const ro = new ResizeObserver(request);
    ro.observe(slotRef.current);
    return () => ro.disconnect();
  }, [bridge, hasBanner]);

  // 回報版位位置與可見性
  useEffect(() => {
    if (!hasBanner) return;
    let scrolling = false;
    let settleTimer: number | undefined;
    let lastSent = '';

    const isClear = (el: HTMLElement, x: number, y: number) => {
      const hit = document.elementFromPoint(x, y);
      return !!hit && el.contains(hit);
    };

    const report = () => {
      const el = slotRef.current;
      let visible = false;
      let rect = { left: 0, top: 0, width: 0, height: 0 };
      if (el && !suspendedRef.current && !scrolling && document.visibilityState === 'visible') {
        const r = el.getBoundingClientRect();
        rect = { left: r.left, top: r.top, width: r.width, height: r.height };
        const inView = r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth;
        if (inView) {
          // 四角（內縮 2px）與中心都要是版位本身，才代表沒有東西蓋在上面
          const pts: Array<[number, number]> = [
            [r.left + 2, r.top + 2],
            [r.right - 2, r.top + 2],
            [r.left + 2, r.bottom - 2],
            [r.right - 2, r.bottom - 2],
            [r.left + r.width / 2, r.top + r.height / 2],
          ];
          visible = pts.every(([x, y]) => isClear(el, x, y));
        }
      }
      const msg = visible
        ? `1|${Math.round(rect.left)}|${Math.round(rect.top)}|${Math.round(rect.width)}|${Math.round(rect.height)}`
        : '0';
      if (msg === lastSent) return;
      lastSent = msg;
      try {
        bridge!.setBannerSlot!(visible, rect.left, rect.top, rect.width, rect.height);
      } catch {
        /* 原生層不可用時忽略 */
      }
    };

    const onScroll = () => {
      scrolling = true;
      report();
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => {
        scrolling = false;
        report();
      }, SCROLL_SETTLE_MS);
    };

    report();
    const timer = window.setInterval(report, RECHECK_MS);
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    window.addEventListener('resize', onScroll);
    document.addEventListener('visibilitychange', report);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(settleTimer);
      window.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('resize', onScroll);
      document.removeEventListener('visibilitychange', report);
      try {
        bridge!.setBannerSlot!(false, 0, 0, 0, 0);
      } catch {
        /* ignore */
      }
    };
  }, [bridge, hasBanner, bannerHeight]);

  if (!bridge || (!hasBanner && !privacyRequired)) return null;

  return (
    <div className="w-full">
      {hasBanner && (
        <div
          ref={slotRef}
          aria-hidden="true"
          className={bannerHeight > 0 ? 'w-full my-6' : 'w-full'}
          style={{ height: bannerHeight }}
        />
      )}
      {privacyRequired && bridge.showPrivacyOptions && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => bridge.showPrivacyOptions?.()}
            className="text-xs text-zinc-500 underline underline-offset-2 hover:text-zinc-300 px-2 py-1"
          >
            {privacyLabel}
          </button>
        </div>
      )}
    </div>
  );
};
