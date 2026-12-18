import { describe, it, expect, beforeAll } from 'vitest';
import { TestDb } from './harness';

let t: TestDb;
beforeAll(async () => { t = await TestDb.create(); });
const next = async (iso: string) => new Date((await t.one(`select public.et_next_midnight($1::timestamptz) as x`, [iso])).x).toISOString();
const day = async (iso: string) => new Date((await t.one(`select public.et_day_start($1::timestamptz) as x`, [iso])).x).toISOString();

describe('midnight America/New_York (database)', () => {
  it('is 05:00Z in winter and 04:00Z in summer', async () => {
    expect(await next('2026-01-15T12:00:00Z')).toBe('2026-01-16T05:00:00.000Z');
    expect(await next('2026-07-15T12:00:00Z')).toBe('2026-07-16T04:00:00.000Z');
  });
  it('treats 23:59:59 ET and 00:00:00 ET as different days', async () => {
    expect(await next('2026-07-16T03:59:59Z')).toBe('2026-07-16T04:00:00.000Z');
    expect(await next('2026-07-16T04:00:00Z')).toBe('2026-07-17T04:00:00.000Z');
  });
  it('handles spring forward (23-hour day, 2026-03-08)', async () => {
    expect(await day('2026-03-08T12:00:00Z')).toBe('2026-03-08T05:00:00.000Z'); // 00:00 EST
    expect(await next('2026-03-08T12:00:00Z')).toBe('2026-03-09T04:00:00.000Z'); // 00:00 EDT
  });
  it('handles fall back (25-hour day, 2026-11-01)', async () => {
    expect(await day('2026-11-01T12:00:00Z')).toBe('2026-11-01T04:00:00.000Z'); // 00:00 EDT
    expect(await next('2026-11-01T12:00:00Z')).toBe('2026-11-02T05:00:00.000Z'); // 00:00 EST
  });
  it('schedules consecutive daily matchups across spring-forward with no gap or overlap', async () => {
    await t.reset();
    await t.songs(8);
    await t.init({ startAt: new Date(Date.now() + 400 * 86_400_000).toISOString() }); // not opened by init
    await t.q(`update public.tournaments set started_at = '2026-03-06T17:00:00Z'`);
    await t.tick('2026-03-06T17:00:00Z');
    const rows: any[] = [];
    for (let i = 0; i < 4; i++) {
      const m = await t.openMatchup();
      rows.push(m);
      await t.tick(new Date(new Date(m.ends_at).getTime() + 1000));
    }
    const iso = (d: any) => new Date(d).toISOString();
    expect(iso(rows[0].starts_at)).toBe('2026-03-06T17:00:00.000Z');
    expect(iso(rows[0].ends_at)).toBe('2026-03-07T05:00:00.000Z');
    expect(iso(rows[1].ends_at)).toBe('2026-03-08T05:00:00.000Z'); // 24 h
    expect(iso(rows[2].starts_at)).toBe('2026-03-08T05:00:00.000Z');
    expect(iso(rows[2].ends_at)).toBe('2026-03-09T04:00:00.000Z'); // 23 h: the DST day
    expect(iso(rows[3].starts_at)).toBe(iso(rows[2].ends_at));
  });
});
