/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * KPI in stile strumenti di analisi professionali:
 *  - KpiScorecards: una scheda per metrica (valore del mese, variazione vs mese precedente, mini-grafico
 *    dell'anno). Clic = la metrica va nel grafico principale.
 *  - KpiChart: grafico principale in SVG (barre o linea), con anno precedente in trasparenza, linea della
 *    media e, se scelta, una seconda voce sull'asse destro. "Esporta PNG" per le presentazioni.
 */
import React from 'react';
import { Download, TrendingUp, TrendingDown, Minus, Plus, Check } from 'lucide-react';

export type KpiSeriesMode = 'barre' | 'linea' | 'puntini';
export interface KpiSeries {
  id: string; label: string; color: string; mode: KpiSeriesMode; vals: (number | null)[];
  /** Serie con lo stesso gruppo condividono la scala (es. anno precedente con l'anno corrente). */
  scaleGroup?: string;
  faded?: boolean;
}

const W = 900, H = 320, PL = 58, PR = 58, PT = 18, PB = 30;
const PW = W - PL - PR, PH = H - PT - PB;

const niceMax = (v: number) => {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
};
export const kfmt = (v: number) => (Math.abs(v) >= 100000 ? `${Math.round(v / 1000).toLocaleString('it-IT')}k` : Number.isInteger(v) ? v.toLocaleString('it-IT') : v.toLocaleString('it-IT', { maximumFractionDigits: 1 }));

// ============================================================================ Schede
export interface KpiCardData { key: string; label: string; value: number | null; prev: number | null; spark: (number | null)[]; unit?: string }

/** Colori delle voci aggiunte al grafico (la principale è nera). */
export const EXTRA_COLORS = ['#4338ca', '#059669', '#b45309', '#e11d48'];

export const KpiScorecards: React.FC<{ cards: KpiCardData[]; selected: string; prevLabel: string; onSelect: (key: string) => void; extra?: string[]; onToggleExtra?: (key: string) => void }> = ({ cards, selected, prevLabel, onSelect, extra = [], onToggleExtra }) => (
  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
    {cards.map((c) => {
      const delta = c.value != null && c.prev != null ? c.value - c.prev : null;
      const pct = delta != null && c.prev ? (delta / Math.abs(c.prev)) * 100 : null;
      const up = delta != null && delta > 0, down = delta != null && delta < 0;
      const mx = Math.max(1, ...c.spark.map((v) => v ?? 0));
      const on = c.key === selected;
      const xi = extra.indexOf(c.key);
      const xc = xi >= 0 ? EXTRA_COLORS[xi % EXTRA_COLORS.length] : null;
      return (
        <div key={c.key} role="button" onClick={() => onSelect(c.key)} className={`relative text-left bg-white rounded-[16px] p-3 cursor-pointer transition-all flex flex-col gap-1.5 min-w-0 ${on ? 'border-2 border-[#161616] shadow-md' : xc ? 'border-2 shadow-sm' : 'border border-[#e2e2e2] hover:border-[#c0c0c0] shadow-sm'}`} style={xc && !on ? { borderColor: xc } : undefined}>
          <span className="text-[11px] font-bold text-[#767676] truncate pr-6">{c.label}</span>
          {onToggleExtra && !on && (
            <button onClick={(e) => { e.stopPropagation(); onToggleExtra(c.key); }} title={xc ? 'Togli dal grafico' : 'Aggiungi al grafico insieme alla voce principale'} className="absolute top-2 right-2 w-6 h-6 rounded-full flex items-center justify-center cursor-pointer border-none" style={{ background: xc || '#f1f1ef', color: xc ? '#fff' : '#555' }}>
              {xc ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            </button>
          )}
          <span className="text-[22px] font-black text-[#161616] leading-none">{c.value == null ? '—' : `${kfmt(c.value)}${c.unit || ''}`}</span>
          <span className={`inline-flex items-center gap-1 text-[11px] font-extrabold ${up ? 'text-emerald-600' : down ? 'text-rose-500' : 'text-[#a0a0a0]'}`}>
            {up ? <TrendingUp className="w-3.5 h-3.5" /> : down ? <TrendingDown className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
            {delta == null ? `n.d. vs ${prevLabel}` : `${pct != null ? `${pct > 0 ? '+' : ''}${pct.toFixed(0)}%` : `${delta > 0 ? '+' : ''}${kfmt(delta)}`} vs ${prevLabel}`}
          </span>
          <svg viewBox="0 0 120 28" className="w-full h-7" preserveAspectRatio="none">
            {c.spark.map((v, i) => v == null ? null : (
              <rect key={i} x={i * 10 + 1.5} y={28 - Math.max(1.5, (v / mx) * 26)} width={7} height={Math.max(1.5, (v / mx) * 26)} rx={1.5} fill={on ? '#161616' : xc || '#c9c9c9'} />
            ))}
          </svg>
        </div>
      );
    })}
  </div>
);

// ============================================================================ Tutti i grafici
/** Piccoli multipli: un grafico per metrica, ognuno con la sua scala. Clic = apri da solo. */
export const KpiSmallMultiples: React.FC<{ cards: KpiCardData[]; labels: string[]; focusIdx?: number | null; onOpen: (key: string) => void }> = ({ cards, labels, focusIdx, onOpen }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
    {cards.map((c) => {
      const mx = niceMax(Math.max(0, ...c.spark.map((v) => v ?? 0)));
      const vals = c.spark.filter((v): v is number => v != null);
      const w = 300, h = 120, pl = 34, pb = 16, pw = w - pl - 4, ph = h - pb - 6, sl = pw / labels.length;
      return (
        <button key={c.key} onClick={() => onOpen(c.key)} className="text-left bg-white border border-[#e2e2e2] rounded-[16px] p-3 cursor-pointer hover:border-[#161616] hover:shadow-md transition-all flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[12.5px] font-extrabold text-[#161616] truncate">{c.label}</span>
            <span className="text-[16px] font-black text-[#161616]">{c.value == null ? '—' : `${kfmt(c.value)}${c.unit || ''}`}</span>
          </div>
          <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto" style={{ fontFamily: 'Arial, sans-serif' }}>
            {[0, 0.5, 1].map((t) => <g key={t}><line x1={pl} x2={w - 4} y1={6 + ph - t * ph} y2={6 + ph - t * ph} stroke="#f0f0f0" /><text x={pl - 4} y={6 + ph - t * ph + 3} textAnchor="end" fontSize="9" fill="#a0a0a0">{kfmt(mx * t)}</text></g>)}
            {c.spark.map((v, i) => v == null ? null : <rect key={i} x={pl + i * sl + sl * 0.18} y={6 + ph - (v / mx) * ph} width={sl * 0.64} height={Math.max(1, (v / mx) * ph)} rx={2} fill={i === focusIdx ? '#161616' : '#9a9a9a'} />)}
            {labels.map((l, i) => i % 2 === 0 ? <text key={i} x={pl + (i + 0.5) * sl} y={h - 3} textAnchor="middle" fontSize="9" fill="#a0a0a0">{l}</text> : null)}
          </svg>
          <span className="text-[11px] text-[#8f8f8f] font-semibold">{vals.length ? `media ${kfmt(Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10)} · max ${kfmt(Math.max(...vals))}` : 'nessun dato'}</span>
        </button>
      );
    })}
  </div>
);

// ============================================================================ Grafico principale
export const KpiChart: React.FC<{
  series: KpiSeries[]; labels: string[]; title: string; fileName: string;
  /** Linea tratteggiata della media della prima serie. */
  showAvg?: boolean;
  /** Indice del mese evidenziato (es. mese selezionato). */
  focus?: number | null;
  onFocus?: (i: number) => void;
}> = ({ series, labels, title, fileName, showAvg, focus, onFocus }) => {
  const svgRef = React.useRef<SVGSVGElement>(null);
  const [hover, setHover] = React.useState<number | null>(null);
  const n = labels.length;
  const slot = PW / n;
  const xc = (i: number) => PL + (i + 0.5) * slot;
  // scale per gruppo
  const groupOf = (s: KpiSeries) => s.scaleGroup || s.id;
  const groupMax: Record<string, number> = {};
  series.forEach((s) => { const g = groupOf(s); groupMax[g] = Math.max(groupMax[g] || 0, ...s.vals.map((v) => v ?? 0)); });
  const scale: Record<string, number> = Object.fromEntries(Object.entries(groupMax).map(([g, m]) => [g, niceMax(m)]));
  const leftG = series[0] ? groupOf(series[0]) : '';
  const rightS = series.find((s) => groupOf(s) !== leftG && !s.faded);
  const rightG = rightS ? groupOf(rightS) : '';
  const y = (v: number, s: KpiSeries) => PT + PH - (v / (scale[groupOf(s)] || 1)) * PH;
  const bars = series.filter((s) => s.mode === 'barre');
  const bw = Math.min(30, (slot * 0.72) / Math.max(1, bars.length));
  const main = series[0];
  const avgVals = main ? main.vals.filter((v): v is number => v != null) : [];
  const avg = avgVals.length ? avgVals.reduce((a, b) => a + b, 0) / avgVals.length : null;

  const onMove = (e: React.MouseEvent) => {
    const el = svgRef.current; if (!el) return;
    const r = el.getBoundingClientRect();
    const i = Math.floor((((e.clientX - r.left) / r.width) * W - PL) / slot);
    setHover(i >= 0 && i < n ? i : null);
  };
  const exportPng = () => {
    const el = svgRef.current; if (!el) return;
    const clone = el.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.querySelectorAll('[data-hover]').forEach((x) => x.remove());
    const xml = new XMLSerializer().serializeToString(clone);
    const img = new Image();
    img.onload = () => {
      const k = 2, extra = 80;
      const c = document.createElement('canvas');
      c.width = W * k; c.height = (H + extra) * k;
      const ctx = c.getContext('2d'); if (!ctx) return;
      ctx.scale(k, k);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H + extra);
      ctx.fillStyle = '#161616'; ctx.font = 'bold 16px Arial'; ctx.fillText(title, PL, 24);
      ctx.drawImage(img, 0, 34, W, H);
      ctx.font = '12px Arial';
      series.forEach((s, i) => {
        const lx = PL + i * 260, ly = H + 62;
        ctx.globalAlpha = s.faded ? 0.4 : 1; ctx.fillStyle = s.color; ctx.fillRect(lx, ly - 9, 10, 10); ctx.globalAlpha = 1;
        ctx.fillStyle = '#333333'; ctx.fillText(s.label, lx + 16, ly);
      });
      const a = document.createElement('a');
      a.href = c.toDataURL('image/png'); a.download = `${fileName}.png`;
      document.body.appendChild(a); a.click(); a.remove();
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  };

  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const hi = hover ?? focus ?? null;
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none cursor-pointer" onMouseMove={onMove} onMouseLeave={() => setHover(null)} onClick={() => hover != null && onFocus?.(hover)} style={{ fontFamily: 'Arial, sans-serif' }}>
          {ticks.map((t) => <line key={t} x1={PL} x2={W - PR} y1={PT + PH - t * PH} y2={PT + PH - t * PH} stroke="#eeeeee" strokeWidth={1} />)}
          {leftG && ticks.map((t) => <text key={`l${t}`} x={PL - 8} y={PT + PH - t * PH + 4} textAnchor="end" fontSize="11" fill="#8f8f8f" fontWeight="700">{kfmt(scale[leftG] * t)}</text>)}
          {rightS && ticks.map((t) => <text key={`r${t}`} x={W - PR + 8} y={PT + PH - t * PH + 4} textAnchor="start" fontSize="11" fill={rightS.color} fontWeight="700">{kfmt(scale[rightG] * t)}</text>)}
          {focus != null && <rect x={PL + focus * slot} y={PT} width={slot} height={PH} fill="#f1f0ec" />}
          {hover != null && hover !== focus && <rect data-hover="1" x={PL + hover * slot} y={PT} width={slot} height={PH} fill="#f7f6f4" />}
          {labels.map((l, i) => <text key={l + i} x={xc(i)} y={H - 10} textAnchor="middle" fontSize="11" fill={hi === i ? '#161616' : '#8f8f8f'} fontWeight="700">{l}</text>)}
          {bars.map((s, bi) => s.vals.map((v, i) => v == null ? null : (
            <rect key={`${s.id}-${i}`} x={xc(i) - (bars.length * bw) / 2 + bi * bw + 1} y={y(v, s)} width={bw - 2} height={Math.max(1, PT + PH - y(v, s))} rx={3} fill={s.color} opacity={s.faded ? 0.25 : i === focus ? 1 : 0.85} />
          )))}
          {series.map((s) => {
            if (s.mode !== 'linea') return null;
            let d = ''; let pen = false;
            s.vals.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${xc(i).toFixed(1)} ${y(v, s).toFixed(1)} `; pen = true; });
            return (
              <g key={s.id} opacity={s.faded ? 0.35 : 1}>
                <path d={d.trim()} fill="none" stroke={s.color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
                {s.vals.map((v, i) => v == null ? null : <circle key={i} cx={xc(i)} cy={y(v, s)} r={i === hi ? 5 : 3} fill="#fff" stroke={s.color} strokeWidth={2} />)}
              </g>
            );
          })}
          {series.map((s) => s.mode !== 'puntini' ? null : s.vals.map((v, i) => v == null ? null : (
            <circle key={`${s.id}-${i}`} cx={xc(i)} cy={y(v, s)} r={6} fill={s.color} stroke="#fff" strokeWidth={2} opacity={s.faded ? 0.4 : 1} />
          )))}
          {showAvg && avg != null && main && (
            <g>
              <line x1={PL} x2={W - PR} y1={y(avg, main)} y2={y(avg, main)} stroke="#b45309" strokeWidth={1.5} strokeDasharray="6 5" />
              <text x={W - PR - 4} y={y(avg, main) - 5} textAnchor="end" fontSize="11" fill="#b45309" fontWeight="700">media {kfmt(Math.round(avg * 10) / 10)}</text>
            </g>
          )}
          <line x1={PL} x2={W - PR} y1={PT + PH} y2={PT + PH} stroke="#cfcfcf" strokeWidth={1} />
        </svg>
        {hover != null && (
          <div className="absolute top-2 pointer-events-none bg-white border border-[#e2e2e2] rounded-[12px] shadow-lg px-3 py-2 text-[12px] min-w-[160px]" style={{ left: `calc(${((PL + (hover + 0.5) * slot) / W) * 100}% ${hover > n / 2 ? '- 180px' : '+ 14px'})` }}>
            <p className="font-extrabold text-[#161616] capitalize mb-1">{labels[hover]}</p>
            {series.map((s) => (
              <p key={s.id} className="flex items-center gap-1.5 text-[#555]"><span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: s.color, opacity: s.faded ? 0.4 : 1 }} />{s.label}: <b className="text-[#161616]">{s.vals[hover] == null ? '—' : kfmt(s.vals[hover] as number)}</b></p>
            ))}
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-3 flex-wrap">
          {series.map((s) => (
            <span key={s.id} className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#555]"><span className="w-3 h-3 rounded-sm" style={{ background: s.color, opacity: s.faded ? 0.35 : 1 }} />{s.label}{s === rightS ? ' (asse destro)' : ''}</span>
          ))}
          {showAvg && avg != null && <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#b45309]"><span className="w-4 border-t-2 border-dashed border-[#b45309]" />media</span>}
        </div>
        <button onClick={exportPng} disabled={!series.length} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#e2e2e2] hover:border-[#161616] text-[#161616] text-[12px] font-bold cursor-pointer disabled:opacity-40"><Download className="w-3.5 h-3.5" /> Esporta PNG</button>
      </div>
    </div>
  );
};

export default KpiChart;
