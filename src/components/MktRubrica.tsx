/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Area Marketing — "Rubrica" PER ACCOUNT: i clienti del cliente (es. i clienti di un negozio seguito da
 * Strategico), separati dalla rubrica di Aulico. Servono per newsletter, messaggi per le ricorrenze e
 * richieste di recensione dell'account.
 * Nodo `mktClientContacts/<accountId>/<contactId>`. Consenso esplicito per email e WhatsApp (con data e
 * provenienza): chi non ha consenso o si è disiscritto NON finisce tra i destinatari.
 * Import da Excel/CSV (con scelta esplicita sul consenso) ed export.
 */
import React from 'react';
import { Users, Plus, Upload, Search, X, Trash2, Pencil, Mail, MessageCircle, Cake } from 'lucide-react';
import type { MktAccount, MktClientContact } from '../types';
import ExportMenu from './ExportMenu';
import { readTabularFile, type ExportColumn } from '../dataIO';

const inp = 'w-full px-3 py-2 rounded-lg border border-[#e2e2e2] text-[13px] outline-none focus:border-[#161616] bg-white';
const lbl = 'text-[11px] font-bold uppercase tracking-wider text-[#767676]';
const mkid = () => `cc-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const SOURCES = ['Modulo in negozio', 'Sito web', 'Evento', 'Social', 'Importato', 'Altro'];
const norm = (s?: string | null) => (s || '').trim().toLowerCase();
const phoneNorm = (s?: string | null) => (s || '').replace(/[^\d+]/g, '');
const fmtBday = (s?: string | null) => (s ? new Date(`${s}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' }) : '');

