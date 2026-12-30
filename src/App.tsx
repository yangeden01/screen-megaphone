import React, { useState, useEffect, useCallback } from 'react';
import { BannerConfig, PresetTemplate } from './types/banner';
import { MarqueeCanvas } from './components/MarqueeCanvas';
import { FullscreenDisplay } from './components/FullscreenDisplay';
import { EditorControls } from './components/EditorControls';
import { TemplatePicker } from './components/TemplatePicker';
import { SavedBanners } from './components/SavedBanners';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AdBannerSlot } from './components/AdBannerSlot';
import { OwnApps } from './components/OwnApps';
import { getAndroidBridge, SHOW_TEXT_EVENT } from './utils/androidBridge';
import { guestBanner, GuestBanner } from './utils/guestText';
import { 
  Maximize2, 
  Sparkles, 
  Sliders, 
  Bookmark, 
  Smartphone, 
  Share2,
  Play,
  RotateCcw,
  Check,
  Globe
} from 'lucide-react';
import { translations, detectBrowserLanguage, SupportedLanguage } from './i18n/translations';

const INITIAL_CONFIG: BannerConfig = {
  id: 'current',
  text: 'Hello World ✨ 偶像最棒！',
  fontSize: 72,
  speed: 4,
  direction: 'left',
  renderMode: 'led-matrix',
  fontFamily: 'Orbitron',
  textColor: '#f59e0b',
  colorPreset: 'amber-gold',
  backgroundColor: '#09090b',
  glowIntensity: 8,
  isBlinking: false,
  blinkSpeed: 1,
  isMirrored: false,
  hasBorder: true,
  borderColor: '#38bdf8',
  dotSize: 7,
  dotGap: 2,
};

const takeGuestText = (): string => {
  try {
    return getAndroidBridge()?.consumeShowText?.() ?? '';
  } catch {
    return '';
  }
};

// 只取一次：第一個畫面就要是全螢幕，不能先閃出設定頁
const textAtStart = takeGuestText();

