import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { TestDb } from './harness';

let t: TestDb;
beforeAll(async () => { t = await TestDb.create(); });
beforeEach(async () => { await t.reset(); });

const UA_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1';
const UA_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

async function from(h: Record<string, string>) {
  await t.q(`select set_config('request.headers', $1, false)`, [JSON.stringify(h)]);
}
const track = (kind: string, path: string | null = '/', ref: string | null = null, song: string | null = null) =>
  t.as('anon', null, () => t.q(`select public.track_event($1, $2, $3, $4)`, [kind, path, ref, song]));

describe('track_event', () => {
  it('records country, device and browser from the request, and never an IP or user agent', async () => {
    await from({ 'cf-ipcountry': 'gr', 'user-agent': UA_IPHONE, 'x-forwarded-for': '203.0.113.9, 10.0.0.1' });
    await track('pageview', '/statistics');
    const e = await t.one(`select * from public.analytics_events`);
    expect(e).toMatchObject({ kind: 'pageview', path: '/statistics', country: 'GR', device: 'mobile', browser: 'safari' });
    expect(JSON.stringify(e)).not.toContain('203.0.113.9');
    expect(JSON.stringify(e)).not.toMatch(/iPhone|Mozilla/);
    expect(e.visitor).toMatch(/^[0-9a-f]{32}$/);
  });

  it('gives the same visitor hash to the same browser and a different one to anyone else', async () => {
    await from({ 'cf-ipcountry': 'US', 'user-agent': UA_CHROME, 'x-forwarded-for': '198.51.100.1' });
    await track('pageview'); await track('pageview');
    await from({ 'cf-ipcountry': 'US', 'user-agent': UA_CHROME, 'x-forwarded-for': '198.51.100.2' });
    await track('pageview');
    const v = (await t.q(`select visitor from public.analytics_events order by id`)).map((r) => r.visitor);
    expect(v[0]).toBe(v[1]);
    expect(v[2]).not.toBe(v[0]);
  });

  it('ignores unknown or client-claimed event kinds, bad paths and bad referrers', async () => {
    await from({ 'cf-ipcountry': 'DE', 'user-agent': UA_CHROME });
    await track('vote'); await track('drop table'); await track('pageview', '/x?token=secret#frag', 'Evil Host!');
    const rows = await t.q(`select kind, path, referrer_host from public.analytics_events`);
    expect(rows).toEqual([{ kind: 'pageview', path: '/other', referrer_host: null }]);
  });

  it('treats Cloudflare\'s unknown-country markers as no country', async () => {
    await from({ 'cf-ipcountry': 'XX', 'user-agent': UA_CHROME }); await track('pageview');
    await from({ 'cf-ipcountry': 'T1', 'user-agent': UA_CHROME }); await track('pageview');
    expect((await t.q(`select country from public.analytics_events`)).map((r) => r.country)).toEqual([null, null]);
  });

  it('drops events beyond 60 a minute from one visitor', async () => {
    await from({ 'cf-ipcountry': 'FR', 'user-agent': UA_CHROME, 'x-forwarded-for': '192.0.2.5' });
    for (let i = 0; i < 65; i++) await track('pageview');
    expect((await t.one(`select count(*)::int n from public.analytics_events`)).n).toBe(60);
  });
});

describe('analytics privacy and access', () => {
  it('hides raw events, the salt and the dashboard from clients and ordinary users', async () => {
    const u = await t.user();
    for (const role of ['anon', 'authenticated'] as const) {
      for (const sql of [`select * from public.analytics_events`, `select * from public.analytics_secret`, `insert into public.analytics_events (kind) values ('pageview')`,
                         `select public._log_event('pageview', null, null, null, null)`]) {
        expect(await t.err(() => t.as(role, u, () => t.q(sql))), `${role}: ${sql}`).toMatch(/permission denied/i);
      }
    }
    expect(await t.err(() => t.as('authenticated', u, () => t.q(`select public.admin_analytics(7)`)))).toMatch(/NOT_AUTHORIZED/);
    expect(await t.err(() => t.as('anon', null, () => t.q(`select public.admin_analytics(7)`)))).toMatch(/permission denied/i);
  });
});

