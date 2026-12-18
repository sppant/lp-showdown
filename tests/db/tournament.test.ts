import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { TestDb } from './harness';

let t: TestDb;
beforeAll(async () => { t = await TestDb.create(); });
beforeEach(async () => { await t.reset(); });

const bracketIds = async () => (await t.q(`select song_a_id a, song_b_id b from public.matchups where round_number = 1 order by matchup_number`));
const bracketSlugs = async () => (await t.q(`select a.slug a, b.slug b from public.matchups m join public.songs a on a.id = m.song_a_id left join public.songs b on b.id = m.song_b_id where m.round_number = 1 order by m.matchup_number`));

describe('initial bracket', () => {
  it('places every song of the real seed exactly once (84 eligible songs, no bonus/interludes)', async () => {
    const seed = JSON.parse(readFileSync(path.resolve(__dirname, '../../supabase/seed/songs.json'), 'utf8'));
    await t.db.exec(readFileSync(path.resolve(__dirname, '../../supabase/seed.sql'), 'utf8'));
    const expected = seed.filter((s: any) => !s.is_bonus_track && !s.is_interlude).length;
    expect(expected).toBe(84);
    await t.init();
    const rows = await bracketIds();
    const ids = rows.flatMap((r: any) => [r.a, r.b]).filter(Boolean);
    expect(ids).toHaveLength(expected);
    expect(new Set(ids).size).toBe(expected);
    expect((await t.one(`select song_count from public.tournaments`)).song_count).toBe(expected);
  });

  it('is deterministic for a seed and differs between seeds', async () => {
    await t.songs(16);
    await t.init({ seed: 'alpha' });
    const first = JSON.stringify(await bracketSlugs());
    await t.reset(); await t.songs(16);
    await t.init({ seed: 'alpha' });
    expect(JSON.stringify(await bracketSlugs())).toBe(first);
    await t.reset(); await t.songs(16);
    await t.init({ seed: 'beta' });
    expect(JSON.stringify(await bracketSlugs())).not.toBe(first);
  });

  it('can include or exclude bonus tracks and interludes before initialization', async () => {
    await t.db.exec(readFileSync(path.resolve(__dirname, '../../supabase/seed.sql'), 'utf8'));
    const count = async (b: boolean, i: boolean) => {
      await t.q(`delete from public.tournaments`);
      await t.init({ bonus: b, interludes: i });
      return (await t.one(`select song_count from public.tournaments`)).song_count;
    };
    expect(await count(false, false)).toBe(84);
    expect(await count(true, false)).toBe(87);
    expect(await count(false, true)).toBe(97);
    expect(await count(true, true)).toBe(100);
  });

  it('refuses a second live tournament and a bracket with fewer than two songs', async () => {
    await t.songs(1);
    expect(await t.err(() => t.init())).toMatch(/NOT_ENOUGH_SONGS/);
    await t.songs(0); await t.q(`insert into public.songs (slug,title,album,album_order,release_year,track_number) values ('x','X','A',1,2000,99)`);
    await t.init();
    expect(await t.err(() => t.init())).toMatch(/TOURNAMENT_EXISTS/);
  });

  it('handles an odd bracket with a bye (5 songs → 2 matchups + 1 bye)', async () => {
    await t.songs(5);
    await t.init();
    const rows = await t.q(`select status, song_b_id from public.matchups where round_number = 1 order by matchup_number`);
    expect(rows.map((r: any) => r.status)).toEqual(['open', 'scheduled', 'bye']);
    expect(rows[2].song_b_id).toBeNull();
  });
});

