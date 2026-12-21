import { PageTitle, Section, ErrorState, EmptyState, ConfigNeeded, Champion } from '@/components/StateBlocks';
import { useAuth } from '@/lib/auth';
import { getHallOfFame } from '@/lib/api';
import { useAsync } from '@/lib/useAsync';
import { splitPercent } from '@/lib/percent';
import { bracketTree, roundNames, type BracketNode } from '@/lib/bracket';
import type { HallEntry } from '@/lib/types';

/** Card width and the gap between round columns, in rem. */
const W = 13;
const G = 2;
const width = (round: number) => round * W + (round - 1) * G;

function Row({ title, pct, lost }: { title: string; pct: string; lost?: boolean }) {
  return (
    <div className={`flex h-8 items-center justify-between gap-2 border-l-2 px-2.5 text-sm ${lost ? 'border-t border-l-transparent border-t-white/10 text-bone-mute' : 'border-l-blood font-semibold text-bone'}`}>
      <p className="min-w-0 truncate" title={title}><span className="sr-only">{lost ? 'eliminated ' : 'Winner: '}</span>{lost ? <s>{title}</s> : title}</p>
      <span className="font-mono text-xs">{pct}</span>
    </div>
  );
}

function Card({ node }: { node: BracketNode }) {
  const box = 'shrink-0 border bg-ink-900';
  if (node.kind === 'next') {
    return (
      <div className={`${box} border-dashed border-white/20`} style={{ width: `${W}rem` }} data-testid="bracket-next">
        <Row title={node.song.title} pct="" />
        <p className="flex h-8 items-center border-t border-white/10 px-3 font-mono text-xs text-bone-mute"><span aria-hidden>?</span><span className="sr-only">next opponent not revealed</span></p>
      </div>
    );
  }
  const e = node.entry;
  const s = splitPercent(e.winner_votes, e.loser_votes);
  return (
    <div className={`${box} border-white/15`} style={{ width: `${W}rem` }} data-testid="bracket-result">
      <Row title={e.winner.title} pct={s.hasVotes ? `${s.a}%` : '—'} />
      <Row title={e.loser.title} pct={s.hasVotes ? `${s.b}%` : ''} lost />
    </div>
  );
}

/** A card with the matchups that fed it to its left. Its width depends only on its round, so rounds stay in columns. */
function Branch({ node }: { node: BracketNode }) {
  return (
    <div className="flex items-center" style={{ width: `${width(node.round)}rem` }}>
      {node.round > 1 && (
        <ul className="bk-kids" style={{ width: `${width(node.round) - W}rem` }}>
          {node.children.map((c) => (
            <li key={c.key}>
              <Branch node={c} />
              <span aria-hidden className="bk-line" />
            </li>
          ))}
        </ul>
      )}
      <Card node={node} />
    </div>
  );
}

function Tree({ entries, songCount, champion }: { entries: HallEntry[]; songCount: number; champion: boolean }) {
  const rounds = roundNames(songCount);
  return (
    <>
      <p className="label mb-3 lg:hidden">Swipe sideways for later rounds →</p>
      <div className="overflow-x-auto pb-4" role="region" aria-label="Tournament bracket" tabIndex={0}>
        <div style={{ width: `${width(rounds.length)}rem` }}>
          <ol className="mb-4 flex border-b border-white/10 pb-2" style={{ gap: `${G}rem` }}>
            {rounds.map((name, i) => <li key={i} className="label shrink-0" style={{ width: `${W}rem` }}>{name}</li>)}
          </ol>
          <ul className="space-y-3">
            {bracketTree(entries, champion).map((n) => <li key={n.key}><Branch node={n} /></li>)}
          </ul>
        </div>
      </div>
    </>
  );
}

export default function Bracket() {
  const { configured } = useAuth();
  const { data, error, loading, reload } = useAsync(() => (configured ? getHallOfFame() : Promise.reject(new Error('NOT_CONFIGURED'))), [configured]);
  const champion = data?.tournament?.champion ?? null;
  return (
    <>
      <PageTitle eyebrow="Who knocked out who" title="Bracket">Winners move right. Two paths only join once that matchup has been played, so upcoming opponents stay secret.</PageTitle>
      <Section>
        {!configured ? <ConfigNeeded /> : loading ? <p role="status" className="label">Loading the bracket…</p>
          : error ? <ErrorState error={error} onRetry={reload} />
          : (
            <>
              {champion && <div className="mb-14"><Champion song={champion} /></div>}
              {data!.entries.length === 0 ? (
                <EmptyState title="No eliminations yet">The first result lands at midnight ET after the opening matchup closes.</EmptyState>
              ) : <Tree entries={data!.entries} songCount={data!.tournament!.song_count} champion={!!champion} />}
            </>
          )}
      </Section>
    </>
  );
}
