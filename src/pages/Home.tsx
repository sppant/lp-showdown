import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Gamepad2 } from 'lucide-react';
import { Section, ErrorState, EmptyState, ConfigNeeded, MatchupSkeleton, Champion } from '@/components/StateBlocks';
import { MatchupBoard } from '@/components/MatchupBoard';
import { GuessStrip, HomeSide, OnlinePills } from '@/components/HomeSide';
import { Countdown, useServerNow } from '@/components/Countdown';
import { useAuth } from '@/lib/auth';
import { castVote, getChampionBoard, getPredictionStats, makePrediction, pickChampion } from '@/lib/api';
import { ChampionDialog } from '@/components/Champion';
import { RecapDialog, tookPart } from '@/components/Recap';
import { useHome } from '@/lib/useHome';
import { formatEt } from '@/lib/time';
import type { ChampionBoard, HomeData, MatchupView, PredictionStats } from '@/lib/types';

function Chip({ label, value, live, testId, className = '' }: { label: React.ReactNode; value: string; live?: boolean; testId?: string; className?: string }) {
  return (
    <div className={`border-l-2 border-blood pl-2 sm:pl-3 ${className}`}>
      <p className="label">{label}</p>
      <p data-testid={testId} className="mt-0.5 flex items-center gap-2 font-mono text-sm font-bold uppercase leading-tight tracking-wide sm:text-xl sm:tracking-wider">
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
  const now = useServerNow(skewMs, 1000);
  const [pred, setPred] = useState<PredictionStats | null>(null);
  const [champ, setChamp] = useState<ChampionBoard | null>(null);
  const [champOpen, setChampOpen] = useState(false);
  const [recapClosed, setRecapClosed] = useState<string | null>(null);

  const cur = data?.current ?? null;
  const expired = !!cur?.ends_at && Date.parse(cur.ends_at) <= now;
  const status = data ? statusOf(data, cur, expired) : null;
  const t = data?.tournament ?? null;
  const champion = t?.status === 'completed' ? t.champion : null;

  // The guessing record exists only for someone who already has a (silent) account; it refreshes after each vote.
  const curId = data?.current?.id, myVote = data?.current?.my_vote ?? null;
  useEffect(() => {
    let alive = true;
    if (!auth.userId) { setPred(null); return; }
    Promise.resolve().then(() => getPredictionStats()).then((s) => alive && setPred(s)).catch(() => undefined);
    return () => { alive = false; };
  }, [auth.userId, curId, myVote]);

  // The champion board is public (anyone can see whether picks are open); it reloads when the account appears.
  useEffect(() => {
    let alive = true;
    Promise.resolve().then(() => getChampionBoard()).then((b) => alive && setChamp(b)).catch(() => undefined);
    return () => { alive = false; };
  }, [auth.userId]);

  async function choose(songId: string) {
    await auth.ensureSession();
    setChamp(await pickChampion(songId));
  }

  // Welcome-back recap: once per decided matchup, only for someone who voted or guessed in it.
  const prev = data?.previous ?? null;
  const showRecap = !!prev && !!auth.userId && recapClosed !== prev.id && auth.recapSeen !== prev.id && tookPart(prev, pred);
  function closeRecap() {
    if (!prev) return;
    setRecapClosed(prev.id);
    Promise.resolve().then(() => auth.markRecapSeen(prev.id)).catch(() => undefined);
  }

  async function guess(songId: string) {
    if (!cur) return;
    await auth.ensureSession();
    setPred(await makePrediction(cur.id, songId));
  }

  async function vote(songId: string) {
    if (!cur) return;
    await auth.ensureSession();   // creates the invisible voting account on the first tap; failures show as a vote error
    applyCurrent(await castVote(cur.id, songId));
  }

  return (
    <>
      <Section className="pb-4 pt-6 sm:pt-9">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="label text-blood-bright">Two songs. One choice. One winner. Every day.</p>
          <OnlinePills />
        </div>
        <h1 className="display mt-2 text-balance text-[clamp(2.1rem,5.2vw,4rem)]">
          Which song deserves to <span className="text-blood">survive?</span>
        </h1>

        {data && t && status && (
          <div className="mt-3 grid grid-cols-3 gap-x-3 sm:mt-4 sm:grid-cols-4 sm:gap-x-6" data-testid="hero-status">
            <Chip label={<>Day{cur?.stage && <span className="hidden sm:inline"> · {cur.stage}</span>}</>} value={cur ? `${cur.day_number} / ${t.total_matchups}` : `${t.completed_matchups} / ${t.total_matchups}`} />
            <Chip className="hidden sm:block" label="Songs left" value={champion ? '1' : String(Math.max(1, t.total_matchups + 1 - t.completed_matchups))} />
            <Chip label="Votes today" value={cur ? cur.total_votes.toLocaleString('en-US') : '—'} testId="total-votes" />
            <div className="border-l-2 border-blood pl-2 sm:pl-3" data-testid="voting-info">
              {cur && !champion && cur.ends_at && cur.status === 'open' && !expired
                ? <Countdown endsAt={cur.ends_at} skewMs={skewMs} onExpire={reload} label="Reveal in" compact />
                : (
                  <div>
                    <p className="label">{champion ? 'Stage' : 'Reveal in'}</p>
                    <p className="mt-1 font-mono text-xl font-bold tabular-nums text-bone-mute sm:text-3xl" data-testid="countdown" data-text="00:00:00">{champion ? 'Champion crowned' : '00:00:00'}</p>
                  </div>
                )}
              {cur && !champion && (
                <p className="label mt-1 normal-case tracking-normal text-bone-mute" role={status.open ? undefined : 'status'}>
                  {cur.status === 'scheduled' ? 'This matchup has not opened yet.' : cur.voting_paused ? 'Voting is paused by the organizers.'
                    : status.open ? <>Voting open<span className="hidden sm:inline"> · closes {cur.ends_at ? formatEt(cur.ends_at) : ''} (midnight ET)</span></> : 'Voting has closed. Tallying the final result…'}
                </p>
              )}
            </div>
          </div>
        )}

        <Link to="/play" data-testid="play-cta"
          className="btn-ghost mt-4 flex w-full items-center justify-center gap-3 border-blood/60 sm:inline-flex sm:w-auto">
          <Gamepad2 aria-hidden size={20} className="text-blood-bright" />
          <span>Play a game</span>
        </Link>
      </Section>

      <Section className="pb-10">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div>
            {!auth.configured ? <ConfigNeeded />
              : loading && !data ? <MatchupSkeleton />
              : error && !data ? <ErrorState error={error} onRetry={reload} />
              : !t ? <EmptyState title="The tournament hasn’t started">Check back soon. The first matchup will appear here.</EmptyState>
              : champion ? <Champion song={champion} />
              : !cur ? <EmptyState title="Next matchup loading">The next battle opens at midnight ET.</EmptyState>
              : <><GuessStrip cur={cur} pred={pred} onGuess={guess} /><MatchupBoard key={cur.id} view={cur} expired={expired} onVote={vote} /></>}
          </div>
          {data && t && <HomeSide cur={champion ? null : cur} previous={data.previous} pred={pred} champion={champ} onPickChampion={() => setChampOpen(true)} />}
        </div>
      </Section>

      {prev && <RecapDialog open={showRecap} onClose={closeRecap} previous={prev} pred={pred} champion={champ} />}
      <ChampionDialog open={champOpen} onClose={() => setChampOpen(false)} board={champ} onPick={choose} />
    </>
  );
}
