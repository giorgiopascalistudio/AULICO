/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Area Marketing — scheda "Archivio" PER ACCOUNT, sul modello di Google Drive:
 *  - colonna sinistra: "+ Nuovo" (cartella / carica immagini / link), albero cartelle, raccolte
 *    automatiche "Dai post" e "Dai cantieri", "Recenti";
 *  - destra: percorso (breadcrumb), ricerca, ordina per nome/data, vista griglia o elenco;
 *  - menu ⋮ su ogni elemento: apri, rinomina, sposta in…, usa in un post, scarica, elimina;
 *  - trascina file sulle cartelle (desktop) o file dal computer dentro la cartella aperta;
 *  - anteprima a tutto schermo con frecce.
 * Dati: nodo esistente `mktAssets` (regole già pubblicate). Cartelle = asset `kind:'cartella'`;
 * gerarchia con `parentId` (null = radice). Immagini caricate = inline ridotte; video/file = link.
 * Alla prima apertura si creano le cartelle base (Foto, Video, Grafiche, Logo e brand, Documenti).
 */
import React from 'react';
import {
  FolderOpen, Folder, FolderPlus, UploadCloud, Link2, Image as ImageIcon, Video, FileText, Trash2, ExternalLink,
  CalendarPlus, X, Plus, ChevronRight, ChevronLeft, LayoutGrid, List, Search, MoreVertical, Pencil, FolderInput,
  Download, Clock, Newspaper, HardHat, ArrowUpDown,
} from 'lucide-react';
import type { MktAccount, MktAsset, MktCantierePhoto, EditorialPost, EditorialMedia } from '../types';
import { safeUrl } from '../utils';
import { getNode } from '../firebase';

