import { useEffect, useMemo, useState } from 'react';
import { Trophy } from 'lucide-react';
import { getChampionBoard, getSongs } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { Modal } from './Modal';
import type { ChampionBoard, Song } from '@/lib/types';

/** "Who wins it all?": search the songs still alive, choose one, confirm. The pick is final. */
export function ChampionDialog({ open, onClose, board, onPick }: {
  open: boolean; onClose: () => void; board: ChampionBoard | null; onPick: (songId: string) => Promise<void>;
}) {
  const [songs, setSongs] = useState<Song[] | null>(null);
  const [q, setQ] = useState('');
  const [chosen, setChosen] = useState<Song | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setQ(''); setChosen(null); setError(null);
    if (songs) return;
    let alive = true;
    Promise.resolve().then(() => getSongs()).then((s) => alive && setSongs(s)).catch((e) => alive && setError(describeError(e)));
    return () => { alive = false; };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const candidates = useMemo(() => {
    const ids = new Set(board?.alive_song_ids ?? []);
    const needle = q.trim().toLowerCase();
    return (songs ?? []).filter((s) => ids.has(s.id) && (!needle || `${s.title} ${s.album}`.toLowerCase().includes(needle)));
  }, [songs, board, q]);

  async function lock() {
    if (!chosen) return;
    setBusy(true); setError(null);
    try { await onPick(chosen.id); onClose(); }
    catch (e) { setError(describeError(e)); }
    finally { setBusy(false); }
  }

  return (
    <Modal open={open} onClose={onClose} labelledBy="champion-title" wide>
      <p className="label text-blood-bright">One pick · locked forever</p>
      <h2 id="champion-title" className="display mt-2 text-4xl sm:text-5xl">Who wins it all?</h2>
      {chosen ? (
        <div className="mt-6" data-testid="champion-confirm">
          <p className="text-bone-dim">Lock in <strong className="text-white">{chosen.title}</strong> <span className="text-bone-mute">({chosen.album})</span> as your champion?</p>
          <p className="mt-2 text-sm text-bone-mute">You can’t change it later. If it wins the whole tournament, you called it.</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" disabled={busy} onClick={lock} className="btn-red disabled:opacity-60">{busy ? 'Locking…' : 'Lock it in'}</button>
            <button type="button" disabled={busy} onClick={() => setChosen(null)} className="btn-ghost">Back</button>
          </div>
        </div>
      ) : (
        <>
          <p className="mt-3 text-sm text-bone-dim">Pick the song you think wins the whole tournament. You can’t change it. Picks close when only {board?.close_at_alive ?? 32} songs remain ({board?.alive_now ?? '…'} remain now).</p>
          <label htmlFor="champion-search" className="label mt-5 block">Search songs still alive</label>
          <input id="champion-search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Song or album" className="field mt-2" />
          <ul className="mt-4 max-h-72 divide-y divide-white/10 overflow-y-auto border border-white/10" data-testid="champion-list">
            {!songs && !error && <li className="p-3 text-sm text-bone-mute" role="status">Loading songs…</li>}
            {songs && candidates.length === 0 && <li className="p-3 text-sm text-bone-mute">No songs match.</li>}
            {candidates.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => setChosen(s)} aria-label={`Choose ${s.title}`}
                  className="flex w-full items-baseline justify-between gap-3 px-3 py-2.5 text-left hover:bg-white/5">
                  <span className="font-semibold">{s.title}</span>
                  <span className="truncate text-xs text-bone-mute">{s.album} · {s.release_year}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-blood-bright">{error}</p>}
    </Modal>
  );
}

/** Side-panel card: your locked pick, or the invitation to make one. */
export function ChampionCard({ board, onOpen }: { board: ChampionBoard | null; onOpen: () => void }) {
  if (!board) return null;
  const mine = board.my_pick;
  const fans = mine ? board.top.find((t) => t.song_id === mine.song.id)?.picks : undefined;
  return (
    <section data-testid="side-champion" className="border border-white/10 bg-white/[0.02] p-4">
      <h2 className="label flex items-center gap-2 text-bone"><Trophy size={13} />Your champion</h2>
      <div className="mt-3 text-sm">
        {mine ? (
          <>
            <p className="display text-3xl leading-tight text-white sm:text-4xl">{mine.song.title}</p>
            <p className="mt-1 text-bone-dim">
              {mine.is_champion ? 'You called it: it won the whole tournament.'
                : mine.alive ? 'Still alive. Locked in.' : 'Eliminated. Your pick is final.'}
              {fans !== undefined && <span className="text-bone-mute"> · {fans} {fans === 1 ? 'fan' : 'fans'} picked it</span>}
            </p>
          </>
        ) : board.open ? (
          <>
            <p className="text-bone-dim">Pick the song you think wins the whole tournament. You can’t change it. Picks close when only {board.close_at_alive} songs remain ({board.alive_now} remain now).</p>
            <button type="button" onClick={onOpen} className="btn-ghost mt-3">Pick my champion</button>
          </>
        ) : (
          <p className="text-bone-dim">Champion picks have closed. {board.total_picks > 0 && `${board.total_picks.toLocaleString('en-US')} fans locked one in.`}</p>
        )}
      </div>
    </section>
  );
}

/** Statistics: what the crowd thinks will win. Counts only. */
export function ChampionBoardPanel() {
  const { data } = useAsync(() => getChampionBoard(), []);
  if (!data || data.total_picks === 0) return null;
  const max = Math.max(1, ...data.top.map((t) => t.picks));
  return (
    <div data-testid="champion-board">
      <h2 className="display text-4xl sm:text-5xl">Who fans think wins it all</h2>
      <p className="mt-2 max-w-xl text-bone-dim">{data.total_picks.toLocaleString('en-US')} {data.total_picks === 1 ? 'fan has' : 'fans have'} locked in a champion. Only totals are shown.</p>
      <ol className="mt-6 space-y-3">
        {data.top.map((t, i) => (
          <li key={t.song_id}>
            <div className="flex items-baseline justify-between gap-4">
              <span className="font-semibold"><span className="mr-2 font-mono text-xs text-bone-mute">{String(i + 1).padStart(2, '0')}</span>{t.title} <span className="text-bone-mute">· {t.album}</span>
                {t.is_champion ? <span className="label ml-3 border border-white/25 px-1.5 py-0.5 text-bone">Champion</span>
                  : !t.alive && <span className="label ml-3 text-bone-mute">Eliminated</span>}</span>
              <span className="font-mono text-sm text-bone-dim">{t.picks}</span>
            </div>
            <div className="mt-1.5 h-2 bg-white/10" aria-hidden><div className={`h-full ${t.alive || t.is_champion ? 'bg-blood' : 'bg-white/30'}`} style={{ width: `${(t.picks / max) * 100}%` }} /></div>
          </li>
        ))}
      </ol>
    </div>
  );
}
