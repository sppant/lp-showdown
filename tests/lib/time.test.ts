import { describe, it, expect, beforeAll } from 'vitest';
import { etDayStart, formatCountdown, nextEtMidnight, formatEt } from '@/lib/time';
import { TestDb } from '../db/harness';

const iso = (ms: number) => new Date(ms).toISOString();
const t = (s: string) => Date.parse(s);

describe('midnight America/New_York (client)', () => {
  it('uses -05:00 in winter and -04:00 in summer', () => {
    expect(iso(nextEtMidnight(t('2026-01-15T12:00:00Z')))).toBe('2026-01-16T05:00:00.000Z');
    expect(iso(nextEtMidnight(t('2026-07-15T12:00:00Z')))).toBe('2026-07-16T04:00:00.000Z');
  });
  it('rolls over exactly at midnight ET', () => {
    expect(iso(nextEtMidnight(t('2026-07-16T03:59:59Z')))).toBe('2026-07-16T04:00:00.000Z');
    expect(iso(nextEtMidnight(t('2026-07-16T04:00:00Z')))).toBe('2026-07-17T04:00:00.000Z');
  });
  it('handles the spring-forward (23 h) and fall-back (25 h) days', () => {
    expect(iso(etDayStart(t('2026-03-08T12:00:00Z')))).toBe('2026-03-08T05:00:00.000Z');
    expect(iso(nextEtMidnight(t('2026-03-08T12:00:00Z')))).toBe('2026-03-09T04:00:00.000Z');
    expect(nextEtMidnight(t('2026-03-08T12:00:00Z')) - etDayStart(t('2026-03-08T12:00:00Z'))).toBe(23 * 3600_000);
    expect(iso(etDayStart(t('2026-11-01T12:00:00Z')))).toBe('2026-11-01T04:00:00.000Z');
    expect(iso(nextEtMidnight(t('2026-11-01T12:00:00Z')))).toBe('2026-11-02T05:00:00.000Z');
    expect(nextEtMidnight(t('2026-11-01T12:00:00Z')) - etDayStart(t('2026-11-01T12:00:00Z'))).toBe(25 * 3600_000);
  });
  it('is independent of the device time zone (it only looks at the instant)', () => {
    const before = process.env.TZ;
    for (const tz of ['Asia/Tokyo', 'Pacific/Auckland', 'UTC']) {
      process.env.TZ = tz;
      expect(iso(nextEtMidnight(t('2026-06-01T03:00:00Z')))).toBe('2026-06-01T04:00:00.000Z');
    }
    process.env.TZ = before;
  });
});

describe('formatting', () => {
  it('formats HH:MM:SS and clamps at zero', () => {
    expect(formatCountdown(3_723_000)).toBe('01:02:03');
    expect(formatCountdown(86_399_999)).toBe('23:59:59');
    expect(formatCountdown(-5000)).toBe('00:00:00');
  });
  it('shows the deadline in Eastern Time with the correct abbreviation', () => {
    expect(formatEt('2026-12-19T05:00:00Z')).toMatch(/Dec 19, 12:00 AM EST/);
    expect(formatEt('2026-07-16T04:00:00Z')).toMatch(/Jul 16, 12:00 AM EDT/);
  });
});

describe('client countdown rule matches the backend deadline', () => {
  let db: TestDb;
  beforeAll(async () => { db = await TestDb.create(); });

  it('agrees with public.et_next_midnight / et_day_start across two years incl. every DST edge', async () => {
    // hourly samples around every spring/fall change + a coarse sweep of 2026–2027
    const samples: number[] = [];
    for (let ms = t('2026-01-01T00:00:00Z'); ms < t('2028-01-01T00:00:00Z'); ms += 7 * 3600_000 + 13 * 60_000) samples.push(ms);
    for (const edge of ['2026-03-08T07:00:00Z', '2026-11-01T06:00:00Z', '2027-03-14T07:00:00Z', '2027-11-07T06:00:00Z'])
      for (let h = -30; h <= 30; h++) samples.push(t(edge) + h * 3600_000);
    const rows = await db.q<{ ms: string; n: string; d: string }>(
      `select ms::text, (extract(epoch from public.et_next_midnight(to_timestamp(ms / 1000.0))) * 1000)::bigint::text n,
              (extract(epoch from public.et_day_start(to_timestamp(ms / 1000.0))) * 1000)::bigint::text d
         from unnest($1::bigint[]) as ms`, [samples]);
    expect(rows).toHaveLength(samples.length);
    for (const r of rows) {
      expect(nextEtMidnight(Number(r.ms)), `next @ ${iso(Number(r.ms))}`).toBe(Number(r.n));
      expect(etDayStart(Number(r.ms)), `start @ ${iso(Number(r.ms))}`).toBe(Number(r.d));
    }
  }, 120_000);
});
