/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Chat Marketing studio ↔ cliente terzo (nodo `mktChat/<accountId>/<msgId>`).
 * Usata identica nella scheda Chat dell'Area Marketing e nel portale del cliente.
 */
import React from 'react';
import { Send, MessageCircle } from 'lucide-react';
import type { MktChatMessage } from '../types';

export const MktChat: React.FC<{
  messages: MktChatMessage[];
  meUid: string;
  /** Etichetta dell'altra parte (es. "Strategico" lato cliente, nome cliente lato studio). */
  otherLabel: string;
  canSend?: boolean;
  onSend?: (text: string) => void;
  height?: string;
}> = ({ messages, meUid, otherLabel, canSend = true, onSend, height = '420px' }) => {
  const [text, setText] = React.useState('');
  const endRef = React.useRef<HTMLDivElement>(null);
  const sorted = React.useMemo(() => [...messages].sort((a, b) => (a.at || 0) - (b.at || 0)), [messages]);
  React.useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [sorted.length]);
  const send = () => { const t = text.trim(); if (!t || !onSend) return; onSend(t); setText(''); };

  let lastDay = '';
  return (
    <div className="flex flex-col bg-white border border-[#e2e2e2] rounded-[20px] overflow-hidden" style={{ height }}>
      <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-1.5 bg-[#fafaf8]">
        {sorted.length === 0 && (
          <div className="flex-1 flex flex-col items-center justify-center text-center text-[#8f8f8f] py-10">
            <MessageCircle className="w-8 h-8 text-gray-300 mb-2" />
            <p className="text-[13px] font-semibold">Nessun messaggio. Scrivi a {otherLabel}.</p>
          </div>
        )}
        {sorted.map((m) => {
          const mine = m.from === meUid;
          const day = new Date(m.at).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
          const showDay = day !== lastDay; lastDay = day;
          return (
            <React.Fragment key={m.id}>
              {showDay && <p className="text-center text-[10.5px] font-bold uppercase tracking-wider text-[#a0a0a0] my-2">{day}</p>}
              <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[78%] rounded-[16px] px-3 py-2 ${mine ? 'bg-[#161616] text-white rounded-br-[6px]' : 'bg-white border border-[#e6e6e6] text-[#161616] rounded-bl-[6px]'}`}>
                  {!mine && <p className="text-[10.5px] font-bold text-[#767676] mb-0.5">{m.fromName || otherLabel}</p>}
                  <p className="text-[13px] whitespace-pre-wrap break-words">{m.text}</p>
                  <p className={`text-[10px] mt-0.5 text-right ${mine ? 'text-white/60' : 'text-[#a0a0a0]'}`}>{new Date(m.at).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}</p>
                </div>
              </div>
            </React.Fragment>
          );
        })}
        <div ref={endRef} />
      </div>
      {canSend && onSend && (
        <div className="flex items-end gap-2 p-2.5 border-t border-[#eee] bg-white">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            rows={1}
            placeholder="Scrivi un messaggio…"
            className="flex-1 px-3 py-2 rounded-xl border border-[#e2e2e2] text-[13px] outline-none focus:border-[#161616] resize-none max-h-[120px]"
          />
          <button onClick={send} disabled={!text.trim()} className="w-10 h-10 rounded-xl bg-[#161616] hover:bg-black text-white flex items-center justify-center cursor-pointer border-none disabled:opacity-40 shrink-0"><Send className="w-4 h-4" /></button>
        </div>
      )}
    </div>
  );
};

export default MktChat;
