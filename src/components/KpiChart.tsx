/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Grafico KPI MISTO (barre + linee + puntini) per confrontare fino a 3 voci a scelta, ognuna con la
 * SUA scala reale: la 1ª sull'asse sinistro, la 2ª sull'asse destro, la 3ª con scala propria
 * (valori nel riquadro). Tutto in SVG puro → "Esporta PNG" per le presentazioni.
 */
import React from 'react';
import { Download } from 'lucide-react';

export type KpiSeriesMode = 'barre' | 'linea' | 'puntini';
export interface KpiSeries { id: string; label: string; color: string; mode: KpiSeriesMode; vals: (number | null)[] }

const W = 900, H = 320, PL = 58, PR = 58, PT = 18, PB = 30;
const PW = W - PL - PR, PH = H - PT - PB;

const niceMax = (v: number) => {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
};
const kfmt = (v: number) => (Math.abs(v) >= 10000 ? `${Math.round(v / 1000)}k` : Number.isInteger(v) ? v.toLocaleString('it-IT') : v.toLocaleString('it-IT', { maximumFractionDigits: 1 }));

export const KpiChart: React.FC<{ series: KpiSeries[]; labels: string[]; title: string; fileName: string }> = ({ series, labels, title, fileName }) => {
  const svgRef = React.useRef<SVGSVGElement>(null);
  const [hover, setHover] = React.useState<number | null>(null);
  const n = labels.length;
  const slot = PW / n;
  const xc = (i: number) => PL + (i + 0.5) * slot;
  const scales = series.map((s) => niceMax(Math.max(0, ...s.vals.map((v) => v ?? 0))));
  const y = (v: number, si: number) => PT + PH - (v / scales[si]) * PH;
  const bars = series.map((s, i) => ({ s, i })).filter((x) => x.s.mode === 'barre');
  const bw = Math.min(26, (slot * 0.7) / Math.max(1, bars.length));

  const onMove = (e: React.MouseEvent) => {
    const el = svgRef.current; if (!el) return;
    const r = el.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * W;
    const i = Math.floor((sx - PL) / slot);
    setHover(i >= 0 && i < n ? i : null);
  };

  const exportPng = () => {
    const el = svgRef.current; if (!el) return;
    const clone = el.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.querySelectorAll('[data-hover]').forEach((x) => x.remove());
    const legendH = 26 * Math.ceil(series.length / 3) + 40;
    const xml = new XMLSerializer().serializeToString(clone);
    const img = new Image();
    img.onload = () => {
      const k = 2;
      const c = document.createElement('canvas');
      c.width = W * k; c.height = (H + legendH) * k;
      const ctx = c.getContext('2d'); if (!ctx) return;
      ctx.scale(k, k);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H + legendH);
      ctx.fillStyle = '#161616'; ctx.font = 'bold 16px Arial'; ctx.fillText(title, PL, 24);
      ctx.drawImage(img, 0, 34, W, H);
      ctx.font = '13px Arial';
      series.forEach((s, i) => {
        const lx = PL + (i % 3) * 270, ly = H + 50 + Math.floor(i / 3) * 26;
        ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(lx + 5, ly - 4, 5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#333333'; ctx.fillText(`${s.label} (${s.mode}${i === 0 ? ', asse sx' : i === 1 ? ', asse dx' : ''})`, lx + 16, ly);
      });
      const a = document.createElement('a');
      a.href = c.toDataURL('image/png'); a.download = `${fileName}.png`;
      document.body.appendChild(a); a.click(); a.remove();
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  };

  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none" onMouseMove={onMove} onMouseLeave={() => setHover(null)} style={{ fontFamily: 'Arial, sans-serif' }}>
          {/* griglia + assi */}
          {ticks.map((t) => <line key={t} x1={PL} x2={W - PR} y1={PT + PH - t * PH} y2={PT + PH - t * PH} stroke="#eeeeee" strokeWidth={1} />)}
          {series[0] && ticks.map((t) => <text key={`l${t}`} x={PL - 8} y={PT + PH - t * PH + 4} textAnchor="end" fontSize="11" fill={series[0].color} fontWeight="700">{kfmt(scales[0] * t)}</text>)}
          {series[1] && ticks.map((t) => <text key={`r${t}`} x={W - PR + 8} y={PT + PH - t * PH + 4} textAnchor="start" fontSize="11" fill={series[1].color} fontWeight="700">{kfmt(scales[1] * t)}</text>)}
          {labels.map((l, i) => <text key={l + i} x={xc(i)} y={H - 10} textAnchor="middle" fontSize="11" fill={hover === i ? '#161616' : '#8f8f8f'} fontWeight="700">{l}</text>)}
          {hover != null && <rect data-hover="1" x={PL + hover * slot} y={PT} width={slot} height={PH} fill="#f5f5f3" />}
          {/* barre */}
          {bars.map(({ s, i: si }, bi) => s.vals.map((v, i) => v == null ? null : (
            <rect key={`${s.id}-${i}`} x={xc(i) - (bars.length * bw) / 2 + bi * bw} y={y(v, si)} width={bw - 2} height={Math.max(1, PT + PH - y(v, si))} rx={3} fill={s.color} opacity={0.85} />
          )))}
          {/* linee */}
          {series.map((s, si) => {
            if (s.mode !== 'linea') return null;
            let d = ''; let pen = false;
            s.vals.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${xc(i).toFixed(1)} ${y(v, si).toFixed(1)} `; pen = true; });
            return (
              <g key={s.id}>
                <path d={d.trim()} fill="none" stroke={s.color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
                {s.vals.map((v, i) => v == null ? null : <circle key={i} cx={xc(i)} cy={y(v, si)} r={3} fill="#fff" stroke={s.color} strokeWidth={2} />)}
              </g>
            );
          })}
          {/* puntini */}
          {series.map((s, si) => s.mode !== 'puntini' ? null : s.vals.map((v, i) => v == null ? null : (
            <circle key={`${s.id}-${i}`} cx={xc(i)} cy={y(v, si)} r={6} fill={s.color} stroke="#fff" strokeWidth={2} />
          )))}
          <line x1={PL} x2={W - PR} y1={PT + PH} y2={PT + PH} stroke="#cfcfcf" strokeWidth={1} />
        </svg>
        {hover != null && (
          <div className="absolute top-2 pointer-events-none bg-white border border-[#e2e2e2] rounded-[12px] shadow-lg px-3 py-2 text-[12px] min-w-[150px]" style={{ left: `calc(${((PL + (hover + 0.5) * slot) / W) * 100}% ${hover > n / 2 ? '- 170px' : '+ 14px'})` }}>
            <p className="font-extrabold text-[#161616] capitalize mb-1">{labels[hover]}</p>
            {series.map((s) => (
              <p key={s.id} className="flex items-center gap-1.5 text-[#555]"><span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: s.color }} />{s.label}: <b className="text-[#161616]">{s.vals[hover] == null ? '—' : kfmt(s.vals[hover] as number)}</b></p>
            ))}
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-[11.5px] text-[#767676]">
          {series[0] ? <>Asse sinistro: <b style={{ color: series[0].color }}>{series[0].label}</b></> : null}
          {series[1] ? <> · asse destro: <b style={{ color: series[1].color }}>{series[1].label}</b></> : null}
          {series[2] ? <> · {series[2].label} ha la sua scala (vedi i valori passando col mouse)</> : null}
        </p>
        <button onClick={exportPng} disabled={!series.length} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#e2e2e2] hover:border-[#161616] text-[#161616] text-[12px] font-bold cursor-pointer disabled:opacity-40"><Download className="w-3.5 h-3.5" /> Esporta PNG</button>
      </div>
    </div>
  );
};

export default KpiChart;
