-- LP SHOWDOWN · 0014 · Stage Hop daily run: a leaderboard that is checked on the server
-- Everyone plays the same stage on a given day (the day changes at midnight America/New_York, like the daily battle).
-- A fan's best score for the day goes on that day's board under an AUTOMATIC nickname (two words and two digits, derived from
-- their anonymous account id). There is no free-text name, so there is nothing to moderate and nothing personal to show.
--
-- Honest limits: the game itself runs in the fan's browser, so the server cannot replay it. What it does check:
--   * a run must be started on the server first (the server notes the time), and is submitted once;
--   * the game time claimed cannot be longer than the real time that has passed since the run started;
--   * the score cannot be more than the distance covered in that time plus a generous cap on bonus metres per second;
--   * limits on runs per day, and on how long a started run stays valid.
-- This stops edited or made-up scores and mass-posting. It cannot stop someone who plays a legitimate-looking run with a
-- tool; for a fan game with no prizes that is an accepted trade-off.

create table if not exists public.game_runs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,   -- deleting an account erases its runs
  day        date not null,
  member     text not null,
  started_at timestamptz not null default now(),
  submitted  boolean not null default false
);
create index if not exists game_runs_user_day on public.game_runs (user_id, day);
create index if not exists game_runs_started on public.game_runs (started_at);
alter table public.game_runs enable row level security;                    -- no policy: invisible to clients
revoke all on public.game_runs from anon, authenticated;

create table if not exists public.game_scores (
  day        date not null,
  user_id    uuid not null references auth.users (id) on delete cascade,   -- deleting an account erases its scores
  member     text not null,
  score      int  not null check (score between 0 and 200000),
  picks      int  not null check (picks >= 0),
  secs       numeric not null check (secs > 0),
  created_at timestamptz not null default now(),
  primary key (day, user_id)
);
create index if not exists game_scores_board on public.game_scores (day, score desc, created_at);
alter table public.game_scores enable row level security;                  -- no policy: invisible to clients
revoke all on public.game_scores from anon, authenticated;

-- The game's day: midnight to midnight in America/New_York.
create or replace function public._game_day(p_at timestamptz default now())
returns date language sql stable as $$ select (p_at at time zone 'America/New_York')::date $$;

-- Two words and two digits, always the same for the same account. Not reversible to the account.
create or replace function public._game_handle(p_user uuid)
returns text language sql immutable as $$
  select (array['Loud','Fast','Electric','Neon','Wild','Static','Crimson','Lucky','Silent','Rapid','Burning','Golden','Dusty','Faded','Midnight','Cosmic'])
           [1 + get_byte(decode(md5(p_user::text), 'hex'), 0) % 16]
      || (array['Echo','Pick','Amp','Riff','Roadie','Bassline','Encore','Fader','Feedback','Chorus','Verse','Mosh','Spark','Siren','Tempo','Strobe'])
           [1 + get_byte(decode(md5(p_user::text), 'hex'), 1) % 16]
      || lpad(((get_byte(decode(md5(p_user::text), 'hex'), 2) * 256 + get_byte(decode(md5(p_user::text), 'hex'), 3)) % 100)::text, 2, '0')
$$;

-- Distance covered by game time t (seconds): speed is 150 + 4.5 t up to 330, as in the game. Twelve units of distance score one point.
create or replace function public._game_distance(p_secs numeric)
returns numeric language sql immutable as $$
  select case when p_secs <= 40 then 150 * p_secs + 2.25 * p_secs * p_secs else 9600 + 330 * (p_secs - 40) end
$$;

-- The board for a day: the top 20, plus the caller's own place when they have a score. Only nicknames, members and scores.
create or replace function public.get_game_board()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  d date := public._game_day();
  v_top jsonb; v_mine jsonb; v_total int;
