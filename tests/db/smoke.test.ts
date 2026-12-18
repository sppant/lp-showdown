import { describe, it, expect } from 'vitest';
import { TestDb } from './harness';

describe('harness', () => {
  it('applies every migration to a real Postgres', async () => {
    const t = await TestDb.create();
    const r = await t.one<{ n: number }>(`select count(*)::int n from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public'`);
    expect(r.n).toBeGreaterThan(20);
    const tz = await t.one<{ x: string }>(`select public.et_next_midnight('2026-01-15T12:00:00Z')::text as x`);
    expect(tz.x).toContain('2026-01-16 05:00:00');
  });
});
