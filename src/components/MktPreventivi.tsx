/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * MktPreventivi — Preventivi dell'Area Marketing (Strategico).
 * Stesso nodo `quotes` (division 'strategico') e stessa lista di CommercialeView: niente doppioni.
 * Il "Nuovo preventivo" chiede prima A CHI è rivolto:
 *   1) una PRATICA ESISTENTE (di qualsiasi società) → cliente preso dalla pratica, projectId collegato;
 *   2) un CLIENTE IN RUBRICA → la pratica nasce da sola all'accettazione (funnel commessa in App);
 *   3) un NUOVO CLIENTE → si crea la scheda in rubrica, poi come al punto 2.
 */
import React from 'react';
import { FolderOpen, UserRound, UserPlus, X, ArrowLeft, Search, ListChecks } from 'lucide-react';
import type { Quote, ClientRecord, Project, PriceItem, QuoteClientChoice } from '../types';
import { CommercialeView } from './CommercialeView';
import { QuoteEditor, emptyQuoteDraft } from './QuoteEditor';
import { PriceListModal } from './QuotesView';
import { mktDefaultPriceList } from '../mktListino';

interface Member { uid: string; name: string }
interface Props {
  quotes: Quote[];                       // preventivi Strategico
  clients: Record<string, ClientRecord>;
  projects: Project[];
  priceList?: PriceItem[];
  choices?: Record<string, QuoteClientChoice>;
  members?: Member[];
  canEdit?: boolean;
  onSaveQuote?: (q: Quote) => void;
  onSetStatus?: (id: string, status: Quote['status']) => void;
  onArchive?: (id: string, archived: boolean) => void;
  onShare?: (q: Quote) => void;
  onSaveClient?: (c: ClientRecord) => void;
  /** Salva l'intero listino (nodo priceList): assente = listino in sola lettura. */
  onSavePriceList?: (arr: PriceItem[]) => void;
}

const DIV_LABEL: Record<string, string> = { studio: 'Onirico', strategico: 'Strategico', materico: 'Materico', unico: 'Unico', fantastico: 'Fantastico' };
const inp = 'w-full px-3 py-2 rounded-lg border border-[#e2e2e2] text-[13px] outline-none focus:border-[#161616] bg-white';
const lbl = 'text-[11px] font-bold uppercase tracking-wider text-[#767676]';

/** Prossimo numero PRV-STR-<anno>-NNN tra i preventivi Strategico. */
const nextNumber = (quotes: Quote[]) => {
  const y = new Date().getFullYear();
  const pre = `PRV-STR-${y}-`;
  const max = quotes.reduce((m, q) => {
    const n = (q.number || '').startsWith(pre) ? parseInt(q.number.slice(pre.length), 10) : 0;
    return Number.isFinite(n) && n > m ? n : m;
  }, 0);
  return `${pre}${String(max + 1).padStart(3, '0')}`;
};