begin
  select count(*) into v_total from public.game_scores where day = d;
  select coalesce(jsonb_agg(jsonb_build_object('rank', r.rank, 'name', public._game_handle(r.user_id), 'member', r.member,
                                               'score', r.score, 'mine', coalesce(r.user_id = uid, false)) order by r.rank, r.created_at), '[]'::jsonb)
    into v_top
    from (select s.*, rank() over (order by s.score desc, s.created_at) as rank from public.game_scores s where s.day = d) r
   where r.rank <= 20;
  if uid is not null then
    select jsonb_build_object('rank', r.rank, 'name', public._game_handle(r.user_id), 'member', r.member, 'score', r.score)
      into v_mine
      from (select s.*, rank() over (order by s.score desc, s.created_at) as rank from public.game_scores s where s.day = d) r
     where r.user_id = uid;
  end if;
  return jsonb_build_object('day', to_char(d, 'YYYY-MM-DD'), 'total', v_total, 'top', v_top, 'mine', v_mine,
                            'my_name', case when uid is null then null else public._game_handle(uid) end);
end $$;

-- Starts a ranked run. The day must be the current game day, so a stale page cannot post to the wrong board.
create or replace function public.start_game_run(p_member text, p_day text)
returns uuid language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); d date := public._game_day(); v_id uuid; v_n int;
begin
  if uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_member is null or p_member not in ('mike', 'brad', 'joe', 'dave', 'emily', 'colin') then raise exception 'INVALID_MEMBER'; end if;
  if p_day is distinct from to_char(d, 'YYYY-MM-DD') then raise exception 'WRONG_DAY'; end if;
  select count(*) into v_n from public.game_runs where user_id = uid and day = d;
  if v_n >= 80 then raise exception 'TOO_MANY_RUNS'; end if;
  delete from public.game_runs where started_at < now() - interval '3 days';      -- housekeeping
  insert into public.game_runs (user_id, day, member) values (uid, d, p_member) returning id into v_id;
  return v_id;
end $$;

-- Hands in a finished run. Keeps the fan's best score of the day. Returns the board.
create or replace function public.submit_game_score(p_run uuid, p_score int, p_picks int, p_secs numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid(); r public.game_runs; v_elapsed numeric; v_max numeric;
begin
  if uid is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into r from public.game_runs where id = p_run and user_id = uid for update;
  if not found then raise exception 'INVALID_RUN'; end if;
  if r.submitted then raise exception 'ALREADY_SUBMITTED'; end if;
  if p_score is null or p_picks is null or p_secs is null or p_score < 0 or p_picks < 0 or p_secs <= 0 or p_secs > 3600 then
    raise exception 'INVALID_SCORE';
  end if;
  v_elapsed := extract(epoch from (now() - r.started_at));
  if v_elapsed > 3 * 3600 then raise exception 'RUN_EXPIRED'; end if;
  -- the game clock cannot run faster than the real one (slow-motion runs it slower)
  if p_secs > v_elapsed + 2 then raise exception 'IMPOSSIBLE_RUN'; end if;
  -- distance points plus a generous cap on bonus metres: at most 8 a second, and 25 more
  v_max := floor(public._game_distance(p_secs) / 12) + ceil(8 * p_secs) + 25;
  if p_score > v_max or p_picks > 10 * p_secs + 10 then raise exception 'IMPOSSIBLE_SCORE'; end if;

  update public.game_runs set submitted = true where id = r.id;
  if p_score > 0 then
    insert into public.game_scores (day, user_id, member, score, picks, secs)
    values (r.day, uid, r.member, p_score, p_picks, p_secs)
    on conflict (day, user_id) do update
      set score = excluded.score, picks = excluded.picks, secs = excluded.secs, member = excluded.member, created_at = now()
      where excluded.score > public.game_scores.score;
  end if;
  return public.get_game_board();
end $$;

revoke all on function public._game_day(timestamptz), public._game_handle(uuid), public._game_distance(numeric),
  public.get_game_board(), public.start_game_run(text, text), public.submit_game_score(uuid, int, int, numeric)
  from public, anon, authenticated;
grant execute on function public.get_game_board() to anon, authenticated;
grant execute on function public.start_game_run(text, text) to authenticated;
grant execute on function public.submit_game_score(uuid, int, int, numeric) to authenticated;
