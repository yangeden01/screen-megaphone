import React, { useRef, useEffect, useState, useCallback } from 'react';
import { BannerConfig } from '../types/banner';
import { SupportedLanguage, translations } from '../i18n/translations';
import { resolveCanvasFont, fontSizeToHeightRatio } from '../utils/fontHelper';

interface MarqueeCanvasProps {
  config: BannerConfig;
  isPaused?: boolean;
  className?: string;
  onTogglePause?: () => void;
  lang?: SupportedLanguage;
  /** 為 true 時停止繪製（例如全螢幕蓋住編輯頁預覽時），省電 */
  suspended?: boolean;
}

// 發光 LED 點的預繪圖（每種顏色一張），避免每一幀對每顆點做 shadowBlur
type DotSprite = { canvas: HTMLCanvasElement; half: number };

export const MarqueeCanvas: React.FC<MarqueeCanvasProps> = ({
  config,
  isPaused = false,
  className = '',
  onTogglePause,
  lang = 'zh-TW',
  suspended = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const animFrameIdRef = useRef<number | null>(null);
  
  // Internal state for position and animation tick
  const scrollPosRef = useRef<number>(0);
  const bounceDirRef = useRef<number>(-1); // -1 for left, 1 for right
  const lastTimeRef = useRef<number>(0);
  const blinkStateRef = useRef<boolean>(true);
  const blinkTimerRef = useRef<number>(0);
  const rainbowOffsetRef = useRef<number>(0);

  // 背景格點只在尺寸或點距改變時重畫一次
  const gridCacheRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null);
  // 發光點預繪圖快取，key = 顏色|點大小|光暈|dpr
  const spriteCacheRef = useRef<Map<string, DotSprite>>(new Map());
  // 字體載入完成後遞增，觸發重新繪製
  const [fontsReadyTick, setFontsReadyTick] = useState(0);

  // Measure container size
  const [dimensions, setDimensions] = useState({ width: 800, height: 400 });

  // Update canvas size on resize
  useEffect(() => {
    const updateSize = () => {
      if (containerRef.current) {
        const { clientWidth, clientHeight } = containerRef.current;
        if (clientWidth > 0 && clientHeight > 0) {
          setDimensions({ width: clientWidth, height: clientHeight });
        }
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    if (containerRef.current) {
      observer.observe(containerRef.current);
    }

    const handleOrientation = () => {
      updateSize();
      setTimeout(updateSize, 80);
      setTimeout(updateSize, 200);
      setTimeout(updateSize, 400);
    };

    window.addEventListener('resize', handleOrientation);
    window.addEventListener('orientationchange', handleOrientation);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', handleOrientation);
      window.removeEventListener('orientationchange', handleOrientation);
    };
  }, []);

  // Compute text color or rainbow gradient
  const getRainbowColor = useCallback((xPercent: number, timeOffset: number) => {
    // 量化到 10 度一階，讓點陣模式的發光點預繪圖可以重複使用
    const hue = Math.round(((xPercent * 360 + timeOffset * 70) % 360) / 10) * 10;
    return `hsl(${hue}, 100%, 60%)`;
  }, []);

  // 確保畫布用到的字體已載入：Canvas 本身不會觸發網頁字體下載，
  // 要主動 load，載入完成後重新開始繪製迴圈，避免一直停在預設字體。
  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts?.load) return;
    let cancelled = false;
    const { fontString } = resolveCanvasFont(config.fontFamily, lang, 48);
    document.fonts
      .load(fontString, config.text || 'A')
      .then((faces) => {
        if (!cancelled && faces.length > 0) setFontsReadyTick((n) => n + 1);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [config.fontFamily, config.text, lang]);

  const getDotSprite = useCallback(
    (color: string, dotSize: number, glow: number, dpr: number): DotSprite => {
      const key = `${color}|${dotSize}|${glow}|${dpr}`;
      const cache = spriteCacheRef.current;
      const hit = cache.get(key);
      if (hit) return hit;

      // 以最大亮度（半徑 = dotSize/2 * 1.2）預繪，繪製時再依亮度縮放
      const radius = (dotSize / 2) * 1.2;
      const blur = glow > 0 ? glow * 2.5 : 0;
      const half = Math.ceil(radius + blur * 1.5 + 2);
      const c = document.createElement('canvas');
      c.width = c.height = Math.ceil(half * 2 * dpr);
      const g = c.getContext('2d');
      if (g) {
        g.scale(dpr, dpr);
        if (blur > 0) {
          g.shadowColor = color;
          g.shadowBlur = blur * dpr;
        }
        g.fillStyle = color;
        g.beginPath();
        g.arc(half, half, Math.max(1, radius), 0, Math.PI * 2);
        g.fill();
        g.shadowBlur = 0;
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(half - radius * 0.25, half - radius * 0.25, radius * 0.35, 0, Math.PI * 2);
        g.fill();
      }
      const sprite = { canvas: c, half };
      if (cache.size > 200) cache.clear();
      cache.set(key, sprite);
      return sprite;
    },
    []
  );

  // Main rendering loop
  // 效能原則（SMG-14）：會發光、會模糊的部分只在設定或尺寸改變時畫一次存起來，
  // 每一格只搬動位置；不在每一格量字寬、設字型、讀回像素。
  useEffect(() => {
    if (suspended) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    // Set canvas internal resolution to handle DPR cleanly
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = dimensions.width;
    const h = dimensions.height;

    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);

    const text = config.text;
    const hasText = text.trim().length > 0;

    // ---- 文字排版：只算一次 ----
    // 字級依畫面短邊自動縮放：橫向時撐滿高度；直向時不會大到一次只看到一個字
    let currentFontSize = Math.max(12, Math.min(w, h) * fontSizeToHeightRatio(config.fontSize));
    let { fontString } = resolveCanvasFont(config.fontFamily, lang, currentFontSize);
    ctx.font = fontString;
    let textWidth = ctx.measureText(text).width;

    // 不捲動的模式（置中、閃爍、來回）文字必須完整放進畫面，太寬就縮小
    const mustFitWidth =
      config.direction === 'static' || config.direction === 'blink' || config.direction === 'bounce';
    const maxWidth = w * 0.92;
    if (mustFitWidth && textWidth > maxWidth && textWidth > 0) {
      currentFontSize = Math.max(12, currentFontSize * (maxWidth / textWidth));
      ({ fontString } = resolveCanvasFont(config.fontFamily, lang, currentFontSize));
      ctx.font = fontString;
      textWidth = ctx.measureText(text).width;
    }
    ctx.textBaseline = 'middle';

    // 畫布單邊上限（舊手機超過會畫不出來或吃太多記憶體）
    const LAYER_MAX = 8192;

    // ---- 發光／陰影層快取（霓虹、3D 描邊、純淨平滑）----
    // 低解析度預繪：光暈本來就是模糊的，降解析度看不出差別；清晰的字身每格另外畫。
    type GlowLayer = { canvas: HTMLCanvasElement; pad: number; cssW: number; cssH: number };
    const strokeWidth = Math.max(4, Math.round(currentFontSize / 9));
    const offset3D = Math.max(3, Math.round(currentFontSize / 18));
    const glowLayers = new Map<string, GlowLayer>();
    const getGlowLayer = (kind: 'neon' | 'outline' | 'clean', color: string): GlowLayer => {
      const cacheKey = `${kind}|${color}`;
      const hit = glowLayers.get(cacheKey);
      if (hit) return hit;

      const glow = config.glowIntensity;
      // 裝置像素，與原本畫法相同
      const maxBlur = kind === 'neon' ? glow * 5 : kind === 'outline' ? glow * 2.2 : glow * 1.2;
      const extra = kind === 'outline' ? strokeWidth + 4 + offset3D : kind === 'clean' ? 4 : 0;
      const pad = Math.ceil((maxBlur / dpr) * 1.6 + extra + currentFontSize * 0.15 + 4);
      const cssW = textWidth + pad * 2;
      const cssH = currentFontSize * 1.3 + pad * 2;
      const s = Math.min(0.5, LAYER_MAX / cssW, LAYER_MAX / cssH);

      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.ceil(cssW * s));
      c.height = Math.max(1, Math.ceil(cssH * s));
      const g = c.getContext('2d');
      if (g) {
        g.scale(s, s);
        g.font = fontString;
        g.textBaseline = 'middle';
        const cy = cssH / 2;
        // shadowBlur 不受縮放影響，要自己換算成這張圖的像素
        const blurScale = s / dpr;
        if (kind === 'neon') {
          const passes = [glow * 5, glow * 3, glow * 1.5, Math.max(2, glow * 0.8)];
          for (const blur of passes) {
            g.shadowColor = color;
            g.shadowBlur = blur * blurScale;
            g.fillStyle = color;
            g.fillText(text, pad, cy);
          }
        } else if (kind === 'clean') {
          // 只要偏右下的黑色陰影；字身每格另外畫清晰的
          g.shadowColor = 'rgba(0, 0, 0, 0.95)';
          g.shadowBlur = glow > 0 ? glow * 1.2 * blurScale : 0;
          g.shadowOffsetX = 3 * blurScale;
          g.shadowOffsetY = 3 * blurScale;
          g.fillStyle = 'rgba(0, 0, 0, 0.95)';
          g.fillText(text, pad, cy);
        } else {
          g.strokeStyle = 'rgba(0, 0, 0, 0.95)';
          g.lineWidth = strokeWidth + 4;
          g.lineJoin = 'round';
          g.lineCap = 'round';
          g.miterLimit = 2;
          g.shadowColor = color;
          g.shadowBlur = glow * 2.2 * blurScale;
          g.strokeText(text, pad + offset3D, cy + offset3D);
        }
      }
      const layer = { canvas: c, pad, cssW, cssH };
      glowLayers.set(cacheKey, layer);
      return layer;
    };

    // ---- 邊框快取 ----
    let borderLayer: HTMLCanvasElement | null = null;
    if (config.hasBorder) {
      const bc = document.createElement('canvas');
      bc.width = Math.ceil(w * dpr);
      bc.height = Math.ceil(h * dpr);
      const g = bc.getContext('2d');
      if (g) {
        g.scale(dpr, dpr);
        g.shadowBlur = 12;
        g.shadowColor = config.borderColor || '#38bdf8';
        g.strokeStyle = config.borderColor || '#38bdf8';
        g.lineWidth = 4;
        g.strokeRect(6, 6, w - 12, h - 12);
      }
      borderLayer = bc;
    }

    // ---- LED 點陣：文字亮點分布預先算好 ----
    // 每一格只依捲動位置平移；保留 4 種次格位移，移動仍然平順。
    const dotPitch = Math.max(config.dotSize + config.dotGap, 6);
    const bgCols = Math.ceil(w / dotPitch);
    const bgRows = Math.ceil(h / dotPitch);
    const pitch = config.dotSize + config.dotGap;
    const matrixCols = Math.ceil(w / pitch);
    const matrixRows = Math.ceil(h / pitch);
    const LED_PHASES = 4;
    let ledMasks: Uint8Array[] | null = null;
    let maskCols = 0;
    let maskMargin = 0;
    if (config.renderMode === 'led-matrix' && hasText) {
      const gridFontSize = currentFontSize / pitch;
      maskMargin = Math.ceil(gridFontSize * 0.15) + 2;
      maskCols = Math.min(LAYER_MAX, Math.ceil(textWidth / pitch + gridFontSize * 0.3) + maskMargin * 2);
      const mc = document.createElement('canvas');
      mc.width = Math.max(1, maskCols);
      mc.height = Math.max(1, matrixRows);
      const m = mc.getContext('2d', { willReadFrequently: true });
      if (m) {
        const { fontString: gridFont } = resolveCanvasFont(config.fontFamily, lang, gridFontSize);
        ledMasks = [];
        for (let p = 0; p < LED_PHASES; p++) {
          m.fillStyle = '#000000';
          m.fillRect(0, 0, mc.width, mc.height);
          m.font = gridFont;
          m.textBaseline = 'middle';
          m.fillStyle = '#ffffff';
          m.fillText(text, maskMargin + p / LED_PHASES, matrixRows / 2);
          const data = m.getImageData(0, 0, mc.width, mc.height).data;
          const mask = new Uint8Array(mc.width * mc.height);
          for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4];
          ledMasks.push(mask);
        }
        maskCols = mc.width;
      }
    }

    const getFillStyle = (time: number): string | CanvasGradient => {
      if (config.colorPreset === 'rainbow') {
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        for (let i = 0; i <= 6; i++) {
          const stop = i / 6;
          const hue = (stop * 360 + rainbowOffsetRef.current * 80) % 360;
          grad.addColorStop(stop, `hsl(${hue}, 100%, 65%)`);
        }
        return grad;
      }
      if (config.colorPreset === 'police-strobe') {
        const strobeToggle = Math.floor(time * 0.006) % 2 === 0;
        return strobeToggle ? '#ef4444' : '#3b82f6';
      }
      return config.textColor;
    };

    const render = (time: number) => {
      if (!lastTimeRef.current) lastTimeRef.current = time;
      const deltaTime = (time - lastTimeRef.current) / 1000;
      lastTimeRef.current = time;

      // Handle blink state
      if (config.isBlinking) {
        blinkTimerRef.current += deltaTime * config.blinkSpeed * 2.5;
        if (blinkTimerRef.current >= 1) {
          blinkStateRef.current = !blinkStateRef.current;
          blinkTimerRef.current = 0;
        }
      } else {
        blinkStateRef.current = true;
      }

      // Rainbow tick
      rainbowOffsetRef.current += deltaTime * 0.8;

      // Clear background
      ctx.fillStyle = config.backgroundColor || '#09090b';
      ctx.fillRect(0, 0, w, h);

      // Handle mirroring
      ctx.save();
      if (config.isMirrored) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }

      // Render dot matrix pattern if in LED matrix mode
      if (config.renderMode === 'led-matrix') {
        const gridKey = `${w}x${h}@${dpr}|${dotPitch}|${config.dotSize}`;
        let grid = gridCacheRef.current;
        if (!grid || grid.key !== gridKey) {
          const gc = document.createElement('canvas');
          gc.width = Math.ceil(w * dpr);
          gc.height = Math.ceil(h * dpr);
          const g = gc.getContext('2d');
          if (g) {
            g.scale(dpr, dpr);
            g.fillStyle = 'rgba(255, 255, 255, 0.06)';
            const dotR = Math.max(0.5, config.dotSize / 2 - 0.5);
            g.beginPath();
            for (let r = 0; r < bgRows; r++) {
              for (let c = 0; c < bgCols; c++) {
                const cx = c * dotPitch + dotPitch / 2;
                const cy = r * dotPitch + dotPitch / 2;
                g.moveTo(cx + dotR, cy);
                g.arc(cx, cy, dotR, 0, Math.PI * 2);
              }
            }
            g.fill();
          }
          grid = { key: gridKey, canvas: gc };
          gridCacheRef.current = grid;
        }
        ctx.drawImage(grid.canvas, 0, 0, w, h);
      } else if (config.renderMode === 'pixel-art') {
        // Subtle 8-bit retro arcade background grid lines
        const blockSize = Math.max(3, Math.min(8, Math.round(config.fontSize / 15)));
        const gridRows = Math.ceil(h / blockSize);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.02)';
        for (let r = 0; r < gridRows; r += 2) {
          ctx.fillRect(0, r * blockSize, w, 1);
        }
      }

      // Calculate speed
      const baseSpeed = config.speed * 80; // pixels per sec
      const moveDelta = isPaused ? 0 : baseSpeed * deltaTime;

      // Update position based on direction
      if (config.direction === 'left') {
        scrollPosRef.current -= moveDelta;
        if (scrollPosRef.current < -textWidth - 40) {
          scrollPosRef.current = w + 40;
        }
      } else if (config.direction === 'right') {
        scrollPosRef.current += moveDelta;
        if (scrollPosRef.current > w + 40) {
          scrollPosRef.current = -textWidth - 40;
        }
      } else if (config.direction === 'static') {
        scrollPosRef.current = (w - textWidth) / 2;
      } else if (config.direction === 'bounce') {
        scrollPosRef.current += moveDelta * bounceDirRef.current;
        if (scrollPosRef.current <= 20) {
          scrollPosRef.current = 20;
          bounceDirRef.current = 1;
        } else if (scrollPosRef.current + textWidth >= w - 20) {
          scrollPosRef.current = Math.max(20, w - 20 - textWidth);
          bounceDirRef.current = -1;
        }
      } else if (config.direction === 'blink') {
        scrollPosRef.current = (w - textWidth) / 2;
      }

      const textX = scrollPosRef.current;
      const textY = h / 2;

      // If blinking and currently off, skip drawing the text
      const shouldDrawText = !config.isBlinking || blinkStateRef.current;

      if (shouldDrawText && hasText) {
        if (config.renderMode === 'led-matrix') {
          // ========================================================
          // MODE 1: PHYSICAL LED DOT-MATRIX DIODE RENDERER
          // 亮點分布已預先算好，這裡只依位置平移、貼上預繪的發光點
          // ========================================================
          if (ledMasks) {
            const base = textX / pitch;
            let originCol = Math.floor(base);
            let phase = Math.round((base - originCol) * LED_PHASES);
            if (phase >= LED_PHASES) {
              phase = 0;
              originCol += 1;
            }
            const mask = ledMasks[phase];
            // 畫面第 c 欄 = 預算圖第 (c - originCol + maskMargin) 欄
            const shift = originCol - maskMargin;
            const mStart = Math.max(0, -shift);
            const mEnd = Math.min(maskCols, matrixCols - shift);
            const fullRadius = (config.dotSize / 2) * 1.2;
            const strobeToggle = Math.floor(time * 0.006) % 2 === 0;
            const plainSprite =
              config.colorPreset !== 'rainbow' && config.colorPreset !== 'police-strobe'
                ? getDotSprite(config.textColor, config.dotSize, config.glowIntensity, dpr)
                : null;

            for (let m = mStart; m < mEnd; m++) {
              const c = m + shift;
              let sprite = plainSprite;
              if (!sprite) {
                let litColor: string;
                if (config.colorPreset === 'rainbow') {
                  litColor = getRainbowColor(c / matrixCols, rainbowOffsetRef.current);
                } else {
                  const isLeftHalf = c < matrixCols / 2;
                  litColor = strobeToggle
                    ? (isLeftHalf ? '#ef4444' : '#3b82f6')
                    : (isLeftHalf ? '#3b82f6' : '#ef4444');
                }
                sprite = getDotSprite(litColor, config.dotSize, config.glowIntensity, dpr);
              }
              const cx = c * pitch + pitch / 2;
              for (let r = 0; r < matrixRows; r++) {
                const v = mask[r * maskCols + m];
                if (v > 45) {
                  const brightness = v / 255;
                  if (brightness <= 0.18) continue;
                  const cy = r * pitch + pitch / 2;
                  const dotRadius = (config.dotSize / 2) * Math.min(1.2, brightness * 1.1);
                  const scale = Math.max(1, dotRadius) / fullRadius;
                  const size = sprite.half * 2 * scale;
                  ctx.drawImage(sprite.canvas, cx - size / 2, cy - size / 2, size, size);
                }
              }
            }
          }
        } else if (config.renderMode === 'outline-stroke' || config.renderMode === 'pixel-art') {
          // ========================================================
          // MODE 2: 3D DUO-TONE OUTLINE STROKE (雙色立體描邊)
          // 發光的立體陰影用預繪圖；清晰的描邊與字身每格畫
          // ========================================================
          const fillStyle = getFillStyle(time);
          const shadowColor = typeof fillStyle === 'string' ? fillStyle : '#f43f5e';
          const layer = getGlowLayer('outline', shadowColor);
          ctx.drawImage(layer.canvas, textX - layer.pad, textY - layer.cssH / 2, layer.cssW, layer.cssH);

          ctx.save();
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.miterLimit = 2;

          // Thick contrasting black outline: keeps Chinese characters razor-sharp!
          ctx.strokeStyle = '#000000';
          ctx.lineWidth = strokeWidth;
          ctx.strokeText(text, textX, textY);

          // Inner neon highlight border
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
          ctx.lineWidth = Math.max(1.5, strokeWidth * 0.28);
          ctx.strokeText(text, textX, textY);

          // Vibrant foreground fill
          ctx.fillStyle = fillStyle;
          ctx.fillText(text, textX, textY);

          ctx.restore();
        } else if (config.renderMode === 'neon-glow') {
          // ========================================================
          // MODE 3: VECTOR NEON TUBE GLOW
          // 多層光暈用預繪圖，每格只貼圖＋畫一次清晰的燈管字身
          // ========================================================
          const fillStyle = getFillStyle(time);
          const glowColor = typeof fillStyle === 'string' ? fillStyle : '#ec4899';
          const layer = getGlowLayer('neon', glowColor);
          ctx.drawImage(layer.canvas, textX - layer.pad, textY - layer.cssH / 2, layer.cssW, layer.cssH);

          ctx.fillStyle = fillStyle;
          ctx.fillText(text, textX, textY);
        } else {
          // ========================================================
          // MODE 4: CLEAN (ULTRA CONTRAST)
          // Razor-sharp modern vector typography, crisp edges, ultra-high readability
          // ========================================================
          // 陰影用預繪圖，字身每格畫兩次（與原本一樣，邊緣更紮實）
          const fillStyle = getFillStyle(time);
          const layer = getGlowLayer('clean', 'shadow');
          ctx.drawImage(layer.canvas, textX - layer.pad, textY - layer.cssH / 2, layer.cssW, layer.cssH);

          ctx.fillStyle = fillStyle;
          ctx.fillText(text, textX, textY);
          ctx.fillText(text, textX, textY);
        }
      }

      // Draw optional decorative border（預繪）
      if (borderLayer) {
        ctx.drawImage(borderLayer, 0, 0, w, h);
      }

      ctx.restore();

      // Next frame
      animFrameIdRef.current = requestAnimationFrame(render);
    };

    animFrameIdRef.current = requestAnimationFrame(render);

    return () => {
      if (animFrameIdRef.current) {
        cancelAnimationFrame(animFrameIdRef.current);
      }
    };
  }, [
    dimensions,
    config,
    isPaused,
    getRainbowColor,
    getDotSprite,
    lang,
    suspended,
    fontsReadyTick,
  ]);

  return (
    <div
      ref={containerRef}
      onClick={onTogglePause}
      className={`relative w-full h-full overflow-hidden select-none cursor-pointer ${className}`}
      title={translations[lang]?.previewTitle || '點擊暫停 / 播放'}
    >
      <canvas
        ref={canvasRef}
        className="w-full h-full block"
        style={{ imageRendering: config.renderMode === 'pixel-art' ? 'pixelated' : 'auto' }}
      />
      {isPaused && (
        <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-md bg-black/80 backdrop-blur-sm border border-zinc-700/60 text-xs font-mono text-zinc-300 flex items-center gap-1.5 shadow-lg pointer-events-none">
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
          {translations[lang]?.paused || '已暫停'}
        </div>
      )}
    </div>
  );
};
