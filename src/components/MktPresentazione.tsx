/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Area Marketing — "Report cliente": presentazione professionale PER CLIENTE, composta in automatico
 * dai dati dell'account e modificabile con un editor.
 *
 * Slide automatiche: copertina · indice · sintesi (numeri + frasi automatiche) · obiettivi e
 * posizionamento · una slide per piattaforma con KPI (schede + grafico + anno precedente) · attività
 * editoriale (frequenza, piattaforme, stati) · contenuti realizzati (galleria) · campagne · investimento
 * (grafico mensile vs budget) · eventi e blog · prossimi passi · conclusioni (anche con AI) · chiusura.
 * Editor: elenco slide (nascondi/riordina), titolo/sottotitolo/commento per slide, slide personalizzate
 * (testo, elenco, immagine dall'Archivio, numeri chiave). Le modifiche si salvano per account in
 * `mktReports/<accountId>__pres` (campo `pres`). Uscite: Stampa/PDF e PowerPoint (grafici come immagini).
 */
import React from 'react';
import { createPortal } from 'react-dom';
import {
  X, Printer, Download, Sparkles, Loader2, Presentation, Eye, EyeOff, ChevronUp, ChevronDown, Plus, Trash2,
  RotateCcw, CheckCircle2, Maximize2, Minimize2, ChevronLeft, ChevronRight, AlignLeft, AlignCenter, AlignRight, Undo2, Redo2, ImagePlus,
} from 'lucide-react';
import type { MktAccount, EditorialPost, MktKpiEntry, MktExpense, MktKpiPlatform, MktMonthlyReport, MktAsset, SocMktItem, MktPresConfig, MktPresCustomSlide, MktPresStyle } from '../types';
import { COMPANY_DOC } from '../companyInfo';
import { eur, safeUrl } from '../utils';
import { callAi, writeNode } from '../firebase';
import { upcomingDates, daysUntil } from './MktCampagneDate';

const PF_LABEL: Record<MktKpiPlatform, string> = { instagram: 'Instagram', facebook: 'Facebook', google: 'Google Business', sito: 'Sito web' };
const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtD = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
const ymLabel = (ym: string) => new Date(`${ym}-15T12:00:00`).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
const ymShort = (ym: string) => new Date(`${ym}-15T12:00:00`).toLocaleDateString('it-IT', { month: 'short' });
const imgOk = (u?: string | null) => (!u ? '' : u.startsWith('data:image/') ? u : safeUrl(u) || '');
const fmtN = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString('it-IT', { maximumFractionDigits: 1 }));
const pct = (a: number | null, b: number | null) => (a != null && b != null && a !== 0 ? ((b - a) / Math.abs(a)) * 100 : null);
const pctTxt = (p: number | null) => (p == null ? '' : `${p >= 0 ? '+' : ''}${p.toFixed(0)}%`);
const addMonths = (ym: string, n: number) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const mkid = () => `cs-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ------------------------------------------------------------------ modello slide
type Stat = { l: string; v: string; d?: string; up?: boolean | null };
type Block =
  | { t: 'stats'; items: Stat[] }
  | { t: 'chart'; labels: string[]; series: { label: string; color: string; vals: (number | null)[]; mode: 'barre' | 'linea'; faded?: boolean; ref?: number | null }[] }
  | { t: 'table'; head: string[]; rows: string[][] }
  | { t: 'images'; items: { src: string; caption: string; pk?: string }[] }
  | { t: 'bullets'; items: string[] }
  | { t: 'text'; text: string };
interface Slide { id: string; kind: 'cover' | 'content' | 'end'; title: string; subtitle?: string; blocks: Block[]; custom?: boolean; note?: string; image?: string; insight?: string; section?: number }

type Range = 'settimana' | '1' | '3' | '6' | '12' | 'custom';

interface Props {
  acc: MktAccount;
  posts: EditorialPost[];
  kpi: MktKpiEntry[];
  expenses: MktExpense[];
  extras?: SocMktItem[];
  assets?: MktAsset[];
  metricLabels: Record<string, { key: string; label: string }[]>;
  saved?: MktMonthlyReport | null;
  canEdit?: boolean;
  onSaveReport?: (r: MktMonthlyReport) => void;
  /** Salva il PowerPoint esportato nell'Archivio dell'account (cartella "Report"). */
  onSaveAsset?: (a: MktAsset) => void;
  onClose?: () => void;
  /** Dentro la scheda Report (non a tutto schermo). */
  inline?: boolean;
}

export const MktPresentazione: React.FC<Props> = ({ acc, posts, kpi, expenses, extras = [], assets = [], metricLabels, saved, canEdit = true, onSaveReport, onSaveAsset, onClose, inline = false }) => {
  const [archNote, setArchNote] = React.useState('');
  const [range, setRange] = React.useState<Range>('1');
  const [full, setFull] = React.useState(!inline);
  const [cFrom, setCFrom] = React.useState(() => { const d = new Date(); return isoOf(new Date(d.getFullYear(), d.getMonth() - 1, 1)); });
  const [cTo, setCTo] = React.useState(() => isoOf(new Date()));
  const [cfg, setCfg] = React.useState<MktPresConfig>(() => ({ order: [], hidden: {}, edits: {}, custom: [], ...(saved?.pres || {}) }));
  const [selId, setSelId] = React.useState<string>('cover');
  const [aiBusy, setAiBusy] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  const [saveState, setSaveState] = React.useState<'idle' | 'saving' | 'saved'>('idle');
  const [addOpen, setAddOpen] = React.useState(false);

  // ---------------- annulla / ripeti (le modifiche ravvicinate contano come una sola)
  const hist = React.useRef<{ past: MktPresConfig[]; future: MktPresConfig[] }>({ past: [], future: [] });
  const lastCfg = React.useRef(cfg);
  const skipHist = React.useRef(true);
  const groupT = React.useRef<number | undefined>(undefined);
  const [, setHistTick] = React.useState(0);
  React.useEffect(() => {
    if (skipHist.current) { skipHist.current = false; lastCfg.current = cfg; setHistTick((t) => t + 1); return; }
    if (groupT.current === undefined) {
      hist.current.past.push(lastCfg.current);
      if (hist.current.past.length > 100) hist.current.past.shift();
      hist.current.future = [];
    }
    window.clearTimeout(groupT.current);
    groupT.current = window.setTimeout(() => { groupT.current = undefined; }, 700);
    lastCfg.current = cfg;
    setHistTick((t) => t + 1);
  }, [cfg]);
  const undo = () => { const prev = hist.current.past.pop(); if (!prev) return; hist.current.future.push(cfg); skipHist.current = true; window.clearTimeout(groupT.current); groupT.current = undefined; setCfg(prev); };
  const redo = () => { const nx = hist.current.future.pop(); if (!nx) return; hist.current.past.push(cfg); skipHist.current = true; window.clearTimeout(groupT.current); groupT.current = undefined; setCfg(nx); };
  const undoRef = React.useRef(undo); undoRef.current = undo;
  const redoRef = React.useRef(redo); redoRef.current = redo;
  React.useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tg = e.target as HTMLElement | null;
      if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable)) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) { e.preventDefault(); undoRef.current(); }
      else if (key === 'y' || (key === 'z' && e.shiftKey)) { e.preventDefault(); redoRef.current(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  // ---------------- immagini scelte a mano
  const [picker, setPicker] = React.useState<string | null>(null);
  const imgOv = (key: string, auto?: string) => { const o = (cfg.imgs || {})[key]; return o === undefined ? auto : o || undefined; };

  // salvataggio automatico della configurazione
  const first = React.useRef(true);
  React.useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (!canEdit || !onSaveReport) return;
    setSaveState('saving');
    const t = window.setTimeout(() => {
      onSaveReport({ id: `${acc.id}__pres`, accountId: acc.id, ym: 'pres', conclusions: saved?.conclusions ?? null, pres: cfg, updatedAt: Date.now() } as MktMonthlyReport);
      setSaveState('saved');
    }, 800);
    return () => window.clearTimeout(t);
  }, [cfg]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------- periodo
  const now = new Date();
  const curYm = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  let from: string, to: string;
  if (range === 'custom') { from = cFrom <= cTo ? cFrom : cTo; to = cFrom <= cTo ? cTo : cFrom; }
  else if (range === 'settimana') { const d = new Date(now); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); from = isoOf(d); to = isoOf(now); }
  else { from = `${addMonths(curYm, -(Number(range) - 1))}-01`; to = isoOf(now); }
  const fromYm = from.slice(0, 7), toYm = to.slice(0, 7);
  const monthsP: string[] = []; for (let m = fromYm; m <= toYm && monthsP.length < 36; m = addMonths(m, 1)) monthsP.push(m);
  const nM = Math.max(1, monthsP.length);
  const spanDays = Math.max(1, Math.round((new Date(`${to}T12:00:00`).getTime() - new Date(`${from}T12:00:00`).getTime()) / 86400000) + 1);
  const pTo = isoOf(new Date(new Date(`${from}T12:00:00`).getTime() - 86400000));
  const pFrom = isoOf(new Date(new Date(`${from}T12:00:00`).getTime() - spanDays * 86400000));
  const periodLabel = range === 'custom' || range === 'settimana' ? `${fmtD(from)} – ${fmtD(to)}` : nM === 1 ? ymLabel(toYm) : `${ymLabel(fromYm)} – ${ymLabel(toYm)}`;
  const periodKey = `${from}_${to}`;

  // ---------------- slide automatiche
  const auto: Slide[] = React.useMemo(() => {
    const out: Slide[] = [];
    const isPub = (p: EditorialPost) => p.status === 'pubblicato' || p.dateISO < to;
    const pub = posts.filter((p) => p.dateISO >= from && p.dateISO <= to && isPub(p));
    const pubPrev = posts.filter((p) => p.dateISO >= pFrom && p.dateISO <= pTo);
    const next = posts.filter((p) => p.dateISO > to && p.status !== 'pubblicato').sort((a, b) => a.dateISO.localeCompare(b.dateISO));
    const camps = (acc.campaigns || []).filter((c) => (c.start || '') <= to && (!c.end || c.end >= from) && c.status !== 'bozza');
    const exp = expenses.filter((e) => e.accountId === acc.id && e.date >= from && e.date <= to);
    const expPrev = expenses.filter((e) => e.accountId === acc.id && e.date >= pFrom && e.date <= pTo);
    const expTot = exp.reduce((s, e) => s + (e.amount || 0), 0);
    const expPrevTot = expPrev.reduce((s, e) => s + (e.amount || 0), 0);
    const cSpent = camps.reduce((s, c) => s + (c.spent || 0), 0);
    const cLeads = camps.reduce((s, c) => s + (c.leads || 0), 0);
    const cImpr = camps.reduce((s, c) => s + (c.impressions || 0), 0);
    const cClicks = camps.reduce((s, c) => s + (c.clicks || 0), 0);
    const kv = (pf: MktKpiPlatform, key: string, ym: string) => { const e = kpi.find((k) => k.accountId === acc.id && k.platform === pf && k.ym === ym); const v = e?.metrics?.[key]; return v == null ? null : Number(v); };
    const budget = acc.budgetMonthly ? acc.budgetMonthly * nM : null;

    // --- copertina
    const coverImg = pub.flatMap((p) => (p.media || []).filter((m) => m.type === 'image' && imgOk(m.url)).map((m) => imgOk(m.url)))[0]
      || assets.filter((a) => a.accountId === acc.id && a.kind === 'immagine').map((a) => imgOk(a.data || a.url))[0] || undefined;
    out.push({ id: 'cover', kind: 'cover', title: acc.name, subtitle: periodLabel, blocks: [], image: coverImg });
    // --- indice (riempito dopo)
    out.push({ id: 'indice', kind: 'content', title: 'Indice', blocks: [] });

    // --- sintesi
    const highlights: string[] = [];
    const kpiPfs = (Object.keys(PF_LABEL) as MktKpiPlatform[]).filter((pf) => monthsP.some((ym) => (metricLabels[pf] || []).some((m) => kv(pf, m.key, ym) != null)));
    kpiPfs.forEach((pf) => {
      const key = (metricLabels[pf] || [])[0]?.key; if (!key) return;
      const vals = monthsP.map((ym) => kv(pf, key, ym)).filter((v): v is number => v != null);
      if (vals.length >= 2) highlights.push(`${PF_LABEL[pf]}: ${(metricLabels[pf] || [])[0].label.toLowerCase()} da ${fmtN(vals[0])} a ${fmtN(vals[vals.length - 1])} (${pctTxt(pct(vals[0], vals[vals.length - 1]))}).`);
      else if (vals.length === 1) highlights.push(`${PF_LABEL[pf]}: ${(metricLabels[pf] || [])[0].label.toLowerCase()} ${fmtN(vals[0])}.`);
    });
    if (pub.length) {
      const byM: Record<string, number> = {}; pub.forEach((p) => { const m = p.dateISO.slice(0, 7); byM[m] = (byM[m] || 0) + 1; });
      const best = Object.entries(byM).sort((a, b) => b[1] - a[1])[0];
      highlights.push(`${pub.length} contenuti pubblicati${pubPrev.length ? ` (${pctTxt(pct(pubPrev.length, pub.length))} rispetto al periodo precedente)` : ''}; mese più attivo: ${ymLabel(best[0])} con ${best[1]}.`);
    }
    if (camps.length) {
      const bestC = camps.filter((c) => c.leads && c.spent).sort((a, b) => (a.spent! / a.leads!) - (b.spent! / b.leads!))[0];
      highlights.push(`${camps.length} campagn${camps.length === 1 ? 'a' : 'e'} a pagamento, ${eur(cSpent)} investiti${cLeads ? `, ${cLeads} contatti a ${eur(cSpent / cLeads)} l'uno` : ''}${bestC ? `; la più efficace: "${bestC.name}"` : ''}.`);
    }
    if (budget) highlights.push(`Budget del periodo utilizzato al ${Math.round((expTot / budget) * 100)}% (${eur(expTot)} su ${eur(budget)}).`);
    out.push({
      id: 'sintesi', kind: 'content', title: 'Il periodo in sintesi', subtitle: periodLabel,
      blocks: [
        { t: 'stats', items: [
          { l: 'Contenuti pubblicati', v: String(pub.length), d: pubPrev.length ? `${pctTxt(pct(pubPrev.length, pub.length))} vs periodo prec.` : undefined, up: pubPrev.length ? pub.length >= pubPrev.length : null },
          { l: 'In programma', v: String(next.length) },
          { l: 'Investimento', v: eur(Math.max(expTot, cSpent)), d: expPrevTot ? `${pctTxt(pct(expPrevTot, expTot))} vs periodo prec.` : undefined, up: null },
          { l: 'Contatti dalle campagne', v: String(cLeads) },
        ] },
        { t: 'bullets', items: highlights.length ? highlights : ['Dati del periodo ancora parziali: completa KPI e calendario per una sintesi automatica.'] },
      ],
    });

    // --- obiettivi e posizionamento
    const pos: string[] = [];
    if (acc.goals) pos.push(`Obiettivi: ${acc.goals}`);
    if (acc.target) pos.push(`Target: ${acc.target}`);
    if (acc.tone) pos.push(`Tono di voce: ${acc.tone}`);
    if ((acc.channels || []).length) pos.push(`Canali: ${(acc.channels || []).map((c) => [c.platform, c.handle].filter(Boolean).join(' ')).join(' · ')}`);
    if (acc.budgetMonthly) pos.push(`Budget marketing: ${eur(acc.budgetMonthly)} al mese`);
    if (pos.length) out.push({ id: 'obiettivi', kind: 'content', title: 'Obiettivi e posizionamento', blocks: [{ t: 'bullets', items: pos }] });

    // --- una slide per piattaforma
    kpiPfs.forEach((pf) => {
      const defs = metricLabels[pf] || [];
      const lastWith = (key: string) => [...monthsP].reverse().map((ym) => kv(pf, key, ym)).find((v) => v != null) ?? null;
      const firstWith = (key: string) => monthsP.map((ym) => kv(pf, key, ym)).find((v) => v != null) ?? null;
      const stats: Stat[] = defs.map((m) => {
        const a = firstWith(m.key), b = lastWith(m.key);
        const p = monthsP.length > 1 ? pct(a, b) : pct(kv(pf, m.key, addMonths(fromYm, -1)), b);
        return { l: m.label, v: fmtN(b), d: p != null ? pctTxt(p) : undefined, up: p == null ? null : p >= 0 };
      }).filter((x) => x.v !== '—').slice(0, 6);
      const k1 = defs.find((m) => monthsP.some((ym) => kv(pf, m.key, ym) != null));
      const k2 = defs.find((m) => m !== k1 && monthsP.some((ym) => kv(pf, m.key, ym) != null));
      const chartMonths = monthsP.length >= 3 ? monthsP : Array.from({ length: 6 }, (_, i) => addMonths(toYm, i - 5));
      const blocks: Block[] = [{ t: 'stats', items: stats }];
      if (k1) {
        blocks.push({ t: 'chart', labels: chartMonths.map(ymShort), series: [
          { label: `${k1.label}`, color: '#161616', mode: 'barre' as const, vals: chartMonths.map((ym) => kv(pf, k1.key, ym)) },
          { label: `${k1.label} anno prec.`, color: '#161616', mode: 'barre' as const, faded: true, ref: 0, vals: chartMonths.map((ym) => kv(pf, k1.key, addMonths(ym, -12))) },
          ...(k2 ? [{ label: k2.label, color: '#737373', mode: 'linea' as const, vals: chartMonths.map((ym) => kv(pf, k2.key, ym)) }] : []),
        ].filter((s) => s.vals.some((v) => v != null)) });
      }
      const notes = kpi.filter((k) => k.accountId === acc.id && k.platform === pf && monthsP.includes(k.ym) && k.notes).map((k) => `${ymLabel(k.ym)}: ${k.notes}`);
      if (notes.length) blocks.push({ t: 'bullets', items: notes.slice(0, 4) });
      const ups = stats.filter((x) => x.d && x.up).map((x) => `${x.l.toLowerCase()} ${x.d}`);
      const downs = stats.filter((x) => x.d && x.up === false).map((x) => `${x.l.toLowerCase()} ${x.d}`);
      const insight = [ups.length ? `in crescita ${ups.slice(0, 3).join(', ')}` : '', downs.length ? `in calo ${downs.slice(0, 2).join(', ')}` : ''].filter(Boolean).join('; ');
      out.push({ id: `kpi-${pf}`, kind: 'content', title: `Risultati · ${PF_LABEL[pf]}`, subtitle: periodLabel, blocks, insight: insight ? `${insight.charAt(0).toUpperCase()}${insight.slice(1)} rispetto all'inizio del periodo.` : undefined });
    });

    // --- attività editoriale
    if (pub.length || next.length) {
      const byPf: Record<string, number> = {}; pub.forEach((p) => { const k = p.platform || 'Altro'; byPf[k] = (byPf[k] || 0) + 1; });
      const perMonth = monthsP.map((ym) => pub.filter((p) => p.dateISO.slice(0, 7) === ym).length);
      const withMedia = pub.filter((p) => (p.media || []).length).length;
      const carousels = pub.filter((p) => (p.media || []).length > 1).length;
      out.push({
        id: 'editoriale', kind: 'content', title: 'Attività editoriale',
        blocks: [
          { t: 'stats', items: [
            { l: 'Pubblicati', v: String(pub.length) },
            { l: 'Media al mese', v: fmtN(Math.round((pub.length / nM) * 10) / 10) },
            { l: 'Con foto/video', v: `${pub.length ? Math.round((withMedia / pub.length) * 100) : 0}%` },
            { l: 'Caroselli', v: String(carousels) },
          ] },
          ...(nM > 1 ? [{ t: 'chart' as const, labels: monthsP.map(ymShort), series: [{ label: 'Contenuti pubblicati', color: '#161616', mode: 'barre' as const, vals: perMonth }] }] : []),
          { t: 'table', head: ['Piattaforma', 'Contenuti', 'Quota'], rows: Object.entries(byPf).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, String(v), `${Math.round((v / Math.max(1, pub.length)) * 100)}%`]) },
        ],
      });
    }
    const imgs = pub.flatMap((p) => (p.media || []).filter((m) => m.type === 'image' && imgOk(m.url)).slice(0, 1).map((m) => ({ src: imgOk(m.url), caption: `${p.topic || p.platform || 'Post'} · ${fmtD(p.dateISO)}` })));
    if (imgs.length) out.push({ id: 'galleria', kind: 'content', title: 'Contenuti realizzati', subtitle: `${imgs.length} contenuti visivi nel periodo`, blocks: [{ t: 'images', items: imgs.slice(0, 8) }] });

    // --- campagne
    if (camps.length) {
      out.push({
        id: 'campagne', kind: 'content', title: 'Campagne pubblicitarie',
        blocks: [
          { t: 'stats', items: [
            { l: 'Investito', v: eur(cSpent) }, { l: 'Impression', v: fmtN(cImpr) }, { l: 'Click', v: fmtN(cClicks) },
            { l: 'CTR medio', v: cImpr ? `${((cClicks / cImpr) * 100).toFixed(2).replace('.', ',')}%` : '—' },
            { l: 'Contatti', v: String(cLeads) }, { l: 'Costo per contatto', v: cLeads ? eur(cSpent / cLeads) : '—' },
          ] },
          { t: 'table', head: ['Campagna', 'Obiettivo', 'Periodo', 'Speso', 'Click', 'Contatti', '€/contatto'], rows: camps.map((c) => [c.name, c.goal || '—', `${c.start ? fmtD(c.start) : '—'}${c.end ? ` → ${fmtD(c.end)}` : ''}`, eur(c.spent || 0), fmtN(c.clicks), fmtN(c.leads), c.leads && c.spent ? eur(c.spent / c.leads) : '—']) },
        ],
      });
    }

    // --- investimento
    if (exp.length || budget) {
      const byCat: Record<string, number> = {}; exp.forEach((e) => { byCat[e.category] = (byCat[e.category] || 0) + (e.amount || 0); });
      const perM = monthsP.map((ym) => exp.filter((e) => e.date.slice(0, 7) === ym).reduce((s, e) => s + (e.amount || 0), 0));
      out.push({
        id: 'investimento', kind: 'content', title: 'Investimento',
        blocks: [
          { t: 'stats', items: [
            { l: 'Speso nel periodo', v: eur(expTot), d: expPrevTot ? `${pctTxt(pct(expPrevTot, expTot))} vs periodo prec.` : undefined, up: null },
            ...(budget ? [{ l: 'Budget del periodo', v: eur(budget) }, { l: expTot <= budget ? 'Disponibile' : 'Sforamento', v: eur(Math.abs(budget - expTot)), up: expTot <= budget } as Stat] : []),
          ] },
          ...(nM > 1 ? [{ t: 'chart' as const, labels: monthsP.map(ymShort), series: [
            { label: 'Spesa', color: '#161616', mode: 'barre' as const, vals: perM },
            ...(acc.budgetMonthly ? [{ label: 'Budget mensile', color: '#a3a3a3', mode: 'linea' as const, ref: 0, vals: monthsP.map(() => acc.budgetMonthly as number) }] : []),
          ] }] : []),
          ...(Object.keys(byCat).length ? [{ t: 'table' as const, head: ['Voce', 'Importo', 'Quota'], rows: Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k.charAt(0).toUpperCase() + k.slice(1), eur(v), `${Math.round((v / Math.max(1, expTot)) * 100)}%`]) }] : []),
        ],
      });
    }

    // --- eventi e blog
    const ex = extras.filter((x) => x.soc === acc.id && x.date && x.date >= from && x.date <= to);
    if (ex.length) out.push({ id: 'eventi', kind: 'content', title: 'Eventi, gadget e blog', blocks: [{ t: 'table', head: ['Data', 'Cosa', 'Tipo'], rows: ex.sort((a, b) => (a.date || '').localeCompare(b.date || '')).map((x) => [fmtD(x.date as string), x.title, String(x.kind)]) }] });

    // --- prossimi passi
    const dates = upcomingDates(acc, 120).sort((a, b) => a.next.localeCompare(b.next)).slice(0, 6);
    const progC = (acc.campaigns || []).filter((c) => c.start && c.start > to && c.status !== 'bozza');
    const nextRows = [
      ...next.slice(0, 6).map((p) => ({ k: p.dateISO, r: [fmtD(p.dateISO), p.topic || p.caption || 'Contenuto', p.platform || 'Post'] })),
      ...dates.map((d) => ({ k: d.next, r: [fmtD(d.next), d.d.title, `Data importante · tra ${daysUntil(d.next)} gg`] })),
      ...progC.map((c) => ({ k: c.start as string, r: [fmtD(c.start as string), c.name, 'Avvio campagna'] })),
    ].sort((a, b) => a.k.localeCompare(b.k)).map((x) => x.r).slice(0, 10);
    if (nextRows.length) out.push({ id: 'prossimi', kind: 'content', title: 'Prossimi passi', blocks: [{ t: 'table', head: ['Quando', 'Cosa', ''], rows: nextRows }] });

    out.push({ id: 'conclusioni', kind: 'content', title: 'Conclusioni e raccomandazioni', blocks: [{ t: 'text', text: '' }] });
    out.push({ id: 'chiusura', kind: 'end', title: 'Grazie', subtitle: 'Strategico · il team marketing', blocks: [] });
    return out;
  }, [acc, posts, kpi, expenses, extras, from, to, pFrom, pTo, fromYm, toYm, nM, periodLabel, metricLabels]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------- slide personalizzate + modifiche + ordine
  const customSlides: Slide[] = (cfg.custom || []).map((c) => ({
    id: c.id, kind: 'content', custom: true, title: c.title || 'Nuova slide',
    blocks: c.layout === 'elenco' ? [{ t: 'bullets', items: (c.text || '').split('\n').filter((x) => x.trim()) }]
      : c.layout === 'numeri' ? [{ t: 'stats', items: (c.numbers || []).filter((n) => n.l || n.v).map((n) => ({ l: n.l, v: n.v })) }]
      : c.layout === 'immagine' ? [...(c.image ? [{ t: 'images' as const, items: [{ src: imgOk(c.image), caption: '' }] }] : []), { t: 'text' as const, text: c.text || '' }]
      : [{ t: 'text', text: c.text || '' }],
  }));
  const all = [...auto, ...customSlides].map((s) => {
    const e = (cfg.edits || {})[s.id] || {};
    const conclText = s.id === 'conclusioni' ? ((cfg.conclusionsBy || {})[periodKey] ?? cfg.conclusions ?? '') : null;
    return {
      ...s,
      title: e.title ?? s.title,
      subtitle: e.subtitle ?? s.subtitle,
      note: e.note || undefined,
      image: imgOv(`${s.id}:image:0`, s.image),
      blocks: conclText != null ? [{ t: 'text', text: conclText } as Block] : s.blocks.map((b, bi) => (b.t === 'images'
        ? { ...b, items: b.items.map((it, ii) => { const pk = `${s.id}:b${bi}:${ii}`; return { ...it, pk, src: imgOv(pk, it.src) || '' }; }).filter((it) => it.src) }
        : b)),
    };
  });
  const order = cfg.order || [];
  const ordered = [...all].sort((a, b) => {
    const ia = order.indexOf(a.id), ib = order.indexOf(b.id);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1; if (ib >= 0) return 1;
    // non ordinate: automatiche nel loro ordine, personalizzate prima delle conclusioni
    const pos = (s: Slide) => (s.custom ? auto.findIndex((x) => x.id === 'conclusioni') - 0.5 : auto.findIndex((x) => x.id === s.id));
    return pos(a) - pos(b);
  });
  const visible = ordered.filter((s) => !(cfg.hidden || {})[s.id]);
  // indice
  let secN = 0;
  const finalSlides: Slide[] = visible.map((s) => (s.id === 'indice'
    ? { ...s, blocks: [{ t: 'bullets', items: visible.filter((x) => x.kind === 'content' && x.id !== 'indice').map((x, i) => `${pad(i + 1)}   ${x.title}`) } as Block] }
    : s)).map((s) => (s.kind === 'content' && s.id !== 'indice' ? { ...s, section: ++secN } : s.id === 'indice' ? { ...s, section: 0 } : s));
  const sel = ordered.find((s) => s.id === selId) || ordered[0];

  // ---------------- azioni editor
  const patch = (p: Partial<MktPresConfig>) => setCfg((c) => ({ ...c, ...p }));
  const setEdit = (id: string, e: { title?: string; subtitle?: string; note?: string }) => setCfg((c) => ({ ...c, edits: { ...(c.edits || {}), [id]: { ...((c.edits || {})[id] || {}), ...e } } }));
  const move = (id: string, dir: -1 | 1) => {
    const ids = ordered.map((s) => s.id);
    const i = ids.indexOf(id), j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    patch({ order: ids });
  };
  const toggleHide = (id: string) => setCfg((c) => ({ ...c, hidden: { ...(c.hidden || {}), [id]: !(c.hidden || {})[id] } }));
  const resetSlide = (id: string) => setCfg((c) => { const e = { ...(c.edits || {}) }; delete e[id]; return { ...c, edits: e }; });
  const addCustom = (layout: MktPresCustomSlide['layout']) => {
    const id = mkid();
    const slide: MktPresCustomSlide = { id, layout, title: layout === 'numeri' ? 'Numeri chiave' : layout === 'elenco' ? 'Punti chiave' : layout === 'immagine' ? 'In evidenza' : 'Approfondimento', text: '', numbers: layout === 'numeri' ? [{ l: '', v: '' }, { l: '', v: '' }, { l: '', v: '' }] : [], image: null };
    setCfg((c) => ({ ...c, custom: [...(c.custom || []), slide] }));
    setSelId(id); setAddOpen(false);
  };
  const setCustom = (id: string, p: Partial<MktPresCustomSlide>) => setCfg((c) => ({ ...c, custom: (c.custom || []).map((x) => (x.id === id ? { ...x, ...p } : x)) }));
  const delCustom = (id: string) => { setCfg((c) => ({ ...c, custom: (c.custom || []).filter((x) => x.id !== id), order: (c.order || []).filter((x) => x !== id) })); setSelId('cover'); };
  const selCustom = (cfg.custom || []).find((c) => c.id === sel?.id) || null;
  const archiveImgs = assets.filter((a) => a.accountId === acc.id && a.kind === 'immagine');

  const writeAi = async () => {
    setAiBusy(true);
    try {
      const facts = finalSlides.filter((s) => s.kind === 'content' && s.id !== 'indice' && s.id !== 'conclusioni').map((s) => `${s.title}: ${s.blocks.map((b) => b.t === 'stats' ? b.items.map((x) => `${x.l} ${x.v}${x.d ? ` (${x.d})` : ''}`).join(', ') : b.t === 'bullets' ? b.items.join(' ') : b.t === 'table' ? b.rows.slice(0, 6).map((r) => r.join(' / ')).join('; ') : '').filter(Boolean).join(' | ')}`).join('\n');
      const out = await callAi({
        system: 'Sei il responsabile marketing di Strategico. Scrivi in italiano, tono professionale, concreto e positivo, per il cliente.',
        prompt: `Scrivi conclusioni e raccomandazioni (max 160 parole) del report marketing di "${acc.name}" per ${periodLabel}. Struttura: 2 frasi su cosa è andato bene, 1 su cosa migliorare, poi 3 raccomandazioni concrete per il prossimo periodo (una per riga, che iniziano con "•"). Dati:\n${facts}`,
        maxTokens: 500,
      });
      setCfg((c) => ({ ...c, conclusionsBy: { ...(c.conclusionsBy || {}), [periodKey]: out.trim() } }));
    } catch { /* AI non disponibile */ }
    setAiBusy(false);
  };

  // ---------------- formato e stili degli elementi
  const fmt = cfg.format || { size: 'A4', orient: 'orizzontale' };
  const portrait = fmt.orient === 'verticale';
  const styles = cfg.styles || {};
  const [selEl, setSelEl] = React.useState<string | null>(null);
  const setStyle = (key: string, p: Partial<MktPresStyle>) => setCfg((c) => ({ ...c, styles: { ...(c.styles || {}), [key]: { ...((c.styles || {})[key] || {}), ...p } } }));
  const clearStyle = (key: string, what: 'tutto' | 'posizione') => setCfg((c) => {
    const st = { ...(c.styles || {}) };
    if (what === 'tutto') delete st[key]; else st[key] = { ...(st[key] || {}), dx: 0, dy: 0 };
    return { ...c, styles: st };
  });
  // trascinamento dell'elemento selezionato
  const dragRef = React.useRef<{ key: string; x0: number; y0: number; dx0: number; dy0: number; pw: number; moved?: boolean } | null>(null);
  const justDragged = React.useRef(false);
  const onElDown = (e: React.PointerEvent, key: string) => {
    if (!canEdit || key !== selEl) return;
    const page = (e.currentTarget as HTMLElement).closest('.mkt-slide') as HTMLElement | null;
    if (!page) return;
    const st = styles[key] || {};
    dragRef.current = { key, x0: e.clientX, y0: e.clientY, dx0: st.dx || 0, dy0: st.dy || 0, pw: page.getBoundingClientRect().width };
    e.preventDefault();
  };
  React.useEffect(() => {
    const mv = (e: PointerEvent) => { const d = dragRef.current; if (!d) return; if (Math.abs(e.clientX - d.x0) + Math.abs(e.clientY - d.y0) > 3) d.moved = true; if (!d.moved) return; setStyle(d.key, { dx: Math.round(d.dx0 + ((e.clientX - d.x0) / d.pw) * 1000), dy: Math.round(d.dy0 + ((e.clientY - d.y0) / d.pw) * 1000) }); };
    const up = () => { if (dragRef.current?.moved) { justDragged.current = true; window.setTimeout(() => { justDragged.current = false; }, 50); } dragRef.current = null; };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------- export PowerPoint
  const svgToPng = (svg: SVGSVGElement, w: number, h: number): Promise<string> => new Promise((resolve) => {
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2; const ctx = c.getContext('2d'); if (!ctx) { resolve(''); return; } ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height); resolve(c.toDataURL('image/png')); };
    img.onerror = () => resolve('');
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
  });
  const exportPptx = async () => {
    setExporting(true);
    try {
      const mod = await import('pptxgenjs');
      const PptxGenJS = (mod as any).default || (mod as any);
      const pptx = new PptxGenJS();
      const big = fmt.size === 'A3';
      const [W, H] = big ? (portrait ? [11.69, 16.54] : [16.54, 11.69]) : (portrait ? [8.27, 11.69] : [11.69, 8.27]);
      pptx.defineLayout({ name: 'PAGINA', width: W, height: H });
      pptx.layout = 'PAGINA';
      pptx.author = 'Strategico';
      pptx.title = `${acc.name} — Report marketing ${periodLabel}`;
      const f = big ? 1.414 : 1;                 // scala di testi e margini
      const m = 0.63 * f;
      const DARK = '161616', GRAY = '8A8A8A';
      const hex = (c?: string) => (c || '').replace('#', '').toUpperCase() || undefined;
      const stOf = (sid: string, el: string) => styles[`${sid}:${el}`] || {};
      const off = (st: MktPresStyle) => ({ ox: ((st.dx || 0) / 1000) * W, oy: ((st.dy || 0) / 1000) * W });
      const txt = (sl: any, text: any, sid: string, el: string, o: any) => {
        const st = stOf(sid, el); const { ox, oy } = off(st);
        sl.addText(text, {
          ...o, x: o.x + ox, y: o.y + oy, fontFace: 'Arial',
          fontSize: (o.fontSize || 12) * (st.size || 1),
          color: hex(st.color) || o.color, bold: st.bold ?? o.bold, italic: st.italic ?? o.italic, align: st.align || o.align,
          ...(st.bg ? { fill: { color: hex(st.bg) } } : {}),
        });
      };
      const total = finalSlides.length;
      for (let si = 0; si < finalSlides.length; si++) {
        const s = finalSlides[si];
        const sl = pptx.addSlide();
        if (s.kind === 'cover') {
          sl.background = { color: 'FFFFFF' };
          const img = s.image;
          if (portrait) {
            sl.addShape('rect', { x: 0, y: H * 0.45, w: W, h: H * 0.55, fill: { color: DARK } });
            if (img) { try { const o = { x: 0, y: 0, w: W, h: H * 0.45, sizing: { type: 'cover', w: W, h: H * 0.45 } }; if (img.startsWith('data:')) sl.addImage({ data: img.slice(5), ...o }); else sl.addImage({ path: img, ...o }); } catch { /* immagine */ } }
            txt(sl, 'REPORT MARKETING', s.id, 'kicker', { x: m, y: H * 0.5, w: W - 2 * m, h: 0.35 * f, fontSize: 11 * f, color: 'A3A3A3', bold: true, charSpacing: 4 });
            txt(sl, s.title, s.id, 'title', { x: m, y: H * 0.55, w: W - 2 * m, h: 1.4 * f, fontSize: 38 * f, color: 'FFFFFF', bold: true });
            txt(sl, s.subtitle || '', s.id, 'subtitle', { x: m, y: H * 0.55 + 1.4 * f, w: W - 2 * m, h: 0.5 * f, fontSize: 16 * f, color: 'D4D4D4' });
            txt(sl, `Preparato da Strategico · ${new Date().toLocaleDateString('it-IT')}`, s.id, 'prep', { x: m, y: H - m - 0.3 * f, w: W - 2 * m, h: 0.3 * f, fontSize: 10 * f, color: GRAY });
          } else {
            sl.addShape('rect', { x: 0, y: 0, w: W * 0.58, h: H, fill: { color: DARK } });
            if (img) { try { const o = { x: W * 0.58, y: 0, w: W * 0.42, h: H, sizing: { type: 'cover', w: W * 0.42, h: H } }; if (img.startsWith('data:')) sl.addImage({ data: img.slice(5), ...o }); else sl.addImage({ path: img, ...o }); } catch { /* immagine */ } }
            else sl.addShape('rect', { x: W * 0.58, y: 0, w: W * 0.42, h: H, fill: { color: 'EDEDEB' } });
            txt(sl, 'REPORT MARKETING', s.id, 'kicker', { x: m, y: H * 0.3, w: W * 0.58 - 2 * m, h: 0.35 * f, fontSize: 11 * f, color: 'A3A3A3', bold: true, charSpacing: 4 });
            txt(sl, s.title, s.id, 'title', { x: m, y: H * 0.36, w: W * 0.58 - 2 * m, h: 1.6 * f, fontSize: 40 * f, color: 'FFFFFF', bold: true });
            txt(sl, s.subtitle || '', s.id, 'subtitle', { x: m, y: H * 0.36 + 1.6 * f, w: W * 0.58 - 2 * m, h: 0.5 * f, fontSize: 16 * f, color: 'D4D4D4' });
            txt(sl, `Preparato da Strategico · ${new Date().toLocaleDateString('it-IT')}`, s.id, 'prep', { x: m, y: H - m - 0.3 * f, w: W * 0.58 - 2 * m, h: 0.3 * f, fontSize: 10 * f, color: GRAY });
          }
          continue;
        }
        if (s.kind === 'end') {
          sl.background = { color: DARK };
          txt(sl, s.title, s.id, 'title', { x: m, y: H * 0.36, w: W - 2 * m, h: 1.2 * f, fontSize: 40 * f, color: 'FFFFFF', bold: true });
          txt(sl, [STRAT.legalName, STRAT.address, [STRAT.contacts, STRAT.pec].filter(Boolean).join(' · ')].filter(Boolean).join('\n'), s.id, 'subtitle', { x: m, y: H * 0.36 + 1.3 * f, w: W - 2 * m, h: 1.2 * f, fontSize: 13 * f, color: 'C9C9C9', valign: 'top' });
          continue;
        }
        sl.background = { color: 'FFFFFF' };
        const cw0 = W - 2 * m;
        txt(sl, `SEZIONE ${pad(s.section || 0)}`, s.id, 'kicker', { x: m, y: m * 0.75, w: cw0, h: 0.28 * f, fontSize: 9 * f, color: GRAY, bold: true, charSpacing: 3 });
        txt(sl, s.title, s.id, 'title', { x: m, y: m * 0.75 + 0.27 * f, w: cw0, h: 0.6 * f, fontSize: 24 * f, color: DARK, bold: true });
        if (s.subtitle) txt(sl, s.subtitle, s.id, 'subtitle', { x: m, y: m * 0.75 + 0.85 * f, w: cw0, h: 0.3 * f, fontSize: 11 * f, color: '6B6B6B' });
        sl.addShape('line', { x: m, y: m * 0.75 + 1.2 * f, w: cw0, h: 0, line: { color: 'E5E5E5', width: 0.75 } });
        let top = m * 0.75 + 1.38 * f;
        const callout = s.note || s.insight;
        const bottom = H - m - 0.35 * f - (callout ? 0.6 * f : 0);
        const statsB = s.blocks.find((b) => b.t === 'stats') as Extract<Block, { t: 'stats' }> | undefined;
        if (statsB && statsB.items.length) {
          const st = stOf(s.id, 'stats'); const { ox, oy } = off(st);
          const cols = portrait ? Math.min(3, statsB.items.length) : Math.min(6, statsB.items.length);
          const rows = Math.ceil(statsB.items.length / cols);
          const w = (cw0 - (cols - 1) * 0.12 * f) / cols, h = 0.95 * f;
          statsB.items.forEach((it, i) => {
            const x = m + (i % cols) * (w + 0.12 * f) + ox, y = top + Math.floor(i / cols) * (h + 0.12 * f) + oy;
            sl.addShape('rect', { x, y, w, h, fill: { color: hex(st.bg) || 'F7F7F5' }, line: { color: 'E5E5E5', width: 0.5 } });
            sl.addShape('rect', { x, y, w: 0.05 * f, h, fill: { color: hex(st.color) || DARK } });
            sl.addText(it.l.toUpperCase(), { x: x + 0.12 * f, y: y + 0.08 * f, w: w - 0.2 * f, h: 0.22 * f, fontSize: 7.5 * f * (st.size || 1), color: '6B6B6B', bold: true, fontFace: 'Arial' });
            sl.addText(it.v, { x: x + 0.12 * f, y: y + 0.3 * f, w: w - 0.2 * f, h: 0.4 * f, fontSize: 18 * f * (st.size || 1), color: hex(st.color) || DARK, bold: true, fontFace: 'Arial' });
            if (it.d) sl.addText(it.d, { x: x + 0.12 * f, y: y + 0.68 * f, w: w - 0.2 * f, h: 0.2 * f, fontSize: 8 * f, bold: true, color: it.up === false ? 'B91C1C' : it.up ? '047857' : GRAY, fontFace: 'Arial' });
          });
          top += rows * (h + 0.12 * f) + 0.12 * f;
        }
        const rest = s.blocks.filter((b) => b.t !== 'stats');
        const n = Math.max(1, rest.length);
        const gap = 0.25 * f;
        for (let bi = 0; bi < rest.length; bi++) {
          const b = rest[bi]; const el = `b${s.blocks.indexOf(b)}`; const st = stOf(s.id, el); const { ox, oy } = off(st);
          const bw = portrait ? cw0 : (cw0 - (n - 1) * gap) / n;
          const bh = portrait ? ((bottom - top) - (n - 1) * gap) / n : bottom - top;
          const x = (portrait ? m : m + bi * (bw + gap)) + ox;
          const y = (portrait ? top + bi * (bh + gap) : top) + oy;
          if (st.bg) sl.addShape('rect', { x, y, w: bw, h: bh, fill: { color: hex(st.bg) } });
          if (b.t === 'chart') {
            const svg = document.querySelector(`svg[data-chart="${s.id}-${s.blocks.indexOf(b)}"]`) as SVGSVGElement | null;
            if (svg) { const ch = portrait ? 560 : 330; const png = await svgToPng(svg, 900, ch); if (png) { const iw = Math.min(bw, bh * (900 / ch)); sl.addImage({ data: png.replace(/^data:/, ''), x, y, w: iw, h: iw * (ch / 900) }); } }
          } else if (b.t === 'table') {
            const rows = [b.head.map((hd) => ({ text: hd, options: { bold: true, color: DARK, fill: { color: 'F1F1EF' } } })), ...b.rows.slice(0, 10).map((r) => r.map((c) => ({ text: c, options: { color: hex(st.color) || '333333' } })))];
            sl.addTable(rows, { x, y, w: bw, fontSize: (n > 1 && !portrait ? 8.5 : 10) * f * (st.size || 1), fontFace: 'Arial', border: { type: 'solid', color: 'E5E5E5', pt: 0.5 }, autoPage: false });
          } else if (b.t === 'images') {
            const imgs = b.items.slice(0, 8); const gc = imgs.length === 1 ? 1 : portrait ? 2 : 4;
            const gw = (bw - (gc - 1) * 0.12 * f) / gc; const rowsN = Math.ceil(imgs.length / gc); const gh = imgs.length === 1 ? bh : Math.min(gw * 0.75, (bh - rowsN * 0.3 * f) / rowsN);
            imgs.forEach((im, i) => {
              const ix = x + (i % gc) * (gw + 0.12 * f), iy = y + Math.floor(i / gc) * (gh + 0.32 * f);
              try { if (im.src.startsWith('data:')) sl.addImage({ data: im.src.slice(5), x: ix, y: iy, w: gw, h: gh, sizing: { type: 'cover', w: gw, h: gh } }); else sl.addImage({ path: im.src, x: ix, y: iy, w: gw, h: gh, sizing: { type: 'cover', w: gw, h: gh } }); } catch { /* immagine */ }
              if (im.caption) sl.addText(im.caption, { x: ix, y: iy + gh + 0.02 * f, w: gw, h: 0.26 * f, fontSize: 7.5 * f, color: '6B6B6B', fontFace: 'Arial' });
            });
          } else if (b.t === 'bullets') {
            txt(sl, b.items.map((t) => ({ text: t, options: { bullet: { code: '25AA' }, breakLine: true } })), s.id, el, { x: x - ox, y: y - oy, w: bw, h: bh, fontSize: 12.5 * f, color: '262626', valign: 'top', paraSpaceAfter: 8 });
          } else if (b.t === 'text') {
            txt(sl, b.text || '—', s.id, el, { x: x - ox, y: y - oy, w: bw, h: bh, fontSize: 13 * f, color: '262626', valign: 'top' });
          }
        }
        if (callout) txt(sl, s.note ? s.note : `In sintesi: ${s.insight}`, s.id, s.note ? 'note' : 'insight', { x: m, y: H - m - 0.35 * f - 0.55 * f, w: cw0, h: 0.45 * f, fontSize: 10.5 * f, color: '262626', fill: { color: 'F1F1EF' }, valign: 'middle' });
        sl.addShape('line', { x: m, y: H - m * 0.85, w: cw0, h: 0, line: { color: 'E5E5E5', width: 0.5 } });
        sl.addText(`${acc.name} · ${periodLabel}`, { x: m, y: H - m * 0.8, w: cw0 * 0.7, h: 0.28 * f, fontSize: 8 * f, color: GRAY, fontFace: 'Arial' });
        sl.addText(`Strategico · ${si + 1} / ${total}`, { x: m + cw0 * 0.5, y: H - m * 0.8, w: cw0 * 0.5, h: 0.28 * f, fontSize: 8 * f, color: GRAY, align: 'right', fontFace: 'Arial' });
      }
      const safe = `Report ${acc.name} ${periodLabel}`.replace(/[^\w\- ]+/g, '').trim();
      const fileName = `${safe || 'Report marketing'}.pptx`;
      const b64: string = await pptx.write({ outputType: 'base64' });
      const dataUrl = `data:application/vnd.openxmlformats-officedocument.presentationml.presentation;base64,${b64}`;
      const a = document.createElement('a'); a.href = dataUrl; a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
      // copia nell'Archivio del cliente, cartella "Report" (creata se manca)
      if (onSaveAsset && canEdit) {
        const size = Math.round(b64.length * 0.75);
        if (size > 8 * 1024 * 1024) setArchNote('Scaricato. Troppo pesante per l’Archivio (oltre 8 MB): caricalo su Drive e aggiungi il link.');
        else {
          let folder = assets.find((x) => x.accountId === acc.id && x.kind === 'cartella' && (x.name || '').toLowerCase() === 'report' && !x.parentId);
          if (!folder) {
            folder = { id: `dir-rep-${Date.now().toString(36)}`, name: 'Report', kind: 'cartella', parentId: null, accountId: acc.id, tags: [], createdAt: Date.now() } as MktAsset;
            onSaveAsset(folder);
          }
          const aid = `as-rep-${Date.now().toString(36)}`;
          try {
            await writeNode(`mktFiles/${aid}`, { data: dataUrl, name: fileName, at: Date.now() });
            onSaveAsset({ id: aid, name: fileName.replace(/\.pptx$/, ''), kind: 'documento', fileRef: aid, url: null, size, parentId: folder.id, accountId: acc.id, tags: ['report'], createdAt: Date.now() } as MktAsset);
            setArchNote('Scaricato e salvato in Archivio › Report.');
          } catch { setArchNote('Scaricato, ma non salvato in Archivio (riprova).'); }
        }
        window.setTimeout(() => setArchNote(''), 6000);
      }
    } catch (e) { console.error(e); alert('Export PowerPoint non riuscito.'); }
    setExporting(false);
  };

  const inp = 'w-full px-2.5 py-1.5 rounded-lg border border-[#e2e2e2] text-[12.5px] outline-none focus:border-[#161616] bg-white';
  const lbl = 'text-[10.5px] font-bold uppercase tracking-wider text-[#767676]';
  const selSt: MktPresStyle = selEl ? styles[selEl] || {} : {};
  const EL_NAMES: Record<string, string> = { kicker: 'Etichetta sezione', title: 'Titolo', subtitle: 'Sottotitolo', stats: 'Numeri chiave', note: 'Commento', insight: 'Riquadro "In sintesi"', prep: 'Firma', image: 'Immagine' };
  const elName = (key: string) => {
    const [sid, el] = key.split(':');
    if (EL_NAMES[el]) return EL_NAMES[el];
    const sl = finalSlides.find((x) => x.id === sid);
    const b = sl?.blocks[Number(el.slice(1))];
    return b ? ({ chart: 'Grafico', table: 'Tabella', images: 'Immagini', bullets: 'Elenco', text: 'Testo', stats: 'Numeri chiave' } as Record<string, string>)[b.t] : 'Elemento';
  };
  const SWATCH = ['#161616', '#404040', '#737373', '#a3a3a3', '#ffffff', '#b91c1c', '#c2410c', '#047857', '#1d4ed8', '#6d28d9'];
  const BG = ['', '#f5f5f3', '#e5e5e5', '#161616', '#fef3c7', '#dcfce7', '#dbeafe'];
  const pageCss = `@media print { @page { size: ${fmt.size} ${portrait ? 'portrait' : 'landscape'}; margin: 0; } body * { visibility: hidden; } .mkt-pres, .mkt-pres * { visibility: visible; } .mkt-pres { position: absolute; left: 0; top: 0; width: 100%; padding: 0 !important; gap: 0 !important; max-width: none !important; } .mkt-slide { page-break-after: always; break-after: page; box-shadow: none !important; border: none !important; border-radius: 0 !important; width: 100% !important; } .mkt-wrap { outline: none !important; } [data-el] { outline: none !important; } .no-print { display: none !important; } }`;

  const body = (
    <div className={full ? 'fixed inset-0 z-[210] bg-[#e9e8e4] flex flex-col' : 'relative h-[calc(100vh-220px)] min-h-[560px] bg-[#e9e8e4] flex flex-col rounded-[20px] border border-[#e2e2e2] overflow-hidden'}>
      <style>{pageCss}</style>
      {/* barra */}
      <div className="no-print flex items-center justify-between gap-3 flex-wrap px-4 py-2.5 bg-white border-b border-[#e2e2e2]">
        <div className="min-w-0 flex items-center gap-2">
          <Presentation className="w-5 h-5 shrink-0" />
          <b className="text-[15px] text-[#161616] truncate">Report · {acc.name}</b>
          <span className="text-[12px] text-[#8f8f8f] font-semibold hidden xl:inline">{periodLabel}</span>
          {canEdit && <span className="text-[11.5px] font-semibold text-[#8f8f8f] inline-flex items-center gap-1">{saveState === 'saving' ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Salvataggio…</> : saveState === 'saved' ? <><CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Salvato</> : null}</span>}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="pillbar inline-flex items-center bg-[#f0f0f0] border border-[#e2e2e2] p-[3px] rounded-full gap-[2px]">
            {([['settimana', 'Settimana'], ['1', 'Mese'], ['3', '3 mesi'], ['6', '6 mesi'], ['12', 'Anno'], ['custom', 'Personalizzato']] as const).map(([id, l]) => (
              <button key={id} onClick={() => setRange(id)} className={`text-[11.5px] font-bold px-2.5 py-1.5 rounded-full cursor-pointer border-none ${range === id ? 'bg-[#161616] text-white' : 'text-[#8a8a8a] bg-transparent hover:text-[#161616]'}`}>{l}</button>
            ))}
          </div>
          {range === 'custom' && (
            <span className="inline-flex items-center gap-1">
              <input type="date" value={cFrom} onChange={(e) => e.target.value && setCFrom(e.target.value)} className="px-2 py-1.5 rounded-lg border border-[#e2e2e2] text-[12px] font-semibold outline-none" />
              <span className="text-[#8f8f8f] text-[12px]">→</span>
              <input type="date" value={cTo} onChange={(e) => e.target.value && setCTo(e.target.value)} className="px-2 py-1.5 rounded-lg border border-[#e2e2e2] text-[12px] font-semibold outline-none" />
            </span>
          )}
          {canEdit && (
            <span className="inline-flex items-center gap-1">
              <button onClick={undo} disabled={!hist.current.past.length} title="Annulla (Ctrl+Z)" className="w-9 h-9 rounded-xl border border-[#e2e2e2] bg-white hover:bg-[#f5f5f3] flex items-center justify-center cursor-pointer disabled:opacity-30"><Undo2 className="w-4 h-4" /></button>
              <button onClick={redo} disabled={!hist.current.future.length} title="Ripeti (Ctrl+Y)" className="w-9 h-9 rounded-xl border border-[#e2e2e2] bg-white hover:bg-[#f5f5f3] flex items-center justify-center cursor-pointer disabled:opacity-30"><Redo2 className="w-4 h-4" /></button>
            </span>
          )}
          <select value={fmt.size} onChange={(e) => patch({ format: { ...fmt, size: e.target.value as 'A4' | 'A3' } })} className="px-2 py-1.5 rounded-lg border border-[#e2e2e2] text-[12px] font-bold outline-none bg-white cursor-pointer" title="Formato pagina">
            <option value="A4">A4</option><option value="A3">A3</option>
          </select>
          <div className="pillbar inline-flex items-center bg-[#f0f0f0] border border-[#e2e2e2] p-[3px] rounded-full gap-[2px]">
            {([['orizzontale', 'Orizzontale'], ['verticale', 'Verticale']] as const).map(([o, l]) => (
              <button key={o} onClick={() => patch({ format: { ...fmt, orient: o } })} className={`text-[11.5px] font-bold px-2.5 py-1.5 rounded-full cursor-pointer border-none ${fmt.orient === o ? 'bg-[#161616] text-white' : 'text-[#8a8a8a] bg-transparent hover:text-[#161616]'}`}>{l}</button>
            ))}
          </div>
          <button onClick={() => { setSelEl(null); setTimeout(() => window.print(), 50); }} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#e2e2e2] hover:border-[#161616] text-[#161616] text-[12.5px] font-bold cursor-pointer"><Printer className="w-4 h-4" /> PDF</button>
          {archNote && <span className="text-[11.5px] font-bold text-emerald-700">{archNote}</span>}
          <button onClick={exportPptx} disabled={exporting} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none disabled:opacity-50">{exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} PowerPoint</button>
          {inline
            ? <button onClick={() => setFull((v) => !v)} title={full ? 'Riduci' : 'Schermo intero'} className="w-9 h-9 rounded-xl border border-[#e2e2e2] bg-white hover:bg-[#f5f5f3] flex items-center justify-center cursor-pointer">{full ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}</button>
            : <button onClick={onClose} className="w-9 h-9 rounded-xl border border-[#e2e2e2] bg-white hover:bg-[#f5f5f3] flex items-center justify-center cursor-pointer"><X className="w-4 h-4" /></button>}
        </div>
      </div>

      <div className="flex-1 min-h-0 flex">
        {/* elenco slide */}
        <aside className="no-print w-[220px] shrink-0 bg-white border-r border-[#e2e2e2] overflow-y-auto p-2 hidden md:flex flex-col gap-1">
          {ordered.map((s) => {
            const hid = !!(cfg.hidden || {})[s.id];
            const n = finalSlides.findIndex((x) => x.id === s.id) + 1;
            return (
              <div key={s.id} onClick={() => { setSelId(s.id); setSelEl(null); document.getElementById(`sl-${s.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }} className={`group flex items-center gap-1.5 px-2 py-1.5 rounded-lg cursor-pointer ${sel?.id === s.id ? 'bg-[#161616] text-white' : 'hover:bg-[#f5f5f3] text-[#333]'} ${hid ? 'opacity-50' : ''}`}>
                <span className={`w-5 text-[10.5px] font-bold text-center ${sel?.id === s.id ? 'text-white/60' : 'text-[#a0a0a0]'}`}>{hid ? '–' : n}</span>
                <span className="flex-1 text-[12px] font-semibold truncate">{s.title}{s.custom ? ' ✎' : ''}</span>
                {canEdit && (
                  <span className="flex items-center opacity-0 group-hover:opacity-100">
                    <button onClick={(e) => { e.stopPropagation(); move(s.id, -1); }} className="w-5 h-5 flex items-center justify-center bg-transparent border-none cursor-pointer text-current"><ChevronUp className="w-3.5 h-3.5" /></button>
                    <button onClick={(e) => { e.stopPropagation(); move(s.id, 1); }} className="w-5 h-5 flex items-center justify-center bg-transparent border-none cursor-pointer text-current"><ChevronDown className="w-3.5 h-3.5" /></button>
                    <button onClick={(e) => { e.stopPropagation(); toggleHide(s.id); }} title={hid ? 'Mostra' : 'Nascondi'} className="w-5 h-5 flex items-center justify-center bg-transparent border-none cursor-pointer text-current">{hid ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}</button>
                  </span>
                )}
              </div>
            );
          })}
          {canEdit && (
            <div className="relative mt-1">
              <button onClick={() => setAddOpen((v) => !v)} className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-[#c0c0c0] text-[12px] font-bold text-[#161616] bg-white cursor-pointer"><Plus className="w-3.5 h-3.5" /> Aggiungi slide</button>
              {addOpen && (
                <div className="mt-1 bg-white border border-[#e2e2e2] rounded-lg shadow-lg py-1">
                  {([['testo', 'Testo libero'], ['elenco', 'Elenco puntato'], ['immagine', 'Immagine e testo'], ['numeri', 'Numeri chiave']] as const).map(([l, t]) => (
                    <button key={l} onClick={() => addCustom(l)} className="w-full text-left px-3 py-1.5 text-[12px] font-semibold hover:bg-[#f5f5f3] bg-transparent border-none cursor-pointer">{t}</button>
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>

        {/* pagine */}
        <div className="flex-1 min-w-0 overflow-y-auto" onClick={() => { if (!justDragged.current) setSelEl(null); }}>
          <div className={`mkt-pres mx-auto p-4 sm:p-8 flex flex-col gap-6 ${portrait ? 'max-w-[680px]' : 'max-w-[1000px]'}`}>
            {finalSlides.map((s, i) => (
              <div key={s.id} id={`sl-${s.id}`} onClick={(e) => { e.stopPropagation(); if (justDragged.current) return; setSelId(s.id); setSelEl(null); }} className={`mkt-wrap cursor-pointer ${sel?.id === s.id && !selEl ? 'outline outline-2 outline-offset-4 outline-[#161616]' : ''}`}>
                <SlideView
                  s={s} n={i + 1} total={finalSlides.length} footer={`${acc.name} · ${periodLabel}`}
                  portrait={portrait} styles={styles} selEl={selEl} editable={canEdit}
                  onSelEl={(k) => { setSelId(s.id); setSelEl(k); }} onElDown={onElDown} onPick={canEdit ? setPicker : undefined}
                />
              </div>
            ))}
          </div>
        </div>

        {/* pannello */}
        {canEdit && sel && (
          <aside className="no-print w-[290px] shrink-0 bg-white border-l border-[#e2e2e2] overflow-y-auto p-3 hidden lg:flex flex-col gap-3">
            {selEl ? (
              <>
                <div className="flex items-center justify-between">
                  <p className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676]">{elName(selEl)}</p>
                  <button onClick={() => setSelEl(null)} className="text-[11.5px] font-bold bg-transparent border-none cursor-pointer text-[#555]">Slide</button>
                </div>
                <div className="flex items-center gap-1.5">
                  <button onClick={() => setStyle(selEl, { bold: !(selSt.bold ?? false) })} className={`w-9 h-9 rounded-lg border font-black cursor-pointer ${selSt.bold ? 'bg-[#161616] text-white border-[#161616]' : 'bg-white border-[#e2e2e2]'}`}>B</button>
                  <button onClick={() => setStyle(selEl, { italic: !selSt.italic })} className={`w-9 h-9 rounded-lg border italic font-bold cursor-pointer ${selSt.italic ? 'bg-[#161616] text-white border-[#161616]' : 'bg-white border-[#e2e2e2]'}`}>I</button>
                  <span className="w-px h-6 bg-[#e5e5e5] mx-1" />
                  {(['left', 'center', 'right'] as const).map((a) => (
                    <button key={a} onClick={() => setStyle(selEl, { align: a })} className={`w-9 h-9 rounded-lg border cursor-pointer flex items-center justify-center ${selSt.align === a ? 'bg-[#161616] text-white border-[#161616]' : 'bg-white border-[#e2e2e2]'}`}>{a === 'left' ? <AlignLeft className="w-4 h-4" /> : a === 'center' ? <AlignCenter className="w-4 h-4" /> : <AlignRight className="w-4 h-4" />}</button>
                  ))}
                </div>
                <div className="flex flex-col gap-1"><span className={lbl}>Dimensione</span>
                  <div className="flex items-center gap-2">
                    <button onClick={() => setStyle(selEl, { size: Math.max(0.5, Math.round(((selSt.size || 1) - 0.1) * 10) / 10) })} className="w-9 h-9 rounded-lg border border-[#e2e2e2] bg-white cursor-pointer font-bold">–</button>
                    <span className="text-[13px] font-bold w-14 text-center">{Math.round((selSt.size || 1) * 100)}%</span>
                    <button onClick={() => setStyle(selEl, { size: Math.min(3, Math.round(((selSt.size || 1) + 0.1) * 10) / 10) })} className="w-9 h-9 rounded-lg border border-[#e2e2e2] bg-white cursor-pointer font-bold">+</button>
                  </div>
                </div>
                <div className="flex flex-col gap-1"><span className={lbl}>Colore</span>
                  <div className="flex flex-wrap gap-1.5 items-center">
                    {SWATCH.map((c) => <button key={c} onClick={() => setStyle(selEl, { color: c })} className={`w-6 h-6 rounded-full cursor-pointer border ${selSt.color === c ? 'ring-2 ring-offset-1 ring-[#2563eb]' : ''}`} style={{ background: c, borderColor: '#d4d4d4' }} />)}
                    <input type="color" value={selSt.color || '#161616'} onChange={(e) => setStyle(selEl, { color: e.target.value })} className="w-7 h-7 p-0 border-none bg-transparent cursor-pointer" title="Altro colore" />
                  </div>
                </div>
                <div className="flex flex-col gap-1"><span className={lbl}>Sfondo</span>
                  <div className="flex flex-wrap gap-1.5 items-center">
                    {BG.map((c) => <button key={c || 'none'} onClick={() => setStyle(selEl, { bg: c || undefined })} className={`w-6 h-6 rounded-md cursor-pointer border text-[10px] ${(selSt.bg || '') === c ? 'ring-2 ring-offset-1 ring-[#2563eb]' : ''}`} style={{ background: c || '#fff', borderColor: '#d4d4d4' }}>{c ? '' : '∅'}</button>)}
                    <input type="color" value={selSt.bg || '#ffffff'} onChange={(e) => setStyle(selEl, { bg: e.target.value })} className="w-7 h-7 p-0 border-none bg-transparent cursor-pointer" title="Altro sfondo" />
                  </div>
                </div>
                <div className="flex flex-col gap-1"><span className={lbl}>Posizione</span>
                  <p className="text-[11.5px] text-[#6b6b6b]">Trascina l'elemento nella pagina, oppure usa le frecce.</p>
                  <div className="grid grid-cols-3 gap-1 w-[120px]">
                    <span /><button onClick={() => setStyle(selEl, { dy: (selSt.dy || 0) - 5 })} className="h-8 rounded-lg border border-[#e2e2e2] bg-white cursor-pointer flex items-center justify-center"><ChevronUp className="w-4 h-4" /></button><span />
                    <button onClick={() => setStyle(selEl, { dx: (selSt.dx || 0) - 5 })} className="h-8 rounded-lg border border-[#e2e2e2] bg-white cursor-pointer flex items-center justify-center"><ChevronLeft className="w-4 h-4" /></button>
                    <button onClick={() => clearStyle(selEl, 'posizione')} title="Posizione originale" className="h-8 rounded-lg border border-[#e2e2e2] bg-white cursor-pointer flex items-center justify-center"><RotateCcw className="w-3.5 h-3.5" /></button>
                    <button onClick={() => setStyle(selEl, { dx: (selSt.dx || 0) + 5 })} className="h-8 rounded-lg border border-[#e2e2e2] bg-white cursor-pointer flex items-center justify-center"><ChevronRight className="w-4 h-4" /></button>
                    <span /><button onClick={() => setStyle(selEl, { dy: (selSt.dy || 0) + 5 })} className="h-8 rounded-lg border border-[#e2e2e2] bg-white cursor-pointer flex items-center justify-center"><ChevronDown className="w-4 h-4" /></button><span />
                  </div>
                </div>
                <button onClick={() => clearStyle(selEl, 'tutto')} className="self-start inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e2e2e2] bg-white text-[11.5px] font-bold cursor-pointer"><RotateCcw className="w-3.5 h-3.5" /> Ripristina elemento</button>
              </>
            ) : (
              <>
                <p className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676]">Modifica slide</p>
                <p className="text-[11.5px] text-[#6b6b6b] -mt-1">Clicca un elemento della pagina (titolo, numeri, grafico, testo…) per cambiarne colore, grassetto, dimensione e posizione.</p>
                <label className="flex flex-col gap-1"><span className={lbl}>Titolo</span>
                  <input value={selCustom ? selCustom.title : sel.title} onChange={(e) => (selCustom ? setCustom(sel.id, { title: e.target.value }) : setEdit(sel.id, { title: e.target.value }))} className={inp} /></label>
                {!selCustom && (
                  <label className="flex flex-col gap-1"><span className={lbl}>Sottotitolo</span>
                    <input value={sel.subtitle || ''} onChange={(e) => setEdit(sel.id, { subtitle: e.target.value })} className={inp} /></label>
                )}
                {sel.id === 'conclusioni' && (
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between"><span className={lbl}>Testo</span>
                      <button onClick={writeAi} disabled={aiBusy} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#e2e2e2] text-[11px] font-bold bg-white cursor-pointer disabled:opacity-50">{aiBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />} Scrivi con l'AI</button></div>
                    <textarea rows={9} value={(cfg.conclusionsBy || {})[periodKey] ?? cfg.conclusions ?? ''} onChange={(e) => { const v = e.target.value; setCfg((c) => ({ ...c, conclusionsBy: { ...(c.conclusionsBy || {}), [periodKey]: v } })); }} placeholder="Cosa è andato bene, cosa migliorare, raccomandazioni…" className={`${inp} resize-none`} />
                  </div>
                )}
                {selCustom && (
                  <>
                    {(selCustom.layout === 'testo' || selCustom.layout === 'immagine' || selCustom.layout === 'elenco') && (
                      <label className="flex flex-col gap-1"><span className={lbl}>{selCustom.layout === 'elenco' ? 'Punti (uno per riga)' : 'Testo'}</span>
                        <textarea rows={8} value={selCustom.text || ''} onChange={(e) => setCustom(sel.id, { text: e.target.value })} className={`${inp} resize-none`} /></label>
                    )}
                    {selCustom.layout === 'immagine' && (
                      <div className="flex flex-col gap-1"><span className={lbl}>Immagine dall'Archivio</span>
                        {archiveImgs.length === 0 ? <p className="text-[11.5px] text-[#8f8f8f]">Archivio vuoto: incolla un link qui sotto.</p> : (
                          <div className="grid grid-cols-4 gap-1 max-h-[150px] overflow-y-auto">
                            {archiveImgs.map((a) => { const u = a.data || a.url || ''; return <button key={a.id} onClick={() => setCustom(sel.id, { image: u })} className={`aspect-square rounded-md overflow-hidden p-0 border-2 cursor-pointer ${selCustom.image === u ? 'border-[#161616]' : 'border-transparent'}`}><img src={imgOk(u)} alt="" className="w-full h-full object-cover" /></button>; })}
                          </div>
                        )}
                        <input value={selCustom.image && !selCustom.image.startsWith('data:') ? selCustom.image : ''} onChange={(e) => setCustom(sel.id, { image: e.target.value || null })} placeholder="…oppure link immagine" className={inp} />
                      </div>
                    )}
                    {selCustom.layout === 'numeri' && (
                      <div className="flex flex-col gap-1.5"><span className={lbl}>Numeri</span>
                        {(selCustom.numbers || []).map((nb, i) => (
                          <div key={i} className="grid grid-cols-[1fr_80px_auto] gap-1">
                            <input value={nb.l} onChange={(e) => setCustom(sel.id, { numbers: (selCustom.numbers || []).map((x, j) => (j === i ? { ...x, l: e.target.value } : x)) })} placeholder="Etichetta" className={inp} />
                            <input value={nb.v} onChange={(e) => setCustom(sel.id, { numbers: (selCustom.numbers || []).map((x, j) => (j === i ? { ...x, v: e.target.value } : x)) })} placeholder="Valore" className={inp} />
                            <button onClick={() => setCustom(sel.id, { numbers: (selCustom.numbers || []).filter((_, j) => j !== i) })} className="w-7 text-rose-500 bg-transparent border-none cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                          </div>
                        ))}
                        {(selCustom.numbers || []).length < 6 && <button onClick={() => setCustom(sel.id, { numbers: [...(selCustom.numbers || []), { l: '', v: '' }] })} className="self-start text-[11.5px] font-bold bg-transparent border-none cursor-pointer inline-flex items-center gap-1"><Plus className="w-3 h-3" /> Numero</button>}
                      </div>
                    )}
                  </>
                )}
                {sel.kind === 'content' && (
                  <label className="flex flex-col gap-1"><span className={lbl}>Commento sulla slide</span>
                    <textarea rows={3} value={(cfg.edits || {})[sel.id]?.note || ''} onChange={(e) => setEdit(sel.id, { note: e.target.value })} placeholder="Una frase che spiega il dato al cliente (sostituisce il riquadro automatico)" className={`${inp} resize-none`} /></label>
                )}
                <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-[#f0f0f0]">
                  <button onClick={() => toggleHide(sel.id)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e2e2e2] bg-white text-[11.5px] font-bold cursor-pointer">{(cfg.hidden || {})[sel.id] ? <><Eye className="w-3.5 h-3.5" /> Mostra</> : <><EyeOff className="w-3.5 h-3.5" /> Nascondi</>}</button>
                  {!selCustom && (cfg.edits || {})[sel.id] && <button onClick={() => resetSlide(sel.id)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e2e2e2] bg-white text-[11.5px] font-bold cursor-pointer"><RotateCcw className="w-3.5 h-3.5" /> Ripristina testi</button>}
                  {selCustom && <button onClick={() => delCustom(sel.id)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-white text-rose-600 text-[11.5px] font-bold cursor-pointer"><Trash2 className="w-3.5 h-3.5" /> Elimina</button>}
                </div>
                <p className="text-[11px] text-[#a0a0a0]">I numeri si aggiornano dai dati ogni volta che apri il report; testi, stili, posizioni e slide aggiunte restano salvati.</p>
              </>
            )}
          </aside>
        )}
      </div>
    </div>
  );
  const pickerEl = picker && (
    <ImagePicker
      onClose={() => setPicker(null)}
      archive={assets.filter((a) => a.accountId === acc.id && a.kind === 'immagine').map((a) => ({ src: imgOk(a.data || a.url), name: a.name }))}
      fromPosts={posts.flatMap((p) => (p.media || []).filter((m) => m.type === 'image' && imgOk(m.url)).map((m) => ({ src: imgOk(m.url), name: p.topic || p.dateISO })))}
      current={imgOv(picker, undefined)}
      onPick={(u) => { setCfg((c) => ({ ...c, imgs: { ...(c.imgs || {}), [picker]: u } })); setPicker(null); }}
      onReset={() => { setCfg((c) => { const m = { ...(c.imgs || {}) }; delete m[picker]; return { ...c, imgs: m }; }); setPicker(null); }}
    />
  );
  const out = <>{body}{pickerEl}</>;
  return full ? createPortal(out, document.body) : out;
};

/** Immagine della pagina: clic = sceglila dall'Archivio (in modifica). */
const PickImg: React.FC<{ pk?: string; src?: string; className?: string }> = ({ pk, src, className = '' }) => {
  const c = React.useContext(ElCtx);
  const can = !!(c?.editable && c.onPick && pk);
  return (
    <div className={`relative group ${className} bg-[#ededeb]`} onClick={can ? (e) => { e.stopPropagation(); c!.onPick!(pk!); } : undefined} style={{ cursor: can ? 'pointer' : undefined }}>
      {src ? <img src={src} alt="" className="w-full h-full object-cover" /> : can ? <span className="absolute inset-0 flex items-center justify-center text-[#8a8a8a] no-print"><ImagePlus className="w-[12%] h-[12%]" /></span> : null}
      {can && <span className="no-print absolute inset-0 bg-black/0 group-hover:bg-black/35 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100"><span className="bg-white text-[#161616] font-bold rounded-full px-3 py-1.5 text-[12px] inline-flex items-center gap-1"><ImagePlus className="w-3.5 h-3.5" /> Cambia foto</span></span>}
    </div>
  );
};

/** Pannellino dell'Archivio per sostituire una foto del report. */
const ImagePicker: React.FC<{
  archive: { src: string; name: string }[]; fromPosts: { src: string; name: string }[]; current?: string;
  onPick: (u: string | null) => void; onReset: () => void; onClose: () => void;
}> = ({ archive, fromPosts, current, onPick, onReset, onClose }) => {
  const [tab, setTab] = React.useState<'archivio' | 'post'>(archive.length ? 'archivio' : 'post');
  const [link, setLink] = React.useState('');
  const list = (tab === 'archivio' ? archive : fromPosts).filter((x, i, arr) => x.src && arr.findIndex((y) => y.src === x.src) === i);
  return createPortal(
    <div className="fixed inset-0 z-[260] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-[22px] w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3 border-b border-[#eee]">
          <b className="text-[15px]">Scegli un'immagine</b>
          <button onClick={onClose} className="w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-500 cursor-pointer bg-transparent border-none"><X className="w-4 h-4" /></button>
        </div>
        <div className="px-5 pt-3 flex items-center gap-2 flex-wrap">
          <div className="pillbar inline-flex items-center bg-[#f0f0f0] border border-[#e2e2e2] p-[3px] rounded-full gap-[2px]">
            {([['archivio', `Archivio · ${archive.length}`], ['post', `Dai post · ${fromPosts.length}`]] as const).map(([id, l]) => (
              <button key={id} onClick={() => setTab(id)} className={`text-[12px] font-bold px-3 py-1.5 rounded-full cursor-pointer border-none ${tab === id ? 'bg-[#161616] text-white' : 'text-[#8a8a8a] bg-transparent'}`}>{l}</button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-5">
          {list.length === 0 ? <p className="text-[13px] text-[#767676] text-center py-8">Nessuna immagine qui: caricale nella scheda Archivio del cliente, oppure incolla un link sotto.</p> : (
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {list.map((x) => (
                <button key={x.src} onClick={() => onPick(x.src)} title={x.name} className={`aspect-square rounded-lg overflow-hidden p-0 cursor-pointer border-2 ${current === x.src ? 'border-[#161616]' : 'border-transparent hover:border-[#c0c0c0]'}`}>
                  <img src={x.src} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="px-5 py-3 border-t border-[#eee] flex items-center gap-2 flex-wrap">
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="…oppure incolla il link di un'immagine" className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-[#e2e2e2] text-[12.5px] outline-none focus:border-[#161616]" />
          <button onClick={() => { const u = imgOk(link.trim()); if (u) onPick(u); }} className="px-3 py-2 rounded-lg bg-[#161616] text-white text-[12px] font-bold cursor-pointer border-none">Usa link</button>
          <button onClick={() => onPick(null)} className="px-3 py-2 rounded-lg bg-white border border-[#e2e2e2] text-[12px] font-bold cursor-pointer">Togli immagine</button>
          <button onClick={onReset} className="px-3 py-2 rounded-lg bg-white border border-[#e2e2e2] text-[12px] font-bold cursor-pointer inline-flex items-center gap-1"><RotateCcw className="w-3.5 h-3.5" /> Automatica</button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

// ------------------------------------------------------------------ resa pagine
/** Grafico per le pagine (SVG puro, esportabile): valori sopra le barre, palette neutra. */
const MiniChart: React.FC<{ id: string; b: Extract<Block, { t: 'chart' }>; mainColor?: string; tall?: boolean }> = ({ id, b, mainColor, tall }) => {
  const W = 900, H = tall ? 560 : 330, PL = 58, PR = 58, PT = 30, PB = 32, PW = W - PL - PR, PH = H - PT - PB;
  const n = b.labels.length, slot = PW / Math.max(1, n), xc = (i: number) => PL + (i + 0.5) * slot;
  const nice = (v: number) => { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const k = v / p; return (k <= 1 ? 1 : k <= 2 ? 2 : k <= 2.5 ? 2.5 : k <= 5 ? 5 : 10) * p; };
  const grp = b.series.map((s, i) => (s.ref != null ? s.ref : i));
  const maxOf = (g: number) => nice(Math.max(0, ...b.series.flatMap((s, i) => (grp[i] === g ? s.vals.map((v) => v ?? 0) : []))));
  const scales = b.series.map((_, i) => maxOf(grp[i]));
  const y = (v: number, i: number) => PT + PH - (v / scales[i]) * PH;
  const colorOf = (s: Extract<Block, { t: 'chart' }>['series'][number], i: number) => (mainColor && (i === 0 || s.ref === 0) ? mainColor : s.color);
  const bars = b.series.map((s, i) => ({ s, i })).filter((x) => x.s.mode === 'barre');
  const bw = Math.min(46, (slot * 0.7) / Math.max(1, bars.length));
  const right = b.series.findIndex((s, i) => grp[i] !== 0 && s.mode === 'linea' && s.ref == null);
  const fmt = (v: number) => (v >= 10000 ? `${Math.round(v / 1000)}k` : v.toLocaleString('it-IT', { maximumFractionDigits: 1 }));
  const showVals = n <= 12;
  return (
    <div className="flex flex-col h-full min-h-0" style={{ gap: '0.5em' }}>
      <svg data-chart={id} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" className="w-full flex-1 min-h-0" style={{ fontFamily: 'Arial, sans-serif' }}>
        {[0, 0.5, 1].map((t) => <line key={t} x1={PL} x2={W - PR} y1={PT + PH - t * PH} y2={PT + PH - t * PH} stroke="#ececec" />)}
        {[0, 0.5, 1].map((t) => <text key={`l${t}`} x={PL - 8} y={PT + PH - t * PH + 5} textAnchor="end" fontSize="14" fill="#a3a3a3">{fmt(scales[0] * t)}</text>)}
        {right >= 0 && [0, 0.5, 1].map((t) => <text key={`r${t}`} x={W - PR + 8} y={PT + PH - t * PH + 5} fontSize="14" fill="#737373">{fmt(scales[right] * t)}</text>)}
        {b.labels.map((l, i) => <text key={i} x={xc(i)} y={H - 8} textAnchor="middle" fontSize="15" fill="#737373" fontWeight="700">{l}</text>)}
        {bars.map(({ s, i: si }, bi) => s.vals.map((v, i) => {
          if (v == null) return null;
          const x = xc(i) - (bars.length * bw) / 2 + bi * bw + 2;
          return (
            <g key={`${si}-${i}`}>
              <rect x={x} y={y(v, si)} width={bw - 4} height={Math.max(1, PT + PH - y(v, si))} fill={colorOf(s, si)} opacity={s.faded ? 0.18 : 1} />
              {showVals && !s.faded && <text x={x + (bw - 4) / 2} y={y(v, si) - 7} textAnchor="middle" fontSize="13" fill="#404040" fontWeight="700">{fmt(v)}</text>}
            </g>
          );
        }))}
        {b.series.map((s, si) => {
          if (s.mode !== 'linea') return null;
          let d = ''; let pen = false;
          s.vals.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${xc(i)} ${y(v, si)} `; pen = true; });
          return <g key={si}><path d={d} fill="none" stroke={colorOf(s, si)} strokeWidth={3} strokeDasharray={s.ref != null ? '7 6' : undefined} />{s.ref == null && s.vals.map((v, i) => v == null ? null : <circle key={i} cx={xc(i)} cy={y(v, si)} r={5} fill="#fff" stroke={colorOf(s, si)} strokeWidth={2.5} />)}</g>;
        })}
        <line x1={PL} x2={W - PR} y1={PT + PH} y2={PT + PH} stroke="#bdbdbd" />
      </svg>
      <div className="flex flex-wrap shrink-0" style={{ gap: '0.4em 1.2em' }}>
        {b.series.map((s, i) => <span key={i} className="inline-flex items-center text-[#525252] font-semibold" style={{ fontSize: '0.8em', gap: '0.4em' }}><span style={{ width: '0.8em', height: '0.8em', background: colorOf(s, i), opacity: s.faded ? 0.25 : 1, display: 'inline-block' }} />{s.label}</span>)}
      </div>
    </div>
  );
};

const STRAT = COMPANY_DOC.strategico || ({} as any);

const SlideView: React.FC<{
  s: Slide; n: number; total: number; footer: string; portrait: boolean;
  styles: Record<string, MktPresStyle>; selEl: string | null; editable: boolean;
  onSelEl: (key: string) => void; onElDown: (e: React.PointerEvent, key: string) => void; onPick?: (key: string) => void;
}> = ({ s, n, total, footer, portrait, styles, selEl, editable, onSelEl, onElDown, onPick }) => {
  const k = portrait ? 1.414 : 1;                       // stesse misure "di carta" in verticale
  const u = (x: number) => `${(x * k).toFixed(3)}cqw`;
  const ctx = { sid: s.id, styles, selEl, editable, onSelEl, onElDown, k, onPick };
  return <ElCtx.Provider value={ctx}><SlideBody s={s} n={n} total={total} footer={footer} portrait={portrait} styles={styles} u={u} /></ElCtx.Provider>;
};

/** Contesto dell'elemento modificabile (definito fuori dalla pagina: niente rimontaggi durante il trascinamento). */
const ElCtx = React.createContext<{ sid: string; styles: Record<string, MktPresStyle>; selEl: string | null; editable: boolean; onSelEl: (k: string) => void; onElDown: (e: React.PointerEvent, k: string) => void; k: number; onPick?: (key: string) => void } | null>(null);
/** Elemento modificabile: clic = seleziona, trascina = sposta; stile salvato per pagina:elemento. */
const El: React.FC<{ id: string; base: number; className?: string; style?: React.CSSProperties; children: React.ReactNode }> = ({ id, base, className = '', style, children }) => {
  const c = React.useContext(ElCtx);
  if (!c) return <div className={className} style={style}>{children}</div>;
  const key = `${c.sid}:${id}`;
  const st = c.styles[key] || {};
  const on = c.selEl === key;
  return (
    <div
      data-el={key}
      onClick={c.editable ? (e) => { e.stopPropagation(); c.onSelEl(key); } : undefined}
      onPointerDown={c.editable ? (e) => c.onElDown(e, key) : undefined}
      className={`${className} ${c.editable ? (on ? 'cursor-move outline outline-2 outline-dashed outline-offset-2 outline-[#2563eb]' : 'hover:outline hover:outline-1 hover:outline-offset-2 hover:outline-[#93c5fd]') : ''}`}
      style={{
        position: 'relative', left: st.dx ? `${st.dx / 10}cqw` : undefined, top: st.dy ? `${st.dy / 10}cqw` : undefined,
        fontSize: `${(base * c.k * (st.size || 1)).toFixed(3)}cqw`, color: st.color, background: st.bg, fontWeight: st.bold === undefined ? undefined : st.bold ? 800 : 400,
        fontStyle: st.italic ? 'italic' : undefined, textAlign: st.align, padding: st.bg ? '0.5em 0.8em' : undefined, borderRadius: st.bg ? '0.4em' : undefined,
        ...style,
      }}
    >{children}</div>
  );
};

const SlideBody: React.FC<{ s: Slide; n: number; total: number; footer: string; portrait: boolean; styles: Record<string, MktPresStyle>; u: (x: number) => string }> = ({ s, n, total, footer, portrait, styles, u }) => {
  if (s.kind === 'cover') {
    const img = s.image;
    return (
      <div className="mkt-slide w-full bg-white overflow-hidden shadow-sm" style={{ aspectRatio: portrait ? '0.7071' : '1.4142', containerType: 'inline-size' }}>
        <div className={`w-full h-full flex ${portrait ? 'flex-col' : 'flex-row'}`}>
          {portrait && <div className="w-full bg-[#ededeb]" style={{ height: '45%' }}><PickImg pk={`${s.id}:image:0`} src={img} className="w-full h-full" /></div>}
          <div className="bg-[#161616] text-white flex flex-col justify-center relative" style={{ width: portrait ? '100%' : '58%', height: portrait ? '55%' : '100%', padding: u(5.4) }}>
            <El id="kicker" base={0.9} className="font-bold uppercase text-[#a3a3a3]" style={{ letterSpacing: '0.25em' }}>Report marketing</El>
            <El id="title" base={4.2} className="font-black leading-[1.05] tracking-tight" style={{ marginTop: '0.25em' }}>{s.title}</El>
            {s.subtitle && <El id="subtitle" base={1.5} className="text-[#d4d4d4]" style={{ marginTop: '0.6em' }}>{s.subtitle}</El>}
            <div className="absolute" style={{ left: u(5.4), bottom: u(4) }}><El id="prep" base={0.85} className="text-[#8a8a8a]">Preparato da Strategico · {new Date().toLocaleDateString('it-IT')}</El></div>
          </div>
          {!portrait && <div className="bg-[#ededeb]" style={{ width: '42%', height: '100%' }}><PickImg pk={`${s.id}:image:0`} src={img} className="w-full h-full" /></div>}
        </div>
      </div>
    );
  }
  if (s.kind === 'end') {
    return (
      <div className="mkt-slide w-full bg-[#161616] text-white overflow-hidden shadow-sm relative" style={{ aspectRatio: portrait ? '0.7071' : '1.4142', containerType: 'inline-size' }}>
      <div className="absolute inset-0 flex flex-col justify-center" style={{ padding: u(5.4) }}>
        <El id="title" base={4.2} className="font-black tracking-tight">{s.title}</El>
        <El id="subtitle" base={1.2} className="text-[#c9c9c9] leading-relaxed" style={{ marginTop: '1em' }}>
          <div className="font-bold text-white">{STRAT.legalName || 'Strategico'}</div>
          {STRAT.address && <div>{STRAT.address}</div>}
          {[STRAT.contacts, STRAT.pec].filter(Boolean).length > 0 && <div>{[STRAT.contacts, STRAT.pec].filter(Boolean).join(' · ')}</div>}
        </El>
      </div>
      </div>
    );
  }
  const stats = s.blocks.find((b) => b.t === 'stats') as Extract<Block, { t: 'stats' }> | undefined;
  const rest = s.blocks.filter((b) => b.t !== 'stats');
  const callout = s.note || s.insight;
  const sCols = portrait ? Math.min(3, stats?.items.length || 1) : Math.min(6, stats?.items.length || 1);
  return (
    <div className="mkt-slide w-full bg-white overflow-hidden shadow-sm relative" style={{ aspectRatio: portrait ? '0.7071' : '1.4142', containerType: 'inline-size' }}>
    <div className="absolute inset-0 flex flex-col" style={{ padding: `${u(4)} ${u(5.4)} ${u(5.2)}` }}>
      <El id="kicker" base={0.9} className="font-bold uppercase text-[#8a8a8a]" style={{ letterSpacing: '0.2em' }}>Sezione {pad(s.section || 0)}</El>
      <El id="title" base={2.8} className="font-black tracking-tight text-[#161616] leading-tight" style={{ marginTop: '0.15em' }}>{s.title}</El>
      {s.subtitle && <El id="subtitle" base={1.15} className="text-[#6b6b6b] font-semibold" style={{ marginTop: '0.2em' }}>{s.subtitle}</El>}
      <div className="w-full bg-[#e5e5e5] shrink-0" style={{ height: 1, margin: `${u(1.2)} 0 ${u(1.4)}` }} />
      {stats && stats.items.length > 0 && (
        <El id="stats" base={1.3} className="shrink-0" style={{ marginBottom: u(1.4) }}>
          <div className="grid" style={{ gridTemplateColumns: `repeat(${sCols}, minmax(0, 1fr))`, gap: '0.8em' }}>
            {stats.items.map((x, i) => (
              <div key={i} className="bg-[#f7f7f5] border border-[#e5e5e5] min-w-0" style={{ borderLeft: `0.25em solid ${(styles[`${s.id}:stats`] || {}).color || '#161616'}`, padding: '0.7em 0.9em' }}>
                <p className="font-bold uppercase text-[#6b6b6b] truncate" style={{ fontSize: '0.7em', letterSpacing: '0.08em' }}>{x.l}</p>
                <p className="font-black leading-none truncate" style={{ fontSize: '2em', marginTop: '0.25em', color: 'inherit' }}>{x.v}</p>
                {x.d && <p className={`font-extrabold ${x.up === false ? 'text-[#b91c1c]' : x.up ? 'text-[#047857]' : 'text-[#8a8a8a]'}`} style={{ fontSize: '0.75em', marginTop: '0.3em' }}>{x.d}</p>}
              </div>
            ))}
          </div>
        </El>
      )}
      <div className="flex-1 min-h-0 grid" style={{ gap: u(2), gridTemplateColumns: portrait ? '1fr' : `repeat(${Math.max(1, rest.length)}, minmax(0, 1fr))`, gridTemplateRows: portrait ? `repeat(${Math.max(1, rest.length)}, minmax(0, 1fr))` : '1fr' }}>
        {rest.map((b) => {
          const el = `b${s.blocks.indexOf(b)}`;
          const st = styles[`${s.id}:${el}`] || {};
          return (
            <El key={el} id={el} base={b.t === 'table' ? 1.05 : b.t === 'bullets' ? 1.35 : b.t === 'text' ? 1.4 : b.t === 'chart' ? 1.35 : 1.1} className="min-w-0 min-h-0 overflow-hidden h-full">
              {b.t === 'chart' && <MiniChart id={`${s.id}-${s.blocks.indexOf(b)}`} b={b} mainColor={st.color} tall={portrait} />}
              {b.t === 'table' && (
                <table className="w-full border-collapse">
                  <thead><tr>{b.head.map((h, i) => <th key={i} className="text-left font-bold text-[#161616] bg-[#f1f1ef] border-b border-[#d4d4d4]" style={{ padding: '0.5em 0.7em' }}>{h}</th>)}</tr></thead>
                  <tbody>{b.rows.slice(0, 10).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="border-b border-[#ececec]" style={{ padding: '0.45em 0.7em', color: st.color || '#333' }}>{c}</td>)}</tr>)}</tbody>
                </table>
              )}
              {b.t === 'images' && (
                b.items.length === 1
                  ? <PickImg pk={b.items[0].pk} src={b.items[0].src} className="w-full h-full" />
                  : <div className="grid" style={{ gridTemplateColumns: `repeat(${portrait ? 2 : 4}, minmax(0, 1fr))`, gap: '0.6em' }}>{b.items.map((im, i) => <div key={i} className="min-w-0"><PickImg pk={im.pk} src={im.src} className="w-full aspect-[4/3]" /><p className="text-[#6b6b6b] truncate" style={{ fontSize: '0.7em', marginTop: '0.3em' }}>{im.caption}</p></div>)}</div>
              )}
              {b.t === 'bullets' && <ul className="flex flex-col list-none p-0 m-0" style={{ gap: '0.6em' }}>{b.items.map((t, i) => <li key={i} className="leading-snug flex text-[#262626]" style={{ gap: '0.6em', color: st.color }}><span className="shrink-0" style={{ width: '0.4em', height: '0.4em', marginTop: '0.45em', background: st.color || '#161616' }} />{t}</li>)}</ul>}
              {b.t === 'text' && (b.text ? <p className="whitespace-pre-wrap leading-relaxed text-[#262626]" style={{ color: st.color }}>{b.text}</p> : <p className="text-[#a0a0a0] italic no-print" style={{ fontSize: '0.8em' }}>Testo da scrivere: usa il pannello a destra (anche con l'AI).</p>)}
            </El>
          );
        })}
      </div>
      {callout && (
        <El id={s.note ? 'note' : 'insight'} base={1.2} className="shrink-0 bg-[#f1f1ef] text-[#262626]" style={{ marginTop: u(1.4), padding: '0.7em 1em', borderLeft: '0.3em solid #161616' }}>
          {s.note ? s.note : <><b>In sintesi:</b> {s.insight}</>}
        </El>
      )}
      <div className="absolute flex items-center justify-between text-[#8a8a8a] border-t border-[#ececec]" style={{ left: u(5.4), right: u(5.4), bottom: u(1.8), paddingTop: u(0.6), fontSize: u(0.85) }}>
        <span>{footer}</span><span>Strategico · {n} / {total}</span>
      </div>
    </div>
    </div>
  );
};

export default MktPresentazione;
