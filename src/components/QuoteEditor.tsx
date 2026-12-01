/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * QuoteEditor — editor modale di un preventivo/parcella (nodo quotes).
 * Riusato da QuotesView (sezione Preventivi dentro Finanze) e dalla
 * "Contabilità di commessa" nel fascicolo progetto (ProjectsView).
 * IVA e Cassa previdenziale sono spuntabili; gli importi delle righe e del
 * piano pagamenti restano IMPONIBILI (IVA/cassa si applicano sul documento).
 */
import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Quote, QuoteLine, QuoteMacro, PaymentMilestone, ClientRecord, Project, PriceItem } from '../types';
import { eur } from '../utils';
import { quoteTotals, quoteValue, VAT_PCT_DEFAULT, CASSA_PCT_DEFAULT } from '../finance';
import { MANSIONI } from '../constants';
import { Modal } from './Modal';
import { MKT_FASCIA, MKT_DIMENSIONE, mktIncidenza, mktPrice, mktDefaultPriceList, type MktFascia, type MktDimensione } from '../mktListino';

export const MACRO_LABEL: Record<QuoteMacro, string> = {
  progettazione: 'Progettazione', consulenza: 'Consulenza', opere_edili: 'Opere edili',
  impiantistica: 'Impiantistica', materiali: 'Materiali', altro: 'Altro'
};

const newId = (p: string) => `${p}-${Date.now()}-${Math.floor(Math.random() * 900)}`;
const num = (v: any) => Number(String(v).replace(',', '.')) || 0;

/** Bozza vuota di preventivo/parcella (riusata da QuotesView e ProjectsView). */
export const emptyQuoteDraft = (
  division: Quote['division'] = 'studio',
  project?: Project | null,
  docKind: 'preventivo' | 'parcella' = 'preventivo'
): Quote => ({
  id: newId('qt'), number: '', docKind, clientRecordId: null,
  clientName: project?.client || '', projectId: project?.id || null,
  division: (project?.division as Quote['division']) || division,
  status: 'elaborato', lines: [], total: 0,
  vatEnabled: true, vatPct: VAT_PCT_DEFAULT, cassaEnabled: false, cassaPct: CASSA_PCT_DEFAULT,
  paymentPlan: [], validUntil: null, notes: null, createdAt: Date.now()
});

interface QuoteEditorProps {
  initial: Quote;
  isNew: boolean;
  clients: Record<string, ClientRecord>;
  projects: Project[];
  /** Listino voci riusabili (per comporre rapidamente il preventivo). */
  priceList?: PriceItem[];
  /** Se valorizzato (fascicolo progetto): progetto e divisione bloccati. */
  lockProject?: Project | null;
  /** Elenco mansioni suggerite (MANSIONI + funzioni reali del team). Per il campo "Mansione" per riga. */
  mansioni?: string[];
  /** Se presente: su ogni riga nuova compare "Salva nel listino" (la voce entra nel listino della società). */
  onAddPriceItem?: (it: PriceItem) => void;
  /** Sezione del listino (es. 'marketing'): si vedono SOLO le sue voci. */
  priceArea?: string;
  onSave: (q: Quote) => void;
  onClose: () => void;
}

