import { useState } from 'react';
import { motion } from 'framer-motion';
import type { MatchupView } from '@/lib/types';
import { splitPercent } from '@/lib/percent';
import { describeError } from '@/lib/errors';
import { track } from '@/lib/analytics';
import { SongPanel } from './SongPanel';

interface Props {
  view: MatchupView;
  signedIn: boolean;
  /** deadline passed on the device clock (the server may not have closed it yet) */
  expired: boolean;
  onVote: (songId: string) => Promise<void>;
  onNeedAuth: () => void;
}

export function VsBadge() {
  return (
    <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
      <div className="grid h-16 w-16 place-items-center border-2 border-ink-950 bg-blood shadow-[0_0_0_1px_rgba(255,255,255,0.15),0_12px_40px_rgba(225,37,27,0.45)] sm:h-24 sm:w-24">
        <span className="display text-3xl text-white sm:text-5xl">VS</span>
      </div>
    </div>
  );
}

export function MatchupBoard({ view, signedIn, expired, onVote, onNeedAuth }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState<string | null>(null); // one preview at a time

  const finalized = view.status === 'finalized';
  const voted = view.my_vote !== null;
  const canVote = view.voting_open && !expired && !voted;
  const showResults = finalized || voted;
  const split = splitPercent(view.results?.votes_a ?? 0, view.results?.votes_b ?? 0);

  const lockedLabel = view.voting_paused ? 'Voting paused'
    : view.status === 'scheduled' ? 'Opens soon'
    : 'Voting closed';

  async function vote(songId: string) {
    if (!signedIn) { onNeedAuth(); return; }
    setBusy(songId); setError(null); setPreviewing(null);
    try { await onVote(songId); }
    catch (e) { setError(describeError(e)); }
    finally { setBusy(null); }
  }

  const panel = (side: 'a' | 'b') => {
    const song = side === 'a' ? view.song_a : view.song_b;
    const mode = showResults ? 'result' : canVote ? 'vote' : 'locked';
    return (
      <SongPanel key={song.id} song={song} mode={mode}
        percent={side === 'a' ? split.a : split.b} votes={side === 'a' ? view.results?.votes_a : view.results?.votes_b}
        hasVotes={split.hasVotes} isMine={view.my_vote === song.id}
        outcome={finalized ? (view.winner_song_id === song.id ? 'advances' : 'eliminated') : null}
        busy={busy === song.id} disabled={busy !== null} lockedLabel={lockedLabel}
        previewing={previewing === song.id} onPreview={() => setPreviewing((p) => { if (p !== song.id) track('listen', { path: '/', song: song.id }); return p === song.id ? null : song.id; })}
        onVote={() => vote(song.id)} />
    );
  };

  return (
    <section aria-label="Today's matchup">
      {voted && !finalized && <VoteConfirmation view={view} split={split} />}
      <div className="relative grid grid-cols-1 gap-9 md:grid-cols-2 md:gap-10" data-testid="matchup-grid">
        {panel('a')}
        {panel('b')}
        <VsBadge />
      </div>
      <div aria-live="polite" className="min-h-6">
        {error && <p role="alert" className="mt-4 border-l-2 border-blood pl-3 text-sm text-blood-bright">{error}</p>}
        {canVote && !error && (
          <p className="label mt-4 text-center">{signedIn ? 'Votes are final — you can’t change your pick.' : 'Sign in with your email to vote. Browsing is open to everyone.'}</p>
        )}
      </div>
    </section>
  );
}

function VoteConfirmation({ view, split }: { view: MatchupView; split: ReturnType<typeof splitPercent> }) {
  const picked = view.my_vote === view.song_a.id ? view.song_a : view.song_b;
  const mine = view.my_vote === view.song_a.id ? split.a : split.b;
  return (
    <motion.div role="status" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}
      className="mb-8 border border-blood/60 bg-blood/10 p-6 sm:p-8">
      <p className="label text-blood-bright">Confirmed</p>
      <h2 className="display mt-2 text-balance text-4xl sm:text-6xl">Your vote has been counted.</h2>
      <dl className="mt-5 grid gap-x-10 gap-y-3 text-sm sm:grid-cols-3">
        <div><dt className="label">You picked</dt><dd className="mt-1 text-lg font-semibold">{picked.title}</dd></div>
        <div><dt className="label">Currently</dt><dd className="mt-1 text-lg font-semibold">{split.hasVotes ? `${mine}% of the vote` : 'You are the first vote'}</dd></div>
        <div><dt className="label">Total votes</dt><dd className="mt-1 text-lg font-semibold">{view.total_votes.toLocaleString('en-US')}</dd></div>
      </dl>
      <p className="mt-5 text-sm text-bone-dim">Thanks for voting. Percentages update as more votes come in. At midnight ET the matchup closes and the winner advances.</p>
    </motion.div>
  );
}
