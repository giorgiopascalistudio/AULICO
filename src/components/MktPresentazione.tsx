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
  RotateCcw, CheckCircle2, Maximize2, Minimize2,
} from 'lucide-react';
import type { MktAccount, EditorialPost, MktKpiEntry, MktExpense, MktKpiPlatform, MktMonthlyReport, MktAsset, SocMktItem, MktPresConfig, MktPresCustomSlide } from '../types';
import { eur, safeUrl } from '../utils';
import { callAi } from '../firebase';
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
  | { t: 'images'; items: { src: string; caption: string }[] }
  | { t: 'bullets'; items: string[] }
  | { t: 'text'; text: string };
interface Slide { id: string; kind: 'cover' | 'content' | 'end'; title: string; subtitle?: string; blocks: Block[]; custom?: boolean; note?: string }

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
  onClose?: () => void;
  /** Dentro la scheda Report (non a tutto schermo). */
  inline?: boolean;
}

export const MktPresentazione: React.FC<Props> = ({ acc, posts, kpi, expenses, extras = [], assets = [], metricLabels, saved, canEdit = true, onSaveReport, onClose, inline = false }) => {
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
    out.push({ id: 'cover', kind: 'cover', title: acc.name, subtitle: `Report marketing · ${periodLabel}`, blocks: [] });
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
          ...(k2 ? [{ label: k2.label, color: '#4338ca', mode: 'linea' as const, vals: chartMonths.map((ym) => kv(pf, k2.key, ym)) }] : []),
        ].filter((s) => s.vals.some((v) => v != null)) });
      }
      const notes = kpi.filter((k) => k.accountId === acc.id && k.platform === pf && monthsP.includes(k.ym) && k.notes).map((k) => `${ymLabel(k.ym)}: ${k.notes}`);
      if (notes.length) blocks.push({ t: 'bullets', items: notes.slice(0, 4) });
      out.push({ id: `kpi-${pf}`, kind: 'content', title: `Risultati · ${PF_LABEL[pf]}`, subtitle: periodLabel, blocks });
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
            ...(acc.budgetMonthly ? [{ label: 'Budget mensile', color: '#b45309', mode: 'linea' as const, ref: 0, vals: monthsP.map(() => acc.budgetMonthly as number) }] : []),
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
      blocks: conclText != null ? [{ t: 'text', text: conclText } as Block] : s.blocks,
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
  const finalSlides = visible.map((s) => (s.id === 'indice'
    ? { ...s, blocks: [{ t: 'bullets', items: visible.filter((x) => x.kind === 'content' && x.id !== 'indice').map((x, i) => `${i + 1}. ${x.title}`) } as Block] }
    : s));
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
      pptx.defineLayout({ name: 'A16x9', width: 10, height: 5.625 });
      pptx.layout = 'A16x9';
      pptx.author = 'Strategico';
      pptx.title = `${acc.name} — Report marketing ${periodLabel}`;
      const DARK = '161616', GRAY = '8A8A8A', ACC = (acc.color || '#b45309').replace('#', '');
      for (let si = 0; si < finalSlides.length; si++) {
        const s = finalSlides[si];
        const sl = pptx.addSlide();
        if (s.kind === 'cover' || s.kind === 'end') {
          sl.background = { color: DARK };
          sl.addShape('rect', { x: 0, y: 0, w: 0.18, h: 5.625, fill: { color: ACC } });
          sl.addText(s.title, { x: 0.7, y: s.kind === 'cover' ? 1.8 : 2.0, w: 8.6, h: 1.2, fontSize: s.kind === 'cover' ? 40 : 36, bold: true, color: 'FFFFFF', fontFace: 'Arial' });
          if (s.subtitle) sl.addText(s.subtitle, { x: 0.7, y: s.kind === 'cover' ? 3.0 : 3.1, w: 8.6, h: 0.6, fontSize: 16, color: 'C9C9C9', fontFace: 'Arial' });
          sl.addText('Strategico · Aulico', { x: 0.7, y: 5.0, w: 8.6, h: 0.4, fontSize: 11, color: GRAY });
          continue;
        }
        sl.background = { color: 'FFFFFF' };
        sl.addText(s.title, { x: 0.6, y: 0.3, w: 8.8, h: 0.6, fontSize: 22, bold: true, color: DARK, fontFace: 'Arial' });
        if (s.subtitle) sl.addText(s.subtitle, { x: 0.6, y: 0.82, w: 8.8, h: 0.3, fontSize: 11, color: GRAY, fontFace: 'Arial' });
        sl.addShape('rect', { x: 0.6, y: 1.13, w: 1.0, h: 0.05, fill: { color: ACC } });
        let top = 1.3; const bottom = s.note ? 4.65 : 5.05;
        const statsB = s.blocks.find((b) => b.t === 'stats') as Extract<Block, { t: 'stats' }> | undefined;
        if (statsB && statsB.items.length) {
          const n = statsB.items.length; const w = (8.8 - (n - 1) * 0.15) / n;
          statsB.items.forEach((st, i) => {
            const x = 0.6 + i * (w + 0.15);
            sl.addShape('roundRect', { x, y: top, w, h: 0.95, fill: { color: 'F5F5F3' }, line: { color: 'E2E2E2' }, rectRadius: 0.08 });
            sl.addText(st.v, { x, y: top + 0.08, w, h: 0.45, fontSize: n > 5 ? 15 : 18, bold: true, color: DARK, align: 'center', fontFace: 'Arial' });
            sl.addText(st.l, { x, y: top + 0.5, w, h: 0.22, fontSize: 8.5, color: '555555', align: 'center', fontFace: 'Arial' });
            if (st.d) sl.addText(st.d, { x, y: top + 0.7, w, h: 0.2, fontSize: 8, bold: true, color: st.up === false ? 'E11D48' : st.up ? '059669' : '8A8A8A', align: 'center', fontFace: 'Arial' });
          });
          top += 1.1;
        }
        const rest = s.blocks.filter((b) => b.t !== 'stats');
        const cols = Math.max(1, rest.length);
        const cw = (8.8 - (cols - 1) * 0.25) / cols; const ch = bottom - top;
        for (let bi = 0; bi < rest.length; bi++) {
          const b = rest[bi]; const x = 0.6 + bi * (cw + 0.25);
          if (b.t === 'chart') {
            const svg = document.querySelector(`svg[data-chart="${s.id}-${s.blocks.indexOf(b)}"]`) as SVGSVGElement | null;
            if (svg) { const png = await svgToPng(svg, 900, 300); if (png) sl.addImage({ data: png.replace(/^data:/, ''), x, y: top, w: Math.min(cw, ch * 3), h: Math.min(ch, cw / 3) }); }
          } else if (b.t === 'table') {
            const rows = [b.head.map((h) => ({ text: h, options: { bold: true, color: 'FFFFFF', fill: { color: DARK } } })), ...b.rows.slice(0, 10).map((r) => r.map((c) => ({ text: c })))];
            sl.addTable(rows, { x, y: top, w: cw, fontSize: cols > 1 ? 8.5 : 10, fontFace: 'Arial', color: '333333', border: { type: 'solid', color: 'E2E2E2', pt: 0.5 }, autoPage: false });
          } else if (b.t === 'images') {
            const imgs = b.items.slice(0, 8); const gc = imgs.length === 1 ? 1 : 4; const gw = (cw - (gc - 1) * 0.12) / gc; const gh = imgs.length === 1 ? ch : Math.min(1.5, (ch - 0.3) / Math.ceil(imgs.length / gc) - 0.25);
            imgs.forEach((im, i) => {
              const ix = x + (i % gc) * (gw + 0.12), iy = top + Math.floor(i / gc) * (gh + 0.32);
              try { if (im.src.startsWith('data:')) sl.addImage({ data: im.src.slice(5), x: ix, y: iy, w: gw, h: gh, sizing: { type: 'cover', w: gw, h: gh } }); else sl.addImage({ path: im.src, x: ix, y: iy, w: gw, h: gh, sizing: { type: 'cover', w: gw, h: gh } }); } catch { /* immagine non caricabile */ }
              if (im.caption) sl.addText(im.caption, { x: ix, y: iy + gh + 0.02, w: gw, h: 0.26, fontSize: 7.5, color: '555555', fontFace: 'Arial' });
            });
          } else if (b.t === 'bullets') {
            sl.addText(b.items.map((t) => ({ text: t, options: { bullet: { code: '2022' }, breakLine: true } })), { x, y: top, w: cw, h: ch, fontSize: 12, color: '333333', fontFace: 'Arial', valign: 'top', paraSpaceAfter: 6 });
          } else if (b.t === 'text') {
            sl.addText(b.text || '—', { x, y: top, w: cw, h: ch, fontSize: 13, color: '333333', fontFace: 'Arial', valign: 'top' });
          }
        }
        if (s.note) sl.addText(s.note, { x: 0.6, y: 4.7, w: 8.8, h: 0.4, fontSize: 10.5, italic: true, color: '7C2D12', fill: { color: 'FFF7ED' }, fontFace: 'Arial' });
        sl.addText(`${acc.name} · ${periodLabel}`, { x: 0.6, y: 5.2, w: 6, h: 0.3, fontSize: 8.5, color: GRAY });
        sl.addText(String(si + 1), { x: 8.9, y: 5.2, w: 0.5, h: 0.3, fontSize: 8.5, color: GRAY, align: 'right' });
      }
      const safe = `Report ${acc.name} ${periodLabel}`.replace(/[^\w\- ]+/g, '').trim();
      await pptx.writeFile({ fileName: `${safe || 'Report marketing'}.pptx` });
    } catch (e) { console.error(e); alert('Export PowerPoint non riuscito.'); }
    setExporting(false);
  };

  const inp = 'w-full px-2.5 py-1.5 rounded-lg border border-[#e2e2e2] text-[12.5px] outline-none focus:border-[#161616] bg-white';
  const lbl = 'text-[10.5px] font-bold uppercase tracking-wider text-[#767676]';

  const body = (
    <div className={full ? 'fixed inset-0 z-[210] bg-[#ecebe7] flex flex-col' : 'relative h-[calc(100vh-220px)] min-h-[560px] bg-[#ecebe7] flex flex-col rounded-[20px] border border-[#e2e2e2] overflow-hidden'}>
      <style>{`@media print { @page { size: A4 landscape; margin: 0; } body * { visibility: hidden; } .mkt-pres, .mkt-pres * { visibility: visible; } .mkt-pres { position: absolute; left: 0; top: 0; width: 100%; padding: 0 !important; gap: 0 !important; } .mkt-slide { page-break-after: always; break-after: page; box-shadow: none !important; border: none !important; border-radius: 0 !important; width: 100% !important; max-width: none !important; outline: none !important; } .no-print { display: none !important; } }`}</style>
      {/* barra */}
      <div className="no-print flex items-center justify-between gap-3 flex-wrap px-4 py-2.5 bg-white border-b border-[#e2e2e2]">
        <div className="min-w-0 flex items-center gap-2">
          <Presentation className="w-5 h-5 shrink-0" />
          <b className="text-[15px] text-[#161616] truncate">Report · {acc.name}</b>
          <span className="text-[12px] text-[#8f8f8f] font-semibold hidden xl:inline">{periodLabel}</span>
          {canEdit && <span className="text-[11.5px] font-semibold text-[#8f8f8f] inline-flex items-center gap-1">{saveState === 'saving' ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Salvataggio…</> : saveState === 'saved' ? <><CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Modifiche salvate</> : 'Le modifiche si salvano da sole'}</span>}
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
          <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#e2e2e2] hover:border-[#161616] text-[#161616] text-[12.5px] font-bold cursor-pointer"><Printer className="w-4 h-4" /> PDF</button>
          <button onClick={exportPptx} disabled={exporting} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none disabled:opacity-50">{exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} PowerPoint</button>
          {inline
            ? <button onClick={() => setFull((v) => !v)} title={full ? 'Riduci' : 'Schermo intero'} className="w-9 h-9 rounded-xl border border-[#e2e2e2] bg-white hover:bg-[#f5f5f3] flex items-center justify-center cursor-pointer">{full ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}</button>
            : <button onClick={onClose} className="w-9 h-9 rounded-xl border border-[#e2e2e2] bg-white hover:bg-[#f5f5f3] flex items-center justify-center cursor-pointer"><X className="w-4 h-4" /></button>}
        </div>
      </div>

      <div className="flex-1 min-h-0 flex">
        {/* elenco slide */}
        <aside className="no-print w-[230px] shrink-0 bg-white border-r border-[#e2e2e2] overflow-y-auto p-2 hidden md:flex flex-col gap-1">
          {ordered.map((s) => {
            const hid = !!(cfg.hidden || {})[s.id];
            const n = finalSlides.findIndex((x) => x.id === s.id) + 1;
            return (
              <div key={s.id} onClick={() => { setSelId(s.id); document.getElementById(`sl-${s.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }} className={`group flex items-center gap-1.5 px-2 py-1.5 rounded-lg cursor-pointer ${sel?.id === s.id ? 'bg-[#161616] text-white' : 'hover:bg-[#f5f5f3] text-[#333]'} ${hid ? 'opacity-50' : ''}`}>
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

        {/* slide */}
        <div className="flex-1 min-w-0 overflow-y-auto">
          <div className="mkt-pres max-w-[960px] mx-auto p-4 sm:p-6 flex flex-col gap-5">
            {finalSlides.map((s, i) => (
              <div key={s.id} id={`sl-${s.id}`} onClick={() => setSelId(s.id)} className={`cursor-pointer rounded-[18px] ${sel?.id === s.id ? 'outline outline-2 outline-offset-4 outline-[#161616]' : ''}`}>
                <SlideView s={s} n={i + 1} footer={`${acc.name} · ${periodLabel}`} accent={acc.color || '#b45309'} />
              </div>
            ))}
          </div>
        </div>

        {/* pannello modifica */}
        {canEdit && sel && (
          <aside className="no-print w-[290px] shrink-0 bg-white border-l border-[#e2e2e2] overflow-y-auto p-3 hidden lg:flex flex-col gap-3">
            <p className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676]">Modifica slide</p>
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
                <textarea rows={3} value={(cfg.edits || {})[sel.id]?.note || ''} onChange={(e) => setEdit(sel.id, { note: e.target.value })} placeholder="Una frase che spiega il dato al cliente (compare in evidenza)" className={`${inp} resize-none`} /></label>
            )}

            <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-[#f0f0f0]">
              <button onClick={() => toggleHide(sel.id)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e2e2e2] bg-white text-[11.5px] font-bold cursor-pointer">{(cfg.hidden || {})[sel.id] ? <><Eye className="w-3.5 h-3.5" /> Mostra</> : <><EyeOff className="w-3.5 h-3.5" /> Nascondi</>}</button>
              {!selCustom && (cfg.edits || {})[sel.id] && <button onClick={() => resetSlide(sel.id)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e2e2e2] bg-white text-[11.5px] font-bold cursor-pointer"><RotateCcw className="w-3.5 h-3.5" /> Ripristina</button>}
              {selCustom && <button onClick={() => delCustom(sel.id)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-white text-rose-600 text-[11.5px] font-bold cursor-pointer"><Trash2 className="w-3.5 h-3.5" /> Elimina</button>}
            </div>
            <p className="text-[11px] text-[#a0a0a0]">I numeri si aggiornano dai dati ogni volta che apri il report; titoli, commenti e slide aggiunte restano salvati.</p>
          </aside>
        )}
      </div>
    </div>
  );
  return full ? createPortal(body, document.body) : body;
};

// ------------------------------------------------------------------ resa slide
const MiniChart: React.FC<{ id: string; b: Extract<Block, { t: 'chart' }> }> = ({ id, b }) => {
  const W = 900, H = 300, PL = 56, PR = 56, PT = 14, PB = 30, PW = W - PL - PR, PH = H - PT - PB;
  const n = b.labels.length, slot = PW / Math.max(1, n), xc = (i: number) => PL + (i + 0.5) * slot;
  const nice = (v: number) => { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const k = v / p; return (k <= 1 ? 1 : k <= 2 ? 2 : k <= 2.5 ? 2.5 : k <= 5 ? 5 : 10) * p; };
  const grp = b.series.map((s, i) => (s.ref != null ? s.ref : i));
  const maxOf = (g: number) => nice(Math.max(0, ...b.series.flatMap((s, i) => (grp[i] === g ? s.vals.map((v) => v ?? 0) : []))));
  const scales = b.series.map((_, i) => maxOf(grp[i]));
  const y = (v: number, i: number) => PT + PH - (v / scales[i]) * PH;
  const bars = b.series.map((s, i) => ({ s, i })).filter((x) => x.s.mode === 'barre');
  const bw = Math.min(34, (slot * 0.72) / Math.max(1, bars.length));
  const right = b.series.findIndex((s, i) => grp[i] !== 0 && s.mode === 'linea' && s.ref == null);
  const fmt = (v: number) => (v >= 10000 ? `${Math.round(v / 1000)}k` : v.toLocaleString('it-IT', { maximumFractionDigits: 1 }));
  return (
    <div className="flex flex-col gap-1.5 min-w-0 h-full">
      <svg data-chart={id} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" className="w-full flex-1 min-h-0" style={{ fontFamily: 'Arial, sans-serif' }}>
        {[0, 0.5, 1].map((t) => <line key={t} x1={PL} x2={W - PR} y1={PT + PH - t * PH} y2={PT + PH - t * PH} stroke="#eeeeee" />)}
        {[0, 0.5, 1].map((t) => <text key={`l${t}`} x={PL - 6} y={PT + PH - t * PH + 4} textAnchor="end" fontSize="15" fill="#8f8f8f">{fmt(scales[0] * t)}</text>)}
        {right >= 0 && [0, 0.5, 1].map((t) => <text key={`r${t}`} x={W - PR + 6} y={PT + PH - t * PH + 4} fontSize="15" fill={b.series[right].color}>{fmt(scales[right] * t)}</text>)}
        {b.labels.map((l, i) => <text key={i} x={xc(i)} y={H - 8} textAnchor="middle" fontSize="15" fill="#8f8f8f" fontWeight="700">{l}</text>)}
        {bars.map(({ s, i: si }, bi) => s.vals.map((v, i) => v == null ? null : <rect key={`${si}-${i}`} x={xc(i) - (bars.length * bw) / 2 + bi * bw + 1} y={y(v, si)} width={bw - 2} height={Math.max(1, PT + PH - y(v, si))} rx={3} fill={s.color} opacity={s.faded ? 0.22 : 0.9} />))}
        {b.series.map((s, si) => {
          if (s.mode !== 'linea') return null;
          let d = ''; let pen = false;
          s.vals.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${xc(i)} ${y(v, si)} `; pen = true; });
          return <g key={si}><path d={d} fill="none" stroke={s.color} strokeWidth={2.5} strokeDasharray={s.ref != null ? '6 5' : undefined} />{s.ref == null && s.vals.map((v, i) => v == null ? null : <circle key={i} cx={xc(i)} cy={y(v, si)} r={3.5} fill="#fff" stroke={s.color} strokeWidth={2} />)}</g>;
        })}
        <line x1={PL} x2={W - PR} y1={PT + PH} y2={PT + PH} stroke="#cfcfcf" />
      </svg>
      <div className="flex flex-wrap gap-3 shrink-0">
        {b.series.map((s, i) => <span key={i} className="inline-flex items-center gap-1.5 text-[11px] text-[#555] font-semibold"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: s.color, opacity: s.faded ? 0.3 : 1 }} />{s.label}</span>)}
      </div>
    </div>
  );
};

