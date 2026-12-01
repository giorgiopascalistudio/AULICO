/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Area Marketing — due schede PER ACCOUNT (come Workflow, KPI…):
 *  - CampagneTab: campagne pubblicitarie a pagamento (Meta, Google Ads, TikTok…), budget/speso,
 *    risultati (impressioni, click, lead → CTR e costo per lead), "Registra spesa" → Spese dell'account.
 *  - DateTab: date importanti del cliente (festività, anniversari, eventi), anche ricorrenti ogni anno
 *    (Pasqua, Festa della mamma e Black Friday calcolate); "Prepara post" crea un'idea nel calendario.
 * Dati salvati DENTRO l'account (`MktAccount.campaigns` / `MktAccount.importantDates`): nessun nodo nuovo.
 */
import React from 'react';
import { Megaphone, Plus, X, Trash2, CalendarHeart, Wallet, CalendarPlus, Pencil } from 'lucide-react';
import type { MktAccount, MktPaidCampaign, MktImportantDate, MktExpense, EditorialPost } from '../types';
import { eur } from '../utils';

const inp = 'w-full px-3 py-2 rounded-lg border border-[#e2e2e2] text-[13px] outline-none focus:border-[#161616] bg-white disabled:bg-[#f7f7f5]';
const lbl = 'text-[11px] font-bold uppercase tracking-wider text-[#767676]';
const mkid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayISO = () => isoOf(new Date());
const num = (v: any) => Number(String(v ?? '').replace(',', '.')) || 0;
const fmtD = (s?: string | null) => (s ? new Date(`${s}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

// ============================================================================
// CAMPAGNE PUBBLICITARIE
// ============================================================================
export const CAMP_PLATFORMS = ['Meta (Instagram + Facebook)', 'Instagram', 'Facebook', 'Google Ads', 'TikTok', 'LinkedIn', 'YouTube', 'Altro'];
export const CAMP_GOALS = ['Notorietà', 'Traffico al sito', 'Interazioni', 'Messaggi', 'Lead / contatti', 'Vendite'];
const CAMP_STATUS: { id: MktPaidCampaign['status']; label: string; color: string }[] = [
  { id: 'bozza', label: 'Bozza', color: '#6b7280' },
  { id: 'attiva', label: 'Attiva', color: '#059669' },
  { id: 'pausa', label: 'In pausa', color: '#b45309' },
  { id: 'conclusa', label: 'Conclusa', color: '#4338ca' },
];

export const CampagneTab: React.FC<{
  acc: MktAccount;
  canEdit: boolean;
  onSaveAccount?: (a: MktAccount) => void;
  onSaveExpense?: (e: MktExpense) => void;
}> = ({ acc, canEdit, onSaveAccount, onSaveExpense }) => {
  const list = acc.campaigns || [];
  const [editing, setEditing] = React.useState<MktPaidCampaign | null>(null);
  const [filter, setFilter] = React.useState<'tutte' | 'attive' | 'concluse'>('tutte');

  const save = (c: MktPaidCampaign) => {
    const exists = list.some((x) => x.id === c.id);
    onSaveAccount?.({ ...acc, campaigns: exists ? list.map((x) => (x.id === c.id ? c : x)) : [...list, c] });
  };
  const remove = (id: string) => onSaveAccount?.({ ...acc, campaigns: list.filter((x) => x.id !== id) });
  const registerSpend = (c: MktPaidCampaign) => {
    const delta = Math.round(((c.spent || 0) - (c.spentRegistered || 0)) * 100) / 100;
    if (delta <= 0 || !onSaveExpense) return;
    const d = new Date();
    onSaveExpense({
      id: mkid('exp'), accountId: acc.id, date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`,
      category: 'sponsorizzata', description: `Campagna "${c.name}"${c.platform ? ` · ${c.platform}` : ''}`,
      amount: delta, createdAt: Date.now(),
    });
    save({ ...c, spentRegistered: (c.spentRegistered || 0) + delta, updatedAt: Date.now() });
  };

  const shown = list
    .filter((c) => (filter === 'attive' ? c.status === 'attiva' || c.status === 'pausa' : filter === 'concluse' ? c.status === 'conclusa' : true))
    .sort((a, b) => (b.start || '').localeCompare(a.start || ''));
  const active = list.filter((c) => c.status === 'attiva');
  const budget = list.reduce((s, c) => s + (c.budget || 0), 0);
  const spent = list.reduce((s, c) => s + (c.spent || 0), 0);
  const leads = list.reduce((s, c) => s + (c.leads || 0), 0);

  const blank = (): MktPaidCampaign => ({
    id: mkid('cmp'), name: '', platform: CAMP_PLATFORMS[0], goal: CAMP_GOALS[0], status: 'bozza',
    start: todayISO(), end: null, budget: null, spent: null, impressions: null, clicks: null, leads: null,
    link: null, notes: null, createdAt: Date.now(),
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-[17px] font-black text-[#161616] inline-flex items-center gap-2"><Megaphone className="w-4.5 h-4.5" /> Campagne pubblicitarie</h3>
          <p className="text-[12px] text-[#6b6b6b] font-semibold mt-0.5">Le sponsorizzate di {acc.name}: budget, speso e risultati. La spesa si registra nelle Spese dell'account.</p>
        </div>
        {canEdit && <button onClick={() => setEditing(blank())} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none"><Plus className="w-4 h-4" /> Nuova campagna</button>}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { l: 'Attive ora', v: String(active.length) },
          { l: 'Budget totale', v: eur(budget) },
          { l: 'Speso', v: eur(spent) },
          { l: 'Lead ottenuti', v: String(leads) + (leads && spent ? ` · ${eur(spent / leads)}/lead` : '') },
        ].map((k) => (
          <div key={k.l} className="bg-white border border-[#e2e2e2] rounded-[16px] p-3.5 shadow-sm">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#a0a0a0]">{k.l}</p>
            <p className="text-[17px] font-black text-[#161616] mt-1 leading-none">{k.v}</p>
          </div>
        ))}
      </div>

      <div className="pillbar inline-flex items-center bg-[#f0f0f0] border border-[#e2e2e2] p-[3px] rounded-full gap-[2px] self-start">
        {([['tutte', 'Tutte'], ['attive', 'In corso'], ['concluse', 'Concluse']] as const).map(([id, l]) => (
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
          {shown.map((c) => {
            const s = CAMP_STATUS.find((x) => x.id === c.status) || CAMP_STATUS[0];
            const pct = c.budget ? Math.min(100, Math.round(((c.spent || 0) / c.budget) * 100)) : 0;
            const ctr = c.impressions && c.clicks ? (c.clicks / c.impressions) * 100 : null;
            const cpl = c.leads && c.spent ? c.spent / c.leads : null;
            const toReg = Math.round(((c.spent || 0) - (c.spentRegistered || 0)) * 100) / 100;
            return (
              <div key={c.id} className="bg-white border border-[#e2e2e2] rounded-[20px] p-4 shadow-sm flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <b className="text-[14px] text-[#161616] block truncate">{c.name || 'Campagna'}</b>
                    <p className="text-[12px] text-[#6b6b6b] mt-0.5">{[c.platform, c.goal].filter(Boolean).join(' · ')}</p>
                    <p className="text-[11.5px] text-[#8f8f8f]">{fmtD(c.start)}{c.end ? ` → ${fmtD(c.end)}` : ''}</p>
                  </div>
                  <span className="text-[10.5px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#f1f1f1] text-[#555] inline-flex items-center gap-1 shrink-0"><span className="w-2 h-2 rounded-full" style={{ background: s.color }} />{s.label}</span>
                </div>
                <div>
                  <div className="flex items-center justify-between text-[12px] font-bold text-[#161616]"><span>{eur(c.spent || 0)} spesi</span><span className="text-[#767676]">su {eur(c.budget || 0)}</span></div>
                  <div className="h-1.5 rounded-full bg-[#f0f0f0] mt-1 overflow-hidden"><div className="h-full bg-[#161616]" style={{ width: `${pct}%` }} /></div>
                </div>
                <div className="grid grid-cols-4 gap-1.5 text-center">
                  {[['Impression', c.impressions ? c.impressions.toLocaleString('it-IT') : '—'], ['Click', c.clicks ? c.clicks.toLocaleString('it-IT') : '—'], ['CTR', ctr != null ? `${ctr.toFixed(1).replace('.', ',')}%` : '—'], ['€/lead', cpl != null ? eur(cpl) : '—']].map(([l, v]) => (
                    <div key={l} className="rounded-lg bg-[#fafaf8] border border-[#f0f0f0] py-1.5"><p className="text-[9.5px] font-bold uppercase tracking-wider text-[#a0a0a0]">{l}</p><p className="text-[12.5px] font-black text-[#161616]">{v}</p></div>
                  ))}
                </div>
                {canEdit && (
                  <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-[#f2f2f2]">
                    <button onClick={() => setEditing(c)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#e2e2e2] hover:border-black text-[#161616] text-[11.5px] font-bold cursor-pointer"><Pencil className="w-3.5 h-3.5" /> Modifica</button>
                    {toReg > 0 && onSaveExpense && <button onClick={() => registerSpend(c)} title="Aggiunge la spesa non ancora registrata alle Spese dell'account (mese corrente)" className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#161616] hover:bg-black text-white text-[11.5px] font-bold cursor-pointer border-none"><Wallet className="w-3.5 h-3.5" /> Registra spesa {eur(toReg)}</button>}
                    {(c.spentRegistered || 0) > 0 && toReg <= 0 && <span className="text-[11.5px] font-bold text-emerald-700">✓ Spesa registrata</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <CampaignEditor
          initial={editing}
          isNew={!list.some((x) => x.id === editing.id)}
          onClose={() => setEditing(null)}
          onSave={(c) => { save({ ...c, updatedAt: Date.now() }); setEditing(null); }}
          onDelete={() => { remove(editing.id); setEditing(null); }}
        />
      )}
    </div>
  );
};

const CampaignEditor: React.FC<{ initial: MktPaidCampaign; isNew: boolean; onClose: () => void; onSave: (c: MktPaidCampaign) => void; onDelete: () => void }> = ({ initial, isNew, onClose, onSave, onDelete }) => {
  const [c, setC] = React.useState<MktPaidCampaign>(initial);
  const set = (p: Partial<MktPaidCampaign>) => setC((x) => ({ ...x, ...p }));
  const n = (v: string) => (v === '' ? null : num(v));
  const [armed, setArmed] = React.useState(false);
  return (
    <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-[24px] w-full max-w-xl max-h-[92vh] overflow-y-auto p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[16px] font-extrabold text-[#161616] inline-flex items-center gap-2"><Megaphone className="w-4.5 h-4.5" /> {isNew ? 'Nuova campagna' : 'Modifica campagna'}</h3>
          <div className="flex items-center gap-1">
            {!isNew && <button onClick={() => (armed ? onDelete() : setArmed(true))} className={`px-2 py-1.5 rounded-lg text-[11.5px] font-bold cursor-pointer border-none inline-flex items-center gap-1 ${armed ? 'bg-rose-600 text-white' : 'bg-transparent text-rose-500 hover:bg-rose-50'}`}><Trash2 className="w-4 h-4" />{armed ? 'Conferma' : ''}</button>}
            <button onClick={onClose} className="w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-500 cursor-pointer bg-transparent border-none"><X className="w-4 h-4" /></button>
          </div>
        </div>
        <div className="flex flex-col gap-2.5">
          <label className="flex flex-col gap-1"><span className={lbl}>Nome campagna *</span><input autoFocus value={c.name} onChange={(e) => set({ name: e.target.value })} placeholder="Es. Promo Natale menu degustazione" className={inp} /></label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <label className="flex flex-col gap-1"><span className={lbl}>Piattaforma</span><select value={c.platform || ''} onChange={(e) => set({ platform: e.target.value })} className={inp}>{CAMP_PLATFORMS.map((p) => <option key={p}>{p}</option>)}</select></label>
            <label className="flex flex-col gap-1"><span className={lbl}>Obiettivo</span><select value={c.goal || ''} onChange={(e) => set({ goal: e.target.value })} className={inp}>{CAMP_GOALS.map((p) => <option key={p}>{p}</option>)}</select></label>
            <label className="flex flex-col gap-1"><span className={lbl}>Stato</span><select value={c.status} onChange={(e) => set({ status: e.target.value as MktPaidCampaign['status'] })} className={inp}>{CAMP_STATUS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <label className="flex flex-col gap-1"><span className={lbl}>Inizio</span><input type="date" value={c.start || ''} onChange={(e) => set({ start: e.target.value || null })} className={inp} /></label>
            <label className="flex flex-col gap-1"><span className={lbl}>Fine</span><input type="date" value={c.end || ''} onChange={(e) => set({ end: e.target.value || null })} className={inp} /></label>
            <label className="flex flex-col gap-1"><span className={lbl}>Budget €</span><input inputMode="decimal" value={c.budget ?? ''} onChange={(e) => set({ budget: n(e.target.value) })} className={inp} /></label>
            <label className="flex flex-col gap-1"><span className={lbl}>Speso €</span><input inputMode="decimal" value={c.spent ?? ''} onChange={(e) => set({ spent: n(e.target.value) })} className={inp} /></label>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <label className="flex flex-col gap-1"><span className={lbl}>Impression</span><input inputMode="numeric" value={c.impressions ?? ''} onChange={(e) => set({ impressions: n(e.target.value) })} className={inp} /></label>
            <label className="flex flex-col gap-1"><span className={lbl}>Click</span><input inputMode="numeric" value={c.clicks ?? ''} onChange={(e) => set({ clicks: n(e.target.value) })} className={inp} /></label>
            <label className="flex flex-col gap-1"><span className={lbl}>Lead</span><input inputMode="numeric" value={c.leads ?? ''} onChange={(e) => set({ leads: n(e.target.value) })} className={inp} /></label>
          </div>
          <label className="flex flex-col gap-1"><span className={lbl}>Link (gestione inserzioni o post)</span><input value={c.link || ''} onChange={(e) => set({ link: e.target.value || null })} placeholder="https://…" className={inp} /></label>
          <label className="flex flex-col gap-1"><span className={lbl}>Note (target, creatività, risultati)</span><textarea rows={3} value={c.notes || ''} onChange={(e) => set({ notes: e.target.value || null })} className={`${inp} resize-none`} /></label>
        </div>
        <button onClick={() => c.name.trim() && onSave({ ...c, name: c.name.trim() })} disabled={!c.name.trim()} className="mt-4 w-full px-4 py-2.5 rounded-xl bg-[#161616] hover:bg-black text-white text-[13px] font-bold cursor-pointer border-none disabled:opacity-40">Salva campagna</button>
      </div>
    </div>
  );
};

// ============================================================================
// DATE IMPORTANTI
// ============================================================================
/** Pasqua (algoritmo di Gauss/Meeus) per l'anno dato. */
const easter = (y: number) => {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
};
/** n-esima domenica di un mese (Festa della mamma = 2ª domenica di maggio). */
const nthSunday = (y: number, month0: number, n: number) => { const d = new Date(y, month0, 1); d.setDate(1 + ((7 - d.getDay()) % 7) + 7 * (n - 1)); return d; };
/** Black Friday = venerdì dopo il 4° giovedì di novembre. */
const blackFriday = (y: number) => { const d = new Date(y, 10, 1); d.setDate(1 + ((4 - d.getDay() + 7) % 7) + 21 + 1); return d; };

const occurrenceIn = (dt: MktImportantDate, y: number): Date => {
  if (dt.rule === 'pasqua') return easter(y);
  if (dt.rule === 'mamma') return nthSunday(y, 4, 2);
  if (dt.rule === 'blackfriday') return blackFriday(y);
  const [, mm, dd] = dt.date.split('-').map(Number);
  return new Date(y, (mm || 1) - 1, dd || 1);
};
/** Prossima ricorrenza da oggi (le date singole restano la loro data). */
export const nextOccurrence = (dt: MktImportantDate): string => {
  if (!dt.recurring) return dt.date;
  const t = todayISO();
  const y = new Date().getFullYear();
  const cur = isoOf(occurrenceIn(dt, y));
  return cur >= t ? cur : isoOf(occurrenceIn(dt, y + 1));
};
export const daysUntil = (iso: string) => Math.round((new Date(`${iso}T12:00:00`).getTime() - new Date(`${todayISO()}T12:00:00`).getTime()) / 86400000);

const DATE_KINDS: { id: MktImportantDate['kind']; label: string }[] = [
  { id: 'festivita', label: 'Festività' }, { id: 'anniversario', label: 'Anniversario' },
  { id: 'evento', label: 'Evento' }, { id: 'promo', label: 'Promozione / saldi' }, { id: 'altro', label: 'Altro' },
];
const PRESETS: { title: string; date: string; rule?: MktImportantDate['rule'] }[] = [
  { title: 'Capodanno', date: '2000-01-01' }, { title: 'San Valentino', date: '2000-02-14' },
  { title: 'Festa della donna', date: '2000-03-08' }, { title: 'Festa del papà', date: '2000-03-19' },
  { title: 'Pasqua', date: '2000-04-01', rule: 'pasqua' }, { title: 'Festa della mamma', date: '2000-05-10', rule: 'mamma' },
  { title: 'Ferragosto', date: '2000-08-15' }, { title: 'Halloween', date: '2000-10-31' },
  { title: 'Black Friday', date: '2000-11-27', rule: 'blackfriday' }, { title: 'Natale', date: '2000-12-25' },
];

export const DateTab: React.FC<{
  acc: MktAccount;
  canEdit: boolean;
  onSaveAccount?: (a: MktAccount) => void;
  onSavePost?: (p: EditorialPost) => void;
}> = ({ acc, canEdit, onSaveAccount, onSavePost }) => {
  const list = acc.importantDates || [];
  const [editing, setEditing] = React.useState<MktImportantDate | null>(null);
  const [presets, setPresets] = React.useState(false);
  const [made, setMade] = React.useState<Record<string, boolean>>({});

  const save = (d: MktImportantDate) => {
    const exists = list.some((x) => x.id === d.id);
    onSaveAccount?.({ ...acc, importantDates: exists ? list.map((x) => (x.id === d.id ? d : x)) : [...list, d] });
  };
  const remove = (id: string) => onSaveAccount?.({ ...acc, importantDates: list.filter((x) => x.id !== id) });
  const addPresets = (titles: string[]) => {
    const add = PRESETS.filter((p) => titles.includes(p.title) && !list.some((x) => x.title === p.title)).map((p) => ({
      id: mkid('dt'), title: p.title, date: p.date, rule: p.rule || null, recurring: true, kind: 'festivita' as const,
      remindDays: 14, notes: null, createdAt: Date.now(),
    }));
    if (add.length) onSaveAccount?.({ ...acc, importantDates: [...list, ...add] });
    setPresets(false);
  };
  const preparePost = (d: MktImportantDate, when: string) => {
    onSavePost?.({
      id: `ed-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, channel: acc.id, dateISO: when, time: null,
      topic: d.title, platform: 'Instagram', caption: '', hashtags: '', notes: d.notes || 'Da data importante',
      status: 'idea', workflow: { ideazione: true }, media: [], createdAt: Date.now(),
    });
    setMade((m) => ({ ...m, [d.id]: true }));
  };

  const rows = list.map((d) => ({ d, next: nextOccurrence(d) })).filter((r) => r.d.recurring || r.next >= todayISO()).sort((a, b) => a.next.localeCompare(b.next));
  const past = list.filter((d) => !d.recurring && d.date < todayISO());

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-[17px] font-black text-[#161616] inline-flex items-center gap-2"><CalendarHeart className="w-4.5 h-4.5" /> Date importanti</h3>
          <p className="text-[12px] text-[#6b6b6b] font-semibold mt-0.5">Festività, anniversari ed eventi di {acc.name}. Compaiono nel calendario editoriale e nell'Area Marketing quando si avvicinano.</p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={() => setPresets(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#e2e2e2] hover:border-[#161616] text-[#161616] text-[12.5px] font-bold cursor-pointer">Aggiungi festività</button>
            <button onClick={() => setEditing({ id: mkid('dt'), title: '', date: todayISO(), recurring: true, kind: 'anniversario', remindDays: 14, rule: null, notes: null, createdAt: Date.now() })} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none"><Plus className="w-4 h-4" /> Nuova data</button>
          </div>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="bg-white border border-dashed border-[#e2e2e2] rounded-[24px] p-10 text-center">
          <CalendarHeart className="w-8 h-8 text-gray-300 mx-auto mb-3" />
          <p className="text-[13.5px] text-[#6b6b6b] font-semibold">Nessuna data. Aggiungi le festività o le date del cliente (apertura, anniversario, eventi).</p>
        </div>
      ) : (
        <div className="bg-white border border-[#e2e2e2] rounded-[20px] overflow-hidden">
          {rows.map(({ d, next }) => {
            const days = daysUntil(next);
            const soon = days <= (d.remindDays ?? 14);
            const kind = DATE_KINDS.find((k) => k.id === d.kind)?.label || '';
            const postDay = isoOf(new Date(new Date(`${next}T12:00:00`).getTime() - 2 * 86400000));
            return (
              <div key={d.id} className="flex items-center gap-3 px-4 py-3 border-b border-[#f2f2f2] last:border-b-0">
                <div className="w-12 text-center shrink-0">
                  <p className="text-[18px] font-black text-[#161616] leading-none">{new Date(`${next}T12:00:00`).getDate()}</p>
                  <p className="text-[10.5px] font-bold uppercase text-[#8f8f8f]">{new Date(`${next}T12:00:00`).toLocaleDateString('it-IT', { month: 'short' })}</p>
                </div>
                <div className="min-w-0 flex-1">
                  <b className="text-[13.5px] text-[#161616] block truncate">{d.title}</b>
                  <p className="text-[11.5px] text-[#767676]">{[kind, d.recurring ? 'ogni anno' : null, d.notes].filter(Boolean).join(' · ')}</p>
                </div>
                <span className={`text-[11px] font-extrabold px-2 py-0.5 rounded-full shrink-0 ${days === 0 ? 'bg-[#161616] text-white' : soon ? 'bg-amber-50 text-amber-800' : 'bg-[#f1f1f1] text-[#555]'}`}>{days === 0 ? 'Oggi' : days === 1 ? 'Domani' : `tra ${days} gg`}</span>
                {canEdit && onSavePost && (made[d.id]
                  ? <span className="text-[11.5px] font-bold text-emerald-700 shrink-0">✓ Nel calendario</span>
                  : <button onClick={() => preparePost(d, postDay >= todayISO() ? postDay : next)} title="Crea un'idea di post nel calendario editoriale 2 giorni prima" className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#e2e2e2] hover:border-black text-[#161616] text-[11.5px] font-bold cursor-pointer shrink-0"><CalendarPlus className="w-3.5 h-3.5" /> Prepara post</button>)}
                {canEdit && <button onClick={() => setEditing(d)} className="w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-[#555] cursor-pointer bg-transparent border-none shrink-0"><Pencil className="w-3.5 h-3.5" /></button>}
              </div>
            );
          })}
        </div>
      )}
      {past.length > 0 && <p className="text-[11.5px] text-[#8f8f8f]">{past.length} date singole già passate (non mostrate).</p>}

      {presets && <PresetModal existing={list.map((x) => x.title)} onClose={() => setPresets(false)} onAdd={addPresets} />}
      {editing && (
        <DateEditor
          initial={editing}
          isNew={!list.some((x) => x.id === editing.id)}
          onClose={() => setEditing(null)}
          onSave={(d) => { save(d); setEditing(null); }}
          onDelete={() => { remove(editing.id); setEditing(null); }}
        />
      )}
    </div>
  );
};

const PresetModal: React.FC<{ existing: string[]; onClose: () => void; onAdd: (titles: string[]) => void }> = ({ existing, onClose, onAdd }) => {
  const [sel, setSel] = React.useState<Record<string, boolean>>({});
  const avail = PRESETS.filter((p) => !existing.includes(p.title));
  return (
    <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-[24px] w-full max-w-md p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[16px] font-extrabold text-[#161616]">Aggiungi festività</h3>
          <button onClick={onClose} className="w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-500 cursor-pointer bg-transparent border-none"><X className="w-4 h-4" /></button>
        </div>
        {avail.length === 0 ? <p className="text-[13px] text-[#6b6b6b]">Sono già tutte presenti.</p> : (
          <div className="flex flex-wrap gap-1.5">
            {avail.map((p) => (
              <button key={p.title} onClick={() => setSel((s) => ({ ...s, [p.title]: !s[p.title] }))} className={`px-2.5 py-1.5 rounded-lg text-[12px] font-bold border cursor-pointer ${sel[p.title] ? 'bg-[#161616] text-white border-[#161616]' : 'bg-white text-[#555] border-[#e2e2e2]'}`}>{p.title}</button>
            ))}
          </div>
        )}
        <div className="flex items-center gap-2 mt-4">
          {avail.length > 0 && <button onClick={() => setSel(Object.fromEntries(avail.map((p) => [p.title, true])))} className="px-3 py-2.5 rounded-xl bg-white border border-[#e2e2e2] text-[12.5px] font-bold cursor-pointer">Tutte</button>}
          <button onClick={() => onAdd(Object.keys(sel).filter((k) => sel[k]))} disabled={!Object.values(sel).some(Boolean)} className="flex-1 px-4 py-2.5 rounded-xl bg-[#161616] hover:bg-black text-white text-[13px] font-bold cursor-pointer border-none disabled:opacity-40">Aggiungi</button>
        </div>
        <p className="text-[11.5px] text-[#8f8f8f] mt-2">Pasqua, Festa della mamma e Black Friday si ricalcolano da sole ogni anno.</p>
      </div>
    </div>
  );
};

const DateEditor: React.FC<{ initial: MktImportantDate; isNew: boolean; onClose: () => void; onSave: (d: MktImportantDate) => void; onDelete: () => void }> = ({ initial, isNew, onClose, onSave, onDelete }) => {
  const [d, setD] = React.useState<MktImportantDate>(initial);
  const set = (p: Partial<MktImportantDate>) => setD((x) => ({ ...x, ...p }));
  const [armed, setArmed] = React.useState(false);
  return (
    <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-[24px] w-full max-w-md p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[16px] font-extrabold text-[#161616] inline-flex items-center gap-2"><CalendarHeart className="w-4.5 h-4.5" /> {isNew ? 'Nuova data' : 'Modifica data'}</h3>
          <div className="flex items-center gap-1">
            {!isNew && <button onClick={() => (armed ? onDelete() : setArmed(true))} className={`px-2 py-1.5 rounded-lg text-[11.5px] font-bold cursor-pointer border-none inline-flex items-center gap-1 ${armed ? 'bg-rose-600 text-white' : 'bg-transparent text-rose-500 hover:bg-rose-50'}`}><Trash2 className="w-4 h-4" />{armed ? 'Conferma' : ''}</button>}
            <button onClick={onClose} className="w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-500 cursor-pointer bg-transparent border-none"><X className="w-4 h-4" /></button>
          </div>
        </div>
        <div className="flex flex-col gap-2.5">
          <label className="flex flex-col gap-1"><span className={lbl}>Cosa *</span><input autoFocus value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder="Es. Anniversario apertura, compleanno titolare…" className={inp} /></label>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1"><span className={lbl}>Data</span><input type="date" disabled={!!d.rule} value={d.date} onChange={(e) => set({ date: e.target.value })} className={inp} /></label>
            <label className="flex flex-col gap-1"><span className={lbl}>Tipo</span><select value={d.kind} onChange={(e) => set({ kind: e.target.value as MktImportantDate['kind'] })} className={inp}>{DATE_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></label>
          </div>
          <div className="grid grid-cols-2 gap-2.5 items-end">
            <label className="inline-flex items-center gap-2 cursor-pointer h-9"><input type="checkbox" checked={d.recurring} onChange={(e) => set({ recurring: e.target.checked })} className="w-4 h-4 accent-[#161616]" /><span className="text-[12.5px] font-bold text-[#161616]">Si ripete ogni anno</span></label>
            <label className="flex flex-col gap-1"><span className={lbl}>Avvisa (giorni prima)</span><input inputMode="numeric" value={d.remindDays ?? ''} onChange={(e) => set({ remindDays: e.target.value === '' ? null : num(e.target.value) })} className={inp} /></label>
          </div>
          <label className="flex flex-col gap-1"><span className={lbl}>Note (idea per il contenuto, regalo…)</span><input value={d.notes || ''} onChange={(e) => set({ notes: e.target.value || null })} className={inp} /></label>
        </div>
        <button onClick={() => d.title.trim() && onSave({ ...d, title: d.title.trim() })} disabled={!d.title.trim()} className="mt-4 w-full px-4 py-2.5 rounded-xl bg-[#161616] hover:bg-black text-white text-[13px] font-bold cursor-pointer border-none disabled:opacity-40">Salva data</button>
      </div>
    </div>
  );
};

/** Date in arrivo di un account (per calendario e avvisi). */
export const upcomingDates = (acc: MktAccount, withinDays = 400) =>
  (acc.importantDates || [])
    .map((d) => ({ d, next: nextOccurrence(d) }))
    .filter((r) => r.next >= todayISO() && daysUntil(r.next) <= withinDays);
