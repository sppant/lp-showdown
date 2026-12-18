import { useMemo, useState, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import { adminAnalytics } from '@/lib/api';
import { useAsync } from '@/lib/useAsync';
import { describeError } from '@/lib/errors';
import type { AnalyticsData } from '@/lib/types';
import { CountryList } from './CountryList';

const fmt = (n: number) => n.toLocaleString('en-US');
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

export function Card({ title, sub, children, className = '' }: { title: string; sub?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`border border-white/10 p-5 ${className}`}>
      <h3 className="label text-bone">{title}</h3>
      {sub && <p className="mt-1 text-xs text-bone-mute">{sub}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Sparkline({ values, className = '' }: { values: number[]; className?: string }) {
  const max = Math.max(1, ...values), w = 100, h = 28;
  const pts = values.map((v, i) => [values.length === 1 ? w / 2 : (i / (values.length - 1)) * w, h - 2 - (v / max) * (h - 4)]);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={`h-8 w-full ${className}`} aria-hidden>
      <path d={`${line} L${w} ${h} L0 ${h} Z`} fill="currentColor" opacity="0.14" />
      <path d={line} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Kpi({ label, value, series, testId }: { label: string; value: number; series: number[]; testId: string }) {
  return (
    <div className="border border-white/10 p-4">
      <p className="label">{label}</p>
      <p className="display mt-1 text-5xl" data-testid={testId}>{fmt(value)}</p>
      <Sparkline values={series} className="mt-2 text-blood-bright" />
    </div>
  );
}

/** Pageview bars with the daily-visitor line over them. */
export function DayChart({ series }: { series: AnalyticsData['series'] }) {
  const W = 640, H = 180, pad = { l: 36, r: 8, t: 10, b: 22 };
  const max = Math.max(4, ...series.map((s) => s.pageviews));
  const nice = Math.ceil(max / 4) * 4;
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const bw = iw / series.length;
  const y = (v: number) => pad.t + ih - (v / nice) * ih;
  const line = series.map((s, i) => `${i ? 'L' : 'M'}${(pad.l + bw * i + bw / 2).toFixed(1)} ${y(s.visitors).toFixed(1)}`).join(' ');
  const label = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
      aria-label={`Daily pageviews and visitors, ${series.length} days. ${fmt(series.reduce((a, s) => a + s.pageviews, 0))} pageviews in total.`}>
      {[0, 1, 2, 3, 4].map((g) => {
        const v = (nice / 4) * g;
        return <g key={g}><line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="#fff" strokeOpacity={g === 0 ? 0.25 : 0.07} />
          <text x={pad.l - 6} y={y(v) + 3} textAnchor="end" fontSize="9" fill="#6d6b68" fontFamily="monospace">{v}</text></g>;
      })}
      {series.map((s, i) => (
        <g key={s.day}>
          <rect x={pad.l + bw * i + bw * 0.14} width={bw * 0.72} y={y(s.pageviews)} height={Math.max(0, pad.t + ih - y(s.pageviews))} fill="#fff" fillOpacity="0.2">
            <title>{`${label(s.day)}: ${s.pageviews} pageviews · ${s.visitors} visitors · ${s.votes} votes · ${s.listens} listens`}</title>
          </rect>
          {s.votes > 0 && <rect x={pad.l + bw * i + bw * 0.14} width={bw * 0.72} y={y(s.pageviews)} height="2.5" fill="#e1251b" />}
        </g>
      ))}
      <path d={line} fill="none" stroke="#ff3b2f" strokeWidth="2" strokeLinejoin="round" />
      {series.map((s, i) => <circle key={s.day} cx={pad.l + bw * i + bw / 2} cy={y(s.visitors)} r="2.5" fill="#ff3b2f" />)}
      {series.map((s, i) => (i === 0 || i === series.length - 1 || (series.length > 10 && i % 5 === 0)) && (
        <text key={s.day} x={pad.l + bw * i + bw / 2} y={H - 6} textAnchor="middle" fontSize="9" fill="#6d6b68" fontFamily="monospace">{label(s.day)}</text>
      ))}
    </svg>
  );
}

/** 24 cells (midnight to midnight, Eastern), shaded by pageviews. */
export function HourStrip({ hours }: { hours: AnalyticsData['hours'] }) {
  const by = new Map(hours.map((h) => [h.hour, h.n]));
  const max = Math.max(1, ...hours.map((h) => h.n));
  const peak = hours.slice().sort((a, b) => b.n - a.n)[0];
  const lab = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'am' : 'pm'}`;
  return (
    <div>
      <div className="grid grid-cols-24 gap-[3px]" style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }} role="img"
        aria-label={peak ? `Busiest hour is ${lab(peak.hour)} Eastern.` : 'No traffic yet.'}>
        {Array.from({ length: 24 }, (_, h) => {
          const n = by.get(h) ?? 0;
          return <div key={h} title={`${lab(h)} ET: ${n} pageviews`} className="aspect-[1/2] rounded-[1px]"
            style={{ background: n ? `rgba(225,37,27,${0.15 + 0.85 * (n / max)})` : 'rgba(255,255,255,0.06)' }} />;
        })}
      </div>
      <div className="mt-1.5 flex justify-between font-mono text-[10px] text-bone-mute"><span>12am</span><span>6am</span><span>12pm</span><span>6pm</span><span>11pm</span></div>
      <p className="mt-2 text-xs text-bone-mute">{peak ? <>Busiest hour: <strong className="text-bone">{lab(peak.hour)} ET</strong> · all times Eastern</> : 'Times are US Eastern.'}</p>
    </div>
  );
}

function Split({ rows, empty = 'No data yet.', title = false }: { rows: { name: string; n: number }[]; empty?: string; title?: boolean }) {
  const total = rows.reduce((s, r) => s + r.n, 0);
  if (!total) return <p className="text-sm text-bone-mute">{empty}</p>;
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.name}>
          <div className="flex justify-between text-sm"><span className={`truncate ${title ? 'capitalize' : ''}`}>{r.name}</span><span className="font-mono text-bone-dim">{fmt(r.n)} · {pct(r.n, total)}%</span></div>
          <div className="mt-1 h-1.5 bg-white/10" aria-hidden><div className="h-full bg-white/60" style={{ width: `${pct(r.n, total)}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

function Funnel({ f }: { f: AnalyticsData['funnel'] }) {
  const steps = [
    { k: 'Visited', n: f.visited }, { k: 'Played a preview', n: f.listened },
    { k: 'Started sign-in', n: f.signin_started }, { k: 'Signed in', n: f.signed_in }, { k: 'Voted', n: f.voted },
  ];
  const top = Math.max(1, steps[0].n);
  return (
    <ol className="space-y-3" data-testid="funnel">
      {steps.map((s, i) => (
        <li key={s.k}>
          <div className="flex items-baseline justify-between text-sm">
            <span>{s.k}</span>
            <span className="font-mono text-bone-dim">{fmt(s.n)}{i > 0 && <span className="text-bone-mute"> · {pct(s.n, top)}% of visitors</span>}</span>
          </div>
          <div className="mt-1 h-2 bg-white/10" aria-hidden><div className="h-full bg-blood" style={{ width: `${Math.max(s.n ? 2 : 0, pct(s.n, top))}%`, opacity: 1 - i * 0.12 }} /></div>
        </li>
      ))}
    </ol>
  );
}

export function AnalyticsPanel() {
  const [days, setDays] = useState(14);
  const { data, error, loading, reload } = useAsync(() => adminAnalytics(days), [days]);
  const totals = useMemo(() => {
    const s = data?.series ?? [];
    const sum = (k: 'pageviews' | 'visitors' | 'votes' | 'listens') => s.reduce((a, x) => a + x[k], 0);
    return { pageviews: sum('pageviews'), visitors: sum('visitors'), votes: sum('votes'), listens: sum('listens') };
  }, [data]);

  return (
    <section className="space-y-5" aria-label="Analytics" data-testid="analytics">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <h2 className="display text-3xl">Analytics</h2>
          {data && (
            <span className="label inline-flex items-center gap-2 border border-white/15 px-2.5 py-1 text-bone" data-testid="online-now">
              <span className="relative flex h-2 w-2" aria-hidden><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blood-bright opacity-70" /><span className="relative inline-flex h-2 w-2 rounded-full bg-blood-bright" /></span>
              {data.online_now} online now
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {[7, 14, 30].map((d) => (
            <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}
              className={`label border px-3 py-1.5 transition-colors ${days === d ? 'border-blood bg-blood/15 text-bone' : 'border-white/15 hover:border-white/40'}`}>{d}d</button>
          ))}
          <button type="button" onClick={reload} aria-label="Refresh analytics" className="border border-white/15 p-2 hover:border-white/40"><RefreshCw size={14} className={loading ? 'animate-spin' : ''} /></button>
        </div>
      </div>

      {error ? <p role="alert" className="text-sm text-blood-bright">{describeError(error)}</p> : !data ? <p role="status" className="label">Loading analytics…</p> : (
        <>
          <p className="text-xs text-bone-mute">
            No cookies, no IP addresses stored. “Visitors” counts anonymous daily hashes, so someone returning on another day counts again. Country comes from the network edge, not from the page.
            {data.first_event_at ? ` Collecting since ${new Date(data.first_event_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}.` : ' Nothing collected yet.'}
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Pageviews" value={totals.pageviews} series={data.series.map((s) => s.pageviews)} testId="kpi-pageviews" />
            <Kpi label="Visitors" value={totals.visitors} series={data.series.map((s) => s.visitors)} testId="kpi-visitors" />
            <Kpi label="Votes" value={totals.votes} series={data.series.map((s) => s.votes)} testId="kpi-votes" />
            <Kpi label="Previews played" value={totals.listens} series={data.series.map((s) => s.listens)} testId="kpi-listens" />
          </div>

          <Card title={`Last ${data.days} days`} sub="Bars are pageviews, the red line is daily visitors, a red cap marks days with votes.">
            <DayChart series={data.series} />
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Where fans are" sub="Visitors by country">
              {data.countries.length ? <CountryList testId="admin-countries" unit="visitors" limit={10}
                rows={data.countries.map((c) => ({ country: c.country, value: c.visitors, extra: c.votes ? `${c.votes} ${c.votes === 1 ? 'vote' : 'votes'}` : undefined }))} />
                : <p className="text-sm text-bone-mute">No visits recorded yet.</p>}
            </Card>
            <div className="space-y-4">
              <Card title="Conversion funnel" sub="Distinct visitor-days at each step"><Funnel f={data.funnel} /></Card>
              <Card title="When they arrive"><HourStrip hours={data.hours} /></Card>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Card title="Devices"><Split title rows={data.devices} /></Card>
            <Card title="Browsers"><Split title rows={data.browsers} /></Card>
            <Card title="Traffic sources" sub="Sessions by referrer"><Split rows={data.referrers} empty="No sessions yet." /></Card>
            <Card title="Top pages"><Split rows={data.pages} /></Card>
          </div>

          <Card title="Most-played previews" sub="Songs people press Listen on">
            {data.previews.length ? (
              <ol className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
                {data.previews.map((p, i) => (
                  <li key={p.title + p.album} className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate"><span className="mr-2 font-mono text-xs text-bone-mute">{String(i + 1).padStart(2, '0')}</span>{p.title} <span className="text-bone-mute">· {p.album}</span></span>
                    <span className="font-mono text-bone-dim">{p.n}</span>
                  </li>
                ))}
              </ol>
            ) : <p className="text-sm text-bone-mute">No previews played yet.</p>}
          </Card>
        </>
      )}
    </section>
  );
}
