-- LP SHOWDOWN · 0015 · Stage Hop ghosts and friend challenges
-- Everyone runs the same stage on a given day, so a recorded run can be replayed as a see-through "ghost" on that stage.
-- When a run becomes a fan's best of the day, the browser also hands in a recording of it: every tenth of a second, how far
-- along the stage the runner was, how high they were, and whether they were in the air (three whole numbers per sample).
-- Anyone can then race today's leader, their own best, or a friend's run that was shared as a link.
--
-- What is stored and shown: the recording, the member, the score and the automatic nickname, as on the board. Nothing else.
-- A challenge link carries the id of the run (an unguessable random id). The id opens that fan's best run of the day and nothing
-- more: no account id, no email. Ghosts of past days are deleted after three days; deleting an account erases its ghost.
--
-- A recording that does not look right (wrong shape, impossible numbers) is ignored: the score still counts, there is just no ghost.

create table if not exists public.game_ghosts (
  day        date not null,
  user_id    uuid not null references auth.users (id) on delete cascade,
  run_id     uuid not null,
  member     text not null,
  score      int  not null,
  samples    jsonb not null,                                      -- a flat list: dist, y, air, dist, y, air, ...
  created_at timestamptz not null default now(),
  primary key (day, user_id)
);
create index if not exists game_ghosts_run on public.game_ghosts (run_id);
alter table public.game_ghosts enable row level security;         -- no policy: invisible to clients
revoke all on public.game_ghosts from anon, authenticated;

-- Is this a sane recording for a run of p_secs game seconds? Whole numbers in range, in time order, no longer than the run.
create or replace function public._ghost_ok(p_ghost jsonb, p_secs numeric)
returns boolean language plpgsql immutable as $$
declare n int; bad boolean; last_d numeric; prev_d numeric := -1; i int;
begin
  if p_ghost is null or jsonb_typeof(p_ghost) <> 'array' then return false; end if;
  n := jsonb_array_length(p_ghost);
  if n < 6 or n > 6000 or n % 3 <> 0 then return false; end if;
  select bool_or(jsonb_typeof(e) <> 'number') into bad from jsonb_array_elements(p_ghost) e;
  if bad then return false; end if;
  -- ranges: dist 0 to 1e6, y -2000 to 2000, air 0 or 1
  for i in 0 .. n / 3 - 1 loop
    if (p_ghost ->> (i * 3))::numeric < prev_d or (p_ghost ->> (i * 3))::numeric > 1000000 or (p_ghost ->> (i * 3))::numeric < 0 then return false; end if;
    prev_d := (p_ghost ->> (i * 3))::numeric;
    if abs((p_ghost ->> (i * 3 + 1))::numeric) > 2000 then return false; end if;
    if (p_ghost ->> (i * 3 + 2))::numeric not in (0, 1) then return false; end if;
  end loop;
  last_d := (p_ghost ->> (n - 3))::numeric;
  -- one sample per tenth of a second, so no more samples than the run could have, and no farther than the run could go
  if n / 3 > p_secs * 10 + 5 then return false; end if;
  if last_d > public._game_distance(p_secs) + 30 then return false; end if;
  return true;
end $$;

