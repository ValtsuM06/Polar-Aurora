import { api, registerDevice } from './api';

/** iOS delivers web push only to an app added to the Home Screen (iOS 16.4+). */
export const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true);

export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return Promise.resolve(null);
  return navigator.serviceWorker.register('/sw.js');
}

const fromB64Url = (s: string) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};

export type PushResult = 'enabled' | 'denied' | 'unsupported' | 'not_installed' | 'error';

/** Must be called from a tap: Safari only shows the permission prompt for a user gesture. */
export async function enablePush(): Promise<PushResult> {
  if (!pushSupported()) return isStandalone() ? 'unsupported' : 'not_installed';
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return 'denied';
    const reg = (await registerServiceWorker()) ?? (await navigator.serviceWorker.ready);
    const { vapidPublicKey } = await registerDevice();
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64Url(vapidPublicKey) }));
    const res = await api('/api/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription: sub.toJSON() }) });
    return res.ok ? 'enabled' : 'error';
  } catch (e) {
    console.warn('push setup failed', e);
    return 'error';
  }
}
