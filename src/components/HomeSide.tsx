import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getMatchupCountries, getPulse } from '@/lib/api';
import { countryName, flag } from '@/lib/geo';
import { splitPercent } from '@/lib/percent';
import type { MatchupCountries, MatchupView, PulseData } from '@/lib/types';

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
export function HomeSide({ cur, previous }: { cur: MatchupView | null; previous: MatchupView | null }) {
  const mine = cur?.my_vote ? (cur.my_vote === 'a' ? cur.song_a : cur.song_b) : null;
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
            <Link to="/hall-of-fame" className="label mt-3 inline-block hover:text-bone">All results →</Link>
          </Card>
        );
      })()}
    </aside>
  );
}
