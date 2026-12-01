/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * MarketingHub — Centro Marketing di Strategico (PDF: Aulico MKT 01, MKT Richieste
 * Gestionale, Report_Gestionale_Marketing). Strategico cura il marketing di TUTTI
 * gli account: le 5 società del gruppo + i clienti terzi. Struttura a 2 livelli:
 *   1. CENTRO MARKETING — salute di tutti gli account (Regolare/Attenzione/Critico,
 *      ultimo post, prossima pubblicazione), oggi in pubblicazione, alert, report riunione.
 *   2. WORKSPACE ACCOUNT — ogni account ha il SUO spazio: Panoramica/scheda (con
 *      liberatoria → "NON PUBBLICARE NULLA"), Calendario editoriale, Workflow 9 fasi,
 *      Statistiche KPI mensili (manuali, predisposte per API), Spese & budget (ponte
 *      Contabilità), Report mensile stampabile, Eventi & gadget, Blog.
 */
import React from 'react';
import {
  Megaphone, ArrowLeft, Plus, X, Trash2, Calendar as CalendarIcon, ListChecks,
  BarChart3, Wallet, FileText, Gift, Newspaper, LayoutGrid, AlertTriangle,
  Printer, CheckCircle2, Ban, ExternalLink, UserPlus, Sparkles,
  Mail, MessageCircle, Star, Image as ImageIcon, Send, Copy, Loader2, Camera,
  CalendarHeart, FolderOpen,
  Search, List,
  ChevronLeft, ChevronRight,
  Users,
  Bell,
  Pencil,
} from 'lucide-react';
import type {
  MktAccount, MktKpiEntry, MktKpiPlatform, MktExpense, MktMonthlyReport,
  EditorialPost, EditorialPhase, SocMktItem, Quote, TrashItem,
  MktContact, MktCantierePhoto, MktOutreach, MktOutreachKind, MktOutreachRecipient,
  ClientRecord, Project, PriceItem, QuoteClientChoice, MktAsset, MktChatMessage, MktClientContact, MktPaidCampaign,
} from '../types';
import MktPreventivi from './MktPreventivi';
import { DateTab, upcomingDates, daysUntil } from './MktCampagneDate';
import CampagneTab, { effectiveStatus } from './MktCampagne';
import ArchivioTab from './MktArchivio';
import RubricaTab from './MktRubrica';
import NotificheTab, { buildMktNotifs } from './MktNotifiche';
import MktPresentazione from './MktPresentazione';
import MktChat from './MktChat';
import KpiChart, { KpiScorecards, KpiSmallMultiples, EXTRA_COLORS, kfmt, type KpiSeries, type KpiSeriesMode, type KpiCardData } from './KpiChart';
import HubCestino from './HubCestino';
import { PeriodSelect } from './PeriodSelect';
import { eur, safeUrl } from '../utils';
import { monthPeriod, pad, periodTitle, prevYm, todayISO, ymLabel, ymNow, ymShort, type Period } from '../period';
import { callAi } from '../firebase';
import EditorialCalendar, { ED_PHASES, ED_STATUS, deriveStatus } from './EditorialCalendar';
import type { EditorialImportProject } from './EditorialCalendar';

// ---------------------------------------------------------------- helpers
const dISO = (s?: string | null) => (s ? new Date(s).toLocaleDateString('it-IT', { day: '2-digit', month: 'short' }) : '—');
const daysAgo = (dateISO: string) => Math.floor((Date.now() - new Date(dateISO).getTime()) / 86400000);
const inp = 'w-full px-3 py-2 rounded-lg border border-[#e2e2e2] text-[13px] outline-none focus:border-[#161616] bg-white disabled:bg-[#f7f7f5]';
const lbl = 'text-[11px] font-bold uppercase tracking-wider text-[#767676]';

/**
 * Pallino dell'account: le società del gruppo tengono il colore d'identità (§10),
 * i clienti terzi sono TUTTI grigi — non sono società del gruppo e un colore
 * proprio li farebbe leggere come tali.
 */
const dotOf = (acc: MktAccount) => (acc.kind === 'cliente' ? '#8a8a8a' : acc.color || '#8a8a8a');

/** Post dell'account: match per id (nuovo) o per nome (legacy label). */
const postsOf = (acc: MktAccount, posts: EditorialPost[]) =>
  posts.filter((p) => p.channel === acc.id || p.channel === acc.name);

/** Salute account (PDF "Centro Marketing": Regolare/Attenzione/Critico). */
function healthOf(acc: MktAccount, posts: EditorialPost[]) {
  const mine = postsOf(acc, posts);
  const t = todayISO();
  const past = mine.filter((p) => p.dateISO <= t && (p.status === 'pubblicato' || p.dateISO < t)).map((p) => p.dateISO).sort();
  const future = mine.filter((p) => p.dateISO >= t && p.status !== 'pubblicato').map((p) => p.dateISO).sort();
  const lastPub = past[past.length - 1] || null;
  const nextPub = future[0] || null;
  const sinceLast = lastPub ? daysAgo(lastPub) : Infinity;
  let state: 'regolare' | 'attenzione' | 'critico' = 'regolare';
  if (sinceLast > 14 && !nextPub) state = 'critico';
  else if (sinceLast > 7 || !nextPub) state = 'attenzione';
  const inLavorazione = mine.filter((p) => p.status === 'idea' || p.status === 'bozza').length;
  return { lastPub, nextPub, state, inLavorazione, total: mine.length };
}
const HEALTH: Record<'regolare' | 'attenzione' | 'critico', { label: string; color: string; bg: string }> = {
  regolare: { label: 'Regolare', color: '#059669', bg: '#ecfdf5' },
  attenzione: { label: 'Attenzione', color: '#b45309', bg: '#fffbeb' },
  critico: { label: 'Critico', color: '#e11d48', bg: '#fff1f2' },
};

