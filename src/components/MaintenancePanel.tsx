/**
 * MaintenancePanel — Strategico → Sviluppo Software → Gestionale.
 * Mette il sito in manutenzione o lo riapre, e sceglie quali account possono entrare
 * comunque (es. uno staff che prova le sezioni e manda feedback da "Segnala un problema").
 * Config sul nodo `appConfig/maintenance` (vedi src/maintenance.ts).
 */
import React, { useMemo, useState } from 'react';
import { Wrench, Globe, Search, Bug, Check, ShieldCheck } from 'lucide-react';
import type { UserProfile } from '../types';
import { OWNER_EMAILS, type MaintenanceConfig, type EffectiveMaintenance } from '../maintenance';

const ROLE_LABEL: Record<string, string> = { admin: 'Amministratore', manager: 'Manager', staff: 'Staff' };

export const MaintenancePanel: React.FC<{
  maint: EffectiveMaintenance;
  users: UserProfile[];
  canEdit: boolean;
  myName: string;
  onSave: (cfg: MaintenanceConfig) => Promise<void> | void;
  onOpenReports: () => void;
}> = ({ maint, users, canEdit, myName, onSave, onOpenReports }) => {
  const [q, setQ] = useState('');
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);

  // Membri del team approvati (i clienti/partner non si ammettono da qui)
  const team = useMemo(
    () =>
      users
        .filter((u) => u && u.uid && u.status === 'approved' && ['admin', 'manager', 'staff'].includes(u.role || ''))
        .sort((a, b) => (a.name || '').localeCompare(b.name || '')),
    [users],
  );
  // Ammessi effettivi: lista salvata + (finché non si salva la prima volta) le email legacy del codice
  const allowed = useMemo(() => {
    const m: Record<string, boolean> = { ...maint.allowUids };
    team.forEach((u) => { if (maint.legacyEmails.includes((u.email || '').toLowerCase())) m[u.uid] = true; });
    return m;
  }, [maint, team]);

  const isOwner = (u: UserProfile) => OWNER_EMAILS.includes((u.email || '').toLowerCase());
  const shown = team.filter((u) => !q.trim() || `${u.name} ${u.email}`.toLowerCase().includes(q.trim().toLowerCase()));
  const allowedCount = team.filter((u) => !isOwner(u) && allowed[u.uid]).length;

  const save = async (patch: Partial<MaintenanceConfig>) => {
    if (!canEdit || busy) return;
    setBusy(true);
    try {
      const allowUids: Record<string, boolean> = {};
      Object.entries(patch.allowUids ?? allowed).forEach(([k, v]) => { if (v) allowUids[k] = true; });
      await onSave({
        enabled: patch.enabled ?? maint.enabled,
        teamOpen: patch.teamOpen ?? maint.teamOpen,
        allowUids,
        updatedAt: Date.now(),
        byName: myName,
      });
    } finally {
      setBusy(false);
      setArmed(false);
    }
  };

  const toggleUser = (uid: string) => save({ allowUids: { ...allowed, [uid]: !allowed[uid] } });

  return (
    <div className="flex flex-col gap-5 text-left">
      <div>
        <h2 className="text-[20px] font-black tracking-tight text-[#161616]">Gestionale</h2>
        <p className="text-[13px] text-[#8a8a8a] font-medium mt-0.5">Stato del sito e accessi durante la manutenzione.</p>
      </div>

      {/* Stato del sito */}
      <section className="bg-white border border-[#e2e2e2] rounded-[24px] p-5 flex flex-col gap-4">
        <div className="flex items-center gap-4 flex-wrap">
          <span className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${maint.enabled ? 'bg-amber-50 text-amber-600' : 'bg-emerald-50 text-emerald-600'}`}>
            {maint.enabled ? <Wrench className="w-6 h-6" /> : <Globe className="w-6 h-6" />}
          </span>
          <div className="flex-1 min-w-[220px]">
            <b className="block text-[17px] text-[#161616]">{maint.enabled ? 'Il sito è in manutenzione' : 'Il sito è aperto'}</b>
            <span className="text-[12.5px] text-[#8a8a8a] font-medium">
              {maint.enabled
                ? 'Chi non è ammesso vede la schermata "Aulico è in aggiornamento".'
                : 'Tutti gli account entrano normalmente, ognuno con i suoi permessi.'}
              {maint.updatedAt ? ` · Ultima modifica ${new Date(maint.updatedAt).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${maint.byName ? ` da ${maint.byName}` : ''}` : ''}
            </span>
          </div>
          {canEdit && (
            armed ? (
              <div className="flex items-center gap-2">
                <button onClick={() => setArmed(false)} className="py-2.5 px-4 rounded-xl bg-white border border-[#e2e2e2] text-[#161616] font-bold text-[13px] cursor-pointer">Annulla</button>
                <button disabled={busy} onClick={() => save({ enabled: !maint.enabled })} className="py-2.5 px-5 rounded-xl bg-[#1b1b1b] hover:bg-black text-white font-bold text-[13px] cursor-pointer border-none">
                  {maint.enabled ? 'Conferma: riapri a tutti' : 'Conferma: chiudi il sito'}
                </button>
              </div>
            ) : (
              <button onClick={() => setArmed(true)} className="py-2.5 px-5 rounded-xl bg-[#1b1b1b] hover:bg-black text-white font-bold text-[13px] cursor-pointer border-none">
                {maint.enabled ? 'Riapri il sito' : 'Metti in manutenzione'}
              </button>
            )
          )}
        </div>
        <label className={`flex items-start gap-2.5 text-[13px] text-[#333] font-semibold ${canEdit ? 'cursor-pointer' : ''}`}>
          <input type="checkbox" disabled={!canEdit || busy} checked={maint.teamOpen} onChange={(e) => save({ teamOpen: e.target.checked })} className="mt-0.5" />
          <span>
            Durante la manutenzione fai entrare tutto il team
            <span className="block text-[12px] text-[#8a8a8a] font-medium">Amministratori, manager e staff approvati, più gli account di prova (+prova). I clienti restano fuori.</span>
          </span>
        </label>
      </section>

      {/* Account ammessi */}
      <section className="bg-white border border-[#e2e2e2] rounded-[24px] p-5 flex flex-col gap-3">
        <div className="flex items-end justify-between gap-3 flex-wrap">
          <div>
            <b className="block text-[15px] text-[#161616]">Account ammessi durante la manutenzione</b>
            <span className="text-[12.5px] text-[#8a8a8a] font-medium">
              {allowedCount ? `${allowedCount} ${allowedCount === 1 ? 'account ammesso' : 'account ammessi'}` : 'Nessun account oltre al tuo'} · vedono solo le sezioni dei loro permessi (Team e permessi).
            </span>
          </div>
          <label className="flex items-center gap-2 bg-[#f5f5f3] rounded-xl px-3 py-2 min-w-[220px]">
            <Search className="w-4 h-4 text-[#9a9a9a]" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca nel team…" className="bg-transparent border-none outline-none text-[13px] flex-1 !p-0 !shadow-none" />
          </label>
        </div>
        <div className="flex flex-col divide-y divide-[#f0f0f0]">
          {shown.map((u) => {
            const owner = isOwner(u);
            const on = owner || !!allowed[u.uid];
            return (
              <div key={u.uid} className="flex items-center gap-3 py-2.5">
                <span className="w-9 h-9 rounded-full bg-[#f1f1f1] text-[#161616] font-bold text-[12px] flex items-center justify-center shrink-0">
                  {(u.name || '?').split(' ').map((s) => s[0]).slice(0, 2).join('').toUpperCase()}
                </span>
                <div className="flex-1 min-w-0">
                  <b className="block text-[13.5px] text-[#161616] truncate">{u.name}</b>
                  <span className="text-[12px] text-[#8a8a8a] font-medium truncate block">{u.email} · {ROLE_LABEL[u.role || ''] || u.role}</span>
                </div>
                {owner ? (
                  <span className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[#555] bg-[#f1f1f1] rounded-full px-2.5 py-1"><ShieldCheck className="w-3.5 h-3.5" /> sempre ammesso</span>
                ) : (
                  <button
                    disabled={!canEdit || busy}
                    onClick={() => toggleUser(u.uid)}
                    className={`inline-flex items-center gap-1.5 py-1.5 px-3 rounded-xl text-[12.5px] font-bold border cursor-pointer disabled:cursor-default ${on ? 'bg-[#1b1b1b] text-white border-[#1b1b1b]' : 'bg-white text-[#555] border-[#e2e2e2] hover:border-[#999]'}`}
                  >
                    {on ? <><Check className="w-3.5 h-3.5" /> Ammesso</> : 'Ammetti'}
                  </button>
                )}
              </div>
            );
          })}
          {!shown.length && <p className="text-[13px] text-[#8a8a8a] py-4 text-center">Nessun membro trovato.</p>}
        </div>
      </section>

      {/* Feedback */}
      <section className="bg-white border border-[#e2e2e2] rounded-[24px] p-5 flex items-center gap-4 flex-wrap">
        <span className="w-10 h-10 rounded-xl bg-[#f5f5f3] text-[#161616] flex items-center justify-center shrink-0"><Bug className="w-5 h-5" /></span>
        <div className="flex-1 min-w-[220px]">
          <b className="block text-[14px] text-[#161616]">Feedback di chi prova</b>
          <span className="text-[12.5px] text-[#8a8a8a] font-medium">Gli ammessi mandano bug e richieste con "Segnala un problema" (in basso nella barra laterale): arrivano in Aulico — Segnalazioni con la pagina da cui li hanno inviati.</span>
        </div>
        <button onClick={onOpenReports} className="py-2.5 px-4 rounded-xl bg-white border border-[#e2e2e2] hover:border-black text-[#161616] font-bold text-[13px] cursor-pointer">Apri le segnalazioni</button>
      </section>
    </div>
  );
};

export default MaintenancePanel;
