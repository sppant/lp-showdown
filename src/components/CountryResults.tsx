import { useState } from 'react';
import { Globe2 } from 'lucide-react';
import { getMatchupCountries } from '@/lib/api';
import { countryName, flag } from '@/lib/geo';
import { describeError } from '@/lib/errors';
import { splitPercent } from '@/lib/percent';
import type { HallEntry, MatchupCountries } from '@/lib/types';

/** "How the world voted": loads on demand, so the archive page stays light. */
export function CountryResults({ entry }: { entry: HallEntry }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<{ data?: MatchupCountries; error?: unknown; loading: boolean }>({ loading: false });

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && !state.data && !state.loading) {
      setState({ loading: true });
      try { setState({ data: await getMatchupCountries(entry.id), loading: false }); }
      catch (error) { setState({ error, loading: false }); }
    }
  }

  const d = state.data;
  const rows = d?.countries ?? [];
  const carried = rows.filter((r) => r.winner_votes > r.loser_votes).length;
  return (
    <div className="md:col-span-3">
      <button type="button" onClick={toggle} aria-expanded={open} className="label inline-flex items-center gap-2 hover:text-bone">
        <Globe2 size={14} />{open ? 'Hide' : 'How the world voted'}
      </button>
      {open && (
        <div className="mt-4 max-w-3xl" data-testid="country-results">
          {state.loading ? <p role="status" className="label">Counting countries…</p>
            : state.error ? <p role="alert" className="text-sm text-blood-bright">{describeError(state.error)}</p>
            : !d?.available ? <p className="text-sm text-bone-mute">Country results appear once the matchup is decided.</p>
            : rows.length === 0 ? <p className="text-sm text-bone-mute">Not enough votes from any single country to show a breakdown (at least {d.min_votes} per country are needed).</p>
            : (
              <>
                <p className="text-sm text-bone-dim">
                  <strong className="text-white">{entry.winner.title}</strong> won in <strong className="text-white">{carried} of {rows.length}</strong> {rows.length === 1 ? 'country' : 'countries'}
                  {carried < rows.length && <> · <strong className="text-white">{entry.loser.title}</strong> took {rows.filter((r) => r.loser_votes > r.winner_votes).length}</>}.
                </p>
                <ul className="mt-4 space-y-3">
                  {rows.map((r) => {
                    const s = splitPercent(r.winner_votes, r.loser_votes);
                    return (
                      <li key={r.country} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
                        <span className="text-sm font-semibold"><span aria-hidden className="mr-2 text-lg leading-none">{flag(r.country)}</span>{countryName(r.country)}</span>
                        <span className="font-mono text-xs text-bone-dim">{s.a}% – {s.b}% · {(r.winner_votes + r.loser_votes).toLocaleString('en-US')} votes</span>
                        <span className="col-span-2 flex h-2 bg-white/10" aria-hidden>
                          <span className="bg-blood" style={{ width: `${s.a}%` }} /><span className="bg-white/45" style={{ width: `${s.b}%` }} />
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <p className="label mt-4 text-bone-mute"><span className="mr-1 inline-block h-2 w-2 bg-blood align-middle" /> {entry.winner.title} <span className="mx-2" /> <span className="mr-1 inline-block h-2 w-2 bg-white/45 align-middle" /> {entry.loser.title}</p>
                {d.other && d.other.winner_votes + d.other.loser_votes > 0 && (
                  <p className="mt-2 text-xs text-bone-mute">Other countries and unknown locations: {d.other.winner_votes + d.other.loser_votes} votes, pooled so small groups stay anonymous.</p>
                )}
              </>
            )}
        </div>
      )}
    </div>
  );
}