/** Metriche per piattaforma (dal modello Excel dei PDF). */
export const KPI_METRICS: Record<MktKpiPlatform, { key: string; label: string }[]> = {
  instagram: [
    { key: 'followers', label: 'Follower' }, { key: 'interazioni', label: 'Interazioni' },
    { key: 'visualizzazioni', label: 'Visualizzazioni' }, { key: 'post', label: 'Post' },
    { key: 'storie', label: 'Storie' }, { key: 'sponsorizzata', label: 'Sponsorizzata €' }, { key: 'lead', label: 'Lead' },
  ],
  facebook: [
    { key: 'followers', label: 'Follower' }, { key: 'interazioni', label: 'Interazioni' },
    { key: 'visualizzazioni', label: 'Visualizzazioni' }, { key: 'post', label: 'Post' },
    { key: 'storie', label: 'Storie' }, { key: 'sponsorizzata', label: 'Sponsorizzata €' }, { key: 'lead', label: 'Lead' },
  ],
  google: [
    { key: 'visualizzazioni', label: 'Visualizzazioni' }, { key: 'clickSito', label: 'Click sito' },
    { key: 'indicazioni', label: 'Indicazioni' }, { key: 'chiamate', label: 'Chiamate' },
  ],
  sito: [
    { key: 'utentiAttivi', label: 'Utenti attivi' }, { key: 'nuoviUtenti', label: 'Nuovi utenti' },
    { key: 'sessioni', label: 'Sessioni' }, { key: 'interazioni', label: 'Interazioni' },
    { key: 'lead', label: 'Lead' }, { key: 'stranieriPct', label: '% stranieri' },
  ],
};
const KPI_PLATFORMS: { id: MktKpiPlatform; label: string }[] = [
  { id: 'instagram', label: 'Instagram' }, { id: 'facebook', label: 'Facebook' },
  { id: 'google', label: 'Google' }, { id: 'sito', label: 'Sito web' },
];
const EXP_CATEGORIES: { id: MktExpense['category']; label: string }[] = [
  { id: 'sponsorizzata', label: 'Sponsorizzata' }, { id: 'gadget', label: 'Gadget' },
  { id: 'evento', label: 'Evento' }, { id: 'stampa', label: 'Stampa' },
  { id: 'software', label: 'Software' }, { id: 'altro', label: 'Altro' },
];
const kpiId = (acc: string, pf: MktKpiPlatform, ym: string) => `${acc}__${pf}__${ym}`;
const mkExpId = () => `exp-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ---------------------------------------------------------------- props
interface Props {
  accounts: MktAccount[];              // 5 società (sempre presenti) + clienti terzi
  posts: EditorialPost[];
  kpi: MktKpiEntry[];
  expenses: MktExpense[];
  reports: MktMonthlyReport[];
  extras: SocMktItem[];                // eventi/gadget/blog (nodo socMkt, soc = accountId)
  quotes: Quote[];                     // preventivi Strategico (report riunione)
  rubrica: { id: string; name: string }[];
  importProjects?: EditorialImportProject[];
  // Altro → comunicazioni in uscita + foto cantieri
  contacts?: MktContact[];             // rubrica con consensi risolti (destinatari)
  cantierePhotos?: MktCantierePhoto[]; // foto cantieri per account-società
  outreach?: MktOutreach[];            // storico newsletter/ricorrenze/recensioni
  onSaveOutreach?: (o: MktOutreach) => void;
  onDeleteOutreach?: (id: string) => void;
  color?: string;
  canEdit?: boolean;
  onSaveAccount?: (a: MktAccount) => void;
  onDeleteAccount?: (id: string) => void;
  onSavePost?: (p: EditorialPost) => void;
  onDeletePost?: (id: string) => void;
  onSaveKpi?: (k: MktKpiEntry) => void;
  onSaveExpense?: (e: MktExpense) => void;
  onDeleteExpense?: (id: string) => void;
  onRegisterExpense?: (e: MktExpense) => void;  // → fattura passiva in Contabilità
  onSaveReport?: (r: MktMonthlyReport) => void;
  onSaveExtra?: (i: SocMktItem) => void;
  onDeleteExtra?: (id: string) => void;
  // Preventivi dell'area (stesso nodo quotes, division strategico)
  clientsMap?: Record<string, ClientRecord>;
  allProjects?: Project[];
  priceList?: PriceItem[];
  quoteChoices?: Record<string, QuoteClientChoice>;
  members?: { uid: string; name: string }[];
  onSaveQuote?: (q: Quote) => void;
  onSetQuoteStatus?: (id: string, status: Quote['status']) => void;
  onArchiveQuote?: (id: string, archived: boolean) => void;
  onShareQuote?: (q: Quote) => void;
  onSaveClient?: (c: ClientRecord) => void;
  onSavePriceList?: (arr: PriceItem[]) => void;
  // Chat con i clienti terzi (nodo mktChat) + account portale collegabili
  chats?: Record<string, MktChatMessage[]>;
  meUid?: string;
  portalUsers?: { uid: string; name: string; email?: string | null }[];
  onSendChat?: (accountId: string, text: string) => void;
  // Rubrica dell'account (i clienti del cliente)
  clientContacts?: MktClientContact[];
  onSaveClientContact?: (c: MktClientContact) => void;
  onSaveClientContacts?: (list: MktClientContact[]) => void;
  onDeleteClientContact?: (accountId: string, id: string) => void;
  // Notifiche per account: "letto fino a" dell'utente
  mktSeen?: Record<string, number>;
  onSeen?: (accountId: string, at: number) => void;
  // Archivio contenuti (nodo mktAssets)
  assets?: MktAsset[];
  onSaveAsset?: (a: MktAsset) => void;
  onDeleteAsset?: (id: string) => void;
  // Cestino e archivio dell'area
  trash?: TrashItem[];
  onRestoreTrash?: (t: TrashItem) => void;
  onTrashDeleteForever?: (t: TrashItem) => void;
}

type WsTab = 'panoramica' | 'rubrica' | 'notifiche' | 'chat' | 'calendario' | 'workflow' | 'kpi' | 'campagne' | 'date' | 'archivio' | 'spese' | 'report' | 'eventi' | 'blog' | 'recensioni';
const WS_TABS: { id: WsTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'panoramica', label: 'Scheda cliente', icon: LayoutGrid },
  { id: 'rubrica', label: 'Rubrica', icon: Users },
  { id: 'chat', label: 'Chat', icon: MessageCircle },
  { id: 'calendario', label: 'Calendario', icon: CalendarIcon },
  { id: 'workflow', label: 'Workflow', icon: ListChecks },
  { id: 'campagne', label: 'Campagne', icon: Megaphone },
  { id: 'date', label: 'Date importanti', icon: CalendarHeart },
  { id: 'archivio', label: 'Archivio', icon: FolderOpen },
  { id: 'blog', label: 'Blog e newsletter', icon: Newspaper },
  { id: 'eventi', label: 'Eventi e gadget', icon: Gift },
  { id: 'recensioni', label: 'Recensioni', icon: Star },
  { id: 'kpi', label: 'KPI', icon: BarChart3 },
  { id: 'spese', label: 'Spese', icon: Wallet },
  { id: 'report', label: 'Report', icon: FileText },
];
/** Flusso di lavoro: produco → misuro → presento. */
const WS_GROUPS: { id: string; label: string; tabs: WsTab[] }[] = [
  { id: 'panoramica', label: 'Panoramica', tabs: ['panoramica', 'chat'] },
  { id: 'produzione', label: 'Produzione', tabs: ['calendario', 'workflow', 'campagne', 'date', 'archivio', 'blog', 'eventi', 'recensioni'] },
  { id: 'analisi', label: 'Analisi', tabs: ['kpi', 'spese'] },
  { id: 'report', label: 'Report', tabs: ['report'] },
];
const groupOf = (t: WsTab) => WS_GROUPS.find((g) => g.tabs.includes(t)) || null;

// ============================================================================
/** Totale della sponsorizzata di un post (giornaliero × giorni oppure totale). */
const sponsorTotal = (p: EditorialPost) => {
  const sp = p.sponsor; if (!sp) return 0;
  if (sp.budgetType === 'totale') return sp.budget || 0;
  const days = sp.end ? Math.max(1, Math.round((new Date(`${sp.end}T12:00:00`).getTime() - new Date(`${p.dateISO}T12:00:00`).getTime()) / 86400000) + 1) : 1;
  return (sp.budget || 0) * days;
};

export const MarketingHub: React.FC<Props> = (props) => {
  const { accounts, posts, color = '#b45309', canEdit = false } = props;
  // Contenuti SPONSORIZZATI in pubblicazione → campagna "spons-<post>" nell'account + spesa "spons-<post>".
  const sponsSig = React.useRef<Record<string, string>>({});
  React.useEffect(() => {
    if (!canEdit || !props.onSaveAccount) return;
    const perAcc: Record<string, { acc: MktAccount; camps: MktPaidCampaign[] }> = {};
    posts.forEach((p) => {
      const sp = p.sponsor;
      if (!sp?.enabled || !(p.status === 'pubblicato' || p.workflow?.pubblicazione)) return;
      const acc = accounts.find((a) => a.id === p.channel || a.name === p.channel);
      if (!acc) return;
      const cid = `spons-${p.id}`;
      const old = (acc.campaigns || []).find((c) => c.id === cid);
      const tot = Math.round(sponsorTotal(p) * 100) / 100;
      const media = (p.media || []).map((m) => ({ url: m.url, name: m.name || undefined }));
      const base: MktPaidCampaign = {
        ...(old || {}),
        id: cid, name: `Sponsorizzata · ${p.topic || p.caption?.slice(0, 40) || 'post'}`, platform: p.platform || 'Meta (Instagram + Facebook)',
        goal: sp.goal || 'Interazioni', status: old && old.status !== 'bozza' ? old.status : 'attiva',
        start: p.dateISO, startTime: p.time || '09:00', end: sp.end || p.dateISO, endTime: '23:59',
        budgetType: sp.budgetType || 'giornaliero', budget: sp.budget ?? null,
        audience: { ...(old?.audience || {}), location: sp.location || '', ageMin: sp.ageMin ?? null, ageMax: sp.ageMax ?? null, interests: sp.interests || '' },
        ads: [{ id: `ad-${p.id}`, name: 'Contenuto del calendario', format: (p.media || []).some((m) => m.type === 'video') ? 'video' : (p.media || []).length > 1 ? 'carosello' : 'immagine', media, primaryText: [p.caption, p.hashtags].filter(Boolean).join('\n\n'), headline: p.topic || '', cta: sp.cta || 'Scopri di più', url: sp.url || '' }],
        spent: old?.spent ?? tot, spentRegistered: tot,
        clientApprovedAt: old?.clientApprovedAt ?? (p.updatedAt || Date.now()),
        notes: old?.notes ?? 'Creata dal calendario editoriale (contenuto sponsorizzato).',
        createdAt: old?.createdAt || Date.now(),
      };
      const sig = JSON.stringify({ ...base, spent: 0, updatedAt: 0 });
      // spesa collegata (mese del post)
      const eid = `spons-${p.id}`;
      const oldE = (props.expenses || []).find((e) => e.id === eid);
      if (props.onSaveExpense && tot > 0 && (!oldE || Math.abs((oldE.amount || 0) - tot) > 0.009 || oldE.accountId !== acc.id)) {
        if (sponsSig.current[`e-${eid}`] !== String(tot)) {
          sponsSig.current[`e-${eid}`] = String(tot);
          props.onSaveExpense({ id: eid, accountId: acc.id, date: `${p.dateISO.slice(0, 7)}-01`, category: 'sponsorizzata', description: `Sponsorizzata: ${p.topic || 'contenuto'}${p.platform ? ` · ${p.platform}` : ''}`, amount: tot, createdAt: oldE?.createdAt || Date.now() });
        }
      }
      const oldSig = old ? JSON.stringify({ ...old, spent: 0, updatedAt: 0 }) : '';
      if (old && oldSig === sig) return;
      if (sponsSig.current[cid] === sig) return;
      sponsSig.current[cid] = sig;
      const entry = perAcc[acc.id] || { acc, camps: [...(acc.campaigns || [])] };
      const i = entry.camps.findIndex((c) => c.id === cid);
      if (i >= 0) entry.camps[i] = { ...base, updatedAt: Date.now() }; else entry.camps.push({ ...base, updatedAt: Date.now() });
      perAcc[acc.id] = entry;
    });
    Object.values(perAcc).forEach(({ acc, camps }) => props.onSaveAccount!({ ...acc, campaigns: camps }));
  }, [posts, accounts, props.expenses, canEdit]); // eslint-disable-line react-hooks/exhaustive-deps
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<WsTab>('panoramica');
  const [showCestino, setShowCestino] = React.useState(false);
  const [showPreventivi, setShowPreventivi] = React.useState(false);
  const active = accounts.find((a) => a.id === activeId) || null;

  const open = (id: string, t: WsTab = 'panoramica') => { setActiveId(id); setTab(t); };

  if (showPreventivi) {
    return (
      <div className="flex flex-col gap-4 text-left">
        <div className="flex items-center gap-3">
          <button onClick={() => setShowPreventivi(false)} className="w-9 h-9 rounded-xl border border-[#e2e2e2] bg-white hover:bg-[#f5f5f3] flex items-center justify-center cursor-pointer" title="Area Marketing"><ArrowLeft className="w-4 h-4" /></button>
          <span className="text-[12.5px] font-bold text-[#767676]">Area Marketing</span>
        </div>
        <MktPreventivi
          quotes={props.quotes}
          clients={props.clientsMap || {}}
          projects={props.allProjects || []}
          priceList={props.priceList}
          choices={props.quoteChoices}
          members={props.members}
          canEdit={canEdit}
          onSaveQuote={props.onSaveQuote}
          onSetStatus={props.onSetQuoteStatus}
          onArchive={props.onArchiveQuote}
          onShare={props.onShareQuote}
          onSaveClient={props.onSaveClient}
          onSavePriceList={props.onSavePriceList}
        />
      </div>
    );
  }
  if (showCestino) {
    const accName = (ch: string) => accounts.find((a) => a.id === ch || a.name === ch)?.name || ch;
    return (
      <div className="flex flex-col gap-4 text-left">
        <div className="flex items-center gap-3">
          <button onClick={() => setShowCestino(false)} className="w-9 h-9 rounded-xl border border-[#e2e2e2] bg-white hover:bg-[#f5f5f3] flex items-center justify-center cursor-pointer" title="Area Marketing"><ArrowLeft className="w-4 h-4" /></button>
          <h2 className="text-[20px] font-black tracking-tight text-[#161616]">Cestino e archivio · Marketing</h2>
        </div>
        <HubCestino
          sections={['editorial', 'mkt-account', 'mkt-spesa']}
          trash={props.trash || []}
          archived={posts
            .filter((p) => p.status === 'pubblicato')
            .sort((a, b) => b.dateISO.localeCompare(a.dateISO))
            .map((p) => ({
              id: p.id,
              label: p.topic || p.caption || 'Contenuto',
              meta: `${accName(p.channel)} · ${new Date(p.dateISO).toLocaleDateString('it-IT', { day: '2-digit', month: 'long', year: 'numeric' })}${p.platform ? ` · ${p.platform}` : ''}`,
            }))}
          archiveHint="Contenuti già pubblicati (lo storico del piano editoriale)."
          canEdit={canEdit}
          onRestore={props.onRestoreTrash}
          onDeleteForever={props.onTrashDeleteForever}
        />
      </div>
    );
  }
  if (active) {
    return (
      <Workspace
        {...props}
        account={active}
        tab={tab}
        onTab={setTab}
        onBack={() => setActiveId(null)}
      />
    );
  }
  return <Centro {...props} onOpen={open} color={color} canEdit={canEdit} onOpenCestino={() => setShowCestino(true)} onOpenPreventivi={() => setShowPreventivi(true)} />;
};

// ============================================================================
// LIVELLO 1 — CENTRO MARKETING
// ============================================================================
const Centro: React.FC<Props & { onOpen: (id: string, tab?: WsTab) => void; onOpenCestino?: () => void; onOpenPreventivi?: () => void }> = ({
  accounts, posts, expenses, quotes, reports, rubrica, color = '#b45309', canEdit = false,
  onSaveAccount, onSaveReport, onOpen, onOpenCestino, onOpenPreventivi, ...rest
}) => {
  const props = rest as Props;
  const [adding, setAdding] = React.useState(false);
  const [showReport, setShowReport] = React.useState(false);
  const t = todayISO();
  const ym = ymNow();

  const health = React.useMemo(() => {
    const m: Record<string, ReturnType<typeof healthOf>> = {};
    accounts.forEach((a) => { m[a.id] = healthOf(a, posts); });
    return m;
  }, [accounts, posts]);

  const todayPosts = posts.filter((p) => p.dateISO === t);
  const pendingApproval = posts.filter((p) => p.dateISO >= t && p.workflow?.revisione && !p.workflow?.approvazione);
  const noPlan = accounts.filter((a) => (a.active !== false) && !health[a.id]?.nextPub);
  const monthSpend = expenses.filter((e) => (e.date || '').slice(0, 7) === ym).reduce((s, e) => s + (e.amount || 0), 0);

  const societa = accounts.filter((a) => a.kind === 'societa');
  const clienti = accounts.filter((a) => a.kind === 'cliente').sort((a, b) => a.name.localeCompare(b.name));
  const [cliQ, setCliQ] = React.useState('');
  const [cliView, setCliView] = React.useState<'griglia' | 'elenco'>('griglia');
  const [onlyNoPlan, setOnlyNoPlan] = React.useState(false);
  const noPlanIds = new Set(noPlan.map((a) => a.id));
  const societaShown = onlyNoPlan ? societa.filter((a) => noPlanIds.has(a.id)) : societa;
  const cliShown = clienti
    .filter((a) => !onlyNoPlan || noPlanIds.has(a.id))
    .filter((a) => !cliQ.trim() || a.name.toLowerCase().includes(cliQ.trim().toLowerCase()));
  /** Data importante entro il preavviso (mostrata sulla card al posto del vecchio box avvisi). */
  const unreadOf = (a: MktAccount) => {
    const seen = (props.mktSeen || {})[a.id] || 0;
    return buildMktNotifs(a, { meUid: props.meUid || '', messages: (props.chats || {})[a.id] || [], assets: props.assets || [], photos: props.cantierePhotos || [], posts: postsOf(a, posts) }).filter((n) => n.at > seen).length;
  };
  const soonOf = (a: MktAccount) => {
    const r = upcomingDates(a, 60).filter((x) => daysUntil(x.next) <= (x.d.remindDays ?? 14)).sort((x, y) => x.next.localeCompare(y.next))[0];
    if (!r) return null;
    const dd = daysUntil(r.next);
    return `${r.d.title} ${dd === 0 ? 'oggi' : dd === 1 ? 'domani' : `tra ${dd} gg`}`;
  };

  return (
    <div className="flex flex-col gap-5 text-left">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-[22px] font-black tracking-tight text-[#161616] inline-flex items-center gap-2">
            <Megaphone className="w-5.5 h-5.5 text-[#161616]" /> Area Marketing
          </h2>
          <p className="text-[12.5px] text-[#6b6b6b] font-semibold mt-1">
            Tutti gli account gestiti da Strategico: società del gruppo + clienti terzi. Ogni account ha il suo workspace.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {onOpenCestino && (
            <button onClick={onOpenCestino} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#e2e2e2] hover:border-[#161616] text-[#161616] text-[12px] font-bold cursor-pointer">
              <Trash2 className="w-4 h-4" /> Cestino e archivio
            </button>
          )}
          {onOpenPreventivi && (
            <button onClick={onOpenPreventivi} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#e2e2e2] hover:border-[#161616] text-[#161616] text-[12.5px] font-bold cursor-pointer">
              <FileText className="w-4 h-4" /> Preventivi{quotes.filter((q) => !q.archived && (q.status === 'elaborato' || q.status === 'in_attesa')).length ? ` · ${quotes.filter((q) => !q.archived && (q.status === 'elaborato' || q.status === 'in_attesa')).length}` : ''}
            </button>
          )}
          <button onClick={() => setShowReport(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#e2e2e2] hover:border-[#161616] text-[#161616] text-[12.5px] font-bold cursor-pointer">
            <Printer className="w-4 h-4" /> Report riunione
          </button>
          {canEdit && (
            <button onClick={() => setAdding(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none">
              <UserPlus className="w-4 h-4" /> Nuovo cliente
            </button>
          )}
        </div>
      </div>

      {/* Dashboard giornaliera */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { l: 'Oggi in pubblicazione', v: String(todayPosts.length), c: todayPosts.length ? '#4338ca' : undefined },
          { l: 'In attesa di approvazione', v: String(pendingApproval.length), c: pendingApproval.length ? '#b45309' : undefined },
          { l: 'Account senza programmazione', v: String(noPlan.length), c: noPlan.length ? '#e11d48' : undefined },
          { l: 'Spese del mese', v: eur(monthSpend) },
        ].map((k) => {
          const filt = k.l === 'Account senza programmazione';
          const on = filt && onlyNoPlan;
          const body = (
            <>
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#a0a0a0]">{k.l}</p>
              <p className="text-[20px] font-black mt-1 leading-none" style={{ color: k.c || '#161616' }}>{k.v}</p>
              {filt && noPlan.length > 0 && <p className="text-[11px] font-bold text-[#767676] mt-1.5">{on ? 'Filtro attivo · mostra tutti' : 'Tocca per vederli'}</p>}
            </>
          );
          return filt && noPlan.length > 0 ? (
            <button key={k.l} onClick={() => setOnlyNoPlan((v) => !v)} className={`text-left bg-white border rounded-[18px] p-4 shadow-sm cursor-pointer hover:shadow-md transition-shadow ${on ? 'border-[#161616] ring-2 ring-[#161616]' : 'border-[#e2e2e2]'}`}>{body}</button>
          ) : (
            <div key={k.l} className="bg-white border border-[#e2e2e2] rounded-[18px] p-4 shadow-sm">{body}</div>
          );
        })}
      </div>

      {/* Account: società del gruppo */}
      <div>
        {onlyNoPlan && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-[14px] bg-[#161616] text-white px-4 py-2.5">
            <span className="text-[12.5px] font-bold">Solo gli account senza programmazione ({noPlan.length})</span>
            <button onClick={() => setOnlyNoPlan(false)} className="text-[12px] font-bold text-white/80 hover:text-white bg-transparent border-none cursor-pointer underline">Mostra tutti</button>
          </div>
        )}
        <p className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676] mb-2">Società del gruppo</p>
        {societaShown.length === 0 ? (
          <p className="text-[12.5px] text-[#767676] bg-white border border-[#e2e2e2] rounded-[20px] p-4 text-center">Tutte le società hanno contenuti programmati.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {societaShown.map((a) => <AccountCard key={a.id} acc={a} h={health[a.id]} soon={soonOf(a)} unread={unreadOf(a)} onOpen={onOpen} />)}
          </div>
        )}
      </div>

      {/* Account: clienti terzi */}
      <div>
        <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
          <p className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676]">Clienti terzi{clienti.length ? ` · ${clienti.length}` : ''}</p>
          {clienti.length > 0 && (
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-[#9a9a9a] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input value={cliQ} onChange={(e) => setCliQ(e.target.value)} placeholder="Cerca cliente…" className="pl-8 pr-3 py-1.5 rounded-xl border border-[#e2e2e2] text-[12.5px] outline-none focus:border-[#161616] bg-white w-[200px]" />
              </div>
              <div className="pillbar inline-flex items-center bg-[#f0f0f0] border border-[#e2e2e2] p-[3px] rounded-full gap-[2px]">
                {([['griglia', LayoutGrid, 'Griglia'], ['elenco', List, 'Elenco']] as const).map(([id, Icon, l]) => (
                  <button key={id} onClick={() => setCliView(id)} title={l} className={`inline-flex items-center gap-1 text-[11.5px] font-bold px-2.5 py-1.5 rounded-full cursor-pointer border-none ${cliView === id ? 'bg-[#161616] text-white' : 'text-[#8a8a8a] bg-transparent hover:text-[#161616]'}`}><Icon className="w-3.5 h-3.5" /> {l}</button>
                ))}
              </div>
            </div>
          )}
        </div>
        {clienti.length === 0 ? (
          <p className="text-[13px] text-[#767676] bg-white border border-[#e2e2e2] rounded-[20px] p-6 text-center">
            Nessun cliente terzo. {canEdit ? 'Aggiungilo con "Nuovo cliente".' : ''}
          </p>
        ) : cliShown.length === 0 ? (
          <p className="text-[13px] text-[#767676] bg-white border border-[#e2e2e2] rounded-[20px] p-6 text-center">{onlyNoPlan && !cliQ.trim() ? 'Tutti i clienti hanno contenuti programmati.' : `Nessun cliente trovato per "${cliQ}".`}</p>
        ) : cliView === 'griglia' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {cliShown.map((a) => <AccountCard key={a.id} acc={a} h={health[a.id]} soon={soonOf(a)} unread={unreadOf(a)} onOpen={onOpen} />)}
          </div>
        ) : (
          <div className="bg-white border border-[#e2e2e2] rounded-[20px] overflow-hidden">
            <div className="hidden md:grid grid-cols-[2fr_1fr_1fr_1fr_1fr] gap-3 px-4 py-2 bg-[#f7f6f4] border-b border-[#eee] text-[10.5px] font-extrabold uppercase tracking-wider text-[#767676]">
              <span>Cliente</span><span>Stato</span><span>Ultimo post</span><span>Prossima</span><span>In lavorazione</span>
            </div>
            {cliShown.map((a) => {
              const h = health[a.id]; const st = HEALTH[h?.state || 'regolare'];
              return (
                <button key={a.id} onClick={() => onOpen(a.id)} className={`w-full text-left grid grid-cols-2 md:grid-cols-[2fr_1fr_1fr_1fr_1fr] gap-x-3 gap-y-1 items-center px-4 py-2.5 border-b border-[#f2f2f2] last:border-b-0 bg-white hover:bg-[#faf9f7] cursor-pointer border-x-0 border-t-0 ${a.active === false ? 'opacity-60' : ''}`}>
                  <span className="min-w-0 inline-flex items-center gap-2 col-span-2 md:col-span-1">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: dotOf(a) }} />
                    <b className="text-[13px] text-[#161616] truncate">{a.name}</b>
                    {a.active === false && <span className="text-[10.5px] text-[#8f8f8f] font-bold">sospeso</span>}
                    {soonOf(a) && <span className="text-[10.5px] font-bold text-amber-800 bg-amber-50 rounded px-1.5 py-0.5 shrink-0">★ {soonOf(a)}</span>}
                    {!a.liberatoria && <span title="Manca la liberatoria: non pubblicare nulla" className="text-[10px] font-extrabold text-rose-600 inline-flex items-center gap-0.5 shrink-0"><Ban className="w-3 h-3" /> NO LIBERATORIA</span>}
                  </span>
                  <span><span className="text-[10.5px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full" style={{ color: st.color, background: st.bg }}>{st.label}</span></span>
                  <span className="text-[12px] text-[#555] font-semibold"><span className="md:hidden text-[#8f8f8f]">Ultimo post: </span>{h?.lastPub ? dISO(h.lastPub) : '—'}</span>
                  <span className="text-[12px] text-[#555] font-semibold"><span className="md:hidden text-[#8f8f8f]">Prossima: </span>{h?.nextPub ? dISO(h.nextPub) : '—'}</span>
                  <span className="text-[12px] text-[#555] font-semibold"><span className="md:hidden text-[#8f8f8f]">In lavorazione: </span>{h?.inLavorazione ?? 0}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* CALENDARIO EDITORIALE AGGREGATO — tutti i canali insieme, SOLA consultazione:
          la gestione operativa resta nel workspace di ogni account. */}
      <div className="border-t border-[#e6e6e6] pt-4">
        <EditorialCalendar
          posts={posts}
          channels={accounts.map((a) => ({ key: a.id, label: a.name, color: dotOf(a) }))}
          color={color}
          canEdit={false}
          initialChannel="Tutti"
        />
      </div>

      {adding && canEdit && (
        <NewClientModal
          rubrica={rubrica}
          existing={accounts}
          onClose={() => setAdding(false)}
          onCreate={(a) => { onSaveAccount?.(a); setAdding(false); onOpen(a.id); }}
        />
      )}
      {showReport && (
        <MeetingReport
          accounts={accounts}
          posts={posts}
          expenses={expenses}
          quotes={quotes}
          reports={reports}
          canEdit={canEdit}
          onSaveReport={onSaveReport}
          onClose={() => setShowReport(false)}
        />
      )}
    </div>
  );
};

