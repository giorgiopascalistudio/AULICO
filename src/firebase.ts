/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Firebase – Aulico (progetto aulico-228bd, ambiente isolato)
 * Auth Google + Realtime Database condiviso.
 * Gli account vivono nel nodo "users" (compatibile con le regole esistenti:
 * campi `active` e `role`). Tutti i dati dell'app sono sincronizzati sul DB.
 */

import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  updatePassword,
  signOut,
  onAuthStateChanged,
  type User
} from 'firebase/auth';
import {
  getDatabase,
  ref,
  get,
  set,
  update,
  remove,
  onValue
} from 'firebase/database';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';

const firebaseConfig = {
  apiKey: 'AIzaSyArPgzmq9DIjW7XpdAY_HzT7nE4BUj02Ng',
  authDomain: 'aulico-228bd.firebaseapp.com',
  databaseURL: 'https://aulico-228bd-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'aulico-228bd',
  storageBucket: 'aulico-228bd.firebasestorage.app',
  messagingSenderId: '505893581594',
  appId: '1:505893581594:web:c9d51ca3fb89db9bf672a3'
};

const app = initializeApp(firebaseConfig);

/**
 * App Check (anti-abuso): blocca le richieste a Auth/RTDB che NON arrivano
 * dall'app vera, anche se qualcuno conosce l'apiKey (che nel web è pubblica
 * per design — la protezione dei DATI resta nelle regole).
 * Attivazione (opzionale ma consigliata in produzione):
 *   1. Firebase Console → App Check → registra l'app web con reCAPTCHA v3
 *      (prendi la SITE KEY) e ABILITA l'enforcement su Realtime Database.
 *   2. In index.html: window.__AULICO_APPCHECK_KEY__ = '<site key>';
 * Finché la chiave non è impostata, questo blocco non fa nulla.
 */
const APPCHECK_KEY = (typeof window !== 'undefined' && (window as any).__AULICO_APPCHECK_KEY__) || '';
if (APPCHECK_KEY) {
  try {
    initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(APPCHECK_KEY),
      isTokenAutoRefreshEnabled: true,
    });
  } catch { /* mai bloccare l'app per l'anti-abuso */ }
}

export const auth = getAuth(app);
export const db = getDatabase(app);
// Cloud Functions (region coerente con la RTDB). Usato per l'AI assist (§22-quater).
export const functions = getFunctions(app, 'europe-west1');

/**
 * URL del Worker Cloudflare per l'AI (gratis, Gemini — vedi cloudflare-worker/).
 * Se impostato, l'app usa il Worker invece della Cloud Function `aiGenerate`
 * (così non serve Blaze). Si configura a runtime con
 *   window.__AULICO_AI_URL__ = 'https://aulico-ai.<tuo-subdominio>.workers.dev'
 * oppure lasciando vuoto qui sotto e usando il fallback Cloud Function.
 */
const AI_WORKER_URL =
  (typeof window !== 'undefined' && (window as any).__AULICO_AI_URL__) || '';

/**
 * Genera testo via AI. Percorso preferito = Worker Cloudflare (gratis, Gemini);
 * fallback = Cloud Function `aiGenerate` (Anthropic, richiede Blaze + secret).
 * In mancanza di entrambi lancia un errore che la UI mostra come "AI non configurata".
 */
export const callAi = async (data: { prompt: string; system?: string; maxTokens?: number; model?: string }): Promise<string> => {
  // 1) Worker Cloudflare (free) se configurato
  if (AI_WORKER_URL) {
    const token = await auth.currentUser?.getIdToken();
    const resp = await fetch(AI_WORKER_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(data),
    });
    if (!resp.ok) {
      // Superficie l'errore REALE del Worker (es. chiave AI mancante/scaduta,
      // modello dismesso, account non abilitato) invece di un generico codice:
      // così il messaggio in UI dice cosa sistemare.
      let detail = '';
      try { const e = await resp.json(); detail = e?.detail || e?.error || ''; } catch { /* body non-json */ }
      const map: Record<number, string> = {
        401: 'sessione non valida: esci e rientra',
        403: 'account non abilitato all\'AI (o App Check blocca il Worker)',
        429: 'limite AI temporaneo raggiunto: riprova tra poco',
        501: 'funzione non configurata sul Worker',
        502: 'il provider AI ha rifiutato la richiesta (chiave AI mancante/scaduta o modello non valido)',
      };
      throw new Error(`AI ${resp.status} — ${map[resp.status] || 'errore Worker'}${detail ? ` · ${String(detail).slice(0, 200)}` : ''}`);
    }
    const j = await resp.json();
    return (j?.text || '').toString();
  }
  // 2) Fallback: Cloud Function aiGenerate (Anthropic)
  const fn = httpsCallable<typeof data, { text: string }>(functions, 'aiGenerate');
  const res = await fn(data);
  return (res?.data?.text || '').toString();
};

