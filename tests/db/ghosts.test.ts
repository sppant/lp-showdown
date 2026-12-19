import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { TestDb } from './harness';

let t: TestDb;
beforeAll(async () => { t = await TestDb.create(); });
beforeEach(async () => { await t.reset(); await t.db.exec(`delete from public.game_ghosts; delete from public.game_scores; delete from public.game_runs`); });

const today = async () => (await t.one<{ d: string }>(`select to_char(public._game_day(), 'YYYY-MM-DD') as d`)).d;
const start = async (uid: string, member = 'mike') => { const d = await today(); return t.as('authenticated', uid, async () => (await t.one<{ r: string }>(`select public.start_game_run($1, $2) as r`, [member, d])).r); };
const aged = (run: string, ago: number) => t.q(`update public.game_runs set started_at = now() - ($2 || ' seconds')::interval where id = $1`, [run, String(ago)]);
/** A recording of a run of `secs` seconds: a sample every tenth of a second, running along at the game's speed. */
const ghost = (secs: number, air = 0) => {
  const out: number[] = [];
  for (let i = 0; i <= secs * 10; i++) { const s = i / 10; out.push(Math.round(s <= 40 ? 150 * s + 2.25 * s * s : 9600 + 330 * (s - 40)), 154, i % 7 === 0 ? air : 0); }
  return out;
};
const submit = (uid: string, run: string, score: number, secs: number, g: unknown = null) =>
  t.as('authenticated', uid, () => t.one(`select public.submit_game_score($1, $2, 0, $3, $4::jsonb) as r`, [run, score, secs, g === null ? null : JSON.stringify(g)]));
async function play(uid: string, score: number, secs: number, g: unknown = ghost(secs), member = 'mike') {
  const run = await start(uid, member); await aged(run, secs + 5); await submit(uid, run, score, secs, g); return run;
}
const getGhost = (uid: string | null, which: string) => t.as(uid ? 'authenticated' : 'anon', uid, () => t.one(`select public.get_game_ghost($1) as r`, [which]).then((x: any) => x.r));
const challenge = (uid: string | null, run: string) => t.as(uid ? 'authenticated' : 'anon', uid, () => t.one(`select public.get_game_challenge($1) as r`, [run]).then((x: any) => x.r));

describe('stage hop ghosts', () => {
  it('keeps the recording of a best run and serves it as the leader and as your own ghost', async () => {
    const [a, b] = [await t.user(), await t.user()];
    await play(a, 300, 60, ghost(60), 'brad'); await play(b, 500, 90, ghost(90), 'emily');
    const lead = await getGhost(null, 'leader');
    expect(lead).toMatchObject({ member: 'emily', score: 500, mine: false });
    expect(lead.samples).toHaveLength(3 * 901);
    const mine = await getGhost(a, 'mine');
    expect(mine).toMatchObject({ member: 'brad', score: 300, mine: true });
    expect((await getGhost(b, 'leader')).mine).toBe(true);
    expect(await getGhost(null, 'mine')).toBeNull();
  });

  it('shows only a nickname, member, score and recording: no account id or email', async () => {
    const a = await t.user(); await play(a, 200, 40);
    const r = await getGhost(a, 'leader');
    expect(Object.keys(r).sort()).toEqual(['member', 'mine', 'name', 'samples', 'score']);
    expect(r.name).toMatch(/^[A-Z][a-z]+[A-Z][a-z]+\d\d$/);
    expect(JSON.stringify({ ...r, samples: null })).not.toMatch(/@|[0-9a-f]{8}-[0-9a-f]{4}-/);
  });

  it('replaces the ghost only when a run beats your best, never with a worse one', async () => {
    const a = await t.user();
    await play(a, 300, 60); await play(a, 200, 50);
    expect((await getGhost(a, 'mine')).score).toBe(300);
    await play(a, 450, 80, ghost(80));
    const g = await getGhost(a, 'mine');
    expect(g.score).toBe(450); expect(g.samples).toHaveLength(3 * 801);
  });

  it('still counts the score when the recording is missing or wrong, and just has no ghost', async () => {
    const a = await t.user(), b = await t.user(), c = await t.user(), d = await t.user(), e = await t.user();
    await play(a, 100, 40, null);
    await play(b, 100, 40, [1, 2]);                                   // too short
    await play(c, 100, 40, [0, 154, 0, 10, 154, 'x']);                // not numbers
    await play(d, 100, 40, ghost(40).map((v, i) => (i % 3 === 0 ? v * 100 : v)));   // farther than the run could go
    await play(e, 100, 40, ghost(100));                               // more samples than the run's length
    for (const u of [a, b, c, d, e]) expect(await getGhost(u, 'mine')).toBeNull();
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.game_scores`)).n).toBe(5);
  });

  it('rejects recordings with samples out of order, out of range, or an air flag that is not 0 or 1', async () => {
    const [a, b, c] = [await t.user(), await t.user(), await t.user()];
    const g = ghost(40);
    const backwards = g.slice(); backwards[3 * 5] = 1; backwards[3 * 4] = 999;                // distance goes down
    await play(a, 100, 40, backwards);
    const high = g.slice(); high[1] = 5000;
    await play(b, 100, 40, high);
    const flag = g.slice(); flag[2] = 2;
    await play(c, 100, 40, flag);
    for (const u of [a, b, c]) expect(await getGhost(u, 'mine')).toBeNull();
  });

  it('opens a friend\'s best run from the run id in a link, and nothing else', async () => {
    const [a, b] = [await t.user(), await t.user()];
    const run = await play(a, 320, 70, ghost(70), 'colin');
    const c = await challenge(b, run);
    expect(c).toMatchObject({ member: 'colin', score: 320, mine: false });
    expect(await challenge(null, run)).toMatchObject({ score: 320 });
    expect((await challenge(a, run)).mine).toBe(true);
    expect(await challenge(b, '00000000-0000-4000-8000-000000000000')).toBeNull();
  });

  it('gives a challenge nothing for a run from an earlier day', async () => {
    const a = await t.user(); const run = await play(a, 320, 70);
    await t.q(`update public.game_runs set day = day - 1 where id = $1`, [run]);
    await t.q(`update public.game_ghosts set day = day - 1`);
    expect(await challenge(a, run)).toBeNull();
  });

  it('keeps a challenge link working after the friend improves, showing their newer best', async () => {
    const a = await t.user(); const run = await play(a, 200, 50);
    await play(a, 400, 80, ghost(80));
    expect((await challenge(null, run)).score).toBe(400);
  });

  it('deletes ghosts of old days when a new run starts, and with the account', async () => {
    const a = await t.user(), b = await t.user(); await play(a, 200, 40);
    await t.q(`update public.game_ghosts set day = day - 5`);
    await start(b);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.game_ghosts`)).n).toBe(0);
    await play(b, 150, 40);
    await t.q(`delete from auth.users where id = $1`, [b]);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.game_ghosts`)).n).toBe(0);
  });

  it('keeps the tables closed to clients, and the new functions open only to who should call them', async () => {
    const a = await t.user(); await play(a, 200, 40);
    await expect(t.as('authenticated', a, () => t.one(`select * from public.game_ghosts`))).rejects.toThrow();
    await expect(t.as('anon', null, () => t.one(`select public.submit_game_score(gen_random_uuid(), 1, 0, 1, null)`))).rejects.toThrow();
    await expect(t.as('anon', null, () => t.one(`select public._ghost_ok('[]'::jsonb, 10)`))).rejects.toThrow();
    await expect(getGhost(a, 'everyone')).rejects.toThrow(/INVALID_GHOST/);
  });
});
