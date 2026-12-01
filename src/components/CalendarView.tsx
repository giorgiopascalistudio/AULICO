/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ChevronLeft, ChevronRight, Plus, Calendar as CalendarIcon, Clock, Sparkles, Edit2, Check, X, UserPlus, Play, Square } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Project, Task, Appointment, TeamLeave } from '../types';
import { fmtMonthYear, fmtDayLong, DOW, addDays, startOfMonth, startOfWeek, isoDate, relDay, sameDay, parseISO } from '../utils';
import { apptOccursOn, apptDurationMin, SOC_META, recurrenceLabel, socFillStyle, PRIO_COLOR } from '../agenda';

interface CalendarViewProps {
  tasks: Task[];
  projects: Project[];
  appointments: Appointment[];
  calView: 'month' | 'week' | 'day';
  calDate: Date;
  onSetCalView: (view: 'month' | 'week' | 'day') => void;
  onSetCalDate: (date: Date) => void;
  onToggleTask: (taskId: string, date: string) => void;
  onEditTask: (taskId: string) => void;
  /** Apre il popup unico "Nuovo impegno" (impegno | appuntamento). UNICO punto di creazione. */
  onNewTask: (presetDate?: string) => void;
  /** Matita sugli appuntamenti nella vista giorno (apre il popup in modifica). */
  onEditAppointment?: (id: string) => void;
  onConfirmAppointment: (id: string) => void;
  onDeclineAppointment: (id: string) => void;
  onDeleteAppointment: (id: string) => void;
  myUid: string;
  myName?: string;
  teamLeave?: TeamLeave[];
  onSaveLeave?: (leave: TeamLeave) => void;
  onDeleteLeave?: (id: string) => void;
  /** Pannello Ferie & assenze: solo nell'agenda personale (Aulico), non nelle agende società. */
  showLeave?: boolean;
  /** Agenda di società: slug della società mostrata (le voci arrivano già filtrate da App). */
  socFilter?: string | null;
  /** Cronometro attività: avvia/ferma il timer sul task; runningTaskId = task col timer attivo. */
  onToggleTimer?: (task: Task) => void;
  runningTaskId?: string | null;
}

// ---- Vista settimana: griglia oraria ----
const WK_HOUR_START = 7;   // prima ora mostrata
const WK_HOUR_END = 22;    // ultima ora (esclusa dalle etichette, chiude la griglia)
const WK_HOUR_PX = 52;     // altezza di un'ora in px
const WK_EVENT_MIN = 45;   // durata visiva di default (nessuna durata sul modello)
const WK_EVENT_PX = 30;    // altezza minima blocco evento
const WK_HEADER_PX = 50;   // altezza intestazione colonna giorno (fissa → ore allineate)
const WK_ALLDAY_PX = 38;   // altezza fascia "senza orario" (fissa → ore allineate)

const hhmmToMin = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  const mins = (h || 0) * 60 + (m || 0);
  // clamp dentro la fascia visibile
  return Math.min(Math.max(mins, WK_HOUR_START * 60), WK_HOUR_END * 60 - WK_EVENT_MIN);
};

// Colori blocco agenda (scelta utente): riempimento = SOCIETÀ di riferimento, pallino = URGENZA.
// Completato → grigio neutro qualunque sia la società.
const DONE_FILL = { backgroundColor: '#f3f4f6', borderColor: '#d1d5db', color: '#9ca3af' };
const blockFill = (societa: string | null, done: boolean) => (done ? DONE_FILL : socFillStyle(societa));
const prioDotColor = (priority?: string | null): string => PRIO_COLOR[priority || ''] || '#9ca3af';

// impaginazione eventi sovrapposti: assegna colonne affiancate (col/ncol) per cluster.
// `cluster` = indice del gruppo di sovrapposti (serve al badge "+N" oltre WK_MAX_COLS).
const packDay = <E extends { start: number; end: number }>(evs: E[]): (E & { col: number; ncol: number; cluster: number })[] => {
  const sorted = [...evs].sort((a, b) => a.start - b.start || a.end - b.end);
  const out: (E & { col: number; ncol: number; cluster: number })[] = [];
  let cluster: (E & { col: number })[] = [];
  let clusterEnd = -1;
  let clusterIdx = 0;

  const flush = () => {
    const colEnds: number[] = []; // fine ultimo evento per colonna
    cluster.forEach(item => {
      let placed = false;
      for (let i = 0; i < colEnds.length; i++) {
        if (colEnds[i] <= item.start) { colEnds[i] = item.end; item.col = i; placed = true; break; }
      }
      if (!placed) { item.col = colEnds.length; colEnds.push(item.end); }
    });
    const ncol = colEnds.length || 1;
    cluster.forEach(item => out.push({ ...item, ncol, cluster: clusterIdx }));
    clusterIdx++;
    cluster = [];
    clusterEnd = -1;
  };

  sorted.forEach(ev => {
    if (cluster.length && ev.start >= clusterEnd) flush();
    cluster.push({ ...ev, col: 0 });
    clusterEnd = Math.max(clusterEnd, ev.end);
  });
  flush();
  return out;
};

// Massimo di colonne affiancate in griglia: oltre, gli eventi extra diventano un badge "+N"
// (il dettaglio completo è nella vista giorno, che si apre cliccando ovunque sul giorno).
const WK_MAX_COLS = 3;

