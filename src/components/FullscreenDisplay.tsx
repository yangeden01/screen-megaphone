import React, { useState, useEffect, useRef, useCallback } from 'react';
import { BannerConfig } from '../types/banner';
import { MarqueeCanvas } from './MarqueeCanvas';
import { useWakeLock } from '../hooks/useWakeLock';
import { 
  X, 
  Play, 
  Pause, 
  RotateCw, 
  Sparkles, 
  Sun, 
  Maximize2, 
  Minimize2, 
  FlipHorizontal,
  Zap,
  Gauge
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { translations, SupportedLanguage } from '../i18n/translations';

interface FullscreenDisplayProps {
  config: BannerConfig;
  onClose: () => void;
  onUpdateConfig: (partial: Partial<BannerConfig>) => void;
  lang?: SupportedLanguage;
}

export const FullscreenDisplay: React.FC<FullscreenDisplayProps> = ({
  config,
  onClose,
  onUpdateConfig,
  lang = 'zh-TW',
}) => {
  const t = translations[lang];
  const [isPaused, setIsPaused] = useState(false);
  const [showHUD, setShowHUD] = useState(true);
  const [isForcedLandscape, setIsForcedLandscape] = useState(false);
  // 強制橫向時用到的視窗尺寸（不用 dvh/dvw，舊版 Android WebView 不支援）
  const [viewport, setViewport] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);
  const [brightness, setBrightness] = useState(100);
  const [isStrobing, setIsStrobing] = useState(false);
  const hideTimerRef = useRef<number | null>(null);

  // Screen Wake Lock
  const { requestLock, releaseLock, isLocked } = useWakeLock();

  const handleExit = useCallback((e?: React.SyntheticEvent) => {
    if (e) {
      e.stopPropagation();
    }
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    onClose();
  }, [onClose]);

  useEffect(() => {
    // Request wake lock on enter
    requestLock();

    // Try native fullscreen if available
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleExit();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    // Listen to native browser fullscreen exit (e.g., Android back button or notification swipe)
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        onClose();
      }
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      releaseLock();
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, [requestLock, releaseLock, onClose, handleExit]);

  // Auto-hide HUD after 3 seconds of inactivity
  const resetHideTimer = useCallback(() => {
    setShowHUD(true);
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = window.setTimeout(() => {
      setShowHUD(false);
    }, 2800);
  }, []);

  useEffect(() => {
    resetHideTimer();
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [resetHideTimer]);

  // Flashlight / Strobe effect
  useEffect(() => {
    if (!isStrobing) return;
    const interval = setInterval(() => {
      setBrightness((prev) => (prev === 100 ? 20 : 100));
    }, 120);
    return () => {
      clearInterval(interval);
      setBrightness(100);
    };
  }, [isStrobing]);

  const cheerIntervalRef = useRef<number | null>(null);

  // Clean up cheer interval on unmount
  useEffect(() => {
    return () => {
      if (cheerIntervalRef.current) {
        clearInterval(cheerIntervalRef.current);
      }
    };
  }, []);

  // 全螢幕點畫面只叫出控制列，不暫停跑馬燈（暫停只用控制列的按鈕）。
  // 控制列隱藏時（透明但仍可點）的第一下只用來叫出控制列，不觸發底下的按鈕，避免誤按離開或暫停。
  const hudHiddenAtPointerDownRef = useRef(false);
  const handlePointerDownCapture = () => {
    hudHiddenAtPointerDownRef.current = !showHUD;
  };
  const handleClickCapture = (e: React.MouseEvent) => {
    if (hudHiddenAtPointerDownRef.current) {
      hudHiddenAtPointerDownRef.current = false;
      e.stopPropagation();
      e.preventDefault();
      resetHideTimer();
    }
  };

  const handleScreenClick = () => {
    resetHideTimer();
  };

  const handleConfettiCheer = (e: React.MouseEvent) => {
    e.stopPropagation();

    // Clear any existing firework sequence
    if (cheerIntervalRef.current) {
      clearInterval(cheerIntervalRef.current);
      cheerIntervalRef.current = null;
    }

    let burstCount = 0;
    const totalBursts = 100;

    // Consecutive 100-burst fireworks cheer celebration (as requested by user)
    cheerIntervalRef.current = window.setInterval(() => {
      burstCount++;

      // Alternating fireworks trajectory from left cannon, right cannon, and center
      const originX = burstCount % 3 === 0 ? 0.5 : burstCount % 2 === 0 ? 0.15 : 0.85;
      const angle = burstCount % 3 === 0 ? 90 : burstCount % 2 === 0 ? 60 : 120;

      confetti({
        // 維持 100 連發；每發粒子數減少、壽命縮短，避免中低階手機卡頓
        particleCount: 28 + Math.floor(Math.random() * 18),
        angle: angle + (Math.random() * 20 - 10),
        spread: 60 + Math.random() * 30,
        origin: { x: originX, y: 0.75 + Math.random() * 0.15 },
        colors: ['#ff0055', '#00ffcc', '#ffcc00', '#3b82f6', '#a855f7', '#ff3366', '#00ff88'],
        startVelocity: 35 + Math.random() * 20,
        ticks: 150,
        disableForReducedMotion: true,
        gravity: 0.9,
      });

      if (burstCount >= totalBursts) {
        if (cheerIntervalRef.current) {
          clearInterval(cheerIntervalRef.current);
          cheerIntervalRef.current = null;
        }
      }
    }, 120); // 100 bursts over ~12s of non-stop celebratory atmosphere!
  };

  return (
    <div
      onPointerDownCapture={handlePointerDownCapture}
      onClickCapture={handleClickCapture}
      onClick={handleScreenClick}
      onMouseMove={resetHideTimer}
      onTouchStart={resetHideTimer}
      className="fixed inset-0 w-screen h-screen z-50 bg-black flex items-center justify-center overflow-hidden cursor-pointer select-none m-0 p-0"
      // 亮度 100% 時不套濾鏡：全螢幕套 filter 會讓每一格多一次整個畫面的合成
      style={brightness < 100 ? { filter: `brightness(${brightness}%)` } : undefined}
    >
      {/* Marquee Display Canvas Container */}
      {/* 強制橫向：把畫布排成「螢幕高 × 螢幕寬」的橫向尺寸再轉 90 度，
          手機直拿、側過來看時文字沿著長邊顯示 */}
      <div
        className={isForcedLandscape ? 'absolute' : 'absolute inset-0 w-full h-full'}
        style={
          isForcedLandscape
            ? {
                width: viewport.h,
                height: viewport.w,
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%) rotate(90deg)',
              }
            : undefined
        }
      >
        <MarqueeCanvas
          config={config}
          isPaused={isPaused}
          lang={lang}
        />
      </div>

      {/* Floating HUD Controls Overlay */}
      <div
        className={`absolute inset-0 pointer-events-none transition-opacity duration-300 flex flex-col justify-between p-4 md:p-6 ${
          showHUD ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {/* Top bar controls */}
        <div className="flex items-center justify-between pointer-events-auto">
          <div className="flex items-center gap-2 bg-zinc-900/85 backdrop-blur-md px-3 py-1.5 rounded-full border border-zinc-700/60 text-xs text-zinc-300 shadow-xl">
            <span className={`w-2 h-2 rounded-full ${isLocked ? 'bg-emerald-400' : 'bg-zinc-500'}`} />
            <span>{isLocked ? t.screenAlwaysOn : t.holdingSign}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleConfettiCheer}
              className="p-2.5 rounded-full bg-pink-600/90 hover:bg-pink-500 text-white shadow-xl transition-transform active:scale-90"
              title={t.confettiCheer}
            >
              <Sparkles className="w-5 h-5" />
            </button>

            <button
              onClick={(e) => {
                e.stopPropagation();
                setIsForcedLandscape((prev) => !prev);
              }}
              className="p-2.5 rounded-full bg-zinc-900/90 hover:bg-zinc-800 text-zinc-200 border border-zinc-700/60 shadow-xl transition-transform active:scale-90"
              title={t.toggleLandscape}
            >
              <RotateCw className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={handleExit}
              className="p-2.5 rounded-full bg-red-600/90 hover:bg-red-500 text-white shadow-xl transition-transform active:scale-90"
              title={t.exitFullscreen}
              aria-label={t.exitFullscreen}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Bottom bar quick controls */}
        <div className="self-center bg-zinc-950/90 backdrop-blur-xl border border-zinc-800 px-4 py-2.5 rounded-2xl shadow-2xl flex items-center gap-3 md:gap-5 pointer-events-auto">
          {/* Pause / Play */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIsPaused((prev) => !prev);
            }}
            className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 transition active:scale-95"
            title={isPaused ? t.playing : t.paused}
          >
            {isPaused ? <Play className="w-5 h-5 fill-current" /> : <Pause className="w-5 h-5 fill-current" />}
          </button>

          {/* Speed adjuster */}
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Gauge className="w-4 h-4 text-zinc-300" />
            <input
              type="range"
              min="1"
              max="10"
              value={config.speed}
              onChange={(e) => {
                e.stopPropagation();
                onUpdateConfig({ speed: Number(e.target.value) });
              }}
              className="w-20 md:w-28 accent-pink-500 cursor-pointer"
            />
            <span className="font-mono text-zinc-200 w-5 text-right">{config.speed}x</span>
          </div>

          <div className="h-4 w-px bg-zinc-800" />

          {/* Mirror toggle */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onUpdateConfig({ isMirrored: !config.isMirrored });
            }}
            className={`p-2 rounded-xl border transition ${
              config.isMirrored
                ? 'bg-cyan-500/20 border-cyan-500 text-cyan-300'
                : 'bg-zinc-800/80 border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
            title={t.mirrorText}
          >
            <FlipHorizontal className="w-4 h-4" />
          </button>

          {/* Strobe flash toggle */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIsStrobing((prev) => !prev);
            }}
            className={`p-2 rounded-xl border transition ${
              isStrobing
                ? 'bg-amber-500/20 border-amber-500 text-amber-300 animate-pulse'
                : 'bg-zinc-800/80 border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
            title={t.strobeFlash}
          >
            <Zap className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
