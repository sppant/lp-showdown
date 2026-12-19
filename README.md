# LP SHOWDOWN

**Two songs. One choice. One winner. Every day.**
An unofficial, fan-made daily Linkin Park song tournament. Each day two songs face off; the community votes; at
**midnight Eastern Time** the winner advances and the loser is eliminated, until one champion remains.

* **Frontend:** React · TypeScript · Vite · Tailwind · Framer Motion · Lucide — a static site for GitHub Pages
* **Backend:** Supabase (PostgreSQL, Row Level Security, `SECURITY DEFINER` functions, Auth magic-link/OTP, `pg_cron`)
* No server of your own, no paid infrastructure required. Only the public anon key ever reaches the browser.

> Not affiliated with Linkin Park or their labels. No official artwork is used: covers are original, generated SVGs, and each
> song's `artwork_url` can be set later (admin page) to properly licensed images.

---

## How it works

| Concern | Where it lives |
|---|---|
| Schema, constraints, indexes | `supabase/migrations/0001_schema.sql` |
| Tournament engine, voting, read models, admin RPCs | `supabase/migrations/0002_engine.sql` |
| Row Level Security + grants | `supabase/migrations/0003_security.sql` |
| Scheduler (`pg_cron`, every minute) | `supabase/migrations/0004_schedule.sql` |
| Song catalogue (source of truth) | `supabase/seed/songs.json` → `supabase/seed.sql` (`npm run seed:build`) |

**Voting is enforced in the database, never the browser.** Clients can only *read* public tables. Writing a vote goes through
`cast_vote(matchup, song)`, which requires an authenticated user and (together with a `BEFORE INSERT` trigger) enforces: one vote
per user per matchup (`unique`), song must belong to the matchup, matchup must be `open`, the tournament must not be paused, and
`now() < ends_at`. Votes are immutable. Live tallies live in a table clients cannot read; `get_home()` reveals the distribution
only to a user who has voted (everyone else gets just the total) and to everybody once a matchup is finalized.

**The tournament runs without anyone visiting.** `pg_cron` calls `run_tick()` every minute. The tick is idempotent and
processes *everything overdue*: it finalizes any open matchup past its deadline (winner advances, loser eliminated), builds the
next round when a round completes, and opens the next matchup. If runs are missed (outage/maintenance) the next run recovers;
the next matchup then gets a full voting day (it starts at `max(previous deadline, start of today in ET)`). Finalization takes a row
lock, so double-runs, overlapping runs and in-flight votes can never eliminate a song twice or create duplicate matchups.

**Deadlines** are `America/New_York` midnights computed by PostgreSQL (`et_next_midnight`), so DST is automatic (a day can be 23 or
25 hours). The browser countdown only *displays* the server's `ends_at` and corrects for device clock skew using the server's time.

**Bracket rules**
* Songs are ordered deterministically by `md5(seed || slug)`, paired (1v2, 3v4 …). Same seed ⇒ same bracket; every song appears once.
* Odd rounds: the last song gets a **bye** (stored as a pre-finalized row). N songs ⇒ exactly N−1 daily matchups.
* **Ties (including 0–0)** go to Song A (the song placed first in the bracket); the matchup is flagged `decided_by_tiebreak` and
  the UI labels it. Change this in `_finalize_matchup` if you prefer another rule.
* Pause: blocks votes and holds the scheduler; on resume an overdue matchup is given a fresh window to the next ET midnight.

## Song catalogue

100 studio-album tracks across the 8 albums; **84 are eligible by default**. Track names, order and counts were checked against
MusicBrainz's data for the standard US/XE releases (12 / 13 / 12 / 15 / 12 / 12 / 10 / 11 tracks), and the three From Zero
deluxe bonus tracks against the 2025 deluxe release. Per-track flags are editorial and configurable:

* `is_interlude` (excluded by default): instrumentals, spoken samples and transitional pieces — *Cure for the Itch, Foreword, Session,
  Wake, The Radiance, Empty Spaces, Jornada del Muerto, Wisdom Justice and Love, Fallout, Tinfoil, The Summoning, Drawbar,
  From Zero (Intro)*. Please sanity-check these calls; flip any flag in `songs.json` (or in the admin catalogue) before launch.
* `is_bonus_track` (excluded by default): *Up From the Bottom, Unshatter, Let You Fade* (From Zero deluxe).
* Not included: live/remix/demo/alternate versions and unreleased material. Per-edition bonus tracks on other albums were not
  added because they could not be verified.

