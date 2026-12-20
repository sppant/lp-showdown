import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { TestDb } from './harness';

let t: TestDb;
beforeAll(async () => { t = await TestDb.create(); });
beforeEach(async () => { await t.reset(); await t.db.exec(`delete from public.game_scores; delete from public.game_runs`); });

const today = async () => (await t.one<{ d: string }>(`select to_char(public._game_day(), 'YYYY-MM-DD') as d`)).d;
const board = (uid: string | null) => t.as(uid ? 'authenticated' : 'anon', uid, () => t.one(`select public.get_game_board() as r`).then((x: any) => x.r));
const start = async (uid: string, member = 'mike', day?: string) => {
  const d = day ?? (await today());
  return t.as('authenticated', uid, async () => (await t.one<{ r: string }>(`select public.start_game_run($1, $2) as r`, [member, d])).r);
};
const submit = (uid: string, run: string, score: number, picks: number, secs: number) =>
  t.as('authenticated', uid, () => t.one(`select public.submit_game_score($1, $2, $3, $4) as r`, [run, score, picks, secs]).then((x: any) => x.r));
/** Pretends the run began `ago` seconds ago. */
const aged = (run: string, ago: number) => t.q(`update public.game_runs set started_at = now() - ($2 || ' seconds')::interval where id = $1`, [run, String(ago)]);
/** A full valid run: started, aged, submitted. */
async function play(uid: string, score: number, secs: number, member = 'mike') {
  const run = await start(uid, member); await aged(run, secs + 5);
  return submit(uid, run, score, 0, secs);
}

