/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Area Marketing — scheda PER ACCOUNT (le Campagne sono in MktCampagne.tsx):
 *  - DateTab: date importanti del cliente (festività, anniversari, eventi), anche ricorrenti ogni anno
 *    (Pasqua, Festa della mamma e Black Friday calcolate); "Prepara post" crea un'idea nel calendario.
 * Dati salvati DENTRO l'account (`MktAccount.campaigns` / `MktAccount.importantDates`): nessun nodo nuovo.
 */
import React from 'react';
import { Plus, X, Trash2, CalendarHeart, CalendarPlus, Pencil } from 'lucide-react';
import type { MktAccount, MktImportantDate, EditorialPost } from '../types';

const inp = 'w-full px-3 py-2 rounded-lg border border-[#e2e2e2] text-[13px] outline-none focus:border-[#161616] bg-white disabled:bg-[#f7f7f5]';
const lbl = 'text-[11px] font-bold uppercase tracking-wider text-[#767676]';
const mkid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayISO = () => isoOf(new Date());
const num = (v: any) => Number(String(v ?? '').replace(',', '.')) || 0;
const fmtD = (s?: string | null) => (s ? new Date(`${s}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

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
