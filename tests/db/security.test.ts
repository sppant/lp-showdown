import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { TestDb } from './harness';

let t: TestDb;
beforeAll(async () => { t = await TestDb.create(); });
beforeEach(async () => { await t.reset(); await t.songs(8); await t.init(); });

describe('privileges', () => {
  it('denies clients any direct write to tournament tables', async () => {
    const u = await t.user();
    for (const role of ['anon', 'authenticated'] as const) {
      for (const sql of [
        `insert into public.songs (slug,title,album,album_order,release_year,track_number) values ('h','h','h',1,2000,1)`,
        `update public.songs set title = 'pwned'`,
        `delete from public.matchups`,
        `update public.matchups set status = 'finalized'`,
        `update public.tournaments set status = 'completed'`,
        `insert into public.admins (user_id) values ('${u}')`,
        `select * from public.admins`,
        `select * from public.engine_state`,
      ]) {
        expect(await t.err(() => t.as(role, u, () => t.q(sql))), `${role}: ${sql}`).toMatch(/permission denied/i);
      }
    }
  });

  it('does not let clients read the pairs still to come', async () => {
    const u = await t.user();
    for (const role of ['anon', 'authenticated'] as const) {
      const rows = await t.as(role, u, () => t.q<{ status: string }>(`select status from public.matchups`));
      expect(rows.map((r) => r.status), role).toEqual(['open']);
    }
  });

  it('keeps engine internals and the scheduler entry point away from clients', async () => {
    const u = await t.user();
    const m = await t.openMatchup();
    for (const sql of [
      `select public._tick(now())`,
      `select public.run_tick()`,
      `select public._finalize_matchup('${m.id}', now(), now())`,
      `select public._initialize_tournament('x','y',false,false,null)`,
    ]) {
      expect(await t.err(() => t.as('authenticated', u, () => t.q(sql))), sql).toMatch(/permission denied/i);
    }
  });

  it('rejects every admin function for ordinary users', async () => {
    const u = await t.user();
    for (const sql of [
      `select public.admin_overview()`,
      `select public.admin_import_songs('[]'::jsonb)`,
      `select public.admin_initialize_tournament('x','y')`,
      `select public.admin_set_paused(true)`,
      `select public.admin_run_finalization(true)`,
      `select public.admin_reset_tournament('RESET')`,
    ]) {
      expect(await t.err(() => t.as('authenticated', u, () => t.q(sql))), sql).toMatch(/NOT_AUTHORIZED/);
    }
    expect((await t.as('authenticated', u, () => t.one(`select public.is_admin() as a`))).a).toBe(false);
    expect((await t.one(`select count(*)::int n from public.tournaments`)).n).toBe(1);
  });
});

describe('administration', () => {
  it('lets an admin see live totals, force-close, pause, and reset', async () => {
    const admin = await t.makeAdmin();
    const [u1, u2] = [await t.user(), await t.user()];
    const m = await t.openMatchup();
    await t.as('authenticated', u1, () => t.q(`select public.cast_vote($1,$2)`, [m.id, m.song_a_id]));
    await t.as('authenticated', u2, () => t.q(`select public.cast_vote($1,$2)`, [m.id, m.song_a_id]));

    const ov = (await t.as('authenticated', admin, () => t.one(`select public.admin_overview() as o`))).o;
    expect(ov.live).toEqual({ votes_a: 2, votes_b: 0 });
    expect(ov.current.id).toBe(m.id);
    expect(ov.songs_total).toBe(8);

    const forced = (await t.as('authenticated', admin, () => t.one(`select public.admin_run_finalization(true) as r`))).r;
    expect(forced.finalized).toBe(1);
    const done = await t.one(`select * from public.matchups where id = $1`, [m.id]);
    expect(done).toMatchObject({ status: 'finalized', winner_song_id: m.song_a_id, final_votes_a: 2 });
    // forcing again closes the *next* matchup, never the same one twice
    const next = await t.openMatchup();
    expect(next.id).not.toBe(m.id);

    expect(await t.err(() => t.as('authenticated', admin, () => t.q(`select public.admin_reset_tournament('nope')`)))).toMatch(/CONFIRMATION_REQUIRED/);
    await t.as('authenticated', admin, () => t.q(`select public.admin_reset_tournament('RESET')`));
    expect((await t.one(`select count(*)::int n from public.tournaments`)).n).toBe(0);
    expect((await t.one(`select count(*)::int n from public.votes`)).n).toBe(0);
  });

  it('imports and updates songs, then initializes a tournament', async () => {
    const admin = await t.makeAdmin();
    await t.q(`delete from public.tournaments`);
    const n = (await t.as('authenticated', admin, () => t.one(
      `select public.admin_import_songs($1::jsonb) as n`,
      [JSON.stringify([
        { slug: 'a', title: 'A', album: 'X', album_order: 1, release_year: 2001, track_number: 1 },
        { slug: 'b', title: 'B', album: 'X', album_order: 1, release_year: 2001, track_number: 2, is_bonus_track: true },
      ])]))).n;
    expect(n).toBe(2);
    await t.q(`delete from public.songs where slug like 's%'`);
    await t.as('authenticated', admin, () => t.q(`select public.admin_import_songs($1::jsonb)`,
      [JSON.stringify([{ slug: 'a', title: 'A (fixed)', album: 'X', album_order: 1, release_year: 2001, track_number: 1, artwork_url: 'https://example.com/a.jpg' }])]));
    expect(await t.one(`select title, artwork_url from public.songs where slug = 'a'`)).toEqual({ title: 'A (fixed)', artwork_url: 'https://example.com/a.jpg' });
    // only 1 non-bonus song → cannot start
    expect(await t.err(() => t.as('authenticated', admin, () => t.q(`select public.admin_initialize_tournament('T','s')`)))).toMatch(/NOT_ENOUGH_SONGS/);
    await t.as('authenticated', admin, () => t.q(`select public.admin_initialize_tournament('T','s', true)`));
    expect((await t.one(`select song_count from public.tournaments`)).song_count).toBe(2);
  });
});