/** Cambia la password dell'utente loggato (solo account email/password). */
export const changePassword = async (newPass: string): Promise<void> => {
  if (!auth.currentUser) throw new Error('Nessun utente autenticato.');
  await updatePassword(auth.currentUser, newPass);
};

/**
 * Genera una BOZZA immagine (img2img) da una foto reale + prompt di stile, via
 * il Worker (Cloudflare Workers AI). Ritorna una data URL PNG. Richiede il
 * Worker configurato (`window.__AULICO_AI_URL__`) col binding AI.
 */
export const callAiImage = async (input: { imageBase64: string; prompt: string; strength?: number }): Promise<string> => {
  if (!AI_WORKER_URL) throw new Error('Generazione immagine non configurata (Worker AI assente).');
  const token = await auth.currentUser?.getIdToken();
  const resp = await fetch(AI_WORKER_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ kind: 'image', image: input.imageBase64, prompt: input.prompt, strength: input.strength }),
  });
  if (!resp.ok) {
    let detail = `${resp.status}`;
    try { const j = await resp.json(); detail = j.detail || j.error || detail; } catch { /* binary/none */ }
    throw new Error(`Errore generazione immagine: ${detail}`);
  }
  const blob = await resp.blob();
  return await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onloadend = () => resolve(r.result as string);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
};

const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

export const loginWithGoogle = () => signInWithPopup(auth, provider);
export const logoutGoogle = () => signOut(auth);
export const watchAuth = (cb: (u: User | null) => void) => onAuthStateChanged(auth, cb);

// ---- Accesso/registrazione con email e password ----
export const loginWithEmail = (email: string, password: string) =>
  signInWithEmailAndPassword(auth, email.trim(), password);
export const registerWithEmail = async (email: string, password: string, displayName?: string) => {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (displayName && cred.user) {
    try { await updateProfile(cred.user, { displayName }); } catch (_) { /* non bloccante */ }
  }
  return cred;
};
export const resetPassword = (email: string) => sendPasswordResetEmail(auth, email.trim());

// Rimuove undefined/funzioni: Firebase rifiuta i valori undefined
export const clean = (val: any) => JSON.parse(JSON.stringify(val ?? null));

// ---- Helper generici Realtime Database ----
export const watchNode = (path: string, cb: (val: any) => void, onErr?: (e: any) => void) =>
  onValue(ref(db, path), (snap) => cb(snap.val()), onErr);
export const getNode = async (path: string) => (await get(ref(db, path))).val();
// Ogni notifica nuova scritta in notifications/<uid>/<id> parte anche come push sui dispositivi
// del destinatario (src/push.ts → Worker). Best effort: l'esito della scrittura non cambia.
const NTF_PATH = /^notifications\/([^/]+)\/([^/]+)$/;
export const writeNode = (path: string, val: any) => {
  const p = set(ref(db, path), clean(val));
  const m = NTF_PATH.exec(path);
  if (m && val && typeof val === 'object' && val.title && !val.read) {
    p.then(() => import('./push').then((x) => x.sendPushTo(m[1], { title: val.title, body: val.body, link: val.link, tag: m[2] }))).catch(() => {});
  }
  return p;
};
export const updateNode = (path: string, patch: any) => update(ref(db, path), clean(patch));
export const removeNode = (path: string) => remove(ref(db, path));

// ---- Account (nodo "users") ----
const USERS = 'users';
export const watchAccounts = (cb: (val: Record<string, any>) => void, onErr?: (e: any) => void) =>
  onValue(ref(db, USERS), (snap) => cb(snap.val() || {}), onErr);
export const watchOwnAccount = (uid: string, cb: (val: any) => void, onErr?: (e: any) => void) =>
  onValue(ref(db, `${USERS}/${uid}`), (snap) => cb(snap.val()), onErr);
export const getAccounts = async () => (await get(ref(db, USERS))).val() || {};
export const setAccount = (uid: string, data: any) => set(ref(db, `${USERS}/${uid}`), clean(data));
export const updateAccount = (uid: string, patch: any) => update(ref(db, `${USERS}/${uid}`), clean(patch));
export const removeAccount = (uid: string) => remove(ref(db, `${USERS}/${uid}`));

export type { User };
