import type { BannerConfig } from '../types/banner';

/** 從「日月記得」帶進來的文字：不寫進 localStorage；使用者在設定頁改了才併入自己的設定。 */
export type GuestBanner = Pick<BannerConfig, 'text'> & Partial<BannerConfig>;

/** 靜止、閃爍、來回會把整段縮到一個畫面寬；字多時改成捲動才看得清楚。 */
const FITS_ON_SCREEN = 12;

/** 沿用使用者上次的顏色與特效；空白內容回傳 null。 */
export const guestBanner = (raw: string | null | undefined, own: BannerConfig): GuestBanner | null => {
  const text = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return {
    text,
    isMirrored: false,
    direction: [...text].length > FITS_ON_SCREEN ? 'left' : own.direction,
  };
};
