// What kind of device and window the app is running in.
import { S } from './store';

const media = (query: string): boolean => typeof matchMedia === 'function' && matchMedia(query).matches;

/** Installed to the home screen (or opened as an app window). */
export const isStandalone = (): boolean =>
  media('(display-mode: standalone)') || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const isIOS = (): boolean =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const reducedMotion = (): boolean => media('(prefers-reduced-motion: reduce)');

/** The layout with the navigation rail at the side. */
export const isWide = (): boolean => media('(min-width: 1000px)');

/** A phone or tablet that can vibrate. (Desktop browsers have the function and nothing to shake.) */
export const canVibrate = (): boolean => typeof navigator.vibrate === 'function' && media('(pointer: coarse)');

/** A short buzz on a mistake, where the device can and the user has not turned it off. */
export function buzz(pattern: number | number[] = 12): void {
  if (S.cfg.haptics === false) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Not allowed here; nothing to do.
  }
}
