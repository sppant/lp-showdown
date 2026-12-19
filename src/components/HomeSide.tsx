import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getMatchupCountries, getPulse } from '@/lib/api';
import { countryName, flag } from '@/lib/geo';
import { splitPercent } from '@/lib/percent';
import { describeError } from '@/lib/errors';
import { ChampionCard } from './Champion';
import { ShareResultButton } from './ShareResult';
import type { ChampionBoard, MatchupCountries, MatchupView, PredictionStats, PulseData } from '@/lib/types';

/** Small "fans here now" pill. Quiet on failure: it is decoration, never a blocker. */
export function OnlinePills() {
  const [p, setP] = useState<PulseData | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => { Promise.resolve().then(() => getPulse(1)).then((d) => alive && setP(d)).catch(() => undefined); };
    load();
    const id = window.setInterval(load, 30_000);
    return () => { alive = false; window.clearInterval(id); };
  }, []);
  if (!p || p.online_now < 1) return null;
  return (
    <span className="label inline-flex items-center gap-2 border border-white/15 px-2.5 py-1 text-bone" data-testid="online-pill">
      <span aria-hidden className="pulse-dot inline-block h-2 w-2 rounded-full bg-blood-bright" />
      {p.online_now} {p.online_now === 1 ? 'fan' : 'fans'} here now
      {p.countries_count > 1 && <span className="hidden text-bone-mute sm:inline">· {p.countries_count} countries</span>}
    </span>
  );
}

function Card({ title, children, testId }: { title: string; children: React.ReactNode; testId?: string }) {
  return (
    <section data-testid={testId} className="border border-white/10 bg-white/[0.02] p-4">
      <h2 className="label text-bone">{title}</h2>
      <div className="mt-3 text-sm">{children}</div>
    </section>
  );
}

