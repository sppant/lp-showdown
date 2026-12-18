import { countryName, flag } from '@/lib/geo';

export interface CountryRow { country: string; value: number; extra?: string }

/** Ranked countries with flag, name and a proportional bar. Pure presentation. */
export function CountryList({ rows, unit, limit = 12, testId = 'country-list' }: { rows: CountryRow[]; unit: string; limit?: number; testId?: string }) {
  const shown = rows.slice(0, limit);
  const total = rows.reduce((s, r) => s + r.value, 0) || 1;
  const max = Math.max(1, ...shown.map((r) => r.value));
  return (
    <ol className="space-y-2.5" data-testid={testId}>
      {shown.map((r, i) => (
        <li key={r.country} className="grid grid-cols-[1.75rem_1fr_auto] items-center gap-x-3 gap-y-1">
          <span className="font-mono text-xs text-bone-mute">{String(i + 1).padStart(2, '0')}</span>
          <span className="truncate text-sm font-semibold"><span aria-hidden className="mr-2 text-lg leading-none">{flag(r.country)}</span>{countryName(r.country)}
            {r.extra && <span className="ml-2 font-normal text-bone-mute">{r.extra}</span>}</span>
          <span className="font-mono text-sm tabular-nums text-bone-dim">{r.value.toLocaleString('en-US')} {unit} · {Math.round((r.value / total) * 100)}%</span>
          <span />
          <span className="col-span-2 block h-1.5 bg-white/10" aria-hidden>
            <span className="block h-full bg-blood" style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
        </li>
      ))}
      {rows.length > limit && <li className="label pt-1 text-bone-mute">+ {rows.length - limit} more {rows.length - limit === 1 ? 'country' : 'countries'}</li>}
    </ol>
  );
}