export const MktPreventivi: React.FC<Props> = ({
  quotes, clients, projects, priceList = [], choices = {}, members = [], canEdit = false,
  onSaveQuote, onSetStatus, onArchive, onShare, onSaveClient, onSavePriceList,
}) => {
  const [showListino, setShowListino] = React.useState(false);
  const myList = priceList.filter((it) => it.area === 'marketing');
  const [starting, setStarting] = React.useState(false);
  const [editor, setEditor] = React.useState<{ q: Quote; isNew: boolean } | null>(null);
  const projById = React.useMemo(() => Object.fromEntries(projects.map((p) => [p.id, p])), [projects]);

  const openNew = (patch: Partial<Quote>) => {
    const q: Quote = { ...emptyQuoteDraft('strategico'), number: nextNumber(quotes), ...patch, division: 'strategico' };
    setStarting(false);
    setEditor({ q, isNew: true });
  };

  return (
    <div className="flex flex-col gap-4 text-left">
      <CommercialeView
        title="Preventivi"
        subtitle="Collega ogni preventivo a una pratica esistente o a un cliente: se non ha pratica, la pratica si crea da sola quando viene accettato."
        quotes={quotes}
        soc="strategico"
        clients={clients}
        choices={choices}
        members={members}
        canEdit={canEdit}
        onSetStatus={onSetStatus}
        onArchive={onArchive}
        onSaveQuote={onSaveQuote}
        onShare={onShare}
        onOpenEditor={() => setStarting(true)}
        headerExtra={onSavePriceList ? (
          <button onClick={() => setShowListino(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#e2e2e2] hover:border-[#161616] text-[#161616] text-[12.5px] font-bold cursor-pointer">
            <ListChecks className="w-4 h-4" /> Listino{myList.length ? ` · ${myList.length}` : ''}
          </button>
        ) : null}
        onEdit={(q) => setEditor({ q, isNew: false })}
        linkLabel={(q) => {
          const p = q.projectId ? projById[q.projectId] : null;
          if (p) return `Pratica: ${p.name}${p.division && p.division !== 'strategico' ? ` (${DIV_LABEL[p.division] || p.division})` : ''}`;
          if (q.projectId) return 'Pratica collegata';
          return q.status === 'accettato' ? 'Nessuna pratica' : 'La pratica si crea all’accettazione';
        }}
      />

      {starting && (
        <StartModal
          clients={clients}
          projects={projects}
          onClose={() => setStarting(false)}
          onPickProject={(p) => {
            const rec = p.clientRecordId ? clients[p.clientRecordId] : null;
            openNew({ projectId: p.id, clientRecordId: rec?.id || null, clientName: rec?.name || p.client || '' });
          }}
          onPickClient={(c) => openNew({ clientRecordId: c.id, clientName: c.name, projectId: null })}
          onNewClient={(c) => { onSaveClient?.(c); openNew({ clientRecordId: c.id, clientName: c.name, projectId: null }); }}
        />
      )}

      {showListino && onSavePriceList && (
        <PriceListModal items={priceList} company="strategico" area="marketing" areaLabel="Marketing" defaults={{ label: 'Carica il listino Strategico (33 voci)', make: mktDefaultPriceList }} onSave={(arr) => { onSavePriceList(arr); setShowListino(false); }} onClose={() => setShowListino(false)} />
      )}

      {editor && (
        <QuoteEditor
          initial={editor.q}
          isNew={editor.isNew}
          clients={clients}
          projects={projects}
          priceList={priceList}
          priceArea="marketing"
          onAddPriceItem={onSavePriceList ? (it) => onSavePriceList([...priceList, it]) : undefined}
          onSave={(q) => onSaveQuote?.(q)}
          onClose={() => setEditor(null)}
        />
      )}
    </div>
  );
};

/** Primo passo del nuovo preventivo: a chi è rivolto. */
const StartModal: React.FC<{
  clients: Record<string, ClientRecord>;
  projects: Project[];
  onClose: () => void;
  onPickProject: (p: Project) => void;
  onPickClient: (c: ClientRecord) => void;
  onNewClient: (c: ClientRecord) => void;
}> = ({ clients, projects, onClose, onPickProject, onPickClient, onNewClient }) => {
  const [mode, setMode] = React.useState<null | 'pratica' | 'cliente' | 'nuovo'>(null);
  const [q, setQ] = React.useState('');
  const [nc, setNc] = React.useState({ type: 'privato' as 'privato' | 'azienda', name: '', email: '', phone: '' });

  const s = q.trim().toLowerCase();
  const projList = projects
    .filter((p) => !p.archived)
    .filter((p) => !s || `${p.name} ${p.client || ''} ${p.code || ''}`.toLowerCase().includes(s))
    .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))
    .slice(0, 40);
  const cliList = Object.values(clients)
    .filter((c) => c.category !== 'partner')
    .filter((c) => !s || `${c.name} ${c.email || ''} ${c.phone || ''}`.toLowerCase().includes(s))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, 40);

  const createClient = () => {
    const name = nc.name.trim();
    if (!name) return;
    onNewClient({
      id: `cl-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      category: 'cliente', type: nc.type, name,
      companyName: nc.type === 'azienda' ? name : null,
      email: nc.email.trim() || null, phone: nc.phone.trim() || null,
      createdAt: Date.now(),
    } as ClientRecord);
  };

  const Choice: React.FC<{ id: 'pratica' | 'cliente' | 'nuovo'; icon: React.ReactNode; title: string; text: string }> = ({ id, icon, title, text }) => (
    <button onClick={() => { setMode(id); setQ(''); }} className="text-left flex items-start gap-3 p-3.5 rounded-[16px] border border-[#e2e2e2] bg-white hover:border-[#161616] cursor-pointer">
      <span className="w-9 h-9 rounded-xl bg-[#f5f5f3] flex items-center justify-center text-[#161616] shrink-0">{icon}</span>
      <span className="min-w-0"><b className="block text-[13.5px] text-[#161616]">{title}</b><span className="block text-[12px] text-[#6b6b6b] mt-0.5">{text}</span></span>
    </button>
  );

  return (
    <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-[24px] w-full max-w-lg max-h-[88vh] overflow-y-auto p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3 gap-2">
          <h3 className="text-[16px] font-extrabold text-[#161616] inline-flex items-center gap-2">
            {mode && <button onClick={() => setMode(null)} className="w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-[#555] cursor-pointer bg-transparent border-none"><ArrowLeft className="w-4 h-4" /></button>}
            {mode === 'pratica' ? 'Scegli la pratica' : mode === 'cliente' ? 'Scegli il cliente' : mode === 'nuovo' ? 'Nuovo cliente' : 'Nuovo preventivo — per chi?'}
          </h3>
          <button onClick={onClose} className="w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-500 cursor-pointer bg-transparent border-none"><X className="w-4 h-4" /></button>
        </div>

        {!mode && (
          <div className="flex flex-col gap-2">
            <Choice id="pratica" icon={<FolderOpen className="w-4.5 h-4.5" />} title="Pratica esistente" text="Il preventivo si collega a una pratica già aperta (di qualsiasi società): cliente preso dalla pratica." />
            <Choice id="cliente" icon={<UserRound className="w-4.5 h-4.5" />} title="Cliente in rubrica" text="Nuova pratica per un cliente che abbiamo già: si apre da sola quando il preventivo viene accettato." />
            <Choice id="nuovo" icon={<UserPlus className="w-4.5 h-4.5" />} title="Nuovo cliente" text="Crea la scheda in rubrica e prepara il preventivo: anche qui la pratica nasce all'accettazione." />
          </div>
        )}

        {(mode === 'pratica' || mode === 'cliente') && (
          <>
            <div className="relative mb-2">
              <Search className="w-4 h-4 text-[#9a9a9a] absolute left-3 top-1/2 -translate-y-1/2" />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={mode === 'pratica' ? 'Cerca pratica o cliente…' : 'Cerca nome, email, telefono…'} className={`${inp} pl-9`} />
            </div>
            <div className="flex flex-col gap-1.5">
              {mode === 'pratica' && projList.map((p) => (
                <button key={p.id} onClick={() => onPickProject(p)} className="text-left px-3 py-2 rounded-xl border border-[#ececec] bg-white hover:border-[#161616] cursor-pointer">
                  <b className="block text-[13px] text-[#161616] truncate">{p.name}</b>
                  <span className="text-[11.5px] text-[#767676] inline-flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#f1f1f1] text-[#555] font-bold text-[10.5px]">{DIV_LABEL[p.division || 'studio'] || p.division}</span>
                    {[p.client, p.code].filter(Boolean).join(' · ')}
                  </span>
                </button>
              ))}
              {mode === 'cliente' && cliList.map((c) => (
                <button key={c.id} onClick={() => onPickClient(c)} className="text-left px-3 py-2 rounded-xl border border-[#ececec] bg-white hover:border-[#161616] cursor-pointer">
                  <b className="block text-[13px] text-[#161616] truncate">{c.name}</b>
                  <span className="text-[11.5px] text-[#767676]">{[c.type === 'azienda' ? 'Azienda' : 'Privato', c.email, c.phone].filter(Boolean).join(' · ')}</span>
                </button>
              ))}
              {((mode === 'pratica' && projList.length === 0) || (mode === 'cliente' && cliList.length === 0)) && (
                <p className="text-[12.5px] text-[#767676] bg-[#fafafa] border border-[#ececec] rounded-xl p-4 text-center">
                  Nessun risultato.{' '}
                  <button onClick={() => { setMode('nuovo'); setNc((v) => ({ ...v, name: q })); }} className="font-bold text-[#161616] underline bg-transparent border-none cursor-pointer">Crea un nuovo cliente</button>
                </p>
              )}
            </div>
          </>
        )}

        {mode === 'nuovo' && (
          <div className="flex flex-col gap-2.5">
            <div className="pillbar inline-flex items-center bg-[#f0f0f0] border border-[#e2e2e2] p-[3px] rounded-full gap-[2px] self-start">
              {(['privato', 'azienda'] as const).map((t) => (
                <button key={t} onClick={() => setNc((v) => ({ ...v, type: t }))} className={`text-[11.5px] font-bold px-3 py-1.5 rounded-full cursor-pointer border-none ${nc.type === t ? 'bg-[#161616] text-white' : 'text-[#8a8a8a] bg-transparent hover:text-[#161616]'}`}>{t === 'privato' ? 'Privato' : 'Azienda'}</button>
              ))}
            </div>
            <label className="flex flex-col gap-1"><span className={lbl}>{nc.type === 'azienda' ? 'Ragione sociale *' : 'Nome e cognome *'}</span>
              <input autoFocus value={nc.name} onChange={(e) => setNc((v) => ({ ...v, name: e.target.value }))} className={inp} /></label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1"><span className={lbl}>Email</span>
                <input type="email" value={nc.email} onChange={(e) => setNc((v) => ({ ...v, email: e.target.value }))} className={inp} /></label>
              <label className="flex flex-col gap-1"><span className={lbl}>Telefono</span>
                <input value={nc.phone} onChange={(e) => setNc((v) => ({ ...v, phone: e.target.value }))} className={inp} /></label>
            </div>
            <p className="text-[11.5px] text-[#8f8f8f]">Gli altri dati (codice fiscale, P.IVA, indirizzo…) si completano dopo dalla rubrica.</p>
            <button onClick={createClient} disabled={!nc.name.trim()} className="mt-1 w-full px-4 py-2.5 rounded-xl bg-[#161616] hover:bg-black text-white text-[13px] font-bold cursor-pointer border-none disabled:opacity-40">Crea cliente e continua</button>
          </div>
        )}
      </div>
    </div>
  );
};

export default MktPreventivi;
