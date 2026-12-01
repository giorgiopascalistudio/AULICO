/**
 * Notifiche push vere (anche ad app chiusa), standard Web Push.
 *  - Ogni dispositivo che attiva le notifiche salva la sua iscrizione in `pushSubs/<uid>/<id>`.
 *  - Ogni volta che l'app scrive una notifica in `notifications/<uid>/<id>` (writeNode in firebase.ts)
 *    parte anche la push: il client legge le iscrizioni del destinatario e le passa al Worker
 *    Cloudflare, che cifra e firma con la chiave VAPID privata (secret del Worker).
 *  - Il cron di GitHub Actions (automation/cron.mjs) fa lo stesso per i promemoria a orario.
 * Su iPhone/iPad funziona solo con Aulico aggiunto alla schermata Home (iOS 16.4+).
 */
import { auth, getNode, writeNode, removeNode } from './firebase';

export const VAPID_PUBLIC_KEY = 'BAivqs8MaNQIebFztehsBMlPQAEIiAHKuHhJqrL0QIADAWLRmF-CGtbn3X30KTjfdOZCy2p7K0NfW1w3S6ZQM2I';

const WORKER_URL = () => (typeof window !== 'undefined' && (window as any).__AULICO_AI_URL__) || '';
const SW_URL = () => `${import.meta.env.BASE_URL}sw.js`;

export type PushState = 'unsupported' | 'ios-install' | 'denied' | 'off' | 'on';

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true;

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** Id stabile dell'iscrizione (dall'endpoint): stessa chiave se il dispositivo si riscrive. */
const subId = async (endpoint: string) => {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint)));
  return Array.from(h.slice(0, 12)).map((b) => b.toString(16).padStart(2, '0')).join('');
};

const keyBytes = (b64u: string) => {
  const s = b64u.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64u.length % 4)) % 4);
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
};

const deviceLabel = () => {
  const ua = navigator.userAgent;
  const os = /iphone/i.test(ua) ? 'iPhone' : /ipad/i.test(ua) || isIos() ? 'iPad' : /android/i.test(ua) ? 'Android' : /mac/i.test(ua) ? 'Mac' : /windows/i.test(ua) ? 'Windows' : 'Dispositivo';
  const br = /edg\//i.test(ua) ? 'Edge' : /chrome|crios/i.test(ua) ? 'Chrome' : /firefox|fxios/i.test(ua) ? 'Firefox' : /safari/i.test(ua) ? 'Safari' : '';
  return br ? `${os} · ${br}` : os;
};

/** Registra il service worker (anche senza attivare le notifiche: serve per ricevere quelle già attive). */
export const registerPushWorker = async () => {
  if (!pushSupported()) return null;
  try {
    return (await navigator.serviceWorker.getRegistration(SW_URL())) || (await navigator.serviceWorker.register(SW_URL(), { scope: import.meta.env.BASE_URL }));
  } catch {
    return null;
  }
};

export const pushState = async (): Promise<PushState> => {
  if (!pushSupported()) return isIos() && !isStandalone() ? 'ios-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await registerPushWorker();
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
};

/** Chiede il permesso, iscrive il dispositivo e lo salva in pushSubs/<uid>. */
export const enablePush = async (uid: string): Promise<PushState> => {
  if (!pushSupported()) return isIos() && !isStandalone() ? 'ios-install' : 'unsupported';
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'off';
  const reg = await registerPushWorker();
  if (!reg) return 'unsupported';
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) }));
  const j = sub.toJSON() as any;
  await writeNode(`pushSubs/${uid}/${await subId(j.endpoint)}`, {
    endpoint: j.endpoint,
    keys: { p256dh: j.keys?.p256dh, auth: j.keys?.auth },
    device: deviceLabel(),
    createdAt: Date.now(),
  });
  return 'on';
};

export const disablePush = async (uid: string): Promise<PushState> => {
  const reg = await registerPushWorker();
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (sub) {
    await removeNode(`pushSubs/${uid}/${await subId(sub.endpoint)}`).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  return 'off';
};

/** Rinnova la propria iscrizione nel DB (es. dopo che il browser l'ha cambiata). */
export const refreshPushSub = async (uid: string) => {
  try {
    if (!pushSupported() || Notification.permission !== 'granted') return;
    const reg = await registerPushWorker();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (!sub) return;
    const j = sub.toJSON() as any;
    const path = `pushSubs/${uid}/${await subId(j.endpoint)}`;
    if (!(await getNode(path))) await writeNode(path, { endpoint: j.endpoint, keys: { p256dh: j.keys?.p256dh, auth: j.keys?.auth }, device: deviceLabel(), createdAt: Date.now() });
  } catch { /* best effort */ }
};

/** Invia la push ai dispositivi di `uid`. Best effort: un errore non blocca mai l'app. */
export const sendPushTo = async (uid: string, payload: { title: string; body?: string | null; link?: string | null; tag?: string }) => {
  try {
    const url = WORKER_URL();
    if (!url || !uid || !auth.currentUser) return;
    const subsMap = (await getNode(`pushSubs/${uid}`)) || {};
    const entries = Object.entries(subsMap as Record<string, any>).filter(([, s]) => s && s.endpoint);
    if (!entries.length) return;
    const token = await auth.currentUser.getIdToken();
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({
        kind: 'push',
        subs: entries.map(([, s]) => ({ endpoint: s.endpoint, keys: s.keys })),
        payload: { title: payload.title, body: payload.body || '', link: payload.link || '', tag: payload.tag },
      }),
    });
    if (!resp.ok) return;
    const j = await resp.json().catch(() => null);
    const gone: string[] = j?.gone || [];
    // Iscrizioni scadute (dispositivo disinstallato/permesso tolto): si puliscono
    entries.forEach(([id, s]) => { if (gone.includes(s.endpoint)) removeNode(`pushSubs/${uid}/${id}`).catch(() => {}); });
  } catch { /* best effort */ }
};
