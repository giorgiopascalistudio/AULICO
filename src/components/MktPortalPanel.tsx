/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Portale del cliente terzo di Strategico — pannello "Marketing":
 *   Chat (mktChat) · Calendario editoriale in SOLA LETTURA · Approvazioni campagne.
 * Il calendario e le campagne arrivano dallo specchio `mktPortal/<accountId>` (scritto dallo studio,
 * solo campi divulgabili); la risposta del cliente va in `mktPortal/<accountId>/responses/<campId>`
 * e lo studio la applica alla campagna (approvata → clientApprovedAt; modifiche → torna in bozza).
 */
import React from 'react';
import { MessageCircle, CalendarDays, CheckCircle2, X, Check, PencilLine } from 'lucide-react';
import type { MktChatMessage, EditorialPost, MktPaidCampaign, MktAccount } from '../types';
import MktChat from './MktChat';
import EditorialCalendar from './EditorialCalendar';
import { AdPreview } from './MktCampagne';
import { eur } from '../utils';

export interface MktPortalAccount {
  id: string;
  name: string;
  messages: MktChatMessage[];
  posts: EditorialPost[];
  campaigns: MktPaidCampaign[];
  responses: Record<string, { approved: boolean; note?: string | null; at: number; by: string }>;
}

const fmtD = (s?: string | null, t?: string | null) => (s ? `${new Date(`${s}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' })}${t ? ` ${t}` : ''}` : '—');

export const MktPortalPanel: React.FC<{
  accounts: MktPortalAccount[];
  meUid: string;
  onSendChat?: (accountId: string, text: string) => void;
  onRespond?: (accountId: string, campaignId: string, approved: boolean, note: string) => void;
}> = ({ accounts, meUid, onSendChat, onRespond }) => {
  const [accId, setAccId] = React.useState(accounts[0]?.id || '');
  const cur = accounts.find((a) => a.id === accId) || accounts[0];
  const pending = (a: MktPortalAccount) => a.campaigns.filter((c) => c.status === 'approvazione' && !c.clientApprovedAt && !a.responses[c.id]);
  const [tab, setTab] = React.useState<'chat' | 'calendario' | 'approvazioni'>(() => (cur && pending(cur).length ? 'approvazioni' : 'chat'));
  if (!cur) return null;
  const toApprove = cur.campaigns.filter((c) => c.status === 'approvazione' || c.clientApprovedAt || cur.responses[c.id]);

  return (
    <div className="flex flex-col gap-3">
      {accounts.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {accounts.map((a) => <button key={a.id} onClick={() => setAccId(a.id)} className={`px-3 py-1.5 rounded-full text-[12px] font-bold border cursor-pointer ${a.id === cur.id ? 'bg-[#161616] text-white border-[#161616]' : 'bg-white text-[#555] border-[#e2e2e2]'}`}>{a.name}</button>)}
        </div>
      )}
      <div className="pillbar inline-flex items-center bg-[#f0f0f0] border border-[#e2e2e2] p-[3px] rounded-full gap-[2px] self-start">
        {([['chat', 'Chat', MessageCircle], ['calendario', 'Calendario', CalendarDays], ['approvazioni', 'Approvazioni', CheckCircle2]] as const).map(([id, l, Icon]) => (
          <button key={id} onClick={() => setTab(id)} className={`inline-flex items-center gap-1.5 text-[12px] font-bold px-3 py-1.5 rounded-full cursor-pointer border-none ${tab === id ? 'bg-[#161616] text-white' : 'text-[#8a8a8a] bg-transparent'}`}>
            <Icon className="w-3.5 h-3.5" /> {l}{id === 'approvazioni' && pending(cur).length ? ` · ${pending(cur).length}` : ''}
          </button>
        ))}
      </div>

      {tab === 'chat' && (
        <>
          <p className="text-[12px] text-[#6b6b6b]">Scrivi al team marketing per <b>{cur.name}</b>: idee, materiale, domande.</p>
          <MktChat messages={cur.messages} meUid={meUid} otherLabel="Strategico" onSend={(t) => onSendChat?.(cur.id, t)} height="58vh" />
        </>
      )}

      {tab === 'calendario' && (
        <EditorialCalendar
          posts={cur.posts}
          channels={[{ key: cur.id, label: cur.name }]}
          canEdit={false}
          initialChannel={cur.id}
          lockChannel
        />
      )}

      {tab === 'approvazioni' && (
        toApprove.length === 0 ? (
          <div className="bg-white border border-dashed border-[#e2e2e2] rounded-[20px] p-8 text-center text-[13px] text-[#6b6b6b] font-semibold">Nessuna campagna da approvare.</div>
        ) : (
          <div className="flex flex-col gap-3">
            {toApprove.map((c) => <ApprovalCard key={c.id} c={c} accName={cur.name} accId={cur.id} resp={cur.responses[c.id]} onRespond={onRespond} />)}
          </div>
        )
      )}
    </div>
  );
};

