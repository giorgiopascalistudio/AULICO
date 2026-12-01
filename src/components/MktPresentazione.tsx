/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Area Marketing — "Presentazione" PER CLIENTE: report dettagliato del lavoro marketing su un periodo,
 * composto in automatico dai dati dell'account (contenuti, KPI, campagne, spese, date in arrivo)
 * come slide 16:9. Ogni slide si può escludere; le conclusioni si scrivono (anche con l'AI).
 * Uscite: Stampa/PDF e PowerPoint .pptx (pptxgenjs, caricato solo all'export).
 * Overlay in portal su body (regola §9-bis). Nessun dato salvato: si rigenera dai dati ogni volta.
 */
import React from 'react';
import { createPortal } from 'react-dom';
import { X, Printer, Download, Sparkles, Loader2, Presentation } from 'lucide-react';
import type { MktAccount, EditorialPost, MktKpiEntry, MktExpense, MktKpiPlatform } from '../types';
import { eur, safeUrl } from '../utils';
import { callAi } from '../firebase';
import { upcomingDates, daysUntil } from './MktCampagneDate';

const PF_LABEL: Record<MktKpiPlatform, string> = { instagram: 'Instagram', facebook: 'Facebook', google: 'Google', sito: 'Sito web' };
const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtD = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
const ymLabel = (ym: string) => new Date(`${ym}-15T12:00:00`).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
const imgOk = (u?: string | null) => (!u ? '' : u.startsWith('data:image/') ? u : safeUrl(u) || '');
const fmtN = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString('it-IT', { maximumFractionDigits: 1 }));

type Range = '1' | '3' | '6' | '12';
type Slide =
  | { id: string; kind: 'cover'; title: string; subtitle: string }
  | { id: string; kind: 'stats'; title: string; stats: { l: string; v: string }[]; note?: string }
  | { id: string; kind: 'table'; title: string; head: string[]; rows: string[][]; note?: string }
  | { id: string; kind: 'images'; title: string; images: { src: string; caption: string }[]; note?: string }
  | { id: string; kind: 'text'; title: string; body: string };

interface Props {
  acc: MktAccount;
  posts: EditorialPost[];         // post dell'account
  kpi: MktKpiEntry[];
  expenses: MktExpense[];
  metricLabels: Record<string, { key: string; label: string }[]>;
  onClose: () => void;
}

export const MktPresentazione: React.FC<Props> = ({ acc, posts, kpi, expenses, metricLabels, onClose }) => {
  const [range, setRange] = React.useState<Range>('3');
  const [off, setOff] = React.useState<Record<string, boolean>>({});
  const [concl, setConcl] = React.useState('');
  const [aiBusy, setAiBusy] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);

  // Periodo: ultimi N mesi pieni fino a oggi
  const now = new Date();
  const fromD = new Date(now.getFullYear(), now.getMonth() - (Number(range) - 1), 1);
  const from = isoOf(fromD);
  const to = isoOf(now);
  const fromYm = from.slice(0, 7);
  const toYm = to.slice(0, 7);
  const periodLabel = range === '1' ? ymLabel(toYm) : `${ymLabel(fromYm)} – ${ymLabel(toYm)}`;

  const slides: Slide[] = React.useMemo(() => {
    const out: Slide[] = [];
    const inRange = posts.filter((p) => p.dateISO >= from && p.dateISO <= to);
    const published = inRange.filter((p) => p.status === 'pubblicato' || p.dateISO < to);
    const next = posts.filter((p) => p.dateISO > to && p.status !== 'pubblicato').sort((a, b) => a.dateISO.localeCompare(b.dateISO));
    const camps = (acc.campaigns || []).filter((c) => (c.start || '') <= to && (!c.end || c.end >= from));
    const exp = expenses.filter((e) => e.accountId === acc.id && e.date >= from && e.date <= to);
    const expTot = exp.reduce((s, e) => s + (e.amount || 0), 0);
    const campSpent = camps.reduce((s, c) => s + (c.spent || 0), 0);
    const leads = camps.reduce((s, c) => s + (c.leads || 0), 0);

    out.push({ id: 'cover', kind: 'cover', title: acc.name, subtitle: `Report marketing · ${periodLabel}` });

    const byPf: Record<string, number> = {};
    published.forEach((p) => { const k = p.platform || 'Altro'; byPf[k] = (byPf[k] || 0) + 1; });
    out.push({
      id: 'sintesi', kind: 'stats', title: 'Il periodo in sintesi',
      stats: [
        { l: 'Contenuti pubblicati', v: String(published.length) },
        { l: 'In programma', v: String(next.length) },
        { l: 'Campagne a pagamento', v: String(camps.length) },
        { l: 'Investimento', v: eur(Math.max(expTot, campSpent)) },
        ...(leads ? [{ l: 'Lead dalle campagne', v: String(leads) }] : []),
      ],
      note: Object.keys(byPf).length ? `Per piattaforma: ${Object.entries(byPf).map(([k, v]) => `${k} ${v}`).join(' · ')}` : undefined,
    });

    // KPI per piattaforma: primo vs ultimo mese con dati nel periodo
    (Object.keys(PF_LABEL) as MktKpiPlatform[]).forEach((pf) => {
      const rows = kpi.filter((k) => k.accountId === acc.id && k.platform === pf && k.ym >= fromYm && k.ym <= toYm).sort((a, b) => a.ym.localeCompare(b.ym));
      if (!rows.length) return;
      const first = rows[0], last = rows[rows.length - 1];
      const defs = metricLabels[pf] || [];
      const trs = defs.map((m) => {
        const a = first.metrics?.[m.key] ?? null, b = last.metrics?.[m.key] ?? null;
        if (a == null && b == null) return null;
        const delta = a != null && b != null && rows.length > 1 ? (a ? `${b - a >= 0 ? '+' : ''}${(((b - a) / Math.abs(a)) * 100).toFixed(0)}%` : (b - a ? `+${fmtN(b - a)}` : '=')) : '—';
        return rows.length > 1 ? [m.label, fmtN(a), fmtN(b), delta] : [m.label, fmtN(b)];
      }).filter(Boolean) as string[][];
      if (!trs.length) return;
      out.push({
        id: `kpi-${pf}`, kind: 'table', title: `Risultati · ${PF_LABEL[pf]}`,
        head: rows.length > 1 ? ['Metrica', ymLabel(first.ym), ymLabel(last.ym), 'Variazione'] : ['Metrica', ymLabel(last.ym)],
        rows: trs,
      });
    });

    const imgs = published.flatMap((p) => (p.media || []).filter((m) => m.type === 'image' && imgOk(m.url)).slice(0, 1).map((m) => ({ src: imgOk(m.url), caption: `${p.topic || p.platform || 'Post'} · ${fmtD(p.dateISO)}` })));
    if (imgs.length) out.push({ id: 'contenuti', kind: 'images', title: 'Contenuti realizzati', images: imgs.slice(0, 8), note: imgs.length > 8 ? `e altri ${imgs.length - 8} contenuti` : undefined });
    else if (published.length) out.push({ id: 'contenuti', kind: 'table', title: 'Contenuti realizzati', head: ['Data', 'Contenuto', 'Piattaforma'], rows: published.slice(0, 12).map((p) => [fmtD(p.dateISO), p.topic || p.caption || 'Contenuto', p.platform || '—']) });

    if (camps.length) {
      out.push({
        id: 'campagne', kind: 'table', title: 'Campagne pubblicitarie',
        head: ['Campagna', 'Piattaforma', 'Speso', 'Click', 'CTR', 'Lead', '€/lead'],
        rows: camps.map((c) => [
          c.name, c.platform || '—', eur(c.spent || 0), fmtN(c.clicks),
          c.impressions && c.clicks ? `${((c.clicks / c.impressions) * 100).toFixed(1).replace('.', ',')}%` : '—',
          fmtN(c.leads), c.leads && c.spent ? eur(c.spent / c.leads) : '—',
        ]),
      });
    }

    if (exp.length) {
      const byCat: Record<string, number> = {};
      exp.forEach((e) => { byCat[e.category] = (byCat[e.category] || 0) + (e.amount || 0); });
      const budget = acc.budgetMonthly ? acc.budgetMonthly * Number(range) : null;
      out.push({
        id: 'spese', kind: 'table', title: 'Investimento del periodo',
        head: ['Voce', 'Importo'],
        rows: [...Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k.charAt(0).toUpperCase() + k.slice(1), eur(v)]), ['Totale', eur(expTot)]],
        note: budget ? `Budget del periodo ${eur(budget)} · ${expTot <= budget ? `restano ${eur(budget - expTot)}` : `superato di ${eur(expTot - budget)}`}` : undefined,
      });
    }

    const dates = upcomingDates(acc, 120).sort((a, b) => a.next.localeCompare(b.next)).slice(0, 6);
    const nextRows = [
      ...next.slice(0, 6).map((p) => ({ k: p.dateISO, r: [fmtD(p.dateISO), p.topic || p.caption || 'Contenuto', p.platform || 'Post'] })),
      ...dates.map((d) => ({ k: d.next, r: [fmtD(d.next), d.d.title, `Data importante · tra ${daysUntil(d.next)} gg`] })),
    ].sort((a, b) => a.k.localeCompare(b.k)).map((x) => x.r);
    if (nextRows.length) out.push({ id: 'prossimi', kind: 'table', title: 'Prossimi passi', head: ['Quando', 'Cosa', ''], rows: nextRows });

    out.push({ id: 'conclusioni', kind: 'text', title: 'Conclusioni', body: concl || '' });
    return out;
  }, [acc, posts, kpi, expenses, from, to, fromYm, toYm, periodLabel, range, concl, metricLabels]);

  const shown = slides.filter((s) => !off[s.id]);

  const writeAi = async () => {
    setAiBusy(true);
    try {
      const facts = slides.filter((s) => s.kind !== 'cover' && s.kind !== 'text').map((s) => {
        if (s.kind === 'stats') return `${s.title}: ${s.stats.map((x) => `${x.l} ${x.v}`).join(', ')}${s.note ? ` (${s.note})` : ''}`;
        if (s.kind === 'table') return `${s.title}: ${s.rows.slice(0, 8).map((r) => r.join(' / ')).join('; ')}`;
        if (s.kind === 'images') return `${s.title}: ${s.images.length} contenuti visivi`;
        return '';
      }).join('\n');
      const out = await callAi({
        system: 'Sei il responsabile marketing di Strategico. Scrivi in italiano, tono professionale e chiaro, per il cliente.',
        prompt: `Scrivi le conclusioni (max 120 parole, 3-4 frasi) del report marketing di "${acc.name}" per il periodo ${periodLabel}: cosa è andato bene, cosa migliorare, prossimi obiettivi. Dati:\n${facts}`,
        maxTokens: 400,
      });
      setConcl(out.trim());
    } catch { setConcl((c) => c || 'Scrivi qui le conclusioni (AI non disponibile).'); }
    setAiBusy(false);
  };

  const exportPptx = async () => {
    setExporting(true);
    try {
      const mod = await import('pptxgenjs');
      const PptxGenJS = (mod as any).default || (mod as any);
      const pptx = new PptxGenJS();
      pptx.defineLayout({ name: 'A16x9', width: 10, height: 5.625 });
      pptx.layout = 'A16x9';
      pptx.author = 'Strategico';
      pptx.title = `${acc.name} — Report marketing`;
      const DARK = '161616', GRAY = '8A8A8A';
      shown.forEach((s) => {
        const sl = pptx.addSlide();
        if (s.kind === 'cover') {
          sl.background = { color: DARK };
          sl.addText(s.title, { x: 0.6, y: 1.9, w: 8.8, h: 1.2, fontSize: 40, bold: true, color: 'FFFFFF', fontFace: 'Arial' });
          sl.addText(s.subtitle, { x: 0.6, y: 3.1, w: 8.8, h: 0.6, fontSize: 16, color: 'C9C9C9', fontFace: 'Arial' });
          sl.addText('Strategico · Aulico', { x: 0.6, y: 5.0, w: 8.8, h: 0.4, fontSize: 11, color: GRAY });
          return;
        }
        sl.background = { color: 'FFFFFF' };
        sl.addText(s.title, { x: 0.6, y: 0.35, w: 8.8, h: 0.7, fontSize: 24, bold: true, color: DARK, fontFace: 'Arial' });
        sl.addShape('rect', { x: 0.6, y: 1.05, w: 1.2, h: 0.05, fill: { color: DARK } });
        if (s.kind === 'stats') {
          const n = s.stats.length; const w = (8.8 - (n - 1) * 0.2) / n;
          s.stats.forEach((st, i) => {
            const x = 0.6 + i * (w + 0.2);
            sl.addShape('roundRect', { x, y: 1.5, w, h: 1.6, fill: { color: 'F5F5F3' }, line: { color: 'E2E2E2' }, rectRadius: 0.1 });
            sl.addText(st.v, { x, y: 1.65, w, h: 0.8, fontSize: 26, bold: true, color: DARK, align: 'center', fontFace: 'Arial' });
            sl.addText(st.l, { x, y: 2.45, w, h: 0.5, fontSize: 11, color: '555555', align: 'center', fontFace: 'Arial' });
          });
          if (s.note) sl.addText(s.note, { x: 0.6, y: 3.5, w: 8.8, h: 0.5, fontSize: 12, color: '555555', fontFace: 'Arial' });
        } else if (s.kind === 'table') {
          const rows = [s.head.map((h) => ({ text: h, options: { bold: true, color: 'FFFFFF', fill: { color: DARK } } })), ...s.rows.map((r) => r.map((c) => ({ text: c })))];
          sl.addTable(rows, { x: 0.6, y: 1.4, w: 8.8, fontSize: 11, fontFace: 'Arial', color: '333333', border: { type: 'solid', color: 'E2E2E2', pt: 0.5 }, autoPage: false });
          if (s.note) sl.addText(s.note, { x: 0.6, y: 5.0, w: 8.8, h: 0.4, fontSize: 11, color: '555555', fontFace: 'Arial' });
        } else if (s.kind === 'images') {
          const imgs = s.images.slice(0, 8); const cols = 4; const cw = (8.8 - 3 * 0.15) / cols; const ch = 1.6;
          imgs.forEach((im, i) => {
            const x = 0.6 + (i % cols) * (cw + 0.15); const y = 1.35 + Math.floor(i / cols) * (ch + 0.45);
            try {
              if (im.src.startsWith('data:')) sl.addImage({ data: im.src.slice(5), x, y, w: cw, h: ch, sizing: { type: 'cover', w: cw, h: ch } });
              else sl.addImage({ path: im.src, x, y, w: cw, h: ch, sizing: { type: 'cover', w: cw, h: ch } });
            } catch { /* immagine non caricabile */ }
            sl.addText(im.caption, { x, y: y + ch + 0.02, w: cw, h: 0.35, fontSize: 8, color: '555555', fontFace: 'Arial' });
          });
        } else if (s.kind === 'text') {
          sl.addText(s.body || '—', { x: 0.6, y: 1.4, w: 8.8, h: 3.6, fontSize: 15, color: '333333', fontFace: 'Arial', valign: 'top' });
        }
        sl.addText(`${acc.name} · ${periodLabel}`, { x: 0.6, y: 5.15, w: 8.8, h: 0.35, fontSize: 9, color: GRAY });
      });
      const safe = `Report ${acc.name} ${periodLabel}`.replace(/[^\w\- ]+/g, '').trim();
      await pptx.writeFile({ fileName: `${safe || 'Report marketing'}.pptx` });
    } catch (e) { console.error(e); alert('Export PowerPoint non riuscito.'); }
    setExporting(false);
  };

  return createPortal(
    <div className="fixed inset-0 z-[210] bg-[#F5F5F3] overflow-y-auto">
      <style>{`@media print { @page { size: A4 landscape; margin: 0; } body * { visibility: hidden; } .mkt-pres, .mkt-pres * { visibility: visible; } .mkt-pres { position: absolute; left: 0; top: 0; width: 100%; } .mkt-slide { page-break-after: always; break-after: page; box-shadow: none !important; border: none !important; border-radius: 0 !important; width: 100% !important; max-width: none !important; } .no-print { display: none !important; } }`}</style>
      <div className="max-w-[1000px] mx-auto p-4 sm:p-6 flex flex-col gap-4">
        <div className="no-print flex items-center justify-between gap-3 flex-wrap sticky top-0 bg-[#F5F5F3] py-2 z-10">
          <div className="min-w-0">
            <h2 className="text-[20px] font-black tracking-tight text-[#161616] inline-flex items-center gap-2"><Presentation className="w-5 h-5" /> Presentazione · {acc.name}</h2>
            <p className="text-[12px] text-[#6b6b6b] font-semibold">Si compone da sola con i dati dell'account. Togli le slide che non servono e scrivi le conclusioni.</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="pillbar inline-flex items-center bg-[#f0f0f0] border border-[#e2e2e2] p-[3px] rounded-full gap-[2px]">
              {([['1', 'Mese'], ['3', '3 mesi'], ['6', '6 mesi'], ['12', 'Anno']] as const).map(([id, l]) => (
                <button key={id} onClick={() => setRange(id)} className={`text-[11.5px] font-bold px-3 py-1.5 rounded-full cursor-pointer border-none ${range === id ? 'bg-[#161616] text-white' : 'text-[#8a8a8a] bg-transparent hover:text-[#161616]'}`}>{l}</button>
              ))}
            </div>
            <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#e2e2e2] hover:border-[#161616] text-[#161616] text-[12.5px] font-bold cursor-pointer"><Printer className="w-4 h-4" /> Stampa / PDF</button>
            <button onClick={exportPptx} disabled={exporting} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none disabled:opacity-50">{exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} PowerPoint</button>
            <button onClick={onClose} className="w-9 h-9 rounded-xl border border-[#e2e2e2] bg-white hover:bg-[#f5f5f3] flex items-center justify-center cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
        </div>

        <div className="no-print flex flex-wrap gap-1.5">
          {slides.map((s) => (
            <button key={s.id} onClick={() => setOff((o) => ({ ...o, [s.id]: !o[s.id] }))} className={`text-[11.5px] font-bold px-2.5 py-1 rounded-full border cursor-pointer ${off[s.id] ? 'bg-white text-[#a0a0a0] border-[#e2e2e2] line-through' : 'bg-[#161616] text-white border-[#161616]'}`}>{s.title}</button>
          ))}
        </div>

        <div className="no-print bg-white border border-[#e2e2e2] rounded-[18px] p-3.5 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#767676]">Conclusioni</span>
            <button onClick={writeAi} disabled={aiBusy} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#e2e2e2] hover:border-black text-[#161616] text-[11.5px] font-bold cursor-pointer disabled:opacity-50">{aiBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />} Scrivile con l'AI</button>
          </div>
          <textarea rows={3} value={concl} onChange={(e) => setConcl(e.target.value)} placeholder="Cosa è andato bene, cosa migliorare, prossimi obiettivi…" className="w-full px-3 py-2 rounded-lg border border-[#e2e2e2] text-[13px] outline-none focus:border-[#161616] resize-none" />
        </div>

        <div className="mkt-pres flex flex-col gap-4">
          {shown.map((s) => <SlideView key={s.id} s={s} footer={`${acc.name} · ${periodLabel}`} />)}
        </div>
      </div>
    </div>,
    document.body,
  );
};