describe('stage hop daily board', () => {
  it('starts empty, and shows today\'s date', async () => {
    const b = await board(null);
    expect(b).toMatchObject({ total: 0, top: [], mine: null, my_name: null });
    expect(b.day).toBe(await today());
  });

  it('records a score, ranks by score, and shows nicknames, never an id or email', async () => {
    const [a, b, c] = [await t.user(), await t.user(), await t.user()];
    await play(a, 300, 60, 'brad'); await play(b, 500, 90, 'emily'); await play(c, 100, 30);
    const r = await board(a);
    expect(r.total).toBe(3);
    expect(r.top.map((x: any) => x.score)).toEqual([500, 300, 100]);
    expect(r.top.map((x: any) => x.rank)).toEqual([1, 2, 3]);
    expect(r.top[1]).toMatchObject({ member: 'brad', mine: true });
    expect(r.mine).toMatchObject({ rank: 2, score: 300, member: 'brad' });
    expect(JSON.stringify(r)).not.toMatch(/@|[0-9a-f]{8}-[0-9a-f]{4}-/);       // no email, no account id
    expect(r.top[0].name).toMatch(/^[A-Z][a-z]+[A-Z][a-z]+\d\d$/);
  });

  it('gives each account the same nickname every time, and different accounts mostly different ones', async () => {
    const a = await t.user(); await play(a, 200, 40);
    const n1 = (await board(a)).my_name; const n2 = (await board(a)).my_name;
    expect(n1).toBe(n2);
    const names = new Set<string>();
    for (let i = 0; i < 20; i++) names.add((await t.one<{ n: string }>(`select public._game_handle(gen_random_uuid()) as n`)).n);
    expect(names.size).toBeGreaterThan(15);
  });

  it('keeps only your best score of the day, and a worse run never replaces it', async () => {
    const a = await t.user();
    await play(a, 300, 60); await play(a, 200, 50);
    expect((await board(a)).mine.score).toBe(300);
    await play(a, 450, 80);
    const r = await board(a);
    expect(r.mine.score).toBe(450); expect(r.total).toBe(1);
  });

  it('breaks ties in favour of whoever got there first', async () => {
    const a = await t.user(), b = await t.user();
    await play(a, 300, 60); await new Promise((r) => setTimeout(r, 15)); await play(b, 300, 60);
    const r = await board(null);
    expect(r.top[0].rank).toBe(1); expect(r.top[1].rank).toBe(2);
    expect(r.top[0].mine).toBe(false);
    expect((await board(a)).top[0].mine).toBe(true);                   // the one who got there first is on top
  });

  it('only lists the top 20 but still tells you your own place', async () => {
    const me = await t.user(); await play(me, 150, 40);
    for (let i = 0; i < 22; i++) await play(await t.user(), 200 + i, 60);
    const r = await board(me);
    expect(r.top).toHaveLength(20);
    expect(r.top.some((x: any) => x.mine)).toBe(false);
    expect(r.mine).toMatchObject({ rank: 23, score: 150 });
    expect(r.total).toBe(23);
  });

  describe('server checks', () => {
    it('needs a signed-in (even anonymous) account to start or submit, and the right member and day', async () => {
      const u = await t.user(); const d = await today();
      expect(await t.err(() => t.as('anon', null, () => t.one(`select public.start_game_run('mike', $1)`, [d])))).toMatch(/permission denied/i);
      expect(await t.err(() => start(u, 'someone'))).toMatch(/INVALID_MEMBER/);
      expect(await t.err(() => start(u, 'mike', '2020-01-01'))).toMatch(/WRONG_DAY/);
      expect(await t.err(() => start(u, 'mike', "2026-12-19'; drop table x"))).toMatch(/WRONG_DAY/);
    });

    it('refuses a run that was never started, someone else\'s run, and a second submit of the same run', async () => {
      const a = await t.user(), b = await t.user();
      expect(await t.err(() => submit(a, '00000000-0000-0000-0000-000000000000', 10, 0, 10))).toMatch(/INVALID_RUN/);
      const run = await start(a); await aged(run, 100);
      expect(await t.err(() => submit(b, run, 10, 0, 10))).toMatch(/INVALID_RUN/);
      await submit(a, run, 10, 0, 10);
      expect(await t.err(() => submit(a, run, 999, 0, 10))).toMatch(/ALREADY_SUBMITTED/);
    });

    it('refuses a game time longer than the real time since the run began', async () => {
      const a = await t.user(); const run = await start(a);          // just started
      expect(await t.err(() => submit(a, run, 400, 0, 90))).toMatch(/IMPOSSIBLE_RUN/);
      await aged(run, 95);
      expect(await t.err(() => submit(a, run, 400, 0, 90))).toBeNull();
    });

    it('refuses a score beyond what that time can earn, and allows a very good real run', async () => {
      const a = await t.user();
      // 60 s of play: 9600 + 330*20 + 0.375*20*20 = 16350 units = 1362 points, plus at most 8 a second and 25
      const run = await start(a); await aged(run, 70);
      expect(await t.err(() => submit(a, run, 1362 + 8 * 60 + 26, 0, 60))).toMatch(/IMPOSSIBLE_SCORE/);
      const run2 = await start(a); await aged(run2, 70);
      expect(await t.err(() => submit(a, run2, 1362 + 8 * 60 + 25, 0, 60))).toBeNull();
      const run3 = await start(a); await aged(run3, 70);
      expect(await t.err(() => submit(a, run3, 99999, 0, 60))).toMatch(/IMPOSSIBLE_SCORE/);
      const run4 = await start(a); await aged(run4, 70);
      expect(await t.err(() => submit(a, run4, 100, 9999, 60))).toMatch(/IMPOSSIBLE_SCORE/);
    });

    it('refuses nonsense numbers, and a run left too long before submitting', async () => {
      const a = await t.user(); const run = await start(a); await aged(run, 20000);
      expect(await t.err(() => submit(a, run, 10, 0, 10))).toMatch(/RUN_EXPIRED/);
      const r2 = await start(a); await aged(r2, 100);
      expect(await t.err(() => submit(a, r2, -5, 0, 10))).toMatch(/INVALID_SCORE/);
      expect(await t.err(() => submit(a, r2, 5, 0, 0))).toMatch(/INVALID_SCORE/);
      expect(await t.err(() => submit(a, r2, 5, 0, 99999))).toMatch(/INVALID_SCORE/);
    });

    it('does not put a zero score on the board, and caps runs started per day', async () => {
      const a = await t.user();
      const run = await start(a); await aged(run, 20); await submit(a, run, 0, 0, 5);
      expect((await board(null)).total).toBe(0);
      for (let i = 0; i < 79; i++) await start(a);
      expect(await t.err(() => start(a))).toMatch(/TOO_MANY_RUNS/);
    });

    it('keeps the tables closed to direct reads and writes, and clears runs and scores when an account is deleted', async () => {
      const a = await t.user(); await play(a, 200, 40);
      for (const sql of [`select * from public.game_scores`, `select * from public.game_runs`,
        `insert into public.game_scores (day, user_id, member, score, picks, secs) values (current_date, '${a}', 'mike', 99999, 0, 1)`,
        `update public.game_scores set score = 99999`]) {
        expect(await t.err(() => t.as('authenticated', a, () => t.q(sql)))).toMatch(/permission denied/i);
      }
      expect(await t.err(() => t.as('authenticated', a, () => t.one(`select public._game_handle($1)`, [a])))).toMatch(/permission denied/i);
      await t.q(`delete from auth.users where id = $1`, [a]);
      expect(await t.one(`select count(*)::int as n from public.game_scores`)).toMatchObject({ n: 0 });
      expect(await t.one(`select count(*)::int as n from public.game_runs`)).toMatchObject({ n: 0 });
    });

    it('matches the distance the game itself reports for the same time', async () => {
      for (const [s, d] of [[0, 0], [10, 1725], [40, 9600], [100, 30750], [200, 72000], [300, 117000]] as const) {
        expect(Number((await t.one<{ d: string }>(`select public._game_distance($1) as d`, [s])).d)).toBeCloseTo(d, 3);
      }
    });
  });
});
