import { motion } from 'framer-motion';
import { Check, Loader2 } from 'lucide-react';
import type { Song } from '@/lib/types';
import { Artwork } from './Artwork';
import { SongPreview } from './SongPreview';

export type PanelMode = 'vote' | 'locked' | 'result';

interface Props {
  song: Song;
  mode: PanelMode;
  /** only in 'result' mode */
  percent?: number;
  votes?: number;
  hasVotes?: boolean;
  isMine?: boolean;
  outcome?: 'advances' | 'eliminated' | null;
  busy?: boolean;
  disabled?: boolean;
  onVote?: () => void;
  lockedLabel?: string;
  previewing?: boolean;
  onPreview?: () => void;
}

export function SongPanel({ song, mode, percent = 0, votes = 0, hasVotes = true, isMine, outcome, busy, disabled, onVote, lockedLabel, previewing = false, onPreview }: Props) {
  const dim = outcome === 'eliminated';
  return (
    <motion.article
      initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: 'easeOut' }}
      aria-label={song.title}
      data-testid="song-panel"
      className={`group relative flex flex-col border bg-ink-900/70 transition-colors duration-300 ${
        isMine ? 'border-blood' : outcome === 'advances' ? 'border-bone/60' : 'border-white/10 hover:border-white/30'} ${dim ? 'opacity-60' : ''}`}>
      <div className="relative overflow-hidden">
        <div className={`transition-transform duration-700 group-hover:scale-[1.03] ${dim ? 'grayscale' : ''}`}><Artwork song={song} /></div>
        {(isMine || outcome) && (
          <div className="absolute left-3 top-3 flex gap-2">
            {isMine && <span className="label bg-blood px-2 py-1 text-white">Your pick</span>}
            {outcome === 'advances' && <span className="label bg-bone px-2 py-1 text-ink-950">Advances</span>}
            {outcome === 'eliminated' && <span className="label bg-ink-950 px-2 py-1 text-bone-dim">Eliminated</span>}
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-5 p-5 sm:p-7">
        <div>
          <h3 className="display text-balance break-words text-[2.5rem] sm:text-5xl lg:text-[3.6rem]">{song.title}</h3>
          {song.featuring && <p className="label mt-2 normal-case tracking-wide">feat. {song.featuring}</p>}
          <p className="label mt-3 text-bone-dim">{song.album} · {song.release_year}</p>
        </div>

        {onPreview && <SongPreview song={song} playing={previewing} onToggle={onPreview} />}

        <div className="mt-auto">
          {mode === 'vote' && (
            <button type="button" onClick={onVote} disabled={disabled || busy} aria-label={`Vote for ${song.title}`}
              className="btn-red w-full py-5 text-2xl disabled:opacity-60">
              {busy ? <Loader2 className="animate-spin" size={22} /> : <Check size={22} strokeWidth={3} />}
              {busy ? 'Counting…' : 'Vote'}
            </button>
          )}
          {mode === 'locked' && (
            <p className="label border border-white/10 px-4 py-4 text-center">{lockedLabel ?? 'Voting unavailable'}</p>
          )}
          {mode === 'result' && (
            <div>
              <div className="flex items-end justify-between gap-4">
                <span className="display text-7xl leading-none sm:text-8xl" data-testid="percent">{hasVotes ? `${percent}%` : '—'}</span>
                <span className="label pb-1.5">{hasVotes ? `${votes.toLocaleString('en-US')} ${votes === 1 ? 'vote' : 'votes'}` : 'No votes'}</span>
              </div>
              <div className="mt-3 h-2 bg-white/10" aria-hidden>
                <motion.div className={`h-full ${isMine || outcome === 'advances' ? 'bg-blood' : 'bg-bone-dim'}`}
                  initial={{ width: 0 }} animate={{ width: `${percent}%` }} transition={{ duration: 0.9, ease: 'easeOut' }} />
              </div>
            </div>
          )}
        </div>
      </div>
    </motion.article>
  );
}
