/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * QuotesView — Preventivi & Amministrazione (studio), sempre differenziato per società.
 * Vive dentro Finanze (tab "Preventivi"); registro preventivi/parcelle con macro-voci,
 * stati, IVA/cassa spuntabili, piano pagamenti e collegamento a fatturazione/incassi
 * (le rate "emesse" generano fattura attiva + scadenza in Finanze).
 */
import React, { useMemo, useRef, useState } from 'react';
import {
  FileSignature, Plus, Trash2, Receipt, ChevronDown, ChevronUp, ListChecks, Printer, Upload
} from 'lucide-react';
import QuotePrintDoc from './QuotePrintDoc';
import { Quote, ClientRecord, Project, PriceItem, QuoteMacro } from '../types';
import { eur } from '../utils';
import { Company, COMPANY_LABEL, COMPANY_COLOR, quoteTotals } from '../finance';
import { QuoteEditor, emptyQuoteDraft, MACRO_LABEL } from './QuoteEditor';
import { Modal } from './Modal';
import ExportMenu from './ExportMenu';
import { readTabularFile, type ExportColumn } from '../dataIO';

const STATUS_LABEL: Record<Quote['status'], string> = {
  elaborato: 'Elaborato', in_attesa: 'In attesa', accettato: 'Accettato', rifiutato: 'Rifiutato'
};
const STATUS_STYLE: Record<Quote['status'], string> = {
  elaborato: 'bg-[#f1f1f1] text-[#6b6b6b]', in_attesa: 'bg-amber-50 text-amber-700',
  accettato: 'bg-emerald-50 text-emerald-700', rifiutato: 'bg-rose-50 text-rose-700'
};

/** Colonne export (Excel/PDF) del registro preventivi/parcelle. */
const QUOTE_COLS: ExportColumn<Quote>[] = [
  { header: 'Numero', value: (q) => q.number || '', width: 16 },
  { header: 'Tipo', value: (q) => (q.docKind === 'parcella' ? 'Parcella' : 'Preventivo'), width: 12 },
  { header: 'Società', value: (q) => COMPANY_LABEL[(q.division || 'studio') as Company], width: 14 },
  { header: 'Cliente', value: (q) => q.clientName || '', width: 28 },
  { header: 'Stato', value: (q) => STATUS_LABEL[q.status], width: 12 },
  { header: 'Imponibile', value: (q) => quoteTotals(q).imponibile, type: 'currency', width: 14 },
  { header: 'Totale doc.', value: (q) => quoteTotals(q).totale, type: 'currency', width: 14 },
  { header: 'Data', value: (q) => (q.createdAt ? new Date(q.createdAt).toLocaleDateString('it-IT') : ''), type: 'date', width: 12 },
];

interface QuotesViewProps {
  quotes: Record<string, Quote>;
  clients: Record<string, ClientRecord>;
  projects: Project[];
  myUid: string;
  /** Società selezionata nella barra di Finanze ('all'/'consolidato' = tutte, raggruppate per società). */
  company?: 'all' | 'consolidato' | Company;
  /** Listino voci riusabili + handler di salvataggio (admin/manager). */
  priceList?: PriceItem[];
  onSavePriceList?: (arr: PriceItem[]) => void;
  onSaveQuote: (q: Quote) => void;
  onDeleteQuote: (id: string) => void;
  onSetStatus: (id: string, status: Quote['status']) => void;
  onEmitMilestone: (quoteId: string, milestoneId: string) => void;
  /** Mansioni suggerite (MANSIONI + funzioni del team) per il campo mansione per riga. */
  mansioni?: string[];
}