const AccountCard: React.FC<{ acc: MktAccount; h?: ReturnType<typeof healthOf>; soon?: string | null; unread?: number; onOpen: (id: string) => void }> = ({ acc, h, soon, unread = 0, onOpen }) => {
  const st = HEALTH[h?.state || 'regolare'];
  const inactive = acc.active === false;
  return (
    <button
      onClick={() => onOpen(acc.id)}
      className={`text-left bg-white border border-[#e2e2e2] rounded-[20px] p-3.5 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all cursor-pointer flex flex-col gap-2 min-w-0 ${inactive ? 'opacity-60' : ''}`}
    >
      <span className="inline-flex items-center gap-2 min-w-0">
        <span className="w-3 h-3 rounded-full shrink-0" style={{ background: dotOf(acc) }} />
        <b className="text-[14px] text-[#161616] truncate">{acc.name}</b>
        {unread > 0 && <span title={`${unread} notifiche nuove`} className="ml-auto min-w-[18px] h-[18px] px-1 rounded-full bg-[#e11d48] text-white text-[10.5px] font-extrabold flex items-center justify-center shrink-0">{unread}</span>}
      </span>
      <span className="self-start text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full" style={{ color: st.color, background: st.bg }}>{st.label}</span>
      <div className="flex flex-col gap-0.5 text-[11.5px] text-[#6b6b6b] font-semibold">
        <span className="flex justify-between gap-2"><span>Ultimo post</span><b className="text-[#555]">{h?.lastPub ? dISO(h.lastPub) : '—'}</b></span>
        <span className="flex justify-between gap-2"><span>Prossima</span><b className="text-[#555]">{h?.nextPub ? dISO(h.nextPub) : '—'}</b></span>
        <span className="flex justify-between gap-2"><span>In lavorazione</span><b className="text-[#555]">{h?.inLavorazione ?? 0}</b></span>
      </div>
      <span className="text-[11px] text-[#8f8f8f] font-semibold">{acc.kind === 'societa' ? 'Società' : 'Cliente terzo'}{inactive ? ' · sospeso' : ''}</span>
      {soon && <span className="text-[10.5px] font-bold text-amber-800 bg-amber-50 rounded px-1.5 py-0.5 truncate">★ {soon}</span>}
      {acc.kind === 'cliente' && !acc.liberatoria && (
        <p className="text-[10.5px] font-extrabold text-rose-600 inline-flex items-center gap-1 leading-tight"><Ban className="w-3 h-3 shrink-0" /> NON PUBBLICARE — manca la liberatoria</p>
      )}
    </button>
  );
};

