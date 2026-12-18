import { useMemo, useState } from 'react';
import { ArrowDownUp, Search } from 'lucide-react';
import { PageTitle, Section, ErrorState, EmptyState, ConfigNeeded, Champion } from '@/components/StateBlocks';
import { Artwork } from '@/components/Artwork';
import { CountryResults } from '@/components/CountryResults';
import { useAuth } from '@/lib/auth';
import { getHallOfFame } from '@/lib/api';
import { useAsync } from '@/lib/useAsync';
import { splitPercent } from '@/lib/percent';
import { formatEtDate } from '@/lib/time';
import type { HallEntry } from '@/lib/types';

function Entry({ e }: { e: HallEntry }) {
  const s = splitPercent(e.winner_votes, e.loser_votes);
  return (
    <li className="grid gap-x-8 gap-y-4 border-t border-white/10 py-6 md:grid-cols-[9rem_1fr_16rem] md:items-center" data-testid="hall-entry">
      <div>
        <p className="font-mono text-3xl font-bold text-blood">{String(e.day_number).padStart(2, '0')}</p>
        <p className="label mt-1">{formatEtDate(e.starts_at)}</p>
        <p className="label mt-0.5 text-bone-mute">{e.stage}</p>
      </div>
      <div className="flex items-center gap-4">
        <div className="w-16 shrink-0 sm:w-20"><Artwork song={e.winner} /></div>
        <div className="min-w-0">
          <p className="label text-blood-bright">Winner</p>
          <p className="display text-balance text-3xl sm:text-4xl">{e.winner.title}</p>
          <p className="mt-1.5 truncate text-sm text-bone-dim">defeated <span className="text-bone">{e.loser.title}</span> <span className="text-bone-mute">· {e.loser.album}</span></p>
        </div>
      </div>
      <div>
        <div className="flex items-baseline justify-between font-mono text-sm">
          <span className="font-bold text-white">{s.hasVotes ? `${s.a}%` : '—'}</span>
          <span className="text-bone-dim">{s.hasVotes ? `${s.b}%` : ''}</span>
        </div>
        <div className="mt-1.5 flex h-2 bg-white/10" aria-hidden><div className="bg-blood" style={{ width: `${s.hasVotes ? s.a : 0}%` }} /></div>
        <p className="label mt-2">{e.total_votes.toLocaleString('en-US')} votes{e.decided_by_tiebreak ? ' · tiebreak' : ''}</p>
      </div>
      {e.total_votes > 0 && <CountryResults entry={e} />}
    </li>
  );
}

export default function HallOfFame() {
  const { configured } = useAuth();
  const { data, error, loading, reload } = useAsync(() => (configured ? getHallOfFame() : Promise.reject(new Error('NOT_CONFIGURED'))), [configured]);
  const [q, setQ] = useState('');
  const [stage, setStage] = useState('all');
  const [newest, setNewest] = useState(false);

  const stages = useMemo(() => Array.from(new Set((data?.entries ?? []).map((e) => e.stage))), [data]);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let r = (data?.entries ?? []).filter((e) =>
      (stage === 'all' || e.stage === stage) &&
      (!needle || e.winner.title.toLowerCase().includes(needle) || e.loser.title.toLowerCase().includes(needle) || e.winner.album.toLowerCase().includes(needle) || e.loser.album.toLowerCase().includes(needle)));
    if (newest) r = [...r].reverse();
    return r;
  }, [data, q, stage, newest]);

  const champion = data?.tournament?.champion ?? null;
  return (
    <>
      <PageTitle eyebrow="Every verdict, on record" title="Hall of Fame">Completed matchups in the order they were decided. Winners advance. Losers are gone for good.</PageTitle>
      <Section>
        {!configured ? <ConfigNeeded /> : loading ? <p role="status" className="label">Loading the archive…</p>
          : error ? <ErrorState error={error} onRetry={reload} />
          : (
            <>
              {champion && <div className="mb-14"><Champion song={champion} /></div>}
              {data!.entries.length === 0 ? (
                <EmptyState title="No verdicts yet">The first result lands at midnight ET after the opening matchup closes.</EmptyState>
              ) : (
                <>
                  <div className="mb-4 flex flex-col gap-3 sm:flex-row">
                    <label className="relative flex-1">
                      <span className="sr-only">Search songs or albums</span>
                      <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-bone-mute" />
                      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a song or album" className="field pl-10" />
                    </label>
                    <label>
                      <span className="sr-only">Filter by stage</span>
                      <select value={stage} onChange={(e) => setStage(e.target.value)} className="field sm:w-52">
                        <option value="all">All stages</option>
                        {stages.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </label>
                    <button type="button" onClick={() => setNewest((v) => !v)} className="btn-ghost px-4 py-3 text-base"><ArrowDownUp size={16} />{newest ? 'Newest first' : 'Oldest first'}</button>
                  </div>
                  {rows.length === 0 ? <p className="py-10 text-bone-dim">No matchups match that search.</p> : <ol>{rows.map((e) => <Entry key={e.id} e={e} />)}</ol>}
                </>
              )}
            </>
          )}
      </Section>
    </>
  );
}
