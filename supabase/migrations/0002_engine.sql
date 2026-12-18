-- LP SHOWDOWN · 0002 · tournament engine, voting, public reads, admin operations
-- Convention: functions prefixed "_" are internal building blocks and are not callable by clients.

-- ───────────────────────────── helpers ─────────────────────────────
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;

create or replace function public._require_admin()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'NOT_AUTHORIZED'; end if;
end $$;

create or replace function public._song_json(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', s.id, 'slug', s.slug, 'title', s.title, 'featuring', s.featuring, 'album', s.album,
    'release_year', s.release_year, 'artwork_url', s.artwork_url, 'track_number', s.track_number)
  from public.songs s where s.id = p_id
$$;

-- ───────────────────────────── bracket construction ─────────────────────────────
-- Pairs p_songs in order: (1,2), (3,4) … With an odd count the last song receives a bye
-- (a pre-finalized row, so every round is a complete, auditable record).
create or replace function public._make_round(p_tournament uuid, p_round int, p_songs uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare n int := coalesce(array_length(p_songs, 1), 0); i int := 1; k int := 0;
begin
  while i + 1 <= n loop
    k := k + 1;
    insert into public.matchups (tournament_id, round_number, matchup_number, round_size, song_a_id, song_b_id, status)
    values (p_tournament, p_round, k, n, p_songs[i], p_songs[i + 1], 'scheduled');
    i := i + 2;
  end loop;
  if i = n then
    k := k + 1;
    insert into public.matchups (tournament_id, round_number, matchup_number, round_size, song_a_id, song_b_id,
                                 status, winner_song_id, finalized_at)
    values (p_tournament, p_round, k, n, p_songs[n], null, 'bye', p_songs[n], now());
  end if;
end $$;

-- Opens the next scheduled matchup. It runs from `max(boundary, start of today in ET)` until the next
-- ET midnight, so a matchup always gets a full voting day even after an outage.
create or replace function public._open_next(p_tournament uuid, p_boundary timestamptz, p_now timestamptz)
returns boolean language plpgsql security definer set search_path = public as $$
declare m public.matchups; v_start timestamptz;
begin
  select * into m from public.matchups
   where tournament_id = p_tournament and status = 'scheduled'
   order by round_number, matchup_number limit 1 for update;
  if not found then return false; end if;
  v_start := greatest(p_boundary, public.et_day_start(p_now));
  update public.matchups
     set status = 'open', starts_at = v_start, ends_at = public.et_next_midnight(v_start)
   where id = m.id;
  return true;
end $$;

-- Called right after a matchup finalizes: continue the round, build the next round, or crown a champion.
create or replace function public._advance(p_tournament uuid, p_boundary timestamptz, p_now timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare r int; winners uuid[];
begin
  select max(round_number) into r from public.matchups where tournament_id = p_tournament;
  if exists (select 1 from public.matchups where tournament_id = p_tournament and round_number = r and status = 'scheduled') then
    perform public._open_next(p_tournament, p_boundary, p_now);
    return;
  end if;
  select array_agg(winner_song_id order by matchup_number) into winners
    from public.matchups where tournament_id = p_tournament and round_number = r;
  if array_length(winners, 1) = 1 then
    update public.tournaments
       set status = 'completed', champion_song_id = winners[1], completed_at = p_now
     where id = p_tournament;
    return;
  end if;
  perform public._make_round(p_tournament, r + 1, winners);
  perform public._open_next(p_tournament, p_boundary, p_now);
end $$;

-- Finalizes one open matchup. Idempotent: anything that is not 'open' is left untouched and false is returned.
-- Ties (including 0–0) go to Song A, the song placed first in the bracket; the row records decided_by_tiebreak.
create or replace function public._finalize_matchup(p_id uuid, p_now timestamptz, p_boundary timestamptz)
returns boolean language plpgsql security definer set search_path = public as $$
declare m public.matchups; va int; vb int; w uuid; l uuid;
begin
  select * into m from public.matchups where id = p_id for update;
  if not found or m.status <> 'open' then return false; end if;

  select count(*) filter (where selected_song_id = m.song_a_id),
         count(*) filter (where selected_song_id = m.song_b_id)
    into va, vb from public.votes where matchup_id = m.id;

  if va >= vb then w := m.song_a_id; l := m.song_b_id; else w := m.song_b_id; l := m.song_a_id; end if;

  update public.matchups
     set status = 'finalized', winner_song_id = w, loser_song_id = l, decided_by_tiebreak = (va = vb),
         final_votes_a = va, final_votes_b = vb, finalized_at = p_now
   where id = m.id;

  perform public._advance(m.tournament_id, p_boundary, p_now);
  return true;
end $$;

-- ───────────────────────────── the scheduler tick ─────────────────────────────
-- Safe to call as often as you like, concurrently, and late. It
--   1. finalizes every open matchup whose deadline has passed (winner advances, loser is out),
--   2. opens the next matchup,
--   3. starts a tournament whose start time has arrived.
-- Paused tournaments are skipped entirely.
create or replace function public._tick(p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare tid uuid; m public.matchups; t public.tournaments; v_fin int := 0; v_open int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('lp-showdown-tick'));
  for tid in select id from public.tournaments where status = 'active' order by created_at loop
    loop
      select * into m from public.matchups
       where tournament_id = tid and status = 'open' and ends_at <= p_now
       order by ends_at limit 1 for update;
      exit when not found;
      if public._finalize_matchup(m.id, p_now, m.ends_at) then v_fin := v_fin + 1; end if;
    end loop;

    select * into t from public.tournaments where id = tid;
    if t.status = 'active' and t.started_at <= p_now
       and not exists (select 1 from public.matchups where tournament_id = tid and status = 'open') then
      if public._open_next(tid, t.started_at, p_now) then v_open := v_open + 1; end if;
    end if;
  end loop;
  return jsonb_build_object('finalized', v_fin, 'opened', v_open, 'ran_at', p_now);
end $$;

-- Entry point for pg_cron (and the admin "run now" button). Records a heartbeat for monitoring.
create or replace function public.run_tick()
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  r := public._tick(now());
  insert into public.engine_state (id, last_tick_at, last_result) values (1, now(), r)
  on conflict (id) do update set last_tick_at = excluded.last_tick_at, last_result = excluded.last_result;
  return r;
end $$;

-- ───────────────────────────── initialization ─────────────────────────────
create or replace function public._initialize_tournament(
  p_name text, p_seed text, p_include_bonus boolean, p_include_interludes boolean, p_start_at timestamptz
) returns uuid language plpgsql security definer set search_path = public as $$
declare tid uuid; ids uuid[]; v_start timestamptz := coalesce(p_start_at, now());
begin
  if exists (select 1 from public.tournaments where status in ('active', 'paused')) then
    raise exception 'TOURNAMENT_EXISTS';
  end if;
  -- Deterministic order: hash(seed, slug). Each song appears exactly once; same seed → same bracket.
  select array_agg(id order by md5(p_seed || ':' || slug), slug) into ids
    from public.songs
   where is_active and (p_include_bonus or not is_bonus_track) and (p_include_interludes or not is_interlude);
  if coalesce(array_length(ids, 1), 0) < 2 then raise exception 'NOT_ENOUGH_SONGS'; end if;

  insert into public.tournaments (name, status, seed, include_bonus, include_interludes, song_count, started_at)
  values (coalesce(nullif(btrim(p_name), ''), 'LP Showdown'), 'active', p_seed, p_include_bonus,
          p_include_interludes, array_length(ids, 1), v_start)
  returning id into tid;

  perform public._make_round(tid, 1, ids);
  perform public._tick(now());   -- opens matchup #1 right away if the start time has arrived
  return tid;
end $$;

-- ───────────────────────────── voting ─────────────────────────────
-- The only way for a client to cast a vote. Authorization and every rule are enforced here and in the
-- votes_guard trigger; the browser is never trusted.
create or replace function public.cast_vote(p_matchup_id uuid, p_song_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'AUTH_REQUIRED'; end if;
  -- Share-lock the matchup so finalization (which takes FOR UPDATE) waits for in-flight votes.
  perform 1 from public.matchups where id = p_matchup_id for share;
  if not found then raise exception 'MATCHUP_NOT_FOUND'; end if;
  begin
    insert into public.votes (matchup_id, user_id, selected_song_id) values (p_matchup_id, uid, p_song_id);
  exception when unique_violation then
    raise exception 'ALREADY_VOTED';
  end;
  return public._matchup_json(p_matchup_id, uid);
end $$;

-- ───────────────────────────── read models ─────────────────────────────
-- Vote distribution is only included for finalized matchups or for the caller's own voted matchup.
create or replace function public._matchup_json(p_id uuid, p_uid uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare m public.matchups; t public.tournaments; va int := 0; vb int := 0; mine uuid; show boolean; v_day int;
begin
  select * into m from public.matchups where id = p_id;
  if not found then return null; end if;
  select * into t from public.tournaments where id = m.tournament_id;

  if m.status = 'finalized' then
    va := coalesce(m.final_votes_a, 0); vb := coalesce(m.final_votes_b, 0);
  else
    select coalesce(votes_a, 0), coalesce(votes_b, 0) into va, vb from public.matchup_tallies where matchup_id = m.id;
    va := coalesce(va, 0); vb := coalesce(vb, 0);
  end if;
  if p_uid is not null then
    select selected_song_id into mine from public.votes where matchup_id = m.id and user_id = p_uid;
  end if;
  show := (m.status = 'finalized') or (mine is not null);

  select count(*) into v_day from public.matchups x
   where x.tournament_id = m.tournament_id and x.song_b_id is not null
     and (x.round_number, x.matchup_number) <= (m.round_number, m.matchup_number);

  return jsonb_build_object(
    'id', m.id, 'round_number', m.round_number, 'matchup_number', m.matchup_number,
    'round_size', m.round_size, 'stage', public._stage_label(m.round_size), 'day_number', v_day,
    'starts_at', m.starts_at, 'ends_at', m.ends_at, 'status', m.status,
    'voting_open', (t.status = 'active' and m.status = 'open' and now() >= m.starts_at and now() < m.ends_at),
    'voting_paused', (t.status = 'paused' and m.status = 'open'),
    'winner_song_id', m.winner_song_id, 'loser_song_id', m.loser_song_id,
    'decided_by_tiebreak', m.decided_by_tiebreak, 'finalized_at', m.finalized_at,
    'song_a', public._song_json(m.song_a_id), 'song_b', public._song_json(m.song_b_id),
    'total_votes', va + vb, 'my_vote', mine,
    'results', case when show then jsonb_build_object('votes_a', va, 'votes_b', vb) end
  );
end $$;

create or replace function public._tournament_json(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', t.id, 'name', t.name, 'status', t.status, 'started_at', t.started_at, 'completed_at', t.completed_at,
    'song_count', t.song_count, 'total_matchups', t.song_count - 1,
    'completed_matchups', (select count(*) from public.matchups m where m.tournament_id = t.id and m.status = 'finalized'),
    'champion', public._song_json(t.champion_song_id))
  from public.tournaments t where t.id = p_id
$$;

create or replace function public.get_home()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t public.tournaments; cur uuid; prev uuid; uid uuid := auth.uid();
begin
  select * into t from public.tournaments order by created_at desc limit 1;
  if not found then
    return jsonb_build_object('server_now', now(), 'tournament', null, 'current', null, 'previous', null);
  end if;
  select id into cur from public.matchups
   where tournament_id = t.id and status in ('open', 'scheduled') and song_b_id is not null
   order by (status = 'open') desc, round_number, matchup_number limit 1;
  select id into prev from public.matchups
   where tournament_id = t.id and status = 'finalized'
   order by round_number desc, matchup_number desc limit 1;
  return jsonb_build_object(
    'server_now', now(),
    'tournament', public._tournament_json(t.id),
    'current', case when cur is null then null else public._matchup_json(cur, uid) end,
    'previous', case when prev is null then null else public._matchup_json(prev, uid) end);
end $$;

create or replace function public.get_hall_of_fame()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t public.tournaments;
begin
  select * into t from public.tournaments order by created_at desc limit 1;
  if not found then return jsonb_build_object('tournament', null, 'entries', '[]'::jsonb); end if;
  return jsonb_build_object(
    'tournament', public._tournament_json(t.id),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id, 'round_number', x.round_number, 'matchup_number', x.matchup_number,
        'stage', public._stage_label(x.round_size), 'day_number', x.day_number,
        'starts_at', x.starts_at, 'ends_at', x.ends_at, 'finalized_at', x.finalized_at,
        'winner', public._song_json(x.winner_song_id), 'loser', public._song_json(x.loser_song_id),
        'winner_votes', case when x.winner_song_id = x.song_a_id then x.final_votes_a else x.final_votes_b end,
        'loser_votes',  case when x.winner_song_id = x.song_a_id then x.final_votes_b else x.final_votes_a end,
        'total_votes', x.final_votes_a + x.final_votes_b,
        'decided_by_tiebreak', x.decided_by_tiebreak) order by x.round_number, x.matchup_number)
      from (select m.*, row_number() over (order by m.round_number, m.matchup_number) as day_number
              from public.matchups m where m.tournament_id = t.id and m.song_b_id is not null) x
      where x.status = 'finalized'), '[]'::jsonb));
