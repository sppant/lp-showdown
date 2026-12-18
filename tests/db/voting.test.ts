import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { TestDb } from './harness';

let t: TestDb;
beforeAll(async () => { t = await TestDb.create(); });
beforeEach(async () => { await t.reset(); await t.songs(8); await t.init(); });

const vote = (uid: string, matchup: string, song: string) =>
  t.as('authenticated', uid, () => t.one(`select public.cast_vote($1, $2) as r`, [matchup, song]));

describe('voting', () => {
  it('lets an authenticated user vote and returns their results', async () => {
    const u = await t.user();
    const m = await t.openMatchup();
    const { r } = await vote(u, m.id, m.song_a_id);
    expect(r.my_vote).toBe(m.song_a_id);
    expect(r.results).toEqual({ votes_a: 1, votes_b: 0 });
    expect(r.total_votes).toBe(1);
  });

  it('rejects anonymous callers', async () => {
    const m = await t.openMatchup();
    const e = await t.err(() => t.as('anon', null, () => t.one(`select public.cast_vote($1,$2)`, [m.id, m.song_a_id])));
    expect(e).toMatch(/permission denied/i);
  });

  it('rejects a duplicate vote and keeps the tally at one', async () => {
    const u = await t.user();
    const m = await t.openMatchup();
    await vote(u, m.id, m.song_a_id);
    expect(await t.err(() => vote(u, m.id, m.song_a_id))).toMatch(/ALREADY_VOTED/);
    const tally = await t.one(`select * from public.matchup_tallies where matchup_id = $1`, [m.id]);
    expect(tally.votes_a + tally.votes_b).toBe(1);
  });

  it('does not let a user change their vote', async () => {
    const u = await t.user();
    const m = await t.openMatchup();
    await vote(u, m.id, m.song_a_id);
    // via the RPC
    expect(await t.err(() => vote(u, m.id, m.song_b_id))).toMatch(/ALREADY_VOTED/);
    // via direct table writes from the client role
    for (const sql of [
      `update public.votes set selected_song_id = '${m.song_b_id}'`,
      `delete from public.votes`,
      `insert into public.votes (matchup_id, user_id, selected_song_id) values ('${m.id}', '${u}', '${m.song_b_id}')`,
    ]) {
      expect(await t.err(() => t.as('authenticated', u, () => t.q(sql)))).toMatch(/permission denied/i);
    }
    // even the superuser cannot rewrite a vote: the trigger refuses
    expect(await t.err(() => t.q(`update public.votes set selected_song_id = $1`, [m.song_b_id]))).toMatch(/VOTE_IMMUTABLE/);
    const mine = await t.as('authenticated', u, () => t.q(`select selected_song_id from public.votes`));
    expect(mine).toEqual([{ selected_song_id: m.song_a_id }]);
  });

  it('rejects a song that is not part of the matchup', async () => {
    const u = await t.user();
    const m = await t.openMatchup();
    const other = await t.one(`select id from public.songs where id not in ($1, $2) limit 1`, [m.song_a_id, m.song_b_id]);
    expect(await t.err(() => vote(u, m.id, other.id))).toMatch(/INVALID_SONG/);
    expect(await t.err(() => vote(u, m.id, '00000000-0000-0000-0000-000000000000'))).toMatch(/INVALID_SONG|violates foreign key/);
    expect((await t.one(`select count(*)::int n from public.votes`)).n).toBe(0);
  });

  it('rejects votes after the midnight-ET deadline', async () => {
    const u = await t.user();
    const m = await t.openMatchup();
    await t.q(`update public.matchups set starts_at = now() - interval '25 hours', ends_at = now() - interval '1 second' where id = $1`, [m.id]);
    expect(await t.err(() => vote(u, m.id, m.song_a_id))).toMatch(/VOTING_CLOSED/);
    expect((await t.one(`select count(*)::int n from public.votes`)).n).toBe(0);
  });

  it('rejects votes before a matchup has opened and after it was finalized', async () => {
    const u = await t.user();
    const m = await t.openMatchup();
    const scheduled = await t.one(`select * from public.matchups where status = 'scheduled' limit 1`);
    expect(await t.err(() => vote(u, scheduled.id, scheduled.song_a_id))).toMatch(/VOTING_CLOSED/);
    await t.tick(new Date(new Date(m.ends_at).getTime() + 1000));
    expect(await t.err(() => vote(u, m.id, m.song_a_id))).toMatch(/VOTING_CLOSED/);
  });

  it('blocks voting while paused', async () => {
    const admin = await t.makeAdmin();
    const u = await t.user();
    const m = await t.openMatchup();
    await t.as('authenticated', admin, () => t.q(`select public.admin_set_paused(true)`));
    expect(await t.err(() => vote(u, m.id, m.song_a_id))).toMatch(/VOTING_PAUSED/);
    await t.as('authenticated', admin, () => t.q(`select public.admin_set_paused(false)`));
    await vote(u, m.id, m.song_a_id);
  });

  it('hides the distribution until the caller has voted (total only), then shows it', async () => {
    const [u1, u2, anon] = [await t.user(), await t.user(), null];
    const m = await t.openMatchup();
    await vote(u1, m.id, m.song_a_id);

    const view = (uid: string | null, role: 'anon' | 'authenticated') =>
      t.as(role, uid, () => t.one(`select public.get_home() as h`)).then((r) => r.h.current);

    const u2View = await view(u2, 'authenticated');
    expect(u2View.total_votes).toBe(1);
    expect(u2View.results).toBeNull();
    expect(u2View.my_vote).toBeNull();
    expect((await view(anon, 'anon')).results).toBeNull();
    expect((await view(u1, 'authenticated')).results).toEqual({ votes_a: 1, votes_b: 0 });
  });

  it('keeps tallies and raw votes out of reach of clients', async () => {
    const u = await t.user();
    const m = await t.openMatchup();
    await vote(u, m.id, m.song_a_id);
    const other = await t.user();
    await vote(other, m.id, m.song_b_id);
    expect(await t.err(() => t.as('authenticated', u, () => t.q(`select * from public.matchup_tallies`)))).toMatch(/permission denied/i);
    expect(await t.err(() => t.as('anon', null, () => t.q(`select * from public.votes`)))).toMatch(/permission denied/i);
    const visible = await t.as('authenticated', u, () => t.q(`select user_id from public.votes`));
    expect(visible).toEqual([{ user_id: u }]); // RLS: only my own row
  });

  it('publishes final results once the matchup is closed', async () => {
    const [u1, u2, u3] = [await t.user(), await t.user(), await t.user()];
    const m = await t.openMatchup();
    await vote(u1, m.id, m.song_b_id);
    await vote(u2, m.id, m.song_b_id);
    await vote(u3, m.id, m.song_a_id);
    await t.tick(new Date(new Date(m.ends_at).getTime() + 1000));
    const h = (await t.as('anon', null, () => t.one(`select public.get_hall_of_fame() as h`))).h;
    expect(h.entries).toHaveLength(1);
    expect(h.entries[0]).toMatchObject({ winner_votes: 2, loser_votes: 1, total_votes: 3 });
    expect(h.entries[0].winner.id).toBe(m.song_b_id);
  });
});
