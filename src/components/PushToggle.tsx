/**
 * PushToggle — "Notifiche su questo dispositivo": attiva/disattiva le notifiche push vere
 * (anche ad app chiusa) per il dispositivo che si sta usando. Vedi src/push.ts.
 */
import React, { useEffect, useState } from 'react';
import { BellRing, BellOff, Smartphone } from 'lucide-react';
import { pushState, enablePush, disablePush, type PushState } from '../push';
import { writeNode } from '../firebase';

const HINT: Record<PushState, string> = {
  on: 'Attive: ti arrivano anche con Aulico chiuso.',
  off: 'Ricevi avvisi, messaggi e promemoria anche con Aulico chiuso.',
  denied: 'Bloccate dal browser: riattivale dalle impostazioni del sito (icona del lucchetto accanto all\'indirizzo).',
  'ios-install': 'Su iPhone e iPad: tocca Condividi → "Aggiungi alla schermata Home", apri Aulico da lì e attivale.',
  unsupported: 'Questo browser non supporta le notifiche push.',
};

export const PushToggle: React.FC<{ uid: string; onToast?: (msg: string, type?: string) => void }> = ({ uid, onToast }) => {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { pushState().then(setState).catch(() => setState('unsupported')); }, []);

  const toggle = async () => {
    if (busy || !state) return;
    setBusy(true);
    try {
      const next = state === 'on' ? await disablePush(uid) : await enablePush(uid);
      setState(next);
      if (next === 'on') onToast?.('Notifiche attive su questo dispositivo.', 'ok');
      else if (next === 'denied') onToast?.('Il browser ha bloccato le notifiche.', 'err');
    } catch (e: any) {
      onToast?.('Attivazione non riuscita: ' + (e?.message || e), 'err');
    } finally {
      setBusy(false);
    }
  };

  // Prova: scrive una notifica a sé stessi → parte la push su TUTTI i propri dispositivi attivi
  // (su questo, se Aulico è in primo piano, resta solo in campanella).
  const sendTest = async () => {
    const id = `ntf-test-${Date.now()}`;
    await writeNode(`notifications/${uid}/${id}`, { id, type: 'test', title: 'Notifica di prova', body: 'Se la vedi anche ad app chiusa, le notifiche funzionano.', link: '#dashboard', read: false, at: Date.now(), by: uid, byName: 'Prova' });
    onToast?.('Prova inviata: controlla gli altri dispositivi (o riduci Aulico a icona).', 'ok');
  };

  if (!state) return null;
  const actionable = state === 'on' || state === 'off';
  const Icon = state === 'on' ? BellRing : state === 'ios-install' ? Smartphone : BellOff;
  return (
    <div className="flex items-center gap-3 py-3 px-3.5 rounded-2xl border border-[#e2e2e2] bg-white text-left">
      <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${state === 'on' ? 'bg-emerald-50 text-emerald-700' : 'bg-[#f5f5f3] text-[#161616]'}`}>
        <Icon className="w-4.5 h-4.5" />
      </span>
      <span className="flex-1 min-w-0">
        <b className="block text-[13px] text-[#161616]">Notifiche su questo dispositivo</b>
        <span className="block text-[11.5px] text-[#8a8a8a] font-medium leading-snug">{HINT[state]}</span>
      </span>
      {state === 'on' && (
        <button onClick={sendTest} className="shrink-0 py-2 px-3 rounded-xl text-[12.5px] font-bold cursor-pointer border bg-white text-[#161616] border-[#e2e2e2] hover:border-black">Prova</button>
      )}
      {actionable && (
        <button
          onClick={toggle}
          disabled={busy}
          className={`shrink-0 py-2 px-3.5 rounded-xl text-[12.5px] font-bold cursor-pointer border ${state === 'on' ? 'bg-white text-[#555] border-[#e2e2e2] hover:border-[#999]' : 'bg-[#1b1b1b] text-white border-[#1b1b1b] hover:bg-black'}`}
        >
          {busy ? '…' : state === 'on' ? 'Disattiva' : 'Attiva'}
        </button>
      )}
    </div>
  );
};

export default PushToggle;