end $$;

create or replace function public.get_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t public.tournaments; v_votes bigint; v_done int; v_alive int; v_stage text;
        v_closest jsonb; v_biggest jsonb; v_albums jsonb; v_cur public.matchups;
begin
  select * into t from public.tournaments order by created_at desc limit 1;
  if not found then return jsonb_build_object('tournament', null); end if;

  select count(*) into v_votes from public.votes v join public.matchups m on m.id = v.matchup_id where m.tournament_id = t.id;
  select count(*) into v_done from public.matchups where tournament_id = t.id and status = 'finalized';
  v_alive := t.song_count - v_done;

  select * into v_cur from public.matchups where tournament_id = t.id and status = 'open' limit 1;
  v_stage := case when t.status = 'completed' then 'Champion crowned'
                  when v_cur.id is not null then public._stage_label(v_cur.round_size)
                  else 'Not started' end;

  select jsonb_build_object('matchup_id', x.id, 'stage', public._stage_label(x.round_size),
           'winner', public._song_json(x.winner_song_id), 'loser', public._song_json(x.loser_song_id),
           'winner_votes', x.wv, 'loser_votes', x.lv, 'total', x.wv + x.lv, 'margin', x.wv - x.lv)
    into v_closest
    from (select m.*,
                 case when m.winner_song_id = m.song_a_id then m.final_votes_a else m.final_votes_b end as wv,
                 case when m.winner_song_id = m.song_a_id then m.final_votes_b else m.final_votes_a end as lv
            from public.matchups m
           where m.tournament_id = t.id and m.status = 'finalized' and m.final_votes_a + m.final_votes_b > 0) x
   order by (x.wv - x.lv) asc, (x.wv + x.lv) desc, x.round_number, x.matchup_number limit 1;

  select jsonb_build_object('matchup_id', x.id, 'stage', public._stage_label(x.round_size),
           'winner', public._song_json(x.winner_song_id), 'loser', public._song_json(x.loser_song_id),
           'winner_votes', x.wv, 'loser_votes', x.lv, 'total', x.wv + x.lv, 'margin', x.wv - x.lv)
    into v_biggest
    from (select m.*,
                 case when m.winner_song_id = m.song_a_id then m.final_votes_a else m.final_votes_b end as wv,
                 case when m.winner_song_id = m.song_a_id then m.final_votes_b else m.final_votes_a end as lv
            from public.matchups m
           where m.tournament_id = t.id and m.status = 'finalized' and m.final_votes_a + m.final_votes_b > 0) x
   order by (x.wv - x.lv)::numeric / (x.wv + x.lv) desc, (x.wv + x.lv) desc, x.round_number, x.matchup_number limit 1;

  select coalesce(jsonb_agg(jsonb_build_object(
           'album', a.album, 'release_year', a.release_year, 'entered', a.entered, 'alive', a.alive, 'wins', a.wins)
           order by a.alive desc, a.wins desc, a.album_order), '[]'::jsonb)
    into v_albums
    from (select s.album, min(s.album_order) as album_order, min(s.release_year) as release_year,
                 count(*) as entered,
                 count(*) filter (where not exists (select 1 from public.matchups l where l.tournament_id = t.id and l.loser_song_id = s.id)) as alive,
                 coalesce(sum((select count(*) from public.matchups w where w.tournament_id = t.id and w.status = 'finalized' and w.winner_song_id = s.id)), 0)::int as wins
            from public.songs s
           where s.id in (select song_a_id from public.matchups where tournament_id = t.id
                          union select song_b_id from public.matchups where tournament_id = t.id and song_b_id is not null)
           group by s.album) a;

  return jsonb_build_object(
    'tournament', public._tournament_json(t.id),
    'total_votes', v_votes, 'completed_matchups', v_done, 'songs', t.song_count, 'songs_alive', v_alive,
    'stage', v_stage, 'champion', public._song_json(t.champion_song_id),
    'closest', v_closest, 'biggest_victory', v_biggest, 'albums', v_albums,
    'best_album', v_albums -> 0);