describe('progression', () => {
  it('advances the winner and eliminates the loser', async () => {
    await t.songs(4);
    await t.init();
    const m = await t.openMatchup();
    const voter = await t.user();
    await t.forceVote(m.id, voter, m.song_b_id);
    await t.tick(new Date(new Date(m.ends_at).getTime() + 1000));
    const done = await t.one(`select * from public.matchups where id = $1`, [m.id]);
    expect(done).toMatchObject({ status: 'finalized', winner_song_id: m.song_b_id, loser_song_id: m.song_a_id, final_votes_a: 0, final_votes_b: 1, decided_by_tiebreak: false });
    // finish round 1, then check the winner is in round 2 and the loser is not
    await t.tick(new Date(new Date((await t.openMatchup()).ends_at).getTime() + 1000));
    const r2 = await t.q(`select song_a_id a, song_b_id b from public.matchups where round_number = 2`);
    const inR2 = r2.flatMap((r: any) => [r.a, r.b]);
    expect(inR2).toContain(m.song_b_id);
    expect(inR2).not.toContain(m.song_a_id);
  });

  it('gives ties (including 0–0) to the first-placed song and flags the tiebreak', async () => {
    await t.songs(2);
    await t.init();
    const m = await t.openMatchup();
    await t.tick(new Date(new Date(m.ends_at).getTime() + 1000));
    expect(await t.one(`select winner_song_id, decided_by_tiebreak from public.matchups where id = $1`, [m.id]))
      .toMatchObject({ winner_song_id: m.song_a_id, decided_by_tiebreak: true });
  });

  it.each([2, 3, 4, 5, 7, 8, 11, 16, 21, 33])('produces exactly one champion for %i songs', async (n) => {
    await t.songs(n);
    await t.init();
    let flip = 0;
    await t.playToEnd(() => (flip++ % 3 === 0 ? 'a' : flip % 3 === 1 ? 'b' : 'tie'));

    const tour = await t.one(`select * from public.tournaments`);
    expect(tour.status).toBe('completed');
    expect(tour.champion_song_id).toBeTruthy();
    const real = await t.q(`select * from public.matchups where song_b_id is not null`);
    expect(real).toHaveLength(n - 1);
    expect(real.every((r: any) => r.status === 'finalized')).toBe(true);
    // every song except the champion was eliminated exactly once; the champion never
    const losers = real.map((r: any) => r.loser_song_id);
    expect(new Set(losers).size).toBe(n - 1);
    expect(losers).not.toContain(tour.champion_song_id);
    // no song appears twice in the same round
    const dup = await t.q(`select round_number from (
        select round_number, song_a_id s from public.matchups union all
        select round_number, song_b_id from public.matchups where song_b_id is not null) x
      group by round_number, s having count(*) > 1`);
    expect(dup).toHaveLength(0);
    // one matchup per day: starts are strictly increasing and never overlap
    const days = await t.q(`select starts_at, ends_at from public.matchups where song_b_id is not null order by round_number, matchup_number`);
    for (let i = 1; i < days.length; i++) expect(new Date(days[i].starts_at).getTime()).toBeGreaterThanOrEqual(new Date(days[i - 1].ends_at).getTime());
  });

  it('plays the full 84-song catalogue to a single champion over 83 days', async () => {
    await t.db.exec(readFileSync(path.resolve(__dirname, '../../supabase/seed.sql'), 'utf8'));
    await t.init();
    await t.playToEnd();
    expect((await t.one(`select count(*)::int n from public.matchups where status = 'finalized'`)).n).toBe(83);
    expect((await t.one(`select status from public.tournaments`)).status).toBe('completed');
  });
});

