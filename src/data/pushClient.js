// Abonnement de cet appareil aux notifications (Web Push). Sur iPhone, cela ne
// marche que si Planner est ajouté à l'écran d'accueil (iOS 16.4 ou plus récent).
import { writeStoredValue } from '../hooks/useLocalStorage';
import { PUSH_KEY } from './pushPlan';

// Clé publique VAPID : la clé privée correspondante est sur Vercel (VAPID_PRIVATE_KEY)
export const VAPID_PUBLIC_KEY = 'BL_A9qBVLAiqyk5vMO6xca_09ck41bxrBmxD0ubfXG96v4diuIWOruSQ9ayAQ1KpGAWMd_Lm4j67S3nb2jNyJbE';

const toUint8 = (base64) => {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

// 'ok' | 'ios-install' (ajouter à l'écran d'accueil d'abord) | 'denied' | 'unsupported'
export function pushSupport() {
  if (isIos() && !isStandalone()) return 'ios-install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission === 'denied' ? 'denied' : 'ok';
}

async function registration() {
  if (!('serviceWorker' in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

export async function currentEndpoint() {
  try {
    const reg = await registration();
    const sub = await reg?.pushManager?.getSubscription();
    return sub?.endpoint ?? null;
  } catch {
    return null;
  }
}

export async function subscribePush() {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('permission');
  const reg = await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toUint8(VAPID_PUBLIC_KEY) }));
  const json = sub.toJSON();
  await writeStoredValue(PUSH_KEY, (list) => [
    ...(Array.isArray(list) ? list : []).filter((s) => s.endpoint !== json.endpoint),
    { endpoint: json.endpoint, keys: json.keys, device: isIos() ? 'iPhone' : 'navigateur', createdAt: new Date().toISOString() },
  ]);
  return json.endpoint;
}

export async function unsubscribePush() {
  const reg = await registration();
  const sub = await reg?.pushManager?.getSubscription();
  if (!sub) return;
  const endpoint = sub.endpoint;
  await sub.unsubscribe().catch(() => {});
  await writeStoredValue(PUSH_KEY, (list) => (Array.isArray(list) ? list : []).filter((s) => s.endpoint !== endpoint));
}

// Notification d'essai, envoyée tout de suite à cet appareil
export async function sendTestPush(endpoint) {
  const res = await fetch('/api/notify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ test: true, endpoint }),
  });
  if (!res.ok) throw new Error(await res.text());
}
