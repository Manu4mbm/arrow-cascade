import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import type { ThemeName } from './types';

export const isNative = Capacitor.isNativePlatform();

let hapticsEnabled = true;

export function setHapticsEnabled(enabled: boolean): void {
  hapticsEnabled = enabled;
}

export async function initNativeShell(theme: ThemeName): Promise<void> {
  if (!isNative) return;
  try {
    await applyNativeTheme(theme);
    await SplashScreen.hide();
  } catch {
    // Safe no-op if plugin unavailable on target.
  }
}

export async function applyNativeTheme(theme: ThemeName): Promise<void> {
  if (!isNative) return;
  try {
    const isDark = theme === 'slate';
    await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light });
    if (Capacitor.getPlatform() === 'android') {
      await StatusBar.setBackgroundColor({
        color: isDark ? '#14191F' : '#F4F0E8',
      });
    }
  } catch {
    // Ignore on platforms that don't support status bar tinting.
  }
}

export function hapticLight(): void {
  if (!hapticsEnabled) return;
  if (isNative) {
    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate(12);
  }
}

export function hapticMedium(): void {
  if (!hapticsEnabled) return;
  if (isNative) {
    void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
  } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate(24);
  }
}

export function hapticError(): void {
  if (!hapticsEnabled) return;
  if (isNative) {
    void Haptics.notification({ type: NotificationType.Error }).catch(() => {});
  } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate([25, 35, 30]);
  }
}

export function hapticSuccess(): void {
  if (!hapticsEnabled) return;
  if (isNative) {
    void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
  } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate([18, 28, 36]);
  }
}

export async function shareScoreText(
  title: string,
  text: string,
): Promise<'shared' | 'copied' | 'failed'> {
  if (isNative) {
    try {
      await Share.share({ title, text, dialogTitle: 'Share Arrow Cascade Score' });
      return 'shared';
    } catch {
      // Fall through to clipboard copy.
    }
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'failed';
      }
    }
  }

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return 'copied';
    }
  } catch {
    // Fallback textarea copy.
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok ? 'copied' : 'failed';
  } catch {
    return 'failed';
  }
}

/**
 * Clean monetization seam for AdMob / AppLovin / IronSource rewarded ads.
 * Replace the body with your native SDK call before store release.
 */
export async function showRewardedAd(
  _placement: 'hint' | 'revive',
): Promise<boolean> {
  return true;
}
