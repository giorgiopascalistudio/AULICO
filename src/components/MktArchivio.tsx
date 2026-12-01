/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Area Marketing — scheda "Archivio" PER ACCOUNT: i contenuti multimediali del cliente in cartelle
 * (Foto · Video · Grafiche · Logo e brand · Documenti · Altro) + due raccolte automatiche:
 * "Dai post" (media già usati nel calendario) e "Dai cantieri" (foto di cantiere della società).
 * Riusa il nodo esistente `mktAssets` (regole già pubblicate) con `accountId` + `folder`.
 * Immagini caricate dal dispositivo = ridotte e salvate inline (come il calendario); video e
 * file grandi = link (Drive, WeTransfer, Dropbox…). "Usa in un post" crea un'idea nel calendario.
 */
import React from 'react';
import { FolderOpen, UploadCloud, Link2, Image as ImageIcon, Video, FileText, Trash2, ExternalLink, CalendarPlus, X } from 'lucide-react';
import type { MktAccount, MktAsset, MktAssetFolder, MktCantierePhoto, EditorialPost, EditorialMedia } from '../types';
import { safeUrl } from '../utils';

const FOLDERS: { id: MktAssetFolder; label: string }[] = [
  { id: 'foto', label: 'Foto' }, { id: 'video', label: 'Video' }, { id: 'grafiche', label: 'Grafiche' },
  { id: 'brand', label: 'Logo e brand' }, { id: 'documenti', label: 'Documenti' }, { id: 'altro', label: 'Altro' },
];
type View = 'tutti' | MktAssetFolder | 'post' | 'cantieri';

const mkid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const imgOk = (u?: string | null) => (!u ? '' : u.startsWith('data:image/') ? u : safeUrl(u) || '');
const isVideoUrl = (u: string) => /\.(mp4|mov|webm|m4v)(\?|$)/i.test(u) || /youtu|vimeo|tiktok/i.test(u);
const isImageUrl = (u: string) => /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(u);

function fileToDataUrl(file: File, maxDim = 1600, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale));
      const ctx = c.getContext('2d');
      if (!ctx) { URL.revokeObjectURL(url); reject(new Error('ctx')); return; }
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('img')); };
    img.src = url;
  });
}

interface Item { id: string; name: string; url: string; type: 'image' | 'video' | 'file'; meta?: string; asset?: MktAsset }

