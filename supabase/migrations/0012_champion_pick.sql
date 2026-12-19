-- LP SHOWDOWN · 0012 · "Who wins it all?": one locked champion pick per fan
-- A fan picks the song they think wins the whole tournament. One pick, immutable. Picks close once the field is down
-- to 32 songs, so a late pick cannot simply be the obvious favourite. Only aggregate counts are ever public.

create table if not exists public.champion_picks (
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,   -- deleting an account erases its pick
  song_id       uuid not null references public.songs (id),
  created_at    timestamptz not null default now(),
  primary key (tournament_id, user_id)
);
alter table public.champion_picks enable row level security;               -- no policy: invisible to clients
revoke all on public.champion_picks from anon, authenticated;

create or replace function public._champion_picks_immutable()
returns trigger language plpgsql as $$
begin raise exception 'PICK_IMMUTABLE'; end $$;
drop trigger if exists champion_picks_immutable on public.champion_picks;
create trigger champion_picks_immutable before update on public.champion_picks
  for each row execute function public._champion_picks_immutable();

-- Songs that entered the tournament and have not lost a matchup.
create or replace function public._alive_song_ids(p_tid uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select s.id
    from public.songs s
   where s.id in (select song_a_id from public.matchups where tournament_id = p_tid
                  union select song_b_id from public.matchups where tournament_id = p_tid and song_b_id is not null)
     and not exists (select 1 from public.matchups l where l.tournament_id = p_tid and l.loser_song_id = s.id)
$$;

create or replace function public.get_champion_board()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  t public.tournaments;
  v_close constant int := 32;
  v_alive int; v_open boolean; v_my uuid; v_total int;
begin
  select * into t from public.tournaments order by created_at desc limit 1;
  if not found then
    return jsonb_build_object('open', false, 'close_at_alive', v_close, 'alive_now', 0, 'total_picks', 0,
                              'my_pick', null, 'alive_song_ids', '[]'::jsonb, 'top', '[]'::jsonb);
  end if;
  select count(*) into v_alive from public._alive_song_ids(t.id);
  v_open := t.status <> 'completed' and v_alive >= v_close;
  if uid is not null then
    select song_id into v_my from public.champion_picks where tournament_id = t.id and user_id = uid;
  end if;
  select count(*) into v_total from public.champion_picks where tournament_id = t.id;

  return jsonb_build_object(
    'open', v_open, 'close_at_alive', v_close, 'alive_now', v_alive, 'total_picks', v_total,
    'my_pick', case when v_my is null then null else jsonb_build_object(
        'song', public._song_json(v_my),
        'alive', exists (select 1 from public._alive_song_ids(t.id) a(id) where a.id = v_my),
        'is_champion', coalesce(t.champion_song_id = v_my, false)) end,
    'alive_song_ids', case when v_open
        then (select coalesce(jsonb_agg(a.id), '[]'::jsonb) from public._alive_song_ids(t.id) a(id)) else '[]'::jsonb end,
    -- the ten most-picked songs: counts only, never who picked
    'top', (select coalesce(jsonb_agg(to_jsonb(x) order by x.picks desc, x.title), '[]'::jsonb)
              from (select p.song_id, s.title, s.album, count(*)::int as picks,
                           exists (select 1 from public._alive_song_ids(t.id) a(id) where a.id = p.song_id) as alive,
                           coalesce(t.champion_song_id = p.song_id, false) as is_champion
                      from public.champion_picks p join public.songs s on s.id = p.song_id
                     where p.tournament_id = t.id
                     group by p.song_id, s.title, s.album
                     order by count(*) desc, s.title limit 10) x));
end $$;

create or replace function public.pick_champion(p_song_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); t public.tournaments; v_alive int;
begin
  if uid is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into t from public.tournaments order by created_at desc limit 1;
  if not found then raise exception 'NO_LIVE_TOURNAMENT'; end if;
  select count(*) into v_alive from public._alive_song_ids(t.id);
  if t.status = 'completed' or v_alive < 32 then raise exception 'PICKS_CLOSED'; end if;
  if not exists (select 1 from public._alive_song_ids(t.id) a(id) where a.id = p_song_id) then raise exception 'INVALID_SONG'; end if;
  begin
    insert into public.champion_picks (tournament_id, user_id, song_id) values (t.id, uid, p_song_id);
  exception when unique_violation then
    raise exception 'ALREADY_PICKED';
  end;
  return public.get_champion_board();
end $$;

revoke all on function public._champion_picks_immutable(), public._alive_song_ids(uuid), public.get_champion_board(), public.pick_champion(uuid)
  from public, anon, authenticated;
grant execute on function public.get_champion_board() to anon, authenticated;
grant execute on function public.pick_champion(uuid) to authenticated;
