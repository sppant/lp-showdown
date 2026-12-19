-- LP SHOWDOWN · 0011 · "Guess the winner": predictions and streaks
-- A fan guesses which song the crowd will pick, BEFORE voting (so they have never seen a percentage).
-- Guesses are immutable, one per matchup per user. The streak is derived from finished matchups, never stored.

create table if not exists public.predictions (
  matchup_id uuid not null references public.matchups (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,   -- deleting an account erases its guesses
  song_id    uuid not null references public.songs (id),
  created_at timestamptz not null default now(),
  primary key (matchup_id, user_id)
);
alter table public.predictions enable row level security;                 -- no policy: invisible to clients
revoke all on public.predictions from anon, authenticated;

create or replace function public._predictions_immutable()
returns trigger language plpgsql as $$
begin raise exception 'PREDICTION_IMMUTABLE'; end $$;
drop trigger if exists predictions_immutable on public.predictions;
create trigger predictions_immutable before update on public.predictions
  for each row execute function public._predictions_immutable();

-- The caller's guessing record: streak, best streak, accuracy, today's guess and last result.
create or replace function public.get_prediction_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  t public.tournaments; cur public.matchups; last_m public.matchups;
  r record; run int := 0; best int := 0; played int := 0; hits int := 0;
  cur_guess uuid; can_guess boolean := false; last_json jsonb; n_guess int; n_right int; last_guess uuid; v_day int;
begin
  if uid is null then
    return jsonb_build_object('streak', 0, 'best', 0, 'played', 0, 'correct', 0, 'current', null, 'last', null);
  end if;
  select * into t from public.tournaments order by created_at desc limit 1;
  if not found then
    return jsonb_build_object('streak', 0, 'best', 0, 'played', 0, 'correct', 0, 'current', null, 'last', null);
  end if;

  -- Walk the finished matchups oldest to newest: the run at the end is the current streak.
  for r in
    select m.winner_song_id, p.song_id as guess
      from public.matchups m
      left join public.predictions p on p.matchup_id = m.id and p.user_id = uid
     where m.tournament_id = t.id and m.status = 'finalized'
     order by m.round_number, m.matchup_number
  loop
    if r.guess is not null then played := played + 1; end if;
    if r.guess is not null and r.guess = r.winner_song_id then
      run := run + 1; hits := hits + 1; best := greatest(best, run);
    else
      run := 0;
    end if;
  end loop;

  select * into cur from public.matchups
   where tournament_id = t.id and status = 'open' and song_b_id is not null limit 1;
  if found then
    select song_id into cur_guess from public.predictions where matchup_id = cur.id and user_id = uid;
    can_guess := cur_guess is null
      and t.status = 'active' and now() >= cur.starts_at and now() < cur.ends_at
      and not exists (select 1 from public.votes v where v.matchup_id = cur.id and v.user_id = uid);
  end if;

  select * into last_m from public.matchups
   where tournament_id = t.id and status = 'finalized'
   order by round_number desc, matchup_number desc limit 1;
  if found then
    select song_id into last_guess from public.predictions where matchup_id = last_m.id and user_id = uid;
    select count(*), count(*) filter (where song_id = last_m.winner_song_id) into n_guess, n_right
      from public.predictions where matchup_id = last_m.id;
    select count(*) into v_day from public.matchups x
     where x.tournament_id = last_m.tournament_id and x.song_b_id is not null
       and (x.round_number, x.matchup_number) <= (last_m.round_number, last_m.matchup_number);
    last_json := jsonb_build_object(
      'matchup_id', last_m.id, 'day_number', v_day, 'winner_song_id', last_m.winner_song_id,
      'guess_song_id', last_guess, 'correct', last_guess is not null and last_guess = last_m.winner_song_id,
      -- only an aggregate, and only when enough fans guessed for it to say nothing about any one person
      'crowd_right_pct', case when n_guess >= 5 then round(100.0 * n_right / n_guess)::int end);
  end if;

  return jsonb_build_object(
    'streak', run, 'best', best, 'played', played, 'correct', hits,
    'current', case when cur.id is null then null
                    else jsonb_build_object('matchup_id', cur.id, 'guess_song_id', cur_guess, 'can_guess', can_guess) end,
    'last', last_json);
end $$;

create or replace function public.make_prediction(p_matchup_id uuid, p_song_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); m public.matchups; t public.tournaments;
begin
  if uid is null then raise exception 'AUTH_REQUIRED'; end if;
  -- Share-lock so finalization (FOR UPDATE) waits for in-flight guesses, like cast_vote.
  select * into m from public.matchups where id = p_matchup_id for share;
  if not found then raise exception 'MATCHUP_NOT_FOUND'; end if;
  select * into t from public.tournaments where id = m.tournament_id;
  if m.status <> 'open' or now() < m.starts_at or now() >= m.ends_at then raise exception 'VOTING_CLOSED'; end if;
  if t.status = 'paused' then raise exception 'VOTING_PAUSED'; end if;
  if p_song_id is distinct from m.song_a_id and p_song_id is distinct from m.song_b_id then raise exception 'INVALID_SONG'; end if;
  -- Once you have voted you have seen the percentages, so guessing is closed.
  if exists (select 1 from public.votes v where v.matchup_id = m.id and v.user_id = uid) then
    raise exception 'PREDICTION_CLOSED';
  end if;
  begin
    insert into public.predictions (matchup_id, user_id, song_id) values (m.id, uid, p_song_id);
  exception when unique_violation then
    raise exception 'ALREADY_PREDICTED';
  end;
  return public.get_prediction_stats();
end $$;

revoke all on function public._predictions_immutable(), public.get_prediction_stats(), public.make_prediction(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.get_prediction_stats(), public.make_prediction(uuid, uuid) to authenticated;