describe('votes carry their country', () => {
  async function voteFrom(country: string, ua = UA_CHROME) {
    const u = await t.user();
    const m = await t.openMatchup();
    await from({ 'cf-ipcountry': country, 'user-agent': ua });
    await t.as('authenticated', u, () => t.q(`select public.cast_vote($1,$2)`, [m.id, m.song_a_id]));
    return u;
  }

  it('stores a server-derived country on each vote and logs a vote event', async () => {
    await t.songs(8); await t.init();
    await voteFrom('GR'); await voteFrom('GR'); await voteFrom('BR'); await voteFrom('XX');
    expect((await t.q(`select country, count(*)::int n from public.votes group by 1 order by n desc, 1`)).map((r) => [r.country, r.n]))
      .toEqual([['GR', 2], ['BR', 1], [null, 1]]);
    expect((await t.one(`select count(*)::int n from public.analytics_events where kind = 'vote'`)).n).toBe(4);
  });

  it('serves public aggregates without exposing who voted', async () => {
    await t.songs(8); await t.init();
    await voteFrom('GR'); await voteFrom('GR'); await voteFrom('BR'); await voteFrom('XX');
    const a = (await t.as('anon', null, () => t.one(`select public.get_audience() as a`))).a;
    expect(a).toEqual({ countries: [{ country: 'GR', votes: 2 }, { country: 'BR', votes: 1 }], unknown_votes: 1, total_votes: 4 });
    expect(JSON.stringify(a)).not.toMatch(/user|[0-9a-f]{8}-[0-9a-f]{4}/);
  });
});

describe('admin_analytics', () => {
  it('summarises countries, devices, referrers, funnel and previews for an admin', async () => {
    await t.songs(8); await t.init();
    const admin = await t.makeAdmin();
    const m = await t.openMatchup();
    const visit = async (country: string, ua: string, ip: string, extra: () => Promise<void> = async () => {}) => {
      await from({ 'cf-ipcountry': country, 'user-agent': ua, 'x-forwarded-for': ip });
      await track('visit', '/', 'reddit.com'); await track('pageview', '/'); await extra();
    };
    await visit('GR', UA_CHROME, '1.1.1.1', async () => { await track('listen', '/', null, m.song_a_id); await track('signin_started'); });
    await visit('GR', UA_IPHONE, '1.1.1.2');
    await visit('US', UA_CHROME, '1.1.1.3', async () => { await track('listen', '/', null, m.song_a_id); });
    await from({ 'cf-ipcountry': 'US', 'user-agent': UA_CHROME, 'x-forwarded-for': '1.1.1.3' });
    const voter = await t.user();
    await t.as('authenticated', voter, () => t.q(`select public.cast_vote($1,$2)`, [m.id, m.song_a_id]));

    const a = (await t.as('authenticated', admin, () => t.one(`select public.admin_analytics(7) as a`))).a;
    expect(a.series).toHaveLength(7);
    expect(a.series.at(-1)).toMatchObject({ pageviews: 3, visitors: 3, votes: 1, listens: 2 });
    expect(a.countries.map((c: any) => [c.country, c.visitors, c.votes])).toEqual([['GR', 2, 0], ['US', 1, 1]]);
    expect(a.devices).toEqual(expect.arrayContaining([{ name: 'desktop', n: 2 }, { name: 'mobile', n: 1 }]));
    expect(a.referrers).toEqual([{ name: 'reddit.com', n: 3 }]);
    expect(a.funnel).toEqual({ visited: 3, listened: 2, signin_started: 1, signed_in: 0, voted: 1 });
    expect(a.previews).toHaveLength(1);
    expect(a.previews[0].n).toBe(2);
    expect(a.online_now).toBe(3);
    expect(a.hours.reduce((s: number, h: any) => s + h.n, 0)).toBe(3);
  });

  it('clamps the requested window', async () => {
    const admin = await t.makeAdmin();
    const a = (await t.as('authenticated', admin, () => t.one(`select public.admin_analytics(100000) as a`))).a;
    expect(a.days).toBe(90); expect(a.series).toHaveLength(90);
  });
});

