/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Area Marketing — "Notifiche" PER ACCOUNT: tutto quello che succede su quel cliente, in un solo elenco.
 * Calcolate dai dati (nessun nodo dedicato): messaggi in chat del cliente, nuovi contenuti in Archivio,
 * foto di cantiere, risposte del cliente sulle campagne, campagne che partono/finiscono, date importanti
 * in arrivo, contenuti in pubblicazione oggi e da approvare. "Letto fino a" per utente in
 * `users/<uid>/mktSeen/<accountId>` (contatore dei non letti).
 */
import React from 'react';
import { Bell, MessageCircle, FolderOpen, HardHat, CheckCircle2, PencilLine, Megaphone, CalendarHeart, CalendarDays, Clock } from 'lucide-react';
import type { MktAccount, MktChatMessage, MktAsset, MktCantierePhoto, EditorialPost } from '../types';
import { upcomingDates, daysUntil } from './MktCampagneDate';

export type MktNotifTab = 'chat' | 'archivio' | 'campagne' | 'date' | 'calendario' | 'workflow';
export interface MktNotif { id: string; at: number; kind: string; text: string; sub?: string; tab: MktNotifTab }

const DAY = 86400000;
const pad = (n: number) => String(n).padStart(2, '0');
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

/** Elenco notifiche di un account (ultimi 30 giorni + scadenze in arrivo). */
export function buildMktNotifs(acc: MktAccount, d: {
  meUid: string; messages: MktChatMessage[]; assets: MktAsset[]; photos: MktCantierePhoto[]; posts: EditorialPost[];
}): MktNotif[] {
  const out: MktNotif[] = [];
  const since = Date.now() - 30 * DAY;
  const t = todayISO();
  d.messages.filter((m) => m && m.from !== d.meUid && m.at >= since).forEach((m) => out.push({ id: `chat-${m.id}`, at: m.at, kind: 'chat', text: `Messaggio da ${m.fromName || acc.name}`, sub: m.text.slice(0, 140), tab: 'chat' }));
  d.assets.filter((a) => a.accountId === acc.id && a.kind !== 'cartella' && (a.createdAt || 0) >= since && a.by !== d.meUid).forEach((a) => out.push({ id: `as-${a.id}`, at: a.createdAt, kind: 'archivio', text: 'Nuovo contenuto multimediale in Archivio', sub: a.name, tab: 'archivio' }));
  d.photos.filter((p) => p.division === acc.id && (p.takenAt || 0) >= since).forEach((p) => out.push({ id: `ph-${p.id}`, at: p.takenAt as number, kind: 'cantiere', text: 'Nuova foto di cantiere', sub: [p.cantiereName, p.caption].filter(Boolean).join(' · '), tab: 'archivio' }));
  (acc.campaigns || []).forEach((c) => {
    if (c.clientResponse && c.clientResponse.at >= since) out.push({ id: `resp-${c.id}-${c.clientResponse.at}`, at: c.clientResponse.at, kind: c.clientResponse.approved ? 'ok' : 'modifiche', text: c.clientResponse.approved ? `Il cliente ha approvato "${c.name}"` : `Il cliente chiede modifiche a "${c.name}"`, sub: c.clientResponse.note || undefined, tab: 'campagne' });
    if (c.status !== 'bozza' && c.start) {
      const dd = daysUntil(c.start);
      if (dd >= 0 && dd <= 3) out.push({ id: `start-${c.id}-${c.start}`, at: Date.now() - dd, kind: 'campagna', text: dd === 0 ? `Parte oggi la campagna "${c.name}"` : `La campagna "${c.name}" parte tra ${dd} giorn${dd === 1 ? 'o' : 'i'}`, tab: 'campagne' });
    }
    if (c.status !== 'bozza' && c.end) {
      const dd = daysUntil(c.end);
      if (dd >= -3 && dd <= 2) out.push({ id: `end-${c.id}-${c.end}`, at: Date.now() - 5 - dd, kind: 'campagna', text: dd < 0 ? `Conclusa la campagna "${c.name}": inserisci i risultati` : dd === 0 ? `Finisce oggi la campagna "${c.name}"` : `La campagna "${c.name}" finisce tra ${dd} giorni`, tab: 'campagne' });
    }
  });
  upcomingDates(acc, 30).filter((r) => daysUntil(r.next) <= (r.d.remindDays ?? 14)).forEach((r) => {
    const dd = daysUntil(r.next);
    out.push({ id: `date-${r.d.id}-${r.next}`, at: Date.now() - 10 - dd, kind: 'data', text: `${r.d.title} ${dd === 0 ? 'è oggi' : dd === 1 ? 'è domani' : `tra ${dd} giorni`}`, sub: 'Prepara contenuti e auguri', tab: 'date' });
  });
  const mine = d.posts;
  const today = mine.filter((p) => p.dateISO === t && p.status !== 'pubblicato');
  if (today.length) out.push({ id: `oggi-${t}`, at: Date.now() - 20, kind: 'post', text: `${today.length} contenut${today.length === 1 ? 'o' : 'i'} da pubblicare oggi`, sub: today.map((p) => p.topic || p.platform || 'Post').slice(0, 3).join(' · '), tab: 'calendario' });
  const toApprove = mine.filter((p) => p.dateISO >= t && p.workflow?.revisione && !p.workflow?.approvazione);
  if (toApprove.length) out.push({ id: `appr-${t}-${toApprove.length}`, at: Date.now() - 30, kind: 'workflow', text: `${toApprove.length} contenut${toApprove.length === 1 ? 'o' : 'i'} in attesa di approvazione`, sub: toApprove.map((p) => p.topic || 'Post').slice(0, 3).join(' · '), tab: 'workflow' });
  return out.sort((a, b) => b.at - a.at);
}

const ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  chat: MessageCircle, archivio: FolderOpen, cantiere: HardHat, ok: CheckCircle2, modifiche: PencilLine,
  campagna: Megaphone, data: CalendarHeart, post: CalendarDays, workflow: Clock,
};

export const NotificheTab: React.FC<{ acc: MktAccount; items: MktNotif[]; seenAt: number; onOpen: (tab: MktNotifTab) => void }> = ({ acc, items, seenAt, onOpen }) => (
  <div className="flex flex-col gap-3">
    <div>
      <h3 className="text-[17px] font-black text-[#161616] inline-flex items-center gap-2"><Bell className="w-4.5 h-4.5" /> Notifiche · {acc.name}</h3>
      <p className="text-[12px] text-[#6b6b6b] font-semibold mt-0.5">Messaggi, nuovi contenuti, risposte del cliente, campagne e scadenze di questo cliente. Tocca una notifica per andare alla sezione.</p>
    </div>
    {items.length === 0 ? (
      <div className="bg-white border border-dashed border-[#e2e2e2] rounded-[24px] p-10 text-center">
        <Bell className="w-8 h-8 text-gray-300 mx-auto mb-3" />
        <p className="text-[13.5px] text-[#6b6b6b] font-semibold">Nessuna novità negli ultimi 30 giorni.</p>
      </div>
    ) : (
      <div className="bg-white border border-[#e2e2e2] rounded-[20px] overflow-hidden">
        {items.map((n) => {
          const Icon = ICON[n.kind] || Bell;
          const unread = n.at > seenAt;
          return (
            <button key={n.id} onClick={() => onOpen(n.tab)} className={`w-full text-left flex items-start gap-3 px-4 py-3 border-b border-[#f2f2f2] last:border-b-0 cursor-pointer border-x-0 border-t-0 ${unread ? 'bg-[#fafaf7]' : 'bg-white'} hover:bg-[#f5f5f3]`}>
              <span className="w-9 h-9 rounded-xl bg-[#f5f5f3] flex items-center justify-center shrink-0 text-[#161616]"><Icon className="w-4 h-4" /></span>
              <span className="min-w-0 flex-1">
                <span className={`block text-[13px] ${unread ? 'font-extrabold text-[#161616]' : 'font-semibold text-[#444]'}`}>{n.text}</span>
                {n.sub && <span className="block text-[12px] text-[#767676] truncate">{n.sub}</span>}
              </span>
              <span className="text-[11px] text-[#a0a0a0] shrink-0 inline-flex items-center gap-1.5">
                {unread && <span className="w-2 h-2 rounded-full bg-[#161616]" />}
                {n.at > Date.now() - 60 * 1000 * 60 * 24 * 365 && n.at < Date.now() - 60000 ? new Date(n.at).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) : 'oggi'}
              </span>
            </button>
          );
        })}
      </div>
    )}
  </div>
);

export default NotificheTab;