-- The submit function now takes the recording too. (A new signature: the old one is dropped so a call is never ambiguous.)
drop function if exists public.submit_game_score(uuid, int, int, numeric);
create or replace function public.submit_game_score(p_run uuid, p_score int, p_picks int, p_secs numeric, p_ghost jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid(); r public.game_runs; v_elapsed numeric; v_max numeric; v_n int;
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
  if p_secs > v_elapsed + 2 then raise exception 'IMPOSSIBLE_RUN'; end if;
  v_max := floor(public._game_distance(p_secs) / 12) + ceil(8 * p_secs) + 25;
  if p_score > v_max or p_picks > 10 * p_secs + 10 then raise exception 'IMPOSSIBLE_SCORE'; end if;

  update public.game_runs set submitted = true where id = r.id;
  if p_score > 0 then
    insert into public.game_scores (day, user_id, member, score, picks, secs)
    values (r.day, uid, r.member, p_score, p_picks, p_secs)
    on conflict (day, user_id) do update
      set score = excluded.score, picks = excluded.picks, secs = excluded.secs, member = excluded.member, created_at = now()
      where excluded.score > public.game_scores.score;
    get diagnostics v_n = row_count;                                      -- 1 when this run is now the best of the day
    if v_n = 1 and public._ghost_ok(p_ghost, p_secs) then
      insert into public.game_ghosts (day, user_id, run_id, member, score, samples)
      values (r.day, uid, r.id, r.member, p_score, p_ghost)
      on conflict (day, user_id) do update
        set run_id = excluded.run_id, member = excluded.member, score = excluded.score, samples = excluded.samples, created_at = now();
    end if;
  end if;
  return public.get_game_board();
end $$;

-- Housekeeping now also drops old ghosts. (Replaces start_game_run from 0014, otherwise unchanged.)
create or replace function public.start_game_run(p_member text, p_day text)
returns uuid language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); d date := public._game_day(); v_id uuid; v_n int;
begin
  if uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_member is null or p_member not in ('mike', 'brad', 'joe', 'dave', 'emily', 'colin') then raise exception 'INVALID_MEMBER'; end if;
  if p_day is distinct from to_char(d, 'YYYY-MM-DD') then raise exception 'WRONG_DAY'; end if;
  select count(*) into v_n from public.game_runs where user_id = uid and day = d;
  if v_n >= 80 then raise exception 'TOO_MANY_RUNS'; end if;
  delete from public.game_runs where started_at < now() - interval '3 days';
  delete from public.game_ghosts where day < d - 3;
  insert into public.game_runs (user_id, day, member) values (uid, d, p_member) returning id into v_id;
  return v_id;
end $$;

-- A ghost to race today: p_which is 'leader' (the best score of the day) or 'mine'. Null when there is none yet.
create or replace function public.get_game_ghost(p_which text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); d date := public._game_day(); g public.game_ghosts;
begin
  if p_which = 'mine' then
    if uid is null then return null; end if;
    select * into g from public.game_ghosts where day = d and user_id = uid;
  elsif p_which = 'leader' then
    select gg.* into g from public.game_ghosts gg where gg.day = d order by gg.score desc, gg.created_at limit 1;
  else raise exception 'INVALID_GHOST'; end if;
  if g.user_id is null then return null; end if;
  return jsonb_build_object('name', public._game_handle(g.user_id), 'member', g.member, 'score', g.score, 'samples', g.samples,
                            'mine', coalesce(g.user_id = uid, false));
end $$;

-- A friend's challenge: the run id from a shared link opens that fan's best run of today. Null for an unknown or old link.
create or replace function public.get_game_challenge(p_run uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); d date := public._game_day(); v_user uuid; g public.game_ghosts;
begin
  select user_id into v_user from public.game_runs where id = p_run and day = d and submitted;
  if v_user is null then
    select user_id into v_user from public.game_ghosts where run_id = p_run and day = d;     -- the run record may be gone but the ghost is not
  end if;
  if v_user is null then return null; end if;
  select * into g from public.game_ghosts where day = d and user_id = v_user;
  if g.user_id is null then return null; end if;
  return jsonb_build_object('name', public._game_handle(g.user_id), 'member', g.member, 'score', g.score, 'samples', g.samples,
                            'mine', coalesce(g.user_id = uid, false));
end $$;

revoke all on function public._ghost_ok(jsonb, numeric), public.submit_game_score(uuid, int, int, numeric, jsonb), public.start_game_run(text, text),
  public.get_game_ghost(text), public.get_game_challenge(uuid) from public, anon, authenticated;
grant execute on function public.start_game_run(text, text) to authenticated;
grant execute on function public.submit_game_score(uuid, int, int, numeric, jsonb) to authenticated;
grant execute on function public.get_game_ghost(text) to anon, authenticated;
grant execute on function public.get_game_challenge(uuid) to anon, authenticated;