const NewClientModal: React.FC<{
  rubrica: { id: string; name: string }[];
  existing: MktAccount[];
  onClose: () => void;
  onCreate: (a: MktAccount) => void;
}> = ({ rubrica, existing, onClose, onCreate }) => {
  const [name, setName] = React.useState('');
  const [recId, setRecId] = React.useState('');
  const usedRec = new Set(existing.map((a) => a.clientRecordId).filter(Boolean));
  const create = () => {
    const rec = rubrica.find((r) => r.id === recId);
    const nm = (rec?.name || name).trim();
    if (!nm) return;
    onCreate({
      id: `acc-${Date.now().toString(36)}`, kind: 'cliente', name: nm,
      clientRecordId: rec?.id || null, color: null, active: true,   // pallino grigio: vedi dotOf
      liberatoria: false, createdAt: Date.now(),
    });
  };
  return (
    <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-[24px] w-full max-w-md p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[16px] font-extrabold text-[#161616]">Nuovo cliente marketing</h3>
          <button onClick={onClose} className="w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-500 cursor-pointer bg-transparent border-none"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1"><span className={lbl}>Dalla rubrica clienti</span>
            <select value={recId} onChange={(e) => { setRecId(e.target.value); }} className={inp}>
              <option value="">— scegli dalla rubrica —</option>
              {rubrica.map((r) => <option key={r.id} value={r.id} disabled={usedRec.has(r.id)}>{r.name}{usedRec.has(r.id) ? ' (già gestito)' : ''}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1"><span className={lbl}>Oppure nome libero</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Es. Masseria Le Fabriche" className={inp} disabled={!!recId} />
          </label>
          <p className="text-[12px] text-[#767676]">La liberatoria parte come <b>non concessa</b>: finché non la attivi dalla scheda, sull'account compare "NON PUBBLICARE NULLA".</p>
          <button onClick={create} disabled={!recId && !name.trim()} className="px-4 py-2.5 rounded-xl bg-[#161616] hover:bg-black text-white text-[13px] font-bold cursor-pointer border-none disabled:opacity-40">Crea account</button>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// LIVELLO 2 — WORKSPACE ACCOUNT
// ============================================================================
const Workspace: React.FC<Props & { account: MktAccount; tab: WsTab; onTab: (t: WsTab) => void; onBack: () => void }> = (p) => {
  const { account: acc, tab, onTab, onBack, posts, color = '#b45309', canEdit = false } = p;
  const h = healthOf(acc, posts);
  const st = HEALTH[h.state];
  const noLib = acc.kind === 'cliente' && !acc.liberatoria;
  const accChannel = [{ key: acc.id, label: acc.name, color: dotOf(acc) }];
  const accPosts = postsOf(acc, posts);
  const notifs = React.useMemo(() => buildMktNotifs(acc, { meUid: p.meUid || '', messages: (p.chats || {})[acc.id] || [], assets: p.assets || [], photos: p.cantierePhotos || [], posts: accPosts }), [acc, p.meUid, p.chats, p.assets, p.cantierePhotos, accPosts]);
  const [seenLocal, setSeenLocal] = React.useState<number | null>(null);
  const seenAt = seenLocal ?? (p.mktSeen || {})[acc.id] ?? 0;
  const [seenView, setSeenView] = React.useState(0);       // soglia mostrata mentre si legge
  const unread = notifs.filter((n) => n.at > seenAt).length;
  React.useEffect(() => {
    if (tab !== 'notifiche') return;
    setSeenView(seenAt);
    const now = Date.now();
    setSeenLocal(now);
    p.onSeen?.(acc.id, now);
  }, [tab, acc.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const contactsN = (p.clientContacts || []).filter((c) => c.accountId === acc.id).length;

  return (
    <div className="flex flex-col gap-4 text-left">
      {/* Header workspace */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={onBack} className="w-9 h-9 rounded-xl border border-[#e2e2e2] bg-white hover:bg-[#f5f5f3] flex items-center justify-center cursor-pointer shrink-0" title="Area Marketing">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h2 className="text-[20px] font-black tracking-tight text-[#161616] inline-flex items-center gap-2 truncate">
              <span className="w-3 h-3 rounded-full shrink-0" style={{ background: dotOf(acc) }} />
              {acc.name}
            </h2>
            <p className="text-[11.5px] text-[#6b6b6b] font-semibold">
              {acc.kind === 'societa' ? 'Società del gruppo' : 'Cliente terzo'} ·{' '}
              <span style={{ color: st.color }} className="font-extrabold">{st.label}</span>
              {h.nextPub ? ` · prossima pubblicazione ${dISO(h.nextPub)}` : ' · nessuna pubblicazione programmata'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button onClick={() => onTab('rubrica')} className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[12.5px] font-bold cursor-pointer border ${tab === 'rubrica' ? 'bg-[#161616] text-white border-[#161616]' : 'bg-white text-[#161616] border-[#e2e2e2] hover:border-[#161616]'}`}><Users className="w-4 h-4" /> Rubrica{contactsN ? <span className={tab === 'rubrica' ? 'text-white/60' : 'text-[#a0a0a0]'}>{contactsN}</span> : null}</button>
          <button onClick={() => onTab('notifiche')} className={`relative inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[12.5px] font-bold cursor-pointer border ${tab === 'notifiche' ? 'bg-[#161616] text-white border-[#161616]' : 'bg-white text-[#161616] border-[#e2e2e2] hover:border-[#161616]'}`}><Bell className="w-4 h-4" /> Notifiche{unread > 0 && tab !== 'notifiche' && <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#e11d48] text-white text-[10.5px] font-extrabold flex items-center justify-center">{unread}</span>}</button>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1 flex-wrap">
          {WS_GROUPS.map((g, gi) => {
            const on = groupOf(tab)?.id === g.id;
            return (
              <React.Fragment key={g.id}>
                {gi > 0 && <ChevronRight className="w-3.5 h-3.5 text-[#c0c0c0]" />}
                <button onClick={() => onTab(g.tabs[0])} className={`text-[13px] font-extrabold px-3.5 py-2 rounded-xl cursor-pointer border ${on ? 'bg-[#161616] text-white border-[#161616]' : 'bg-white text-[#555] border-[#e2e2e2] hover:border-[#c0c0c0]'}`}>{g.label}</button>
              </React.Fragment>
            );
          })}
        </div>
        {(groupOf(tab)?.tabs.length || 0) > 1 && (
          <div className="pillbar inline-flex items-center bg-[#f0f0f0] border border-[#e2e2e2] p-[3px] rounded-full gap-[2px] flex-wrap self-start">
            {groupOf(tab)!.tabs.filter((t) => t !== 'chat' || acc.kind === 'cliente').map((id) => {
              const t = WS_TABS.find((x) => x.id === id)!;
              const Icon = t.icon;
              return (
                <button key={id} onClick={() => onTab(id)} className={`inline-flex items-center gap-1.5 text-[12px] font-bold px-2.5 py-1.5 rounded-full cursor-pointer border-none ${tab === id ? 'bg-[#161616] text-white' : 'text-[#8a8a8a] bg-transparent hover:text-[#161616]'}`}>
                  <Icon className="w-3.5 h-3.5" /> {t.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* LIBERATORIA mancante → avviso permanente (PDF) */}
      {noLib && (
        <div className="rounded-[16px] border-2 border-rose-300 bg-rose-50 px-4 py-3 flex items-center gap-2.5">
          <Ban className="w-5 h-5 text-rose-600 shrink-0" />
          <p className="text-[13px] font-extrabold text-rose-700">NON PUBBLICARE NULLA — il cliente non ha firmato la liberatoria. Attivala dalla Panoramica quando arriva.</p>
        </div>
      )}

      {tab === 'panoramica' && <PanoramicaTab {...p} />}
      {tab === 'notifiche' && <NotificheTab acc={acc} items={notifs} seenAt={seenView} onOpen={(t) => onTab(t as WsTab)} />}
      {tab === 'rubrica' && <RubricaTab acc={acc} canEdit={canEdit} contacts={(p.clientContacts || []).filter((c) => c.accountId === acc.id)} onSave={p.onSaveClientContact} onSaveMany={p.onSaveClientContacts} onDelete={p.onDeleteClientContact ? (id) => p.onDeleteClientContact!(acc.id, id) : undefined} />}
      {tab === 'chat' && acc.kind === 'cliente' && (
        <div className="flex flex-col gap-2">
          {acc.kind === 'cliente' && acc.clientUid
            ? <p className="text-[12px] text-[#6b6b6b] font-semibold">Chat con {acc.name}: il cliente la vede nel suo portale e riceve una notifica a ogni messaggio.</p>
            : acc.kind === 'cliente'
              ? <p className="text-[12px] text-amber-900 bg-amber-50 rounded-lg px-3 py-2 font-semibold">Per ora è una chat interna del team. Per includere il cliente collega il suo account del portale nella Scheda cliente.</p>
              : <p className="text-[12px] text-[#6b6b6b] font-semibold">Chat interna del team su {acc.name}: richieste di contenuti, materiale, scadenze.</p>}
          <MktChat messages={(p.chats || {})[acc.id] || []} meUid={p.meUid || ''} otherLabel={acc.kind === 'cliente' && acc.clientUid ? acc.name : 'il team'} canSend={canEdit} onSend={(t) => p.onSendChat?.(acc.id, t)} height="520px" />
        </div>
      )}
      {tab === 'calendario' && (
        <EditorialCalendar
          posts={posts}
          channels={accChannel}
          color={acc.color || color}
          canEdit={canEdit}
          initialChannel={acc.id}
          lockChannel
          importProjects={p.importProjects || []}
          marks={[
            ...upcomingDates(acc).map((r) => ({ dateISO: r.next, label: r.d.title })),
            ...(acc.campaigns || []).filter((c) => c.status !== 'bozza' && effectiveStatus(c) !== 'conclusa').flatMap((c) => [
              ...(c.start ? [{ dateISO: c.start, label: `▶ Avvio ${c.name}` }] : []),
              ...(c.end ? [{ dateISO: c.end, label: `■ Fine ${c.name}` }] : []),
            ]),
          ]}
          onSave={p.onSavePost}
          onDelete={p.onDeletePost}
        />
      )}
      {tab === 'campagne' && <CampagneTab acc={acc} canEdit={canEdit} assets={p.assets || []} onSaveAccount={p.onSaveAccount} onSaveExpense={p.onSaveExpense} />}
      {tab === 'date' && (
        <div className="flex flex-col gap-6">
          <DateTab acc={acc} canEdit={canEdit} onSaveAccount={p.onSaveAccount} onSavePost={p.onSavePost} />
          <div className="border-t border-[#e6e6e6] pt-5"><AltroTab ownContacts={(p.clientContacts || []).filter((c) => c.accountId === acc.id)} only="ricorrenza" acc={acc} canEdit={canEdit} contacts={p.contacts || []} cantierePhotos={[]} outreach={p.outreach || []} onSaveOutreach={p.onSaveOutreach} onDeleteOutreach={p.onDeleteOutreach} onSaveAccount={p.onSaveAccount} onSavePost={p.onSavePost} /></div>
        </div>
      )}
      {tab === 'archivio' && (
        <ArchivioTab
          acc={acc}
          canEdit={canEdit}
          assets={p.assets || []}
          posts={accPosts}
          cantierePhotos={(p.cantierePhotos || []).filter((ph) => ph.division === acc.id)}
          onSaveAsset={p.onSaveAsset}
          onDeleteAsset={p.onDeleteAsset}
          onSavePost={p.onSavePost}
        />
      )}
      {tab === 'workflow' && <WorkflowTab posts={accPosts} canEdit={canEdit} onSave={p.onSavePost} />}
      {tab === 'kpi' && <KpiTab acc={acc} kpi={p.kpi} canEdit={canEdit} onSave={p.onSaveKpi} />}
      {tab === 'spese' && <SpeseTab acc={acc} expenses={p.expenses} canEdit={canEdit} onSave={p.onSaveExpense} onDelete={p.onDeleteExpense} onRegister={p.onRegisterExpense} />}
      {tab === 'report' && (
        <MktPresentazione
          inline
          acc={acc}
          posts={accPosts}
          kpi={p.kpi}
          expenses={p.expenses}
          extras={p.extras}
          assets={p.assets || []}
          metricLabels={KPI_METRICS}
          saved={(p.reports || []).find((r) => r.id === `${acc.id}__pres`) || null}
          canEdit={canEdit}
          onSaveReport={p.onSaveReport}
          onSaveAsset={p.onSaveAsset}
        />
      )}
      {tab === 'eventi' && <ExtrasTab acc={acc} kindTab="eventi" extras={p.extras} canEdit={canEdit} onSave={p.onSaveExtra} onDelete={p.onDeleteExtra} />}
      {tab === 'blog' && (
        <div className="flex flex-col gap-6">
          <ExtrasTab acc={acc} kindTab="blog" extras={p.extras} canEdit={canEdit} onSave={p.onSaveExtra} onDelete={p.onDeleteExtra} />
          <div className="border-t border-[#e6e6e6] pt-5"><AltroTab ownContacts={(p.clientContacts || []).filter((c) => c.accountId === acc.id)} only="newsletter" acc={acc} canEdit={canEdit} contacts={p.contacts || []} cantierePhotos={[]} outreach={p.outreach || []} onSaveOutreach={p.onSaveOutreach} onDeleteOutreach={p.onDeleteOutreach} onSaveAccount={p.onSaveAccount} onSavePost={p.onSavePost} /></div>
        </div>
      )}
      {tab === 'recensioni' && <AltroTab ownContacts={(p.clientContacts || []).filter((c) => c.accountId === acc.id)} only="recensione" acc={acc} canEdit={canEdit} contacts={p.contacts || []} cantierePhotos={[]} outreach={p.outreach || []} onSaveOutreach={p.onSaveOutreach} onDeleteOutreach={p.onDeleteOutreach} onSaveAccount={p.onSaveAccount} onSavePost={p.onSavePost} />}
    </div>
  );
};

// ---------------------------------------------------------------- Panoramica
/** Campi gestiti dalla Panoramica: si salvano SOLO questi, sopra la versione più recente dell'account. */
const PANO_FIELDS = ['name', 'goals', 'target', 'tone', 'budgetMonthly', 'ga4PropertyId', 'ga4Sites', 'notes', 'channels', 'liberatoria', 'active', 'clientUid'] as const;
const panoOf = (a: MktAccount) => Object.fromEntries(PANO_FIELDS.map((k) => [k, (a as any)[k] ?? (k === 'channels' || k === 'ga4Sites' ? [] : null)]));
const PanoramicaTab: React.FC<Props & { account: MktAccount }> = ({ account: acc, posts, expenses, canEdit, onSaveAccount, onDeleteAccount, portalUsers = [] }) => {
  const [d, setD] = React.useState<MktAccount>({ ...acc, channels: acc.channels || [] });
  React.useEffect(() => setD({ ...acc, channels: acc.channels || [] }), [acc.id]); // eslint-disable-line
  const accRef = React.useRef(acc);
  accRef.current = acc;
  const merged = () => ({ ...accRef.current, ...panoOf(d), updatedAt: Date.now() } as MktAccount);
  const sites = d.ga4Sites || [];
  const [editMode, setEditMode] = React.useState(false);
  const can = canEdit && editMode;
  const set = (c: Partial<MktAccount>) => setD((p) => ({ ...p, ...c }));
  const chs = d.channels || [];
  const ym = ymNow();
  const mine = postsOf(acc, posts);
  const monthPosts = mine.filter((p) => p.dateISO.slice(0, 7) === ym);
  const monthSpend = expenses.filter((e) => e.accountId === acc.id && (e.date || '').slice(0, 7) === ym).reduce((s, e) => s + (e.amount || 0), 0);
  const dirty = JSON.stringify(panoOf(d)) !== JSON.stringify(panoOf(acc));
  // Salvataggio automatico della scheda (come i KPI): debounce mentre si scrive +
  // salvataggio all'uscita, così nessun dato inserito va perso (segnalazione Rosa).
  const [accSave, setAccSave] = React.useState<'idle' | 'saving' | 'saved'>('idle');
  const accTimer = React.useRef<number | undefined>(undefined);
  const accFlush = React.useRef<() => void>(() => {});
  React.useEffect(() => {
    if (!can || !onSaveAccount || !dirty) return;
    setAccSave('saving');
    window.clearTimeout(accTimer.current);
    accTimer.current = window.setTimeout(() => { onSaveAccount(merged()); setAccSave('saved'); }, 900);
    return () => window.clearTimeout(accTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d]);
  accFlush.current = () => { if (canEdit && onSaveAccount && dirty) onSaveAccount(merged()); };
  React.useEffect(() => () => accFlush.current(), []);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* Scheda account (PDF §2.2) */}
      <div className="lg:col-span-2 bg-white border border-[#e2e2e2] rounded-[22px] p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676]">Scheda cliente</p>
          <div className="flex items-center gap-2">
          {canEdit && acc.kind === 'cliente' && onDeleteAccount && <button onClick={() => onDeleteAccount(acc.id)} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 text-[12px] font-bold cursor-pointer"><Trash2 className="w-3.5 h-3.5" /> Elimina cliente</button>}
          {canEdit && (editMode
            ? <button onClick={() => { accFlush.current(); setEditMode(false); }} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#161616] hover:bg-black text-white text-[12px] font-bold cursor-pointer border-none"><CheckCircle2 className="w-4 h-4" /> Fine modifiche</button>
            : <button onClick={() => setEditMode(true)} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white border border-[#e2e2e2] hover:border-[#161616] text-[#161616] text-[12px] font-bold cursor-pointer"><Pencil className="w-3.5 h-3.5" /> Modifica</button>)}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <label className="flex flex-col gap-1 col-span-2"><span className={lbl}>Nome</span>
            <input disabled={!can || acc.kind === 'societa'} value={d.name} onChange={(e) => set({ name: e.target.value })} className={inp} /></label>
          <label className="flex flex-col gap-1"><span className={lbl}>Obiettivi</span>
            <input disabled={!can} value={d.goals || ''} onChange={(e) => set({ goals: e.target.value || null })} placeholder="Es. +500 follower, 3 lead/mese" className={inp} /></label>
          <label className="flex flex-col gap-1"><span className={lbl}>Target di riferimento</span>
            <input disabled={!can} value={d.target || ''} onChange={(e) => set({ target: e.target.value || null })} placeholder="Es. 30-55, proprietari immobili Valle d'Itria" className={inp} /></label>
          <label className="flex flex-col gap-1"><span className={lbl}>Tono di voce</span>
            <input disabled={!can} value={d.tone || ''} onChange={(e) => set({ tone: e.target.value || null })} placeholder="Es. caldo, evocativo, italiano+inglese" className={inp} /></label>
          <label className="flex flex-col gap-1"><span className={lbl}>Budget marketing mensile €</span>
            <input disabled={!can} type="number" value={d.budgetMonthly ?? ''} onChange={(e) => set({ budgetMonthly: e.target.value ? Number(e.target.value) : null })} className={inp} /></label>
          <div className="flex flex-col gap-1 col-span-2"><span className={lbl}>Google Analytics · siti web</span>
            <div className="grid grid-cols-[1fr_1fr_auto] gap-1.5 items-center">
              <input disabled value="Sito principale" className={inp} />
              <input disabled={!can} value={d.ga4PropertyId || ''} onChange={(e) => set({ ga4PropertyId: e.target.value || null })} placeholder="ID proprietà, es. 123456789" className={inp} />
              <span className="w-7" />
            </div>
            {sites.map((st, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-1.5 items-center">
                <input disabled={!can} value={st.name} onChange={(e) => set({ ga4Sites: sites.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} placeholder="Nome sito (es. e-commerce)" className={inp} />
                <input disabled={!can} value={st.propertyId} onChange={(e) => set({ ga4Sites: sites.map((x, j) => (j === i ? { ...x, propertyId: e.target.value } : x)) })} placeholder="ID proprietà GA4" className={inp} />
                {can ? <button onClick={() => set({ ga4Sites: sites.filter((_, j) => j !== i) })} className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-500 cursor-pointer bg-transparent border-none"><Trash2 className="w-3.5 h-3.5" /></button> : <span className="w-7" />}
              </div>
            ))}
            {can && <button onClick={() => set({ ga4Sites: [...sites, { name: '', propertyId: '' }] })} className="self-start inline-flex items-center gap-1 text-[11.5px] font-bold text-[#161616] cursor-pointer bg-transparent border-none p-0"><Plus className="w-3.5 h-3.5" /> Aggiungi sito</button>}
            <span className="text-[11px] text-[#767676] font-semibold">I KPI "Sito web" si aggiornano da soli sommando i siti (utenti, sessioni, % stranieri). ID numerico da GA4 → Amministrazione → Impostazioni proprietà (non il codice "G-…").</span>
          </div>
          <label className="flex flex-col gap-1 col-span-2"><span className={lbl}>Note</span>
            <textarea disabled={!can} value={d.notes || ''} onChange={(e) => set({ notes: e.target.value || null })} rows={2} className={`${inp} resize-none`} /></label>
        </div>

        {/* Canali social */}
        <div>
          <span className={lbl}>Canali social</span>
          <div className="flex flex-col gap-1.5 mt-1.5">
            {chs.map((c, i) => (
              <div key={i} className="grid grid-cols-[110px_1fr_1fr_auto] gap-1.5 items-center">
                <input disabled={!can} value={c.platform} onChange={(e) => set({ channels: chs.map((x, j) => j === i ? { ...x, platform: e.target.value } : x) })} placeholder="Instagram" className={inp} />
                <input disabled={!can} value={c.handle || ''} onChange={(e) => set({ channels: chs.map((x, j) => j === i ? { ...x, handle: e.target.value || null } : x) })} placeholder="@handle" className={inp} />
                <input disabled={!can} value={c.url || ''} onChange={(e) => set({ channels: chs.map((x, j) => j === i ? { ...x, url: e.target.value || null } : x) })} placeholder="https://…" className={inp} />
                <div className="flex items-center gap-1">
                  {c.url && safeUrl(c.url) && <a href={safeUrl(c.url)!} target="_blank" rel="noreferrer" className="p-1.5 rounded-lg hover:bg-gray-100 text-[#6b6b6b]"><ExternalLink className="w-3.5 h-3.5" /></a>}
                  {can && <button onClick={() => set({ channels: chs.filter((_, j) => j !== i) })} className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-500 cursor-pointer bg-transparent border-none"><Trash2 className="w-3.5 h-3.5" /></button>}
                </div>
              </div>
            ))}
            {can && <button onClick={() => set({ channels: [...chs, { platform: '', handle: null, url: null }] })} className="self-start inline-flex items-center gap-1 text-[11.5px] font-bold text-[#161616] cursor-pointer bg-transparent border-none p-0"><Plus className="w-3.5 h-3.5" /> Aggiungi canale</button>}
          </div>
        </div>

        {/* Portale del cliente: collega l'account con cui entra nel portale (chat) */}
        {acc.kind === 'cliente' && (
          <div className="rounded-[14px] border border-[#e6e6e6] bg-[#fafaf8] p-3 flex flex-col gap-2">
            <span className={lbl}>Portale del cliente</span>
            {d.clientUid ? (
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[13px] font-bold text-[#161616] inline-flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600" /> Collegato a {portalUsers.find((u) => u.uid === d.clientUid)?.name || 'account portale'}{portalUsers.find((u) => u.uid === d.clientUid)?.email ? ` · ${portalUsers.find((u) => u.uid === d.clientUid)?.email}` : ''}</span>
                {can && <button onClick={() => set({ clientUid: null })} className="px-3 py-1.5 rounded-lg bg-white border border-[#e2e2e2] text-[12px] font-bold cursor-pointer">Scollega</button>}
              </div>
            ) : (
              <>
                <select disabled={!can} value="" onChange={(e) => e.target.value && set({ clientUid: e.target.value })} className={inp}>
                  <option value="">Scegli l'account del cliente…</option>
                  {[...portalUsers].sort((a, b) => a.name.localeCompare(b.name)).map((u) => <option key={u.uid} value={u.uid}>{u.name}{u.email ? ` · ${u.email}` : ''}</option>)}
                </select>
                <span className="text-[11px] text-[#767676] font-semibold">Il cliente si registra dal sito come "Cliente" o "Azienda"; poi lo scegli qui. Da quel momento vede la chat con Strategico nel suo portale.</span>
              </>
            )}
          </div>
        )}

        {/* Liberatoria + stato */}
        <div className="flex items-center gap-4 flex-wrap pt-1">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" disabled={!can} checked={!!d.liberatoria} onChange={(e) => set({ liberatoria: e.target.checked })} className="w-4 h-4 accent-[#161616]" />
            <span className="text-[12.5px] font-bold text-[#161616]">Liberatoria pubblicazione firmata</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" disabled={!can} checked={d.active !== false} onChange={(e) => set({ active: e.target.checked })} className="w-4 h-4 accent-[#161616]" />
            <span className="text-[12.5px] font-bold text-[#161616]">Account gestito attivamente</span>
          </label>
        </div>

        {can && (
          <div className="flex items-center gap-2 pt-1">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-bold">
              {accSave === 'saving' ? <><Loader2 className="w-3.5 h-3.5 animate-spin text-[#6b6b6b]" /><span className="text-[#6b6b6b]">Salvataggio…</span></>
                : accSave === 'saved' && !dirty ? <><CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /><span className="text-emerald-600">Salvato</span></>
                : <span className="text-[#8f8f8f]">Salvataggio automatico</span>}
            </span>
          </div>
        )}
      </div>

      {/* Riepilogo mese */}
      <div className="flex flex-col gap-3">
        {[
          { l: 'Contenuti questo mese', v: String(monthPosts.length) },
          { l: 'Pubblicati', v: String(monthPosts.filter((p) => p.status === 'pubblicato').length) },
          { l: 'Spese del mese', v: eur(monthSpend) },
          { l: 'Budget mensile', v: d.budgetMonthly ? eur(d.budgetMonthly) : '—' },
        ].map((k) => (
          <div key={k.l} className="bg-white border border-[#e2e2e2] rounded-[18px] p-4 shadow-sm">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#a0a0a0]">{k.l}</p>
            <p className="text-[20px] font-black text-[#161616] mt-1 leading-none">{k.v}</p>
          </div>
        ))}
        {acc.budgetMonthly ? (
          <div className="bg-white border border-[#e2e2e2] rounded-[18px] p-4 shadow-sm">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#a0a0a0] mb-2">Budget utilizzato</p>
            <div className="h-2.5 rounded-full bg-[#f0f0f0] overflow-hidden">
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, (monthSpend / acc.budgetMonthly) * 100)}%`, background: monthSpend > acc.budgetMonthly ? '#e11d48' : '#059669' }} />
            </div>
            <p className="text-[12px] text-[#6b6b6b] font-semibold mt-1.5">{eur(monthSpend)} su {eur(acc.budgetMonthly)}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- Workflow
const WorkflowTab: React.FC<{ posts: EditorialPost[]; canEdit: boolean; onSave?: (p: EditorialPost) => void }> = ({ posts, canEdit, onSave }) => {
  const [ym, setYm] = React.useState(ymNow());
  const list = posts.filter((p) => p.dateISO.slice(0, 7) === ym).sort((a, b) => a.dateISO.localeCompare(b.dateISO));
  const toggle = (p: EditorialPost, ph: EditorialPhase) => {
    if (!canEdit) return;
    const wf = { ...(p.workflow || {}), [ph]: !(p.workflow || {})[ph] };
    onSave?.({ ...p, workflow: wf, status: deriveStatus(wf), updatedAt: Date.now() });
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-[12.5px] text-[#6b6b6b] font-semibold">Ogni contenuto passa 9 fasi (PDF): clicca i pallini per segnare le fasi fatte — lo stato si aggiorna da solo.</p>
        <input type="month" value={ym} onChange={(e) => setYm(e.target.value || ymNow())} className="px-3 py-2 rounded-xl border border-[#e2e2e2] text-[12.5px] font-bold outline-none bg-white" />
      </div>
      {list.length === 0 ? (
        <p className="text-[13px] text-[#767676] bg-white border border-[#e2e2e2] rounded-[20px] p-8 text-center">Nessun contenuto in {ymLabel(ym)}. Aggiungilo dal Calendario.</p>
      ) : (
        <div className="bg-white border border-[#e2e2e2] rounded-[20px] overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-[#eee] bg-[#f7f6f4]">
                <th className="px-3 py-2.5 text-[11px] font-extrabold uppercase tracking-wider text-[#767676]">Contenuto</th>
                {ED_PHASES.map((ph) => <th key={ph.id} className="px-1 py-2.5 text-[10px] font-extrabold uppercase tracking-wider text-[#767676] text-center" title={ph.label}>{ph.short}</th>)}
                <th className="px-3 py-2.5 text-[11px] font-extrabold uppercase tracking-wider text-[#767676] text-right">Stato</th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => {
                const st = ED_STATUS.find((s) => s.id === p.status) || ED_STATUS[0];
                return (
                  <tr key={p.id} className="border-b border-[#f3f3f3] last:border-none">
                    <td className="px-3 py-2.5">
                      <b className="text-[12.5px] text-[#161616] block leading-tight">{p.topic || p.caption || 'Senza titolo'}</b>
                      <span className="text-[11.5px] text-[#767676] font-semibold">{dISO(p.dateISO)}{p.platform ? ` · ${p.platform}` : ''}</span>
                    </td>
                    {ED_PHASES.map((ph) => {
                      const done = !!(p.workflow || {})[ph.id];
                      return (
                        <td key={ph.id} className="px-1 py-2.5 text-center">
                          <button onClick={() => toggle(p, ph.id)} disabled={!canEdit} title={ph.label} className="w-4 h-4 rounded-full cursor-pointer border-none inline-block align-middle transition-colors disabled:cursor-default" style={{ background: done ? '#10b981' : '#fda4af' }} />
                        </td>
                      );
                    })}
                    <td className="px-3 py-2.5 text-right">
                      <span className="text-[10.5px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full text-white" style={{ background: st.color }}>{st.label}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------- KPI
const KpiTab: React.FC<{ acc: MktAccount; kpi: MktKpiEntry[]; canEdit: boolean; onSave?: (k: MktKpiEntry) => void }> = ({ acc, kpi, canEdit, onSave }) => {
  const [pf, setPf] = React.useState<MktKpiPlatform>('instagram');
  const [year, setYear] = React.useState(new Date().getFullYear());
  return <KpiGrid key={`${acc.id}-${pf}-${year}`} acc={acc} kpi={kpi} pf={pf} year={year} canEdit={canEdit} onSave={onSave} onPf={setPf} onYear={setYear} />;
};

const KpiGrid: React.FC<{
  acc: MktAccount; kpi: MktKpiEntry[]; pf: MktKpiPlatform; year: number; canEdit: boolean;
  onSave?: (k: MktKpiEntry) => void; onPf: (p: MktKpiPlatform) => void; onYear: (y: number) => void;
}> = ({ acc, kpi, pf, year, canEdit, onSave, onPf, onYear }) => {
  const metrics = KPI_METRICS[pf];
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${pad(i + 1)}`);
  const saved = React.useMemo(() => {
    const m: Record<string, MktKpiEntry> = {};
    kpi.filter((k) => k.accountId === acc.id && k.platform === pf).forEach((k) => { m[k.ym] = k; });
    return m;
  }, [kpi, acc.id, pf]);
  const ga4Auto = pf === 'sito' && Object.values(saved).some((k) => k?.source === 'ga4' || !!k?.syncedAt);
  const [draft, setDraft] = React.useState<Record<string, Record<string, string>>>(() => {
    const d: Record<string, Record<string, string>> = {};
    months.forEach((ym) => {
      d[ym] = {};
      metrics.forEach((mt) => { const v = saved[ym]?.metrics?.[mt.key]; d[ym][mt.key] = v == null ? '' : String(v); });
    });
    return d;
  });
  // Vista professionale: scheda selezionata → grafico principale; confronto facoltativo.
  const [focusKey, setFocusKey] = React.useState(metrics[0].key);
  const [compare, setCompare] = React.useState<{ pf: MktKpiPlatform; key: string } | null>(null);
  const [extra, setExtra] = React.useState<string[]>([]);       // altre metriche della piattaforma nel grafico
  const [view, setView] = React.useState<'grafico' | 'tutti'>('grafico');
  const toggleExtra = (k: string) => setExtra((v) => (v.includes(k) ? v.filter((x) => x !== k) : v.length >= 4 ? v : [...v, k]));
  const [chartType, setChartType] = React.useState<'barre' | 'linea'>('barre');
  const [showPrev, setShowPrev] = React.useState(true);
  const [focusIdx, setFocusIdx] = React.useState<number>(() => {
    let last = -1;
    months.forEach((ym, i) => { if (metrics.some((mt) => saved[ym]?.metrics?.[mt.key] != null)) last = i; });
    if (last >= 0) return last;
    return year === new Date().getFullYear() ? new Date().getMonth() : 11;
  });
  const [saveState, setSaveState] = React.useState<'idle' | 'saving' | 'saved'>('idle');
  const saveTimer = React.useRef<number | undefined>(undefined);
  const flushRef = React.useRef<() => void>(() => {});
  const dirty = months.some((ym) => metrics.some((mt) => {
    const v = saved[ym]?.metrics?.[mt.key];
    return (draft[ym]?.[mt.key] ?? '') !== (v == null ? '' : String(v));
  }));

  const save = () => {
    months.forEach((ym) => {
      const changed = metrics.some((mt) => {
        const v = saved[ym]?.metrics?.[mt.key];
        return (draft[ym]?.[mt.key] ?? '') !== (v == null ? '' : String(v));
      });
      if (!changed) return;
      const mm: Record<string, number | null> = { ...(saved[ym]?.metrics || {}) };
      metrics.forEach((mt) => { const s = (draft[ym]?.[mt.key] ?? '').trim(); mm[mt.key] = s === '' ? null : Number(s); });
      onSave?.({ id: kpiId(acc.id, pf, ym), accountId: acc.id, platform: pf, ym, metrics: mm, updatedAt: Date.now() });
    });
  };

  // Salvataggio automatico "mentre digiti" (debounce) + flush allo smontaggio (cambio piattaforma/anno).
  React.useEffect(() => {
    if (!canEdit || !onSave || !dirty) return;
    setSaveState('saving');
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => { save(); setSaveState('saved'); }, 700);
    return () => window.clearTimeout(saveTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);
  flushRef.current = () => { if (canEdit && onSave && dirty) save(); };
  React.useEffect(() => () => flushRef.current(), []);

  const valOf = (ym: string, key: string): number | null => {
    const s = (draft[ym]?.[key] ?? '').trim();
    return s === '' ? null : Number(s);
  };
  const monthShort = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1, 1).toLocaleDateString('it-IT', { month: 'short' });
  const pfLabel = (p: MktKpiPlatform) => KPI_PLATFORMS.find((x) => x.id === p)?.label || p;
  const metricLabel = (p: MktKpiPlatform, k: string) => KPI_METRICS[p].find((m) => m.key === k)?.label || k;
  const valFor = (p: MktKpiPlatform, key: string, ym: string): number | null => {
    if (p === pf && draft[ym]) return valOf(ym, key);
    const e = kpi.find((k) => k.accountId === acc.id && k.platform === p && k.ym === ym);
    const v = e?.metrics?.[key];
    return v == null ? null : Number(v);
  };
  const focusYm = months[focusIdx];
  const prevYmOf = (ym: string) => { const [yy, mm] = ym.split('-').map(Number); return mm === 1 ? `${yy - 1}-12` : `${yy}-${pad(mm - 1)}`; };
  const cards: KpiCardData[] = metrics.map((mt) => ({
    key: mt.key, label: mt.label,
    value: valFor(pf, mt.key, focusYm), prev: valFor(pf, mt.key, prevYmOf(focusYm)),
    spark: months.map((ym) => valFor(pf, mt.key, ym)),
    unit: mt.key.endsWith('Pct') ? '%' : '',
  }));
  const prevYearVals = months.map((ym) => valFor(pf, focusKey, `${year - 1}${ym.slice(4)}`));
  const hasPrevYear = prevYearVals.some((v) => v != null);
  const series: KpiSeries[] = [
    { id: 'main', label: `${metricLabel(pf, focusKey)} ${year}`, color: '#161616', mode: chartType, vals: months.map((ym) => valFor(pf, focusKey, ym)), scaleGroup: 'main' },
    ...extra.filter((k) => k !== focusKey).map((k, i) => ({ id: `x-${k}`, label: metricLabel(pf, k), color: EXTRA_COLORS[extra.indexOf(k) % EXTRA_COLORS.length], mode: 'linea' as KpiSeriesMode, vals: months.map((ym) => valFor(pf, k, ym)), scaleGroup: `x-${k}` })),
    ...(showPrev && hasPrevYear && !extra.length ? [{ id: 'prev', label: `${metricLabel(pf, focusKey)} ${year - 1}`, color: '#161616', mode: chartType, vals: prevYearVals, scaleGroup: 'main', faded: true } as KpiSeries] : []),
    ...(compare ? [{ id: 'cmp', label: `${compare.pf === pf ? '' : `${pfLabel(compare.pf)} · `}${metricLabel(compare.pf, compare.key)}`, color: '#7c3aed', mode: 'linea' as KpiSeriesMode, vals: months.map((ym) => valFor(compare.pf, compare.key, ym)), scaleGroup: 'cmp' }] : []),
  ];
  const mainVals = series[0].vals.filter((v): v is number => v != null);
  const totalYear = mainVals.reduce((a, b) => a + b, 0);
  const bestIdx = series[0].vals.reduce<number>((bi, v, i, arr) => (v != null && (arr[bi] == null || v > (arr[bi] as number)) ? i : bi), 0);
  const stockLike = /follower|utentiAttivi|stranieriPct/i.test(focusKey);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="pillbar inline-flex items-center bg-[#f0f0f0] border border-[#e2e2e2] p-[3px] rounded-full gap-[2px]">
          {KPI_PLATFORMS.map((x) => (
            <button key={x.id} onClick={() => onPf(x.id)} className={`text-[11.5px] font-bold px-3 py-1.5 rounded-full cursor-pointer border-none ${pf === x.id ? 'bg-[#161616] text-white' : 'text-[#8a8a8a] bg-transparent hover:text-[#161616]'}`}>{x.label}</button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <select value={year} onChange={(e) => onYear(Number(e.target.value))} className="px-3 py-2 rounded-xl border border-[#e2e2e2] text-[12.5px] font-bold outline-none bg-white cursor-pointer">
            {[year - 2, year - 1, year, year + 1].filter((y, i, a) => a.indexOf(y) === i).map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          {canEdit && (
            <span className="inline-flex items-center gap-1.5 text-[12px] font-bold min-w-[92px] justify-end" title="I KPI si salvano da soli mentre digiti">
              {saveState === 'saving' ? (
                <><Loader2 className="w-3.5 h-3.5 animate-spin text-[#6b6b6b]" /><span className="text-[#6b6b6b]">Salvataggio…</span></>
              ) : saveState === 'saved' ? (
                <><CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /><span className="text-emerald-600">Salvato</span></>
              ) : (
                <span className="text-[#8f8f8f]">Salvataggio automatico</span>
              )}
            </span>
          )}
        </div>
      </div>
      <p className="text-[11.5px] text-[#767676] font-semibold">
        {ga4Auto ? (
          <span className="inline-flex items-center gap-1 font-bold text-emerald-700"><CheckCircle2 className="w-3.5 h-3.5" /> Sito web aggiornato da Google Analytics.</span>
        ) : null}{' '}
        {ga4Auto
          ? 'Traffico (utenti, sessioni, % stranieri) sincronizzato in automatico; le altre voci restano manuali (una modifica manuale su quelle sincronizzate viene sovrascritta al prossimo aggiornamento). '
          : 'Dati mensili inseriti a mano (come nel modello Excel) — predisposti per l’aggiornamento automatico via API. '}
        Si salvano da soli mentre digiti; il delta è rispetto al mese precedente.
      </p>

      {/* Barra del mese: le schede mostrano il mese scelto */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="inline-flex items-center gap-1">
          <button onClick={() => setFocusIdx((i) => Math.max(0, i - 1))} disabled={focusIdx === 0} className="w-8 h-8 rounded-lg border border-[#e2e2e2] bg-white hover:bg-[#f5f5f3] flex items-center justify-center cursor-pointer disabled:opacity-30"><ChevronLeft className="w-4 h-4" /></button>
          <span className="text-[15px] font-black text-[#161616] capitalize min-w-[150px] text-center">{ymLabel(focusYm)}</span>
          <button onClick={() => setFocusIdx((i) => Math.min(11, i + 1))} disabled={focusIdx === 11} className="w-8 h-8 rounded-lg border border-[#e2e2e2] bg-white hover:bg-[#f5f5f3] flex items-center justify-center cursor-pointer disabled:opacity-30"><ChevronRight className="w-4 h-4" /></button>
        </div>
        <span className="text-[11.5px] text-[#767676] font-semibold">Tocca una scheda per vederla nel grafico · tocca un mese nel grafico per cambiare mese</span>
      </div>

      <KpiScorecards cards={cards} selected={focusKey} prevLabel={ymShort(prevYmOf(focusYm))} onSelect={(k) => { setFocusKey(k); setExtra((v) => v.filter((x) => x !== k)); setView('grafico'); }} extra={extra} onToggleExtra={toggleExtra} />

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="pillbar inline-flex items-center bg-[#f0f0f0] border border-[#e2e2e2] p-[3px] rounded-full gap-[2px]">
          {([['grafico', 'Grafico'], ['tutti', 'Tutti i grafici']] as const).map(([v, l]) => (
            <button key={v} onClick={() => setView(v)} className={`text-[12px] font-bold px-3 py-1 rounded-full cursor-pointer border-none ${view === v ? 'bg-[#161616] text-white' : 'text-[#8a8a8a] bg-transparent hover:text-[#161616]'}`}>{l}</button>
          ))}
        </div>
        {view === 'grafico' && <span className="text-[11.5px] text-[#767676] font-semibold">Con il <b>+</b> sulle schede aggiungi altre voci al grafico (fino a 4)</span>}
      </div>

      {view === 'tutti' && <KpiSmallMultiples cards={cards} labels={months.map(monthShort)} focusIdx={focusIdx} onOpen={(k) => { setFocusKey(k); setExtra([]); setView('grafico'); }} />}


      {/* Grafico principale della metrica scelta */}
      {view === 'grafico' && <div className="bg-white border border-[#e2e2e2] rounded-[20px] p-4 flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <p className="text-[16px] font-black text-[#161616]">{metricLabel(pf, focusKey)} <span className="text-[#8f8f8f] font-bold">· {pfLabel(pf)} {year}</span></p>
            <p className="text-[12px] text-[#6b6b6b] font-semibold mt-0.5">
              {mainVals.length ? (
                <>{stockLike ? 'Ultimo valore' : 'Totale anno'} <b className="text-[#161616]">{stockLike ? kfmt(mainVals[mainVals.length - 1]) : kfmt(totalYear)}</b> · media mensile <b className="text-[#161616]">{kfmt(Math.round((totalYear / mainVals.length) * 10) / 10)}</b> · mese migliore <b className="text-[#161616] capitalize">{ymShort(months[bestIdx])}</b></>
              ) : 'Nessun dato inserito quest’anno.'}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="pillbar inline-flex items-center bg-[#f0f0f0] border border-[#e2e2e2] p-[3px] rounded-full gap-[2px]">
              {([['barre', 'Barre'], ['linea', 'Linea']] as const).map(([m, l]) => (
                <button key={m} onClick={() => setChartType(m)} className={`text-[12px] font-bold px-3 py-1 rounded-full cursor-pointer border-none ${chartType === m ? 'bg-[#161616] text-white' : 'text-[#8a8a8a] bg-transparent hover:text-[#161616]'}`}>{l}</button>
              ))}
            </div>
            {hasPrevYear && (
              <label className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#555] cursor-pointer"><input type="checkbox" checked={showPrev} onChange={(e) => setShowPrev(e.target.checked)} className="w-3.5 h-3.5 accent-[#161616]" /> {year - 1}</label>
            )}
            <select value={compare ? `${compare.pf}|${compare.key}` : ''} onChange={(e) => { const [p, k] = e.target.value.split('|'); setCompare(p && k ? { pf: p as MktKpiPlatform, key: k } : null); }} className="px-2.5 py-1.5 rounded-lg border border-[#e2e2e2] text-[12px] font-bold outline-none bg-white cursor-pointer">
              <option value="">Confronta con… (facoltativo)</option>
              {KPI_PLATFORMS.map((p) => (
                <optgroup key={p.id} label={p.label}>
                  {KPI_METRICS[p.id].filter((m) => !(p.id === pf && m.key === focusKey)).map((m) => <option key={m.key} value={`${p.id}|${m.key}`}>{m.label}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
        </div>
        <KpiChart series={series} labels={months.map(monthShort)} title={`${acc.name} · ${pfLabel(pf)} · ${metricLabel(pf, focusKey)} ${year}`} fileName={`KPI ${acc.name} ${metricLabel(pf, focusKey)} ${year}`.replace(/[^\w\- ]+/g, '')} showAvg={!extra.length} focus={focusIdx} onFocus={setFocusIdx} />
        {extra.length > 0 && <p className="text-[11.5px] text-[#767676]">Ogni voce ha la sua scala: valori esatti passando col mouse. <button onClick={() => setExtra([])} className="font-bold text-[#161616] underline bg-transparent border-none cursor-pointer p-0">Torna alla voce singola</button></p>}
      </div>}

      <p className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676] -mb-1">Dati mensili {canEdit ? '· inserimento' : ''}</p>
      {/* Tabella mensile editabile con delta */}
      <div className="bg-white border border-[#e2e2e2] rounded-[20px] overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[760px]">
          <thead>
            <tr className="border-b border-[#eee] bg-[#f7f6f4]">
              <th className="px-3 py-2.5 text-[11px] font-extrabold uppercase tracking-wider text-[#767676]">Mese</th>
              {metrics.map((mt) => <th key={mt.key} className="px-2 py-2.5 text-[11px] font-extrabold uppercase tracking-wider text-[#767676] text-center">{mt.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {months.map((ym, mi) => (
              <tr key={ym} className={`border-b border-[#f3f3f3] last:border-none ${ym === ymNow() ? 'bg-[#fdfbf7]' : ''}`}>
                <td className="px-3 py-2 text-[12px] font-bold text-[#161616] capitalize">{monthShort(ym)}</td>
                {metrics.map((mt) => {
                  const cur = valOf(ym, mt.key);
                  const prev = mi > 0 ? valOf(months[mi - 1], mt.key) : null;
                  const delta = cur != null && prev != null ? cur - prev : null;
                  return (
                    <td key={mt.key} className="px-2 py-1.5 text-center">
                      <input
                        disabled={!canEdit}
                        inputMode="decimal"
                        value={draft[ym]?.[mt.key] ?? ''}
                        onChange={(e) => { const v = e.target.value; if (/^-?\d*[.,]?\d*$/.test(v)) setDraft((d) => ({ ...d, [ym]: { ...d[ym], [mt.key]: v.replace(',', '.') } })); }}
                        className="w-[76px] px-1.5 py-1 rounded-md border border-[#ececec] text-[12px] text-center outline-none focus:border-[#161616] bg-white disabled:bg-transparent disabled:border-transparent"
                        placeholder="—"
                      />
                      {delta != null && delta !== 0 && (
                        <span className={`block text-[10px] font-extrabold ${delta > 0 ? 'text-emerald-600' : 'text-rose-500'}`}>{delta > 0 ? '+' : ''}{Math.round(delta * 100) / 100}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- Spese
const SpeseTab: React.FC<{
  acc: MktAccount; expenses: MktExpense[]; canEdit: boolean;
  onSave?: (e: MktExpense) => void; onDelete?: (id: string) => void; onRegister?: (e: MktExpense) => void;
}> = ({ acc, expenses, canEdit, onSave, onDelete, onRegister }) => {
  const [ym, setYm] = React.useState(ymNow());
  const [form, setForm] = React.useState<{ category: MktExpense['category']; description: string; amount: string }>({ category: 'sponsorizzata', description: '', amount: '' });
  const mine = expenses.filter((e) => e.accountId === acc.id).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const monthRows = mine.filter((e) => (e.date || '').slice(0, 7) === ym);
  const monthTot = monthRows.reduce((s, e) => s + (e.amount || 0), 0);
  const yearTot = mine.filter((e) => (e.date || '').slice(0, 4) === ym.slice(0, 4)).reduce((s, e) => s + (e.amount || 0), 0);
  // La spesa vive a livello di MESE: si salva sul primo del mese selezionato in alto,
  // così i filtri per `slice(0,7)` e la fattura passiva in Contabilità restano validi.
  const add = () => {
    const amount = Number(form.amount);
    if (!amount) return;
    onSave?.({ id: mkExpId(), accountId: acc.id, date: `${ym}-01`, category: form.category, description: form.description.trim() || null, amount, createdAt: Date.now() });
    setForm({ category: form.category, description: '', amount: '' });
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-[12.5px] text-[#6b6b6b] font-semibold">Piano finanziario marketing: registra sponsorizzate, gadget, eventi… senza perdere di vista il budget. Le spese si contano per mese: quello selezionato qui a fianco. "Registra in Contabilità" crea la fattura passiva in Finanza (Strategico).</p>
        <input type="month" value={ym} onChange={(e) => setYm(e.target.value || ymNow())} className="px-3 py-2 rounded-xl border border-[#e2e2e2] text-[12.5px] font-bold outline-none bg-white" />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { l: `Spese ${ymLabel(ym)}`, v: eur(monthTot) },
          { l: 'Budget mensile', v: acc.budgetMonthly ? eur(acc.budgetMonthly) : '—' },
          { l: 'Residuo mese', v: acc.budgetMonthly ? eur(acc.budgetMonthly - monthTot) : '—', c: acc.budgetMonthly && monthTot > acc.budgetMonthly ? '#e11d48' : undefined },
          { l: `Totale ${ym.slice(0, 4)}`, v: eur(yearTot) },
        ].map((k) => (
          <div key={k.l} className="bg-white border border-[#e2e2e2] rounded-[18px] p-4 shadow-sm">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#a0a0a0]">{k.l}</p>
            <p className="text-[20px] font-black mt-1 leading-none" style={{ color: k.c || '#161616' }}>{k.v}</p>
          </div>
        ))}
      </div>

      {(() => {
        const y = ym.slice(0, 4);
        const months = Array.from({ length: 12 }, (_, i) => `${y}-${pad(i + 1)}`);
        const perM = months.map((m) => { const v = mine.filter((e) => (e.date || '').slice(0, 7) === m).reduce((t, e) => t + (e.amount || 0), 0); return v || null; });
        const yearRows = mine.filter((e) => (e.date || '').slice(0, 4) === y);
        const byCat = EXP_CATEGORIES.map((c) => ({ ...c, v: yearRows.filter((e) => e.category === c.id).reduce((t, e) => t + (e.amount || 0), 0) })).filter((c) => c.v > 0).sort((a, b) => b.v - a.v);
        const maxC = Math.max(1, ...byCat.map((c) => c.v));
        return (
          <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr] gap-3">
            <div className="bg-white border border-[#e2e2e2] rounded-[20px] p-4">
              <p className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676] mb-2">Spese {y} mese per mese</p>
              <KpiChart
                series={[
                  { id: 'spese', label: 'Spese', color: '#161616', mode: 'barre', vals: perM, scaleGroup: 's' },
                  ...(acc.budgetMonthly ? [{ id: 'budget', label: 'Budget mensile', color: '#a3a3a3', mode: 'linea' as KpiSeriesMode, vals: months.map(() => acc.budgetMonthly as number), scaleGroup: 's' }] : []),
                ]}
                labels={months.map((m) => new Date(`${m}-15T12:00:00`).toLocaleDateString('it-IT', { month: 'short' }))}
                title={`Spese marketing ${acc.name} ${y}`} fileName={`Spese ${acc.name} ${y}`.replace(/[^\w\- ]+/g, '')}
                focus={Number(ym.slice(5)) - 1} onFocus={(i) => setYm(months[i])}
              />
            </div>
            <div className="bg-white border border-[#e2e2e2] rounded-[20px] p-4 flex flex-col gap-2.5">
              <p className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676]">Per categoria · {y}</p>
              {byCat.length === 0 ? <p className="text-[12.5px] text-[#8f8f8f]">Nessuna spesa quest'anno.</p> : byCat.map((c) => (
                <div key={c.id} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[12.5px]"><span className="font-bold text-[#161616]">{c.label}</span><span className="font-bold text-[#555]">{eur(c.v)} · {Math.round((c.v / Math.max(1, yearTot)) * 100)}%</span></div>
                  <div className="h-2 rounded-full bg-[#f0f0f0] overflow-hidden"><div className="h-full bg-[#161616]" style={{ width: `${(c.v / maxC) * 100}%` }} /></div>
                </div>
              ))}
              {acc.budgetMonthly ? <p className="text-[11.5px] text-[#6b6b6b] mt-1">Budget annuo {eur(acc.budgetMonthly * 12)} · usato {Math.round((yearTot / (acc.budgetMonthly * 12)) * 100)}%</p> : null}
            </div>
          </div>
        );
      })()}

      {canEdit && (
        <div className="bg-white border border-[#e2e2e2] rounded-[20px] p-4 grid grid-cols-2 md:grid-cols-[150px_1fr_110px_auto] gap-2 items-end">
          <label className="flex flex-col gap-1"><span className={lbl}>Categoria</span>
            <select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value as MktExpense['category'] }))} className={inp}>{EXP_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
          <label className="flex flex-col gap-1 col-span-2 md:col-span-1"><span className={lbl}>Descrizione</span><input value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="Es. campagna IG giugno" className={inp} /></label>
          <label className="flex flex-col gap-1"><span className={lbl}>Importo €</span><input type="number" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} className={inp} /></label>
          <button onClick={add} disabled={!Number(form.amount)} className="px-4 py-2.5 rounded-xl bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none disabled:opacity-40 inline-flex items-center gap-1.5"><Plus className="w-4 h-4" /> Aggiungi</button>
        </div>
      )}

      {monthRows.length === 0 ? (
        <p className="text-[13px] text-[#767676] bg-white border border-[#e2e2e2] rounded-[20px] p-8 text-center">Nessuna spesa in {ymLabel(ym)}.</p>
      ) : (
        <div className="bg-white border border-[#e2e2e2] rounded-[20px] overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[560px]">
            <thead>
              <tr className="border-b border-[#eee] bg-[#f7f6f4]">
                {['Mese', 'Categoria', 'Descrizione', 'Importo', ''].map((h, i) => <th key={i} className={`px-3 py-2.5 text-[11px] font-extrabold uppercase tracking-wider text-[#767676] ${i >= 3 ? 'text-right' : ''}`}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {monthRows.map((e) => (
                <tr key={e.id} className="border-b border-[#f3f3f3] last:border-none">
                  <td className="px-3 py-2.5 text-[12px] font-semibold text-[#555] capitalize">{ymShort((e.date || '').slice(0, 7))}</td>
                  <td className="px-3 py-2.5"><span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{EXP_CATEGORIES.find((c) => c.id === e.category)?.label || e.category}</span></td>
                  <td className="px-3 py-2.5 text-[12.5px] text-[#161616]">{e.description || '—'}</td>
                  <td className="px-3 py-2.5 text-right text-[13px] font-extrabold text-[#161616]">{eur(e.amount)}</td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    {e.invoiceId ? (
                      <span className="text-[11px] font-bold text-emerald-600 inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> in Contabilità</span>
                    ) : canEdit && onRegister ? (
                      <button onClick={() => onRegister(e)} className="text-[12px] font-bold text-[#161616] underline decoration-dotted cursor-pointer bg-transparent border-none p-0">Registra in Contabilità</button>
                    ) : null}
                    {canEdit && onDelete && <button onClick={() => onDelete(e.id)} className="ml-2 p-1 rounded hover:bg-rose-50 text-rose-500 cursor-pointer bg-transparent border-none align-middle"><Trash2 className="w-3.5 h-3.5" /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------- Report riunione (globale)
const MeetingReport: React.FC<{
  accounts: MktAccount[]; posts: EditorialPost[]; expenses: MktExpense[]; quotes: Quote[]; reports: MktMonthlyReport[];
  canEdit: boolean; onSaveReport?: (r: MktMonthlyReport) => void; onClose: () => void;
}> = ({ accounts, posts, expenses, quotes, reports, canEdit, onSaveReport, onClose }) => {
  const [period, setPeriod] = React.useState<Period>(() => monthPeriod(ymNow()));
  const ym = period.ym;                                   // mese di riferimento (spese)
  const repId = `__global__${period.key}`;
  const savedRep = reports.find((r) => r.id === repId);
  const [conclusions, setConclusions] = React.useState(savedRep?.conclusions || '');
  React.useEffect(() => setConclusions(savedRep?.conclusions || ''), [repId]); // eslint-disable-line
  const monthExpTot = expenses.filter((e) => (e.date || '').slice(0, 7) === ym).reduce((s, e) => s + (e.amount || 0), 0);
  const sent = quotes.filter((q: any) => q.status === 'in_attesa');
  const toSend = quotes.filter((q: any) => q.status === 'elaborato');

  return (
    <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-start justify-center p-4 overflow-y-auto" onClick={onClose}>
      <div className="bg-white rounded-[24px] w-full max-w-3xl my-4 p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4 no-print">
          <h3 className="text-[17px] font-extrabold text-[#161616]">Report riunione marketing</h3>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            <PeriodSelect value={period} onChange={setPeriod} />
            <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none"><Printer className="w-4 h-4" /> Stampa</button>
            <button onClick={onClose} className="w-9 h-9 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-500 cursor-pointer bg-transparent border-none"><X className="w-4 h-4" /></button>
          </div>
        </div>

        <div className="print-area flex flex-col gap-5">
          <div>
            <p className="text-[12px] font-extrabold uppercase tracking-wider" style={{ color: '#b45309' }}>Strategico · Riunione marketing {period.mode === 'settimana' ? 'settimanale' : 'mensile'}</p>
            <h3 className="text-[22px] font-black text-[#161616] capitalize">{periodTitle(period)}</h3>
          </div>

          <div>
            <p className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676] mb-2">1 · Stato account</p>
            <div className="flex flex-col gap-1">
              {accounts.filter((a) => a.active !== false).map((a) => {
                const h = healthOf(a, posts);
                const st = HEALTH[h.state];
                const count = postsOf(a, posts).filter((p) => p.dateISO >= period.from && p.dateISO <= period.to).length;
                return (
                  <p key={a.id} className="text-[12.5px] text-[#555]">
                    <b className="text-[#161616]">{a.name}</b> — <span style={{ color: st.color }} className="font-extrabold">{st.label}</span> · {count} contenuti {period.mode === 'settimana' ? 'nella settimana' : 'nel mese'} · ultimo post {h.lastPub ? dISO(h.lastPub) : '—'} · prossima {h.nextPub ? dISO(h.nextPub) : '—'}
                    {a.kind === 'cliente' && !a.liberatoria ? <span className="text-rose-600 font-extrabold"> · MANCA LIBERATORIA</span> : null}
                  </p>
                );
              })}
            </div>
          </div>

          <div>
            <p className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676] mb-2">2 · Spese marketing di {ymLabel(ym)}</p>
            <p className="text-[13px] font-extrabold text-[#161616]">{eur(monthExpTot)}</p>
          </div>

          <div>
            <p className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676] mb-2">3 · Preventivi Strategico</p>
            <p className="text-[12.5px] text-[#555] mb-1"><b className="text-[#161616]">Inviati / in attesa:</b> {sent.length === 0 ? 'nessuno' : sent.map((q: any) => `${q.clientName || 'Cliente'} (${eur(q.total || 0)})`).join(' · ')}</p>
            <p className="text-[12.5px] text-[#555]"><b className="text-[#161616]">Da inviare:</b> {toSend.length === 0 ? 'nessuno' : toSend.map((q: any) => `${q.clientName || 'Cliente'} (${eur(q.total || 0)})`).join(' · ')}</p>
          </div>

          <div>
            <p className="text-[12px] font-extrabold uppercase tracking-wider text-[#767676] mb-2">4 · Conclusioni</p>
            <textarea
              disabled={!canEdit}
              value={conclusions}
              onChange={(e) => setConclusions(e.target.value)}
              onBlur={() => { if (canEdit && conclusions !== (savedRep?.conclusions || '')) onSaveReport?.({ id: repId, accountId: '__global__', ym: period.key, conclusions: conclusions || null, updatedAt: Date.now() }); }}
              rows={4}
              placeholder={period.mode === 'settimana' ? 'Decisioni della riunione, priorità della prossima settimana…' : 'Decisioni della riunione, strategia del mese prossimo…'}
              className={`${inp} resize-none`}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- Eventi & gadget / Blog (riuso socMkt)
const ExtrasTab: React.FC<{
  acc: MktAccount; kindTab: 'eventi' | 'blog'; extras: SocMktItem[]; canEdit: boolean;
  onSave?: (i: SocMktItem) => void; onDelete?: (id: string) => void;
}> = ({ acc, kindTab, extras, canEdit, onSave, onDelete }) => {
  const [editing, setEditing] = React.useState<SocMktItem | null>(null);
  const isEvents = kindTab === 'eventi';
  const list = extras
    .filter((i) => i.soc === acc.id && (isEvents ? (i.kind === 'evento' || i.kind === 'gadget') : i.kind === 'blog'))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const blank = (kind: SocMktItem['kind']): SocMktItem => ({ id: `mk-${Date.now().toString(36)}`, soc: acc.id, kind, title: '', date: null, platform: kind === 'blog' ? 'Blog' : null, status: 'idea', createdAt: Date.now() });

  return (
    <div className="flex flex-col gap-3">
      {canEdit && (
        <div className="flex items-center gap-2">
          <button onClick={() => setEditing(blank(isEvents ? 'evento' : 'blog'))} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none"><Plus className="w-4 h-4" /> {isEvents ? 'Nuovo evento' : 'Nuovo articolo'}</button>
          {isEvents && <button onClick={() => setEditing(blank('gadget'))} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#e2e2e2] hover:border-black text-[#161616] text-[12px] font-bold cursor-pointer"><Gift className="w-3.5 h-3.5" /> Nuovo gadget</button>}
        </div>
      )}
      {list.length === 0 ? (
        <p className="text-[13px] text-[#767676] bg-white border border-[#e2e2e2] rounded-[20px] p-8 text-center">Nessun elemento.</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {list.map((i) => (
            <div key={i.id} onClick={() => setEditing(i)} className="bg-white border border-[#e2e2e2] rounded-[20px] p-4 shadow-sm cursor-pointer hover:border-[#cfcfcf] flex flex-col gap-1.5">
              <div className="flex items-start justify-between gap-2">
                <b className="text-[14px] text-[#161616]">{i.title || 'Senza titolo'}</b>
                <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 shrink-0">{i.kind === 'gadget' ? 'Gadget' : i.kind === 'evento' ? 'Evento' : 'Blog'}</span>
              </div>
              <p className="text-[11.5px] text-[#6b6b6b]">{[dISO(i.date), i.cost != null ? eur(i.cost) : null].filter(Boolean).join(' · ') || '—'}</p>
              {(i.notes || i.content) && <p className="text-[12px] text-[#555] line-clamp-2">{i.notes || i.content}</p>}
              {i.link && safeUrl(i.link) && <a href={safeUrl(i.link)!} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-[11.5px] text-indigo-600 hover:underline inline-flex items-center gap-1"><ExternalLink className="w-3 h-3" /> Apri</a>}
            </div>
          ))}
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setEditing(null)}>
          <div className="bg-white rounded-[24px] w-full max-w-md p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[16px] font-extrabold text-[#161616]">{editing.title ? 'Modifica' : 'Nuovo'} · {editing.kind === 'gadget' ? 'Gadget' : editing.kind === 'evento' ? 'Evento' : 'Articolo blog'}</h3>
              <div className="flex items-center gap-1">
                {canEdit && editing.title && onDelete && <button onClick={() => { onDelete(editing.id); setEditing(null); }} className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-500 cursor-pointer bg-transparent border-none"><Trash2 className="w-4 h-4" /></button>}
                <button onClick={() => setEditing(null)} className="w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-500 cursor-pointer bg-transparent border-none"><X className="w-4 h-4" /></button>
              </div>
            </div>
            <ExtraForm item={editing} canEdit={canEdit} onSave={(i) => { onSave?.(i); setEditing(null); }} />
          </div>
        </div>
      )}
    </div>
  );
};

const ExtraForm: React.FC<{ item: SocMktItem; canEdit: boolean; onSave: (i: SocMktItem) => void }> = ({ item, canEdit, onSave }) => {
  const [d, setD] = React.useState(item);
  const set = (c: Partial<SocMktItem>) => setD((p) => ({ ...p, ...c }));
  const isBlog = d.kind === 'blog';
  return (
    <div className="flex flex-col gap-3">
      <input disabled={!canEdit} value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder="Titolo" className={inp} />
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1"><span className={lbl}>Data</span><input disabled={!canEdit} type="date" value={d.date || ''} onChange={(e) => set({ date: e.target.value || null })} className={inp} /></label>
        {isBlog ? (
          <label className="flex flex-col gap-1"><span className={lbl}>Stato</span>
            <select disabled={!canEdit} value={d.status || 'idea'} onChange={(e) => set({ status: e.target.value as SocMktItem['status'] })} className={inp}>{ED_STATUS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
        ) : (
          <label className="flex flex-col gap-1"><span className={lbl}>Costo €</span><input disabled={!canEdit} type="number" value={d.cost ?? ''} onChange={(e) => set({ cost: e.target.value ? Number(e.target.value) : null })} className={inp} /></label>
        )}
      </div>
      <label className="flex flex-col gap-1"><span className={lbl}>{isBlog ? 'Testo / bozza' : 'Note'}</span>
        <textarea disabled={!canEdit} value={(isBlog ? d.content : d.notes) || ''} onChange={(e) => set(isBlog ? { content: e.target.value || null } : { notes: e.target.value || null })} rows={3} className={`${inp} resize-none`} /></label>
      <label className="flex flex-col gap-1"><span className={lbl}>Link / URL</span><input disabled={!canEdit} value={d.link || ''} onChange={(e) => set({ link: e.target.value || null })} placeholder="https://…" className={inp} /></label>
      {canEdit && <button onClick={() => onSave({ ...d, title: d.title.trim() || 'Senza titolo', updatedAt: Date.now() })} className="px-4 py-2.5 rounded-xl bg-[#161616] hover:bg-black text-white text-[13px] font-bold cursor-pointer border-none">Salva</button>}
    </div>
  );
};

// ============================================================================
// Altro — comunicazioni in uscita (Newsletter · Ricorrenze · Recensioni) + Foto cantieri.
// Approccio "ibrido": genera testo + link mailto/wa.me pronti (niente invio
// automatico), salva i destinatari con stato su `mktOutreach` (predisposto per API).
// Destinatari SOLO con consenso (marketing/newsletter).
// ============================================================================
const enc = encodeURIComponent;
const waNum = (s?: string | null) => (s ? s.replace(/[^\d]/g, '').replace(/^00/, '') : '');
const mailtoBcc = (emails: string[], subject: string, body: string) =>
  `mailto:?bcc=${enc(emails.join(','))}&subject=${enc(subject)}&body=${enc(body)}`;
const waLink = (phone: string, text: string) => `https://wa.me/${waNum(phone)}?text=${enc(text)}`;

/** Pasqua (algoritmo gregoriano anonimo) → ISO yyyy-mm-dd. */
function easterISO(y: number): string {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
  return `${y}-${pad(mo)}-${pad(da)}`;
}
const festivitaOf = (y: number) => [
  { id: 'epifania', label: 'Epifania', date: `${y}-01-06` },
  { id: 'festa-donna', label: 'Festa della donna', date: `${y}-03-08` },
  { id: 'festa-papa', label: 'Festa del papà', date: `${y}-03-19` },
  { id: 'pasqua', label: 'Auguri di Pasqua', date: easterISO(y) },
  { id: 'festa-mamma', label: 'Festa della mamma', date: `${y}-05-11` },
  { id: 'ferragosto', label: 'Ferragosto', date: `${y}-08-15` },
  { id: 'natale', label: 'Buon Natale', date: `${y}-12-25` },
  { id: 'capodanno', label: 'Buon Anno', date: `${y}-12-31` },
];

const aiBtnCls = 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#e2e2e2] bg-white hover:bg-[#fafafa] text-[#b45309] text-[11.5px] font-bold cursor-pointer disabled:opacity-50';
const linkBtnCls = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#161616] hover:bg-black text-white text-[12px] font-bold cursor-pointer border-none';
const softBtnCls = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#e2e2e2] hover:border-black text-[#161616] text-[12px] font-bold cursor-pointer';

/** Bottone "✨ Bozza AI": riempie un testo via callAi (degrada se l'AI non è deployata). */
const AiDraft: React.FC<{ prompt: string; onResult: (t: string) => void; label?: string }> = ({ prompt, onResult, label }) => {
  const [loading, setLoading] = React.useState(false);
  const run = async () => {
    setLoading(true);
    try {
      const out = await callAi({ prompt, system: 'Sei il copywriter del gruppo Aulico (architettura/immobiliare, Puglia). Scrivi in italiano, tono caldo e professionale. Rispondi SOLO col testo del messaggio, senza preamboli né virgolette.', maxTokens: 320 });
      if (out && out.trim()) onResult(out.trim());
      else alert('AI non disponibile ora: scrivi il testo a mano (o riprova più tardi).');
    } catch { alert('AI non disponibile ora: scrivi il testo a mano.'); }
    finally { setLoading(false); }
  };
  return (
    <button type="button" onClick={run} disabled={loading} className={aiBtnCls} title="Genera una bozza con l'AI">
      {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />} {label || 'Bozza AI'}
    </button>
  );
};

interface AltroProps {
  acc: MktAccount;
  canEdit: boolean;
  contacts: MktContact[];
  cantierePhotos: MktCantierePhoto[];
  outreach: MktOutreach[];
  onSaveOutreach?: (o: MktOutreach) => void;
  onDeleteOutreach?: (id: string) => void;
  onSaveAccount?: (a: MktAccount) => void;
  onSavePost?: (p: EditorialPost) => void;
  /** Mostra un solo strumento (senza la barra): usato dalle schede Blog, Date importanti e Recensioni. */
  only?: AltroTool;
  /** Rubrica dell'account: i destinatari dei clienti terzi vengono SOLO da qui. */
  ownContacts?: MktClientContact[];
}
type AltroTool = 'newsletter' | 'ricorrenza' | 'recensione';
const ALTRO_TOOLS: { id: AltroTool; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'newsletter', label: 'Newsletter', icon: Mail },
  { id: 'ricorrenza', label: 'Messaggi ricorrenze', icon: Gift },
  { id: 'recensione', label: 'Recensioni', icon: Star },
];

const AltroTab: React.FC<AltroProps> = (props) => {
  const { acc, canEdit, contacts, outreach } = props;
  const [toolSel, setTool] = React.useState<AltroTool>('newsletter');
  const tool = props.only || toolSel;
  const isSoc = acc.kind === 'societa';
  // Destinatari con consenso, appartenenti alla società (per gli account-società).
  const [aTag, setATag] = React.useState<string | null>(null);
  const own = props.ownContacts || [];
  const ownTags = React.useMemo(() => Array.from(new Set(own.flatMap((c) => c.tags || []))).sort(), [own]);
  // Destinatari: per i CLIENTI TERZI solo la loro rubrica; per le società del gruppo la rubrica di Aulico + la propria.
  const audience = React.useMemo(() => {
    const fromOwn: MktContact[] = own
      .filter((c) => !c.unsubscribed && (!aTag || (c.tags || []).includes(aTag)))
      .map((c) => ({ id: c.id, name: c.name, email: c.consentEmail ? c.email || null : null, phone: c.consentWhatsapp ? c.phone || null : null, whatsapp: c.consentWhatsapp ? c.whatsapp || c.phone || null : null, consentMarketing: true, consentNewsletter: !!c.consentEmail }))
      .filter((c) => c.email || c.whatsapp || c.phone);
    const fromAulico = isSoc && !aTag ? contacts.filter((c) => c.category !== 'partner' && (c.consentNewsletter || c.consentMarketing) && c.societies?.[acc.id]) : [];
    return [...fromOwn, ...fromAulico];
  }, [contacts, own, isSoc, acc.id, aTag]);
  const mine = React.useMemo(() => outreach.filter((o) => o.accountId === acc.id), [outreach, acc.id]);
  const mkId = (k: string) => `out-${acc.id}-${k}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const save = (o: MktOutreach) => props.onSaveOutreach?.(o);
  const recipientsFrom = (list: MktContact[]): Record<string, MktOutreachRecipient> =>
    Object.fromEntries(list.map((c) => [c.id, { contactId: c.id, name: c.name, email: c.email || null, phone: c.whatsapp || c.phone || null, status: 'inviato' as const, sentAt: Date.now() }]));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2 flex-wrap text-[12px]">
        <span className="font-bold text-[#555]">Destinatari: {audience.length}</span>
        <span className="text-[#8f8f8f]">{isSoc ? '(rubrica Aulico della società + rubrica dell’account, solo con consenso)' : `(rubrica di ${acc.name}, solo con consenso)`}</span>
        {ownTags.length > 0 && (
          <span className="inline-flex items-center gap-1 flex-wrap">
            <button onClick={() => setATag(null)} className={`px-2 py-0.5 rounded-full text-[11.5px] font-bold border cursor-pointer ${!aTag ? 'bg-[#161616] text-white border-[#161616]' : 'bg-white text-[#555] border-[#e2e2e2]'}`}>Tutti</button>
            {ownTags.map((t) => <button key={t} onClick={() => setATag(t)} className={`px-2 py-0.5 rounded-full text-[11.5px] font-bold border cursor-pointer ${aTag === t ? 'bg-[#161616] text-white border-[#161616]' : 'bg-white text-[#555] border-[#e2e2e2]'}`}>{t}</button>)}
          </span>
        )}
      </div>
      {!props.only && <div className="pillbar inline-flex flex-wrap items-center bg-[#f0f0f0] border border-[#e2e2e2] p-[3px] rounded-full gap-[2px] self-start">
        {ALTRO_TOOLS.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setTool(id)} className={`inline-flex items-center gap-1.5 text-[11.5px] font-bold px-3 py-1.5 rounded-full cursor-pointer border-none ${tool === id ? 'bg-[#161616] text-white' : 'text-[#8a8a8a] bg-transparent hover:text-[#161616]'}`}>
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>}

      {tool === 'newsletter' && <NewsletterTool acc={acc} canEdit={canEdit} audience={audience} history={mine} mkId={mkId} onSave={save} recipientsFrom={recipientsFrom} onDelete={props.onDeleteOutreach} />}
      {tool === 'ricorrenza' && <RicorrenzeTool acc={acc} canEdit={canEdit} audience={audience} history={mine} mkId={mkId} onSave={save} recipientsFrom={recipientsFrom} onDelete={props.onDeleteOutreach} />}
      {tool === 'recensione' && <RecensioniTool acc={acc} canEdit={canEdit} audience={audience} history={mine} mkId={mkId} onSave={save} onSaveAccount={props.onSaveAccount} onDelete={props.onDeleteOutreach} />}

    </div>
  );
};

/** Riquadro comune con avviso destinatari + storico invii. */
const AudienceNote: React.FC<{ acc: MktAccount; count: number; withEmail?: number }> = ({ acc, count, withEmail }) => (
  <div className="text-[11.5px] text-[#6b6b6b] bg-[#f7f7f5] border border-[#eee] rounded-xl px-3 py-2">
    {acc.kind === 'societa' ? (
      <><b className="text-[#161616]">{count}</b> contatti con consenso {typeof withEmail === 'number' ? <>· <b className="text-[#161616]">{withEmail}</b> con email</> : null} appartenenti a <b>{acc.name}</b>.</>
    ) : (
      <>Per i clienti terzi i destinatari vanno gestiti dal cliente stesso: qui prepari solo il testo e i materiali.</>
    )}{' '}Solo chi ha dato il consenso (marketing/newsletter) compare qui.
  </div>
);
const OutreachHistory: React.FC<{ items: MktOutreach[]; onDelete?: (id: string) => void }> = ({ items, onDelete }) => (
  items.length === 0 ? null : (
    <div className="flex flex-col gap-1.5">
      <span className={lbl}>Storico</span>
      {items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 12).map((o) => (
        <div key={o.id} className="flex items-center justify-between gap-2 text-[12px] px-3 py-1.5 rounded-lg bg-white border border-[#eee]">
          <span className="truncate"><CheckCircle2 className="w-3.5 h-3.5 inline text-emerald-600 mr-1.5" />{o.title}</span>
          <span className="flex items-center gap-2 shrink-0 text-[#767676]">
            {o.recipients ? `${Object.keys(o.recipients).length} dest.` : ''} · {new Date(o.createdAt).toLocaleDateString('it-IT')}
            {onDelete && <button onClick={() => onDelete(o.id)} className="text-rose-500 hover:text-rose-700 cursor-pointer bg-transparent border-none p-0"><Trash2 className="w-3.5 h-3.5" /></button>}
          </span>
        </div>
      ))}
    </div>
  )
);

// ---- Newsletter -------------------------------------------------------------
interface ToolProps {
  acc: MktAccount; canEdit: boolean; audience: MktContact[]; history: MktOutreach[];
  mkId: (k: string) => string; onSave: (o: MktOutreach) => void;
  recipientsFrom: (l: MktContact[]) => Record<string, MktOutreachRecipient>;
  onDelete?: (id: string) => void;
}
const NewsletterTool: React.FC<ToolProps> = ({ acc, canEdit, audience, history, mkId, onSave, recipientsFrom, onDelete }) => {
  const [subject, setSubject] = React.useState('');
  const [body, setBody] = React.useState('');
  const withEmail = audience.filter((c) => c.email);
  const emails = withEmail.map((c) => c.email!) as string[];
  const canSend = canEdit && subject.trim() && body.trim() && emails.length > 0;
  const logSent = () => onSave({ id: mkId('nl'), accountId: acc.id, kind: 'newsletter', title: subject.trim(), body, channel: 'email', recipients: recipientsFrom(withEmail), status: 'inviata', createdAt: Date.now() });
  return (
    <div className="bg-white border border-[#e2e2e2] rounded-[22px] p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h4 className="text-[14px] font-extrabold text-[#161616] inline-flex items-center gap-2"><Mail className="w-4 h-4" /> Newsletter</h4>
        <AiDraft label="Bozza AI" prompt={`Scrivi una breve newsletter (max 120 parole) per "${acc.name}"${acc.tone ? `, tono ${acc.tone}` : ''}${acc.goals ? `. Obiettivo: ${acc.goals}` : ''}. Oggetto: "${subject || 'aggiornamento'}". Includi un saluto e una call to action gentile.`} onResult={(t) => setBody(t)} />
      </div>
      <AudienceNote acc={acc} count={audience.length} withEmail={withEmail.length} />
      <input disabled={!canEdit} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Oggetto della newsletter" className={inp} />
      <textarea disabled={!canEdit} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Testo della newsletter…" rows={7} className={inp + ' resize-y min-h-[120px]'} />
      <div className="flex items-center gap-2 flex-wrap">
        <a href={canSend ? mailtoBcc(emails, subject, body) : undefined} onClick={() => canSend && logSent()} className={`${linkBtnCls} ${canSend ? '' : 'opacity-40 pointer-events-none'}`}><Send className="w-4 h-4" /> Apri email ({emails.length} in ccn)</a>
        <button onClick={() => { navigator.clipboard?.writeText(body); }} disabled={!body.trim()} className={softBtnCls + ' disabled:opacity-40'}><Copy className="w-4 h-4" /> Copia testo</button>
      </div>
      <p className="text-[11.5px] text-[#a8a8a8]">I destinatari vanno in <b>copia nascosta (ccn)</b>. Quando l'invio email automatico sarà attivo, questa lista verrà usata dal backend.</p>
      <OutreachHistory items={history.filter((o) => o.kind === 'newsletter')} onDelete={onDelete} />
    </div>
  );
};

// ---- Ricorrenze -------------------------------------------------------------
const RicorrenzeTool: React.FC<ToolProps> = ({ acc, canEdit, audience, history, mkId, onSave, recipientsFrom, onDelete }) => {
  const year = new Date().getFullYear();
  const upcoming = React.useMemo(() => {
    const t = todayISO();
    const all = [...festivitaOf(year), ...festivitaOf(year + 1)];
    return all.filter((f) => f.date >= t).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);
  }, [year]);
  const [occId, setOccId] = React.useState(upcoming[0]?.id || 'custom');
  const occ = upcoming.find((u) => u.id === occId);
  const [title, setTitle] = React.useState(occ?.label || '');
  const [body, setBody] = React.useState('');
  React.useEffect(() => { setTitle(occ?.label || title); }, [occId]); // eslint-disable-line
  const withContact = audience.filter((c) => c.email || c.whatsapp || c.phone);
  const canLog = canEdit && title.trim() && body.trim() && withContact.length > 0;
  const logSent = () => onSave({ id: mkId('ric'), accountId: acc.id, kind: 'ricorrenza', title: title.trim(), body, occasion: occId, channel: 'misto', recipients: recipientsFrom(withContact), status: 'inviata', createdAt: Date.now() });
  return (
    <div className="bg-white border border-[#e2e2e2] rounded-[22px] p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h4 className="text-[14px] font-extrabold text-[#161616] inline-flex items-center gap-2"><Gift className="w-4 h-4" /> Messaggi per ricorrenze</h4>
        <AiDraft label="Bozza AI" prompt={`Scrivi un messaggio breve (max 45 parole) di auguri per l'occasione "${title || 'ricorrenza'}" da parte di "${acc.name}"${acc.tone ? `, tono ${acc.tone}` : ''}. Personale e caloroso, adatto a WhatsApp/email.`} onResult={(t) => setBody(t)} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="flex flex-col gap-1"><span className={lbl}>Occasione</span>
          <select disabled={!canEdit} value={occId} onChange={(e) => setOccId(e.target.value)} className={inp}>
            {upcoming.map((f) => <option key={f.id} value={f.id}>{f.label} · {dISO(f.date)}</option>)}
            <option value="custom">Occasione personalizzata…</option>
          </select>
        </label>
        <label className="flex flex-col gap-1"><span className={lbl}>Titolo</span>
          <input disabled={!canEdit} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Es. Anniversario ingresso in casa" className={inp} />
        </label>
      </div>
      <textarea disabled={!canEdit} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Testo degli auguri…" rows={4} className={inp + ' resize-y'} />
      <AudienceNote acc={acc} count={audience.length} />
      {canEdit && withContact.length > 0 && body.trim() && (
        <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto pr-1">
          {withContact.slice(0, 40).map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2 text-[12px] px-3 py-1.5 rounded-lg bg-[#fafafa] border border-[#eee]">
              <span className="truncate">{c.name}</span>
              <span className="flex items-center gap-1.5 shrink-0">
                {(c.whatsapp || c.phone) && <a href={waLink(c.whatsapp || c.phone!, body)} target="_blank" rel="noreferrer" className="text-emerald-600 hover:text-emerald-800" title="WhatsApp"><MessageCircle className="w-4 h-4" /></a>}
                {c.email && <a href={`mailto:${c.email}?subject=${enc(title)}&body=${enc(body)}`} className="text-[#161616] hover:text-black" title="Email"><Mail className="w-4 h-4" /></a>}
              </span>
            </div>
          ))}
        </div>
      )}
      <div><button onClick={logSent} disabled={!canLog} className={linkBtnCls + ' disabled:opacity-40'}><CheckCircle2 className="w-4 h-4" /> Segna come inviati ({withContact.length})</button></div>
      <OutreachHistory items={history.filter((o) => o.kind === 'ricorrenza')} onDelete={onDelete} />
    </div>
  );
};

// ---- Recensioni -------------------------------------------------------------
const RecensioniTool: React.FC<Omit<ToolProps, 'recipientsFrom'> & { onSaveAccount?: (a: MktAccount) => void }> = ({ acc, canEdit, audience, history, mkId, onSave, onSaveAccount, onDelete }) => {
  const [reviewUrl, setReviewUrl] = React.useState(acc.reviewUrl || '');
  const [body, setBody] = React.useState('');
  const saved = (acc.reviewUrl || '') === reviewUrl.trim();
  const targets = audience.filter((c) => c.whatsapp || c.phone || c.email);
  const msg = (name: string) => `${body}${reviewUrl.trim() ? `\n\n${reviewUrl.trim()}` : ''}`.replace('{nome}', name);
  const logOne = (c: MktContact) => onSave({ id: mkId('rev'), accountId: acc.id, kind: 'recensione', title: `Recensione — ${c.name}`, body, reviewUrl: reviewUrl.trim() || null, channel: c.whatsapp || c.phone ? 'whatsapp' : 'email', recipients: { [c.id]: { contactId: c.id, name: c.name, email: c.email || null, phone: c.whatsapp || c.phone || null, status: 'inviato', sentAt: Date.now() } }, status: 'inviata', createdAt: Date.now() });
  return (
    <div className="bg-white border border-[#e2e2e2] rounded-[22px] p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h4 className="text-[14px] font-extrabold text-[#161616] inline-flex items-center gap-2"><Star className="w-4 h-4" /> Richieste di recensione</h4>
        <AiDraft label="Bozza AI" prompt={`Scrivi un messaggio breve (max 40 parole) che chiede gentilmente una recensione a un cliente soddisfatto di "${acc.name}". Usa il segnaposto {nome} per il nome. Non includere il link (verrà aggiunto dopo).`} onResult={(t) => setBody(t)} />
      </div>
      <label className="flex flex-col gap-1"><span className={lbl}>Link recensione (Google, Trustpilot…)</span>
        <div className="flex items-center gap-2">
          <input disabled={!canEdit} value={reviewUrl} onChange={(e) => setReviewUrl(e.target.value)} placeholder="https://g.page/…/review" className={inp} />
          {canEdit && onSaveAccount && !saved && <button onClick={() => onSaveAccount({ ...acc, reviewUrl: reviewUrl.trim() || null })} className={softBtnCls}>Salva</button>}
        </div>
      </label>
      <textarea disabled={!canEdit} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Messaggio (usa {nome} per personalizzare)…" rows={3} className={inp + ' resize-y'} />
      <AudienceNote acc={acc} count={audience.length} />
      {canEdit && targets.length > 0 && body.trim() && (
        <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto pr-1">
          {targets.slice(0, 40).map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2 text-[12px] px-3 py-1.5 rounded-lg bg-[#fafafa] border border-[#eee]">
              <span className="truncate">{c.name}</span>
              <span className="flex items-center gap-2 shrink-0">
                {(c.whatsapp || c.phone) && <a href={waLink(c.whatsapp || c.phone!, msg(c.name))} onClick={() => logOne(c)} target="_blank" rel="noreferrer" className="text-emerald-600 hover:text-emerald-800" title="WhatsApp"><MessageCircle className="w-4 h-4" /></a>}
                {c.email && <a href={`mailto:${c.email}?subject=${enc('La tua opinione conta')}&body=${enc(msg(c.name))}`} onClick={() => logOne(c)} className="text-[#161616]" title="Email"><Mail className="w-4 h-4" /></a>}
              </span>
            </div>
          ))}
        </div>
      )}
      {targets.length === 0 && <p className="text-[11.5px] text-[#a8a8a8]">Nessun destinatario con consenso e recapito.</p>}
      <OutreachHistory items={history.filter((o) => o.kind === 'recensione')} onDelete={onDelete} />
    </div>
  );
};

// ---- Foto cantieri ----------------------------------------------------------

export default MarketingHub;