end $$;

-- ───────────────────────────── administration (every function checks is_admin()) ─────────────────────────────
create or replace function public.admin_import_songs(p_songs jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform public._require_admin();
  if jsonb_typeof(p_songs) <> 'array' then raise exception 'INVALID_INPUT'; end if;
  insert into public.songs (slug, title, featuring, album, album_order, release_year, artwork_url,
                            track_number, is_bonus_track, is_interlude, is_active)
  select x.slug, x.title, x.featuring, x.album, x.album_order, x.release_year, x.artwork_url,
         x.track_number, coalesce(x.is_bonus_track, false), coalesce(x.is_interlude, false), coalesce(x.is_active, true)
    from jsonb_to_recordset(p_songs) as x(slug text, title text, featuring text, album text, album_order smallint,
         release_year smallint, artwork_url text, track_number smallint, is_bonus_track boolean,
         is_interlude boolean, is_active boolean)
  on conflict (slug) do update set
    title = excluded.title, featuring = excluded.featuring, album = excluded.album,
    album_order = excluded.album_order, release_year = excluded.release_year, artwork_url = excluded.artwork_url,
    track_number = excluded.track_number, is_bonus_track = excluded.is_bonus_track,
    is_interlude = excluded.is_interlude, is_active = excluded.is_active;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.admin_initialize_tournament(
  p_name text, p_seed text, p_include_bonus boolean default false, p_include_interludes boolean default false,
  p_start_at timestamptz default null
) returns uuid language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  return public._initialize_tournament(p_name, coalesce(nullif(btrim(p_seed), ''), 'lp-showdown'),
                                       p_include_bonus, p_include_interludes, p_start_at);
end $$;

-- Pausing blocks votes and holds the scheduler. Resuming gives an overdue open matchup a fresh window
-- that runs to the next ET midnight.
create or replace function public.admin_set_paused(p_paused boolean)
returns text language plpgsql security definer set search_path = public as $$
declare t public.tournaments;
begin
  perform public._require_admin();
  select * into t from public.tournaments where status in ('active', 'paused');
  if not found then raise exception 'NO_LIVE_TOURNAMENT'; end if;
  if p_paused then
    update public.tournaments set status = 'paused' where id = t.id;
  else
    update public.tournaments set status = 'active' where id = t.id;
    update public.matchups set ends_at = public.et_next_midnight(now())
     where tournament_id = t.id and status = 'open' and ends_at <= now();
    perform public._tick(now());
  end if;
  return case when p_paused then 'paused' else 'active' end;
end $$;

-- Manual finalization for testing or recovery. Without p_force it simply runs the scheduler once
-- (processing anything overdue). With p_force it closes the open matchup immediately.
create or replace function public.admin_run_finalization(p_force boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare mid uuid;
begin
  perform public._require_admin();
  if not p_force then return public._tick(now()); end if;
  select m.id into mid from public.matchups m join public.tournaments t on t.id = m.tournament_id
   where m.status = 'open' and t.status in ('active', 'paused') limit 1;
  if mid is null then raise exception 'NO_OPEN_MATCHUP'; end if;
  perform public._finalize_matchup(mid, now(), now());
  return jsonb_build_object('forced', true, 'finalized', 1, 'ran_at', now());
end $$;

create or replace function public.admin_reset_tournament(p_confirm text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  if p_confirm is distinct from 'RESET' then raise exception 'CONFIRMATION_REQUIRED'; end if;
  delete from public.tournaments;   -- cascades to matchups, tallies and votes
end $$;

create or replace function public.admin_overview()
returns jsonb language plpgsql security definer set search_path = public as $$
declare t public.tournaments; cur public.matchups; v_cron boolean := false; es public.engine_state;
begin
  perform public._require_admin();
  select * into t from public.tournaments order by created_at desc limit 1;
  select * into es from public.engine_state where id = 1;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $q$select exists (select 1 from cron.job where jobname = 'lp-showdown-tick' and active)$q$ into v_cron;
  end if;
  if t.id is not null then
    select * into cur from public.matchups where tournament_id = t.id and status = 'open' limit 1;
  end if;
  return jsonb_build_object(
    'server_now', now(),
    'tournament', case when t.id is null then null else public._tournament_json(t.id) end,
    'tournament_config', case when t.id is null then null else
        jsonb_build_object('seed', t.seed, 'include_bonus', t.include_bonus, 'include_interludes', t.include_interludes) end,
    'current', case when cur.id is null then null else public._matchup_json(cur.id, null) end,
    'live', case when cur.id is null then null else
        (select jsonb_build_object('votes_a', coalesce(votes_a, 0), 'votes_b', coalesce(votes_b, 0))
           from (select 1) o left join public.matchup_tallies mt on mt.matchup_id = cur.id) end,
    'recent', coalesce((select jsonb_agg(public._matchup_json(r.id, null) order by r.round_number desc, r.matchup_number desc)
                          from (select id, round_number, matchup_number from public.matchups
                                 where tournament_id = t.id and status = 'finalized'
                                 order by round_number desc, matchup_number desc limit 15) r), '[]'::jsonb),
    'scheduled_remaining', (select count(*) from public.matchups where tournament_id = t.id and status = 'scheduled'),
    'songs_total', (select count(*) from public.songs),
    'songs_active', (select count(*) from public.songs where is_active),
    'songs', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'slug', slug, 'title', title, 'featuring', featuring,
              'album', album, 'album_order', album_order, 'release_year', release_year,
              'track_number', track_number, 'is_bonus_track', is_bonus_track, 'is_interlude', is_interlude,
              'is_active', is_active, 'artwork_url', artwork_url) order by album_order, track_number) from public.songs), '[]'::jsonb),
    'cron_scheduled', v_cron, 'last_tick_at', es.last_tick_at, 'last_tick_result', es.last_result);
end $$;
