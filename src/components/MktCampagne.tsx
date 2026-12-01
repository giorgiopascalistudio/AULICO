/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Area Marketing — scheda "Campagne" PER ACCOUNT: campagne pubblicitarie a pagamento complete,
 * strutturate come Meta Ads / Google Ads:
 *   1. Obiettivo e budget (giornaliero o totale)      4. Inserzioni (formato, creatività dall'Archivio,
 *   2. Pubblico (zona, età, genere, interessi…)          testo, titolo, CTA, link + UTM, anteprima)
 *   3. Posizionamenti (automatici o scelti)          5. Programmazione e verifica (date/ore, approvazione
 *                                                        cliente, checklist → "Programma")
 *                                                     6. Risultati (speso, copertura, click, lead… → CTR, €/lead)
 * Stato EFFETTIVO calcolato: una campagna "programmata" diventa "attiva" all'ora di avvio e
 * "conclusa" alla fine. Avvio/fine compaiono nel calendario editoriale (marks).
 * "Registra spesa" → MktExpense sponsorizzata (solo la quota non ancora registrata).
 * Dati dentro `MktAccount.campaigns`: nessun nodo nuovo.
 */
import React from 'react';
import {
  Megaphone, Plus, X, Trash2, Wallet, Pencil, Copy, Check, Image as ImageIcon, Link2, Users, LayoutGrid,
  Target, CalendarClock, BarChart3, CheckCircle2, Circle, Send,
} from 'lucide-react';
import type { MktAccount, MktPaidCampaign, MktAdCreative, MktExpense, MktAsset } from '../types';
import { eur, safeUrl } from '../utils';

