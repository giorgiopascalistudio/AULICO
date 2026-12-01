/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Dashboard del Marketing di Strategico (portale del gruppo "Marketing"):
 *  - AGENDA della settimana di Strategico: impegni (tasks con società Strategico) e appuntamenti,
 *    giorno per giorno, con "Nuovo impegno / Nuovo appuntamento" già impostati su Strategico;
 *  - VISIONE D'INSIEME: clienti seguiti, contenuti in programma, campagne attive, preventivi aperti,
 *    spese del mese, account senza programmazione → link all'Area Marketing.
 */
import React from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Clock, Users, Megaphone, FileText, Wallet, AlertTriangle, ArrowRight, CheckCircle2, Circle } from 'lucide-react';
import type { Task, Appointment, MktAccount, EditorialPost, MktExpense, Quote } from '../types';
import { eur } from '../utils';
import { effectiveStatus } from './MktCampagne';

const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const mondayOf = (d: Date) => { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };

export const MktDashboard: React.FC<{
  tasks: Task[];                 // già filtrati su Strategico
  appointments: Appointment[];   // già filtrati su Strategico
  accounts: MktAccount[];
  posts: EditorialPost[];
  expenses: MktExpense[];
  quotes: Quote[];               // preventivi Strategico
  userName: (uid?: string | null) => string;
  onNewTask: (dateISO: string) => void;
  onNewAppointment: (dateISO: string) => void;
  onToggleTask?: (t: Task) => void;
  onOpen: (hash: string) => void;
}> = ({ tasks, appointments, accounts, posts, expenses, quotes, userName, onNewTask, onNewAppointment, onToggleTask, onOpen }) => {
  const [weekStart, setWeekStart] = React.useState(() => mondayOf(new Date()));
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(weekStart); d.setDate(d.getDate() + i); return d; });
  const today = isoOf(new Date());
  const from = isoOf(days[0]), to = isoOf(days[6]);
  const ym = today.slice(0, 7);

  const items = (iso: string) => [
    ...appointments.filter((a) => a.date === iso && a.status !== 'rifiutato').map((a) => ({ kind: 'appt' as const, id: a.id, time: a.time || '', title: a.title, sub: Object.values(a.participantNames || {}).slice(0, 3).join(', '), done: false, task: null as Task | null })),
    ...tasks.filter((t) => t.date === iso).map((t) => ({ kind: 'task' as const, id: t.id, time: t.time || '', title: t.title, sub: userName(t.assignee), done: !!t.done, task: t })),
  ].sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));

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
  const openTasksWeek = tasks.filter((t) => t.date >= from && t.date <= to && !t.done).length;

  const cards: { l: string; v: string; sub?: string; icon: React.ComponentType<{ className?: string }>; warn?: boolean }[] = [
    { l: 'Clienti seguiti', v: String(clienti.length), sub: `+ ${accounts.filter((a) => a.kind === 'societa').length} società del gruppo`, icon: Users },
    { l: 'Contenuti questa settimana', v: String(weekPosts.length), sub: `${toPublish.length} da pubblicare`, icon: CalendarDays },
    { l: 'Campagne attive', v: String(activeCamps), sub: plannedCamps ? `${plannedCamps} programmate` : 'nessuna programmata', icon: Megaphone },
    { l: 'Preventivi aperti', v: String(openQuotes.length), sub: openQuotes.length ? eur(openQuotes.reduce((s, q) => s + (q.total || 0), 0)) : undefined, icon: FileText },
    { l: 'Spese del mese', v: eur(monthSpend), icon: Wallet },
    { l: 'Senza programmazione', v: String(noPlan.length), sub: noPlan.slice(0, 2).map((a) => a.name).join(', ') + (noPlan.length > 2 ? '…' : ''), icon: AlertTriangle, warn: noPlan.length > 0 },
  ];

  return (
    <div className="flex flex-col gap-5 text-left">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-[22px] font-black tracking-tight text-[#161616] inline-flex items-center gap-2"><Megaphone className="w-5.5 h-5.5" /> Marketing · Dashboard</h2>
          <p className="text-[12.5px] text-[#6b6b6b] font-semibold mt-1">La settimana del team marketing e la situazione di tutti i clienti.</p>
        </div>
        <button onClick={() => onOpen('#strategico/mkt-centro')} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none">Apri l'Area Marketing <ArrowRight className="w-4 h-4" /></button>
      </div>

      {/* Visione d'insieme */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <button key={c.l} onClick={() => onOpen('#strategico/mkt-centro')} className="text-left bg-white border border-[#e2e2e2] rounded-[18px] p-3.5 shadow-sm hover:shadow-md transition-shadow cursor-pointer flex flex-col gap-1 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#a0a0a0]"><Icon className="w-3.5 h-3.5" /> {c.l}</span>
              <span className={`text-[22px] font-black leading-none ${c.warn ? 'text-[#e11d48]' : 'text-[#161616]'}`}>{c.v}</span>
              {c.sub && <span className="text-[11.5px] text-[#6b6b6b] font-semibold truncate">{c.sub}</span>}
            </button>
          );
        })}
      </div>

      {/* Agenda della settimana */}
      <div className="bg-white border border-[#e2e2e2] rounded-[22px] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <p className="text-[15px] font-black text-[#161616] inline-flex items-center gap-2"><CalendarDays className="w-4.5 h-4.5" /> Agenda di Strategico</p>
            <span className="text-[12px] text-[#8f8f8f] font-semibold">{openTasksWeek} impegni aperti questa settimana</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button onClick={() => setWeekStart((w) => { const d = new Date(w); d.setDate(d.getDate() - 7); return d; })} className="w-8 h-8 rounded-lg border border-[#e2e2e2] bg-white hover:bg-[#f5f5f3] flex items-center justify-center cursor-pointer"><ChevronLeft className="w-4 h-4" /></button>
            <button onClick={() => setWeekStart(mondayOf(new Date()))} className="px-3 h-8 rounded-lg border border-[#e2e2e2] bg-white hover:bg-[#f5f5f3] text-[12px] font-bold cursor-pointer">Questa settimana</button>
            <button onClick={() => setWeekStart((w) => { const d = new Date(w); d.setDate(d.getDate() + 7); return d; })} className="w-8 h-8 rounded-lg border border-[#e2e2e2] bg-white hover:bg-[#f5f5f3] flex items-center justify-center cursor-pointer"><ChevronRight className="w-4 h-4" /></button>
            <button onClick={() => onOpen('#aulico/agenda')} className="px-3 h-8 rounded-lg border border-[#e2e2e2] bg-white hover:bg-[#f5f5f3] text-[12px] font-bold cursor-pointer">Agenda completa</button>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2">
          {days.map((d) => {
            const iso = isoOf(d);
            const list = items(iso);
            const isToday = iso === today;
            return (
              <div key={iso} className={`rounded-[14px] border p-2 flex flex-col gap-1.5 min-h-[150px] ${isToday ? 'border-[#161616] bg-[#fafaf7]' : 'border-[#ececec] bg-white'}`}>
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-extrabold text-[#161616] capitalize">{d.toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric' })}</span>
                  {isToday && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#161616] text-white">oggi</span>}
                </div>
                {list.length === 0 && <span className="text-[11px] text-[#b0b0b0]">—</span>}
                {list.map((it) => (
                  <div key={`${it.kind}-${it.id}`} className={`rounded-lg px-2 py-1.5 text-[11.5px] border ${it.kind === 'appt' ? 'bg-[#f5f5f3] border-[#e5e5e5]' : 'bg-white border-[#ececec]'} ${it.done ? 'opacity-50' : ''}`}>
                    <div className="flex items-start gap-1.5">
                      {it.kind === 'task'
                        ? <button onClick={() => it.task && onToggleTask?.(it.task)} title={it.done ? 'Riapri' : 'Fatto'} className="bg-transparent border-none p-0 cursor-pointer shrink-0 mt-[1px]">{it.done ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <Circle className="w-3.5 h-3.5 text-[#a0a0a0]" />}</button>
                        : <Clock className="w-3.5 h-3.5 text-[#555] shrink-0 mt-[1px]" />}
                      <span className="min-w-0">
                        <b className={`block text-[#161616] leading-snug ${it.done ? 'line-through' : ''}`}>{it.time ? `${it.time} · ` : ''}{it.title}</b>
                        {it.sub && <span className="block text-[10.5px] text-[#8f8f8f] truncate">{it.sub}</span>}
                      </span>
                    </div>
                  </div>
                ))}
                <div className="mt-auto flex gap-1 pt-1">
                  <button onClick={() => onNewTask(iso)} title="Nuovo impegno" className="flex-1 inline-flex items-center justify-center gap-1 h-7 rounded-lg border border-dashed border-[#d4d4d4] text-[11px] font-bold text-[#555] bg-transparent cursor-pointer hover:border-[#161616]"><Plus className="w-3 h-3" /> Impegno</button>
                  <button onClick={() => onNewAppointment(iso)} title="Nuovo appuntamento" className="flex-1 inline-flex items-center justify-center gap-1 h-7 rounded-lg border border-dashed border-[#d4d4d4] text-[11px] font-bold text-[#555] bg-transparent cursor-pointer hover:border-[#161616]"><Plus className="w-3 h-3" /> Appunt.</button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default MktDashboard;