const SlideView: React.FC<{ s: Slide; footer: string }> = ({ s, footer }) => {
  if (s.kind === 'cover') {
    return (
      <div className="mkt-slide aspect-[16/9] w-full rounded-[18px] bg-[#161616] text-white p-[6%] flex flex-col justify-center relative overflow-hidden shadow-sm">
        <p className="text-[clamp(26px,5vw,48px)] font-black tracking-tight leading-tight">{s.title}</p>
        <p className="text-[clamp(13px,2vw,20px)] text-[#c9c9c9] mt-2">{s.subtitle}</p>
        <p className="absolute bottom-[5%] left-[6%] text-[12px] text-[#8a8a8a]">Strategico · Aulico</p>
      </div>
    );
  }
  return (
    <div className="mkt-slide aspect-[16/9] w-full rounded-[18px] bg-white border border-[#e2e2e2] p-[5%] flex flex-col relative overflow-hidden shadow-sm">
      <p className="text-[clamp(18px,3vw,28px)] font-black tracking-tight text-[#161616]">{s.title}</p>
      <span className="block w-16 h-1 bg-[#161616] mt-1.5 mb-4" />
      <div className="flex-1 min-h-0 overflow-hidden">
        {s.kind === 'stats' && (
          <>
            <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${s.stats.length}, minmax(0, 1fr))` }}>
              {s.stats.map((x) => (
                <div key={x.l} className="rounded-[14px] bg-[#f5f5f3] border border-[#e2e2e2] p-3 text-center">
                  <p className="text-[clamp(18px,3vw,30px)] font-black text-[#161616] leading-none">{x.v}</p>
                  <p className="text-[11.5px] text-[#555] font-semibold mt-1.5">{x.l}</p>
                </div>
              ))}
            </div>
            {s.note && <p className="text-[13px] text-[#555] mt-4">{s.note}</p>}
          </>
        )}
        {s.kind === 'table' && (
          <>
            <table className="w-full text-[12px] border-collapse">
              <thead><tr>{s.head.map((h, i) => <th key={i} className="text-left bg-[#161616] text-white font-bold px-2 py-1.5 capitalize">{h}</th>)}</tr></thead>
              <tbody>{s.rows.slice(0, 12).map((r, i) => <tr key={i} className={i % 2 ? 'bg-[#fafaf8]' : ''}>{r.map((c, j) => <td key={j} className="px-2 py-1.5 border-b border-[#eee] text-[#333]">{c}</td>)}</tr>)}</tbody>
            </table>
            {s.note && <p className="text-[12.5px] text-[#555] mt-3">{s.note}</p>}
          </>
        )}
        {s.kind === 'images' && (
          <>
            <div className="grid grid-cols-4 gap-2.5">
              {s.images.map((im, i) => (
                <div key={i} className="min-w-0">
                  <img src={im.src} alt="" className="w-full aspect-[4/3] object-cover rounded-lg bg-[#f0f0f0]" />
                  <p className="text-[10.5px] text-[#555] truncate mt-0.5">{im.caption}</p>
                </div>
              ))}
            </div>
            {s.note && <p className="text-[12px] text-[#555] mt-2">{s.note}</p>}
          </>
        )}
        {s.kind === 'text' && <p className="text-[clamp(13px,1.8vw,17px)] text-[#333] whitespace-pre-wrap leading-relaxed">{s.body || '—'}</p>}
      </div>
      <p className="absolute bottom-[4%] left-[5%] text-[10.5px] text-[#8a8a8a]">{footer}</p>
    </div>
  );
};

export default MktPresentazione;