export const RubricaTab: React.FC<{
  acc: MktAccount;
  canEdit: boolean;
  contacts: MktClientContact[];                 // di questo account
  onSave?: (c: MktClientContact) => void;
  onSaveMany?: (list: MktClientContact[]) => void;
  onDelete?: (id: string) => void;
}> = ({ acc, canEdit, contacts, onSave, onSaveMany, onDelete }) => {
  const [q, setQ] = React.useState('');
  const [tag, setTag] = React.useState<string | null>(null);
  const [only, setOnly] = React.useState<'tutti' | 'email' | 'whatsapp' | 'senza'>('tutti');
  const [editing, setEditing] = React.useState<MktClientContact | null>(null);
  const [importing, setImporting] = React.useState<{ rows: MktClientContact[]; dup: number } | null>(null);
  const [err, setErr] = React.useState('');
  const fileRef = React.useRef<HTMLInputElement>(null);

  const tags = React.useMemo(() => Array.from(new Set(contacts.flatMap((c) => c.tags || []))).sort(), [contacts]);
  const canEmail = (c: MktClientContact) => !!c.email && !!c.consentEmail && !c.unsubscribed;
  const canWa = (c: MktClientContact) => !!(c.whatsapp || c.phone) && !!c.consentWhatsapp && !c.unsubscribed;
  const s = norm(q);
  const shown = contacts
    .filter((c) => !s || `${c.name} ${c.email || ''} ${c.phone || ''} ${c.whatsapp || ''} ${(c.tags || []).join(' ')}`.toLowerCase().includes(s))
    .filter((c) => !tag || (c.tags || []).includes(tag))
    .filter((c) => (only === 'email' ? canEmail(c) : only === 'whatsapp' ? canWa(c) : only === 'senza' ? !canEmail(c) && !canWa(c) : true))
    .sort((a, b) => a.name.localeCompare(b.name));
  const month = new Date().getMonth() + 1;
  const bdays = contacts.filter((c) => c.birthday && Number(c.birthday.slice(5, 7)) === month);

  const COLS: ExportColumn<MktClientContact>[] = [
    { header: 'Nome', value: (c) => c.name, width: 28 },
    { header: 'Email', value: (c) => c.email || '', width: 28 },
    { header: 'Telefono', value: (c) => c.phone || '', width: 16 },
    { header: 'WhatsApp', value: (c) => c.whatsapp || '', width: 16 },
    { header: 'Etichette', value: (c) => (c.tags || []).join(', '), width: 22 },
    { header: 'Compleanno', value: (c) => c.birthday || '', width: 12 },
    { header: 'Consenso email', value: (c) => (c.consentEmail ? 'sì' : 'no'), width: 10 },
    { header: 'Consenso WhatsApp', value: (c) => (c.consentWhatsapp ? 'sì' : 'no'), width: 10 },
    { header: 'Provenienza', value: (c) => c.consentSource || '', width: 16 },
  ];

  const onFile = async (f?: File) => {
    if (!f) return;
    setErr('');
    try {
      const grid = await readTabularFile(f);
      if (grid.length < 2) { setErr('File vuoto o senza righe.'); return; }
      const h = grid[0].map((x) => x.toLowerCase());
      const col = (...k: string[]) => h.findIndex((x) => k.some((kk) => x.includes(kk)));
      const iN = col('nome', 'name', 'cliente', 'ragione'), iC = col('cognome', 'surname'), iE = col('mail'), iP = col('telefono', 'cellulare', 'phone', 'tel'), iW = col('whatsapp', 'wa');
      const iT = col('etichett', 'tag', 'gruppo', 'categoria'), iB = col('compleanno', 'nascita', 'birthday');
      if (iN < 0 && iE < 0) { setErr('Serve almeno una colonna "Nome" o "Email".'); return; }
      const existing = new Set(contacts.flatMap((c) => [norm(c.email), phoneNorm(c.phone), phoneNorm(c.whatsapp)].filter(Boolean)));
      const seen = new Set<string>();
      let dup = 0;
      const rows: MktClientContact[] = [];
      for (let r = 1; r < grid.length; r++) {
        const g = grid[r];
        const name = [iN >= 0 ? g[iN] : '', iC >= 0 && iC !== iN ? g[iC] : ''].filter(Boolean).join(' ').trim() || (iE >= 0 ? g[iE] : '');
        const email = iE >= 0 ? (g[iE] || '').trim() : '';
        const phone = iP >= 0 ? (g[iP] || '').trim() : '';
        if (!name && !email && !phone) continue;
        const keys = [norm(email), phoneNorm(phone)].filter(Boolean);
        if (keys.some((k) => existing.has(k) || seen.has(k))) { dup++; continue; }
        keys.forEach((k) => seen.add(k));
        let bday: string | null = null;
        const b = iB >= 0 ? (g[iB] || '').trim() : '';
        const m = b.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/) || b.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (m) bday = m[0].includes('-') && m[1].length === 4 ? b : `${m[3] ? (m[3].length === 2 ? `19${m[3]}` : m[3]) : '2000'}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
        rows.push({
          id: mkid() + r, accountId: acc.id, name: name || email || phone, email: email || null, phone: phone || null,
          whatsapp: iW >= 0 ? (g[iW] || '').trim() || null : null,
          tags: iT >= 0 ? (g[iT] || '').split(/[,;|]/).map((x) => x.trim()).filter(Boolean) : [],
          birthday: bday, consentEmail: false, consentWhatsapp: false, consentSource: 'Importato', createdAt: Date.now(),
        });
      }
      setImporting({ rows, dup });
    } catch { setErr('Import non riuscito: usa un file .xlsx o .csv.'); }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-[17px] font-black text-[#161616] inline-flex items-center gap-2"><Users className="w-4.5 h-4.5" /> Rubrica di {acc.name}</h3>
          <p className="text-[12px] text-[#6b6b6b] font-semibold mt-0.5">I clienti di {acc.name}: li usi per newsletter, auguri e promozioni. Ricevono messaggi solo con il consenso.</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <ExportMenu filename={`Rubrica ${acc.name}`} title={`Rubrica · ${acc.name}`} columns={COLS} rows={shown} compact />
          {canEdit && onSaveMany && (
            <>
              <button onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#e2e2e2] hover:border-[#161616] text-[#161616] text-[12.5px] font-bold cursor-pointer"><Upload className="w-4 h-4" /> Importa</button>
              <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls,text/csv" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.currentTarget.value = ''; }} />
            </>
          )}
          {canEdit && onSave && <button onClick={() => setEditing({ id: mkid(), accountId: acc.id, name: '', tags: tag ? [tag] : [], consentEmail: false, consentWhatsapp: false, consentSource: SOURCES[0], createdAt: Date.now() })} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none"><Plus className="w-4 h-4" /> Nuovo contatto</button>}
        </div>
      </div>
      {err && <p className="text-[12px] text-rose-700 bg-rose-50 rounded-lg px-3 py-2">{err}</p>}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { l: 'Contatti', v: contacts.length },
          { l: 'Raggiungibili via email', v: contacts.filter(canEmail).length },
          { l: 'Raggiungibili via WhatsApp', v: contacts.filter(canWa).length },
          { l: 'Compleanni questo mese', v: bdays.length },
        ].map((k) => (
          <div key={k.l} className="bg-white border border-[#e2e2e2] rounded-[16px] p-3.5 shadow-sm">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#a0a0a0]">{k.l}</p>
            <p className="text-[20px] font-black text-[#161616] mt-1 leading-none">{k.v}</p>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[200px] max-w-[320px]">
          <Search className="w-4 h-4 text-[#9a9a9a] absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca nome, email, telefono…" className={`${inp} pl-9`} />
        </div>
        <div className="pillbar inline-flex items-center bg-[#f0f0f0] border border-[#e2e2e2] p-[3px] rounded-full gap-[2px]">
          {([['tutti', 'Tutti'], ['email', 'Email ok'], ['whatsapp', 'WhatsApp ok'], ['senza', 'Senza consenso']] as const).map(([id, l]) => (
            <button key={id} onClick={() => setOnly(id)} className={`text-[11.5px] font-bold px-3 py-1.5 rounded-full cursor-pointer border-none ${only === id ? 'bg-[#161616] text-white' : 'text-[#8a8a8a] bg-transparent hover:text-[#161616]'}`}>{l}</button>
          ))}
        </div>
        {tags.length > 0 && (
          <div className="flex items-center gap-1 flex-wrap">
            {tags.map((t) => <button key={t} onClick={() => setTag((v) => (v === t ? null : t))} className={`px-2.5 py-1 rounded-full text-[11.5px] font-bold border cursor-pointer ${tag === t ? 'bg-[#161616] text-white border-[#161616]' : 'bg-white text-[#555] border-[#e2e2e2]'}`}>{t}</button>)}
          </div>
        )}
      </div>

      {contacts.length === 0 ? (
        <div className="bg-white border border-dashed border-[#e2e2e2] rounded-[24px] p-10 text-center">
          <Users className="w-8 h-8 text-gray-300 mx-auto mb-3" />
          <p className="text-[13.5px] text-[#6b6b6b] font-semibold">Rubrica vuota. Aggiungi i contatti uno per uno o importa il file Excel del cliente.</p>
        </div>
      ) : (
        <div className="bg-white border border-[#e2e2e2] rounded-[18px] overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[720px]">
            <thead><tr className="bg-[#f7f6f4] border-b border-[#eee]">{['Nome', 'Email', 'Telefono / WhatsApp', 'Etichette', 'Compleanno', 'Consenso', ''].map((h) => <th key={h} className="px-3 py-2.5 text-[11px] font-extrabold uppercase tracking-wider text-[#767676]">{h}</th>)}</tr></thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id} className="border-b border-[#f3f3f3] last:border-none hover:bg-[#faf9f7]">
                  <td className="px-3 py-2 text-[13px] font-bold text-[#161616]">{c.name}{c.unsubscribed && <span className="ml-1.5 text-[10.5px] font-bold text-rose-600">disiscritto</span>}</td>
                  <td className="px-3 py-2 text-[12.5px] text-[#555]">{c.email || '—'}</td>
                  <td className="px-3 py-2 text-[12.5px] text-[#555]">{[c.phone, c.whatsapp && c.whatsapp !== c.phone ? `WA ${c.whatsapp}` : null].filter(Boolean).join(' · ') || '—'}</td>
                  <td className="px-3 py-2"><div className="flex flex-wrap gap-1">{(c.tags || []).map((t) => <span key={t} className="text-[10.5px] font-bold px-1.5 py-0.5 rounded-full bg-[#f1f1f1] text-[#555]">{t}</span>)}</div></td>
                  <td className="px-3 py-2 text-[12px] text-[#555]">{c.birthday ? <span className="inline-flex items-center gap-1"><Cake className="w-3.5 h-3.5 text-[#a0a0a0]" />{fmtBday(c.birthday)}</span> : '—'}</td>
                  <td className="px-3 py-2"><span className="inline-flex items-center gap-1.5">
                    <Mail className={`w-4 h-4 ${canEmail(c) ? 'text-emerald-600' : 'text-[#d4d4d4]'}`} />
                    <MessageCircle className={`w-4 h-4 ${canWa(c) ? 'text-emerald-600' : 'text-[#d4d4d4]'}`} />
                  </span></td>
                  <td className="px-2 py-2 text-right whitespace-nowrap">
                    {canEdit && onSave && <button onClick={() => setEditing(c)} className="w-7 h-7 rounded-lg hover:bg-[#f0f0f0] inline-flex items-center justify-center text-[#555] cursor-pointer bg-transparent border-none"><Pencil className="w-3.5 h-3.5" /></button>}
                    {canEdit && onDelete && <button onClick={() => onDelete(c.id)} className="w-7 h-7 rounded-lg hover:bg-rose-50 inline-flex items-center justify-center text-rose-500 cursor-pointer bg-transparent border-none"><Trash2 className="w-3.5 h-3.5" /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length === 0 && <p className="text-[12.5px] text-[#767676] p-4 text-center">Nessun contatto per questo filtro.</p>}
        </div>
      )}

      {editing && <ContactEditor c={editing} tags={tags} isNew={!contacts.some((x) => x.id === editing.id)} onClose={() => setEditing(null)} onSave={(c) => { onSave?.({ ...c, updatedAt: Date.now() }); setEditing(null); }} />}

      {importing && (
        <ImportModal
          n={importing.rows.length}
          dup={importing.dup}
          accName={acc.name}
          onClose={() => setImporting(null)}
          onConfirm={(consentEmail, consentWa, tagAll) => {
            onSaveMany?.(importing.rows.map((r) => ({ ...r, consentEmail: consentEmail && !!r.email, consentWhatsapp: consentWa && !!(r.phone || r.whatsapp), consentAt: consentEmail || consentWa ? Date.now() : null, tags: tagAll ? Array.from(new Set([...(r.tags || []), tagAll])) : r.tags })));
            setImporting(null);
          }}
        />
      )}
    </div>
  );
};

const ContactEditor: React.FC<{ c: MktClientContact; tags: string[]; isNew: boolean; onClose: () => void; onSave: (c: MktClientContact) => void }> = ({ c, tags, isNew, onClose, onSave }) => {
  const [d, setD] = React.useState<MktClientContact>(c);
  const [tagIn, setTagIn] = React.useState('');
  const set = (p: Partial<MktClientContact>) => setD((x) => ({ ...x, ...p }));
  const addTag = (t: string) => { const v = t.trim(); if (v && !(d.tags || []).includes(v)) set({ tags: [...(d.tags || []), v] }); setTagIn(''); };
  const consentChange = (p: Partial<MktClientContact>) => set({ ...p, consentAt: Date.now() });
  return (
    <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-[24px] w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[16px] font-extrabold text-[#161616]">{isNew ? 'Nuovo contatto' : 'Modifica contatto'}</h3>
          <button onClick={onClose} className="w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-500 cursor-pointer bg-transparent border-none"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex flex-col gap-2.5">
          <label className="flex flex-col gap-1"><span className={lbl}>Nome e cognome *</span><input autoFocus value={d.name} onChange={(e) => set({ name: e.target.value })} className={inp} /></label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1"><span className={lbl}>Email</span><input type="email" value={d.email || ''} onChange={(e) => set({ email: e.target.value || null })} className={inp} /></label>
            <label className="flex flex-col gap-1"><span className={lbl}>Telefono</span><input value={d.phone || ''} onChange={(e) => set({ phone: e.target.value || null })} className={inp} /></label>
            <label className="flex flex-col gap-1"><span className={lbl}>WhatsApp (se diverso)</span><input value={d.whatsapp || ''} onChange={(e) => set({ whatsapp: e.target.value || null })} className={inp} /></label>
            <label className="flex flex-col gap-1"><span className={lbl}>Compleanno</span><input type="date" value={d.birthday || ''} onChange={(e) => set({ birthday: e.target.value || null })} className={inp} /></label>
          </div>
          <div className="flex flex-col gap-1"><span className={lbl}>Etichette (per inviare a gruppi: es. VIP, fidelity)</span>
            <div className="flex flex-wrap gap-1 items-center">
              {(d.tags || []).map((t) => <span key={t} className="inline-flex items-center gap-1 text-[11.5px] font-bold pl-2 pr-1 py-0.5 rounded-full bg-[#161616] text-white">{t}<button onClick={() => set({ tags: (d.tags || []).filter((x) => x !== t) })} className="w-4 h-4 rounded-full bg-transparent border-none text-white cursor-pointer flex items-center justify-center"><X className="w-3 h-3" /></button></span>)}
              <input list="mkt-tags" value={tagIn} onChange={(e) => setTagIn(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(tagIn); } }} onBlur={() => tagIn && addTag(tagIn)} placeholder="+ etichetta" className="px-2 py-1 rounded-lg border border-[#e2e2e2] text-[12px] outline-none w-[120px]" />
              <datalist id="mkt-tags">{tags.map((t) => <option key={t} value={t} />)}</datalist>
            </div>
          </div>
          <div className="rounded-[14px] border border-[#e6e6e6] bg-[#fafaf8] p-3 flex flex-col gap-2">
            <span className={lbl}>Consensi</span>
            <label className="inline-flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={!!d.consentEmail} onChange={(e) => consentChange({ consentEmail: e.target.checked })} className="w-4 h-4 accent-[#161616]" /><span className="text-[12.5px] font-bold">Ha dato il consenso a ricevere email</span></label>
            <label className="inline-flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={!!d.consentWhatsapp} onChange={(e) => consentChange({ consentWhatsapp: e.target.checked })} className="w-4 h-4 accent-[#161616]" /><span className="text-[12.5px] font-bold">Ha dato il consenso a ricevere messaggi WhatsApp/SMS</span></label>
            <div className="grid grid-cols-2 gap-2 items-center">
              <select value={d.consentSource || ''} onChange={(e) => set({ consentSource: e.target.value || null })} className={inp}>{SOURCES.map((x) => <option key={x}>{x}</option>)}</select>
              <label className="inline-flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={!!d.unsubscribed} onChange={(e) => set({ unsubscribed: e.target.checked })} className="w-4 h-4 accent-rose-600" /><span className="text-[12px] font-bold text-rose-700">Si è disiscritto</span></label>
            </div>
            {d.consentAt && <span className="text-[11px] text-[#8f8f8f]">Consenso aggiornato il {new Date(d.consentAt).toLocaleDateString('it-IT')}</span>}
          </div>
          <label className="flex flex-col gap-1"><span className={lbl}>Note</span><input value={d.notes || ''} onChange={(e) => set({ notes: e.target.value || null })} className={inp} /></label>
        </div>
        <button onClick={() => d.name.trim() && onSave({ ...d, name: d.name.trim() })} disabled={!d.name.trim()} className="mt-4 w-full px-4 py-2.5 rounded-xl bg-[#161616] hover:bg-black text-white text-[13px] font-bold cursor-pointer border-none disabled:opacity-40">Salva contatto</button>
      </div>
    </div>
  );
};

const ImportModal: React.FC<{ n: number; dup: number; accName: string; onClose: () => void; onConfirm: (consentEmail: boolean, consentWa: boolean, tag: string) => void }> = ({ n, dup, accName, onClose, onConfirm }) => {
  const [ce, setCe] = React.useState(false);
  const [cw, setCw] = React.useState(false);
  const [tag, setTag] = React.useState('');
  return (
    <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-[24px] w-full max-w-md p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-[16px] font-extrabold text-[#161616] mb-2">Importa {n} contatti</h3>
        {dup > 0 && <p className="text-[12px] text-[#6b6b6b] mb-2">{dup} già presenti (stessa email o telefono): saltati.</p>}
        <div className="rounded-[14px] border border-amber-200 bg-amber-50 p-3 flex flex-col gap-2">
          <p className="text-[12px] font-bold text-amber-900">Questi contatti hanno dato il consenso a ricevere comunicazioni da {accName}? Spunta solo se è vero (GDPR): senza consenso restano in rubrica ma non ricevono messaggi.</p>
          <label className="inline-flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={ce} onChange={(e) => setCe(e.target.checked)} className="w-4 h-4 accent-[#161616]" /><span className="text-[12.5px] font-bold">Consenso email</span></label>
          <label className="inline-flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={cw} onChange={(e) => setCw(e.target.checked)} className="w-4 h-4 accent-[#161616]" /><span className="text-[12.5px] font-bold">Consenso WhatsApp/SMS</span></label>
        </div>
        <label className="flex flex-col gap-1 mt-3"><span className={lbl}>Etichetta da dare a tutti (facoltativa)</span><input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Es. clienti 2026" className={inp} /></label>
        <div className="flex gap-2 mt-4">
          <button onClick={onClose} className="px-4 py-2.5 rounded-xl bg-white border border-[#e2e2e2] text-[13px] font-bold cursor-pointer">Annulla</button>
          <button onClick={() => onConfirm(ce, cw, tag.trim())} disabled={!n} className="flex-1 px-4 py-2.5 rounded-xl bg-[#161616] hover:bg-black text-white text-[13px] font-bold cursor-pointer border-none disabled:opacity-40">Importa</button>
        </div>
      </div>
    </div>
  );
};

export default RubricaTab;