const BASE_FOLDERS = ['Foto', 'Video', 'Grafiche', 'Logo e brand', 'Documenti'];
const mkid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const imgOk = (u?: string | null) => (!u ? '' : u.startsWith('data:image/') ? u : safeUrl(u) || '');
const isVideoUrl = (u: string) => /\.(mp4|mov|webm|m4v)(\?|$)/i.test(u) || /youtu|vimeo|tiktok/i.test(u);
const isImageUrl = (u: string) => /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(u);
const fmtDate = (t?: number) => (t ? new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const fmtSize = (b?: number | null) => (!b ? '—' : b > 1048576 ? `${(b / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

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

/** Elemento mostrato (asset reale o voce di una raccolta automatica). */
interface Item {
  id: string; name: string; url: string; type: 'folder' | 'image' | 'video' | 'file';
  date?: number; size?: number | null; meta?: string; asset?: MktAsset;
}
type Place = { kind: 'folder'; id: string | null } | { kind: 'post' } | { kind: 'cantieri' } | { kind: 'recenti' };

export const ArchivioTab: React.FC<{
  acc: MktAccount;
  canEdit: boolean;
  assets: MktAsset[];
  posts: EditorialPost[];
  cantierePhotos: MktCantierePhoto[];
  onSaveAsset?: (a: MktAsset) => void;
  onDeleteAsset?: (id: string) => void;
  onSavePost?: (p: EditorialPost) => void;
}> = ({ acc, canEdit, assets, posts, cantierePhotos, onSaveAsset, onDeleteAsset, onSavePost }) => {
  const mine = React.useMemo(() => assets.filter((a) => a.accountId === acc.id), [assets, acc.id]);
  const folders = mine.filter((a) => a.kind === 'cartella');
  const files = mine.filter((a) => a.kind !== 'cartella');

  const [place, setPlace] = React.useState<Place>({ kind: 'folder', id: null });
  const [view, setView] = React.useState<'griglia' | 'elenco'>('griglia');
  const [sort, setSort] = React.useState<'nome' | 'data'>('data');
  const [q, setQ] = React.useState('');
  const [newOpen, setNewOpen] = React.useState(false);
  const [menu, setMenu] = React.useState<{ item: Item; x: number; y: number } | null>(null);
  const [nameModal, setNameModal] = React.useState<{ mode: 'nuova' | 'rinomina'; item?: Item } | null>(null);
  const [moveItem, setMoveItem] = React.useState<Item | null>(null);
  const [linkOpen, setLinkOpen] = React.useState(false);
  const [preview, setPreview] = React.useState<number | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [note, setNote] = React.useState('');
  const [dropOver, setDropOver] = React.useState<string | null>(null);
  const [osDrop, setOsDrop] = React.useState(false);
  const [expanded, setExpanded] = React.useState<Record<string, boolean>>({});
  const fileRef = React.useRef<HTMLInputElement>(null);
  const seeded = React.useRef(false);

  // Cartelle base alla prima apertura
  React.useEffect(() => {
    if (seeded.current || !canEdit || !onSaveAsset || folders.length > 0) return;
    seeded.current = true;
    BASE_FOLDERS.forEach((name, i) => onSaveAsset({ id: `${mkid('dir')}${i}`, name, kind: 'cartella', parentId: null, accountId: acc.id, tags: [], createdAt: Date.now() + i }));
  }, [canEdit, onSaveAsset, folders.length, acc.id]);

  const curFolder = place.kind === 'folder' ? place.id : null;
  const folderById = (id?: string | null) => folders.find((f) => f.id === id) || null;
  const pathOf = (id: string | null): MktAsset[] => { const out: MktAsset[] = []; let f = folderById(id); let g = 0; while (f && g++ < 20) { out.unshift(f); f = folderById(f.parentId); } return out; };
  const childrenFolders = (pid: string | null) => folders.filter((f) => (f.parentId || null) === pid).sort((a, b) => a.name.localeCompare(b.name));
  const countIn = (pid: string) => mine.filter((a) => a.parentId === pid).length;

  const assetItem = (a: MktAsset): Item => ({
    id: a.id, name: a.name, url: a.data || a.url || '',
    type: a.kind === 'cartella' ? 'folder' : a.kind === 'immagine' ? 'image' : a.kind === 'video' ? 'video' : 'file',
    date: a.updatedAt || a.createdAt, size: a.size ?? (a.data ? Math.round(a.data.length * 0.75) : null), asset: a,
  });
  const postItems: Item[] = posts.flatMap((p) => (p.media || []).map((m) => ({
    id: `${p.id}-${m.id}`, name: m.name || p.topic || 'Contenuto', url: m.url, type: m.type === 'video' ? 'video' as const : 'image' as const,
    date: new Date(`${p.dateISO}T12:00:00`).getTime(), meta: `Post del ${new Date(`${p.dateISO}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}`,
  })));
  const cantItems: Item[] = cantierePhotos.map((c) => ({
    id: `cant-${c.id}`, name: c.caption || c.cantiereName || 'Foto cantiere', url: c.url, type: isVideoUrl(c.url) ? 'video' as const : 'image' as const,
    date: c.takenAt || undefined, meta: c.cantiereName || undefined,
  }));

  const s = q.trim().toLowerCase();
  let items: Item[];
  if (s) items = [...mine.map(assetItem), ...postItems, ...cantItems].filter((it) => it.name.toLowerCase().includes(s));
  else if (place.kind === 'post') items = postItems;
  else if (place.kind === 'cantieri') items = cantItems;
  else if (place.kind === 'recenti') items = files.map(assetItem).sort((a, b) => (b.date || 0) - (a.date || 0)).slice(0, 40);
  else items = mine.filter((a) => (a.parentId || null) === curFolder).map(assetItem);
  if (place.kind !== 'recenti' || s) {
    items = [...items].sort((a, b) => {
      if ((a.type === 'folder') !== (b.type === 'folder')) return a.type === 'folder' ? -1 : 1;
      return sort === 'nome' ? a.name.localeCompare(b.name) : (b.date || 0) - (a.date || 0);
    });
  }
  const folderItems = items.filter((i) => i.type === 'folder');
  const fileItems = items.filter((i) => i.type !== 'folder');
  const readOnlyPlace = place.kind !== 'folder' || !!s;

  // ---- azioni
  const addFiles = async (list: File[], parentId: string | null = curFolder) => {
    if (!list.length || !onSaveAsset) return;
    setBusy(true);
    let skip = 0;
    for (const f of list) {
      if (!f.type.startsWith('image/')) { skip++; continue; }
      try {
        const data = await fileToDataUrl(f);
        onSaveAsset({ id: mkid('as'), name: f.name.replace(/\.[^.]+$/, ''), kind: 'immagine', data, url: null, size: Math.round(data.length * 0.75), parentId, accountId: acc.id, tags: [], createdAt: Date.now() });
      } catch { skip++; }
    }
    setBusy(false);
    setNote(skip ? `${skip} file non caricati: si caricano solo immagini. Video e file grandi → "Link" (Drive, WeTransfer…).` : '');
  };
  const openItem = (it: Item) => {
    if (it.type === 'folder') { setQ(''); setPlace({ kind: 'folder', id: it.id }); setExpanded((e) => ({ ...e, [it.id]: true })); return; }
    const idx = fileItems.findIndex((x) => x.id === it.id);
    setPreview(idx >= 0 ? idx : null);
  };
  const usePost = (it: Item) => {
    if (!onSavePost || it.type === 'folder') return;
    const d = new Date();
    const media: EditorialMedia[] = [{ id: mkid('m'), type: it.type === 'video' ? 'video' : 'image', url: it.url, name: it.name, source: it.url.startsWith('data:') ? 'upload' : 'link' }];
    onSavePost({
      id: `ed-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, channel: acc.id,
      dateISO: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      time: null, topic: it.name, platform: 'Instagram', caption: '', hashtags: '', notes: 'Dall’archivio',
      status: 'idea', workflow: { ideazione: true }, media, createdAt: Date.now(),
    });
    setNote(`"${it.name}" aggiunto al calendario di oggi come idea.`);
  };
  const download = async (it: Item) => {
    if (it.asset?.fileRef && !it.url) {
      try { const f: any = await getNode(`mktFiles/${it.asset.fileRef}`); if (f?.data) download({ ...it, url: f.data }); else setNote('File non trovato.'); } catch { setNote('Download non riuscito.'); }
      return;
    }
    if (it.url.startsWith('data:')) {
      const mime = it.url.slice(5, it.url.indexOf(';'));
      const ext = mime.includes('presentation') ? 'pptx' : mime.includes('pdf') ? 'pdf' : mime.includes('png') ? 'png' : mime.includes('sheet') ? 'xlsx' : mime.includes('word') ? 'docx' : 'jpg';
      const a = document.createElement('a'); a.href = it.url; a.download = `${it.name}.${ext}`; document.body.appendChild(a); a.click(); a.remove();
    } else if (safeUrl(it.url)) window.open(safeUrl(it.url) as string, '_blank', 'noreferrer');
  };
  const remove = (it: Item) => {
    if (!it.asset || !onDeleteAsset) return;
    if (it.type === 'folder' && countIn(it.id) > 0) { setNote(`La cartella "${it.name}" non è vuota: sposta o elimina prima il contenuto.`); return; }
    onDeleteAsset(it.asset.id);
  };
  const moveTo = (it: Item, parentId: string | null) => {
    if (!it.asset || !onSaveAsset) return;
    if (it.type === 'folder' && (parentId === it.id || pathOf(parentId).some((f) => f.id === it.id))) { setNote('Non puoi spostare una cartella dentro sé stessa.'); return; }
    onSaveAsset({ ...it.asset, parentId });
  };

  // drag interno (desktop): file/cartella → cartella
  const dragId = React.useRef<string | null>(null);
  const onDropOnFolder = (e: React.DragEvent, folderId: string | null) => {
    e.preventDefault(); e.stopPropagation(); setDropOver(null); setOsDrop(false);
    const osFiles = Array.from(e.dataTransfer.files || []);
    if (osFiles.length) { if (canEdit) addFiles(osFiles, folderId); return; }
    const id = dragId.current; dragId.current = null;
    const a = mine.find((x) => x.id === id);
    if (a && canEdit && a.id !== folderId) moveTo(assetItem(a), folderId);
  };
  const folderDropProps = (folderId: string | null, key: string) => canEdit ? {
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setDropOver(key); },
    onDragLeave: () => setDropOver((k) => (k === key ? null : k)),
    onDrop: (e: React.DragEvent) => onDropOnFolder(e, folderId),
  } : {};

  const crumbs = place.kind === 'folder' ? pathOf(curFolder) : [];
  const placeTitle = s ? `Risultati per "${q.trim()}"` : place.kind === 'post' ? 'Dai post' : place.kind === 'cantieri' ? 'Dai cantieri' : place.kind === 'recenti' ? 'Recenti' : '';

  // ---- albero
  const Tree: React.FC<{ pid: string | null; depth: number }> = ({ pid, depth }) => (
    <>
      {childrenFolders(pid).map((f) => {
        const kids = childrenFolders(f.id).length > 0;
        const active = place.kind === 'folder' && place.id === f.id && !s;
        return (
          <React.Fragment key={f.id}>
            <div
              {...folderDropProps(f.id, `t-${f.id}`)}
              className={`flex items-center gap-1 rounded-full pr-2 cursor-pointer ${active ? 'bg-[#161616] text-white' : dropOver === `t-${f.id}` ? 'bg-[#e8e7e3]' : 'hover:bg-[#ecebe7] text-[#333]'}`}
              style={{ paddingLeft: 6 + depth * 14 }}
              onClick={() => { setQ(''); setPlace({ kind: 'folder', id: f.id }); }}
            >
              <button onClick={(e) => { e.stopPropagation(); setExpanded((x) => ({ ...x, [f.id]: !x[f.id] })); }} className={`w-5 h-5 flex items-center justify-center bg-transparent border-none cursor-pointer ${kids ? '' : 'invisible'} ${active ? 'text-white' : 'text-[#767676]'}`}>
                <ChevronRight className={`w-3.5 h-3.5 transition-transform ${expanded[f.id] ? 'rotate-90' : ''}`} />
              </button>
              <Folder className="w-4 h-4 shrink-0" />
              <span className="text-[12.5px] font-semibold truncate py-1.5">{f.name}</span>
            </div>
            {expanded[f.id] && <Tree pid={f.id} depth={depth + 1} />}
          </React.Fragment>
        );
      })}
    </>
  );

  const sideBtn = (p: Place, icon: React.ReactNode, label: string, n?: number) => {
    const active = !s && place.kind === p.kind && (p.kind !== 'folder' || (place as any).id === (p as any).id);
    return (
      <button onClick={() => { setQ(''); setPlace(p); }} className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-full text-[12.5px] font-semibold cursor-pointer border-none text-left ${active ? 'bg-[#161616] text-white' : 'bg-transparent text-[#333] hover:bg-[#ecebe7]'}`}>
        {icon}<span className="flex-1 truncate">{label}</span>{n != null && <span className={active ? 'text-white/60' : 'text-[#a0a0a0]'}>{n}</span>}
      </button>
    );
  };

  const ItemMenuBtn: React.FC<{ it: Item }> = ({ it }) => (
    <button onClick={(e) => { e.stopPropagation(); const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setMenu({ item: it, x: r.right, y: r.bottom }); }} className="w-7 h-7 rounded-full hover:bg-[#ecebe7] flex items-center justify-center text-[#555] cursor-pointer bg-transparent border-none shrink-0" title="Altre azioni">
      <MoreVertical className="w-4 h-4" />
    </button>
  );
  const thumb = (it: Item, cls: string) => {
    const src = it.type === 'image' || isImageUrl(it.url) ? imgOk(it.url) : '';
    if (src) return <img src={src} alt="" draggable={false} className={`${cls} object-cover`} />;
    return <span className={`${cls} flex items-center justify-center text-[#9a9a9a] bg-[#f0f0f0]`}>{it.type === 'video' ? <Video className="w-6 h-6" /> : <FileText className="w-6 h-6" />}</span>;
  };
  const typeLabel = (it: Item) => (it.type === 'folder' ? 'Cartella' : it.type === 'image' ? 'Immagine' : it.type === 'video' ? 'Video' : 'Link / file');

  return (
    <div className="flex flex-col md:flex-row gap-4 min-h-[480px]">
      {/* ===== Colonna sinistra ===== */}
      <aside className="md:w-[220px] shrink-0 flex flex-col gap-1">
        {canEdit && onSaveAsset && (
          <div className="relative mb-2">
            <button onClick={() => setNewOpen((v) => !v)} className="inline-flex items-center gap-2 pl-3.5 pr-5 py-3 rounded-[16px] bg-white border border-[#e2e2e2] shadow-sm hover:shadow-md text-[13.5px] font-bold text-[#161616] cursor-pointer"><Plus className="w-5 h-5" /> Nuovo</button>
            {newOpen && (
              <>
                <div className="fixed inset-0 z-[230]" onClick={() => setNewOpen(false)} />
                <div className="absolute left-0 top-[52px] z-[231] w-[220px] bg-white rounded-[14px] border border-[#e2e2e2] shadow-xl py-1.5">
                  {[
                    { icon: <FolderPlus className="w-4 h-4" />, l: 'Nuova cartella', f: () => setNameModal({ mode: 'nuova' }) },
                    { icon: <UploadCloud className="w-4 h-4" />, l: 'Carica immagini', f: () => fileRef.current?.click() },
                    { icon: <Link2 className="w-4 h-4" />, l: 'Aggiungi link (video, file…)', f: () => setLinkOpen(true) },
                  ].map((m) => (
                    <button key={m.l} onClick={() => { setNewOpen(false); if (place.kind !== 'folder') setPlace({ kind: 'folder', id: null }); m.f(); }} className="w-full flex items-center gap-2.5 px-3.5 py-2 text-[12.5px] font-semibold text-[#161616] hover:bg-[#f5f5f3] cursor-pointer bg-transparent border-none text-left">{m.icon}{m.l}</button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { addFiles(Array.from(e.target.files || [])); e.currentTarget.value = ''; }} />
        <div {...folderDropProps(null, 'root')} className={`rounded-full ${dropOver === 'root' ? 'bg-[#e8e7e3]' : ''}`}>
          {sideBtn({ kind: 'folder', id: null }, <FolderOpen className="w-4 h-4" />, `Archivio ${acc.name}`)}
        </div>
        <div className="flex flex-col"><Tree pid={null} depth={0} /></div>
        <div className="h-px bg-[#e6e6e6] my-2" />
        {sideBtn({ kind: 'recenti' }, <Clock className="w-4 h-4" />, 'Recenti')}
        {sideBtn({ kind: 'post' }, <Newspaper className="w-4 h-4" />, 'Dai post', postItems.length)}
        {acc.kind === 'societa' && sideBtn({ kind: 'cantieri' }, <HardHat className="w-4 h-4" />, 'Dai cantieri', cantItems.length)}
        <p className="text-[11px] text-[#a0a0a0] px-3 mt-2">{files.length} file · {folders.length} cartelle</p>
      </aside>

      {/* ===== Contenuto ===== */}
      <section
        className={`flex-1 min-w-0 bg-white border rounded-[20px] p-4 flex flex-col gap-3 ${osDrop ? 'border-[#161616] ring-2 ring-[#161616]' : 'border-[#e2e2e2]'}`}
        onDragOver={(e) => { if (canEdit && !readOnlyPlace && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOsDrop(true); } }}
        onDragLeave={(e) => { if (e.currentTarget === e.target) setOsDrop(false); }}
        onDrop={(e) => { if (!canEdit || readOnlyPlace) return; e.preventDefault(); setOsDrop(false); addFiles(Array.from(e.dataTransfer.files || [])); }}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-[#9a9a9a] absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca nell'archivio" className="w-full pl-9 pr-3 py-2 rounded-full bg-[#f1f1ef] border border-transparent focus:bg-white focus:border-[#e2e2e2] text-[13px] outline-none" />
          </div>
          <button onClick={() => setSort((x) => (x === 'nome' ? 'data' : 'nome'))} className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-white border border-[#e2e2e2] text-[12px] font-bold text-[#555] cursor-pointer hover:border-[#c0c0c0]"><ArrowUpDown className="w-3.5 h-3.5" /> {sort === 'nome' ? 'Nome' : 'Ultima modifica'}</button>
          <div className="pillbar inline-flex items-center bg-[#f0f0f0] border border-[#e2e2e2] p-[3px] rounded-full gap-[2px]">
            {([['griglia', LayoutGrid], ['elenco', List]] as const).map(([id, Icon]) => (
              <button key={id} onClick={() => setView(id)} title={id === 'griglia' ? 'Griglia' : 'Elenco'} className={`w-8 h-7 rounded-full flex items-center justify-center cursor-pointer border-none ${view === id ? 'bg-[#161616] text-white' : 'text-[#8a8a8a] bg-transparent hover:text-[#161616]'}`}><Icon className="w-3.5 h-3.5" /></button>
            ))}
          </div>
        </div>

        {/* Percorso */}
        <div className="flex items-center gap-1 flex-wrap text-[15px] font-bold text-[#161616] min-h-[28px]">
          {placeTitle ? <span>{placeTitle}</span> : (
            <>
              <button {...folderDropProps(null, 'crumb-root')} onClick={() => setPlace({ kind: 'folder', id: null })} className={`px-2 py-0.5 rounded-full cursor-pointer border-none ${crumbs.length ? 'bg-transparent text-[#767676] hover:bg-[#f1f1ef]' : 'bg-transparent text-[#161616]'} ${dropOver === 'crumb-root' ? 'bg-[#e8e7e3]' : ''}`}>Archivio</button>
              {crumbs.map((f, i) => (
                <React.Fragment key={f.id}>
                  <ChevronRight className="w-4 h-4 text-[#a0a0a0]" />
                  <button {...folderDropProps(f.id, `crumb-${f.id}`)} onClick={() => setPlace({ kind: 'folder', id: f.id })} className={`px-2 py-0.5 rounded-full cursor-pointer border-none ${i === crumbs.length - 1 ? 'bg-transparent text-[#161616]' : 'bg-transparent text-[#767676] hover:bg-[#f1f1ef]'} ${dropOver === `crumb-${f.id}` ? 'bg-[#e8e7e3]' : ''}`}>{f.name}</button>
                </React.Fragment>
              ))}
            </>
          )}
          {busy && <span className="text-[12px] text-[#767676] font-semibold ml-2">Carico…</span>}
        </div>
        {note && <p className="text-[12px] font-semibold text-[#555] bg-[#f5f5f3] rounded-lg px-3 py-2 flex items-center justify-between gap-2">{note}<button onClick={() => setNote('')} className="bg-transparent border-none cursor-pointer text-[#767676]"><X className="w-3.5 h-3.5" /></button></p>}

        {items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-12 text-[#767676]">
            <FolderOpen className="w-10 h-10 text-gray-300 mb-2" />
            <p className="text-[13.5px] font-semibold">{s ? 'Nessun risultato.' : place.kind === 'post' ? 'Nessun media nei post.' : place.kind === 'cantieri' ? 'Nessuna foto di cantiere.' : 'Cartella vuota'}</p>
            {canEdit && !readOnlyPlace && <p className="text-[12px] mt-1">Trascina qui le immagini o usa "+ Nuovo".</p>}
          </div>
        ) : view === 'griglia' ? (
          <div className="flex flex-col gap-4">
            {folderItems.length > 0 && (
              <div>
                <p className="text-[12px] font-bold text-[#767676] mb-2">Cartelle</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                  {folderItems.map((it) => (
                    <div key={it.id}
                      draggable={canEdit} onDragStart={() => { dragId.current = it.id; }}
                      {...folderDropProps(it.id, `g-${it.id}`)}
                      onClick={() => openItem(it)}
                      className={`flex items-center gap-2.5 pl-3 pr-1 py-2.5 rounded-[14px] border cursor-pointer select-none ${dropOver === `g-${it.id}` ? 'bg-[#ecebe7] border-[#161616]' : 'bg-[#f7f6f4] border-[#ececec] hover:bg-[#efeeea]'}`}>
                      <Folder className="w-5 h-5 text-[#555] shrink-0" />
                      <span className="text-[13px] font-semibold text-[#161616] truncate flex-1">{it.name}</span>
                      <ItemMenuBtn it={it} />
                    </div>
                  ))}
                </div>
              </div>
            )}
            {fileItems.length > 0 && (
              <div>
                {folderItems.length > 0 && <p className="text-[12px] font-bold text-[#767676] mb-2">File</p>}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                  {fileItems.map((it) => (
                    <div key={it.id}
                      draggable={canEdit && !!it.asset} onDragStart={() => { dragId.current = it.id; }}
                      onClick={() => openItem(it)}
                      className="rounded-[14px] border border-[#ececec] bg-[#f7f6f4] hover:bg-[#efeeea] p-2 cursor-pointer flex flex-col gap-1.5 select-none">
                      <div className="flex items-center gap-1.5 pl-1">
                        {it.type === 'video' ? <Video className="w-3.5 h-3.5 text-[#555] shrink-0" /> : it.type === 'image' ? <ImageIcon className="w-3.5 h-3.5 text-[#555] shrink-0" /> : <FileText className="w-3.5 h-3.5 text-[#555] shrink-0" />}
                        <span className="text-[12.5px] font-semibold text-[#161616] truncate flex-1">{it.name}</span>
                        <ItemMenuBtn it={it} />
                      </div>
                      {thumb(it, 'w-full aspect-[4/3] rounded-[10px]')}
                      {it.meta && <span className="text-[10.5px] text-[#8f8f8f] truncate px-1">{it.meta}</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="border border-[#eee] rounded-[14px] overflow-hidden">
            <div className="hidden sm:grid grid-cols-[minmax(0,3fr)_1fr_1fr_80px_36px] gap-3 px-3 py-2 bg-[#f7f6f4] text-[11px] font-extrabold uppercase tracking-wider text-[#767676]">
              <span>Nome</span><span>Tipo</span><span>Ultima modifica</span><span>Dimensioni</span><span />
            </div>
            {items.map((it) => (
              <div key={it.id}
                draggable={canEdit && !!it.asset} onDragStart={() => { dragId.current = it.id; }}
                {...(it.type === 'folder' ? folderDropProps(it.id, `l-${it.id}`) : {})}
                onClick={() => openItem(it)}
                className={`grid grid-cols-[minmax(0,1fr)_36px] sm:grid-cols-[minmax(0,3fr)_1fr_1fr_80px_36px] gap-3 items-center px-3 py-2 border-t border-[#f2f2f2] cursor-pointer select-none ${dropOver === `l-${it.id}` ? 'bg-[#ecebe7]' : 'hover:bg-[#faf9f7]'}`}>
                <span className="flex items-center gap-2.5 min-w-0">
                  {it.type === 'folder' ? <Folder className="w-5 h-5 text-[#555] shrink-0" /> : thumb(it, 'w-8 h-8 rounded-md shrink-0')}
                  <span className="text-[13px] font-semibold text-[#161616] truncate">{it.name}</span>
                </span>
                <span className="hidden sm:block text-[12px] text-[#6b6b6b]">{typeLabel(it)}</span>
                <span className="hidden sm:block text-[12px] text-[#6b6b6b]">{fmtDate(it.date)}</span>
                <span className="hidden sm:block text-[12px] text-[#6b6b6b]">{it.type === 'folder' ? `${countIn(it.id)} el.` : fmtSize(it.size)}</span>
                <ItemMenuBtn it={it} />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ===== Menu ⋮ ===== */}
      {menu && (
        <div className="fixed inset-0 z-[230]" onClick={() => setMenu(null)}>
          <div className="fixed w-[210px] bg-white rounded-[14px] border border-[#e2e2e2] shadow-xl py-1.5" style={{ left: Math.max(8, Math.min(menu.x - 210, window.innerWidth - 218)), top: Math.min(menu.y + 4, window.innerHeight - 300) }} onClick={(e) => e.stopPropagation()}>
            {([
              { show: true, icon: <FolderOpen className="w-4 h-4" />, l: menu.item.type === 'folder' ? 'Apri' : 'Anteprima', f: () => openItem(menu.item) },
              { show: canEdit && !!menu.item.asset, icon: <Pencil className="w-4 h-4" />, l: 'Rinomina', f: () => setNameModal({ mode: 'rinomina', item: menu.item }) },
              { show: canEdit && !!menu.item.asset, icon: <FolderInput className="w-4 h-4" />, l: 'Sposta in…', f: () => setMoveItem(menu.item) },
              { show: canEdit && !!onSavePost && menu.item.type !== 'folder', icon: <CalendarPlus className="w-4 h-4" />, l: 'Usa in un post', f: () => usePost(menu.item) },
              { show: menu.item.type !== 'folder', icon: (menu.item.url.startsWith('data:') || menu.item.asset?.fileRef) ? <Download className="w-4 h-4" /> : <ExternalLink className="w-4 h-4" />, l: (menu.item.url.startsWith('data:') || menu.item.asset?.fileRef) ? 'Scarica' : 'Apri link', f: () => download(menu.item) },
              { show: canEdit && !!menu.item.asset && !!onDeleteAsset, icon: <Trash2 className="w-4 h-4 text-rose-500" />, l: 'Elimina', f: () => remove(menu.item) },
            ]).filter((m) => m.show).map((m) => (
              <button key={m.l} onClick={() => { const it = m; setMenu(null); it.f(); }} className="w-full flex items-center gap-2.5 px-3.5 py-2 text-[12.5px] font-semibold text-[#161616] hover:bg-[#f5f5f3] cursor-pointer bg-transparent border-none text-left">{m.icon}{m.l}</button>
            ))}
          </div>
        </div>
      )}

      {nameModal && onSaveAsset && (
        <NameModal
          title={nameModal.mode === 'nuova' ? 'Nuova cartella' : 'Rinomina'}
          initial={nameModal.item?.name || (nameModal.mode === 'nuova' ? 'Cartella senza titolo' : '')}
          onClose={() => setNameModal(null)}
          onSave={(name) => {
            if (nameModal.mode === 'nuova') onSaveAsset({ id: mkid('dir'), name, kind: 'cartella', parentId: curFolder, accountId: acc.id, tags: [], createdAt: Date.now() });
            else if (nameModal.item?.asset) onSaveAsset({ ...nameModal.item.asset, name });
            setNameModal(null);
          }}
        />
      )}

      {moveItem && (
        <MoveModal
          item={moveItem}
          folders={folders}
          accName={acc.name}
          onClose={() => setMoveItem(null)}
          onMove={(pid) => { moveTo(moveItem, pid); setMoveItem(null); }}
        />
      )}

      {linkOpen && onSaveAsset && (
        <LinkModal onClose={() => setLinkOpen(false)} onSave={(name, url) => {
          const kind: MktAsset['kind'] = isVideoUrl(url) ? 'video' : isImageUrl(url) ? 'immagine' : 'link';
          onSaveAsset({ id: mkid('as'), name, url, kind, parentId: curFolder, accountId: acc.id, tags: [], createdAt: Date.now() });
          setLinkOpen(false);
        }} />
      )}

      {preview != null && fileItems[preview] && (() => {
        const it = fileItems[preview];
        const src = it.type === 'image' || isImageUrl(it.url) ? imgOk(it.url) : '';
        return (
          <div className="fixed inset-0 z-[240] bg-black/85 flex flex-col" onClick={() => setPreview(null)}>
            <div className="flex items-center justify-between gap-3 px-4 py-3 text-white" onClick={(e) => e.stopPropagation()}>
              <span className="text-[14px] font-bold truncate">{it.name}</span>
              <div className="flex items-center gap-1">
                <button onClick={() => download(it)} className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer bg-transparent border-none" title={it.url.startsWith('data:') ? 'Scarica' : 'Apri link'}>{it.url.startsWith('data:') ? <Download className="w-4.5 h-4.5" /> : <ExternalLink className="w-4.5 h-4.5" />}</button>
                <button onClick={() => setPreview(null)} className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer bg-transparent border-none"><X className="w-5 h-5" /></button>
              </div>
            </div>
            <div className="flex-1 flex items-center justify-center gap-3 px-3 pb-6 min-h-0">
              <button disabled={preview === 0} onClick={(e) => { e.stopPropagation(); setPreview((p) => (p ? p - 1 : p)); }} className="w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer border-none disabled:opacity-20 shrink-0"><ChevronLeft className="w-5 h-5" /></button>
              <div className="flex-1 min-w-0 h-full flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
                {src ? <img src={src} alt="" className="max-w-full max-h-full rounded-lg object-contain" />
                  : (it.url.startsWith('data:') || !!it.asset?.fileRef)
                    ? <button onClick={(e) => { e.stopPropagation(); download(it); }} className="px-4 py-3 rounded-xl bg-white text-[#161616] font-bold text-[13px] inline-flex items-center gap-2 border-none cursor-pointer"><Download className="w-4 h-4" /> Scarica "{it.name}"</button>
                    : <a href={safeUrl(it.url) || '#'} target="_blank" rel="noreferrer" className="px-4 py-3 rounded-xl bg-white text-[#161616] font-bold text-[13px] inline-flex items-center gap-2"><ExternalLink className="w-4 h-4" /> Apri "{it.name}"</a>}
              </div>
              <button disabled={preview >= fileItems.length - 1} onClick={(e) => { e.stopPropagation(); setPreview((p) => (p != null && p < fileItems.length - 1 ? p + 1 : p)); }} className="w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer border-none disabled:opacity-20 shrink-0"><ChevronRight className="w-5 h-5" /></button>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

const modalShell = (title: string, onClose: () => void, body: React.ReactNode) => (
  <div className="fixed inset-0 z-[240] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
    <div className="bg-white rounded-[24px] w-full max-w-sm p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-[16px] font-extrabold text-[#161616]">{title}</h3>
        <button onClick={onClose} className="w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-500 cursor-pointer bg-transparent border-none"><X className="w-4 h-4" /></button>
      </div>
      {body}
    </div>
  </div>
);
const inp = 'w-full px-3 py-2 rounded-lg border border-[#e2e2e2] text-[13px] outline-none focus:border-[#161616] bg-white';

const NameModal: React.FC<{ title: string; initial: string; onClose: () => void; onSave: (n: string) => void }> = ({ title, initial, onClose, onSave }) => {
  const [v, setV] = React.useState(initial);
  const ref = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => { ref.current?.select(); }, []);
  const ok = !!v.trim();
  return modalShell(title, onClose, (
    <>
      <input ref={ref} autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && ok) onSave(v.trim()); }} className={inp} />
      <div className="flex justify-end gap-2 mt-4">
        <button onClick={onClose} className="px-4 py-2 rounded-xl bg-white border border-[#e2e2e2] text-[12.5px] font-bold cursor-pointer">Annulla</button>
        <button onClick={() => ok && onSave(v.trim())} disabled={!ok} className="px-4 py-2 rounded-xl bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none disabled:opacity-40">{title === 'Rinomina' ? 'OK' : 'Crea'}</button>
      </div>
    </>
  ));
};

const MoveModal: React.FC<{ item: Item; folders: MktAsset[]; accName: string; onClose: () => void; onMove: (pid: string | null) => void }> = ({ item, folders, accName, onClose, onMove }) => {
  const [cur, setCur] = React.useState<string | null>(item.asset?.parentId || null);
  const kids = folders.filter((f) => (f.parentId || null) === cur && f.id !== item.id).sort((a, b) => a.name.localeCompare(b.name));
  const curF = folders.find((f) => f.id === cur);
  return modalShell(`Sposta "${item.name}"`, onClose, (
    <>
      <div className="flex items-center gap-1 mb-2 text-[13px] font-bold text-[#161616]">
        {cur && <button onClick={() => setCur(curF?.parentId || null)} className="w-7 h-7 rounded-full hover:bg-[#f1f1ef] flex items-center justify-center cursor-pointer bg-transparent border-none"><ChevronLeft className="w-4 h-4" /></button>}
        <span className="truncate">{curF ? curF.name : `Archivio ${accName}`}</span>
      </div>
      <div className="border border-[#eee] rounded-[12px] max-h-[260px] overflow-y-auto">
        {kids.length === 0 ? <p className="text-[12.5px] text-[#8f8f8f] p-4 text-center">Nessuna sottocartella.</p> : kids.map((f) => (
          <button key={f.id} onClick={() => setCur(f.id)} className="w-full flex items-center gap-2.5 px-3 py-2.5 border-b border-[#f2f2f2] last:border-b-0 hover:bg-[#faf9f7] cursor-pointer bg-white border-x-0 border-t-0 text-left">
            <Folder className="w-4.5 h-4.5 text-[#555]" /><span className="text-[13px] font-semibold flex-1 truncate">{f.name}</span><ChevronRight className="w-4 h-4 text-[#a0a0a0]" />
          </button>
        ))}
      </div>
      <div className="flex justify-end gap-2 mt-4">
        <button onClick={onClose} className="px-4 py-2 rounded-xl bg-white border border-[#e2e2e2] text-[12.5px] font-bold cursor-pointer">Annulla</button>
        <button onClick={() => onMove(cur)} className="px-4 py-2 rounded-xl bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none">Sposta qui</button>
      </div>
    </>
  ));
};

const LinkModal: React.FC<{ onClose: () => void; onSave: (name: string, url: string) => void }> = ({ onClose, onSave }) => {
  const [name, setName] = React.useState('');
  const [url, setUrl] = React.useState('');
  const ok = !!name.trim() && !!safeUrl(url.trim());
  return modalShell('Aggiungi link', onClose, (
    <>
      <div className="flex flex-col gap-2.5">
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome (es. Video drone giugno)" className={inp} />
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://drive.google.com/…" className={inp} />
        <p className="text-[11.5px] text-[#8f8f8f]">Per video e file pesanti usa un link a Drive, WeTransfer o Dropbox.</p>
      </div>
      <div className="flex justify-end gap-2 mt-4">
        <button onClick={onClose} className="px-4 py-2 rounded-xl bg-white border border-[#e2e2e2] text-[12.5px] font-bold cursor-pointer">Annulla</button>
        <button onClick={() => ok && onSave(name.trim(), url.trim())} disabled={!ok} className="px-4 py-2 rounded-xl bg-[#161616] hover:bg-black text-white text-[12.5px] font-bold cursor-pointer border-none disabled:opacity-40">Salva</button>
      </div>
    </>
  ));
};

export default ArchivioTab;