export const QuoteEditor: React.FC<QuoteEditorProps> = ({ initial, isNew, clients, projects, priceList = [], lockProject, mansioni, onAddPriceItem, priceArea, onSave, onClose }) => {
  const [savedToList, setSavedToList] = useState<Record<string, boolean>>({});
  const mansioniList = React.useMemo(() => Array.from(new Set([...(mansioni && mansioni.length ? mansioni : MANSIONI)])).filter(Boolean), [mansioni]);
  const isMkt = priceArea === 'marketing';
  const [draft, setDraft] = useState<Quote>(() => {
    const tier = initial.clientRecordId ? clients[initial.clientRecordId]?.tier : null;
    return {
      ...initial, lines: [...(initial.lines || [])], paymentPlan: [...(initial.paymentPlan || [])],
      ...(isMkt ? { mktFascia: initial.mktFascia || (tier as MktFascia) || 2, mktDimensione: initial.mktDimensione || 'media' } : {}),
    };
  });
  // Marketing: cambia fascia/dimensione → ricalcola le righe che vengono dal listino.
  const setFactors = (patch: { mktFascia?: MktFascia; mktDimensione?: MktDimensione }) => setDraft((d) => {
    const f = patch.mktFascia ?? (d.mktFascia as MktFascia);
    const dm = patch.mktDimensione ?? (d.mktDimensione as MktDimensione);
    return { ...d, ...patch, lines: (d.lines || []).map((l) => (l.listBase != null ? { ...l, unitPrice: mktPrice(l.listBase, f, dm), amount: num(l.qty) * mktPrice(l.listBase, f, dm) } : l)) };
  });

  const totals = quoteTotals(draft);
  const isParcella = draft.docKind === 'parcella';

  const save = () => {
    if (!draft.number.trim() || !draft.clientName.trim()) return;
    onSave({ ...draft, total: totals.imponibile });
    onClose();
  };

  // -- line ops --
  const addLine = () => setDraft((d) => ({ ...d, lines: [...(d.lines || []), { id: newId('ln'), macro: isMkt ? 'consulenza' : 'progettazione', desc: '', qty: 1, unitPrice: 0, amount: 0 }] }));
  // Listino della società del preventivo (voci senza division = condivise).
  // Con priceArea: solo il listino di quella sezione. Senza: listino della società (voci di sezione escluse).
  const myPriceList = priceArea
    ? priceList.filter((it) => it.area === priceArea)
    : priceList.filter((it) => !it.area && (!it.division || it.division === draft.division));
  // Aggiunge una riga pre-compilata da una voce di listino (porta anche la % valore immobile).
  // Voci tra cui scegliere: il listino della sezione; nel Marketing, se è ancora vuoto, il listino base di Strategico.
  const baseList = React.useMemo(() => (isMkt && !priceList.some((it) => it.area === 'marketing') ? mktDefaultPriceList() : []), [isMkt, priceList]);
  const pickList = myPriceList.length ? myPriceList : baseList;
  const [pickOpen, setPickOpen] = useState(false);
  const [pickQ, setPickQ] = useState('');
  const addFromPrice = (itemId: string) => {
    const it = pickList.find((p) => p.id === itemId);
    if (!it) return;
    setDraft((d) => {
      if (isMkt) {
        const p = mktPrice(it.unitPrice, d.mktFascia as MktFascia, d.mktDimensione as MktDimensione);
        return { ...d, lines: [...(d.lines || []), { id: newId('ln'), macro: it.macro, desc: it.label, qty: 1, unitPrice: p, amount: p, listBase: it.unitPrice, valuePct: null }] };
      }
      return { ...d, lines: [...(d.lines || []), { id: newId('ln'), macro: it.macro, desc: it.label + (it.unit ? ` (${it.unit})` : ''), qty: 1, unitPrice: it.unitPrice, amount: it.unitPrice, valuePct: it.valuePct ?? null }] };
    });
  };
  const updLine = (id: string, patch: Partial<QuoteLine>) => setDraft((d) => ({
    ...d, lines: (d.lines || []).map((l) => {
      if (l.id !== id) return l;
      const nl = { ...l, ...patch };
      if ('unitPrice' in patch) nl.listBase = null; // prezzo scritto a mano: non si ricalcola più
      nl.amount = num(nl.qty) * num(nl.unitPrice);
      return nl;
    })
  }));
  const delLine = (id: string) => setDraft((d) => ({ ...d, lines: (d.lines || []).filter((l) => l.id !== id) }));

  // -- payment plan ops --
  const addMilestone = () => setDraft((d) => ({ ...d, paymentPlan: [...(d.paymentPlan || []), { id: newId('ms'), label: 'Rata', percent: null, amount: 0, dueDate: null, status: 'da_emettere', invoiceId: null }] }));
  const updMilestone = (id: string, patch: Partial<PaymentMilestone>) => setDraft((d) => ({
    ...d, paymentPlan: (d.paymentPlan || []).map((m) => {
      if (m.id !== id) return m;
      const nm = { ...m, ...patch };
      if (patch.percent != null) nm.amount = Math.round(totals.imponibile * (num(patch.percent) / 100) * 100) / 100;
      return nm;
    })
  }));
  const delMilestone = (id: string) => setDraft((d) => ({ ...d, paymentPlan: (d.paymentPlan || []).filter((m) => m.id !== id) }));

  return (
    <Modal
      title={isNew ? (isParcella ? 'Nuova parcella' : 'Nuovo preventivo') : (isParcella ? 'Modifica parcella' : 'Modifica preventivo')}
      isOpen
      onClose={onClose}
      wide
      footer={
        <button onClick={save} disabled={!draft.number.trim() || !draft.clientName.trim()} className="btn bg-[#1b1b1b] text-white hover:bg-black font-semibold cursor-pointer disabled:opacity-40 justify-center">
          {isParcella ? 'Salva parcella' : 'Salva preventivo'}
        </button>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <L label="Tipo documento">
            <select value={draft.docKind || 'preventivo'} onChange={(e) => setDraft((d) => ({ ...d, docKind: e.target.value as any }))} className="qi font-bold">
              <option value="preventivo">Preventivo</option>
              <option value="parcella">Parcella / onorari</option>
            </select>
          </L>
          <L label="Numero *"><input value={draft.number} onChange={(e) => setDraft((d) => ({ ...d, number: e.target.value }))} placeholder={isParcella ? 'PAR-2026-001' : 'PRV-2026-001'} className="qi font-mono" /></L>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <L label="Cliente (rubrica)">
            <select value={draft.clientRecordId || ''} onChange={(e) => { const c = clients[e.target.value]; setDraft((d) => ({ ...d, clientRecordId: e.target.value || null, clientName: c ? c.name : d.clientName })); if (isMkt && c?.tier) setFactors({ mktFascia: c.tier as MktFascia }); }} className="qi">
              <option value="">— seleziona / digita sotto —</option>
              {Object.values(clients).sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </L>
          <L label="Nome cliente *"><input value={draft.clientName} onChange={(e) => setDraft((d) => ({ ...d, clientName: e.target.value }))} className="qi" /></L>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <L label="Divisione">
            <select value={draft.division} onChange={(e) => setDraft((d) => ({ ...d, division: e.target.value as any }))} disabled={!!lockProject} className="qi font-bold disabled:opacity-60">
              <option value="studio">Studio</option><option value="strategico">Strategico</option><option value="materico">Materico</option><option value="unico">Unico</option>
            </select>
          </L>
          <L label="Collega progetto">
            <select value={draft.projectId || ''} onChange={(e) => setDraft((d) => ({ ...d, projectId: e.target.value || null }))} disabled={!!lockProject} className="qi disabled:opacity-60">
              <option value="">— nessuno —</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </L>
          <L label="Validità (fino al)"><input type="date" value={draft.validUntil || ''} onChange={(e) => setDraft((d) => ({ ...d, validUntil: e.target.value || null }))} className="qi" /></L>
        </div>

        {isMkt && (
          <div className="border border-[#eee] rounded-2xl p-3 bg-[#fafafa]">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676]">Prezzi del listino</span>
              <span className="text-[12px] font-bold text-[#161616]">Incidenza × {mktIncidenza(draft.mktFascia as MktFascia, draft.mktDimensione as MktDimensione).toFixed(2).replace('.', ',')}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select value={draft.mktFascia || 2} onChange={(e) => setFactors({ mktFascia: Number(e.target.value) as MktFascia })} className="qi">
                {MKT_FASCIA.map((f) => <option key={f.id} value={f.id}>{f.label} (×{String(f.k).replace('.', ',')})</option>)}
              </select>
              <select value={draft.mktDimensione || 'media'} onChange={(e) => setFactors({ mktDimensione: e.target.value as MktDimensione })} className="qi">
                {MKT_DIMENSIONE.map((d) => <option key={d.id} value={d.id}>{d.label} (×{String(d.k).replace('.', ',')})</option>)}
              </select>
            </div>
            <p className="text-[11.5px] text-[#8f8f8f] mt-1.5">Le voci prese dal listino si ricalcolano da sole; se cambi a mano un prezzo, quella riga resta com'è. Lo sconto si mette sotto.</p>
          </div>
        )}

        {/* righe macro-voci */}
        <div className="border border-[#eee] rounded-2xl p-3 bg-[#fafafa]">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676]">{isMkt ? 'Voci (importi imponibili)' : 'Voci per macro-categoria (importi imponibili)'}</span>
            <div className="flex items-center gap-2">
              {pickList.length > 0 && (
                <button onClick={() => setPickOpen((v) => !v)} className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[12px] font-bold cursor-pointer border ${pickOpen ? 'bg-white text-[#161616] border-[#161616]' : 'bg-[#161616] text-white border-[#161616]'}`}><Plus className="w-3.5 h-3.5" /> {pickOpen ? 'Chiudi listino' : 'Aggiungi dal listino'}</button>
              )}
              <button onClick={addLine} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[12px] font-bold text-[#161616] cursor-pointer bg-white border border-[#e2e2e2]"><Plus className="w-3.5 h-3.5" /> Voce libera</button>
            </div>
          </div>
          {pickOpen && (
            <div className="mb-2 rounded-xl border border-[#e2e2e2] bg-white p-2 flex flex-col gap-1.5">
              <input autoFocus value={pickQ} onChange={(e) => setPickQ(e.target.value)} placeholder="Cerca nel listino…" className="qi w-full" />
              {!myPriceList.length && isMkt && <p className="text-[11px] text-[#8f8f8f] px-1">Listino base di Strategico: per modificarlo o salvarlo usa il pulsante "Listino".</p>}
              <div className="max-h-[230px] overflow-y-auto flex flex-col">
                {pickList.filter((it) => !pickQ.trim() || it.label.toLowerCase().includes(pickQ.trim().toLowerCase())).map((it) => {
                  const price = isMkt ? mktPrice(it.unitPrice, draft.mktFascia as MktFascia, draft.mktDimensione as MktDimensione) : it.unitPrice;
                  const n = (draft.lines || []).filter((l) => l.desc === it.label || l.desc.startsWith(`${it.label} (`)).length;
                  return (
                    <button key={it.id} onClick={() => addFromPrice(it.id)} className="w-full text-left flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-[#f5f5f3] cursor-pointer bg-transparent border-none">
                      <span className="flex-1 min-w-0 text-[12.5px] font-semibold text-[#161616] truncate">{isMkt ? it.label : `${MACRO_LABEL[it.macro]} · ${it.label}`}</span>
                      {n > 0 && <span className="text-[10.5px] font-bold text-emerald-700">×{n}</span>}
                      <span className="text-[12px] font-bold text-[#555] shrink-0">{price ? eur(price) : 'da definire'}</span>
                      <Plus className="w-3.5 h-3.5 text-[#161616] shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <datalist id="qe-mansioni">{mansioniList.map((m) => <option key={m} value={m} />)}</datalist>
            {(draft.lines || []).map((l) => (
              <div key={l.id} className="rounded-xl border border-[#e2e2e2] bg-white p-2.5 flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  {!isMkt && <select value={l.macro} onChange={(e) => updLine(l.id, { macro: e.target.value as QuoteMacro })} className="qi w-[150px] shrink-0">
                    {(Object.keys(MACRO_LABEL) as QuoteMacro[]).map((m) => <option key={m} value={m}>{MACRO_LABEL[m]}</option>)}
                  </select>}
                  <input value={l.desc} onChange={(e) => updLine(l.id, { desc: e.target.value })} placeholder="Descrizione voce" className="qi flex-1 min-w-0" />
                  <input list="qe-mansioni" value={l.role || ''} onChange={(e) => updLine(l.id, { role: e.target.value || null })} placeholder="Mansione" title="Mansione richiesta: il software proporrà il membro con questa funzione e meno carico" className="qi w-[130px] shrink-0" />
                  <button onClick={() => delLine(l.id)} className="text-rose-600 shrink-0 cursor-pointer bg-transparent border-none"><Trash2 className="w-4 h-4" /></button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <label className="flex flex-col gap-0.5"><span className="qlbl">Qtà</span><input value={l.qty} onChange={(e) => updLine(l.id, { qty: num(e.target.value) })} inputMode="decimal" className="qi" /></label>
                  <label className="flex flex-col gap-0.5"><span className="qlbl">Prezzo unit. €</span><input value={l.unitPrice} onChange={(e) => updLine(l.id, { unitPrice: num(e.target.value) })} inputMode="decimal" className="qi" /></label>
                  <label className="flex flex-col gap-0.5" title="Quanto questa voce aumenta il valore dell'immobile (simulazione nel portale)"><span className="qlbl">% valore</span><input value={l.valuePct ?? ''} onChange={(e) => updLine(l.id, { valuePct: e.target.value === '' ? null : num(e.target.value) })} inputMode="decimal" placeholder="—" className="qi" /></label>
                  <div className="flex flex-col gap-0.5"><span className="qlbl">Importo</span><div className="h-9 flex items-center font-black text-[13px] text-[#161616]">{eur(l.amount)}</div></div>
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="inline-flex items-center gap-1.5 cursor-pointer" title="Nel preventivo interattivo del portale il cliente NON potrà escludere questa voce">
                  <input type="checkbox" checked={!!l.locked} onChange={(e) => updLine(l.id, { locked: e.target.checked })} className="w-3.5 h-3.5 accent-[#161616]" />
                  <span className="text-[12px] font-bold text-[#6b6b6b]">Voce obbligatoria (il cliente non può toglierla dal portale)</span>
                </label>
                {onAddPriceItem && (savedToList[l.id] ? (
                  <span className="text-[11.5px] font-bold text-emerald-700">✓ Salvata nel listino</span>
                ) : (l.desc || '').trim() && !myPriceList.some((it) => it.label.trim().toLowerCase() === l.desc.trim().toLowerCase() || `${it.label}${it.unit ? ` (${it.unit})` : ''}`.toLowerCase() === l.desc.trim().toLowerCase()) ? (
                  <button onClick={() => { onAddPriceItem({ id: newId('pi'), label: l.desc.trim(), macro: l.macro, unit: null, unitPrice: isMkt ? Math.round(num(l.unitPrice) / mktIncidenza(draft.mktFascia as MktFascia, draft.mktDimensione as MktDimensione)) : num(l.unitPrice), division: draft.division as PriceItem['division'], area: priceArea || null, valuePct: l.valuePct ?? null, createdAt: Date.now() }); setSavedToList((m) => ({ ...m, [l.id]: true })); }}
                    title="Aggiunge questa voce al listino, così la ritrovi nei prossimi preventivi"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-[#e2e2e2] hover:border-black text-[#161616] text-[11.5px] font-bold cursor-pointer"><Plus className="w-3 h-3" /> Salva nel listino</button>
                ) : null)}
                </div>
              </div>
            ))}
            {(draft.lines || []).length === 0 && <p className="text-[12px] italic text-[#767676]">Nessuna voce. Aggiungi una riga.</p>}
          </div>
        </div>

        {/* Sconto / maggiorazione rapidi (% sull'imponibile delle righe) */}
        <div className="border border-[#eee] rounded-2xl p-3 bg-[#fafafa]">
          <span className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676] block mb-2">Sconto / maggiorazione</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="flex items-center gap-2.5 rounded-xl border border-[#e2e2e2] bg-white px-3 py-2.5">
              <span className="text-[12.5px] font-bold text-[#161616] flex-1">Sconto</span>
              <input
                value={draft.discountPct ?? ''}
                onChange={(e) => setDraft((d) => ({ ...d, discountPct: e.target.value === '' ? null : num(e.target.value) }))}
                inputMode="decimal" placeholder="0"
                className="qi w-[64px] text-right"
              />
              <span className="text-[12px] font-bold text-[#6b6b6b]">%</span>
              {totals.sconto > 0 && <span className="text-[11.5px] font-bold text-rose-600">−{eur(totals.sconto)}</span>}
            </label>
            <label className="flex items-center gap-2.5 rounded-xl border border-[#e2e2e2] bg-white px-3 py-2.5">
              <span className="text-[12.5px] font-bold text-[#161616] flex-1">Maggiorazione</span>
              <input
                value={draft.surchargePct ?? ''}
                onChange={(e) => setDraft((d) => ({ ...d, surchargePct: e.target.value === '' ? null : num(e.target.value) }))}
                inputMode="decimal" placeholder="0"
                className="qi w-[64px] text-right"
              />
              <span className="text-[12px] font-bold text-[#6b6b6b]">%</span>
              {totals.maggiorazione > 0 && <span className="text-[11.5px] font-bold text-emerald-700">+{eur(totals.maggiorazione)}</span>}
            </label>
          </div>
          {(totals.sconto > 0 || totals.maggiorazione > 0) && (
            <p className="text-[12px] text-[#767676] font-semibold mt-2">Righe {eur(totals.righe)} → imponibile {eur(totals.imponibile)} (lo sconto/maggiorazione si applica prima di cassa e IVA).</p>
          )}
        </div>

        {/* Valore immobile — simulazione nel preventivo interattivo del portale:
            base "stato dei luoghi" + Σ % valore delle voci incluse = valore a fine opera */}
        {!isParcella && (() => {
          const vv = quoteValue(draft);
          return (
            <div className="border border-[#eee] rounded-2xl p-3 bg-[#fafafa]">
              <span className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676] block mb-2">Valore immobile (preventivo interattivo)</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="flex items-center gap-2.5 rounded-xl border border-[#e2e2e2] bg-white px-3 py-2.5">
                  <span className="text-[12.5px] font-bold text-[#161616] flex-1">Valore stato dei luoghi</span>
                  <input
                    value={draft.baseValue ?? ''}
                    onChange={(e) => setDraft((d) => ({ ...d, baseValue: e.target.value === '' ? null : num(e.target.value) }))}
                    inputMode="decimal" placeholder="es. 100000"
                    className="qi w-[110px] text-right font-mono"
                  />
                  <span className="text-[12px] font-bold text-[#6b6b6b]">€</span>
                </label>
                <div className="flex items-center gap-2.5 rounded-xl border border-[#e2e2e2] bg-white px-3 py-2.5">
                  <span className="text-[12.5px] font-bold text-[#161616] flex-1">Valore a fine opera</span>
                  {vv.base > 0
                    ? <b className="text-[14px] text-emerald-700">{eur(vv.value)} <span className="text-[12px] text-[#6b6b6b] font-bold">(+{vv.upliftPct}%)</span></b>
                    : <span className="text-[11.5px] text-[#767676] font-semibold">inserisci il valore base</span>}
                </div>
              </div>
              <p className="text-[12px] text-[#767676] font-semibold mt-2">
                Nel portale il cliente vede il valore stimato dell'immobile salire/scendere spuntando le voci:
                ogni voce contribuisce con la sua <b>% valore</b> (impostala qui sulle righe o nel Listino).
              </p>
            </div>
          );
        })()}

        {/* IVA & Cassa previdenziale spuntabili + riepilogo totali */}
        <div className="border border-[#eee] rounded-2xl p-3 bg-[#fafafa]">
          <span className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676] block mb-2">IVA &amp; Cassa previdenziale</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="flex items-center gap-2.5 rounded-xl border border-[#e2e2e2] bg-white px-3 py-2.5 cursor-pointer">
              <input type="checkbox" checked={draft.vatEnabled ?? true} onChange={(e) => setDraft((d) => ({ ...d, vatEnabled: e.target.checked }))} className="w-4 h-4 accent-[#161616] cursor-pointer" />
              <span className="text-[12.5px] font-bold text-[#161616] flex-1">IVA</span>
              <input
                value={draft.vatPct ?? VAT_PCT_DEFAULT}
                onChange={(e) => setDraft((d) => ({ ...d, vatPct: num(e.target.value) }))}
                disabled={!(draft.vatEnabled ?? true)}
                inputMode="decimal"
                className="qi w-[64px] text-right disabled:opacity-40"
              />
              <span className="text-[12px] font-bold text-[#6b6b6b]">%</span>
            </label>
            <label className="flex items-center gap-2.5 rounded-xl border border-[#e2e2e2] bg-white px-3 py-2.5 cursor-pointer">
              <input type="checkbox" checked={!!draft.cassaEnabled} onChange={(e) => setDraft((d) => ({ ...d, cassaEnabled: e.target.checked }))} className="w-4 h-4 accent-[#161616] cursor-pointer" />
              <span className="text-[12.5px] font-bold text-[#161616] flex-1">Cassa previdenziale</span>
              <input
                value={draft.cassaPct ?? CASSA_PCT_DEFAULT}
                onChange={(e) => setDraft((d) => ({ ...d, cassaPct: num(e.target.value) }))}
                disabled={!draft.cassaEnabled}
                inputMode="decimal"
                className="qi w-[64px] text-right disabled:opacity-40"
              />
              <span className="text-[12px] font-bold text-[#6b6b6b]">%</span>
            </label>
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-[#e2e2e2] grid grid-cols-2 sm:grid-cols-4 gap-2 text-right">
            <div><span className="qlbl block text-left sm:text-right">Imponibile</span><b className="text-[13px] font-black text-[#161616]">{eur(totals.imponibile)}</b></div>
            <div><span className="qlbl block text-left sm:text-right">Cassa</span><b className="text-[13px] font-black text-[#161616]">{totals.cassa > 0 ? eur(totals.cassa) : '—'}</b></div>
            <div><span className="qlbl block text-left sm:text-right">IVA</span><b className="text-[13px] font-black text-[#161616]">{totals.iva > 0 ? eur(totals.iva) : '—'}</b></div>
            <div><span className="qlbl block text-left sm:text-right">Totale documento</span><b className="text-[14px] font-black text-[#161616]">{eur(totals.totale)}</b></div>
          </div>
        </div>

        {/* piano pagamenti */}
        <div className="border border-[#eee] rounded-2xl p-3 bg-[#fafafa]">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676]">Piano pagamenti — importi imponibili (acconto / rate / saldo)</span>
            <button onClick={addMilestone} className="inline-flex items-center gap-1 text-[12px] font-bold text-[#161616] cursor-pointer bg-transparent border-none"><Plus className="w-3.5 h-3.5" /> Rata</button>
          </div>
          <div className="flex flex-col gap-2">
            {(draft.paymentPlan || []).map((m) => (
              <div key={m.id} className="rounded-xl border border-[#e2e2e2] bg-white p-2.5 flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <input value={m.label} onChange={(e) => updMilestone(m.id, { label: e.target.value })} placeholder="Acconto / SAL / Saldo…" className="qi flex-1 min-w-0" />
                  <button onClick={() => delMilestone(m.id)} className="text-rose-600 shrink-0 cursor-pointer bg-transparent border-none"><Trash2 className="w-4 h-4" /></button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="flex flex-col gap-0.5"><span className="qlbl">% del totale</span><input value={m.percent ?? ''} onChange={(e) => updMilestone(m.id, { percent: e.target.value ? num(e.target.value) : null })} placeholder="%" inputMode="decimal" className="qi" /></label>
                  <label className="flex flex-col gap-0.5"><span className="qlbl">Importo €</span><input value={m.amount} onChange={(e) => updMilestone(m.id, { amount: num(e.target.value) })} inputMode="decimal" className="qi" /></label>
                  <label className="flex flex-col gap-0.5"><span className="qlbl">Scadenza</span><input type="date" value={m.dueDate || ''} onChange={(e) => updMilestone(m.id, { dueDate: e.target.value || null })} className="qi" /></label>
                </div>
              </div>
            ))}
            {(draft.paymentPlan || []).length === 0 && <p className="text-[12px] italic text-[#767676]">Nessuna rata. Aggiungi acconto/rate/saldo.</p>}
          </div>
        </div>

        <L label="Note"><textarea value={draft.notes || ''} onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value || null }))} rows={2} className="qi resize-none" /></L>
      </div>

      <style>{`.qi{height:36px;border:1px solid #e2e2e2;border-radius:10px;padding:0 10px;font-size:12.5px;background:#fff;outline:none}.qi:focus{border-color:#161616}textarea.qi{height:auto;padding:8px 10px}.qlbl{font-size:9.5px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:#9a9a9a}`}</style>
    </Modal>
  );
};

const L: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="flex flex-col gap-1">
    <span className="text-[12px] font-bold uppercase tracking-wider text-[#6b6b6b]">{label}</span>
    {children}
  </label>
);
