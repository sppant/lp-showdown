// Time helpers. The tournament's day boundary is midnight in America/New_York. The authoritative deadline
// is computed in PostgreSQL (public.et_next_midnight) and sent to the client as `ends_at`; the helpers here
// only render it and mirror the same rule (tests cross-check both against each other).
export const TOURNAMENT_TZ = 'America/New_York';

const wall = new Intl.DateTimeFormat('en-US', {
  timeZone: TOURNAMENT_TZ, hourCycle: 'h23',
  year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
});

function wallParts(ms: number) {
  const o: Record<string, number> = {};
  for (const p of wall.formatToParts(new Date(ms))) if (p.type !== 'literal') o[p.type] = Number(p.value);
  return o as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

/** Offset of America/New_York from UTC at the instant `ms`, in ms (negative: behind UTC). */
function offsetAt(ms: number) {
  const p = wallParts(ms);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

/** UTC instant of 00:00 ET on the given calendar date (month is 1-based; overflow is normalised). */
function etMidnightUtc(year: number, month: number, day: number) {
  const norm = new Date(Date.UTC(year, month - 1, day));
  const guess = Date.UTC(norm.getUTCFullYear(), norm.getUTCMonth(), norm.getUTCDate());
  let utc = guess - offsetAt(guess);
  utc = guess - offsetAt(utc); // second pass settles the DST edge
  return utc;
}

export function etDayStart(ms: number): number {
  const p = wallParts(ms);
  return etMidnightUtc(p.year, p.month, p.day);
}

export function nextEtMidnight(ms: number): number {
  const p = wallParts(ms);
  return etMidnightUtc(p.year, p.month, p.day + 1);
}

export function formatCountdown(remainingMs: number): string {
  const total = Math.max(0, Math.floor(remainingMs / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

export function formatEt(iso: string | number | Date, opts: Intl.DateTimeFormatOptions = {}): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: TOURNAMENT_TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short', ...opts,
  }).format(new Date(iso));
}

export function formatEtDate(iso: string | number | Date): string {
  return formatEt(iso, { month: 'short', day: 'numeric', year: 'numeric', hour: undefined, minute: undefined, timeZoneName: undefined });
}

/** The ET calendar date on which a matchup ran (its start, which is always a moment inside that ET day). */
export function matchupDayLabel(startsAt: string): string {
  return formatEtDate(startsAt);
}
