/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Dashboard del Marketing di Strategico (portale del gruppo "Marketing"):
 *  - AGENDA di Strategico: la stessa agenda dell'app (CalendarView) filtrata sulla società, con l'unico
 *    pulsante di creazione impegno/appuntamento;
 *  - VISIONE D'INSIEME: clienti seguiti, contenuti in programma, campagne attive, preventivi aperti,
 *    spese del mese, account senza programmazione → link all'Area Marketing.
 */
import React from 'react';
import { CalendarDays, Users, Megaphone, FileText, Wallet, AlertTriangle } from 'lucide-react';
import type { MktAccount, EditorialPost, MktExpense, Quote } from '../types';
import { eur } from '../utils';
import { effectiveStatus } from './MktCampagne';

const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const mondayOf = (d: Date) => { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };

export const MktDashboard: React.FC<{
  accounts: MktAccount[];
  posts: EditorialPost[];
  expenses: MktExpense[];
  quotes: Quote[];               // preventivi Strategico
  onOpen: (hash: string) => void;
  /** L'agenda di Strategico (la stessa agenda dell'app, filtrata sulla società). */
  agenda?: React.ReactNode;
}> = ({ accounts, posts, expenses, quotes, onOpen, agenda }) => {
  const weekStart = mondayOf(new Date());
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(weekStart); d.setDate(d.getDate() + i); return d; });
  const today = isoOf(new Date());
  const from = isoOf(days[0]), to = isoOf(days[6]);
  const ym = today.slice(0, 7);

  // ---- visione d'insieme
  const clienti = accounts.filter((a) => a.kind === 'cliente' && a.active !== false);
  const weekPosts = posts.filter((p) => p.dateISO >= from && p.dateISO <= to);
  const toPublish = weekPosts.filter((p) => p.status !== 'pubblicato');
  const camps = accounts.flatMap((a) => (a.campaigns || []).map((c) => effectiveStatus(c)));
  const activeCamps = camps.filter((s) => s === 'attiva').length;
  const plannedCamps = camps.filter((s) => s === 'programmata').length;
  const openQuotes = quotes.filter((q) => !q.archived && (q.status === 'elaborato' || q.status === 'in_attesa'));
  const monthSpend = expenses.filter((e) => (e.date || '').slice(0, 7) === ym).reduce((s, e) => s + (e.amount || 0), 0);
  const noPlan = accounts.filter((a) => a.active !== false && !posts.some((p) => (p.channel === a.id || p.channel === a.name) && p.dateISO >= today && p.status !== 'pubblicato'));

  const cards: { l: string; v: string; sub: string; icon: React.ComponentType<{ className?: string }>; warn?: boolean }[] = [
    { l: 'Clienti seguiti', v: String(clienti.length), sub: `+ ${accounts.filter((a) => a.kind === 'societa').length} società del gruppo`, icon: Users },
    { l: 'Contenuti settimana', v: String(weekPosts.length), sub: toPublish.length ? `${toPublish.length} da pubblicare` : 'tutti pubblicati', icon: CalendarDays },
    { l: 'Campagne attive', v: String(activeCamps), sub: plannedCamps ? `${plannedCamps} programmate` : 'nessuna programmata', icon: Megaphone },
    { l: 'Preventivi aperti', v: String(openQuotes.length), sub: openQuotes.length ? eur(openQuotes.reduce((t, q) => t + (q.total || 0), 0)) : 'nessuno in attesa', icon: FileText },
    { l: 'Spese del mese', v: eur(monthSpend), sub: new Date().toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }), icon: Wallet },
    { l: 'Senza programmazione', v: String(noPlan.length), sub: noPlan.length ? noPlan.slice(0, 2).map((a) => a.name).join(', ') + (noPlan.length > 2 ? '…' : '') : 'tutti programmati', icon: AlertTriangle, warn: noPlan.length > 0 },
  ];

  return (
    <div className="flex flex-col gap-6 text-left">
      {/* Visione d'insieme */}
      <section className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3 flex-wrap">
          <h2 className="text-[20px] font-black tracking-tight text-[#161616]">Situazione dei clienti</h2>
          <span className="text-[12px] text-[#8f8f8f] font-semibold">Settimana dal {days[0].toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}</span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          {cards.map((c) => {
            const Icon = c.icon;
            return (
              <button key={c.l} onClick={() => onOpen('#strategico/mkt-centro')} className="text-left bg-white border border-[#e2e2e2] rounded-[20px] p-4 hover:border-[#c0c0c0] hover:shadow-md transition-all cursor-pointer flex flex-col gap-3 min-w-0 h-full">
                <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${c.warn ? 'bg-rose-50 text-[#e11d48]' : 'bg-[#f5f5f3] text-[#161616]'}`}><Icon className="w-4.5 h-4.5" /></span>
                <span className="flex flex-col gap-1 min-w-0">
                  <span className={`text-[26px] font-black leading-none tracking-tight ${c.warn ? 'text-[#e11d48]' : 'text-[#161616]'}`}>{c.v}</span>
                  <span className="text-[12.5px] font-bold text-[#161616] truncate">{c.l}</span>
                  <span className="text-[11.5px] text-[#8f8f8f] font-semibold truncate">{c.sub}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Agenda di Strategico: la stessa agenda dell'app (Giorno · Settimana · Mese), solo voci di Strategico */}
      {agenda && (
        <section className="flex flex-col gap-3">
          <h2 className="text-[20px] font-black tracking-tight text-[#161616]">Agenda del Marketing</h2>
          {agenda}
        </section>
      )}
    </div>
  );
};

export default MktDashboard;