const ApprovalCard: React.FC<{
  c: MktPaidCampaign; accName: string; accId: string;
  resp?: { approved: boolean; note?: string | null; at: number };
  onRespond?: (accountId: string, campaignId: string, approved: boolean, note: string) => void;
}> = ({ c, accName, accId, resp, onRespond }) => {
  const [asking, setAsking] = React.useState(false);
  const [note, setNote] = React.useState('');
  const [ad, setAd] = React.useState(0);
  const ads = c.ads || [];
  const done = !!c.clientApprovedAt || !!resp;
  const days = c.start && c.end ? Math.max(1, Math.round((new Date(`${c.end}T12:00:00`).getTime() - new Date(`${c.start}T12:00:00`).getTime()) / 86400000) + 1) : null;
  const tot = c.budgetType === 'giornaliero' ? (days ? (c.budget || 0) * days : null) : c.budget || 0;
  const acc = { id: accId, name: accName, kind: 'cliente', createdAt: 0 } as MktAccount;
  return (
    <div className="bg-white border border-[#e2e2e2] rounded-[20px] p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <b className="text-[14.5px] text-[#161616] block">{c.name}</b>
          <p className="text-[12px] text-[#6b6b6b]">{[c.platform, c.goal].filter(Boolean).join(' · ')}</p>
        </div>
        {done && (
          <span className={`text-[11px] font-extrabold px-2 py-0.5 rounded-full shrink-0 ${c.clientApprovedAt || resp?.approved ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>
            {c.clientApprovedAt || resp?.approved ? 'Approvata' : 'Modifiche richieste'}
          </span>
        )}
      </div>
      {c.offer && <p className="text-[13px] text-[#161616]">{c.offer}</p>}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[12px]">
        <div className="rounded-lg bg-[#fafaf8] border border-[#eee] p-2"><p className="text-[10px] font-bold uppercase text-[#a0a0a0]">Quando</p><p className="font-bold text-[#161616]">{fmtD(c.start)}{c.end ? ` → ${fmtD(c.end)}` : ''}</p></div>
        <div className="rounded-lg bg-[#fafaf8] border border-[#eee] p-2"><p className="text-[10px] font-bold uppercase text-[#a0a0a0]">Budget</p><p className="font-bold text-[#161616]">{c.budgetType === 'giornaliero' ? `${eur(c.budget || 0)}/giorno` : eur(c.budget || 0)}{tot && c.budgetType === 'giornaliero' ? ` · ${eur(tot)}` : ''}</p></div>
        <div className="rounded-lg bg-[#fafaf8] border border-[#eee] p-2 col-span-2"><p className="text-[10px] font-bold uppercase text-[#a0a0a0]">A chi</p><p className="font-bold text-[#161616]">{[c.audience?.location, c.audience?.ageMin && c.audience?.ageMax ? `${c.audience.ageMin}–${c.audience.ageMax} anni` : null, c.audience?.interests].filter(Boolean).join(' · ') || '—'}</p></div>
      </div>
      {ads.length > 0 && (
        <div className="flex flex-col gap-2">
          {ads.length > 1 && (
            <div className="flex flex-wrap gap-1.5">{ads.map((a, i) => <button key={a.id} onClick={() => setAd(i)} className={`px-2.5 py-1 rounded-full text-[11.5px] font-bold border cursor-pointer ${i === ad ? 'bg-[#161616] text-white border-[#161616]' : 'bg-white text-[#555] border-[#e2e2e2]'}`}>{a.name || `Variante ${i + 1}`}</button>)}</div>
          )}
          <div className="max-w-[340px]"><AdPreview acc={acc} ad={ads[ad] || ads[0]} /></div>
        </div>
      )}
      {resp && !resp.approved && resp.note && <p className="text-[12px] text-amber-900 bg-amber-50 rounded-lg px-3 py-2">La tua richiesta: "{resp.note}"</p>}
      {!done && onRespond && (asking ? (
        <div className="flex flex-col gap-2">
          <textarea autoFocus rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Cosa vorresti cambiare? (testi, foto, date, budget…)" className="w-full px-3 py-2 rounded-lg border border-[#e2e2e2] text-[13px] outline-none focus:border-[#161616] resize-none" />
          <div className="flex gap-2">
            <button onClick={() => setAsking(false)} className="px-3 py-2 rounded-xl bg-white border border-[#e2e2e2] text-[12.5px] font-bold cursor-pointer inline-flex items-center gap-1"><X className="w-3.5 h-3.5" /> Annulla</button>
            <button disabled={!note.trim()} onClick={() => onRespond(accId, c.id, false, note.trim())} className="flex-1 px-3 py-2 rounded-xl bg-[#161616] text-white text-[12.5px] font-bold cursor-pointer border-none disabled:opacity-40">Invia richiesta di modifiche</button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <button onClick={() => setAsking(true)} className="px-3.5 py-2.5 rounded-xl bg-white border border-[#e2e2e2] text-[13px] font-bold cursor-pointer inline-flex items-center gap-1.5"><PencilLine className="w-4 h-4" /> Chiedi modifiche</button>
          <button onClick={() => onRespond(accId, c.id, true, '')} className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#161616] hover:bg-black text-white text-[13px] font-bold cursor-pointer border-none inline-flex items-center justify-center gap-1.5"><Check className="w-4 h-4" /> Approvo la campagna</button>
        </div>
      ))}
    </div>
  );
};

export default MktPortalPanel;