/** Right-hand column: your pick, and yesterday's reveal with where the votes came from. */
export function HomeSide({ cur, previous, pred, champion, onPickChampion }: { cur: MatchupView | null; previous: MatchupView | null; pred: PredictionStats | null; champion: ChampionBoard | null; onPickChampion: () => void }) {
  // my_vote is the id of the song you picked, so match it against both songs.
  const mine = cur?.my_vote ? ([cur.song_a, cur.song_b].find((s) => s.id === cur.my_vote) ?? null) : null;
  const [countries, setCountries] = useState<MatchupCountries | null>(null);
  const prevId = previous?.id;
  useEffect(() => {
    if (!prevId) return;
    let alive = true;
    Promise.resolve().then(() => getMatchupCountries(prevId)).then((d) => alive && setCountries(d)).catch(() => undefined);
    return () => { alive = false; };
  }, [prevId]);

  const top = (countries?.countries ?? [])
    .map((c) => ({ ...c, total: c.winner_votes + c.loser_votes }))
    .sort((x, y) => y.total - x.total).slice(0, 3);

  return (
    <aside className="space-y-4" aria-label="Today at a glance">
      {cur && (
        <Card title="Your pick today" testId="side-pick">
          {mine ? <p><span className="text-bone-mute">Voted:</span> <strong className="text-white">{mine.title}</strong></p>
            : <p className="text-bone-dim">Not yet. Tap a song to vote; it takes one tap and no account.</p>}
        </Card>
      )}
      <GuessCard cur={cur} previous={previous} pred={pred} />
      <ChampionCard board={champion} onOpen={onPickChampion} />
      {previous && previous.winner_song_id && (() => {
        const aWon = previous.winner_song_id === previous.song_a.id;
        const w = aWon ? previous.song_a : previous.song_b;
        const l = aWon ? previous.song_b : previous.song_a;
        const s = splitPercent(previous.results?.votes_a ?? 0, previous.results?.votes_b ?? 0);
        const wp = aWon ? s.a : s.b;
        return (
          <Card title={`Day ${previous.day_number} reveal`} testId="side-reveal">
            <p className="display text-3xl leading-tight text-white sm:text-4xl">{w.title}</p>
            <p className="mt-1 text-bone-dim">advanced over <span className="text-bone">{l.title}</span>
              {s.hasVotes ? <span className="font-mono"> · {wp}% – {100 - wp}%</span> : <span> · no votes cast</span>}
              {previous.decided_by_tiebreak && <span className="label ml-2">tiebreak</span>}
            </p>
            {top.length > 0 && (
              <ul className="mt-3 space-y-1.5 border-t border-white/10 pt-3" data-testid="side-countries">
                <li className="label">Most votes from</li>
                {top.map((c) => (
                  <li key={c.country} className="flex justify-between gap-3"><span>{flag(c.country)} {countryName(c.country)}</span><span className="font-mono text-bone-dim">{c.total.toLocaleString('en-US')}</span></li>
                ))}
              </ul>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-3"><ShareResultButton matchup={previous} /><Link to="/hall-of-fame" className="label hover:text-bone">All results →</Link></div>
          </Card>
        );
      })()}
    </aside>
  );
}

/** Guess-the-winner: the strip shown above the songs while a guess is still possible. */
export function GuessStrip({ cur, pred, onGuess }: { cur: MatchupView; pred: PredictionStats | null; onGuess: (songId: string) => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canGuess = pred ? !!pred.current?.can_guess : cur.my_vote === null;
  const guessed = pred?.current?.guess_song_id ?? null;
  if (!cur.voting_open || cur.my_vote) return null;
  if (!canGuess && !guessed) return null;
  const pick = async (id: string) => {
    setBusy(id); setError(null);
    try { await onGuess(id); } catch (e) { setError(describeError(e)); } finally { setBusy(null); }
  };
  const gs = guessed ? (guessed === cur.song_a.id ? cur.song_a : cur.song_b) : null;
  return (
    <div data-testid="guess-strip" className="mb-4 border border-white/15 bg-white/[0.03] p-3 sm:mb-5 sm:p-4">
      {gs ? (
        <p className="text-sm"><span className="label text-blood-bright">Guess locked</span>{' '}
          <span className="text-bone-dim">You think the crowd picks</span> <strong className="text-white">{gs.title}</strong>
          <span className="text-bone-dim">. Now cast your own vote below.</span></p>
      ) : (
        <>
          <p className="label text-blood-bright">Guess the winner first <span className="text-bone-mute">· optional</span></p>
          <p className="mt-1 hidden text-sm text-bone-dim sm:block">Which song will the crowd pick today? Guess before you vote and build a streak.</p>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:mt-3">
            {[cur.song_a, cur.song_b].map((s) => (
              <button key={s.id} type="button" disabled={busy !== null} onClick={() => pick(s.id)}
                aria-label={`Guess ${s.title}`}
                className="border border-white/20 px-2 py-2 text-left text-xs font-semibold uppercase leading-tight tracking-wide transition-colors hover:border-blood hover:text-white disabled:opacity-60 sm:px-3 sm:text-sm">
                {busy === s.id ? 'Locking in…' : s.title}
              </button>
            ))}
          </div>
        </>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-blood-bright">{error}</p>}
    </div>
  );
}

function GuessCard({ cur, previous, pred }: { cur: MatchupView | null; previous: MatchupView | null; pred: PredictionStats | null }) {
  if (!cur && !previous) return null;
  const last = pred?.last ?? null;
  const song = (id: string | null) => (id && previous ? [previous.song_a, previous.song_b].find((s) => s.id === id)?.title : null);
  const guessedToday = pred?.current?.guess_song_id ? (cur && [cur.song_a, cur.song_b].find((s) => s.id === pred.current!.guess_song_id)?.title) : null;
  return (
    <Card title="Guess the winner" testId="side-guess">
      <p className="flex items-baseline gap-3">
        <span className="display text-4xl leading-none text-white" data-testid="guess-streak">{pred?.streak ?? 0}</span>
        <span className="text-bone-dim">day streak</span>
      </p>
      {pred && pred.played > 0 && (
        <p className="mt-1 text-bone-mute">Best {pred.best} · {pred.correct} of {pred.played} right</p>
      )}
      {guessedToday && <p className="mt-3">Today you guessed <strong className="text-white">{guessedToday}</strong>. See if you were right at midnight ET.</p>}
      {!guessedToday && pred?.current && !pred.current.can_guess && (
        <p className="mt-3 text-bone-dim">Guesses close once you vote. Guess first tomorrow to keep a streak going.</p>
      )}
      {!pred?.played && !guessedToday && pred?.current?.can_guess !== false && (
        <p className="mt-3 text-bone-dim">Pick the song you think the crowd will choose, before you vote. Right answers in a row build your streak.</p>
      )}
      {last && last.guess_song_id && (
        <p className="mt-3 border-t border-white/10 pt-3" data-testid="guess-last">
          <span className="label">Day {last.day_number}</span><br />
          You guessed {song(last.guess_song_id) ?? 'a song'}: <strong className={last.correct ? 'text-white' : 'text-bone-dim'}>{last.correct ? 'right' : 'wrong'}</strong>
          {last.crowd_right_pct !== null && <span className="text-bone-mute"> · {last.crowd_right_pct}% of guessers got it</span>}
        </p>
      )}
    </Card>
  );
}
