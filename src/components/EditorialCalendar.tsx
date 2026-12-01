/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * EditorialCalendar — Calendario editoriale come "anteprima di pubblicazione".
 * Hub marketing di Aulico/Strategico: gestisce i canali di TUTTE le società
 * (Onirico/Materico/Unico/Strategico/Fantastico) + clienti terzi. Ogni giorno
 * mostra le anteprime dei contenuti da pubblicare (immagine/video/carosello).
 * Inserimento media: drag&drop / file dal dispositivo (immagini inline) + link;
 * import dai documenti di una pratica SOLO se il cliente ha dato il consenso
 * (i progetti importabili arrivano già filtrati via `importProjects`).
 */
import React from 'react';
import {
  CalendarDays, ChevronLeft, ChevronRight, Plus, X, Trash2, Image as ImageIcon,
  Video, Layers, UploadCloud, Link2, FolderInput, Hash, ArrowLeft, ArrowRight, Copy, Check,
} from 'lucide-react';
import type { EditorialPost, EditorialMedia, EditorialStatus, EditorialPhase } from '../types';
import { safeUrl } from '../utils';

export interface EditorialChannel { key: string; label: string; color?: string }
export interface EditorialImportProject {
  id: string;
  name: string;
  docs: { id: string; name: string; url?: string | null; type?: string | null }[];
}
interface Props {
  posts: EditorialPost[];
  channels: EditorialChannel[];
  color?: string;
  canEdit?: boolean;
  initialChannel?: string;              // 'Tutti' oppure la key di un canale
  lockChannel?: boolean;                // vista account: canale fisso, selettore nascosto
  importProjects?: EditorialImportProject[];
  /** Date importanti da segnare nei giorni (es. festività del cliente). */
  marks?: { dateISO: string; label: string }[];
  onSave?: (p: EditorialPost) => void;
  onDelete?: (id: string) => void;
}

export const ED_STATUS: { id: EditorialStatus; label: string; color: string }[] = [
  { id: 'idea', label: 'Idea', color: '#6b7280' },
  { id: 'bozza', label: 'Bozza', color: '#b45309' },
  { id: 'programmato', label: 'Programmato', color: '#4338ca' },
  { id: 'pubblicato', label: 'Pubblicato', color: '#059669' },
];
const STATUS = ED_STATUS;
const statusOf = (s?: EditorialStatus) => STATUS.find((x) => x.id === (s || 'idea')) || STATUS[0];

/** Le 9 fasi del workflow contenuti (PDF: pulsanti con pallini rosso/verde). */
export const ED_PHASES: { id: EditorialPhase; label: string; short: string }[] = [
  { id: 'ideazione', label: 'Ideazione', short: 'Idea' },
  { id: 'bozza', label: 'Stesura bozza', short: 'Bozza' },
  { id: 'copy', label: 'Redazione copy', short: 'Copy' },
  { id: 'grafica', label: 'Realizzazione grafica', short: 'Grafica' },
  { id: 'revisione', label: 'Revisione interna', short: 'Revisione' },
  { id: 'approvazione', label: 'Approvazione cliente', short: 'Approvaz.' },
  { id: 'programmazione', label: 'Programmazione', short: 'Programm.' },
  { id: 'pubblicazione', label: 'Pubblicazione', short: 'Pubblicaz.' },
  { id: 'analisi', label: 'Analisi risultati', short: 'Analisi' },
];
/** Stato macro derivato dai pallini del workflow. */
export const deriveStatus = (wf?: Partial<Record<EditorialPhase, boolean>> | null): EditorialStatus => {
  if (!wf) return 'idea';
  if (wf.pubblicazione) return 'pubblicato';
  if (wf.programmazione) return 'programmato';
  if (wf.bozza || wf.copy || wf.grafica || wf.revisione || wf.approvazione) return 'bozza';
  return 'idea';
};
const PLATFORMS = ['Instagram', 'Facebook', 'LinkedIn', 'TikTok', 'YouTube'];
const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

