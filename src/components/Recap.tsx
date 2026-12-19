import { useEffect, useState } from 'react';
import { getMatchupCountries } from '@/lib/api';
import { countryName, flag } from '@/lib/geo';
import { splitPercent } from '@/lib/percent';
import { Modal } from './Modal';
import { ShareResultButton } from './ShareResult';
import type { ChampionBoard, MatchupCountries, MatchupView, PredictionStats } from '@/lib/types';

/** True when this fan took part in the last decided matchup (voted or guessed), i.e. the recap is about them. */
export function tookPart(previous: MatchupView | null, pred: PredictionStats | null): boolean {
  if (!previous || previous.status !== 'finalized' || !previous.winner_song_id) return false;
  return previous.my_vote !== null || !!pred?.last?.guess_song_id;
}

/** "Welcome back": yesterday's result, how you did, and one button to today. Shown once per result. */
export function RecapDialog({ open, onClose, previous, pred, champion }: {
  open: boolean; onClose: () => void; previous: MatchupView; pred: PredictionStats | null; champion: ChampionBoard | null;
}) {
  const [countries, setCountries] = useState<MatchupCountries | null>(null);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    Promise.resolve().then(() => getMatchupCountries(previous.id)).then((d) => alive && setCountries(d)).catch(() => undefined);
    return () => { alive = false; };
  }, [open, previous.id]);

  const aWon = previous.winner_song_id === previous.song_a.id;
  const w = aWon ? previous.song_a : previous.song_b;
  const l = aWon ? previous.song_b : previous.song_a;
  const s = splitPercent(previous.results?.votes_a ?? 0, previous.results?.votes_b ?? 0);
  const wp = aWon ? s.a : s.b;
  const voted = previous.my_vote ? (previous.my_vote === previous.song_a.id ? previous.song_a : previous.song_b) : null;
  const guess = pred?.last && pred.last.matchup_id === previous.id ? pred.last : null;
  const top = (countries?.countries ?? []).map((c) => ({ ...c, total: c.winner_votes + c.loser_votes })).sort((a, b) => b.total - a.total).slice(0, 3);
  const mine = champion?.my_pick;

  return (
    <Modal open={open} onClose={onClose} labelledBy="recap-title">
      <p className="label text-blood-bright">Day {previous.day_number} result</p>
      <h2 id="recap-title" className="display mt-2 text-balance text-4xl leading-none sm:text-5xl">{w.title}</h2>
      <p className="mt-2 text-bone-dim">
        advanced over <span className="text-bone">{l.title}</span>
        {s.hasVotes && <span className="font-mono"> · {wp}% – {100 - wp}%</span>}
        {previous.decided_by_tiebreak && <span className="label ml-2">tiebreak</span>}
      </p>

      <ul className="mt-5 space-y-2 border-t border-white/10 pt-4 text-sm" data-testid="recap-you">
        {voted && (
          <li>You voted for <strong className="text-white">{voted.title}</strong>:{' '}
            {voted.id === previous.winner_song_id ? 'you were with the crowd.' : 'the crowd went the other way.'}</li>
        )}
        {guess?.guess_song_id && (
          <li>Your guess was <strong className={guess.correct ? 'text-white' : 'text-bone-dim'}>{guess.correct ? 'right' : 'wrong'}</strong>
            {pred && pred.streak > 0 ? <> · <strong className="text-white">{pred.streak}</strong>-day streak</> : guess.correct ? null : ' · streak reset'}
            {guess.crowd_right_pct !== null && <span className="text-bone-mute"> · {guess.crowd_right_pct}% of guessers got it</span>}</li>
        )}
        {mine && !mine.is_champion && (
          <li>Your champion <strong className="text-white">{mine.song.title}</strong> {mine.alive ? 'is still alive.' : 'is out. Your pick is final.'}</li>
        )}
      </ul>

      {top.length > 0 && (
        <ul className="mt-4 space-y-1.5 border-t border-white/10 pt-4 text-sm" data-testid="recap-countries">
          <li className="label">Most votes came from</li>
          {top.map((c) => (
            <li key={c.country} className="flex justify-between gap-3"><span>{flag(c.country)} {countryName(c.country)}</span><span className="font-mono text-bone-dim">{c.total.toLocaleString('en-US')}</span></li>
          ))}
        </ul>
      )}

      <div className="mt-6 flex flex-wrap gap-2">
        <button type="button" onClick={onClose} autoFocus className="btn-red flex-1">Play today</button>
        <ShareResultButton matchup={previous} className="py-4" />
      </div>
    </Modal>
  );
}