export const QuotesView: React.FC<QuotesViewProps> = ({ quotes, clients, projects, myUid, company = 'all', priceList = [], onSavePriceList, onSaveQuote, onDeleteQuote, onSetStatus, onEmitMilestone, mansioni }) => {
  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState<Quote>(emptyQuoteDraft());
  const [filter, setFilter] = useState<'all' | Quote['status']>('all');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [listinoOpen, setListinoOpen] = useState(false);
  const [printing, setPrinting] = useState<Quote | null>(null); // Documento con carta intestata

  const showAll = company === 'all' || company === 'consolidato';

  const list = useMemo(() => Object.values(quotes)
    .filter((q) => showAll || (q.division || 'studio') === company)
    .filter((q) => filter === 'all' || q.status === filter)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)), [quotes, filter, company, showAll]);

  // Sempre differenziato per società: raggruppa per divisione (mostra solo i gruppi presenti).
  const groups = useMemo(() => {
    const order: Company[] = ['studio', 'strategico', 'materico', 'unico'];
    return order
      .map((c) => ({ company: c, items: list.filter((q) => (q.division || 'studio') === c) }))
      .filter((g) => g.items.length > 0);
  }, [list]);

  const kpi = useMemo(() => {
    const tot = list.reduce((s, q) => s + (q.total || 0), 0);
    const accepted = list.filter((q) => q.status === 'accettato');
    const acceptedTot = accepted.reduce((s, q) => s + (q.total || 0), 0);
    return { count: list.length, tot, acceptedCount: accepted.length, acceptedTot };
  }, [list]);

  const openNew = (docKind: 'preventivo' | 'parcella') => {
    setDraft(emptyQuoteDraft(showAll ? 'studio' : (company as Company), null, docKind));
    setEditorOpen(true);
  };
  const openEdit = (q: Quote) => { setDraft(q); setEditorOpen(true); };

  const renderQuote = (q: Quote) => {
    const open = expanded === q.id;
    const plan = q.paymentPlan || [];
    const fatturato = plan.filter((m) => m.status !== 'da_emettere').reduce((s, m) => s + m.amount, 0);
    const totals = quoteTotals(q);
    const col = COMPANY_COLOR[(q.division || 'studio') as Company];
    return (
      <div key={q.id} className="bg-white border border-[#e2e2e2] rounded-[22px] p-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[14px] font-extrabold text-[#161616]">{q.number || '(senza numero)'}</span>
              {q.docKind === 'parcella' && (
                <span className="text-[10px] px-2 py-0.5 rounded-full font-extrabold uppercase tracking-wider bg-[#f1f1f1] text-[#555]">Parcella</span>
              )}
              <span className="inline-flex items-center gap-1.5 text-[10px] px-2 py-0.5 rounded-full font-extrabold uppercase tracking-wider bg-[#f1f1f1] text-[#555]">
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: col }} />{COMPANY_LABEL[(q.division || 'studio') as Company]}
              </span>
              <span className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${STATUS_STYLE[q.status]}`}>{STATUS_LABEL[q.status]}</span>
            </div>
            <div className="text-[12px] text-[#6b6b6b] mt-0.5">
              {q.clientName} · imponibile {eur(totals.imponibile)}
              {(totals.cassa > 0 || totals.iva > 0) && <> · <b className="text-[#161616]">totale {eur(totals.totale)}</b></>}
              {plan.length > 0 ? ` · fatturato ${eur(fatturato)}/${eur(q.total)}` : ''}
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <select value={q.status} onChange={(e) => onSetStatus(q.id, e.target.value as Quote['status'])} className="px-2.5 py-1.5 rounded-xl border border-[#e2e2e2] text-[12px] font-bold outline-none bg-white cursor-pointer">
              {(['elaborato', 'in_attesa', 'accettato', 'rifiutato'] as Quote['status'][]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
            <button onClick={() => setPrinting(q)} className="w-8 h-8 rounded-xl border border-[#e2e2e2] flex items-center justify-center text-[#6b6b6b] bg-white hover:border-[#161616] cursor-pointer" title="Documento con carta intestata (Stampa/PDF)"><Printer className="w-4 h-4" /></button>
            <button onClick={() => setExpanded(open ? null : q.id)} className="w-8 h-8 rounded-xl border border-[#e2e2e2] flex items-center justify-center text-[#6b6b6b] bg-white cursor-pointer">{open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}</button>
            <button onClick={() => openEdit(q)} className="px-3 py-1.5 rounded-xl bg-[#161616] hover:bg-black text-white text-[12px] font-bold border-none cursor-pointer">Modifica</button>
            <button onClick={() => onDeleteQuote(q.id)} className="w-8 h-8 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 flex items-center justify-center text-rose-600 cursor-pointer" title="Elimina (nel Cestino)"><Trash2 className="w-4 h-4" /></button>
          </div>
        </div>

        {open && (
          <div className="mt-3 pt-3 border-t border-[#f2f2f2] flex flex-col gap-3">
            {/* righe */}
            <div>
              <span className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676]">Voci</span>
              <div className="mt-1.5 flex flex-col gap-1">
                {(q.lines || []).map((l) => (
                  <div key={l.id} className="flex items-center justify-between gap-2 text-[12.5px] px-3 py-1.5 rounded-lg bg-[#fafafa] border border-[#f0f0f0]">
                    <span className="truncate"><span className="text-[11px] font-bold uppercase text-[#767676] mr-2">{MACRO_LABEL[l.macro]}</span>{l.desc}</span>
                    <span className="font-bold shrink-0">{eur(l.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
            {/* riepilogo IVA/cassa */}
            {(totals.cassa > 0 || totals.iva > 0) && (
              <div className="flex items-center justify-end gap-4 text-[12px] px-3 py-2 rounded-lg bg-[#fafafa] border border-[#f0f0f0]">
                <span className="text-[#6b6b6b]">Imponibile <b className="text-[#161616]">{eur(totals.imponibile)}</b></span>
                {totals.cassa > 0 && <span className="text-[#6b6b6b]">Cassa {q.cassaPct ?? 4}% <b className="text-[#161616]">{eur(totals.cassa)}</b></span>}
                {totals.iva > 0 && <span className="text-[#6b6b6b]">IVA {q.vatPct ?? 22}% <b className="text-[#161616]">{eur(totals.iva)}</b></span>}
                <span className="font-black text-[#161616]">Totale {eur(totals.totale)}</span>
              </div>
            )}
            {/* piano pagamenti */}
            {plan.length > 0 && (
              <div>
                <span className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676]">Piano pagamenti</span>
                <div className="mt-1.5 flex flex-col gap-1">
                  {plan.map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-2 text-[12.5px] px-3 py-1.5 rounded-lg border border-[#f0f0f0]">
                      <span className="truncate">{m.label}{m.dueDate ? ` · ${m.dueDate}` : ''}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-bold">{eur(m.amount)}</span>
                        {m.status === 'da_emettere' ? (
                          <button onClick={() => onEmitMilestone(q.id, m.id)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-bold border-none cursor-pointer"><Receipt className="w-3.5 h-3.5" /> Emetti</button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full font-bold bg-indigo-50 text-indigo-700">{m.status === 'incassato' ? 'Incassato' : 'Fatturato'}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {q.notes && <p className="text-[12px] text-[#6b6b6b] italic">{q.notes}</p>}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-6 text-left">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-[22px] font-black tracking-tight text-[#161616] leading-none flex items-center gap-2">
            <FileSignature className="w-5 h-5" /> Preventivi &amp; Parcelle
            {!showAll && (
              <span className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full font-extrabold uppercase tracking-wider bg-[#f1f1f1] text-[#555]">
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: COMPANY_COLOR[company as Company] }} />{COMPANY_LABEL[company as Company]}
              </span>
            )}
          </h2>
          <p className="text-[12.5px] text-[#6b6b6b] font-semibold mt-1.5">Registro per società con macro-voci, stati, IVA/cassa e piano pagamenti collegato alla fatturazione.</p>
        </div>
        <div className="flex items-center gap-2">
          <ExportMenu
            filename={`Preventivi_${company}`}
            title="Preventivi & Parcelle"
            subtitle={!showAll ? `Società: ${COMPANY_LABEL[company as Company]}` : 'Tutte le società'}
            company={!showAll ? (company === 'studio' ? 'studio' : company) : undefined}
            columns={QUOTE_COLS}
            rows={list}
            footer={[{ label: 'Valore totale (imponibile)', value: eur(kpi.tot) }]}
          />
          {onSavePriceList && (
            <button onClick={() => setListinoOpen(true)} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#e2e2e2] hover:border-black text-[#161616] text-[13px] font-bold cursor-pointer transition-colors" title="Listino voci di costo riusabili">
              <ListChecks className="w-4 h-4" /> Listino
            </button>
          )}
          <button onClick={() => openNew('parcella')} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#e2e2e2] hover:border-black text-[#161616] text-[13px] font-bold cursor-pointer transition-colors">
            <Plus className="w-4 h-4" /> Nuova parcella
          </button>
          <button onClick={() => openNew('preventivo')} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1b1b1b] hover:bg-black text-white text-[13px] font-bold cursor-pointer border-none">
            <Plus className="w-4 h-4" /> Nuovo preventivo
          </button>
        </div>
      </div>

      {/* KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label="Preventivi" value={String(kpi.count)} />
        <Kpi label="Valore totale (imponibile)" value={eur(kpi.tot)} />
        <Kpi label="Accettati" value={String(kpi.acceptedCount)} />
        <Kpi label="Valore accettato" value={eur(kpi.acceptedTot)} accent />
      </div>

      {/* Filtri stato */}
      <div className="flex items-center gap-1.5 flex-wrap">
        {([['all', 'Tutti'], ['elaborato', 'Elaborato'], ['in_attesa', 'In attesa'], ['accettato', 'Accettato'], ['rifiutato', 'Rifiutato']] as const).map(([id, lbl]) => (
          <button key={id} onClick={() => setFilter(id as any)} className={`text-[11.5px] font-bold px-3 py-1 rounded-full border cursor-pointer ${filter === id ? 'bg-[#161616] text-white border-[#161616]' : 'bg-white text-[#6b6b6b] border-[#e2e2e2]'}`}>{lbl}</button>
        ))}
      </div>

      {/* Lista — sempre differenziata per società */}
      {list.length === 0 ? (
        <div className="bg-white border border-dashed border-[#e2e2e2] rounded-[24px] p-10 text-center">
          <FileSignature className="w-8 h-8 text-gray-300 mx-auto mb-3" />
          <p className="text-[13.5px] text-[#6b6b6b] font-semibold">Nessun preventivo{showAll ? '' : ` per ${COMPANY_LABEL[company as Company]}`}. Creane uno con "Nuovo preventivo".</p>
        </div>
      ) : showAll ? (
        <div className="flex flex-col gap-6">
          {groups.map((g) => (
            <div key={g.company} className="flex flex-col gap-2.5">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: COMPANY_COLOR[g.company] }} />
                <h3 className="text-[13px] font-black uppercase tracking-wider text-[#161616]">
                  {COMPANY_LABEL[g.company]}
                </h3>
                <span className="text-[11.5px] font-bold text-[#6b6b6b]">{g.items.length} · {eur(g.items.reduce((s, q) => s + (q.total || 0), 0))}</span>
                <span className="flex-1 h-px bg-[#e2e2e2]" />
              </div>
              {g.items.map(renderQuote)}
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">{list.map(renderQuote)}</div>
      )}

      {/* EDITOR */}
      {editorOpen && (
        <QuoteEditor
          initial={draft}
          isNew={!quotes[draft.id]}
          clients={clients}
          projects={projects}
          priceList={priceList}
          mansioni={mansioni}
          onSave={(q) => onSaveQuote({ ...q, createdBy: q.createdBy || myUid })}
          onClose={() => setEditorOpen(false)}
        />
      )}

      {/* LISTINO voci di costo riusabili */}
      {listinoOpen && onSavePriceList && (
        <PriceListModal items={priceList} company={company} onSave={onSavePriceList} onClose={() => setListinoOpen(false)} />
      )}
      {printing && (
        <QuotePrintDoc
          quote={printing}
          client={printing.clientRecordId ? clients[printing.clientRecordId] : null}
          projectName={projects.find((p) => p.id === printing.projectId)?.name || null}
          onClose={() => setPrinting(null)}
        />
      )}
    </div>
  );
};

/** Etichette società per il listino (division di PriceItem; '' = condivisa). */
const PL_SOC: { id: string; label: string }[] = [
  { id: '', label: 'Tutte' }, { id: 'studio', label: 'Onirico' }, { id: 'strategico', label: 'Strategico' },
  { id: 'materico', label: 'Materico' }, { id: 'unico', label: 'Unico' }, { id: 'fantastico', label: 'Fantastico' },
];

/**
 * Gestione del listino voci di costo (admin/manager): usato per comporre preventivi e stime.
 * OGNI SOCIETÀ ha le proprie voci (`division`; vuoto = condivisa): con `company` impostata il
 * modale mostra/timbra solo le voci di quella società e al salvataggio RIUNISCE le altre.
 * `valuePct` = incremento % del valore dell'immobile (simulazione valore nel portale cliente).
 * Esportato: riusato dal Centro Commerciale (workspace per società → tab Listino).
 */
export const PriceListModal: React.FC<{ items: PriceItem[]; company?: string; area?: string; areaLabel?: string; defaults?: { label: string; make: () => PriceItem[] }; onSave: (arr: PriceItem[]) => void; onClose: () => void }> = ({ items, company = 'all', area, areaLabel, defaults, onSave, onClose }) => {
  const scoped = company !== 'all';
  // Con `area` (es. marketing) il listino è SOLO quello della sezione; senza, quello della società
  // (le voci di sezione restano fuori: ogni sezione ha il suo listino).
  const mine = (i: PriceItem) => (area ? i.area === area : !i.area && (!scoped || !i.division || i.division === company));
  const visible = items.filter(mine);
  const hidden = items.filter((i) => !mine(i));
  const showValue = !area;
  const [rows, setRows] = useState<PriceItem[]>(visible.map((i) => ({ ...i })));
  const add = () => setRows((r) => [...r, { id: `pi-${Date.now()}-${Math.floor(Math.random() * 900)}`, label: '', macro: area ? 'consulenza' : 'progettazione', unit: '', unitPrice: 0, division: scoped ? (company as PriceItem['division']) : null, area: area || null, valuePct: null, createdAt: Date.now() }]);
  const upd = (id: string, patch: Partial<PriceItem>) => setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const del = (id: string) => setRows((r) => r.filter((x) => x.id !== id));
  const numv = (v: any) => Number(String(v).replace(',', '.')) || 0;
  const socLabel = areaLabel || PL_SOC.find((s) => s.id === company)?.label || company;

  // Export/import listino (Excel/CSV)
  const fileRef = useRef<HTMLInputElement>(null);
  const PL_COLS: ExportColumn<PriceItem>[] = [
    { header: 'Descrizione', value: (i) => i.label, width: 40 },
    { header: 'Macro', value: (i) => MACRO_LABEL[i.macro] || i.macro, width: 18 },
    { header: 'U.M.', value: (i) => i.unit || '', width: 10 },
    { header: '€/u', value: (i) => i.unitPrice || 0, type: 'currency', width: 12 },
    { header: '% valore', value: (i) => (i.valuePct ?? ''), type: 'number', width: 10 },
  ];
  const onImportFile = async (f?: File) => {
    if (!f) return;
    try {
      const grid = await readTabularFile(f);
      if (grid.length < 2) { alert('File vuoto o senza righe dati.'); return; }
      const header = grid[0].map((h) => h.toLowerCase());
      const idx = (...keys: string[]) => header.findIndex((h) => keys.some((k) => h.includes(k)));
      const iDesc = idx('descr', 'voce', 'label', 'attivit', 'servizio'); const iMacro = idx('macro', 'categoria');
      const iUnit = idx('u.m', 'unit', 'misura'); const iPrice = idx('€', 'prezzo', 'costo', 'importo');
      const iVal = idx('valore', '%');
      const num = (s: any) => Number(String(s || '').replace(/[^\d,.-]/g, '').replace(',', '.')) || 0;
      const imported: PriceItem[] = [];
      for (let r = 1; r < grid.length; r++) {
        const row = grid[r];
        const label = (iDesc >= 0 ? (row[iDesc] || '') : '').trim();
        if (!label) continue;
        const macroRaw = (iMacro >= 0 ? (row[iMacro] || '') : '').trim().toLowerCase();
        const macro = (Object.keys(MACRO_LABEL) as QuoteMacro[]).find((k) => k === macroRaw || MACRO_LABEL[k].toLowerCase() === macroRaw) || 'progettazione';
        imported.push({
          id: `pi-imp-${Date.now()}-${r}-${Math.floor(Math.random() * 900)}`, label, macro,
          unit: iUnit >= 0 ? (row[iUnit] || null) : null,
          unitPrice: iPrice >= 0 ? num(row[iPrice]) : 0,
          division: scoped ? (company as PriceItem['division']) : null,
          area: area || null,
          valuePct: iVal >= 0 && row[iVal] ? num(row[iVal]) : null,
          createdAt: Date.now(),
        });
      }
      if (imported.length) setRows((r) => [...r, ...imported]);
      else alert('Nessuna voce riconosciuta: controlla che ci sia la colonna "Descrizione".');
    } catch (e) { console.error(e); alert('Import non riuscito. Usa .xlsx o .csv.'); }
  };
  return (
    <Modal title={scoped ? `Listino voci — ${socLabel}` : 'Listino voci di costo'} isOpen onClose={onClose} wide
      footer={<button onClick={() => { onSave([...hidden, ...rows.filter((x) => x.label.trim())]); onClose(); }} className="btn bg-[#1b1b1b] text-white hover:bg-black font-semibold cursor-pointer justify-center">Salva listino</button>}>
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <span className="text-[12px] text-[#6b6b6b] font-semibold flex-1 min-w-[220px]">
            {area ? <>Prodotti e servizi di {socLabel}: nei preventivi li scegli da "+ da listino…" e puoi modificarli riga per riga.</> : <>Voci riusabili in preventivi e stime{scoped ? ` di ${socLabel}` : ''}. <b>% valore</b> = quanto la voce
            aumenta il valore dell'immobile nel preventivo interattivo del portale.</>}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button onClick={() => fileRef.current?.click()} title="Importa listino da Excel/CSV" className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-[#e2e2e2] hover:border-black text-[#161616] text-[12px] font-bold cursor-pointer"><Upload className="w-3.5 h-3.5" /> Importa</button>
            <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls,text/csv" className="hidden" onChange={(e) => { onImportFile(e.target.files?.[0]); e.currentTarget.value = ''; }} />
            <ExportMenu filename={`Listino_${scoped ? company : 'tutte'}`} title={`Listino voci${scoped ? ' — ' + socLabel : ''}`} company={scoped ? (company === 'studio' ? 'studio' : company) : undefined} columns={PL_COLS} rows={rows} compact />
            <button onClick={add} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#161616] hover:bg-black text-white text-[12px] font-bold cursor-pointer border-none"><Plus className="w-3.5 h-3.5" /> Voce</button>
          </div>
        </div>
        {rows.length === 0 && (
          <div className="py-6 text-center flex flex-col items-center gap-2">
            <p className="text-[13px] text-[#6b6b6b]">Nessuna voce. Aggiungine una con "Voce" o importa un file.</p>
            {defaults && <button onClick={() => setRows(defaults.make())} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none"><Plus className="w-3.5 h-3.5" /> {defaults.label}</button>}
          </div>
        )}
        {/* Su mobile la riga scorre in orizzontale invece di schiacciare i campi */}
        {rows.length > 0 && (
          <div className="overflow-x-auto -mx-1 px-1">
            <div className="min-w-[560px] flex flex-col gap-2">
              <div className="flex items-center gap-2 text-[10.5px] font-extrabold uppercase tracking-wider text-[#767676] px-1">
                <span className="flex-1">Descrizione</span>
                {!area && <span className="w-[130px] shrink-0">Macro</span>}
                {!scoped && <span className="w-[110px] shrink-0">Società</span>}
                <span className="w-[60px] shrink-0 text-center">U.M.</span>
                <span className="w-[84px] shrink-0 text-right">€/u</span>
                {showValue && <span className="w-[70px] shrink-0 text-right" title="Incremento % del valore dell'immobile">% valore</span>}
                <span className="w-8 shrink-0" />
              </div>
              {rows.map((it) => (
                <div key={it.id} className="flex items-center gap-2">
                  <input value={it.label} onChange={(e) => upd(it.id, { label: e.target.value })} placeholder="Descrizione voce" className="qi flex-1 min-w-[140px]" />
                  {!area && <select value={it.macro} onChange={(e) => upd(it.id, { macro: e.target.value as QuoteMacro })} className="qi w-[130px] shrink-0">
                    {(Object.keys(MACRO_LABEL) as QuoteMacro[]).map((m) => <option key={m} value={m}>{MACRO_LABEL[m]}</option>)}
                  </select>}
                  {!scoped && (
                    <select value={it.division || ''} onChange={(e) => upd(it.id, { division: (e.target.value || null) as PriceItem['division'] })} className="qi w-[110px] shrink-0">
                      {PL_SOC.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </select>
                  )}
                  <input value={it.unit || ''} onChange={(e) => upd(it.id, { unit: e.target.value || null })} placeholder="u.m." className="qi w-[60px] shrink-0 text-center" />
                  <input value={it.unitPrice} onChange={(e) => upd(it.id, { unitPrice: numv(e.target.value) })} placeholder="€/u" className="qi w-[84px] shrink-0 text-right font-mono" />
                  {showValue && <input value={it.valuePct ?? ''} onChange={(e) => upd(it.id, { valuePct: e.target.value === '' ? null : numv(e.target.value) })} placeholder="%" title="Incremento % del valore dell'immobile" className="qi w-[70px] shrink-0 text-right font-mono" />}
                  <button onClick={() => del(it.id)} className="w-8 h-8 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 flex items-center justify-center text-rose-600 cursor-pointer shrink-0"><Trash2 className="w-4 h-4" /></button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};

const Kpi: React.FC<{ label: string; value: string; accent?: boolean }> = ({ label, value, accent }) => (
  <div className={`rounded-2xl p-3.5 border ${accent ? 'bg-[#161616] text-white border-[#161616]' : 'bg-white border-[#e2e2e2]'}`}>
    <div className={`text-[11px] font-bold uppercase tracking-wider ${accent ? 'text-white/60' : 'text-[#9a9a9a]'}`}>{label}</div>
    <div className="text-[18px] font-black mt-0.5">{value}</div>
  </div>
);