export const CalendarView: React.FC<CalendarViewProps> = ({
  tasks,
  projects,
  appointments,
  calView,
  calDate,
  onSetCalView,
  onSetCalDate,
  onToggleTask,
  onEditTask,
  onNewTask,
  onEditAppointment,
  onConfirmAppointment,
  onDeclineAppointment,
  onDeleteAppointment,
  myUid,
  myName,
  teamLeave = [],
  onSaveLeave,
  onDeleteLeave,
  showLeave = true,
  socFilter = null,
  onToggleTimer,
  runningTaskId = null
}) => {
  const todayISO = isoDate(new Date());
  // Scope agenda: 'all' = tutta la squadra (voci condivise di società) · 'mine' = solo le mie
  // Agenda personale di Aulico: si parte da "Le mie" (tutto ciò a cui partecipo, in ogni società);
  // nell'agenda di una società si parte da tutta la squadra di quella società.
  const [scope, setScope] = React.useState<'all' | 'mine'>(socFilter ? 'all' : 'mine');
  const mineAppt = (a: Appointment) => (a.participants ? !!a.participants[myUid] : a.ownerUid === myUid);
  const mineTask = (t: Task) => t.assignee === myUid || (t.assignees || []).includes(myUid) || t.owner === myUid || (!t.assignee && !(t.assignees || []).length && t.createdBy === myUid);
  // Società di riferimento del task → colore blocco (esplicita, o dedotta dalla pratica collegata)
  const taskSoc = (t: Task): string | null =>
    t.societa || (t.projectId ? ((projects.find(p => p.id === t.projectId)?.division as string) || null) : null);

  const apptsOn = (iso: string): Appointment[] =>
    (appointments || []).filter(a => apptOccursOn(a, iso) && (scope === 'all' || mineAppt(a))).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));

  // Ferie/assenze che coprono il giorno (intervallo dateFrom..dateTo inclusivo).
  const leavesOn = (iso: string): TeamLeave[] =>
    (teamLeave || [])
      .filter(l => l.dateFrom && l.dateFrom <= iso && iso <= (l.dateTo || l.dateFrom) && (scope === 'all' || l.uid === myUid))
      .sort((a, b) => a.dateFrom.localeCompare(b.dateFrom));

  const occursOn = (t: Task, iso: string): boolean => {
    if (!t.date || iso < t.date) return false;
    const f = t.frequency || 'once';
    if (f === 'once') return iso === t.date;
    if (f === 'daily') return true;
    const a = parseISO(t.date);
    const d = parseISO(iso);
    if (isNaN(a.getTime()) || isNaN(d.getTime())) return false;
    const diff = Math.round((d.getTime() - a.getTime()) / 86400000);
    if (f === 'weekly') return diff % 7 === 0;
    if (f === 'monthly') {
      const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      return d.getDate() === Math.min(a.getDate(), lastDay);
    }
    return false;
  };

  const taskDoneOn = (t: Task, iso: string): boolean => {
    const f = t.frequency || 'once';
    if (f === 'once') return !!t.done;
    return !!(t.completions && t.completions[iso]);
  };

  const projTasksOn = (iso: string): Task[] => {
    const out: Task[] = [];
    projects.forEach(p => {
      Object.keys(p.phases || {}).forEach(phId => {
        const ph = p.phases[phId];
        Object.keys(ph.tasks || {}).forEach(tId => {
          const t = ph.tasks[tId];
          if (t.assignee === myUid && t.due === iso) {
            out.push({
              id: `p::${p.id}::${phId}::${tId}`,
              title: t.title,
              date: t.due,
              frequency: 'once',
              priority: 'media',
              assignee: t.assignee,
              projectId: p.id,
              done: !!t.done,
              createdAt: p.createdAt,
              updatedAt: p.updatedAt,
              createdBy: p.manager || '',
              _proj: true
            });
          }
        });
      });
    });
    return out;
  };

  const tasksOnDate = (iso: string): Task[] => {
    const std = tasks.filter(t => occursOn(t, iso) && (scope === 'all' || mineTask(t)));
    const prj = projTasksOn(iso);
    return [...std, ...prj].sort((a, b) => {
      const timeCompare = (a.time || '99:99').localeCompare(b.time || '99:99');
      if (timeCompare !== 0) return timeCompare;
      const prioVal = (p: string) => (p === 'urgente' ? 0 : p === 'alta' ? 1 : p === 'media' ? 2 : 3);
      return prioVal(a.priority) - prioVal(b.priority);
    });
  };

  const handlePrev = () => {
    const d = new Date(calDate);
    if (calView === 'month') {
      d.setMonth(d.getMonth() - 1);
    } else if (calView === 'week') {
      d.setDate(d.getDate() - 7);
    } else {
      d.setDate(d.getDate() - 1);
    }
    onSetCalDate(d);
  };

  const handleNext = () => {
    const d = new Date(calDate);
    if (calView === 'month') {
      d.setMonth(d.getMonth() + 1);
    } else if (calView === 'week') {
      d.setDate(d.getDate() + 7);
    } else {
      d.setDate(d.getDate() + 1);
    }
    onSetCalDate(d);
  };

  const handleToday = () => {
    onSetCalDate(new Date());
  };

  const calHeadLabel = () => {
    if (calView === 'month') return fmtMonthYear(calDate);
    if (calView === 'week') {
      const s = startOfWeek(calDate);
      const e = addDays(s, 6);
      const df = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' });
      const dfYear = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
      return `${df.format(s)} – ${dfYear.format(e)}`;
    }
    return fmtDayLong(calDate);
  };

  // RENDER MONTH VIEW
  const renderMonth = () => {
    const first = startOfMonth(calDate);
    const gridStart = startOfWeek(first);
    const cells = Array.from({ length: 42 }).map((_, i) => addDays(gridStart, i));

    return (
      <div className="bg-white border border-[#e2e2e2] rounded-[26px] overflow-hidden shadow-xs text-left">
        {/* Days of week header */}
        <div className="grid grid-cols-7 border-b border-[#ececec] bg-[#fbfbfb]">
          {DOW.map(day => (
            <div key={day} className="p-3.5 text-[11px] font-bold text-[#8a8a8a] tracking-widest uppercase text-center border-r border-[#f5f5f5] last:border-r-0">
              {day}
            </div>
          ))}
        </div>        {/* Days grid */}
        <div className="grid grid-cols-7 grid-rows-6 auto-rows-[minmax(52px,1fr)] md:auto-rows-[minmax(82px,1fr)] bg-gray-200 gap-[1px]">
          {cells.map((c, i) => {
            const iso = isoDate(c);
            const inMonth = c.getMonth() === calDate.getMonth();
            const list = tasksOnDate(iso);
            const aps = apptsOn(iso);
            const lv = leavesOn(iso);
            const lvShown = Math.min(lv.length, 2);
            const taskMax = Math.max(0, 2 - lvShown);
            const apsPending = aps.some(a => a.status === 'pending');
            const isToday = iso === todayISO;

            return (
              <div
                key={i}
                onClick={() => {
                  onSetCalDate(c);
                  onSetCalView('day');
                }}
                className={`bg-white p-1 min-h-[52px] md:min-h-[82px] transition-all duration-200 cursor-pointer flex flex-col justify-start hover:bg-slate-50/50 relative group ${
                  !inMonth ? 'bg-gray-50/30 text-gray-400 opacity-60' : ''
                } ${isToday ? 'bg-orange-50/15' : ''}`}
              >
                {/* Day Header Row */}
                <div className="flex justify-between items-center w-full mb-0.5 p-0.5">
                  <span
                    className={`inline-flex items-center justify-center font-bold text-[10px] md:text-[11px] min-w-[18px] h-[18px] md:min-w-[20px] md:h-[20px] rounded-full transition-all ${
                      isToday 
                        ? 'bg-orange-650 text-white shadow-xs' 
                        : !inMonth 
                        ? 'text-gray-400/70 hover:bg-gray-100' 
                        : 'text-gray-700 group-hover:bg-gray-100'
                    }`}
                  >
                    {c.getDate()}
                  </span>

                  {isToday && (
                    <span className="relative flex h-1.5 w-1.5 mr-0.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-450 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-orange-500"></span>
                    </span>
                  )}
                  {!isToday && aps.length > 0 && (
                    <span
                      title={`${aps.length} appuntamenti`}
                      className={`inline-flex items-center justify-center text-[8px] font-extrabold min-w-[14px] h-[14px] px-0.5 rounded-full ${apsPending ? 'bg-gray-400 text-white' : 'bg-emerald-500 text-white'}`}
                    >
                      {aps.length}
                    </span>
                  )}
                </div>

                {/* Desktop: Event lists rendered as horizontal Google Calendar-style strips */}
                <div className="hidden md:flex flex-col gap-0.5 w-full overflow-hidden mt-0.5">
                  {lv.slice(0, 2).map(l => (
                    <div
                      key={l.id}
                      title={`${LEAVE_LABEL[l.type]} · ${l.name}${l.note ? ` · ${l.note}` : ''}`}
                      className={`text-[9.5px] font-bold py-0.5 px-1 rounded truncate text-left border select-none leading-none ${LEAVE_STYLE[l.type]}`}
                    >
                      {LEAVE_LABEL[l.type]} · {l.name}
                    </div>
                  ))}
                  {list.slice(0, taskMax).map(t => {
                    const done = taskDoneOn(t, iso);

                    return (
                      <div
                        key={t.id}
                        className="text-[9.5px] font-bold py-0.5 px-1 rounded text-left border-l-2 select-none transition-all duration-150 hover:translate-x-0.5 shadow-3xs leading-none flex items-center gap-1 min-w-0"
                        style={blockFill(taskSoc(t), done)}
                        title={t.title}
                      >
                        {!done && <span className="w-1 h-1 rounded-full shrink-0" style={{ backgroundColor: prioDotColor(t.priority) }} />}
                        <span className={`truncate flex-1 ${done ? 'line-through opacity-60' : ''}`}>
                          {t.time && <span className="font-extrabold mr-0.5 text-[8.5px] opacity-75">{t.time}</span>}
                          {t.title}
                        </span>
                      </div>
                    );
                  })}

                  {list.length + Math.max(0, lv.length - 2) > taskMax && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onSetCalDate(c);
                        onSetCalView('day');
                      }}
                      className="text-[9px] font-bold text-gray-500 pl-1 mt-0.2 text-left bg-transparent border-none cursor-pointer hover:text-black transition-colors"
                    >
                      +{list.length - taskMax + Math.max(0, lv.length - 2)} altri...
                    </button>
                  )}
                </div>

                {/* Mobile: Clean visual circular indicator dots to keep month view completely scroll-free and beautiful */}
                <div className="flex md:hidden items-center justify-center gap-1 mt-1.5 flex-wrap w-full px-0.5 overflow-hidden">
                  {lv.slice(0, 2).map(l => (
                    <span
                      key={l.id}
                      className={`w-1.5 h-1.5 rounded-full ring-1 ring-white ${l.type === 'ferie' ? 'bg-indigo-500' : l.type === 'permesso' ? 'bg-amber-400' : 'bg-rose-500'}`}
                    />
                  ))}
                  {list.slice(0, Math.max(1, 3 - lvShown)).map(t => {
                    const done = taskDoneOn(t, iso);
                    const isProj = !!t._proj;

                    let dotColor = 'bg-emerald-500';
                    if (done) dotColor = 'bg-gray-300';
                    else if (isProj) dotColor = 'bg-indigo-500';
                    else if (t.priority === 'alta') dotColor = 'bg-rose-500';
                    else if (t.priority === 'media') dotColor = 'bg-amber-400';

                    return (
                      <span
                        key={t.id}
                        className={`w-1.5 h-1.5 rounded-full ${dotColor}`}
                      />
                    );
                  })}
                  {list.length > Math.max(1, 3 - lvShown) && (
                    <span className="text-[8px] font-bold text-gray-400 leading-none">
                      •
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  // RENDER WEEK VIEW — colonne giorno SEPARATE con fasce orarie (ore in verticale)
  const renderWeek = () => {
    const s = startOfWeek(calDate);
    const days = Array.from({ length: 7 }).map((_, i) => addDays(s, i));
    const hours = Array.from({ length: WK_HOUR_END - WK_HOUR_START }).map((_, i) => WK_HOUR_START + i);
    const gridH = (WK_HOUR_END - WK_HOUR_START) * WK_HOUR_PX;
    // Ferie/assenze: fascia all-day più alta per tutta la settimana (uguale nel gutter → ore allineate)
    const weekLeaves = days.map(d => leavesOn(isoDate(d)));
    const alldayPx = WK_ALLDAY_PX + (weekLeaves.some(x => x.length > 0) ? 22 : 0);
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const nowInRange = nowMin >= WK_HOUR_START * 60 && nowMin <= WK_HOUR_END * 60;

    return (
      <div className="bg-white border border-[#e2e2e2] rounded-[26px] shadow-xs text-left overflow-hidden">
        <div className="overflow-x-auto p-3">
          <div className="flex gap-2 min-w-[860px]">
            {/* Gutter ore (allineato alle colonne tramite spazi header+all-day fissi) */}
            <div className="w-[42px] shrink-0">
              <div style={{ height: WK_HEADER_PX + alldayPx }} />
              <div className="relative" style={{ height: gridH }}>
                {hours.map((h, idx) => (
                  <div key={h} className="absolute right-1.5 -translate-y-1/2 text-[10px] font-bold text-[#b0b0b0] tabular-nums" style={{ top: idx * WK_HOUR_PX }}>
                    {idx === 0 ? '' : `${h}:00`}
                  </div>
                ))}
              </div>
            </div>

            {/* Una colonna-card separata per ogni giorno */}
            {days.map((c, di) => {
              const iso = isoDate(c);
              const isToday = iso === todayISO;
              const lv = weekLeaves[di];
              const untimed = tasksOnDate(iso).filter(t => !t.time);
              const timed = tasksOnDate(iso).filter(t => !!t.time);
              const appts = apptsOn(iso).filter(a => !!a.time);
              // Appuntamenti senza orario (es. pubblicazioni del calendario): nella fascia "senza orario"
              const untimedAppts = apptsOn(iso).filter(a => !a.time);
              const events = [
                ...timed.map(t => {
                  const s = hhmmToMin(t.time!);
                  // durata: ora di fine esplicita → fascia reale; altrimenti durata stimata; altrimenti standard
                  const dur = apptDurationMin({ time: t.time, endTime: t.endTime }, t.estMinutes && t.estMinutes > 0 ? t.estMinutes : WK_EVENT_MIN);
                  const end = Math.min(s + dur, WK_HOUR_END * 60);
                  return { kind: 'task' as const, id: t.id, start: s, end: Math.max(end, s + WK_EVENT_MIN), title: t.title, t };
                }),
                ...appts.map(a => {
                  const s = hhmmToMin(a.time!);
                  // fine proporzionale alla durata (endTime), clampata alla fascia visibile
                  const end = Math.min(s + apptDurationMin(a), WK_HOUR_END * 60);
                  return { kind: 'appt' as const, id: a.id, start: s, end: Math.max(end, s + WK_EVENT_MIN), title: a.title, a };
                }),
              ];
              const placed = packDay(events);
              // Oltre WK_MAX_COLS sovrapposti: gli extra spariscono dalla griglia e resta un badge "+N"
              const overflow = new Map<number, { n: number; top: number }>();
              placed.forEach(p => {
                if (p.col >= WK_MAX_COLS) {
                  const o = overflow.get(p.cluster) || { n: 0, top: Infinity };
                  o.n++;
                  o.top = Math.min(o.top, p.start);
                  overflow.set(p.cluster, o);
                }
              });

              return (
                <div key={di} className={`flex-1 min-w-[104px] flex flex-col rounded-2xl border overflow-hidden bg-white ${isToday ? 'border-orange-300 ring-1 ring-orange-300/40' : 'border-[#ececec]'}`}>
                  {/* Intestazione giorno */}
                  <button
                    onClick={() => { onSetCalDate(c); onSetCalView('day'); }}
                    className={`flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${isToday ? 'bg-orange-50/50' : 'bg-[#fbfbfb] hover:bg-gray-50'}`}
                    style={{ height: WK_HEADER_PX }}
                  >
                    <span className={`text-[10px] uppercase tracking-widest font-bold ${isToday ? 'text-orange-650' : 'text-[#9a9a9a]'}`}>{DOW[di]}</span>
                    <span className={`inline-flex items-center justify-center font-extrabold text-[15px] leading-none w-7 h-7 rounded-full ${isToday ? 'bg-[#161616] text-white' : 'text-[#2b2b2b]'}`}>
                      {c.getDate()}
                    </span>
                  </button>

                  {/* Fascia "senza orario" (+ ferie/assenze del giorno) — click: apre la vista giorno */}
                  <div
                    onClick={() => { onSetCalDate(c); onSetCalView('day'); }}
                    className="border-t border-[#f0f0f0] px-1 py-1 flex flex-col gap-0.5 overflow-hidden cursor-pointer hover:bg-gray-50/60"
                    style={{ height: alldayPx }}
                  >
                    {lv.slice(0, 1).map(l => (
                      <div
                        key={l.id}
                        title={`${LEAVE_LABEL[l.type]} · ${l.name}${l.note ? ` · ${l.note}` : ''}`}
                        className={`text-[10px] font-bold py-0.5 px-1.5 rounded-md truncate text-left border select-none ${LEAVE_STYLE[l.type]}`}
                      >
                        {LEAVE_LABEL[l.type]} · {l.name}{lv.length > 1 ? ` +${lv.length - 1}` : ''}
                      </div>
                    ))}
                    {untimed.slice(0, 1).map(t => {
                      const done = taskDoneOn(t, iso);
                      return (
                        <button
                          key={t.id}
                          onClick={(e) => { e.stopPropagation(); onSetCalDate(c); onSetCalView('day'); }}
                          title={t.title}
                          className="text-[10px] font-bold py-0.5 px-1.5 rounded-md text-left border-l-2 cursor-pointer inline-flex items-center gap-1 min-w-0"
                          style={blockFill(taskSoc(t), done)}
                        >
                          {!done && <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: prioDotColor(t.priority) }} />}
                          <span className={`truncate ${done ? 'line-through opacity-60' : ''}`}>{t.title}</span>
                        </button>
                      );
                    })}
                    {untimed.length === 0 && untimedAppts.slice(0, 1).map(a => (
                      <button
                        key={a.id}
                        onClick={(e) => { e.stopPropagation(); onSetCalDate(c); onSetCalView('day'); }}
                        title={a.title}
                        className="text-[10px] font-bold py-0.5 px-1.5 rounded-md text-left border-l-2 cursor-pointer inline-flex items-center gap-1 min-w-0"
                        style={blockFill(a.societa || null, false)}
                      >
                        <span className="truncate">{a.title}</span>
                      </button>
                    ))}
                    {untimed.length + untimedAppts.length > 1 && (
                      <button onClick={(e) => { e.stopPropagation(); onSetCalDate(c); onSetCalView('day'); }} className="text-[9px] font-bold text-gray-500 pl-1 text-left bg-transparent border-none cursor-pointer hover:text-black">
                        +{untimed.length + untimedAppts.length - 1} senza orario
                      </button>
                    )}
                  </div>

                  {/* Corpo orario — click: apre la vista giorno */}
                  <div
                    onClick={() => { onSetCalDate(c); onSetCalView('day'); }}
                    className={`relative border-t border-[#f0f0f0] cursor-pointer ${isToday ? 'bg-orange-50/10' : 'hover:bg-gray-50/40'}`}
                    style={{
                      height: gridH,
                      backgroundImage: `repeating-linear-gradient(to bottom, transparent, transparent ${WK_HOUR_PX - 1}px, #f1f1f1 ${WK_HOUR_PX - 1}px, #f1f1f1 ${WK_HOUR_PX}px)`,
                    }}
                  >
                    {/* indicatore ora attuale */}
                    {isToday && nowInRange && (
                      <div className="absolute left-0 right-0 z-20 pointer-events-none" style={{ top: ((nowMin - WK_HOUR_START * 60) / 60) * WK_HOUR_PX }}>
                        <div className="h-[2px] bg-orange-500" />
                        <div className="absolute -left-[3px] -top-[3px] w-2 h-2 rounded-full bg-orange-500" />
                      </div>
                    )}

                    {placed.filter(p => p.col < WK_MAX_COLS).map(({ start, col, ncol, cluster: _cl, ...ev }) => {
                      const top = ((start - WK_HOUR_START * 60) / 60) * WK_HOUR_PX;
                      const effN = Math.min(ncol, WK_MAX_COLS);
                      const widthPct = 100 / effN;
                      const isTask = ev.kind === 'task';
                      const t = isTask ? (ev as any).t : null;
                      const a = !isTask ? (ev as any).a : null;
                      const done = isTask ? taskDoneOn(t, iso) : false;
                      const timeLabel = isTask ? t.time : a.time;
                      const endLabel = isTask ? t.endTime : a.endTime;
                      const soc = isTask ? taskSoc(t) : (a.societa || null);
                      const prio: string | null = isTask ? t.priority : (a.priority || null);
                      // NB: `start` è destrutturato fuori da `ev` — ev.start non esiste (era il bug del blocco sempre basso: NaN → height scartata)
                      const durH = Math.max(WK_EVENT_PX, ((ev.end - start) / 60) * WK_HOUR_PX - 4);
                      return (
                        <button
                          key={`${ev.kind}-${ev.id}`}
                          onClick={(e) => { e.stopPropagation(); onSetCalDate(c); onSetCalView('day'); }}
                          title={`${timeLabel}${endLabel ? `–${endLabel}` : ''} · ${ev.title}${soc && SOC_META[soc] ? ` · ${SOC_META[soc].label}` : ''}`}
                          className="absolute rounded-lg border-l-[3px] px-1.5 py-1 text-left overflow-hidden cursor-pointer shadow-3xs leading-tight z-10 ring-1 ring-white"
                          style={{
                            top: Math.max(0, top),
                            height: durH,
                            left: `calc(${col * widthPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                            ...blockFill(soc, done),
                          }}
                        >
                          <span className="flex items-center gap-1 text-[9px] font-extrabold opacity-70 tabular-nums leading-none">
                            {prio && !done && <span title={`Urgenza: ${prio}`} className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: prioDotColor(prio) }} />}
                            {timeLabel}{endLabel ? `–${endLabel}` : ''}
                          </span>
                          <span className={`block text-[10.5px] font-bold truncate ${done ? 'line-through opacity-60' : ''}`}>{ev.title}</span>
                        </button>
                      );
                    })}

                    {/* badge "+N": eventi oltre la terza colonna affiancata (dettaglio nella vista giorno) */}
                    {[...overflow.values()].map((o, oi) => (
                      <span
                        key={`ov-${oi}`}
                        title={`${o.n} altri — apri il giorno per il dettaglio`}
                        className="absolute right-0.5 z-20 inline-flex items-center justify-center min-w-[22px] h-[18px] px-1 rounded-full bg-[#161616] text-white text-[9px] font-extrabold shadow-sm pointer-events-none"
                        style={{ top: Math.max(0, ((o.top - WK_HOUR_START * 60) / 60) * WK_HOUR_PX + 2) }}
                      >
                        +{o.n}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  // RENDER DAY VIEW
  const renderDay = () => {
    const iso = isoDate(calDate);
    const list = tasksOnDate(iso);
    const dayAppts = apptsOn(iso);
    const dayLeaves = leavesOn(iso);

    return (
      <div className="bg-white border border-[#e2e2e2] rounded-[26px] p-6 shadow-xs text-left">
        {/* Il bottone "Nuovo impegno" è UNICO e vive nella barra dei controlli in alto. */}
        <div className="mb-6">
          <h2 className="text-[20px] font-extrabold tracking-tight text-[#161616] capitalize">{relDay(iso)}</h2>
          <span className="text-[12.5px] text-[#8a8a8a] font-medium">{list.length + dayAppts.length} impegni in agenda</span>
        </div>

        {/* Ferie/assenze del giorno */}
        {dayLeaves.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-4">
            {dayLeaves.map(l => (
              <span
                key={l.id}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[12px] font-bold ${LEAVE_STYLE[l.type]}`}
              >
                {LEAVE_LABEL[l.type]} · {l.uid === myUid ? 'Io' : l.name}
                {l.dateFrom !== l.dateTo && <span className="font-medium opacity-70">fino al {l.dateTo}</span>}
                {l.note && <span className="font-medium opacity-70">· {l.note}</span>}
              </span>
            ))}
          </div>
        )}

        {/* Appuntamenti del giorno */}
        {dayAppts.length > 0 && (
          <div className="flex flex-col gap-2.5 mb-4">
            {dayAppts.map(a => {
              const pending = a.status === 'pending';
              const refused = a.status === 'rifiutato';
              // posso confermare/rifiutare se sono un partecipante in attesa (o legacy: richiesta sulla mia agenda)
              const myState = a.participants ? a.participants[myUid] : undefined;
              const canRespond = myState === 'pending' || (!a.participants && pending && a.ownerUid === myUid);
              const partEntries = Object.entries(a.participants || {});
              return (
                <div
                  key={a.id}
                  className={`flex items-center justify-between gap-3.5 py-3.5 px-4 rounded-2xl border transition-all ${
                    pending
                      ? 'bg-gray-50 border-[#e2e2e2]'
                      : refused
                      ? 'bg-gray-50 border-[#f0f0f0] opacity-60'
                      : 'bg-emerald-50/60 border-emerald-200'
                  }`}
                  style={a.societa && SOC_META[a.societa] ? { borderLeft: `4px solid ${SOC_META[a.societa].color}` } : undefined}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${pending || refused ? 'bg-gray-200 text-gray-600' : a.societa ? '' : 'bg-emerald-100 text-emerald-700'}`}
                      style={!pending && !refused && a.societa ? socFillStyle(a.societa) : undefined}
                      title={a.societa ? SOC_META[a.societa]?.label : undefined}
                    >
                      {a.kind === 'nota' ? <Edit2 className="w-4 h-4" /> : <CalendarIcon className="w-4 h-4" />}
                    </span>
                    <div className="min-w-0">
                      <b className="text-[13.5px] text-[#161616] flex items-center gap-1.5 truncate">
                        {a.priority && <span className="w-2 h-2 rounded-full shrink-0" title={`Urgenza: ${a.priority}`} style={{ backgroundColor: prioDotColor(a.priority) }} />}
                        {a.time && <span className="font-extrabold text-[12px]">{a.time}{a.endTime ? `–${a.endTime}` : ''}</span>}
                        <span className="truncate">{a.title}</span>
                        {a.recurrence && <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#f0f0f0] text-[#6b6b6b] shrink-0">{recurrenceLabel(a.recurrence)}</span>}
                      </b>
                      <span className="text-[11.5px] text-[#8a8a8a] truncate block">
                        {[partEntries.length === 0 ? a.withName : null, a.createdByName && a.createdBy !== myUid ? `creato da ${a.createdByName}` : null, a.note]
                          .filter(Boolean)
                          .join(' · ')}
                        {pending && (partEntries.length > 0 ? ' · in attesa dei partecipanti' : ' · in attesa di conferma')}
                        {refused && ' · rifiutato'}
                      </span>
                      {/* Partecipanti con stato conferma */}
                      {partEntries.length > 0 && (
                        <span className="flex flex-wrap gap-1 mt-1.5">
                          {partEntries.map(([uid, st]) => (
                            <span
                              key={uid}
                              title={st === 'confermato' ? 'Ha confermato' : st === 'rifiutato' ? 'Ha rifiutato' : 'In attesa'}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${
                                st === 'confermato'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : st === 'rifiutato'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-white text-gray-500 border-gray-200'
                              }`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${st === 'confermato' ? 'bg-emerald-500' : st === 'rifiutato' ? 'bg-rose-500' : 'bg-gray-400'}`} />
                              {uid === myUid ? 'Io' : a.participantNames?.[uid] || 'Utente'}
                            </span>
                          ))}
                        </span>
                      )}
                    </div>
                  </div>
                  {(a as any).readOnly ? (
                    <span className="text-[11px] font-bold text-[#8f8f8f] shrink-0">dal calendario editoriale</span>
                  ) : (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {canRespond && (
                      <>
                        <button onClick={() => onConfirmAppointment(a.id)} title="Conferma" className="w-8 h-8 rounded-lg bg-[#1b1b1b] hover:bg-black text-white flex items-center justify-center cursor-pointer border-none">
                          <Check className="w-4 h-4" />
                        </button>
                        <button onClick={() => onDeclineAppointment(a.id)} title="Rifiuta" className="w-8 h-8 rounded-lg bg-white border border-[#e2e2e2] hover:bg-gray-50 text-gray-600 flex items-center justify-center cursor-pointer">
                          <X className="w-4 h-4" />
                        </button>
                      </>
                    )}
                    {onEditAppointment && (
                      <button onClick={() => onEditAppointment(a.id)} title="Modifica appuntamento" className="w-8 h-8 rounded-lg bg-white border border-[#e2e2e2] hover:bg-gray-50 hover:border-black text-gray-500 hover:text-[#161616] flex items-center justify-center cursor-pointer">
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button onClick={() => onDeleteAppointment(a.id)} title="Annulla appuntamento" className="w-8 h-8 rounded-lg bg-white border border-[#e2e2e2] hover:bg-red-50 hover:border-red-200 text-gray-400 hover:text-red-600 flex items-center justify-center cursor-pointer">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          {list.length > 0 || dayAppts.length > 0 ? (
            list.map(t => {
              const done = taskDoneOn(t, iso);
              const projModel = t.projectId ? projects.find(pr => pr.id === t.projectId) : null;
              const isProj = !!t._proj;

              return (
                <div
                  key={t.id}
                  className={`flex items-center justify-between gap-3.5 py-4 px-4 bg-gray-50/40 border border-[#f0f0f0] rounded-2xl transition-all duration-200 hover:border-gray-300 hover:bg-white ${
                    done ? 'opacity-65' : ''
                  }`}
                  style={(() => { const s = taskSoc(t); return s && SOC_META[s] ? { borderLeft: `4px solid ${SOC_META[s].color}` } : undefined; })()}
                >
                  <div className="flex items-center gap-3.5 flex-1 min-w-0">
                    <button
                      onClick={() => onToggleTask(t.id, iso)}
                      className="w-5.5 h-5.5 rounded-lg border-2 flex items-center justify-center transition-all duration-150 cursor-pointer flex-shrink-0"
                      style={{
                        borderColor: done ? '#15803d' : '#8a8a8a',
                        backgroundColor: done ? '#15803d' : 'white'
                      }}
                    >
                      {done && (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="w-[12px] h-[12px] text-white">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      )}
                    </button>

                    <div className="flex-1 min-w-0 text-left">
                      <b className={`block text-[15px] font-bold text-[#161616] leading-snug ${done ? 'line-through text-gray-500 font-medium' : ''}`}>
                        {t.title}
                      </b>
                      <div className="flex items-center gap-2 mt-1.5 flex-wrap text-gray-400 text-[11.5px] font-semibold">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[9.5px] uppercase tracking-wider font-extrabold ${
                          done ? 'bg-gray-100 text-gray-400' :
                          isProj ? 'bg-indigo-50 text-indigo-700' :
                          t.priority === 'alta' ? 'bg-rose-50 text-rose-700' :
                          t.priority === 'media' ? 'bg-amber-50 text-amber-500' :
                          'bg-emerald-50 text-emerald-700'
                        }`}>
                          <span className={`w-1 h-1 rounded-full ${
                            done ? 'bg-gray-400' :
                            isProj ? 'bg-indigo-600' :
                            t.priority === 'alta' ? 'bg-rose-600' :
                            t.priority === 'media' ? 'bg-amber-500' :
                            'bg-emerald-500'
                          }`} />
                          {isProj ? 'Cantiere' : t.priority === 'alta' ? 'Alta' : t.priority === 'media' ? 'Media' : 'Bassa'}
                        </span>
                        
                        {projModel && (
                          <span className="text-[#161616] hover:underline cursor-pointer bg-white px-2 py-0.5 rounded border border-gray-100 flex items-center gap-0.5">
                            · {projModel.name}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {t.time && (
                      <span className="bg-[#f0f0f0] text-[#161616] font-mono text-[11.5px] font-bold px-3 py-1.5 rounded-xl border border-gray-200 select-none flex items-center gap-1">
                        <Clock className="w-3 h-3 opacity-60" /> {t.time}{t.endTime ? `–${t.endTime}` : ''}
                      </span>
                    )}

                    {/* Cronometro attività (solo task reali, non le voci di cantiere) */}
                    {onToggleTimer && !isProj && !done && (() => {
                      const isRunning = runningTaskId === t.id;
                      return (
                        <button
                          onClick={(e) => { e.stopPropagation(); onToggleTimer(t); }}
                          title={isRunning ? 'Ferma e registra il tempo' : 'Avvia cronometro'}
                          className={`h-[34px] px-3 rounded-xl flex items-center gap-1.5 text-[11.5px] font-bold transition-colors cursor-pointer flex-shrink-0 border ${
                            isRunning ? 'bg-[#161616] text-white border-black' : 'bg-white text-[#161616] border-[#e2e2e2] hover:border-black'
                          }`}
                        >
                          {isRunning ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5" />}
                          {isRunning ? 'Ferma' : 'Avvia'}
                        </button>
                      );
                    })()}

                    <button
                      onClick={() => onEditTask(t.id)}
                      className="w-[34px] h-[34px] rounded-xl flex items-center justify-center text-[#8a8a8a] hover:bg-[#ececec] hover:text-[#161616] transition-colors cursor-pointer flex-shrink-0"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="text-center py-[72px] px-5 text-[#8a8a8a] bg-gray-50/20 border border-dashed border-gray-200 rounded-3xl">
              <CalendarIcon className="w-12 h-12 opacity-30 mx-auto mb-3 text-gray-400" />
              <b className="block text-[#161616] text-[15.5px] font-bold mb-1">Giornata libera</b>
              <p className="text-[13px] text-gray-400 max-w-[340px] mx-auto leading-relaxed">Nessun impegno per questo giorno. Usa il pulsante "Impegno o appuntamento" in alto per aggiungerne uno.</p>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Navigation & Controls panel */}
      <div className="flex items-center justify-between gap-4 flex-wrap text-left bg-transparent p-1">
        <div className="flex items-center gap-1 bg-white border border-[#e2e2e2] p-1 rounded-[18px] shadow-sm">
          <button
            onClick={handlePrev}
            className="w-8.5 h-8.5 rounded-xl hover:bg-[#f5f5f5] flex items-center justify-center transition-colors cursor-pointer border-none bg-transparent"
          >
            <ChevronLeft className="w-4.5 h-4.5 text-[#333]" />
          </button>
          <button
            onClick={handleToday}
            className="text-[12.5px] font-bold text-[#161616] px-3.5 py-1.5 hover:bg-[#f5f5f5] rounded-xl transition-colors cursor-pointer border-none bg-transparent"
          >
            Oggi
          </button>
          <button
            onClick={handleNext}
            className="w-8.5 h-8.5 rounded-xl hover:bg-[#f5f5f5] flex items-center justify-center transition-colors cursor-pointer border-none bg-transparent"
          >
            <ChevronRight className="w-4.5 h-4.5 text-[#333]" />
          </button>
        </div>

        <div className="flex items-center gap-2.5 min-w-0">
          <div className="font-extrabold text-[22px] tracking-tight text-[#161616] leading-none capitalize font-sans">
            {calHeadLabel()}
          </div>
          {/* Agenda di società: badge neutro + pallino (chiarisce perché si vedono solo le sue voci) */}
          {socFilter && SOC_META[socFilter] && (
            <span
              title={`Agenda di ${SOC_META[socFilter].label}: mostra solo le voci di questa società. L'agenda personale di Aulico le mostra tutte.`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#f1f1f1] text-[#555] text-[11px] font-bold shrink-0"
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: SOC_META[socFilter].color }} />
              Solo {SOC_META[socFilter].label}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Scope: tutta la squadra vs solo le mie voci */}
          <div className="pillbar flex items-center bg-[#f0f0f0] border border-[#e2e2e2] p-[3px] rounded-2xl gap-[2px]">
            {(['all', 'mine'] as const).map((s) => (
              <button key={s} onClick={() => setScope(s)} className={`text-[12px] font-bold px-3 py-1.5 rounded-xl cursor-pointer border-none transition-colors ${scope === s ? 'bg-white text-[#161616] font-extrabold shadow-2xs' : 'bg-transparent text-[#8a8a8a] hover:text-[#161616]'}`}>
                {s === 'all' ? (socFilter ? 'Tutta la squadra' : 'Tutte le società') : (socFilter ? 'Solo le mie' : 'Le mie')}
              </button>
            ))}
          </div>
          <div className="pillbar flex items-center bg-[#f0f0f0] border border-[#e2e2e2] p-[3px] rounded-2xl gap-[2px]">
            {(['day', 'week', 'month'] as const).map(view => (
              <button
                key={view}
                onClick={() => onSetCalView(view)}
                className={`text-[12.5px] font-bold px-[15px] py-1.5 rounded-xl cursor-pointer border-none outline-none flex items-center justify-center min-w-[76px] transition-colors duration-150 ${
                  calView === view
                    ? 'bg-white text-[#161616] font-extrabold shadow-2xs'
                    : 'bg-transparent text-[#8a8a8a] hover:text-[#161616]'
                }`}
              >
                {view === 'month' ? 'Mese' : view === 'week' ? 'Settimana' : 'Giorno'}
              </button>
            ))}
          </div>
          {/* UNICO punto di creazione (impegno | appuntamento): la data si preimposta sul giorno visualizzato */}
          <button
            onClick={() => onNewTask(isoDate(calDate))}
            className="btn bg-[#161616] hover:bg-black border-none text-white font-bold text-[12.5px] py-2.5 px-4 rounded-2xl flex items-center gap-1.5 cursor-pointer shadow-xs transition-all hover:scale-[1.01]"
          >
            <Plus className="w-4 h-4" /> Impegno o appuntamento
          </button>
        </div>
      </div>

      {/* Main calendar grid render with high fidelity wait transition */}
      <AnimatePresence mode="wait">
        <motion.div
          key={calView + '-' + calDate.toISOString()}
          initial={{ opacity: 0, y: 12, filter: 'blur(3px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none', transform: 'none' } }}
          exit={{ opacity: 0, y: -12, filter: 'blur(3px)' }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
        >
          {calView === 'month' ? renderMonth() : calView === 'week' ? renderWeek() : renderDay()}
        </motion.div>
      </AnimatePresence>

      {showLeave && <TeamLeavePanel teamLeave={teamLeave} myUid={myUid} myName={myName || ''} onSaveLeave={onSaveLeave} onDeleteLeave={onDeleteLeave} />}
    </div>
  );
};

// ---- Ferie & Assenze team ----
const LEAVE_LABEL: Record<TeamLeave['type'], string> = { ferie: 'Ferie', permesso: 'Permesso', malattia: 'Malattia' };
const LEAVE_STYLE: Record<TeamLeave['type'], string> = {
  ferie: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  permesso: 'bg-amber-50 text-amber-700 border-amber-200',
  malattia: 'bg-rose-50 text-rose-700 border-rose-200'
};

const TeamLeavePanel: React.FC<{
  teamLeave: TeamLeave[];
  myUid: string;
  myName: string;
  onSaveLeave?: (l: TeamLeave) => void;
  onDeleteLeave?: (id: string) => void;
}> = ({ teamLeave, myUid, myName, onSaveLeave, onDeleteLeave }) => {
  const [open, setOpen] = React.useState(false);
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [type, setType] = React.useState<TeamLeave['type']>('ferie');
  const [note, setNote] = React.useState('');
  const todayIso = isoDate(new Date());

  const upcoming = [...teamLeave].filter((l) => l.dateTo >= todayIso).sort((a, b) => a.dateFrom.localeCompare(b.dateFrom));
  // banner: ferie altrui che iniziano entro 7 giorni
  const soon = upcoming.filter((l) => {
    if (l.uid === myUid) return false;
    const days = Math.ceil((parseISO(l.dateFrom).getTime() - Date.now()) / 86400000);
    return days >= 0 && days <= 7;
  });

  const add = () => {
    if (!from || !onSaveLeave) return;
    const id = `leave-${Date.now()}-${Math.floor(Math.random() * 900)}`;
    onSaveLeave({ id, uid: myUid, name: myName || 'Membro', dateFrom: from, dateTo: to || from, type, note: note || null, at: Date.now() });
    setFrom(''); setTo(''); setType('ferie'); setNote(''); setOpen(false);
  };

  return (
    <div className="bg-white border border-[#e2e2e2] rounded-[24px] p-4 text-left">
      <div className="flex items-center justify-between mb-3">
        <h3 className="inline-flex items-center gap-2 text-[15px] font-extrabold text-[#161616]">
          <CalendarIcon className="w-5 h-5" /> Ferie & Assenze team
        </h3>
        <button onClick={() => setOpen((v) => !v)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#161616] text-white text-[12.5px] font-bold">
          <Plus className="w-4 h-4" /> Segna assenza
        </button>
      </div>

      {soon.length > 0 && (
        <div className="mb-3 p-3 rounded-2xl bg-amber-50 border border-amber-200 text-[12px] text-amber-800">
          <b>In arrivo entro 7 giorni:</b> {soon.map((l) => `${l.name} (${LEAVE_LABEL[l.type]} dal ${l.dateFrom})`).join(' · ')}
        </div>
      )}

      {open && (
        <div className="mb-3 p-3 rounded-2xl bg-[#fafafa] border border-[#eee] flex flex-wrap gap-2 items-end">
          <div className="flex flex-col gap-1"><label className="text-[11px] font-bold text-[#6b6b6b]">Dal</label><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-3 py-2 rounded-xl border border-[#e2e2e2] text-[12.5px] outline-none" /></div>
          <div className="flex flex-col gap-1"><label className="text-[11px] font-bold text-[#6b6b6b]">Al</label><input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-3 py-2 rounded-xl border border-[#e2e2e2] text-[12.5px] outline-none" /></div>
          <div className="flex flex-col gap-1"><label className="text-[11px] font-bold text-[#6b6b6b]">Tipo</label>
            <select value={type} onChange={(e) => setType(e.target.value as TeamLeave['type'])} className="px-2.5 py-2 rounded-xl border border-[#e2e2e2] text-[12px] outline-none">
              <option value="ferie">Ferie</option><option value="permesso">Permesso</option><option value="malattia">Malattia</option>
            </select>
          </div>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nota (facoltativa)" className="flex-1 min-w-[140px] px-3 py-2 rounded-xl border border-[#e2e2e2] text-[12.5px] outline-none" />
          <button onClick={add} disabled={!from} className="px-4 py-2 rounded-xl bg-[#161616] text-white text-[12.5px] font-bold disabled:opacity-40">Conferma</button>
        </div>
      )}

      {upcoming.length === 0 ? (
        <p className="text-[12.5px] italic text-[#9a9a9a] py-2">Nessuna assenza programmata.</p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {upcoming.map((l) => (
            <div key={l.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#eee]">
              <div className="flex items-center gap-2 min-w-0">
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border shrink-0 ${LEAVE_STYLE[l.type]}`}>{LEAVE_LABEL[l.type]}</span>
                <span className="text-[12.5px] font-bold text-[#161616] truncate">{l.name}</span>
                <span className="text-[11.5px] text-[#9a9a9a]">{l.dateFrom === l.dateTo ? l.dateFrom : `${l.dateFrom} → ${l.dateTo}`}{l.note ? ` · ${l.note}` : ''}</span>
              </div>
              {(l.uid === myUid) && onDeleteLeave && (
                <button onClick={() => onDeleteLeave(l.id)} className="text-rose-600 shrink-0"><X className="w-4 h-4" /></button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