export default function App() {
  const [config, setConfig] = useState<BannerConfig>(() => {
    try {
      const saved = localStorage.getItem('led_marquee_config');
      return saved ? JSON.parse(saved) : INITIAL_CONFIG;
    } catch {
      return INITIAL_CONFIG;
    }
  });

  // 從「日月記得」帶進來的文字：全螢幕與設定頁都顯示它，但不存檔；
  // 使用者在設定頁動手改了（改字、換色、選範本…）才併入自己的設定
  const [guest, setGuest] = useState<GuestBanner | null>(() => guestBanner(textAtStart, config));
  const ownConfigRef = React.useRef(config);
  ownConfigRef.current = config;

  const shown: BannerConfig = guest ? { ...config, ...guest } : config;
  const commitConfig = (next: BannerConfig) => {
    setConfig(next);
    setGuest(null);
  };

  const [isFullscreen, setIsFullscreen] = useState(() => {
    if (guest) return true;
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('play') === 'true' || params.get('fullscreen') === 'true';
    } catch {
      return false;
    }
  });
  const [activeTab, setActiveTab] = useState<'editor' | 'templates' | 'saved'>('editor');
  const [copiedShare, setCopiedShare] = useState(false);

  const [currentLang, setCurrentLang] = useState<SupportedLanguage>(() => {
    try {
      const saved = localStorage.getItem('led_app_lang');
      if (saved && ['zh-TW', 'en', 'ja', 'ko', 'zh-CN'].includes(saved)) {
        return saved as SupportedLanguage;
      }
    } catch {}
    return detectBrowserLanguage();
  });

  const t = translations[currentLang];

  const handleLanguageChange = (lang: SupportedLanguage) => {
    setCurrentLang(lang);
    try {
      localStorage.setItem('led_app_lang', lang);
    } catch {}
  };

  // Track if user manually dismissed fullscreen in current orientation
  const userManuallyExitedFullscreenRef = React.useRef<boolean>(false);
  // Track previous landscape orientation to only auto-trigger upon transition
  const lastOrientationLandscapeRef = React.useRef<boolean>(
    typeof window !== 'undefined' ? window.innerWidth > window.innerHeight : false
  );

  const handleOpenFullscreen = useCallback(() => {
    userManuallyExitedFullscreenRef.current = false;
    setIsFullscreen(true);
  }, []);

  const handleCloseFullscreen = useCallback(() => {
    userManuallyExitedFullscreenRef.current = true;
    setIsFullscreen(false);
  }, []);

  useEffect(() => {
    const handleShowText = () => {
      const next = guestBanner(takeGuestText(), ownConfigRef.current);
      if (!next) return;
      setGuest(next);
      handleOpenFullscreen();
    };
    window.addEventListener(SHOW_TEXT_EVENT, handleShowText);
    return () => window.removeEventListener(SHOW_TEXT_EVENT, handleShowText);
  }, [handleOpenFullscreen]);

  // 通知 Android 原生層進出全螢幕：插頁廣告的 20 秒計時與冷卻都在原生層判斷（CLAUDE.md 廣告規則）
  useEffect(() => {
    try {
      getAndroidBridge()?.setFullscreenActive?.(isFullscreen);
    } catch {
      /* 網頁版或舊版 App 沒有這個介面 */
    }
  }, [isFullscreen]);

  // Android 返回鍵：全螢幕時由原生層送 sm-back，只離開全螢幕、回到設定頁（SMG-01）
  useEffect(() => {
    const handleBack = () => {
      if (isFullscreen) handleCloseFullscreen();
    };
    window.addEventListener('sm-back', handleBack);
    return () => window.removeEventListener('sm-back', handleBack);
  }, [isFullscreen, handleCloseFullscreen]);

  // Automatically switch to full-screen display ONLY when user physically rotates phone to horizontal
  useEffect(() => {
    const handleOrientation = () => {
      const isLandscape = window.innerWidth > window.innerHeight;
      const wasLandscape = lastOrientationLandscapeRef.current;
      lastOrientationLandscapeRef.current = isLandscape;

      // If device returns to portrait mode, clear the manual exit suppression flag
      if (!isLandscape) {
        userManuallyExitedFullscreenRef.current = false;
      }

      // ONLY transition automatically when device is rotated from portrait into landscape
      // and NOT if user explicitly closed/exited fullscreen while in landscape!
      if (!wasLandscape && isLandscape && !userManuallyExitedFullscreenRef.current) {
        setIsFullscreen(true);
      }
    };

    window.addEventListener('resize', handleOrientation);
    window.addEventListener('orientationchange', () => {
      setTimeout(handleOrientation, 150);
      setTimeout(handleOrientation, 350);
    });

    return () => {
      window.removeEventListener('resize', handleOrientation);
    };
  }, []);

  // Saved banners list
  const [savedList, setSavedList] = useState<BannerConfig[]>(() => {
    try {
      const stored = localStorage.getItem('led_marquee_saved_list');
      if (stored) return JSON.parse(stored);
    } catch {
      // ignore
    }
    return [
      {
        ...INITIAL_CONFIG,
        id: 'saved-1',
        text: 'Hello World 🌟',
      },
      {
        ...INITIAL_CONFIG,
        id: 'saved-2',
        text: '★ ENCORE! 安可!! ★',
        colorPreset: 'rainbow',
        textColor: '#ec4899',
        fontSize: 84,
        speed: 6,
      },
      {
        ...INITIAL_CONFIG,
        id: 'saved-3',
        text: 'TAXI 🚕 請搭乘',
        direction: 'static',
        isBlinking: true,
      },
    ];
  });

  // Save config to local storage
  useEffect(() => {
    try {
      localStorage.setItem('led_marquee_config', JSON.stringify(config));
    } catch {
      // ignore
    }
  }, [config]);

  // Save list to local storage
  useEffect(() => {
    try {
      localStorage.setItem('led_marquee_saved_list', JSON.stringify(savedList));
    } catch {
      // ignore
    }
  }, [savedList]);

  // Keyboard shortcut: 'F' for fullscreen, 'Space' for pause
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing inside input
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        if (isFullscreen) {
          handleCloseFullscreen();
        } else {
          handleOpenFullscreen();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen, handleCloseFullscreen]);

  const handleUpdateConfig = (partial: Partial<BannerConfig>) => {
    commitConfig({ ...shown, ...partial });
  };

  const handleSelectTemplate = (template: PresetTemplate) => {
    commitConfig({
      ...shown,
      text: template.text,
      ...template.config,
    });
  };

  const handleSaveCurrent = () => {
    const newItem: BannerConfig = {
      ...shown,
      id: `saved-${Date.now()}`,
    };
    setSavedList((prev) => [newItem, ...prev]);
  };

  const handleDeleteSaved = (id: string) => {
    setSavedList((prev) => prev.filter((item) => item.id !== id));
  };

  const isCurrentSaved = savedList.some(
    (item) => item.text.trim() === shown.text.trim() && item.colorPreset === shown.colorPreset
  );

  const handleShareLink = () => {
    const shareUrl = window.location.href;
    navigator.clipboard.writeText(shareUrl);
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 2000);
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans selection:bg-pink-500 selection:text-white pb-[calc(var(--sm-safe-bottom)+5rem)] md:pb-[calc(var(--sm-safe-bottom)+3rem)] pl-[var(--sm-safe-left)] pr-[var(--sm-safe-right)]">
      {/* Top Bar following Top Bar Contract: 3 zones */}
      <header className="sticky top-0 z-40 bg-zinc-950/85 backdrop-blur-md border-b border-zinc-800/80 px-3 sm:px-6 md:px-8 pt-[calc(var(--sm-safe-top)+0.625rem)] pb-2.5 sm:pt-[calc(var(--sm-safe-top)+0.875rem)] sm:pb-3.5 flex items-center justify-between gap-2 sm:gap-6">
        {/* Zone 1: Brand wordmark（窄螢幕放不下時名稱換行，右邊按鈕才不會被切掉） */}
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 sm:w-8 sm:h-8 shrink-0 rounded-lg bg-gradient-to-tr from-pink-500 via-amber-400 to-cyan-400 p-0.5 shadow-md shadow-pink-500/20">
            <div className="w-full h-full bg-zinc-950 rounded-[6px] flex items-center justify-center">
              <span className="text-[10px] sm:text-[11px] font-black tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-pink-400 to-amber-300">
                LED
              </span>
            </div>
          </div>
          <span className="text-sm sm:text-base font-bold tracking-tight text-zinc-100 leading-tight">
            {t.appName}
          </span>
        </div>

        {/* Zone 2: 4 single-line concise navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-xs font-medium text-zinc-400">
          <button
            onClick={() => setActiveTab('editor')}
            className={`transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'editor' ? 'text-zinc-100 font-semibold' : 'hover:text-zinc-200'
            }`}
          >
            {t.tabEditor}
          </button>
          <button
            onClick={() => setActiveTab('templates')}
            className={`transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'templates' ? 'text-zinc-100 font-semibold' : 'hover:text-zinc-200'
            }`}
          >
            {t.tabTemplates}
          </button>
          <button
            onClick={() => setActiveTab('saved')}
            className={`transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'saved' ? 'text-zinc-100 font-semibold' : 'hover:text-zinc-200'
            }`}
          >
            {t.tabSaved}
          </button>
        </nav>

        {/* Zone 3: Primary action + Language Switcher + PWA Install */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Language Selector */}
          <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-700/80 rounded-xl px-1.5 sm:px-2 py-1 sm:py-1.5 shadow-sm">
            <Globe className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <select
              value={currentLang}
              onChange={(e) => handleLanguageChange(e.target.value as SupportedLanguage)}
              aria-label={t.switchLanguage}
              className="bg-transparent text-[11px] sm:text-xs text-zinc-200 focus:outline-none cursor-pointer pr-0.5"
            >
              <option value="zh-TW" className="bg-zinc-900 text-zinc-100">繁體中文</option>
              <option value="en" className="bg-zinc-900 text-zinc-100">English</option>
              <option value="ja" className="bg-zinc-900 text-zinc-100">日本語</option>
              <option value="ko" className="bg-zinc-900 text-zinc-100">한국어</option>
              <option value="zh-CN" className="bg-zinc-900 text-zinc-100">简体中文</option>
            </select>
          </div>

          <PWAInstallButton lang={currentLang} />

          <button
            onClick={handleOpenFullscreen}
            className="flex items-center gap-1 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-500 hover:to-rose-500 text-white text-xs font-semibold shadow-lg shadow-pink-600/25 transition active:scale-95 whitespace-nowrap shrink-0"
            title={t.openFullscreen}
          >
            <Maximize2 className="w-3.5 h-3.5 shrink-0" />
            <span>{t.openFullscreen}</span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 md:px-8 py-5 md:py-8 space-y-6">
        {/* Real-time Stadium / Phone Live Preview Banner */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span className="flex items-center gap-1.5 font-medium text-zinc-300">
              <Smartphone className="w-3.5 h-3.5 text-pink-400" />
              {t.previewTitle}
            </span>
            <div className="flex items-center gap-3">
              <button
                onClick={handleShareLink}
                className="hover:text-zinc-200 flex items-center gap-1 transition"
                title={t.shareBanner}
              >
                {copiedShare ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Share2 className="w-3.5 h-3.5" />}
                <span>{copiedShare ? t.copied : t.shareBanner}</span>
              </button>
              <button
                onClick={() => commitConfig(INITIAL_CONFIG)}
                className="hover:text-zinc-200 flex items-center gap-1 transition"
                title={t.reset}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t.reset}</span>
              </button>
            </div>
          </div>

          {/* Electronic Billboard Frame */}
          <div className="relative group rounded-2xl md:rounded-3xl p-2.5 md:p-3 bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden">
            {/* Outer simulated bezel texture */}
            <div className="absolute inset-0 bg-gradient-to-b from-zinc-800/40 via-transparent to-zinc-950/60 pointer-events-none rounded-2xl md:rounded-3xl" />

            {/* Canvas viewport container */}
            <div className="relative h-44 sm:h-56 md:h-72 w-full rounded-xl md:rounded-2xl overflow-hidden bg-black border border-zinc-800/90 shadow-inner">
              <MarqueeCanvas config={shown} lang={currentLang} suspended={isFullscreen} />

              {/* Fast Fullscreen Button Hover Badge */}
              <button
                onClick={handleOpenFullscreen}
                className="absolute bottom-3 right-3 px-3 py-1.5 rounded-lg bg-pink-600/90 hover:bg-pink-500 text-white text-xs font-medium backdrop-blur-md shadow-lg flex items-center gap-1.5 transition active:scale-95"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>{t.fullCheerBanner}</span>
              </button>
            </div>
          </div>
        </section>

        {/* Workspace Mode Tabs (Mobile & Desktop) */}
        <div className="flex items-center gap-1 p-1 bg-zinc-900 border border-zinc-800 rounded-xl">
          <button
            onClick={() => setActiveTab('editor')}
            className={`flex-1 py-2 text-xs font-medium rounded-lg transition flex items-center justify-center gap-1.5 ${
              activeTab === 'editor'
                ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            {t.tabEditor}
          </button>
          <button
            onClick={() => setActiveTab('templates')}
            className={`flex-1 py-2 text-xs font-medium rounded-lg transition flex items-center justify-center gap-1.5 ${
              activeTab === 'templates'
                ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            {t.tabTemplates}
          </button>
          <button
            onClick={() => setActiveTab('saved')}
            className={`flex-1 py-2 text-xs font-medium rounded-lg transition flex items-center justify-center gap-1.5 ${
              activeTab === 'saved'
                ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            {t.tabSaved} ({savedList.length})
          </button>
        </div>

        {/* Tab Content Panels */}
        <div className="bg-zinc-925/70 rounded-2xl border border-zinc-800/80 p-4 md:p-6 shadow-xl">
          {activeTab === 'editor' && (
            <EditorControls config={shown} onChange={handleUpdateConfig} lang={currentLang} />
          )}

          {activeTab === 'templates' && (
            <TemplatePicker
              onSelectTemplate={(tpl) => {
                handleSelectTemplate(tpl);
                setActiveTab('editor');
              }}
              lang={currentLang}
            />
          )}

          {activeTab === 'saved' && (
            <SavedBanners
              savedList={savedList}
              onSelect={(item) => {
                commitConfig(item);
                setActiveTab('editor');
              }}
              onDelete={handleDeleteSaved}
              onSaveCurrent={handleSaveCurrent}
              isCurrentSaved={isCurrentSaved}
              lang={currentLang}
            />
          )}
        </div>

        {/* 橫幅廣告：放在設定面板下方的內容裡，不固定在畫面底部（只在 Android App 內出現） */}
        <AdBannerSlot suspended={isFullscreen} privacyLabel={t.adPrivacySettings} />

        <OwnApps t={t} />

      </main>

      {/* Mobile Sticky Bottom CTA Bar (<15% viewport height cap) */}
      <div className="fixed bottom-0 left-0 right-0 pt-3 pb-[calc(var(--sm-safe-bottom)+0.75rem)] pl-[calc(var(--sm-safe-left)+0.75rem)] pr-[calc(var(--sm-safe-right)+0.75rem)] bg-zinc-950/90 backdrop-blur-md border-t border-zinc-800 md:hidden z-30 flex items-center gap-2.5">
        <button
          onClick={handleOpenFullscreen}
          className="flex-1 h-11 rounded-xl bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-500 hover:to-rose-500 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-pink-600/25 active:scale-[0.98] transition"
        >
          <Maximize2 className="w-4 h-4" />
          <span>{t.openFullscreen}</span>
        </button>
      </div>

      {/* Fullscreen Overlay Mode */}
      {isFullscreen && (
        <FullscreenDisplay
          config={shown}
          onClose={handleCloseFullscreen}
          onUpdateConfig={guest ? (partial) => setGuest((prev) => (prev ? { ...prev, ...partial } : prev)) : handleUpdateConfig}
          lang={currentLang}
        />
      )}

    </div>
  );
}