const mkid = () => `ed-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const todayISO = () => iso(new Date());

/** src sicura per <img>: consente solo data:image/… e http/https. */
const imgSrc = (url?: string | null): string => {
  if (!url) return '';
  if (url.startsWith('data:image/')) return url;
  return safeUrl(url) || '';
};

/** Ridimensiona un'immagine a dataURL leggera (anteprima inline, no storage). */
function imageFileToDataUrl(file: File, maxDim = 1080, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      let { width, height } = img;
      const scale = Math.min(1, maxDim / Math.max(width, height));
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) { URL.revokeObjectURL(url); reject(new Error('no ctx')); return; }
      ctx.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('img load')); };
    img.src = url;
  });
}

/** Costruisce media (solo immagini inline) da una lista di file. Video/altro → ignorati (usa link). */
async function filesToMedia(files: File[]): Promise<{ media: EditorialMedia[]; skipped: number }> {
  const media: EditorialMedia[] = [];
  let skipped = 0;
  for (const f of files) {
    if (f.type.startsWith('image/')) {
      try { media.push({ id: mkid(), type: 'image', url: await imageFileToDataUrl(f), name: f.name, source: 'upload' }); }
      catch { skipped++; }
    } else skipped++;
  }
  return { media, skipped };
}

/** Contenuto testuale/visivo presente? (un post vuoto non si salva). */
const hasContent = (p: EditorialPost) =>
  !!((p.topic || '').trim() || (p.caption || '').trim() || (p.hashtags || '').trim() || (p.notes || '').trim() || (p.media || []).length);

/** Copia di un post (nuovo id, workflow ripartito da Ideazione). */
const cloneOf = (p: EditorialPost, dateISO = p.dateISO): EditorialPost => ({
  ...p,
  id: mkid(),
  dateISO,
  topic: `${(p.topic || p.caption || 'Contenuto').slice(0, 60)} (copia)`,
  workflow: { ideazione: true },
  status: 'idea',
  createdAt: Date.now(),
  updatedAt: Date.now(),
});


export const EditorialCalendar: React.FC<Props> = ({
  posts, channels, color = '#b45309', canEdit = false, initialChannel = 'Tutti', lockChannel = false, importProjects = [], marks = [], onSave, onDelete,
}) => {
  const [channel, setChannel] = React.useState<string>(initialChannel);
  React.useEffect(() => setChannel(initialChannel), [initialChannel]);
  const [cursor, setCursor] = React.useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [editing, setEditing] = React.useState<EditorialPost | null>(null);
  const [openDay, setOpenDay] = React.useState<string | null>(null); // pannello-giorno: tutti i contenuti del giorno

  // ── Trascinamento post (mouse + touch): pointer events, non HTML5 drag (che sul tablet non va).
  //    Mouse: parte dopo 6px. Touch: pressione lunga 350ms. Al rilascio su un altro giorno chiede Sposta/Copia.
  const [drag, setDrag] = React.useState<{ id: string; x: number; y: number; over: string | null } | null>(null);
  const [ask, setAsk] = React.useState<{ id: string; day: string; x: number; y: number } | null>(null);
  const pend = React.useRef<{ id: string; x0: number; y0: number; touch: boolean; timer: number | null; active: boolean } | null>(null);
  const suppressClick = React.useRef(false);
  const postsRef = React.useRef(posts);
  postsRef.current = posts;
  const onSaveRef = React.useRef(onSave);
  onSaveRef.current = onSave;

  const dayAt = (x: number, y: number) =>
    (document.elementFromPoint(x, y) as HTMLElement | null)?.closest('[data-day]')?.getAttribute('data-day') || null;

  const startPointer = (e: React.PointerEvent, p: EditorialPost) => {
    if (!canEdit || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const touch = e.pointerType !== 'mouse';
    const pd = { id: p.id, x0: e.clientX, y0: e.clientY, touch, timer: null as number | null, active: false };
    pend.current = pd;
    if (touch) {
      pd.timer = window.setTimeout(() => {
        if (pend.current !== pd) return;
        pd.active = true;
        setDrag({ id: p.id, x: pd.x0, y: pd.y0, over: p.dateISO });
        try { navigator.vibrate?.(15); } catch { /* opzionale */ }
      }, 350);
    }
  };

  React.useEffect(() => {
    const move = (e: PointerEvent) => {
      const pd = pend.current; if (!pd) return;
      if (!pd.active) {
        const dist = Math.hypot(e.clientX - pd.x0, e.clientY - pd.y0);
        if (pd.touch) { if (dist > 10) { if (pd.timer) clearTimeout(pd.timer); pend.current = null; } return; }
        if (dist < 6) return;
        pd.active = true;
      }
      setDrag({ id: pd.id, x: e.clientX, y: e.clientY, over: dayAt(e.clientX, e.clientY) });
    };
    const end = (e: PointerEvent, drop: boolean) => {
      const pd = pend.current; pend.current = null;
      if (!pd) return;
      if (pd.timer) clearTimeout(pd.timer);
      if (!pd.active) return;
      setDrag(null);
      suppressClick.current = true;
      window.setTimeout(() => { suppressClick.current = false; }, 80);
      if (!drop) return;
      const over = dayAt(e.clientX, e.clientY);
      const p = postsRef.current.find((x) => x.id === pd.id);
      if (!p || !over) return;
      if (over !== p.dateISO) setAsk({ id: p.id, day: over, x: e.clientX, y: e.clientY });
    };
    const up = (e: PointerEvent) => end(e, true);
    const cancel = (e: PointerEvent) => end(e, false);
    const tm = (e: TouchEvent) => { if (pend.current?.active) e.preventDefault(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('touchmove', tm, { passive: false });
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('touchmove', tm);
    };
  }, []);

  // Canale di un post (per badge nella vista "Tutti"): match per key o label legacy.
  const channelOf = React.useCallback(
    (p: EditorialPost) => channels.find((c) => c.key === p.channel || c.label === p.channel) || null,
    [channels],
  );

  // Il post può avere channel = key (nuovo) o label (legacy): matcha entrambi.
  const matchesChannel = React.useCallback((p: EditorialPost, ch: string) => {
    if (ch === 'Tutti') return true;
    if (p.channel === ch) return true;
    const c = channels.find((x) => x.key === ch);
    return !!c && p.channel === c.label;
  }, [channels]);

  const visible = React.useMemo(
    () => posts.filter((p) => matchesChannel(p, channel)),
    [posts, channel, matchesChannel],
  );
  const byDay = React.useMemo(() => {
    const m: Record<string, EditorialPost[]> = {};
    visible.forEach((p) => { (m[p.dateISO] ||= []).push(p); });
    Object.values(m).forEach((arr) => arr.sort((a, b) => (a.time || '99').localeCompare(b.time || '99')));
    return m;
  }, [visible]);

  // Griglia mese (6 settimane, lunedì-first)
  const cells = React.useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7; // 0=Lun
    const start = new Date(first); start.setDate(first.getDate() - offset);
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  }, [cursor]);

  const blank = (dateISO: string, media: EditorialMedia[] = []): EditorialPost => ({
    id: mkid(),
    channel: channel !== 'Tutti' ? channel : (channels[0]?.key || 'studio'),
    dateISO, time: null, topic: '', platform: 'Instagram', caption: '', hashtags: '', notes: '',
    status: 'idea', workflow: { ideazione: true }, media, createdAt: Date.now(),
  });

  const monthLabel = cursor.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
  const tISO = todayISO();

  // Drop di FILE dal computer su un giorno → nuovo contenuto con quelle immagini.
  const onDropDay = async (e: React.DragEvent, dateISO: string) => {
    if (!canEdit) return;
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files || []);
    if (!files.length) return;
    const { media } = await filesToMedia(files);
    setEditing(blank(dateISO, media));
  };

  const persist = (p: EditorialPost, extraPlatforms: string[] = []) => {
    onSave?.(p);
    // Stesso contenuto su più piattaforme: una scheda per piattaforma (KPI, workflow e
    // report restano per-piattaforma).
    extraPlatforms.forEach((pl) => onSave?.({ ...p, id: mkid(), platform: pl, createdAt: Date.now() }));
  };

  // Editor aperto su un contenuto che è stato eliminato (dopo la conferma): si chiude da solo.
  const existedRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!editing) { existedRef.current = null; return; }
    const ex = posts.some((x) => x.id === editing.id);
    if (ex) existedRef.current = editing.id;
    else if (existedRef.current === editing.id) { existedRef.current = null; setEditing(null); }
  }, [posts, editing]);
  const dragged = drag ? posts.find((p) => p.id === drag.id) : null;
  const marksByDay = React.useMemo(() => {
    const m: Record<string, string[]> = {};
    marks.forEach((k) => { (m[k.dateISO] ||= []).push(k.label); });
    return m;
  }, [marks]);
  const askPost = ask ? posts.find((p) => p.id === ask.id) : null;
  const doAsk = (mode: 'sposta' | 'copia') => {
    if (ask && askPost) {
      if (mode === 'copia') onSave?.(cloneOf(askPost, ask.day));
      else onSave?.({ ...askPost, dateISO: ask.day, updatedAt: Date.now() });
    }
    setAsk(null);
  };

  return (
    <div className="flex flex-col gap-4 text-left">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-[22px] font-black tracking-tight text-[#161616] inline-flex items-center gap-2">
            <CalendarDays className="w-5.5 h-5.5 text-[#161616]" /> Calendario editoriale
          </h2>
          <p className="text-[12.5px] text-[#6b6b6b] font-semibold mt-1">
            {canEdit
              ? 'Trascina un post su un altro giorno per spostarlo o copiarlo (su tablet tieni premuto) · trascina immagini su un giorno per creare un post.'
              : 'Sola consultazione · click sul giorno per il dettaglio.'}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {!lockChannel && (
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#e2e2e2] text-[12.5px] font-bold outline-none focus:border-[#161616] bg-white cursor-pointer"
            >
              <option value="Tutti">Tutti i canali</option>
              {channels.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          )}
          {canEdit && (
            <button onClick={() => setEditing(blank(tISO))} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none">
              <Plus className="w-4 h-4" /> Nuovo contenuto
            </button>
          )}
        </div>
      </div>

      {/* Barra mese */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1">
          <button onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} className="w-9 h-9 rounded-xl border border-[#e2e2e2] bg-white hover:bg-[#f5f5f3] flex items-center justify-center cursor-pointer"><ChevronLeft className="w-4 h-4" /></button>
          <button onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} className="w-9 h-9 rounded-xl border border-[#e2e2e2] bg-white hover:bg-[#f5f5f3] flex items-center justify-center cursor-pointer"><ChevronRight className="w-4 h-4" /></button>
          <button onClick={() => { const d = new Date(); setCursor(new Date(d.getFullYear(), d.getMonth(), 1)); }} className="ml-1 px-3 h-9 rounded-xl border border-[#e2e2e2] bg-white hover:bg-[#f5f5f3] text-[12px] font-bold cursor-pointer">Oggi</button>
        </div>
        <span className="text-[16px] font-black text-[#161616] capitalize">{monthLabel}</span>
        <span className="text-[11.5px] text-[#767676] font-semibold">{visible.length} contenuti</span>
      </div>

      {/* Griglia calendario */}
      <div className="rounded-[20px] border border-[#e6e6e6] overflow-hidden bg-white">
        <div className="grid grid-cols-7 bg-[#f7f6f4] border-b border-[#eee]">
          {WEEKDAYS.map((w) => <div key={w} className="px-2 py-2 text-[11.5px] font-extrabold uppercase tracking-wider text-[#767676] text-center">{w}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((d, i) => {
            const dISO = iso(d);
            const inMonth = d.getMonth() === cursor.getMonth();
            const isToday = dISO === tISO;
            const dayPosts = byDay[dISO] || [];
            const isOver = !!drag && drag.over === dISO;
            return (
              <div
                key={i}
                data-day={dISO}
                onDragOver={(e) => { if (canEdit) e.preventDefault(); }}
                onDrop={(e) => onDropDay(e, dISO)}
                onClick={() => { if (!suppressClick.current) setOpenDay(dISO); }}
                className={`min-h-[104px] border-b border-r border-[#f0f0f0] p-1.5 flex flex-col gap-1 ${isOver ? 'bg-[#f1f0ec] ring-2 ring-inset ring-[#161616]' : inMonth ? 'bg-white' : 'bg-[#fafafa]'} cursor-pointer hover:bg-[#faf9f7] ${(i + 1) % 7 === 0 ? 'border-r-0' : ''}`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-[12px] font-bold w-5 h-5 flex items-center justify-center rounded-full ${isToday ? 'bg-[#161616] text-white' : inMonth ? 'text-[#555]' : 'text-[#c0c0c0]'}`}>{d.getDate()}</span>
                  {dayPosts.length > 0 && <span className="text-[10.5px] font-bold text-[#8f8f8f]">{dayPosts.length}</span>}
                </div>
                {(marksByDay[dISO] || []).map((lb) => (
                  <span key={lb} title={lb} className="text-[10px] font-bold text-amber-800 bg-amber-50 rounded px-1 truncate">★ {lb}</span>
                ))}
                <div className="flex flex-col gap-1">
                  {dayPosts.slice(0, 3).map((p) => (
                    <PostChip
                      key={p.id}
                      post={p}
                      canEdit={canEdit}
                      dragging={drag?.id === p.id}
                      channel={channel === 'Tutti' ? channelOf(p) : null}
                      onOpen={(e) => { e.stopPropagation(); if (!suppressClick.current) setEditing(p); }}
                      onPointerDown={(e) => startPointer(e, p)}
                    />
                  ))}
                  {dayPosts.length > 3 && (
                    <button onClick={(e) => { e.stopPropagation(); setOpenDay(dISO); }} className="text-[11px] text-[#4338ca] font-bold pl-1 text-left cursor-pointer bg-transparent border-none hover:underline">
                      +{dayPosts.length - 3} altri…
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Legenda stati */}
      <div className="flex items-center gap-3 flex-wrap">
        {STATUS.map((s) => <span key={s.id} className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#6b6b6b]"><span className="w-2.5 h-2.5 rounded-full" style={{ background: s.color }} />{s.label}</span>)}
      </div>

      {/* Fantasma del post trascinato */}
      {drag && dragged && (
        <div className="fixed z-[250] pointer-events-none -translate-x-1/2 -translate-y-1/2 px-2.5 py-1.5 rounded-lg bg-[#161616] text-white text-[11.5px] font-bold shadow-xl max-w-[180px] truncate" style={{ left: drag.x, top: drag.y }}>
          {dragged.topic || dragged.caption || 'Contenuto'}
        </div>
      )}

      {/* Rilascio su un altro giorno: sposta o copia? */}
      {ask && askPost && (
        <div className="fixed inset-0 z-[240]" onClick={() => setAsk(null)}>
          <div
            className="fixed bg-white rounded-[16px] border border-[#e2e2e2] shadow-2xl p-2 flex flex-col gap-1 w-[220px]"
            style={{ left: Math.min(ask.x, window.innerWidth - 232), top: Math.min(ask.y, window.innerHeight - 150) }}
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-[11.5px] font-bold text-[#767676] px-2 pt-1 truncate">
              {new Date(`${ask.day}T12:00:00`).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' })} · {askPost.topic || askPost.caption || 'Contenuto'}
            </p>
            <button onClick={() => doAsk('sposta')} className="text-left px-3 py-2 rounded-lg bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none inline-flex items-center gap-2"><ArrowRight className="w-4 h-4" /> Sposta qui</button>
            <button onClick={() => doAsk('copia')} className="text-left px-3 py-2 rounded-lg bg-white hover:bg-[#f5f5f3] text-[#161616] text-[12.5px] font-bold cursor-pointer border border-[#e2e2e2] inline-flex items-center gap-2"><Copy className="w-4 h-4" /> Copia qui</button>
            <button onClick={() => setAsk(null)} className="text-left px-3 py-1.5 rounded-lg bg-transparent hover:bg-[#f5f5f3] text-[#767676] text-[12px] font-bold cursor-pointer border-none">Annulla</button>
          </div>
        </div>
      )}

      {/* PANNELLO-GIORNO — tutti i contenuti del giorno (anche oltre i 3 in cella) + aggiungi */}
      {openDay && !editing && (
        <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setOpenDay(null)}>
          <div className="bg-white rounded-[24px] w-full max-w-md max-h-[85vh] overflow-y-auto p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[15px] font-extrabold text-[#161616] inline-flex items-center gap-2 capitalize">
                <CalendarDays className="w-4.5 h-4.5 text-[#161616]" />
                {new Date(`${openDay}T12:00:00`).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}
              </h3>
              <button onClick={() => setOpenDay(null)} className="w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-500 cursor-pointer bg-transparent border-none"><X className="w-4 h-4" /></button>
            </div>
            <div className="flex flex-col gap-2">
              {(byDay[openDay] || []).map((p) => {
                const st = statusOf(p.status);
                const ch = channelOf(p);
                const cover = (p.media || []).find((m) => m.type === 'image');
                const hasVid = (p.media || []).some((m) => m.type === 'video');
                return (
                  <div key={p.id} className="flex items-stretch rounded-xl overflow-hidden border border-[#e6e6e6] bg-white hover:border-[#c0c0c0]">
                    <button onClick={() => setEditing(p)} className="text-left flex items-stretch gap-0 flex-1 min-w-0 cursor-pointer p-0 bg-transparent border-none">
                      <span className="w-1.5 shrink-0" style={{ background: st.color }} />
                      {cover ? (
                        <img src={imgSrc(cover.url)} alt="" draggable={false} className="w-14 h-14 object-cover shrink-0 bg-[#f0f0f0]" />
                      ) : hasVid ? (
                        <span className="w-14 h-14 shrink-0 bg-[#f5f5f3] flex items-center justify-center text-[#9a9a9a]"><Video className="w-5 h-5" /></span>
                      ) : null}
                      <span className="min-w-0 flex-1 px-2.5 py-1.5 flex flex-col justify-center">
                        <b className="text-[12.5px] text-[#161616] truncate">{p.topic || p.caption || 'Senza titolo'}</b>
                        <span className="text-[11.5px] text-[#767676] truncate">{[p.time, p.platform, st.label].filter(Boolean).join(' · ')}</span>
                        {ch && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#6b6b6b] mt-0.5">
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: ch.color || '#8a8a8a' }} /> {ch.label}
                          </span>
                        )}
                      </span>
                    </button>
                    {canEdit && (
                      <button onClick={() => { const c = cloneOf(p); persist(c); setEditing(c); }} title="Duplica" className="px-2.5 text-[#767676] hover:text-[#161616] hover:bg-[#f5f5f3] cursor-pointer bg-transparent border-none border-l border-[#f0f0f0]">
                        <Copy className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
              {(byDay[openDay] || []).length === 0 && (
                <p className="text-[12.5px] text-[#767676] bg-[#fafafa] border border-[#ececec] rounded-xl p-4 text-center">Nessun contenuto pianificato in questo giorno.</p>
              )}
            </div>
            {canEdit && (
              <button onClick={() => setEditing(blank(openDay))} className="mt-3 w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none">
                <Plus className="w-4 h-4" /> Aggiungi contenuto in questo giorno
              </button>
            )}
          </div>
        </div>
      )}

      {editing && (
        <PostEditor
          key={editing.id}
          post={editing}
          channels={channels}
          canEdit={canEdit}
          lockChannel={lockChannel}
          exists={posts.some((x) => x.id === editing.id)}
          importProjects={importProjects}
          onClose={() => setEditing(null)}
          onPersist={persist}
          onDuplicate={(p) => { const c = cloneOf(p); persist(c); setEditing(c); }}
          onDelete={onDelete ? (id) => onDelete(id) : undefined}
        />
      )}
    </div>
  );
};

/** Mini-card di un contenuto dentro la cella-giorno (con badge canale nella vista "Tutti"). */
const PostChip: React.FC<{
  post: EditorialPost; canEdit: boolean; dragging?: boolean; channel?: EditorialChannel | null;
  onOpen: (e: React.MouseEvent) => void; onPointerDown: (e: React.PointerEvent) => void;
}> = ({ post, canEdit, dragging, channel, onOpen, onPointerDown }) => {
  const st = statusOf(post.status);
  const media = post.media || [];
  const cover = media.find((m) => m.type === 'image');
  const hasVideo = media.some((m) => m.type === 'video');
  return (
    <div
      onPointerDown={onPointerDown}
      onClick={onOpen}
      onContextMenu={(e) => { if (canEdit) e.preventDefault(); }}
      style={{ WebkitTouchCallout: 'none' } as React.CSSProperties}
      className={`group relative rounded-lg overflow-hidden border border-[#e8e8e8] bg-white hover:border-[#cfcfcf] shadow-3xs ${canEdit ? 'cursor-grab' : 'cursor-pointer'} ${dragging ? 'opacity-40' : ''}`}
      title={`${post.topic || post.caption || 'Contenuto'}${channel ? ` — ${channel.label}` : ''}`}
    >
      <div className="flex items-stretch">
        <span className="w-1 shrink-0" style={{ background: st.color }} />
        {cover ? (
          <div className="relative w-9 h-9 shrink-0 bg-[#f0f0f0]">
            <img src={imgSrc(cover.url)} alt="" draggable={false} className="w-full h-full object-cover" />
            {media.length > 1 && <span className="absolute top-0.5 right-0.5 bg-black/70 text-white text-[8px] font-bold px-1 rounded inline-flex items-center gap-0.5"><Layers className="w-2 h-2" />{media.length}</span>}
          </div>
        ) : hasVideo ? (
          <div className="w-9 h-9 shrink-0 bg-[#f5f5f3] flex items-center justify-center text-[#9a9a9a]"><Video className="w-4 h-4" /></div>
        ) : null}
        <div className="min-w-0 flex-1 px-1.5 py-1">
          <b className="block text-[11.5px] leading-tight text-[#161616] truncate">{post.sponsor?.enabled && <span title="Sponsorizzato" className="inline-block mr-1 px-1 rounded bg-[#161616] text-white text-[9px]">€</span>}{post.topic || post.caption || 'Senza titolo'}</b>
          <span className="block text-[10px] text-[#767676] truncate">
            {channel && <span className="inline-flex items-center gap-0.5 mr-1"><span className="w-1.5 h-1.5 rounded-full inline-block" style={{ background: channel.color || '#8a8a8a' }} />{channel.label}</span>}
            {[post.platform, post.time].filter(Boolean).join(' · ') || st.label}
          </span>
        </div>
      </div>
    </div>
  );
};

/**
 * Editor del contenuto. SI SALVA DA SOLO (bug riunione 30/11: chiudendo con la X il post
 * si perdeva): autosave dopo 1,2s di pausa + salvataggio alla chiusura (X, click fuori, Esc).
 * Un post completamente vuoto non viene salvato.
 */
const PostEditor: React.FC<{
  post: EditorialPost;
  channels: EditorialChannel[];
  canEdit: boolean;
  lockChannel?: boolean;
  exists: boolean;
  importProjects: EditorialImportProject[];
  onClose: () => void;
  onPersist: (p: EditorialPost, extraPlatforms?: string[]) => void;
  onDuplicate: (p: EditorialPost) => void;
  onDelete?: (id: string) => void;
}> = ({ post, channels, canEdit, lockChannel = false, exists, importProjects, onClose, onPersist, onDuplicate, onDelete }) => {
  // Normalizza il canale legacy (label) alla key dell'account.
  const normCh = channels.find((c) => c.key === post.channel)?.key
    || channels.find((c) => c.label === post.channel)?.key
    || post.channel;
  const [d, setD] = React.useState<EditorialPost>({ ...post, channel: normCh, media: post.media || [] });
  const [wasNew] = React.useState(!exists);
  const set = (c: Partial<EditorialPost>) => setD((p) => ({ ...p, ...c }));
  const togglePhase = (ph: EditorialPhase) => {
    const wf = { ...(d.workflow || {}), [ph]: !(d.workflow || {})[ph] };
    setD((p) => ({ ...p, workflow: wf, status: deriveStatus(wf) }));
  };
  // Piattaforme: SEMPRE multiple (anche in modifica). La prima resta su questo post,
  // le altre diventano copie alla chiusura.
  const [platforms, setPlatforms] = React.useState<string[]>(post.platform ? [post.platform] : []);
  const togglePlatform = (pl: string) => setPlatforms((cur) => (cur.includes(pl) ? cur.filter((x) => x !== pl) : [...cur, pl]));

  const [importing, setImporting] = React.useState(false);
  const [linkVal, setLinkVal] = React.useState('');
  const [dropActive, setDropActive] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const inp = 'w-full px-3 py-2 rounded-lg border border-[#e2e2e2] text-[13px] outline-none focus:border-[#161616] bg-white disabled:bg-[#f7f7f5]';
  const lbl = 'text-[11px] font-bold uppercase tracking-wider text-[#767676]';
  const media = d.media || [];
  const isCarousel = media.length > 1;

  // ── Salvataggio automatico
  const build = (): EditorialPost => ({ ...d, platform: platforms[0] || d.platform || null, topic: (d.topic || '').trim() || null });
  const sigOf = (p: EditorialPost) => JSON.stringify({ ...p, updatedAt: 0 });
  const lastSig = React.useRef<string>(exists ? sigOf({ ...post, channel: normCh, media: post.media || [] }) : '');
  const [savedAt, setSavedAt] = React.useState<number | null>(null);
  const persist = (final: boolean): EditorialPost | null => {
    if (!canEdit) return null;
    const out = build();
    if (!hasContent(out)) return null;
    const extras = final ? platforms.filter((pl) => pl !== out.platform) : [];
    const sig = sigOf(out);
    if (sig !== lastSig.current || extras.length) {
      onPersist({ ...out, updatedAt: Date.now() }, extras);
      lastSig.current = sig;
      setSavedAt(Date.now());
    }
    return out;
  };
  const persistRef = React.useRef(persist);
  persistRef.current = persist;
  React.useEffect(() => {
    if (!canEdit) return;
    const t = window.setTimeout(() => persistRef.current(false), 1200);
    return () => window.clearTimeout(t);
  }, [d, platforms, canEdit]);
  const close = () => { persistRef.current(true); onClose(); };
  const closeRef = React.useRef(close);
  closeRef.current = close;
  React.useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const duplicate = () => { const out = persist(true); if (out) onDuplicate(out); };

  const addFiles = async (files: File[]) => {
    if (!files.length) return;
    const { media: nm } = await filesToMedia(files);
    if (nm.length) setD((p) => ({ ...p, media: [...(p.media || []), ...nm] }));
  };
  const addLink = () => {
    const u = linkVal.trim();
    if (!u || !safeUrl(u)) return;
    const isVid = /\.(mp4|mov|webm|m4v)(\?|$)/i.test(u) || /youtu|vimeo|tiktok/i.test(u);
    set({ media: [...media, { id: mkid(), type: isVid ? 'video' : 'image', url: u, source: 'link' }] });
    setLinkVal('');
  };
  const addFromDoc = (projId: string, doc: { id: string; name: string; url?: string | null; type?: string | null }) => {
    const u = doc.url || '';
    if (!u || !safeUrl(u)) return;
    const isVid = (doc.type || '').startsWith('video') || /\.(mp4|mov|webm|m4v)(\?|$)/i.test(u);
    set({ media: [...media, { id: mkid(), type: isVid ? 'video' : 'image', url: u, name: doc.name, source: 'project', projectId: projId }] });
  };
  const removeMedia = (id: string) => set({ media: media.filter((m) => m.id !== id) });
  const moveMedia = (id: string, dir: -1 | 1) => {
    const i = media.findIndex((m) => m.id === id); const j = i + dir;
    if (i < 0 || j < 0 || j >= media.length) return;
    const arr = media.slice();[arr[i], arr[j]] = [arr[j], arr[i]]; set({ media: arr });
  };

  const st = statusOf(d.status);
  const extraCount = platforms.filter((pl) => pl !== (platforms[0] || d.platform)).length;

  return (
    <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={close}>
      <div className="bg-white rounded-[24px] w-full max-w-2xl max-h-[92vh] overflow-y-auto p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        {/* Testata: titolo, stato, salvataggio, azioni */}
        <div className="flex items-center justify-between mb-3 gap-2">
          <h3 className="text-[16px] font-extrabold text-[#161616] inline-flex items-center gap-2 flex-wrap">
            <CalendarDays className="w-4.5 h-4.5" /> {wasNew ? 'Nuovo contenuto' : 'Modifica contenuto'}
            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#f1f1f1] text-[#555]"><span className="w-2 h-2 rounded-full" style={{ background: st.color }} />{st.label}</span>
            {isCarousel && <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 inline-flex items-center gap-1"><Layers className="w-3 h-3" /> Carosello · {media.length}</span>}
          </h3>
          <div className="flex items-center gap-1 shrink-0">
            {canEdit && savedAt && <span className="text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1 mr-1"><Check className="w-3.5 h-3.5" /> Salvato</span>}
            {canEdit && hasContent(d) && <button onClick={duplicate} title="Duplica" className="p-1.5 rounded-lg hover:bg-gray-100 text-[#555] cursor-pointer bg-transparent border-none"><Copy className="w-4 h-4" /></button>}
            {canEdit && exists && onDelete && <button onClick={() => onDelete(d.id)} title="Elimina" className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-500 cursor-pointer bg-transparent border-none"><Trash2 className="w-4 h-4" /></button>}
            <button onClick={close} title="Chiudi (si salva da solo)" className="w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-500 cursor-pointer bg-transparent border-none"><X className="w-4 h-4" /></button>
          </div>
        </div>

        {/* QUANDO E DOVE — account, data, ora, piattaforme */}
        <div className="grid grid-cols-1 sm:grid-cols-[2fr_1.3fr_1fr] gap-2.5">
          <label className="flex flex-col gap-1"><span className={lbl}>Account</span>
            <select disabled={!canEdit || lockChannel} value={d.channel} onChange={(e) => set({ channel: e.target.value })} className={inp}>
              {!channels.some((c) => c.key === d.channel) && <option value={d.channel}>{d.channel}</option>}
              {channels.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1"><span className={lbl}>Data</span>
            <input disabled={!canEdit} type="date" value={d.dateISO} onChange={(e) => set({ dateISO: e.target.value })} className={inp} /></label>
          <label className="flex flex-col gap-1"><span className={lbl}>Ora di pubblicazione</span>
            <input disabled={!canEdit} type="time" value={d.time || ''} onChange={(e) => set({ time: e.target.value || null })} className={`${inp} ${!d.time && canEdit ? '!border-amber-400' : ''}`} />
            {!d.time && canEdit && <span className="text-[10.5px] font-bold text-amber-700">Mettila: così compare all'ora giusta nell'agenda del Marketing</span>}</label>
        </div>
        <div className="flex flex-col gap-1 mt-2.5">
          <span className={lbl}>Piattaforme <span className="normal-case font-semibold">{extraCount > 0 ? `· alla chiusura si crea una copia per ${extraCount === 1 ? "l'altra" : `le altre ${extraCount}`}` : '(anche più di una)'}</span></span>
          <div className="flex flex-wrap gap-1">
            {PLATFORMS.map((p) => (
              <button key={p} type="button" disabled={!canEdit} onClick={() => togglePlatform(p)}
                className={`px-2.5 py-1 rounded-lg text-[12px] font-bold border cursor-pointer disabled:cursor-default ${platforms.includes(p) ? 'bg-[#161616] text-white border-[#161616]' : 'bg-white text-[#555] border-[#e2e2e2]'}`}>{p}</button>
            ))}
          </div>
        </div>

        {/* SPONSORIZZATA */}
        <div className="mt-3 rounded-[14px] border border-[#e6e6e6] p-3">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" disabled={!canEdit} checked={!!d.sponsor?.enabled} onChange={(e) => set({ sponsor: e.target.checked ? { budgetType: 'giornaliero', goal: 'Interazioni', cta: 'Scopri di più', ageMin: 25, ageMax: 65, ...(d.sponsor || {}), enabled: true } : { ...(d.sponsor || {}), enabled: false } })} className="w-4 h-4 accent-[#161616]" />
            <span className="text-[13px] font-bold text-[#161616]">Contenuto sponsorizzato</span>
            <span className="text-[11.5px] text-[#8f8f8f]">· in pubblicazione compare in Campagne e in Spese</span>
          </label>
          {d.sponsor?.enabled && (() => {
            const sp = d.sponsor;
            const setSp = (p: Partial<NonNullable<EditorialPost['sponsor']>>) => set({ sponsor: { ...sp, ...p, enabled: true } });
            const nn = (v: string) => (v === '' ? null : Number(v.replace(',', '.')) || 0);
            const days = sp.end && d.dateISO ? Math.max(1, Math.round((new Date(`${sp.end}T12:00:00`).getTime() - new Date(`${d.dateISO}T12:00:00`).getTime()) / 86400000) + 1) : null;
            const tot = sp.budgetType === 'totale' ? sp.budget || 0 : days ? (sp.budget || 0) * days : null;
            return (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-3">
                <label className="flex flex-col gap-1 col-span-2"><span className={lbl}>Obiettivo</span>
                  <select disabled={!canEdit} value={sp.goal || ''} onChange={(e) => setSp({ goal: e.target.value })} className={inp}>{['Notorietà', 'Traffico al sito', 'Interazioni', 'Messaggi', 'Lead / contatti', 'Vendite'].map((g) => <option key={g}>{g}</option>)}</select></label>
                <label className="flex flex-col gap-1"><span className={lbl}>Budget</span>
                  <select disabled={!canEdit} value={sp.budgetType || 'giornaliero'} onChange={(e) => setSp({ budgetType: e.target.value as 'giornaliero' | 'totale' })} className={inp}><option value="giornaliero">al giorno</option><option value="totale">totale</option></select></label>
                <label className="flex flex-col gap-1"><span className={lbl}>Importo €</span>
                  <input disabled={!canEdit} inputMode="decimal" value={sp.budget ?? ''} onChange={(e) => setSp({ budget: nn(e.target.value) })} className={inp} /></label>
                <label className="flex flex-col gap-1"><span className={lbl}>Fine sponsorizzata</span>
                  <input disabled={!canEdit} type="date" value={sp.end || ''} onChange={(e) => setSp({ end: e.target.value || null })} className={inp} /></label>
                <div className="flex flex-col gap-1 justify-end"><span className="text-[12px] font-bold text-[#161616] pb-2">{tot != null ? `Totale ${tot.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}${days && sp.budgetType !== 'totale' ? ` · ${days} gg` : ''}` : 'Metti la data di fine'}</span></div>
                <label className="flex flex-col gap-1 col-span-2"><span className={lbl}>Zona</span>
                  <input disabled={!canEdit} value={sp.location || ''} onChange={(e) => setSp({ location: e.target.value || null })} placeholder="Es. Lecce + 20 km" className={inp} /></label>
                <label className="flex flex-col gap-1"><span className={lbl}>Età da</span>
                  <input disabled={!canEdit} inputMode="numeric" value={sp.ageMin ?? ''} onChange={(e) => setSp({ ageMin: nn(e.target.value) })} className={inp} /></label>
                <label className="flex flex-col gap-1"><span className={lbl}>Età a</span>
                  <input disabled={!canEdit} inputMode="numeric" value={sp.ageMax ?? ''} onChange={(e) => setSp({ ageMax: nn(e.target.value) })} className={inp} /></label>
                <label className="flex flex-col gap-1 col-span-2 sm:col-span-4"><span className={lbl}>Interessi</span>
                  <input disabled={!canEdit} value={sp.interests || ''} onChange={(e) => setSp({ interests: e.target.value || null })} placeholder="Es. cucina, vino, viaggi in Puglia" className={inp} /></label>
                <label className="flex flex-col gap-1 col-span-2"><span className={lbl}>Pulsante</span>
                  <select disabled={!canEdit} value={sp.cta || ''} onChange={(e) => setSp({ cta: e.target.value })} className={inp}>{['Scopri di più', 'Prenota ora', 'Contattaci', 'Invia messaggio', 'Chiama ora', 'Acquista ora', 'Guarda il menu'].map((c) => <option key={c}>{c}</option>)}</select></label>
                <label className="flex flex-col gap-1 col-span-2"><span className={lbl}>Link</span>
                  <input disabled={!canEdit} value={sp.url || ''} onChange={(e) => setSp({ url: e.target.value || null })} placeholder="https://…" className={inp} /></label>
              </div>
            );
          })()}
        </div>

        {/* MEDIA — anteprima pubblicazione */}
        <div
          onDragOver={(e) => { if (canEdit) { e.preventDefault(); setDropActive(true); } }}
          onDragLeave={() => setDropActive(false)}
          onDrop={(e) => { e.preventDefault(); setDropActive(false); if (canEdit) addFiles(Array.from(e.dataTransfer.files || [])); }}
          className={`rounded-[16px] border-2 border-dashed p-3 mt-3 transition-colors ${dropActive ? 'border-[#161616] bg-[#f5f5f3]' : 'border-[#e2e2e2] bg-[#fafafa]'}`}
        >
          {media.length > 0 ? (
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-2 mb-2">
              {media.map((m, idx) => (
                <div key={m.id} className="relative group aspect-square rounded-lg overflow-hidden border border-[#e6e6e6] bg-[#f0f0f0]">
                  {m.type === 'image' && imgSrc(m.url) ? (
                    <img src={imgSrc(m.url)} alt={m.name || ''} draggable={false} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-[#767676] gap-1"><Video className="w-5 h-5" /><span className="text-[8px] px-1 text-center truncate w-full">{m.name || 'video'}</span></div>
                  )}
                  <span className="absolute top-0.5 left-0.5 bg-black/60 text-white text-[8px] font-bold w-4 h-4 rounded-full flex items-center justify-center">{idx + 1}</span>
                  {m.source === 'project' && <span className="absolute bottom-0.5 left-0.5 bg-emerald-600 text-white text-[7px] font-bold px-1 rounded">pratica</span>}
                  {canEdit && (
                    <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1">
                      <button onClick={() => moveMedia(m.id, -1)} className="w-6 h-6 rounded bg-white/90 text-[#161616] flex items-center justify-center cursor-pointer border-none"><ArrowLeft className="w-3 h-3" /></button>
                      <button onClick={() => removeMedia(m.id)} className="w-6 h-6 rounded bg-white/90 text-rose-600 flex items-center justify-center cursor-pointer border-none"><Trash2 className="w-3 h-3" /></button>
                      <button onClick={() => moveMedia(m.id, 1)} className="w-6 h-6 rounded bg-white/90 text-[#161616] flex items-center justify-center cursor-pointer border-none"><ArrowRight className="w-3 h-3" /></button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[12px] text-[#767676] font-semibold mb-1.5 inline-flex items-center gap-1.5"><UploadCloud className="w-4 h-4 opacity-60" /> Immagini o video <span className="font-normal">(facoltativi) — trascinali qui · più immagini = carosello</span></p>
          )}
          {canEdit && (
            <div className="flex items-center gap-2 flex-wrap">
              <button onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#161616] hover:bg-black text-white text-[11.5px] font-bold cursor-pointer border-none"><UploadCloud className="w-3.5 h-3.5" /> Dal dispositivo</button>
              <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { addFiles(Array.from(e.target.files || [])); e.currentTarget.value = ''; }} />
              <div className="inline-flex items-center gap-1 bg-white border border-[#e2e2e2] rounded-lg px-1.5 py-1">
                <Link2 className="w-3.5 h-3.5 text-[#767676]" />
                <input value={linkVal} onChange={(e) => setLinkVal(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addLink()} placeholder="Link immagine/video…" className="text-[11.5px] outline-none w-[150px]" />
                <button onClick={addLink} className="text-[12px] font-bold text-[#161616] px-1.5 cursor-pointer bg-transparent border-none">Aggiungi</button>
              </div>
              {importProjects.length > 0 && (
                <button onClick={() => setImporting((v) => !v)} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-[#e2e2e2] hover:border-[#161616] text-[#161616] text-[11.5px] font-bold cursor-pointer"><FolderInput className="w-3.5 h-3.5" /> Da pratica</button>
              )}
            </div>
          )}

          {/* Import da documenti pratica (consent-gated a monte) */}
          {importing && canEdit && (
            <div className="mt-2 rounded-xl border border-[#e6e6e6] bg-white p-2 max-h-[220px] overflow-y-auto">
              <p className="text-[11.5px] text-[#767676] font-semibold px-1 pb-1">Solo pratiche con consenso marketing del cliente.</p>
              {importProjects.map((pr) => (
                <div key={pr.id} className="mb-1.5">
                  <div className="text-[11.5px] font-bold text-[#161616] px-1">{pr.name}</div>
                  {pr.docs.length === 0 ? <p className="text-[11.5px] text-[#8f8f8f] px-1">Nessun documento.</p> : (
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5 mt-1">
                      {pr.docs.map((doc) => {
                        const isImg = !(doc.type || '').startsWith('video') && !!imgSrc(doc.url);
                        return (
                          <button key={doc.id} onClick={() => addFromDoc(pr.id, doc)} title={doc.name} className="aspect-square rounded-lg border border-[#e6e6e6] overflow-hidden bg-[#f0f0f0] hover:border-[#161616] cursor-pointer p-0">
                            {isImg ? <img src={imgSrc(doc.url)} alt="" className="w-full h-full object-cover" /> : <span className="w-full h-full flex items-center justify-center text-[#767676]"><ImageIcon className="w-4 h-4" /></span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* TESTI */}
        <div className="flex flex-col gap-2.5 mt-3">
          <label className="flex flex-col gap-1"><span className={lbl}>Argomento</span>
            <input disabled={!canEdit} value={d.topic || ''} onChange={(e) => set({ topic: e.target.value })} placeholder="Es. Trullo restaurato, dettaglio…" className={inp} /></label>
          <label className="flex flex-col gap-1"><span className={lbl}>Caption</span>
            <textarea disabled={!canEdit} value={d.caption || ''} onChange={(e) => set({ caption: e.target.value || null })} rows={3} className={`${inp} resize-none`} /></label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1"><span className={`${lbl} inline-flex items-center gap-1`}><Hash className="w-3 h-3" /> Hashtag</span>
              <input disabled={!canEdit} value={d.hashtags || ''} onChange={(e) => set({ hashtags: e.target.value || null })} placeholder="#onirico #puglia" className={inp} /></label>
            <label className="flex flex-col gap-1"><span className={lbl}>Note operative</span>
              <input disabled={!canEdit} value={d.notes || ''} onChange={(e) => set({ notes: e.target.value || null })} className={inp} /></label>
          </div>
        </div>

        {/* WORKFLOW 9 FASI — pallini rosso/verde: lo stato si aggiorna da solo */}
        <div className="mt-3 rounded-[14px] border border-[#e6e6e6] bg-[#fafaf8] p-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#767676] mb-2">Workflow <span className="normal-case font-semibold">· lo stato si aggiorna dai pallini</span></p>
          <div className="flex flex-wrap gap-1.5">
            {ED_PHASES.map((ph) => {
              const done = !!(d.workflow || {})[ph.id];
              return (
                <button
                  key={ph.id}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => togglePhase(ph.id)}
                  title={ph.label}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11.5px] font-bold border cursor-pointer transition-colors ${done ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-white border-[#e2e2e2] text-[#6b6b6b] hover:border-[#c0c0c0]'} disabled:cursor-default`}
                >
                  <span className={`w-2 h-2 rounded-full ${done ? 'bg-emerald-500' : 'bg-rose-400'}`} />
                  {ph.short}
                </button>
              );
            })}
          </div>
        </div>

        {canEdit && (
          <button onClick={close} className="mt-4 w-full px-4 py-2.5 rounded-xl bg-[#161616] hover:bg-black text-white text-[13px] font-bold cursor-pointer border-none">
            {extraCount > 0 ? `Fatto · crea anche su ${extraCount} ${extraCount === 1 ? 'altra piattaforma' : 'altre piattaforme'}` : 'Fatto'}
          </button>
        )}
        {canEdit && <p className="text-[11px] text-[#8f8f8f] text-center mt-1.5">Le modifiche si salvano da sole, anche chiudendo con la X.</p>}
      </div>
    </div>
  );
};

export default EditorialCalendar;