describe('idempotency and recovery', () => {
  it('finalizing twice never eliminates twice or duplicates matchups', async () => {
    await t.songs(8);
    await t.init();
    const m = await t.openMatchup();
    const at = new Date(new Date(m.ends_at).getTime() + 1000);
    const first = await t.tick(at);
    const snapshot = await t.q(`select id, status, winner_song_id, loser_song_id, finalized_at from public.matchups order by round_number, matchup_number`);
    const second = await t.tick(at);
    const third = await t.tick(at);
    expect(first.finalized).toBe(1);
    expect(second.finalized).toBe(0);
    expect(third.finalized).toBe(0);
    expect(await t.q(`select id, status, winner_song_id, loser_song_id, finalized_at from public.matchups order by round_number, matchup_number`)).toEqual(snapshot);
    expect((await t.one(`select count(*)::int n from public.matchups where status = 'open'`)).n).toBe(1);
    expect((await t.one(`select public._finalize_matchup($1, now(), now()) as r`, [m.id])).r).toBe(false);
  });

  it('survives a scheduler outage: an overdue matchup is finalized late and the next one still gets a full day', async () => {
    await t.songs(8);
    await t.init();
    const m = await t.openMatchup();
    const lateBy3Days = new Date(new Date(m.ends_at).getTime() + 3 * 86_400_000 + 3600_000);
    const res = await t.tick(lateBy3Days);
    expect(res.finalized).toBe(1);
    const done = await t.one(`select status from public.matchups where id = $1`, [m.id]);
    expect(done.status).toBe('finalized');
    const next = await t.openMatchup();
    expect(next.id).not.toBe(m.id);
    const q = await t.one(`select public.et_day_start($1::timestamptz) as s, public.et_next_midnight($1::timestamptz) as e`, [lateBy3Days.toISOString()]);
    expect(new Date(next.starts_at).toISOString()).toBe(new Date(q.s).toISOString());
    expect(new Date(next.ends_at).toISOString()).toBe(new Date(q.e).toISOString());
    // a second run is a no-op
    expect((await t.tick(lateBy3Days)).finalized).toBe(0);
  });

  it('a slightly late run keeps the schedule aligned to midnight ET', async () => {
    await t.songs(8);
    await t.init();
    const m = await t.openMatchup();
    await t.tick(new Date(new Date(m.ends_at).getTime() + 90_000));
    const next = await t.openMatchup();
    expect(new Date(next.starts_at).toISOString()).toBe(new Date(m.ends_at).toISOString());
  });

  it('does not touch a paused tournament, and resume grants a fresh window', async () => {
    await t.songs(4);
    await t.init();
    const admin = await t.makeAdmin();
    const m = await t.openMatchup();
    await t.as('authenticated', admin, () => t.q(`select public.admin_set_paused(true)`));
    const late = new Date(new Date(m.ends_at).getTime() + 5 * 86_400_000);
    expect((await t.tick(late)).finalized).toBe(0);
    expect((await t.one(`select status from public.matchups where id = $1`, [m.id])).status).toBe('open');
    await t.q(`update public.matchups set starts_at = now() - interval '2 days', ends_at = now() - interval '1 hour' where id = $1`, [m.id]);
    await t.as('authenticated', admin, () => t.q(`select public.admin_set_paused(false)`));
    const after = await t.one(`select status, ends_at > now() as future from public.matchups where id = $1`, [m.id]);
    expect(after).toMatchObject({ status: 'open', future: true });
  });

  it('starts a tournament scheduled for the future only when its time arrives', async () => {
    await t.songs(4);
    const start = new Date(Date.now() + 2 * 86_400_000);
    await t.init({ startAt: start.toISOString() });
    expect(await t.openMatchup()).toBeUndefined();
    await t.tick(new Date(start.getTime() - 1000));
    expect(await t.openMatchup()).toBeUndefined();
    await t.tick(new Date(start.getTime() + 1000));
    expect(await t.openMatchup()).toBeDefined();
  });

  it('refuses to modify finalized matchups, even for the superuser', async () => {
    await t.songs(4);
    await t.init();
    const m = await t.openMatchup();
    await t.tick(new Date(new Date(m.ends_at).getTime() + 1000));
    expect(await t.err(() => t.q(`update public.matchups set winner_song_id = loser_song_id where id = $1`, [m.id]))).toMatch(/MATCHUP_IMMUTABLE/);
  });
});

describe('stats and read models', () => {
  it('derives stats from real data', async () => {
    await t.songs(4);
    await t.init();
    const [u1, u2, u3] = [await t.user(), await t.user(), await t.user()];
    const m = await t.openMatchup();
    for (const [u, s] of [[u1, m.song_a_id], [u2, m.song_a_id], [u3, m.song_b_id]] as const)
      await t.as('authenticated', u, () => t.q(`select public.cast_vote($1,$2)`, [m.id, s]));
    await t.tick(new Date(new Date(m.ends_at).getTime() + 1000));
    const s = (await t.as('anon', null, () => t.one(`select public.get_stats() as s`))).s;
    expect(s).toMatchObject({ total_votes: 3, completed_matchups: 1, songs: 4, songs_alive: 3 });
    expect(s.closest).toMatchObject({ winner_votes: 2, loser_votes: 1, margin: 1 });
    expect(s.biggest_victory.total).toBe(3);
    expect(s.best_album.album).toBeTruthy();
  });

  it('handles a database with no tournament', async () => {
    const home = (await t.as('anon', null, () => t.one(`select public.get_home() as h`))).h;
    expect(home.tournament).toBeNull();
    expect((await t.one(`select public.get_stats() as s`)).s.tournament).toBeNull();
  });
});