const inp = 'w-full px-3 py-2 rounded-lg border border-[#e2e2e2] text-[13px] outline-none focus:border-[#161616] bg-white disabled:bg-[#f7f7f5]';
const lbl = 'text-[11px] font-bold uppercase tracking-wider text-[#767676]';
const mkid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const pad = (n: number) => String(n).padStart(2, '0');
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const num = (v: any) => Number(String(v ?? '').replace(',', '.')) || 0;
const n0 = (v: string) => (v === '' ? null : num(v));
const fmtD = (s?: string | null, t?: string | null) => (s ? `${new Date(`${s}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' })}${t ? ` ${t}` : ''}` : '—');
const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const imgOk = (u?: string | null) => (!u ? '' : u.startsWith('data:image/') ? u : safeUrl(u) || '');

export const CAMP_PLATFORMS = ['Meta (Instagram + Facebook)', 'Instagram', 'Facebook', 'Google Ads', 'TikTok', 'LinkedIn', 'YouTube', 'Altro'];
const GOALS: { id: string; label: string; hint: string }[] = [
  { id: 'Notorietà', label: 'Notorietà', hint: 'Farsi conoscere: più persone vedono il marchio.' },
  { id: 'Traffico al sito', label: 'Traffico', hint: 'Portare persone su sito, menu, pagina prenotazioni.' },
  { id: 'Interazioni', label: 'Interazioni', hint: 'Like, commenti, condivisioni, follower.' },
  { id: 'Messaggi', label: 'Messaggi', hint: 'Conversazioni su WhatsApp, Messenger o Direct.' },
  { id: 'Lead / contatti', label: 'Contatti (lead)', hint: 'Raccogliere nominativi con un modulo.' },
  { id: 'Vendite', label: 'Vendite', hint: 'Acquisti o prenotazioni tracciati.' },
];
const PLACEMENTS: Record<string, string[]> = {
  meta: ['Feed Instagram', 'Storie Instagram', 'Reel Instagram', 'Esplora Instagram', 'Feed Facebook', 'Storie Facebook', 'Reel Facebook', 'Marketplace', 'Messenger', 'Audience Network'],
  google: ['Rete di ricerca', 'Rete Display', 'YouTube', 'Discover', 'Gmail', 'Maps'],
  altro: ['Feed', 'Storie', 'Video'],
};
const placementsFor = (pf?: string | null) => (/google|youtube/i.test(pf || '') ? PLACEMENTS.google : /meta|instagram|facebook/i.test(pf || '') ? PLACEMENTS.meta : PLACEMENTS.altro);
const CTAS = ['Scopri di più', 'Prenota ora', 'Contattaci', 'Invia messaggio', 'Chiama ora', 'Iscriviti', 'Acquista ora', 'Richiedi preventivo', 'Guarda il menu', 'Ottieni indicazioni'];
const FORMATS: { id: MktAdCreative['format']; label: string }[] = [
  { id: 'immagine', label: 'Immagine singola' }, { id: 'carosello', label: 'Carosello' },
  { id: 'video', label: 'Video' }, { id: 'storia', label: 'Storia / Reel (9:16)' }, { id: 'testo', label: 'Solo testo (Ricerca)' },
];
const STATUS: { id: MktPaidCampaign['status']; label: string; color: string }[] = [
  { id: 'bozza', label: 'Bozza', color: '#6b7280' },
  { id: 'approvazione', label: 'In approvazione', color: '#b45309' },
  { id: 'programmata', label: 'Programmata', color: '#4338ca' },
  { id: 'attiva', label: 'Attiva', color: '#059669' },
  { id: 'pausa', label: 'In pausa', color: '#9a3412' },
  { id: 'conclusa', label: 'Conclusa', color: '#161616' },
];

/** Stato effettivo: programmata → attiva all'avvio; attiva/programmata → conclusa dopo la fine. */
export const effectiveStatus = (c: MktPaidCampaign): MktPaidCampaign['status'] => {
  const now = new Date();
  const startAt = c.start ? new Date(`${c.start}T${c.startTime || '00:00'}:00`) : null;
  const endAt = c.end ? new Date(`${c.end}T${c.endTime || '23:59'}:00`) : null;
  if ((c.status === 'programmata' || c.status === 'attiva') && endAt && now > endAt) return 'conclusa';
  if (c.status === 'programmata' && startAt && now >= startAt) return 'attiva';
  return c.status;
};
/** Giorni di durata (inclusi). */
const daysOf = (c: MktPaidCampaign) => (c.start && c.end ? Math.max(1, Math.round((new Date(`${c.end}T12:00:00`).getTime() - new Date(`${c.start}T12:00:00`).getTime()) / 86400000) + 1) : null);
/** Budget totale stimato (giornaliero × giorni). */
export const totalBudget = (c: MktPaidCampaign) => (c.budgetType === 'giornaliero' ? (daysOf(c) ? (c.budget || 0) * (daysOf(c) as number) : null) : c.budget || 0);
const utmUrl = (c: MktPaidCampaign, ad: MktAdCreative) => {
  const u = safeUrl((ad.url || '').trim());
  if (!u) return '';
  const src = /google/i.test(c.platform || '') ? 'google' : /tiktok/i.test(c.platform || '') ? 'tiktok' : /linkedin/i.test(c.platform || '') ? 'linkedin' : /youtube/i.test(c.platform || '') ? 'youtube' : 'meta';
  const p = new URLSearchParams({ utm_source: src, utm_medium: 'paid', utm_campaign: c.utmCampaign || slug(c.name) || 'campagna', utm_content: slug(ad.name || ad.id) });
  return `${u}${u.includes('?') ? '&' : '?'}${p.toString()}`;
};
/** Checklist pre-lancio. */
export const checklist = (c: MktPaidCampaign, acc: MktAccount) => {
  const ads = c.ads || [];
  return [
    { ok: !!c.name.trim() && !!c.goal, l: 'Nome e obiettivo' },
    { ok: !!c.budget && c.budget > 0, l: 'Budget' },
    { ok: !!c.start && (!!c.end || c.budgetType === 'totale'), l: 'Date di avvio e fine' },
    { ok: !!(c.audience?.location || '').trim(), l: 'Pubblico (almeno la zona)' },
    { ok: ads.length > 0 && ads.every((a) => (a.format === 'testo' || (a.media || []).length > 0) && !!(a.primaryText || '').trim()), l: 'Inserzioni complete (creatività + testo)' },
    { ok: !ads.some((a) => a.cta && a.cta !== 'Invia messaggio' && a.cta !== 'Chiama ora' && !safeUrl((a.url || '').trim())), l: 'Link di destinazione' },
    { ok: !!c.clientApprovedAt || acc.kind === 'societa', l: acc.kind === 'societa' ? 'Approvazione (non serve per le società)' : 'Approvazione del cliente' },
    { ok: acc.kind === 'societa' || !!acc.liberatoria, l: 'Liberatoria del cliente' },
  ];
};

// ============================================================================
export const CampagneTab: React.FC<{
  acc: MktAccount;
  canEdit: boolean;
  assets: MktAsset[];                 // archivio dell'account (per le creatività)
  onSaveAccount?: (a: MktAccount) => void;
  onSaveExpense?: (e: MktExpense) => void;
}> = ({ acc, canEdit, assets, onSaveAccount, onSaveExpense }) => {
  const list = acc.campaigns || [];
  const [editing, setEditing] = React.useState<MktPaidCampaign | null>(null);
  const [filter, setFilter] = React.useState<'tutte' | 'corso' | 'programmate' | 'concluse'>('tutte');

  const save = (c: MktPaidCampaign) => {
    const exists = list.some((x) => x.id === c.id);
    onSaveAccount?.({ ...acc, campaigns: exists ? list.map((x) => (x.id === c.id ? c : x)) : [...list, c] });
  };
  const remove = (id: string) => onSaveAccount?.({ ...acc, campaigns: list.filter((x) => x.id !== id) });
  const registerSpend = (c: MktPaidCampaign) => {
    const delta = Math.round(((c.spent || 0) - (c.spentRegistered || 0)) * 100) / 100;
    if (delta <= 0 || !onSaveExpense) return;
    const d = new Date();
    onSaveExpense({ id: mkid('exp'), accountId: acc.id, date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`, category: 'sponsorizzata', description: `Campagna "${c.name}"${c.platform ? ` · ${c.platform}` : ''}`, amount: delta, createdAt: Date.now() });
    save({ ...c, spentRegistered: (c.spentRegistered || 0) + delta, updatedAt: Date.now() });
  };
  const duplicate = (c: MktPaidCampaign) => {
    const copy: MktPaidCampaign = { ...c, id: mkid('cmp'), name: `${c.name} (copia)`, status: 'bozza', clientApprovedAt: null, spent: null, spentRegistered: null, impressions: null, reach: null, clicks: null, leads: null, conversions: null, ads: (c.ads || []).map((a) => ({ ...a, id: mkid('ad') })), createdAt: Date.now() };
    save(copy);
    setEditing(copy);
  };

  const withEff = list.map((c) => ({ c, eff: effectiveStatus(c) }));
  const shown = withEff
    .filter(({ eff }) => (filter === 'corso' ? eff === 'attiva' || eff === 'pausa' : filter === 'programmate' ? eff === 'programmata' || eff === 'approvazione' || eff === 'bozza' : filter === 'concluse' ? eff === 'conclusa' : true))
    .sort((a, b) => (b.c.start || '').localeCompare(a.c.start || ''));
  const spent = list.reduce((s, c) => s + (c.spent || 0), 0);
  const leads = list.reduce((s, c) => s + (c.leads || 0), 0);

  const blank = (): MktPaidCampaign => ({
    id: mkid('cmp'), name: '', platform: CAMP_PLATFORMS[0], goal: GOALS[0].id, status: 'bozza',
    start: todayISO(), startTime: '09:00', end: null, endTime: '23:59', budgetType: 'giornaliero', budget: null,
    audience: { location: '', radiusKm: 20, ageMin: 25, ageMax: 65, gender: 'tutti', interests: '', languages: 'Italiano', custom: '' },
    placements: [], ads: [], createdAt: Date.now(),
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-[17px] font-black text-[#161616] inline-flex items-center gap-2"><Megaphone className="w-4.5 h-4.5" /> Campagne pubblicitarie</h3>
          <p className="text-[12px] text-[#6b6b6b] font-semibold mt-0.5">Prepara e programma le sponsorizzate di {acc.name}: pubblico, inserzioni, date, approvazione e risultati.</p>
        </div>
        {canEdit && <button onClick={() => setEditing(blank())} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none"><Plus className="w-4 h-4" /> Nuova campagna</button>}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { l: 'Attive ora', v: String(withEff.filter((x) => x.eff === 'attiva').length) },
          { l: 'Programmate', v: String(withEff.filter((x) => x.eff === 'programmata').length) },
          { l: 'Speso totale', v: eur(spent) },
          { l: 'Lead ottenuti', v: String(leads) + (leads && spent ? ` · ${eur(spent / leads)}/lead` : '') },
        ].map((k) => (
          <div key={k.l} className="bg-white border border-[#e2e2e2] rounded-[16px] p-3.5 shadow-sm">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#a0a0a0]">{k.l}</p>
            <p className="text-[17px] font-black text-[#161616] mt-1 leading-none">{k.v}</p>
          </div>
        ))}
      </div>

      <div className="pillbar inline-flex items-center bg-[#f0f0f0] border border-[#e2e2e2] p-[3px] rounded-full gap-[2px] self-start">
        {([['tutte', 'Tutte'], ['corso', 'In corso'], ['programmate', 'Da lanciare'], ['concluse', 'Concluse']] as const).map(([id, l]) => (
          <button key={id} onClick={() => setFilter(id)} className={`text-[11.5px] font-bold px-3 py-1.5 rounded-full cursor-pointer border-none ${filter === id ? 'bg-[#161616] text-white' : 'text-[#8a8a8a] bg-transparent hover:text-[#161616]'}`}>{l}</button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="bg-white border border-dashed border-[#e2e2e2] rounded-[24px] p-10 text-center">
          <Megaphone className="w-8 h-8 text-gray-300 mx-auto mb-3" />
          <p className="text-[13.5px] text-[#6b6b6b] font-semibold">Nessuna campagna{filter !== 'tutte' ? ' per questo filtro' : ''}.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {shown.map(({ c, eff }) => {
            const s = STATUS.find((x) => x.id === eff) || STATUS[0];
            const tot = totalBudget(c);
            const pct = tot ? Math.min(100, Math.round(((c.spent || 0) / tot) * 100)) : 0;
            const ctr = c.impressions && c.clicks ? (c.clicks / c.impressions) * 100 : null;
            const cpl = c.leads && c.spent ? c.spent / c.leads : null;
            const toReg = Math.round(((c.spent || 0) - (c.spentRegistered || 0)) * 100) / 100;
            const chk = checklist(c, acc); const ready = chk.filter((x) => x.ok).length;
            return (
              <div key={c.id} className="bg-white border border-[#e2e2e2] rounded-[20px] p-4 shadow-sm flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <button onClick={() => setEditing(c)} className="min-w-0 text-left bg-transparent border-none p-0 cursor-pointer">
                    <b className="text-[14px] text-[#161616] block truncate">{c.name || 'Campagna'}</b>
                    <p className="text-[12px] text-[#6b6b6b] mt-0.5">{[c.platform, c.goal, `${(c.ads || []).length} inserzion${(c.ads || []).length === 1 ? 'e' : 'i'}`].filter(Boolean).join(' · ')}</p>
                    <p className="text-[11.5px] text-[#8f8f8f]">{fmtD(c.start, c.startTime)}{c.end ? ` → ${fmtD(c.end, c.endTime)}` : ''}</p>
                  </button>
                  <span className="text-[10.5px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#f1f1f1] text-[#555] inline-flex items-center gap-1 shrink-0"><span className="w-2 h-2 rounded-full" style={{ background: s.color }} />{s.label}</span>
                </div>
                {c.clientResponse && !c.clientResponse.approved && c.clientResponse.note && (eff === 'bozza' || eff === 'approvazione') && (
                  <p className="text-[12px] text-amber-900 bg-amber-50 rounded-lg px-2.5 py-1.5"><b>Il cliente chiede modifiche:</b> {c.clientResponse.note}</p>
                )}
                {c.clientResponse?.approved && eff === 'approvazione' && <p className="text-[12px] font-bold text-emerald-700">✓ Approvata dal cliente dal portale</p>}
                {(eff === 'bozza' || eff === 'approvazione') && (
                  <p className="text-[11.5px] font-bold text-[#555]">Pronta per il lancio: {ready}/{chk.length}{ready < chk.length ? ` · manca: ${chk.filter((x) => !x.ok).map((x) => x.l.toLowerCase()).slice(0, 2).join(', ')}` : ' ✓'}</p>
                )}
                <div>
                  <div className="flex items-center justify-between text-[12px] font-bold text-[#161616]"><span>{eur(c.spent || 0)} spesi</span><span className="text-[#767676]">{c.budgetType === 'giornaliero' ? `${eur(c.budget || 0)}/giorno${tot ? ` · ${eur(tot)} tot.` : ''}` : `su ${eur(c.budget || 0)}`}</span></div>
                  <div className="h-1.5 rounded-full bg-[#f0f0f0] mt-1 overflow-hidden"><div className="h-full bg-[#161616]" style={{ width: `${pct}%` }} /></div>
                </div>
                <div className="grid grid-cols-4 gap-1.5 text-center">
                  {[['Copertura', c.reach ? c.reach.toLocaleString('it-IT') : '—'], ['Click', c.clicks ? c.clicks.toLocaleString('it-IT') : '—'], ['CTR', ctr != null ? `${ctr.toFixed(1).replace('.', ',')}%` : '—'], ['€/lead', cpl != null ? eur(cpl) : '—']].map(([l, v]) => (
                    <div key={l} className="rounded-lg bg-[#fafaf8] border border-[#f0f0f0] py-1.5"><p className="text-[9.5px] font-bold uppercase tracking-wider text-[#a0a0a0]">{l}</p><p className="text-[12.5px] font-black text-[#161616]">{v}</p></div>
                  ))}
                </div>
                {canEdit && (
                  <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-[#f2f2f2]">
                    <button onClick={() => setEditing(c)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#e2e2e2] hover:border-black text-[#161616] text-[11.5px] font-bold cursor-pointer"><Pencil className="w-3.5 h-3.5" /> Apri</button>
                    <button onClick={() => duplicate(c)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#e2e2e2] hover:border-black text-[#161616] text-[11.5px] font-bold cursor-pointer"><Copy className="w-3.5 h-3.5" /> Duplica</button>
                    {eff === 'attiva' && <button onClick={() => save({ ...c, status: 'pausa', updatedAt: Date.now() })} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#e2e2e2] hover:border-black text-[#161616] text-[11.5px] font-bold cursor-pointer">Metti in pausa</button>}
                    {eff === 'pausa' && <button onClick={() => save({ ...c, status: 'attiva', updatedAt: Date.now() })} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#e2e2e2] hover:border-black text-[#161616] text-[11.5px] font-bold cursor-pointer">Riattiva</button>}
                    {toReg > 0 && onSaveExpense && <button onClick={() => registerSpend(c)} title="Aggiunge alle Spese dell'account la quota non ancora registrata (mese corrente)" className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#161616] hover:bg-black text-white text-[11.5px] font-bold cursor-pointer border-none ml-auto"><Wallet className="w-3.5 h-3.5" /> Registra spesa {eur(toReg)}</button>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <CampaignEditor
          acc={acc}
          assets={assets}
          initial={editing}
          canEdit={canEdit}
          isNew={!list.some((x) => x.id === editing.id)}
          onSave={(c) => save({ ...c, updatedAt: Date.now() })}
          onClose={() => setEditing(null)}
          onDelete={() => { remove(editing.id); setEditing(null); }}
        />
      )}
    </div>
  );
};

// ============================================================================
type Step = 'obiettivo' | 'pubblico' | 'posizionamenti' | 'inserzioni' | 'programmazione' | 'risultati';
const STEPS: { id: Step; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'obiettivo', label: 'Obiettivo e budget', icon: Target },
  { id: 'pubblico', label: 'Pubblico', icon: Users },
  { id: 'posizionamenti', label: 'Posizionamenti', icon: LayoutGrid },
  { id: 'inserzioni', label: 'Inserzioni', icon: ImageIcon },
  { id: 'programmazione', label: 'Programmazione', icon: CalendarClock },
  { id: 'risultati', label: 'Risultati', icon: BarChart3 },
];

const CampaignEditor: React.FC<{
  acc: MktAccount; assets: MktAsset[]; initial: MktPaidCampaign; canEdit: boolean; isNew: boolean;
  onSave: (c: MktPaidCampaign) => void; onClose: () => void; onDelete: () => void;
}> = ({ acc, assets, initial, canEdit, isNew, onSave, onClose, onDelete }) => {
  const [c, setC] = React.useState<MktPaidCampaign>({ ...initial, audience: { ...(initial.audience || {}) }, ads: [...(initial.ads || [])], placements: [...(initial.placements || [])] });
  const [step, setStep] = React.useState<Step>('obiettivo');
  const [armed, setArmed] = React.useState(false);
  const [adIdx, setAdIdx] = React.useState(0);
  const [copied, setCopied] = React.useState('');
  const set = (p: Partial<MktPaidCampaign>) => setC((x) => ({ ...x, ...p }));
  const setAud = (p: Partial<NonNullable<MktPaidCampaign['audience']>>) => setC((x) => ({ ...x, audience: { ...(x.audience || {}), ...p } }));
  const ads = c.ads || [];
  const ad = ads[adIdx] || null;
  const setAd = (p: Partial<MktAdCreative>) => setC((x) => ({ ...x, ads: (x.ads || []).map((a, i) => (i === adIdx ? { ...a, ...p } : a)) }));
  const addAd = () => { setC((x) => ({ ...x, ads: [...(x.ads || []), { id: mkid('ad'), name: `Inserzione ${(x.ads || []).length + 1}`, format: 'immagine', media: [], primaryText: '', headline: '', description: '', cta: 'Scopri di più', url: '' }] })); setAdIdx(ads.length); };
  const delAd = (i: number) => { setC((x) => ({ ...x, ads: (x.ads || []).filter((_, j) => j !== i) })); setAdIdx(0); };

  // Salvataggio: alla chiusura (X, fuori, Esc) e col pulsante, se c'è almeno il nome
  const dirty = JSON.stringify(c) !== JSON.stringify({ ...initial, audience: { ...(initial.audience || {}) }, ads: [...(initial.ads || [])], placements: [...(initial.placements || [])] });
  const close = () => { if (canEdit && c.name.trim() && (dirty || isNew)) onSave({ ...c, name: c.name.trim() }); onClose(); };
  const closeRef = React.useRef(close); closeRef.current = close;
  React.useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);

  const chk = checklist(c, acc);
  const allOk = chk.every((x) => x.ok);
  const tot = totalBudget(c);
  const days = daysOf(c);
  const pls = placementsFor(c.platform);
  const archive = assets.filter((a) => a.accountId === acc.id && (a.kind === 'immagine' || a.kind === 'video'));
  const copy = (t: string, k: string) => { try { navigator.clipboard.writeText(t); setCopied(k); setTimeout(() => setCopied(''), 1500); } catch { /* opzionale */ } };

  return (
    <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-center justify-center p-3" onClick={close}>
      <div className="bg-white rounded-[24px] w-full max-w-4xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
        {/* Testata */}
        <div className="flex items-center justify-between gap-2 px-5 pt-4 pb-3 border-b border-[#f0f0f0]">
          <div className="min-w-0 flex-1">
            <input disabled={!canEdit} value={c.name} onChange={(e) => set({ name: e.target.value })} placeholder="Nome campagna (es. Promo Natale menu degustazione)" className="w-full text-[17px] font-extrabold text-[#161616] outline-none bg-transparent placeholder:text-[#b0b0b0]" />
            <p className="text-[11.5px] text-[#8f8f8f] font-semibold">{acc.name} · {(STATUS.find((x) => x.id === effectiveStatus(c)) || STATUS[0]).label}</p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {!isNew && canEdit && <button onClick={() => (armed ? onDelete() : setArmed(true))} className={`px-2 py-1.5 rounded-lg text-[11.5px] font-bold cursor-pointer border-none inline-flex items-center gap-1 ${armed ? 'bg-rose-600 text-white' : 'bg-transparent text-rose-500 hover:bg-rose-50'}`}><Trash2 className="w-4 h-4" />{armed ? 'Conferma' : ''}</button>}
            <button onClick={close} title="Chiudi (si salva da solo)" className="w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-500 cursor-pointer bg-transparent border-none"><X className="w-4 h-4" /></button>
          </div>
        </div>
        {/* Passaggi */}
        <div className="flex gap-1 px-4 py-2 overflow-x-auto border-b border-[#f0f0f0]">
          {STEPS.map(({ id, label, icon: Icon }, i) => (
            <button key={id} onClick={() => setStep(id)} className={`inline-flex items-center gap-1.5 text-[12px] font-bold px-3 py-1.5 rounded-full cursor-pointer border-none whitespace-nowrap ${step === id ? 'bg-[#161616] text-white' : 'text-[#6b6b6b] bg-transparent hover:bg-[#f5f5f3]'}`}>
              <span className={`w-4.5 h-4.5 rounded-full text-[10px] flex items-center justify-center ${step === id ? 'bg-white text-[#161616]' : 'bg-[#ececec] text-[#555]'}`}>{i + 1}</span><Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {/* 1. OBIETTIVO E BUDGET */}
          {step === 'obiettivo' && (
            <div className="flex flex-col gap-4">
              <label className="flex flex-col gap-1 max-w-sm"><span className={lbl}>Piattaforma</span>
                <select disabled={!canEdit} value={c.platform || ''} onChange={(e) => set({ platform: e.target.value, placements: [] })} className={inp}>{CAMP_PLATFORMS.map((p) => <option key={p}>{p}</option>)}</select></label>
              <div className="flex flex-col gap-1.5"><span className={lbl}>Obiettivo</span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {GOALS.map((g) => (
                    <button key={g.id} disabled={!canEdit} onClick={() => set({ goal: g.id })} className={`text-left p-3 rounded-[14px] border cursor-pointer ${c.goal === g.id ? 'border-[#161616] ring-1 ring-[#161616] bg-white' : 'border-[#e2e2e2] bg-[#fafaf8] hover:border-[#c0c0c0]'}`}>
                      <b className="block text-[13px] text-[#161616]">{g.label}</b><span className="block text-[11.5px] text-[#6b6b6b] mt-0.5">{g.hint}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div className="flex flex-col gap-1"><span className={lbl}>Tipo di budget</span>
                  <div className="pillbar inline-flex items-center bg-[#f0f0f0] border border-[#e2e2e2] p-[3px] rounded-full gap-[2px] self-start">
                    {(['giornaliero', 'totale'] as const).map((t) => <button key={t} disabled={!canEdit} onClick={() => set({ budgetType: t })} className={`text-[11.5px] font-bold px-3 py-1.5 rounded-full cursor-pointer border-none ${(c.budgetType || 'giornaliero') === t ? 'bg-[#161616] text-white' : 'text-[#8a8a8a] bg-transparent'}`}>{t === 'giornaliero' ? 'Giornaliero' : 'Totale'}</button>)}
                  </div>
                </div>
                <label className="flex flex-col gap-1"><span className={lbl}>{(c.budgetType || 'giornaliero') === 'giornaliero' ? 'Budget al giorno €' : 'Budget totale €'}</span>
                  <input disabled={!canEdit} inputMode="decimal" value={c.budget ?? ''} onChange={(e) => set({ budget: n0(e.target.value) })} className={inp} /></label>
                <p className="text-[12.5px] font-bold text-[#161616] pb-2">{tot != null ? `Totale previsto ${eur(tot)}${days ? ` su ${days} giorni` : ''}` : 'Imposta le date per il totale'}</p>
              </div>
              <label className="flex flex-col gap-1"><span className={lbl}>Messaggio chiave / offerta</span>
                <input disabled={!canEdit} value={c.offer || ''} onChange={(e) => set({ offer: e.target.value || null })} placeholder="Es. Menu degustazione 4 portate a 45 €, solo a dicembre" className={inp} /></label>
            </div>
          )}

          {/* 2. PUBBLICO */}
          {step === 'pubblico' && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-[2fr_1fr] gap-3">
                <label className="flex flex-col gap-1"><span className={lbl}>Zona (città, provincia, indirizzo)</span>
                  <input disabled={!canEdit} value={c.audience?.location || ''} onChange={(e) => setAud({ location: e.target.value })} placeholder="Es. Lecce e provincia" className={inp} /></label>
                <label className="flex flex-col gap-1"><span className={lbl}>Raggio km</span>
                  <input disabled={!canEdit} inputMode="numeric" value={c.audience?.radiusKm ?? ''} onChange={(e) => setAud({ radiusKm: n0(e.target.value) })} className={inp} /></label>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <label className="flex flex-col gap-1"><span className={lbl}>Età da</span><input disabled={!canEdit} inputMode="numeric" value={c.audience?.ageMin ?? ''} onChange={(e) => setAud({ ageMin: n0(e.target.value) })} className={inp} /></label>
                <label className="flex flex-col gap-1"><span className={lbl}>Età a</span><input disabled={!canEdit} inputMode="numeric" value={c.audience?.ageMax ?? ''} onChange={(e) => setAud({ ageMax: n0(e.target.value) })} className={inp} /></label>
                <label className="flex flex-col gap-1"><span className={lbl}>Genere</span>
                  <select disabled={!canEdit} value={c.audience?.gender || 'tutti'} onChange={(e) => setAud({ gender: e.target.value as any })} className={inp}><option value="tutti">Tutti</option><option value="donne">Donne</option><option value="uomini">Uomini</option></select></label>
              </div>
              <label className="flex flex-col gap-1"><span className={lbl}>Interessi e comportamenti</span>
                <textarea disabled={!canEdit} rows={2} value={c.audience?.interests || ''} onChange={(e) => setAud({ interests: e.target.value })} placeholder="Es. cucina gourmet, vino, ristoranti, viaggi in Puglia, matrimoni" className={`${inp} resize-none`} /></label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1"><span className={lbl}>Lingue</span><input disabled={!canEdit} value={c.audience?.languages || ''} onChange={(e) => setAud({ languages: e.target.value })} placeholder="Italiano, Inglese" className={inp} /></label>
                <label className="flex flex-col gap-1"><span className={lbl}>Pubblici personalizzati / da escludere</span><input disabled={!canEdit} value={c.audience?.custom || ''} onChange={(e) => setAud({ custom: e.target.value })} placeholder="Es. visitatori sito 30 gg, simili ai clienti; escludi follower" className={inp} /></label>
              </div>
              {/google/i.test(c.platform || '') && (
                <label className="flex flex-col gap-1"><span className={lbl}>Parole chiave (Google)</span>
                  <textarea disabled={!canEdit} rows={2} value={c.audience?.keywords || ''} onChange={(e) => setAud({ keywords: e.target.value })} placeholder="Una per riga o separate da virgola: ristorante lecce, cena romantica lecce…" className={`${inp} resize-none`} /></label>
              )}
            </div>
          )}

          {/* 3. POSIZIONAMENTI */}
          {step === 'posizionamenti' && (
            <div className="flex flex-col gap-3">
              <label className="inline-flex items-center gap-2 cursor-pointer"><input type="checkbox" disabled={!canEdit} checked={!(c.placements || []).length} onChange={(e) => set({ placements: e.target.checked ? [] : [pls[0]] })} className="w-4 h-4 accent-[#161616]" /><span className="text-[13px] font-bold text-[#161616]">Posizionamenti automatici (consigliato: la piattaforma sceglie dove rende di più)</span></label>
              {(c.placements || []).length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {pls.map((p) => {
                    const on = (c.placements || []).includes(p);
                    return <button key={p} disabled={!canEdit} onClick={() => set({ placements: on ? (c.placements || []).filter((x) => x !== p) : [...(c.placements || []), p] })} className={`px-2.5 py-1.5 rounded-lg text-[12px] font-bold border cursor-pointer ${on ? 'bg-[#161616] text-white border-[#161616]' : 'bg-white text-[#555] border-[#e2e2e2]'}`}>{p}</button>;
                  })}
                </div>
              )}
              <label className="flex flex-col gap-1"><span className={lbl}>Tracciamento (pixel, conversioni, modulo)</span>
                <input disabled={!canEdit} value={c.tracking || ''} onChange={(e) => set({ tracking: e.target.value || null })} placeholder="Es. Pixel Meta sul sito · conversione 'prenotazione'" className={inp} /></label>
              <label className="flex flex-col gap-1 max-w-sm"><span className={lbl}>Nome UTM della campagna</span>
                <input disabled={!canEdit} value={c.utmCampaign ?? ''} onChange={(e) => set({ utmCampaign: e.target.value || null })} placeholder={slug(c.name) || 'promo-natale'} className={inp} /></label>
            </div>
          )}

          {/* 4. INSERZIONI */}
          {step === 'inserzioni' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-1.5 flex-wrap">
                {ads.map((a, i) => (
                  <button key={a.id} onClick={() => setAdIdx(i)} className={`px-3 py-1.5 rounded-full text-[12px] font-bold border cursor-pointer ${i === adIdx ? 'bg-[#161616] text-white border-[#161616]' : 'bg-white text-[#555] border-[#e2e2e2]'}`}>{a.name || `Inserzione ${i + 1}`}</button>
                ))}
                {canEdit && <button onClick={addAd} className="px-3 py-1.5 rounded-full text-[12px] font-bold border border-dashed border-[#c0c0c0] bg-white text-[#161616] cursor-pointer inline-flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> Inserzione</button>}
              </div>
              {!ad ? (
                <p className="text-[13px] text-[#767676] bg-[#fafafa] border border-[#ececec] rounded-xl p-6 text-center">Aggiungi un'inserzione: puoi prepararne più varianti (testi o immagini diverse) per vedere quale funziona meglio.</p>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-4">
                  <div className="flex flex-col gap-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="flex flex-col gap-1"><span className={lbl}>Nome variante</span><input disabled={!canEdit} value={ad.name} onChange={(e) => setAd({ name: e.target.value })} className={inp} /></label>
                      <label className="flex flex-col gap-1"><span className={lbl}>Formato</span><select disabled={!canEdit} value={ad.format} onChange={(e) => setAd({ format: e.target.value as MktAdCreative['format'] })} className={inp}>{FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
                    </div>
                    {ad.format !== 'testo' && (
                      <div className="flex flex-col gap-1.5"><span className={lbl}>Creatività {ad.format === 'carosello' ? '(2–10 immagini)' : ''} · dall'Archivio del cliente</span>
                        {archive.length === 0 ? <p className="text-[12px] text-[#8f8f8f]">L'Archivio di {acc.name} è vuoto: carica le immagini nella scheda Archivio, oppure incolla un link qui sotto.</p> : (
                          <div className="grid grid-cols-5 sm:grid-cols-7 gap-1.5 max-h-[150px] overflow-y-auto p-0.5">
                            {archive.map((as) => {
                              const url = as.data || as.url || '';
                              const on = (ad.media || []).some((m) => m.url === url);
                              const single = ad.format !== 'carosello';
                              return (
                                <button key={as.id} disabled={!canEdit} onClick={() => setAd({ media: on ? (ad.media || []).filter((m) => m.url !== url) : single ? [{ url, name: as.name }] : [...(ad.media || []), { url, name: as.name }] })} className={`relative aspect-square rounded-lg overflow-hidden p-0 cursor-pointer border-2 ${on ? 'border-[#161616]' : 'border-transparent'}`}>
                                  {imgOk(url) && as.kind === 'immagine' ? <img src={imgOk(url)} alt="" className="w-full h-full object-cover" /> : <span className="w-full h-full bg-[#f0f0f0] flex items-center justify-center text-[10px] text-[#767676] px-1 text-center">{as.name}</span>}
                                  {on && <span className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-[#161616] text-white flex items-center justify-center"><Check className="w-3 h-3" /></span>}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {canEdit && <LinkAdder onAdd={(u) => setAd({ media: ad.format === 'carosello' ? [...(ad.media || []), { url: u, name: 'Link' }] : [{ url: u, name: 'Link' }] })} />}
                      </div>
                    )}
                    <label className="flex flex-col gap-1"><span className={lbl}>Testo principale *</span>
                      <textarea disabled={!canEdit} rows={4} value={ad.primaryText || ''} onChange={(e) => setAd({ primaryText: e.target.value })} placeholder="Il testo sopra l'immagine: aggancio, beneficio, invito all'azione." className={`${inp} resize-none`} />
                      <span className="text-[10.5px] text-[#a0a0a0] text-right">{(ad.primaryText || '').length} caratteri · consigliati max 125</span></label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="flex flex-col gap-1"><span className={lbl}>Titolo</span><input disabled={!canEdit} value={ad.headline || ''} onChange={(e) => setAd({ headline: e.target.value })} placeholder="Max 40 caratteri" className={inp} /></label>
                      <label className="flex flex-col gap-1"><span className={lbl}>Descrizione</span><input disabled={!canEdit} value={ad.description || ''} onChange={(e) => setAd({ description: e.target.value })} placeholder="Riga sotto il titolo (facoltativa)" className={inp} /></label>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_2fr] gap-2.5">
                      <label className="flex flex-col gap-1"><span className={lbl}>Pulsante (CTA)</span><select disabled={!canEdit} value={ad.cta || ''} onChange={(e) => setAd({ cta: e.target.value })} className={inp}>{CTAS.map((x) => <option key={x}>{x}</option>)}</select></label>
                      <label className="flex flex-col gap-1"><span className={lbl}>Link di destinazione</span><input disabled={!canEdit} value={ad.url || ''} onChange={(e) => setAd({ url: e.target.value })} placeholder="https://… (sito, prenotazioni, WhatsApp)" className={inp} /></label>
                    </div>
                    {utmUrl(c, ad) && (
                      <div className="flex items-center gap-2 bg-[#fafaf8] border border-[#eee] rounded-lg px-2.5 py-1.5">
                        <Link2 className="w-3.5 h-3.5 text-[#767676] shrink-0" />
                        <span className="text-[11px] text-[#555] font-mono truncate flex-1">{utmUrl(c, ad)}</span>
                        <button onClick={() => copy(utmUrl(c, ad), ad.id)} className="text-[11px] font-bold text-[#161616] bg-transparent border-none cursor-pointer shrink-0">{copied === ad.id ? '✓ Copiato' : 'Copia link con UTM'}</button>
                      </div>
                    )}
                    {canEdit && <button onClick={() => delAd(adIdx)} className="self-start text-[11.5px] font-bold text-rose-600 bg-transparent border-none cursor-pointer inline-flex items-center gap-1"><Trash2 className="w-3.5 h-3.5" /> Elimina questa inserzione</button>}
                  </div>
                  <AdPreview acc={acc} ad={ad} />
                </div>
              )}
            </div>
          )}

          {/* 5. PROGRAMMAZIONE E VERIFICA */}
          {step === 'programmazione' && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="flex flex-col gap-1"><span className={lbl}>Avvio</span><input disabled={!canEdit} type="date" value={c.start || ''} onChange={(e) => set({ start: e.target.value || null })} className={inp} /></label>
                <label className="flex flex-col gap-1"><span className={lbl}>Ora avvio</span><input disabled={!canEdit} type="time" value={c.startTime || ''} onChange={(e) => set({ startTime: e.target.value || null })} className={inp} /></label>
                <label className="flex flex-col gap-1"><span className={lbl}>Fine</span><input disabled={!canEdit} type="date" value={c.end || ''} onChange={(e) => set({ end: e.target.value || null })} className={inp} /></label>
                <label className="flex flex-col gap-1"><span className={lbl}>Ora fine</span><input disabled={!canEdit} type="time" value={c.endTime || ''} onChange={(e) => set({ endTime: e.target.value || null })} className={inp} /></label>
              </div>
              <label className="flex flex-col gap-1"><span className={lbl}>Fasce orarie (facoltativo)</span>
                <input disabled={!canEdit} value={c.schedule || ''} onChange={(e) => set({ schedule: e.target.value || null })} placeholder="Es. solo 11–14 e 18–22, tutti i giorni" className={inp} /></label>

              {acc.kind === 'cliente' && (
                <div className="rounded-[14px] border border-[#e6e6e6] bg-[#fafaf8] p-3 flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <b className="text-[13px] text-[#161616]">Approvazione del cliente</b>
                    <p className="text-[12px] text-[#6b6b6b]">{c.clientApprovedAt ? `Approvata il ${new Date(c.clientApprovedAt).toLocaleDateString('it-IT')}${c.clientResponse?.approved ? ' dal portale' : ''}` : c.clientResponse && !c.clientResponse.approved ? `Il cliente chiede modifiche: "${c.clientResponse.note || ''}"` : 'Con "Inviata al cliente" la vede nel suo portale e la approva da lì (o segnala tu l\'approvazione).'}</p>
                  </div>
                  {canEdit && (c.clientApprovedAt
                    ? <button onClick={() => set({ clientApprovedAt: null })} className="px-3 py-1.5 rounded-lg bg-white border border-[#e2e2e2] text-[12px] font-bold cursor-pointer">Annulla approvazione</button>
                    : <div className="flex items-center gap-1.5">
                        {c.status === 'bozza' && <button onClick={() => set({ status: 'approvazione' })} className="px-3 py-1.5 rounded-lg bg-white border border-[#e2e2e2] text-[12px] font-bold cursor-pointer inline-flex items-center gap-1"><Send className="w-3.5 h-3.5" /> Inviata al cliente</button>}
                        <button onClick={() => set({ clientApprovedAt: Date.now() })} className="px-3 py-1.5 rounded-lg bg-[#161616] text-white text-[12px] font-bold cursor-pointer border-none inline-flex items-center gap-1"><Check className="w-3.5 h-3.5" /> Approvata</button>
                      </div>)}
                </div>
              )}

              <div className="rounded-[14px] border border-[#e6e6e6] p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#767676] mb-2">Verifica prima del lancio</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {chk.map((x) => (
                    <span key={x.l} className={`inline-flex items-center gap-2 text-[12.5px] font-semibold ${x.ok ? 'text-emerald-800' : 'text-[#6b6b6b]'}`}>{x.ok ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <Circle className="w-4 h-4 text-[#c0c0c0]" />}{x.l}</span>
                  ))}
                </div>
              </div>

              {canEdit && (
                <div className="flex items-center gap-2 flex-wrap">
                  {(c.status === 'bozza' || c.status === 'approvazione') && (
                    <button disabled={!allOk} onClick={() => set({ status: 'programmata' })} className="px-4 py-2.5 rounded-xl bg-[#161616] hover:bg-black text-white text-[13px] font-bold cursor-pointer border-none disabled:opacity-40 inline-flex items-center gap-2"><CalendarClock className="w-4 h-4" /> Programma la campagna</button>
                  )}
                  {c.status === 'programmata' && <button onClick={() => set({ status: 'bozza' })} className="px-4 py-2.5 rounded-xl bg-white border border-[#e2e2e2] text-[13px] font-bold cursor-pointer">Rimetti in bozza</button>}
                  <p className="text-[12px] text-[#6b6b6b]">{c.status === 'programmata' ? `Si attiva da sola il ${fmtD(c.start, c.startTime)} e compare nel calendario editoriale.` : allOk ? 'Tutto pronto.' : 'Completa la verifica per poterla programmare.'}</p>
                </div>
              )}
              <p className="text-[11.5px] text-[#8f8f8f]">La pubblicazione vera si fa su Gestione inserzioni (Meta) o Google Ads, copiando da qui testi, pubblico e link con UTM: Aulico non è collegato agli account pubblicitari.</p>
            </div>
          )}

          {/* 6. RISULTATI */}
          {step === 'risultati' && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {([['spent', 'Speso €'], ['impressions', 'Impression'], ['reach', 'Copertura'], ['clicks', 'Click'], ['leads', 'Lead / contatti'], ['conversions', 'Conversioni'], ['messages', 'Messaggi']] as const).map(([k, l]) => (
                  <label key={k} className="flex flex-col gap-1"><span className={lbl}>{l}</span><input disabled={!canEdit} inputMode="decimal" value={(c as any)[k] ?? ''} onChange={(e) => set({ [k]: n0(e.target.value) } as any)} className={inp} /></label>
                ))}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  ['CTR', c.impressions && c.clicks ? `${((c.clicks / c.impressions) * 100).toFixed(2).replace('.', ',')}%` : '—'],
                  ['Costo per click', c.clicks && c.spent ? eur(c.spent / c.clicks) : '—'],
                  ['Costo per lead', c.leads && c.spent ? eur(c.spent / c.leads) : '—'],
                  ['CPM (1000 impression)', c.impressions && c.spent ? eur((c.spent / c.impressions) * 1000) : '—'],
                ].map(([l, v]) => <div key={l} className="rounded-[12px] bg-[#fafaf8] border border-[#eee] p-3"><p className="text-[10px] font-bold uppercase tracking-wider text-[#a0a0a0]">{l}</p><p className="text-[16px] font-black text-[#161616]">{v}</p></div>)}
              </div>
              <label className="flex flex-col gap-1"><span className={lbl}>Note e cosa abbiamo imparato</span>
                <textarea disabled={!canEdit} rows={3} value={c.notes || ''} onChange={(e) => set({ notes: e.target.value || null })} placeholder="Variante migliore, pubblico che ha risposto meglio, cosa cambiare la prossima volta…" className={`${inp} resize-none`} /></label>
            </div>
          )}
        </div>

        {/* Piede */}
        <div className="flex items-center justify-between gap-2 px-5 py-3 border-t border-[#f0f0f0]">
          <button disabled={step === STEPS[0].id} onClick={() => setStep(STEPS[STEPS.findIndex((s) => s.id === step) - 1].id)} className="px-3.5 py-2 rounded-xl bg-white border border-[#e2e2e2] text-[12.5px] font-bold cursor-pointer disabled:opacity-30">Indietro</button>
          <span className="text-[11px] text-[#8f8f8f] hidden sm:block">Si salva da sola alla chiusura</span>
          {step !== STEPS[STEPS.length - 1].id
            ? <button onClick={() => setStep(STEPS[STEPS.findIndex((s) => s.id === step) + 1].id)} className="px-3.5 py-2 rounded-xl bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none">Avanti</button>
            : <button onClick={close} className="px-3.5 py-2 rounded-xl bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none">Fatto</button>}
        </div>
      </div>
    </div>
  );
};

const LinkAdder: React.FC<{ onAdd: (u: string) => void }> = ({ onAdd }) => {
  const [v, setV] = React.useState('');
  return (
    <div className="inline-flex items-center gap-1 bg-white border border-[#e2e2e2] rounded-lg px-1.5 py-1 self-start">
      <Link2 className="w-3.5 h-3.5 text-[#767676]" />
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder="…oppure link a immagine/video" className="text-[11.5px] outline-none w-[200px]" />
      <button onClick={() => { const u = v.trim(); if (safeUrl(u)) { onAdd(u); setV(''); } }} className="text-[12px] font-bold text-[#161616] px-1.5 cursor-pointer bg-transparent border-none">Aggiungi</button>
    </div>
  );
};

/** Anteprima stile feed social (indicativa). */
export const AdPreview: React.FC<{ acc: MktAccount; ad: MktAdCreative }> = ({ acc, ad }) => {
  const first = (ad.media || [])[0];
  const src = first ? imgOk(first.url) : '';
  const story = ad.format === 'storia';
  if (ad.format === 'testo') {
    return (
      <div className="rounded-[14px] border border-[#e2e2e2] p-3 bg-white self-start w-full">
        <p className="text-[10.5px] font-bold text-[#767676] mb-1">Anteprima · annuncio di ricerca</p>
        <p className="text-[11px] text-[#202124]"><b>Sponsorizzato</b> · {(ad.url || '').replace(/^https?:\/\//, '').split('/')[0] || 'sito.it'}</p>
        <p className="text-[15px] text-[#1a0dab] leading-snug">{ad.headline || 'Titolo dell\'annuncio'}</p>
        <p className="text-[12px] text-[#4d5156]">{ad.primaryText || ad.description || 'Testo dell\'annuncio…'}</p>
      </div>
    );
  }
  return (
    <div className="self-start w-full">
      <p className="text-[10.5px] font-bold text-[#767676] mb-1">Anteprima indicativa</p>
      <div className={`rounded-[14px] border border-[#e2e2e2] bg-white overflow-hidden ${story ? 'max-w-[220px]' : ''}`}>
        <div className="flex items-center gap-2 px-2.5 py-2">
          <span className="w-7 h-7 rounded-full shrink-0" style={{ background: acc.color || '#d4d4d4' }} />
          <span className="min-w-0"><b className="block text-[12px] text-[#161616] truncate">{acc.name}</b><span className="block text-[10px] text-[#767676]">Sponsorizzato</span></span>
        </div>
        {!story && ad.primaryText && <p className="px-2.5 pb-2 text-[11.5px] text-[#161616] whitespace-pre-wrap line-clamp-4">{ad.primaryText}</p>}
        <div className={`relative bg-[#f0f0f0] ${story ? 'aspect-[9/16]' : 'aspect-square'}`}>
          {src ? <img src={src} alt="" className="w-full h-full object-cover" /> : <span className="absolute inset-0 flex items-center justify-center text-[#9a9a9a]"><ImageIcon className="w-8 h-8" /></span>}
          {ad.format === 'carosello' && (ad.media || []).length > 1 && <span className="absolute top-2 right-2 bg-black/60 text-white text-[10px] font-bold px-1.5 py-0.5 rounded">1/{(ad.media || []).length}</span>}
        </div>
        <div className="flex items-center justify-between gap-2 px-2.5 py-2 bg-[#f7f7f7]">
          <span className="min-w-0"><b className="block text-[12px] text-[#161616] truncate">{ad.headline || 'Titolo'}</b>{ad.description && <span className="block text-[10.5px] text-[#767676] truncate">{ad.description}</span>}</span>
          <span className="px-2.5 py-1 rounded-md bg-[#e4e6eb] text-[11px] font-bold text-[#161616] shrink-0">{ad.cta || 'Scopri di più'}</span>
        </div>
      </div>
    </div>
  );
};

export default CampagneTab;