describe('get_matchup_countries', () => {
  it('stays closed while voting is open, then shows countries with enough votes and pools the rest', async () => {
    await t.songs(8); await t.init();
    const m = await t.openMatchup();
    const cast = async (country: string, song: string) => {
      const u = await t.user();
      await from({ 'cf-ipcountry': country, 'user-agent': UA_CHROME });
      await t.as('authenticated', u, () => t.q(`select public.cast_vote($1,$2)`, [m.id, song]));
    };
    for (let i = 0; i < 4; i++) await cast('GR', m.song_a_id);   // GR: 4 for A …
    await cast('GR', m.song_b_id);                                // … 1 for B  (5 total → shown)
    for (let i = 0; i < 3; i++) await cast('BR', m.song_b_id);   // BR: 3 votes → pooled
    await cast('XX', m.song_a_id);                                // unknown → pooled
    const get = () => t.as('anon', null, () => t.one(`select public.get_matchup_countries($1) as r`, [m.id])).then((x) => x.r);
    expect(await get()).toEqual({ available: false });

    await t.tick(new Date(new Date(m.ends_at).getTime() + 60_000));
    const r = await get();
    expect(r.available).toBe(true);
    expect(r.min_votes).toBe(5);
    expect(r.countries).toEqual([{ country: 'GR', winner_votes: 4, loser_votes: 1 }]);
    expect(r.other).toEqual({ winner_votes: 1, loser_votes: 3 });
    expect(JSON.stringify(r)).not.toContain('BR');
  });
});

describe('get_pulse (public)', () => {
  it('is readable by anyone and exposes totals only', async () => {
    await t.songs(8); await t.init();
    const m = await t.openMatchup();
    await from({ 'cf-ipcountry': 'GR', 'user-agent': UA_CHROME, 'x-forwarded-for': '9.9.9.9' });
    await track('visit', '/', 'reddit.com'); await track('pageview', '/'); await track('listen', '/', null, m.song_a_id);
    const p = (await t.as('anon', null, () => t.one(`select public.get_pulse(7) as p`))).p;
    expect(p.series.at(-1)).toMatchObject({ visitors: 1, pageviews: 1, listens: 1 });
    expect(p.online_now).toBe(1);
    expect(p.countries_count).toBe(1);
    expect(p.previews).toHaveLength(1);
    expect(Object.keys(p).sort()).toEqual(['countries_count', 'days', 'hours', 'online_now', 'previews', 'series']);
    expect(JSON.stringify(p)).not.toMatch(/reddit|chrome|desktop|9\.9\.9\.9|GR/);
    expect((await t.as('anon', null, () => t.one(`select public.get_pulse(9999) as p`))).p.days).toBe(30);
  });
});

describe('privacy', () => {
  it('lets a user erase their own account and votes, and nobody else\'s', async () => {
    await t.songs(8); await t.init();
    const [a, b] = [await t.user(), await t.user()];
    const m = await t.openMatchup();
    for (const u of [a, b]) await t.as('authenticated', u, () => t.q(`select public.cast_vote($1,$2)`, [m.id, m.song_a_id]));
    await t.as('authenticated', a, () => t.q(`select public.delete_my_account()`));
    expect((await t.q(`select id from auth.users`)).map((r) => r.id)).toEqual([b]);
    expect((await t.one(`select count(*)::int n from public.votes`)).n).toBe(1);
    expect((await t.one(`select votes_a from public.matchup_tallies where matchup_id = $1`, [m.id])).votes_a).toBe(2); // anonymous tally untouched
  });
  it('rejects anonymous and admin self-deletion', async () => {
    const admin = await t.makeAdmin();
    expect(await t.err(() => t.as('anon', null, () => t.q(`select public.delete_my_account()`)))).toMatch(/permission denied/i);
    expect(await t.err(() => t.as('authenticated', admin, () => t.q(`select public.delete_my_account()`)))).toMatch(/ADMIN_CANNOT_SELF_DELETE/);
  });
  it('prunes analytics older than 12 months and nothing else', async () => {
    await from({ 'cf-ipcountry': 'GR', 'user-agent': UA_CHROME });
    await track('pageview'); await track('pageview');
    await t.q(`update public.analytics_events set at = now() - interval '13 months' where id = (select min(id) from public.analytics_events)`);
    expect((await t.one(`select public._prune_analytics() as n`)).n).toBe(1);
    expect((await t.one(`select count(*)::int n from public.analytics_events`)).n).toBe(1);
    const u = await t.user();
    expect(await t.err(() => t.as('authenticated', u, () => t.q(`select public._prune_analytics()`)))).toMatch(/permission denied/i);
  });
});

