import { useCallback, useState } from 'react';
import { Section, ErrorState, EmptyState, ConfigNeeded, MatchupSkeleton, Champion } from '@/components/StateBlocks';
import { MatchupBoard } from '@/components/MatchupBoard';
import { Countdown, useServerNow } from '@/components/Countdown';
import { AuthDialog } from '@/components/AuthDialog';
import { useAuth } from '@/lib/auth';
import { castVote } from '@/lib/api';
import { useHome } from '@/lib/useHome';
import { formatEt } from '@/lib/time';
import { splitPercent } from '@/lib/percent';
import type { HomeData, MatchupView } from '@/lib/types';

function Chip({ label, value, live }: { label: string; value: string; live?: boolean }) {
  return (
    <div className="border-l-2 border-blood pl-2 sm:pl-3">
      <p className="label">{label}</p>
      <p className="mt-0.5 flex items-center gap-2 font-mono text-[11px] font-bold uppercase leading-tight tracking-wide sm:text-base sm:tracking-wider">
        {live && <span aria-hidden className="pulse-dot inline-block h-2.5 w-2.5 rounded-full bg-blood" />}{value}
      </p>
    </div>
  );
}

function statusOf(data: HomeData, cur: MatchupView | null, expired: boolean): { text: string; open: boolean } {
  if (data.tournament?.status === 'completed') return { text: 'Tournament complete', open: false };
  if (!cur) return { text: 'Not started', open: false };
  if (cur.voting_paused) return { text: 'Voting paused', open: false };
  if (cur.status === 'scheduled') return { text: 'Opens soon', open: false };
  if (cur.voting_open && !expired) return { text: 'Voting open', open: true };
  return { text: 'Voting closed', open: false };
}

export default function Home() {
  const auth = useAuth();
  const { data, error, loading, skewMs, reload, applyCurrent } = useHome(auth.userId);
  const [authOpen, setAuthOpen] = useState(false);
  const closeAuth = useCallback(() => setAuthOpen(false), []);
  const now = useServerNow(skewMs, 1000);

  const cur = data?.current ?? null;
  const expired = !!cur?.ends_at && Date.parse(cur.ends_at) <= now;
  const status = data ? statusOf(data, cur, expired) : null;
  const t = data?.tournament ?? null;
  const champion = t?.status === 'completed' ? t.champion : null;

  async function vote(songId: string) {
    if (!cur) return;
    try { await auth.ensureSession(); }
    catch (e) { setAuthOpen(true); throw e; }   // anonymous voting unavailable: fall back to email sign-in
    applyCurrent(await castVote(cur.id, songId));
  }

  return (
    <>
      <Section className="pb-5 pt-6 sm:pt-9">
        <p className="label text-blood-bright">Two songs. One choice. One winner. Every day.</p>
        <h1 className="display mt-2 text-balance text-[clamp(2.1rem,5.2vw,4rem)]">
          Which song deserves to <span className="text-blood">survive?</span>
        </h1>

        {data && t && status && (
          <div className="mt-3 grid grid-cols-3 gap-x-3 gap-y-3 sm:mt-4 sm:flex sm:flex-wrap sm:gap-x-8" data-testid="hero-status">
            <Chip label="Day" value={cur ? `${cur.day_number} / ${t.total_matchups}` : `${t.completed_matchups} / ${t.total_matchups}`} />
            <Chip label="Stage" value={champion ? 'Champion crowned' : cur?.stage ?? '—'} />
            <Chip label="Voting" value={status.text} live={status.open} />
          </div>
        )}
      </Section>

      <Section className="pb-6">
        {!auth.configured ? <ConfigNeeded />
          : loading && !data ? <MatchupSkeleton />
          : error && !data ? <ErrorState error={error} onRetry={reload} />
          : !t ? <EmptyState title="The tournament hasn’t started">Check back soon. The first matchup will appear here.</EmptyState>
          : champion ? <Champion song={champion} />
          : !cur ? <EmptyState title="Next matchup loading">The next battle opens at midnight ET.</EmptyState>
          : <MatchupBoard key={cur.id} view={cur} signedIn expired={expired} onVote={vote} onNeedAuth={() => setAuthOpen(true)} />}
      </Section>

      {data && t && cur && !champion && status && (
        <Section className="pt-8">
          <div className="rule grid gap-x-12 gap-y-8 pt-8 md:grid-cols-[1.4fr_1fr_1fr_1fr]" data-testid="voting-info">
            <div>
              {cur.ends_at && cur.status === 'open' && !expired
                ? <Countdown endsAt={cur.ends_at} skewMs={skewMs} onExpire={reload} />
                : (
                  <div>
                    <p className="label">Voting closes in</p>
                    <p className="mt-2 font-mono text-5xl font-bold tabular-nums text-bone-mute sm:text-7xl" data-testid="countdown" data-text="00:00:00">00:00:00</p>
                    <p className="mt-3 text-sm text-bone-dim" role="status">
                      {cur.status === 'scheduled' ? 'This matchup has not opened yet.' : cur.voting_paused ? 'Voting is paused by the organizers.' : 'Voting has closed. Tallying the final result…'}
                    </p>
                  </div>
                )}
            </div>
            <div><p className="label">Total votes</p><p className="mt-2 font-mono text-3xl font-bold" data-testid="total-votes">{cur.total_votes.toLocaleString('en-US')}</p></div>
            <div><p className="label">Voting deadline</p><p className="mt-2 font-mono text-lg font-bold leading-snug">{cur.ends_at ? formatEt(cur.ends_at) : '—'}</p><p className="label mt-1 normal-case tracking-normal">Midnight, Eastern Time</p></div>
            <div><p className="label">Status</p><p className="mt-2 font-mono text-lg font-bold uppercase">{status.text}</p></div>
          </div>
        </Section>
      )}

      {data?.previous && <Previous view={data.previous} />}
      <AuthDialog open={authOpen} onClose={closeAuth} reason="Sign in with your email to cast your vote. You’ll only ever get one per matchup." />
    </>
  );
}

function Previous({ view }: { view: MatchupView }) {
  const winnerIsA = view.winner_song_id === view.song_a.id;
  const w = winnerIsA ? view.song_a : view.song_b;
  const l = winnerIsA ? view.song_b : view.song_a;
  const s = splitPercent(view.results?.votes_a ?? 0, view.results?.votes_b ?? 0);
  const wp = winnerIsA ? s.a : s.b;
  return (
    <Section className="pt-14">
      <div className="rule pt-6">
        <p className="label">Last result · Day {view.day_number}</p>
        <p className="mt-2 text-lg">
          <strong className="text-white">{w.title}</strong> <span className="text-bone-dim">advanced over</span> {l.title}
          {s.hasVotes ? <span className="font-mono text-bone-dim"> · {wp}% – {100 - wp}%</span> : <span className="text-bone-dim"> · no votes cast</span>}
          {view.decided_by_tiebreak && <span className="label ml-3">tiebreak</span>}
        </p>
      </div>
    </Section>
  );
}