Choose whether to include bonus/interlude tracks when you initialize the tournament (admin page).

---

## Setup

### 1. Supabase (≈10 minutes)

1. Create a project at [supabase.com](https://supabase.com) (free tier is enough).
2. **Run the migrations in order**, either with the CLI
   ```bash
   npm i -g supabase            # or: brew install supabase/tap/supabase
   supabase link --project-ref YOUR-PROJECT-REF
   supabase db push             # applies supabase/migrations/*.sql
   ```
   or by pasting `0001`…`0004` into **SQL Editor** one after another.
3. **Load the catalogue:** paste `supabase/seed.sql` into the SQL Editor (safe to re-run), *or* use the admin page's
   "Load bundled catalogue" button later.
4. **Scheduler:** `0004_schedule.sql` enables `pg_cron` and schedules `lp-showdown-tick`. Confirm under
   *Database → Extensions* that `pg_cron` is on, and that `select * from cron.job;` shows the job. (If your plan can't use
   `pg_cron`, call `select public.run_tick();` every minute from any scheduler with the **service-role** key — never from the browser.)
5. **Auth → URL Configuration:** Site URL = your Pages URL (e.g. `https://USER.github.io/REPO/`); add the same under *Redirect URLs*
   (and `http://localhost:5173/**` for local dev).
6. **Auth → Emails:** paste `supabase/templates/magic_link.html` into **both** *Magic Link* and *Confirm signup* so the email
   contains the one-click link *and* a 6-digit code (the code works across devices). The built-in mailer is rate-limited; configure
   custom SMTP before launch.
7. **Create your admin:** sign in once on the site, then in the SQL Editor:
   ```sql
   insert into public.admins (user_id) select id from auth.users where email = 'you@example.com';
   ```
8. **Start the tournament:** open `/admin` → *Load bundled catalogue* (if you skipped step 3) → choose seed / bonus / interludes /
   start time → *Start tournament*. Matchup #1 opens immediately and closes at the next midnight ET.

Secrets: the **service-role key is never used by the frontend** and is not needed anywhere in this repo.

### 2. Local development

```bash
cp .env.example .env.local   # fill VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
npm install
npm run dev                  # http://localhost:5173
npm run dev:fixtures         # UI with in-memory placeholder data — no Supabase needed (dev only, clearly labelled)
```

### 3. GitHub Pages

1. Push to a GitHub repo whose default branch is `main`.
2. **Settings → Pages → Source: GitHub Actions.**
3. **Settings → Secrets and variables → Actions → Variables**, add:
   | Variable | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | `https://YOUR-REF.supabase.co` |
   | `VITE_SUPABASE_ANON_KEY` | the **anon / public** key |
   | `VITE_BASE_PATH` | *optional.* Defaults to `/<repo-name>/`. Use `/` for a custom domain or a `USER.github.io` repo. |
4. Push to `main` — `.github/workflows/deploy.yml` runs typecheck + all tests, builds, and deploys.

Routing on Pages: the app uses real URLs (`/hall-of-fame`, `/statistics`, `/admin`) with `basename` taken from the Vite base. The
build copies `index.html` to `404.html`, so refreshing or deep-linking any route serves the SPA.

## Tests

```bash
npm test          # 83 tests
npm run typecheck
```

* `tests/db/*` run the **actual migrations in PostgreSQL** (PGlite, in-process WASM): voting rules, RLS/privileges, bracket
  construction (84-song catalogue, odd sizes, byes), progression, a full tournament to one champion for many sizes, idempotent
  finalization, outage recovery, pause/resume, ET midnight and DST edges, admin authorization.
* `tests/lib/time.test.ts` cross-checks the client's ET-midnight maths against the database function across two years incl. DST edges.
* `tests/ui/*` cover loading/error/voting/confirmation/closed/paused/champion states, the auth flow, the countdown, and the
  mobile-stacking layout classes (jsdom checks classes; real-viewport appearance was checked by hand in a browser).

### Not verified in this repo (needs your Supabase project / GitHub)
* A live Supabase project: `pg_cron` actually firing, PostgREST exposure of the RPCs, magic-link email delivery and the redirect.
* The GitHub Actions workflow run itself.
* Behavior under heavy concurrent voting on real Postgres (the logic is lock-based, but only single-connection tests were run).

## Privacy and legal

- **No cookies and nothing optional stored on the visitor's device**, so there is no cookie banner. The sign-in token Supabase keeps in local storage is strictly necessary. Analytics keep nothing on the device.
- **Analytics** (`supabase/migrations/0006_analytics.sql`): country comes from the edge's `cf-ipcountry` header; the visitor code is a salted hash that rotates daily; no IP address or user agent is stored; Do Not Track and Global Privacy Control are honoured; events are deleted after 12 months (`0009_privacy.sql`).
- **Erasure:** signed-in users can delete their account and votes on the Privacy page (`delete_my_account()`).
- **Pages:** `/privacy` and `/terms`. The contact line always links to the repository's issues page; set the optional `VITE_CONTACT_EMAIL` repository variable to also show an email address.
- **Third parties:** Supabase (data), GitHub Pages (hosting), YouTube (thumbnails and the click-to-load player).
- This is practical hardening, not legal advice. Have a lawyer review the Privacy and Terms text before promoting the site widely.
- **Instant voting, no fan sign-in:** fans vote without signing in (organizers log in with email only at the unlisted `/admin` page) (Supabase anonymous sign-ins must be enabled under Authentication, Sign In / Providers). Email sign-in stays available as an option. `0010_vote_cap.sql` limits votes to 5 per matchup per network address, using a salted one-way hash of the edge-provided client IP that is deleted two days after the matchup ends. This is fan-grade protection, not tamper-proof: clearing browser data or switching network allows more votes.
- **Guess the winner** (`0011_predictions.sql`): fans can guess the crowd's pick before voting (guessing closes once they vote, so nobody guesses after seeing percentages). One immutable guess per matchup; the streak is derived from finished matchups. The streak lives with the anonymous account, so clearing browser data resets it. Guesses are erased with the account.
- **Champion pick** (`0012_champion_pick.sql`): one locked, immutable pick of the tournament winner per fan, open until 32 songs are left; only per-song totals are public. **Welcome-back recap:** shown once per decided matchup to fans who voted or guessed in it; "seen" is remembered in the anonymous Supabase account's metadata, not on the device.
- **Share a result** (`lib/share.ts`, `components/ShareResult.tsx`): every finished matchup can be shared from the Day reveal card and the welcome-back recap. A 1200x675 card (both songs and albums, final percentages, advanced/eliminated, branding, link to the next battle) is drawn in the browser with the canvas, never uploaded, and uses no album art. **Share to X** opens `x.com/intent/post` with the text and link filled in; X's web composer cannot take a picture from a link, so the card is also put on the clipboard (paste it into the post), with Save picture, Copy picture and, on phones, the system share sheet with the picture attached. Link previews on X use the site's one static preview image, since the site has no server to make one per matchup.
- **Stage Hop** (`/play`, `pages/Play.tsx`, `lib/game.ts`, side-view sprites in `lib/sprites.ts`): a one-tap runner built for phones; six members, identical abilities. The engine is pure and unit-tested, including a perfectly-timed bot that must survive three minutes on every layout. There is no unranked mode: every run is **today's run** (`0014_game_leaderboard.sql`), and the page needs the server's board to start (it shows a retry button when it cannot reach it). It is one stage for everyone: the stage is built from a seed made of the game day (midnight America/New_York) and from how far along it is, never from the frame rate, so every player gets exactly the same layout (tested). Scores go on a daily board under an automatic nickname (no free-text name). The game runs in the browser, so scores cannot be fully verified: the server must be told when a run starts, and refuses a score if the claimed game time is longer than the real time elapsed, if the score exceeds the distance for that time plus a cap on bonus per second, on a repeat submit, on a stale run or past 80 runs a day. That stops edited scores, not a determined cheater. **Ghosts and challenges** (`0015_game_ghosts.sql`, `lib/ghost.ts`): when a run becomes a fan's best of the day the browser also sends a recording (a flat list of whole numbers: distance, height and an in-air flag every tenth of a second; the runner never moves sideways on screen, so that is the whole run). The server checks its shape and limits (`_ghost_ok`) and ignores a bad one without affecting the score. `get_game_ghost('leader'|'mine')` and `get_game_challenge(run id)` return the recording with the nickname, member and score only; a challenge link is `/play?c=<run id>` and shows that fan's best run of the same day. Ghosts older than three days are deleted. Also on the Play page: synthesized sound (`lib/audio.ts`, no sound files), daily goals and streak (`lib/goals.ts`), run trails unlocked by lifetime picks (`lib/trails.ts`), and a share card for a run (`lib/shareRun.ts`). Goals, streak, lifetime picks, trail and the sound switch are kept in the anonymous account's metadata (`game_saved`), never on the device.
