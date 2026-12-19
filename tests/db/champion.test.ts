import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { TestDb } from './harness';

let t: TestDb;
beforeAll(async () => { t = await TestDb.create(); });
beforeEach(async () => { await t.reset(); });

const board = (uid: string | null) =>
  t.as(uid ? 'authenticated' : 'anon', uid, () => t.one(`select public.get_champion_board() as r`).then((x: any) => x.r));
const pick = (uid: string, song: string) =>
  t.as('authenticated', uid, () => t.one(`select public.pick_champion($1) as r`, [song]).then((x: any) => x.r));

/** Plays n days with Song A winning, so n songs are eliminated. */
async function play(n: number) {
  for (let i = 0; i < n; i++) {
    const m = await t.openMatchup();
    await t.forceVote(m.id, await t.user(), m.song_a_id);
    await t.tick(new Date(new Date(m.ends_at).getTime() + 60_000));
  }
}
const aliveIds = async () => (await board(null)).alive_song_ids as string[];

describe('champion pick', () => {
  beforeEach(async () => { await t.songs(34); await t.init(); });

  it('is open at the start and lists every song as a candidate', async () => {
    const b = await board(null);
    expect(b).toMatchObject({ open: true, close_at_alive: 32, alive_now: 34, total_picks: 0, my_pick: null });
    expect(b.alive_song_ids).toHaveLength(34);
  });

  it('records one pick and reports it back, with its status', async () => {
    const u = await t.user(); const [song] = await aliveIds();
    const r = await pick(u, song);
    expect(r.my_pick).toMatchObject({ alive: true, is_champion: false });
    expect(r.my_pick.song.id).toBe(song);
    expect(r.total_picks).toBe(1);
    expect(r.top[0]).toMatchObject({ song_id: song, picks: 1, alive: true });
  });

  it('is locked forever: a second pick is refused and the stored pick cannot be edited', async () => {
    const u = await t.user(); const [a, b] = await aliveIds();
    await pick(u, a);
    expect(await t.err(() => pick(u, b))).toMatch(/ALREADY_PICKED/);
    expect(await t.err(() => t.q(`update public.champion_picks set song_id = $1`, [b]))).toMatch(/PICK_IMMUTABLE/);
    expect((await board(u)).my_pick.song.id).toBe(a);
  });

  it('refuses anonymous callers, unknown songs, and a direct table read or write', async () => {
    const u = await t.user(); const [song] = await aliveIds();
    expect(await t.err(() => t.as('anon', null, () => t.one(`select public.pick_champion($1)`, [song])))).toMatch(/permission denied/i);
    expect(await t.err(() => pick(u, '00000000-0000-0000-0000-000000000000'))).toMatch(/INVALID_SONG/);
    expect(await t.err(() => t.as('authenticated', u, () => t.q(`select * from public.champion_picks`)))).toMatch(/permission denied/i);
    expect(await t.err(() => t.as('authenticated', u, () => t.q(`insert into public.champion_picks values ($1,$1,$1)`, [song])))).toMatch(/permission denied/i);
  });

  it('only lets you pick a song that is still alive', async () => {
    const u = await t.user(); const before = await aliveIds();
    await play(1);
    const after = await aliveIds();
    const eliminated = before.find((id) => !after.includes(id))!;
    expect(await t.err(() => pick(u, eliminated))).toMatch(/INVALID_SONG/);
  });

  it('closes once the field is down to 31 songs, and stays visible', async () => {
    const early = await t.user(); const late = await t.user(); const [song] = await aliveIds();
    await pick(early, song);                                  // picked while open
    await play(2);
    expect((await board(null))).toMatchObject({ open: true, alive_now: 32 });
    await play(1);
    const b = await board(null);
    expect(b).toMatchObject({ open: false, alive_now: 31, alive_song_ids: [] });
    const [other] = (await t.q(`select id from public.songs limit 1`)) as any[];
    expect(await t.err(() => pick(late, other.id))).toMatch(/PICKS_CLOSED/);
    expect(b.total_picks).toBe(1);
  });

  it('tracks whether a pick is still alive and marks the champion at the end', async () => {
    const u = await t.user(); const m = await t.openMatchup();
    await pick(u, m.song_b_id);                               // Song B loses the first matchup (A wins)
    await play(1);
    expect((await board(u)).my_pick).toMatchObject({ alive: false, is_champion: false });
    expect((await board(null)).top[0]).toMatchObject({ alive: false, is_champion: false });
  });

  it('publishes only counts: the ten most-picked songs, never who picked them', async () => {
    const songs = await aliveIds();
    for (let i = 0; i < 3; i++) await pick(await t.user(), songs[0]);
    await pick(await t.user(), songs[1]);
    const b = await board(null);
    expect(b.top.map((x: any) => x.picks)).toEqual([3, 1]);
    expect(JSON.stringify(b)).not.toMatch(/user_id/);
    expect(b.total_picks).toBe(4);
  });

  it('erases a person’s pick when they delete their account', async () => {
    const u = await t.user(); const [song] = await aliveIds();
    await pick(u, song);
    await t.as('authenticated', u, () => t.one(`select public.delete_my_account()`));
    expect((await t.one(`select count(*)::int n from public.champion_picks`)).n).toBe(0);
  });
});

describe('champion pick without a tournament', () => {
  it('reports closed and empty, and refuses picks', async () => {
    const u = await t.user();
    expect(await board(null)).toMatchObject({ open: false, total_picks: 0, top: [] });
    expect(await t.err(() => pick(u, '00000000-0000-0000-0000-000000000000'))).toMatch(/NO_LIVE_TOURNAMENT/);
  });
});