const SlideView: React.FC<{ s: Slide; n: number; footer: string; accent: string }> = ({ s, n, footer, accent }) => {
  if (s.kind === 'cover' || s.kind === 'end') {
    return (
      <div className="mkt-slide aspect-[16/9] w-full rounded-[18px] bg-[#161616] text-white p-[6%] flex flex-col justify-center relative overflow-hidden shadow-sm">
        <span className="absolute left-0 top-0 bottom-0 w-[1.8%]" style={{ background: accent }} />
        {s.kind === 'cover' && <p className="text-[12px] font-bold uppercase tracking-[0.2em] text-[#8a8a8a] mb-3">Report marketing</p>}
        <p className="text-[clamp(26px,5vw,52px)] font-black tracking-tight leading-tight">{s.title}</p>
        {s.subtitle && <p className="text-[clamp(13px,2vw,20px)] text-[#c9c9c9] mt-2">{s.subtitle}</p>}
        <p className="absolute bottom-[5%] left-[6%] text-[12px] text-[#8a8a8a]">Strategico · Aulico</p>
      </div>
    );
  }
  const stats = s.blocks.find((b) => b.t === 'stats') as Extract<Block, { t: 'stats' }> | undefined;
  const rest = s.blocks.filter((b) => b.t !== 'stats');
  return (
    <div className="mkt-slide aspect-[16/9] w-full rounded-[18px] bg-white border border-[#e2e2e2] px-[5%] pt-[3.5%] pb-[5%] flex flex-col relative overflow-hidden shadow-sm">
      <p className="text-[clamp(17px,2.6vw,26px)] font-black tracking-tight text-[#161616] leading-tight">{s.title}</p>
      {s.subtitle && <p className="text-[12px] text-[#8f8f8f] font-semibold">{s.subtitle}</p>}
      <span className="block w-14 h-1 mt-1.5 mb-3" style={{ background: accent }} />
      {stats && stats.items.length > 0 && (
        <div className="grid gap-2 mb-3" style={{ gridTemplateColumns: `repeat(${Math.min(6, stats.items.length)}, minmax(0, 1fr))` }}>
          {stats.items.map((x, i) => (
            <div key={i} className="rounded-[12px] bg-[#f5f5f3] border border-[#e8e8e6] px-2 py-2 text-center min-w-0">
              <p className="text-[clamp(14px,2.1vw,22px)] font-black text-[#161616] leading-none truncate">{x.v}</p>
              <p className="text-[10.5px] text-[#555] font-semibold mt-1 truncate">{x.l}</p>
              {x.d && <p className={`text-[10px] font-extrabold mt-0.5 ${x.up === false ? 'text-rose-500' : x.up ? 'text-emerald-600' : 'text-[#8f8f8f]'}`}>{x.d}</p>}
            </div>
          ))}
        </div>
      )}
      <div className="flex-1 min-h-0 overflow-hidden grid gap-4" style={{ gridTemplateColumns: `repeat(${Math.max(1, rest.length)}, minmax(0, 1fr))` }}>
        {rest.map((b, bi) => (
          <div key={bi} className="min-w-0 min-h-0 overflow-hidden">
            {b.t === 'chart' && <MiniChart id={`${s.id}-${s.blocks.indexOf(b)}`} b={b} />}
            {b.t === 'table' && (
              <table className="w-full text-[11px] border-collapse">
                <thead><tr>{b.head.map((h, i) => <th key={i} className="text-left font-bold px-2 py-1.5 text-white" style={{ background: '#161616' }}>{h}</th>)}</tr></thead>
                <tbody>{b.rows.slice(0, 10).map((r, i) => <tr key={i} className={i % 2 ? 'bg-[#fafaf8]' : ''}>{r.map((c, j) => <td key={j} className="px-2 py-1.5 border-b border-[#eee] text-[#333]">{c}</td>)}</tr>)}</tbody>
              </table>
            )}
            {b.t === 'images' && (
              b.items.length === 1
                ? <img src={b.items[0].src} alt="" className="w-full h-full max-h-[300px] object-cover rounded-xl bg-[#f0f0f0]" />
                : <div className="grid grid-cols-4 gap-2">{b.items.map((im, i) => <div key={i} className="min-w-0"><img src={im.src} alt="" className="w-full aspect-[4/3] object-cover rounded-lg bg-[#f0f0f0]" /><p className="text-[10px] text-[#555] truncate mt-0.5">{im.caption}</p></div>)}</div>
            )}
            {b.t === 'bullets' && <ul className="flex flex-col gap-2 list-none p-0 m-0">{b.items.map((t, i) => <li key={i} className="text-[clamp(12px,1.5vw,15px)] text-[#333] leading-snug flex gap-2"><span className="w-1.5 h-1.5 rounded-full mt-[7px] shrink-0" style={{ background: accent }} />{t}</li>)}</ul>}
            {b.t === 'text' && (b.text ? <p className="text-[clamp(12px,1.6vw,16px)] text-[#333] whitespace-pre-wrap leading-relaxed">{b.text}</p> : <p className="text-[13px] text-[#a0a0a0] italic no-print">Testo da scrivere: usa il pannello a destra (anche con l'AI).</p>)}
          </div>
        ))}
      </div>
      {s.note && <p className="mt-2 text-[12.5px] font-semibold text-[#7c2d12] bg-[#fff7ed] border-l-4 rounded-r-lg px-3 py-1.5" style={{ borderColor: accent }}>{s.note}</p>}
      <p className="absolute bottom-[3%] left-[5%] text-[10px] text-[#8a8a8a]">{footer}</p>
      <p className="absolute bottom-[3%] right-[5%] text-[10px] text-[#8a8a8a]">{n}</p>
    </div>
  );
};

export default MktPresentazione;
