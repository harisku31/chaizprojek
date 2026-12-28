// ===================================================================
// CHAIZSTORE & CHAIZADMIN MOBILE ICON BADGE + DEVICE NOTIFICATION HELPER
// Supports Android Launcher Badges (PWA Badging API + ChaizAdminNative)
// and ServiceWorker / Web System Tray Notifications
// ===================================================================

export function formatBadgeCount(count) {
  const num = Math.max(0, Math.floor(Number(count) || 0));
  if (num > 999) return '999+';
  return String(num);
}

/**
 * Sync unread counter to Home-Screen App Icon Badge (`navigator.setAppBadge`),
 * ChaizAdmin Android APK bridge (`window.ChaizAdminNative.setBadgeCount`),
 * and optional document.title prefix.
 */
export function syncAppIconBadge(count, { nativeBridge = null, baseTitle = '' } = {}) {
  const safeCount = Math.max(0, Math.floor(Number(count) || 0));

  try {
    if (typeof navigator !== 'undefined') {
      if (safeCount > 0 && typeof navigator.setAppBadge === 'function') {
        navigator.setAppBadge(safeCount).catch(() => {});
      } else if (safeCount === 0 && typeof navigator.clearAppBadge === 'function') {
        navigator.clearAppBadge().catch(() => {});
      }
    }
  } catch {}

  try {
    const bridge =
      nativeBridge ||
      (typeof window !== 'undefined' ? window.ChaizAdminNative : null);
    if (bridge && typeof bridge.setBadgeCount === 'function') {
      bridge.setBadgeCount(safeCount);
    }
  } catch {}

  try {
    if (baseTitle && typeof document !== 'undefined') {
      document.title = safeCount > 0 ? `(${formatBadgeCount(safeCount)}) ${baseTitle}` : baseTitle;
    }
  } catch {}

  return safeCount;
}

/**
 * Send OS/tray notification through ServiceWorker (works cleanly when minimized/backgrounded)
 * and Android WebView native bridge when running inside ChaizAdmin.apk.
 */
export async function sendDeviceNotification({
  title,
  body,
  icon = '/chaizz.png',
  badge = '/chaizz.png',
  tag = 'chaizstore-notif',
  url = '/',
  swScope = '/',
  badgeCount = 1,
  nativeBridge = null,
  nativeTarget = '',
  onlyWhenHidden = false
} = {}) {
  if (typeof window === 'undefined') return false;
  if (onlyWhenHidden && typeof document !== 'undefined' && !document.hidden) {
    return false;
  }

  const cleanTitle = String(title || 'ChaizStore').trim();
  const cleanBody = String(body || '').trim();
  const safeBadge = Math.max(1, Math.floor(Number(badgeCount) || 1));

  // 1. ChaizAdmin Android APK Native Notification Channel + Launcher Number Badge
  let deliveredNative = false;
  try {
    const bridge = nativeBridge || window.ChaizAdminNative;
    if (bridge && typeof bridge.showNotification === 'function') {
      bridge.showNotification(cleanTitle, cleanBody, safeBadge, String(nativeTarget || url || ''));
      deliveredNative = true;
    }
  } catch {}

  // Update Home-Screen Icon Badge via Badging API too
  syncAppIconBadge(safeBadge, { nativeBridge });

  if (deliveredNative) return true;

  // 2. Web / PWA Notification via registered Service Worker
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') {
      return false;
    }
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration(swScope);
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(cleanTitle, {
          body: cleanBody,
          icon,
          badge,
          tag,
          renotify: true,
          vibrate: [180, 90, 180],
          data: { url, badgeCount: safeBadge }
        });
        return true;
      }
    }
    new Notification(cleanTitle, {
      body: cleanBody,
      icon,
      tag
    });
    return true;
  } catch {
    return false;
  }
}

export async function requestAppNotificationPermission() {
  if (typeof window === 'undefined') return 'unsupported';
  if (window.ChaizAdminNative && typeof window.ChaizAdminNative.showNotification === 'function') {
    return 'granted';
  }
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    const res = await Notification.requestPermission();
    return res || 'default';
  } catch {
    return 'default';
  }
}
