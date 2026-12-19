import type { ReactNode } from 'react';
import { PageTitle, Section, ErrorState, EmptyState, ConfigNeeded } from '@/components/StateBlocks';
import { useAuth } from '@/lib/auth';
import { getAudience, getStats } from '@/lib/api';
import { CountryList } from '@/components/CountryList';
import { PulsePanel } from '@/components/PulsePanel';
import { ChampionBoardPanel } from '@/components/Champion';
import { albumStanding } from '@/lib/albums';
import { useAsync } from '@/lib/useAsync';
import { splitPercent } from '@/lib/percent';
import type { Highlight } from '@/lib/types';

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="border-t border-white/10 pt-4">
      <p className="label">{label}</p>
      <p className="display mt-2 text-6xl sm:text-7xl" data-testid={`stat-${label.toLowerCase().replace(/\s+/g, '-')}`}>{value}</p>
      {sub && <p className="label mt-2 text-bone-mute">{sub}</p>}
    </div>
  );
}

function Moment({ title, h }: { title: string; h: Highlight | null | undefined }) {
  if (!h) return <div className="border border-white/10 p-6"><p className="label">{title}</p><p className="mt-3 text-bone-dim">Not available until a matchup with votes is complete.</p></div>;
  const s = splitPercent(h.winner_votes, h.loser_votes);
  return (
    <div className="border border-white/10 p-6">
      <p className="label text-blood-bright">{title}</p>
      <p className="display mt-3 text-4xl sm:text-5xl">{h.winner.title}</p>
      <p className="mt-1 text-bone-dim">over {h.loser.title}</p>
      <p className="mt-4 font-mono text-lg font-bold">{h.winner_votes.toLocaleString('en-US')} – {h.loser_votes.toLocaleString('en-US')} <span className="text-bone-dim">({s.a}% – {s.b}%)</span></p>
      <p className="label mt-1">{h.stage} · margin {h.margin.toLocaleString('en-US')} {h.margin === 1 ? 'vote' : 'votes'}</p>
    </div>
  );
}

export default function Statistics() {
  const { configured } = useAuth();
  const { data, error, loading, reload } = useAsync(() => (configured ? getStats() : Promise.reject(new Error('NOT_CONFIGURED'))), [configured]);
  const audience = useAsync(() => (configured ? getAudience() : Promise.resolve(null)), [configured]).data;
  const albums = data?.albums ?? [];
  const standing = albumStanding(albums);
  const maxEntered = Math.max(1, ...albums.map((a) => a.entered));
  return (
    <>
      <PageTitle eyebrow="Straight from the database" title="Statistics" />
      <Section>
        {!configured ? <ConfigNeeded /> : loading ? <p role="status" className="label">Crunching…</p>
          : error ? <ErrorState error={error} onRetry={reload} />
          : !data?.tournament ? <EmptyState title="No data yet">Statistics appear once the tournament begins.</EmptyState>
          : (
            <div className="space-y-16">
              <div className="grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
                <Stat label="Total votes" value={(data.total_votes ?? 0).toLocaleString('en-US')} />
                <Stat label="Completed matchups" value={`${data.completed_matchups ?? 0}`} sub={`of ${data.tournament.total_matchups}`} />
                <Stat label="Participating songs" value={`${data.songs ?? 0}`} sub={`${data.songs_alive ?? 0} still alive`} />
                <Stat label="Stage" value={<span className="text-4xl sm:text-5xl">{data.stage}</span>} />
              </div>

              <PulsePanel />

              {data.champion && (
                <div className="border border-blood/60 p-8">
                  <p className="label text-blood-bright">★ Current champion</p>
                  <p className="display mt-2 text-6xl sm:text-7xl">{data.champion.title}</p>
                  <p className="label mt-3">{data.champion.album} · {data.champion.release_year}</p>
                </div>
              )}

              <div className="grid gap-6 md:grid-cols-2">
                <Moment title="Closest matchup" h={data.closest} />
                <Moment title="Biggest victory" h={data.biggest_victory} />
              </div>

              {audience && audience.countries.length > 0 && (
                <div data-testid="audience">
                  <h2 className="display text-4xl sm:text-5xl">Around the world</h2>
                  <p className="mt-2 max-w-xl text-bone-dim">
                    Votes so far have come from <strong className="text-white">{audience.countries.length} {audience.countries.length === 1 ? 'country' : 'countries'}</strong>.
                    Only totals are shown: where a vote came from is never linked to who cast it.
                  </p>
                  <div className="mt-6 max-w-2xl">
                    <CountryList rows={audience.countries.map((c) => ({ country: c.country, value: c.votes }))} unit="votes" limit={10} testId="audience-countries" />
                  </div>
                </div>
              )}

              <ChampionBoardPanel />

              <div>
                <h2 className="display text-4xl sm:text-5xl">Album survival</h2>
                <p className="mt-2 max-w-xl text-bone-dim">
                  {standing.leaders.length === 0
                    ? 'Nobody has been eliminated yet, so every song is still alive. Standings appear after the first result.'
                    : !standing.tied
                      ? <>Most songs still alive: <strong className="text-white">{standing.leaders[0].album}</strong> with {standing.top}.</>
                      : standing.leaders.length <= 3
                        ? <>Tied for the most songs still alive ({standing.top} each): {standing.leaders.map((a, i) => (
                            <span key={a.album}>{i > 0 && (i === standing.leaders.length - 1 ? ' and ' : ', ')}<strong className="text-white">{a.album}</strong></span>
                          ))}.</>
                        : <>{standing.leaders.length} albums are tied for the most songs still alive ({standing.top} each).</>}
                  {' '}<span className="text-bone-mute">Ties are not broken: albums with the same count share the lead.</span>
                </p>
                <ul className="mt-6 space-y-4" data-testid="album-bars">
                  {standing.sorted.map((a) => (
                    <li key={a.album}>
                      <div className="flex items-baseline justify-between gap-4">
                        <span className="font-semibold">{a.album} <span className="text-bone-mute">· {a.release_year}</span>
                          {standing.leaders.includes(a) && <span data-testid="album-lead" className="label ml-3 border border-white/25 px-1.5 py-0.5 text-bone">{standing.tied ? 'Tied lead' : 'Leads'}</span>}</span>
                        <span className="font-mono text-sm text-bone-dim">{a.alive} / {a.entered} alive · {a.wins} {a.wins === 1 ? 'win' : 'wins'}</span>
                      </div>
                      <div className="mt-2 h-3 bg-white/10" style={{ width: `${(a.entered / maxEntered) * 100}%` }} aria-hidden>
                        <div className="h-full bg-blood" style={{ width: `${(a.alive / Math.max(1, a.entered)) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
      </Section>
    </>
  );
}
