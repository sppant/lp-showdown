import { useEffect, useMemo } from 'react';
import { getPulse } from '@/lib/api';
import { useAsync } from '@/lib/useAsync';
import { Card, DayChart, HourStrip, Kpi } from './AnalyticsPanel';

/** Public, aggregate-only community stats. Refreshes quietly so "online now" stays alive. */
export function PulsePanel() {
  const { data, reload } = useAsync(() => getPulse(14), []);
  useEffect(() => {
    const id = window.setInterval(reload, 30_000);
    return () => window.clearInterval(id);
  }, [reload]);
  const totals = useMemo(() => {
    const s = data?.series ?? [];
    const sum = (k: 'pageviews' | 'visitors' | 'votes' | 'listens') => s.reduce((a, x) => a + x[k], 0);
    return { fans: sum('visitors'), votes: sum('votes'), listens: sum('listens'), views: sum('pageviews') };
  }, [data]);

  if (!data || totals.views === 0) return null;
  return (
    <div data-testid="pulse" className="space-y-5">
      <div className="flex flex-wrap items-center gap-4">
        <h2 className="display text-4xl sm:text-5xl">Community pulse</h2>
        <span className="label inline-flex items-center gap-2 border border-white/15 px-2.5 py-1 text-bone" data-testid="pulse-online">
          <span className="relative flex h-2 w-2" aria-hidden><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blood-bright opacity-70" /><span className="relative inline-flex h-2 w-2 rounded-full bg-blood-bright" /></span>
          {data.online_now} {data.online_now === 1 ? 'fan' : 'fans'} here now
        </span>
      </div>
      <p className="max-w-2xl text-bone-dim">
        The last {data.days} days{data.countries_count > 0 && <>, with fans from <strong className="text-white">{data.countries_count} {data.countries_count === 1 ? 'country' : 'countries'}</strong></>}.
        Totals only: no cookies, no IP addresses, nothing tied to anyone.
      </p>
      <div className="grid gap-4 sm:grid-cols-3">
        <Kpi label="Fans (daily)" value={totals.fans} series={data.series.map((s) => s.visitors)} testId="pulse-fans" />
        <Kpi label="Votes cast" value={totals.votes} series={data.series.map((s) => s.votes)} testId="pulse-votes" />
        <Kpi label="Previews played" value={totals.listens} series={data.series.map((s) => s.listens)} testId="pulse-listens" />
      </div>
      <Card title="Every day so far" sub="Bars are pageviews, the red line is fans that day, a red cap marks days with votes.">
        <DayChart series={data.series} />
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="When fans show up"><HourStrip hours={data.hours} /></Card>
        <Card title="Most-played previews" sub="Songs people press Listen on">
          {data.previews.length ? (
            <ol className="space-y-2">
              {data.previews.map((p, i) => (
                <li key={p.title + p.album} className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate"><span className="mr-2 font-mono text-xs text-bone-mute">{String(i + 1).padStart(2, '0')}</span>{p.title} <span className="text-bone-mute">· {p.album}</span></span>
                  <span className="font-mono text-bone-dim">{p.n}</span>
                </li>
              ))}
            </ol>
          ) : <p className="text-sm text-bone-mute">No previews played yet.</p>}
        </Card>
      </div>
    </div>
  );
}
