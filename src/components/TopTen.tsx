import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ListOrdered, Plus, X } from 'lucide-react';
import { getSongs } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { canvasToBlob, drawTop10 } from '@/lib/top10Image';
import { Modal } from './Modal';
import type { Song } from '@/lib/types';

const MAX = 10;

/** Build a ranked list of up to ten favourite songs and turn it into an image. Nothing is stored or sent anywhere. */
export function TopTenDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [songs, setSongs] = useState<Song[] | null>(null);
  const [list, setList] = useState<Song[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!open) return;
    setNote(null); setError(null);
    if (songs) return;
    let alive = true;
    Promise.resolve().then(() => getSongs()).then((s) => alive && setSongs(s)).catch((e) => alive && setError(describeError(e)));
    return () => { alive = false; };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const picked = useMemo(() => new Set(list.map((s) => s.id)), [list]);
  const results = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (songs ?? []).filter((s) => !picked.has(s.id) && (!needle || `${s.title} ${s.album}`.toLowerCase().includes(needle))).slice(0, 40);
  }, [songs, picked, q]);

  const add = (s: Song) => list.length < MAX && setList([...list, s]);
  const remove = (id: string) => setList(list.filter((s) => s.id !== id));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d; if (j < 0 || j >= list.length) return;
    const next = [...list]; [next[i], next[j]] = [next[j], next[i]]; setList(next);
  };

  async function make() {
    if (!canvasRef.current || list.length === 0) return;
    setBusy(true); setError(null); setNote(null);
    try {
      await drawTop10(canvasRef.current, list.map((s) => s.title));
      const blob = await canvasToBlob(canvasRef.current);
      const file = new File([blob], 'my-linkin-park-top-10.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: 'My Linkin Park top 10' }); setNote('Shared.'); return; }
        catch (e) { if ((e as Error).name === 'AbortError') return; /* otherwise fall through to download */ }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNote('Image saved to your device.');
    } catch (e) { setError(describeError(e)); }
    finally { setBusy(false); }
  }

  return (
    <Modal open={open} onClose={onClose} labelledBy="top10-title" wide>
      <p className="label text-blood-bright">Make an image to share</p>
      <h2 id="top10-title" className="display mt-2 text-4xl sm:text-5xl">My top 10</h2>
      <p className="mt-3 text-sm text-bone-dim">Pick up to ten songs and put them in order. Nothing is saved or sent: the image is made on your device.</p>

      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="top10-search" className="label block">Search songs</label>
          <input id="top10-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Song or album" className="field mt-2" />
          <ul className="mt-3 max-h-64 divide-y divide-white/10 overflow-y-auto border border-white/10" data-testid="top10-results">
            {!songs && !error && <li className="p-3 text-sm text-bone-mute" role="status">Loading songs…</li>}
            {songs && results.length === 0 && <li className="p-3 text-sm text-bone-mute">No songs match.</li>}
            {results.map((s) => (
              <li key={s.id}>
                <button type="button" disabled={list.length >= MAX} onClick={() => add(s)} aria-label={`Add ${s.title}`}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-white/5 disabled:opacity-40">
                  <span className="truncate font-semibold">{s.title}</span><Plus size={14} className="shrink-0 text-bone-mute" />
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="label">Your list · {list.length}/{MAX}</p>
          <ol className="mt-2 space-y-1.5" data-testid="top10-list">
            {list.length === 0 && <li className="border border-dashed border-white/15 p-3 text-sm text-bone-mute">Add songs from the left.</li>}
            {list.map((s, i) => (
              <li key={s.id} className="flex items-center gap-2 border border-white/10 px-2 py-1.5 text-sm">
                <span className="w-6 font-mono text-xs text-bone-mute">{String(i + 1).padStart(2, '0')}</span>
                <span className="min-w-0 flex-1 truncate font-semibold">{s.title}</span>
                <button type="button" aria-label={`Move ${s.title} up`} disabled={i === 0} onClick={() => move(i, -1)} className="p-1 text-bone-dim hover:text-white disabled:opacity-30"><ArrowUp size={14} /></button>
                <button type="button" aria-label={`Move ${s.title} down`} disabled={i === list.length - 1} onClick={() => move(i, 1)} className="p-1 text-bone-dim hover:text-white disabled:opacity-30"><ArrowDown size={14} /></button>
                <button type="button" aria-label={`Remove ${s.title}`} onClick={() => remove(s.id)} className="p-1 text-bone-dim hover:text-white"><X size={14} /></button>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <canvas ref={canvasRef} className="hidden" aria-hidden />
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button type="button" onClick={make} disabled={busy || list.length === 0} className="btn-red disabled:opacity-50">{busy ? 'Making…' : 'Make my image'}</button>
        {note && <p role="status" className="text-sm text-bone-dim">{note}</p>}
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-blood-bright">{error}</p>}
    </Modal>
  );
}

/** Side-panel card that opens the maker. */
export function TopTenCard({ onOpen }: { onOpen: () => void }) {
  return (
    <section data-testid="side-top10" className="border border-white/10 bg-white/[0.02] p-4">
      <h2 className="label flex items-center gap-2 text-bone"><ListOrdered size={13} />My top 10</h2>
      <p className="mt-3 text-sm text-bone-dim">Rank your ten favourite Linkin Park songs and save the list as an image to share.</p>
      <button type="button" onClick={onOpen} className="btn-ghost mt-3">Make my top 10</button>
    </section>
  );
}