export const ArchivioTab: React.FC<{
  acc: MktAccount;
  canEdit: boolean;
  assets: MktAsset[];
  posts: EditorialPost[];               // post di questo account
  cantierePhotos: MktCantierePhoto[];   // già filtrate per la società dell'account
  onSaveAsset?: (a: MktAsset) => void;
  onDeleteAsset?: (id: string) => void;
  onSavePost?: (p: EditorialPost) => void;
}> = ({ acc, canEdit, assets, posts, cantierePhotos, onSaveAsset, onDeleteAsset, onSavePost }) => {
  const [view, setView] = React.useState<View>('tutti');
  const [linkOpen, setLinkOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [skipped, setSkipped] = React.useState(0);
  const [drop, setDrop] = React.useState(false);
  const [used, setUsed] = React.useState<Record<string, boolean>>({});
  const [preview, setPreview] = React.useState<Item | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const mine = assets.filter((a) => a.accountId === acc.id);
  const targetFolder: MktAssetFolder = FOLDERS.some((f) => f.id === view) ? (view as MktAssetFolder) : 'foto';

  const assetItem = (a: MktAsset): Item => {
    const url = a.data || a.url || '';
    const type = a.kind === 'immagine' ? 'image' : a.kind === 'video' ? 'video' : 'file';
    return { id: a.id, name: a.name, url, type, meta: FOLDERS.find((f) => f.id === a.folder)?.label, asset: a };
  };
  const postItems: Item[] = posts.flatMap((p) => (p.media || []).map((m) => ({
    id: `${p.id}-${m.id}`, name: m.name || p.topic || 'Contenuto', url: m.url, type: m.type === 'video' ? 'video' as const : 'image' as const,
    meta: `Post del ${new Date(`${p.dateISO}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}`,
  })));
  const cantItems: Item[] = cantierePhotos.map((c) => ({
    id: `cant-${c.id}`, name: c.caption || c.cantiereName || 'Foto cantiere', url: c.url, type: isVideoUrl(c.url) ? 'video' as const : 'image' as const,
    meta: [c.cantiereName, c.takenAt ? new Date(c.takenAt).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) : null].filter(Boolean).join(' · '),
  }));

  const items: Item[] =
    view === 'post' ? postItems
      : view === 'cantieri' ? cantItems
        : (view === 'tutti' ? mine : mine.filter((a) => (a.folder || 'altro') === view))
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map(assetItem);

  const addFiles = async (files: File[]) => {
    if (!files.length || !onSaveAsset) return;
    setBusy(true);
    let skip = 0;
    for (const f of files) {
      if (!f.type.startsWith('image/')) { skip++; continue; }
      try {
        const data = await fileToDataUrl(f);
        onSaveAsset({ id: mkid('as'), name: f.name.replace(/\.[^.]+$/, ''), kind: 'immagine', data, url: null, accountId: acc.id, folder: targetFolder === 'video' || targetFolder === 'documenti' ? 'foto' : targetFolder, tags: [], createdAt: Date.now() });
      } catch { skip++; }
    }
    setSkipped(skip);
    setBusy(false);
  };

  const usePost = (it: Item) => {
    if (!onSavePost) return;
    const d = new Date();
    const media: EditorialMedia[] = [{ id: mkid('m'), type: it.type === 'video' ? 'video' : 'image', url: it.url, name: it.name, source: it.url.startsWith('data:') ? 'upload' : 'link' }];
    onSavePost({
      id: `ed-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, channel: acc.id,
      dateISO: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      time: null, topic: it.name, platform: 'Instagram', caption: '', hashtags: '', notes: 'Dall’archivio',
      status: 'idea', workflow: { ideazione: true }, media, createdAt: Date.now(),
    });
    setUsed((u) => ({ ...u, [it.id]: true }));
  };

  const count = (v: View) => (v === 'post' ? postItems.length : v === 'cantieri' ? cantItems.length : v === 'tutti' ? mine.length : mine.filter((a) => (a.folder || 'altro') === v).length);
  const pills: { id: View; label: string }[] = [
    { id: 'tutti', label: 'Tutti' }, ...FOLDERS,
    { id: 'post', label: 'Dai post' },
    ...(acc.kind === 'societa' ? [{ id: 'cantieri' as View, label: 'Dai cantieri' }] : []),
  ];
  const auto = view === 'post' || view === 'cantieri';

  return (
    <div className="flex flex-col gap-4"
      onDragOver={(e) => { if (canEdit && !auto && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDrop(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDrop(false); }}
      onDrop={(e) => { if (!canEdit || auto) return; e.preventDefault(); setDrop(false); addFiles(Array.from(e.dataTransfer.files || [])); }}
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-[17px] font-black text-[#161616] inline-flex items-center gap-2"><FolderOpen className="w-4.5 h-4.5" /> Archivio contenuti</h3>
          <p className="text-[12px] text-[#6b6b6b] font-semibold mt-0.5">Foto, video e grafiche di {acc.name}, sempre a portata di mano. Trascina le immagini qui per caricarle.</p>
        </div>
        {canEdit && onSaveAsset && !auto && (
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={() => setLinkOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#e2e2e2] hover:border-[#161616] text-[#161616] text-[12.5px] font-bold cursor-pointer"><Link2 className="w-4 h-4" /> Aggiungi link</button>
            <button onClick={() => fileRef.current?.click()} disabled={busy} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none disabled:opacity-50"><UploadCloud className="w-4 h-4" /> {busy ? 'Carico…' : 'Carica immagini'}</button>
            <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { addFiles(Array.from(e.target.files || [])); e.currentTarget.value = ''; }} />
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        {pills.map((p) => (
          <button key={p.id} onClick={() => setView(p.id)} className={`text-[12px] font-bold px-3 py-1.5 rounded-full cursor-pointer border ${view === p.id ? 'bg-[#161616] text-white border-[#161616]' : 'bg-white text-[#555] border-[#e2e2e2] hover:border-[#c0c0c0]'}`}>
            {p.label} <span className={view === p.id ? 'text-white/60' : 'text-[#a0a0a0]'}>{count(p.id)}</span>
          </button>
        ))}
      </div>
      {skipped > 0 && <p className="text-[12px] text-amber-800 bg-amber-50 rounded-lg px-3 py-2">{skipped} file non caricati: si caricano solo immagini. Video e file grandi → "Aggiungi link" (Drive, WeTransfer…).</p>}

      <div className={`rounded-[20px] border-2 border-dashed transition-colors ${drop ? 'border-[#161616] bg-[#f5f5f3]' : 'border-transparent'}`}>
        {items.length === 0 ? (
          <div className="bg-white border border-dashed border-[#e2e2e2] rounded-[20px] p-10 text-center">
            <FolderOpen className="w-8 h-8 text-gray-300 mx-auto mb-3" />
            <p className="text-[13.5px] text-[#6b6b6b] font-semibold">{view === 'post' ? 'Nessun media nei post di questo account.' : view === 'cantieri' ? 'Nessuna foto di cantiere.' : 'Cartella vuota.'}</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
            {items.map((it) => {
              const src = it.type === 'image' || isImageUrl(it.url) ? imgOk(it.url) : '';
              return (
                <div key={it.id} className="group bg-white border border-[#e2e2e2] rounded-[16px] overflow-hidden shadow-sm flex flex-col">
                  <button onClick={() => setPreview(it)} className="relative aspect-square bg-[#f0f0f0] p-0 border-none cursor-pointer">
                    {src ? <img src={src} alt="" draggable={false} className="w-full h-full object-cover" />
                      : <span className="w-full h-full flex items-center justify-center text-[#9a9a9a]">{it.type === 'video' ? <Video className="w-7 h-7" /> : <FileText className="w-7 h-7" />}</span>}
                  </button>
                  <div className="px-2.5 py-2 flex flex-col gap-1.5 min-w-0">
                    <b className="text-[12px] text-[#161616] truncate">{it.name}</b>
                    {it.meta && <span className="text-[10.5px] text-[#8f8f8f] truncate -mt-1">{it.meta}</span>}
                    <div className="flex items-center gap-1">
                      {canEdit && onSavePost && (used[it.id]
                        ? <span className="text-[10.5px] font-bold text-emerald-700">✓ Nel calendario</span>
                        : <button onClick={() => usePost(it)} title="Crea un'idea di post nel calendario (oggi) con questo contenuto" className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md bg-white border border-[#e2e2e2] hover:border-black text-[#161616] text-[10.5px] font-bold cursor-pointer"><CalendarPlus className="w-3 h-3" /> Usa in un post</button>)}
                      {!it.url.startsWith('data:') && safeUrl(it.url) && <a href={safeUrl(it.url) || '#'} target="_blank" rel="noreferrer" title="Apri" className="w-6 h-6 rounded-md hover:bg-[#f5f5f3] flex items-center justify-center text-[#555]"><ExternalLink className="w-3.5 h-3.5" /></a>}
                      {canEdit && it.asset && onDeleteAsset && <button onClick={() => onDeleteAsset(it.asset!.id)} title="Elimina" className="w-6 h-6 rounded-md hover:bg-rose-50 flex items-center justify-center text-rose-500 cursor-pointer bg-transparent border-none ml-auto"><Trash2 className="w-3.5 h-3.5" /></button>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {linkOpen && onSaveAsset && <LinkModal folder={targetFolder} onClose={() => setLinkOpen(false)} onSave={(name, url, folder) => {
        const kind: MktAsset['kind'] = isVideoUrl(url) || folder === 'video' ? 'video' : isImageUrl(url) ? 'immagine' : folder === 'documenti' ? 'documento' : 'link';
        onSaveAsset({ id: mkid('as'), name, url, kind, accountId: acc.id, folder, tags: [], createdAt: Date.now() });
        setLinkOpen(false);
      }} />}

      {preview && (
        <div className="fixed inset-0 z-[200] bg-black/80 flex items-center justify-center p-4" onClick={() => setPreview(null)}>
          <button onClick={() => setPreview(null)} className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer border-none"><X className="w-5 h-5" /></button>
          {imgOk(preview.url) && (preview.type === 'image' || isImageUrl(preview.url))
            ? <img src={imgOk(preview.url)} alt="" className="max-w-full max-h-[88vh] rounded-xl" onClick={(e) => e.stopPropagation()} />
            : <a href={safeUrl(preview.url) || '#'} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="px-4 py-3 rounded-xl bg-white text-[#161616] font-bold text-[13px] inline-flex items-center gap-2"><ExternalLink className="w-4 h-4" /> Apri "{preview.name}"</a>}
        </div>
      )}
    </div>
  );
};

const LinkModal: React.FC<{ folder: MktAssetFolder; onClose: () => void; onSave: (name: string, url: string, folder: MktAssetFolder) => void }> = ({ folder, onClose, onSave }) => {
  const [name, setName] = React.useState('');
  const [url, setUrl] = React.useState('');
  const [f, setF] = React.useState<MktAssetFolder>(folder);
  const ok = !!name.trim() && !!safeUrl(url.trim());
  const inp = 'w-full px-3 py-2 rounded-lg border border-[#e2e2e2] text-[13px] outline-none focus:border-[#161616] bg-white';
  const lbl = 'text-[11px] font-bold uppercase tracking-wider text-[#767676]';
  return (
    <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-[24px] w-full max-w-md p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[16px] font-extrabold text-[#161616] inline-flex items-center gap-2"><Link2 className="w-4.5 h-4.5" /> Aggiungi link</h3>
          <button onClick={onClose} className="w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-500 cursor-pointer bg-transparent border-none"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex flex-col gap-2.5">
          <label className="flex flex-col gap-1"><span className={lbl}>Nome *</span><input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Es. Video drone giugno" className={inp} /></label>
          <label className="flex flex-col gap-1"><span className={lbl}>Link *</span><input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://drive.google.com/…" className={inp} /></label>
          <label className="flex flex-col gap-1"><span className={lbl}>Cartella</span>
            <select value={f} onChange={(e) => setF(e.target.value as MktAssetFolder)} className={inp}>{FOLDERS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
          <p className="text-[11.5px] text-[#8f8f8f] inline-flex items-center gap-1"><ImageIcon className="w-3.5 h-3.5" /> Per video e file pesanti usa un link a Drive, WeTransfer o Dropbox.</p>
        </div>
        <button onClick={() => ok && onSave(name.trim(), url.trim(), f)} disabled={!ok} className="mt-4 w-full px-4 py-2.5 rounded-xl bg-[#161616] hover:bg-black text-white text-[13px] font-bold cursor-pointer border-none disabled:opacity-40">Salva nell'archivio</button>
      </div>
    </div>
  );
};

export default ArchivioTab;
