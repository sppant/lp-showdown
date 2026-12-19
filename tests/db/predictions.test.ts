import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { TestDb } from './harness';

let t: TestDb;
beforeAll(async () => { t = await TestDb.create(); });
beforeEach(async () => { await t.reset(); await t.songs(8); await t.init(); });

const guess = (uid: string, matchup: string, song: string) =>
  t.as('authenticated', uid, () => t.one(`select public.make_prediction($1, $2) as r`, [matchup, song]).then((x: any) => x.r));
const stats = (uid: string) =>
  t.as('authenticated', uid, () => t.one(`select public.get_prediction_stats() as r`).then((x: any) => x.r));
const vote = (uid: string, matchup: string, song: string) =>
  t.as('authenticated', uid, () => t.one(`select public.cast_vote($1, $2)`, [matchup, song]));

/** Plays one simulated day: records a guess for `who` (or none), forces a winner, and closes the matchup. */
async function day(who: string, pick: 'a' | 'b' | null, winner: 'a' | 'b') {
  const m = await t.openMatchup();
  if (pick) await t.q(`insert into public.predictions (matchup_id, user_id, song_id) values ($1, $2, $3)`, [m.id, who, pick === 'a' ? m.song_a_id : m.song_b_id]);
  await t.forceVote(m.id, await t.user(), winner === 'a' ? m.song_a_id : m.song_b_id);
  await t.tick(new Date(new Date(m.ends_at).getTime() + 60_000));
}

describe('guess the winner', () => {
  it('records a guess before voting and reports it, closing further guesses', async () => {
    const u = await t.user(); const m = await t.openMatchup();
    expect((await stats(u)).current).toEqual({ matchup_id: m.id, guess_song_id: null, can_guess: true });
    const r = await guess(u, m.id, m.song_b_id);
    expect(r.current).toEqual({ matchup_id: m.id, guess_song_id: m.song_b_id, can_guess: false });
  });

  it('refuses a guess once you have voted (you have seen the percentages), but voting after a guess is fine', async () => {
    const a = await t.user(); const b = await t.user(); const m = await t.openMatchup();
    await vote(a, m.id, m.song_a_id);
    expect(await t.err(() => guess(a, m.id, m.song_a_id))).toMatch(/PREDICTION_CLOSED/);
    expect((await stats(a)).current.can_guess).toBe(false);
    await guess(b, m.id, m.song_a_id);
    await vote(b, m.id, m.song_b_id);
    expect((await stats(b)).current.guess_song_id).toBe(m.song_a_id);
  });

  it('allows one guess per matchup, which can never be changed', async () => {
    const u = await t.user(); const m = await t.openMatchup();
    await guess(u, m.id, m.song_a_id);
    expect(await t.err(() => guess(u, m.id, m.song_b_id))).toMatch(/ALREADY_PREDICTED/);
    expect(await t.err(() => t.q(`update public.predictions set song_id = $1`, [m.song_b_id]))).toMatch(/PREDICTION_IMMUTABLE/);
  });

  it('rejects a song that is not in the matchup, a missing matchup, and anonymous callers', async () => {
    const u = await t.user(); const m = await t.openMatchup();
    const other = await t.one(`select id from public.songs where id not in ($1, $2) limit 1`, [m.song_a_id, m.song_b_id]);
    expect(await t.err(() => guess(u, m.id, other.id))).toMatch(/INVALID_SONG/);
    expect(await t.err(() => guess(u, '00000000-0000-0000-0000-000000000000', m.song_a_id))).toMatch(/MATCHUP_NOT_FOUND/);
    expect(await t.err(() => t.as('anon', null, () => t.one(`select public.make_prediction($1,$2)`, [m.id, m.song_a_id])))).toMatch(/permission denied/i);
  });

  it('is closed when voting is paused or the matchup is not open', async () => {
    const u = await t.user(); const m = await t.openMatchup();
    await t.q(`update public.tournaments set status = 'paused'`);
    expect(await t.err(() => guess(u, m.id, m.song_a_id))).toMatch(/VOTING_PAUSED/);
    await t.q(`update public.tournaments set status = 'active'`);
    await t.tick(new Date(new Date(m.ends_at).getTime() + 60_000));
    expect(await t.err(() => guess(u, m.id, m.song_a_id))).toMatch(/VOTING_CLOSED/);
  });

  it('keeps the table hidden from clients', async () => {
    const u = await t.user(); const m = await t.openMatchup();
    await guess(u, m.id, m.song_a_id);
    expect(await t.err(() => t.as('authenticated', u, () => t.q(`select * from public.predictions`)))).toMatch(/permission denied/i);
    expect(await t.err(() => t.as('authenticated', u, () => t.q(`insert into public.predictions values ($1,$2,$3)`, [m.id, u, m.song_a_id])))).toMatch(/permission denied/i);
  });
});

describe('streaks', () => {
  it('counts consecutive correct guesses, resets on a miss, and remembers the best run', async () => {
    const u = await t.user();
    await day(u, 'a', 'a');   // right
    await day(u, 'b', 'a');   // wrong
    await day(u, 'a', 'a');   // right
    await day(u, 'a', 'a');   // right
    const s = await stats(u);
    expect(s).toMatchObject({ streak: 2, best: 2, played: 4, correct: 3 });
    expect(s.last).toMatchObject({ correct: true, day_number: 4 });
  });

  it('breaks the streak when a day is skipped, and a brand-new player starts at zero', async () => {
    const u = await t.user(); const fresh = await t.user();
    await day(u, 'a', 'a');
    await day(u, null, 'a'); // skipped
    expect(await stats(u)).toMatchObject({ streak: 0, best: 1, played: 1, correct: 1 });
    expect(await stats(fresh)).toMatchObject({ streak: 0, best: 0, played: 0, correct: 0 });
    expect((await stats(fresh)).last).toMatchObject({ guess_song_id: null, correct: false });
  });

  it('shows how many guessers were right only once at least five guessed', async () => {
    const users = [await t.user(), await t.user(), await t.user(), await t.user(), await t.user()];
    const m = await t.openMatchup();
    for (const [i, u] of users.entries()) {
      await t.q(`insert into public.predictions (matchup_id, user_id, song_id) values ($1,$2,$3)`, [m.id, u, i < 4 ? m.song_a_id : m.song_b_id]);
      if (i === 3) { await t.forceVote(m.id, await t.user(), m.song_a_id); await t.tick(new Date(new Date(m.ends_at).getTime() + 60_000)); break; }
    }
    expect((await stats(users[0])).last.crowd_right_pct).toBeNull();   // 4 guessers: too few to publish
    await t.reset(); await t.songs(8); await t.init();
    const us = [await t.user(), await t.user(), await t.user(), await t.user(), await t.user()];
    const m2 = await t.openMatchup();
    for (const [i, u] of us.entries()) await t.q(`insert into public.predictions values ($1,$2,$3)`, [m2.id, u, i < 4 ? m2.song_a_id : m2.song_b_id]);
    await t.forceVote(m2.id, await t.user(), m2.song_a_id);
    await t.tick(new Date(new Date(m2.ends_at).getTime() + 60_000));
    expect((await stats(us[0])).last.crowd_right_pct).toBe(80);
  });

  it('erases a person’s guesses when they delete their account', async () => {
    const u = await t.user(); const m = await t.openMatchup();
    await guess(u, m.id, m.song_a_id);
    await t.as('authenticated', u, () => t.one(`select public.delete_my_account()`));
    expect((await t.one(`select count(*)::int n from public.predictions`)).n).toBe(0);
  });
});
