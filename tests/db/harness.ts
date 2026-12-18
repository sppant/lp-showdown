import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../..');

export type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any

export class TestDb {
  constructor(public db: PGlite) {}

  static async create(): Promise<TestDb> {
    const db = new PGlite();
    await db.exec(readFileSync(path.join(__dirname, 'shim.sql'), 'utf8'));
    const dir = path.join(root, 'supabase/migrations');
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
      await db.exec(readFileSync(path.join(dir, f), 'utf8'));
    }
    return new TestDb(db);
  }

  /** Runs SQL as the superuser (the "postgres" / scheduler role). */
  async q<T = Json>(sql: string, params: unknown[] = []): Promise<T[]> {
    return (await this.db.query<T>(sql, params)).rows;
  }
  async one<T = Json>(sql: string, params: unknown[] = []): Promise<T> {
    return (await this.q<T>(sql, params))[0];
  }

  /** Runs `fn` with the connection acting as a Supabase client role (anon / authenticated). */
  async as<T>(role: 'anon' | 'authenticated', userId: string | null, fn: () => Promise<T>): Promise<T> {
    await this.db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId ?? '']);
    await this.db.exec(`set role ${role}`);
    try {
      return await fn();
    } finally {
      await this.db.exec('reset role');
      await this.db.query(`select set_config('request.jwt.claim.sub', '', false)`);
    }
  }

  /** Executes and returns the error message (or null) instead of throwing. */
  async err(fn: () => Promise<unknown>): Promise<string | null> {
    try {
      await fn();
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }

  async reset() {
    await this.db.exec(`delete from public.tournaments; delete from public.songs; delete from public.admins;
                        delete from auth.users; delete from public.engine_state; delete from public.analytics_events;
                        select set_config('request.headers', '', false);`);
  }

  async user(email = `u${Math.random().toString(36).slice(2)}@test.dev`): Promise<string> {
    return (await this.one<{ id: string }>(`insert into auth.users (email) values ($1) returning id`, [email])).id;
  }

  async makeAdmin(): Promise<string> {
    const id = await this.user();
    await this.q(`insert into public.admins (user_id) values ($1)`, [id]);
    return id;
  }

  /** Inserts n synthetic songs (s01…) so bracket sizes are fully controlled. */
  async songs(n: number) {
    await this.q(
      `insert into public.songs (slug, title, album, album_order, release_year, track_number)
       select 's' || lpad(i::text, 3, '0'), 'Song ' || i, 'Test Album ' || ((i - 1) / 20), 1 + ((i - 1) / 20), 2000, 1 + ((i - 1) % 20)
       from generate_series(1, $1::int) i`,
      [n],
    );
  }

  async init(opts: { seed?: string; bonus?: boolean; interludes?: boolean; startAt?: string | null } = {}) {
    return (
      await this.one<{ id: string }>(`select public._initialize_tournament('Test', $1, $2, $3, $4) as id`, [
        opts.seed ?? 'seed',
        opts.bonus ?? false,
        opts.interludes ?? false,
        opts.startAt ?? null,
      ])
    ).id;
  }

  async openMatchup(): Promise<Json | undefined> {
    return this.one(`select * from public.matchups where status = 'open'`);
  }

  async tick(at?: string | Date) {
    const r = await this.one<{ r: Json }>(`select public._tick($1::timestamptz) as r`, [
      (at ? new Date(at) : new Date()).toISOString(),
    ]);
    return r.r;
  }

  /** Inserts a vote bypassing triggers (used to simulate past days where real `now()` is not in the window). */
  async forceVote(matchupId: string, userId: string, songId: string) {
    await this.db.exec(`set session_replication_role = replica`);
    try {
      await this.q(`insert into public.votes (matchup_id, user_id, selected_song_id) values ($1, $2, $3)`, [matchupId, userId, songId]);
    } finally {
      await this.db.exec(`set session_replication_role = origin`);
    }
  }

  /** Plays the tournament to the end, one simulated day per tick. `pick` chooses the winner side per matchup. */
  async playToEnd(pick: (m: Json) => 'a' | 'b' | 'tie' = () => 'tie') {
    let guard = 0;
    for (;;) {
      const m = await this.openMatchup();
      if (!m) break;
      if (++guard > 500) throw new Error('tournament did not terminate');
      const side = pick(m);
      if (side !== 'tie') {
        const voter = await this.user();
        await this.forceVote(m.id, voter, side === 'a' ? m.song_a_id : m.song_b_id);
      }
      await this.tick(new Date(new Date(m.ends_at).getTime() + 60_000));
    }
  }
}