describe('per-network vote cap', () => {
  const cast = async (ip: string | null, song: 'a' | 'b' = 'a') => {
    const u = await t.user();
    const m = await t.openMatchup();
    await from(ip ? { 'cf-connecting-ip': ip, 'user-agent': UA_CHROME } : { 'user-agent': UA_CHROME });
    return t.as('authenticated', u, () => t.q(`select public.cast_vote($1,$2)`, [m.id, song === 'a' ? m.song_a_id : m.song_b_id]));
  };

  it('allows 5 votes per matchup from one network and rejects the 6th, without counting it', async () => {
    await t.songs(8); await t.init();
    for (let i = 0; i < 5; i++) await cast('203.0.113.7');
    expect(await t.err(() => cast('203.0.113.7'))).toMatch(/RATE_LIMITED/);
    await cast('203.0.113.8');                                       // another network is unaffected
    const m = await t.openMatchup();
    expect((await t.one(`select votes_a from public.matchup_tallies where matchup_id = $1`, [m.id])).votes_a).toBe(6);
  });

  it('does not let a visitor dodge the cap by forging X-Forwarded-For', async () => {
    await t.songs(8); await t.init();
    const u = async (xff: string) => { const id = await t.user(); const m = await t.openMatchup();
      await from({ 'cf-connecting-ip': '198.51.100.9', 'x-forwarded-for': xff, 'user-agent': UA_CHROME });
      return t.as('authenticated', id, () => t.q(`select public.cast_vote($1,$2)`, [m.id, m.song_a_id])); };
    for (let i = 0; i < 5; i++) await u(`10.0.0.${i}, 198.51.100.9`);
    expect(await t.err(() => u('10.9.9.9, 198.51.100.9'))).toMatch(/RATE_LIMITED/);
  });

  it('stores only a salted hash, hidden from clients, and clears it after the matchup is over', async () => {
    await t.songs(8); await t.init();
    await cast('203.0.113.7');
    const m = await t.openMatchup();
    const row = await t.one(`select * from public.vote_ip_guard`);
    expect(row.ip_hash).toMatch(/^[0-9a-f]{32}$/);
    expect(JSON.stringify(row)).not.toContain('203.0.113.7');
    const u = await t.user();
    expect(await t.err(() => t.as('authenticated', u, () => t.q(`select * from public.vote_ip_guard`)))).toMatch(/permission denied/i);
    await t.tick(new Date(new Date(m.ends_at).getTime() + 60_000));
    await t.db.exec(`set session_replication_role = replica`);
    await t.q(`update public.matchups set finalized_at = now() - interval '3 days' where id = $1`, [m.id]);
    await t.db.exec(`set session_replication_role = origin`);
    await t.q(`select public._prune_analytics()`);
    expect((await t.one(`select count(*)::int n from public.vote_ip_guard`)).n).toBe(0);
  });

  it('skips the cap when no address is available (e.g. direct SQL)', async () => {
    await t.songs(8); await t.init();
    for (let i = 0; i < 7; i++) await cast(null);
    expect((await t.one(`select count(*)::int n from public.votes`)).n).toBe(7);
  });
});
