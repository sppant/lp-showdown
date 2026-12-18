-- LP SHOWDOWN · 0001 · schema, constraints, time helpers
-- Everything the tournament needs lives in PostgreSQL. Clients never write to these tables directly.

-- ───────────────────────────── time helpers ─────────────────────────────
-- The voting deadline is "the next midnight in America/New_York". Using the IANA zone (not a fixed
-- UTC offset) means daylight-saving transitions are handled by PostgreSQL's tz database.
create or replace function public.et_day_start(ts timestamptz)
returns timestamptz language sql stable as $$
  select ((ts at time zone 'America/New_York')::date)::timestamp at time zone 'America/New_York'
$$;

create or replace function public.et_next_midnight(ts timestamptz)
returns timestamptz language sql stable as $$
  select (((ts at time zone 'America/New_York')::date + 1)::timestamp) at time zone 'America/New_York'
$$;

create or replace function public._stage_label(p_round_size int)
returns text language sql immutable as $$
  select case
    when p_round_size <= 2 then 'Final'
    when p_round_size <= 4 then 'Semifinals'
    when p_round_size <= 8 then 'Quarterfinals'
    else 'Round of ' || p_round_size
  end
$$;

-- ───────────────────────────── songs ─────────────────────────────
create table if not exists public.songs (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique,
  title          text not null check (length(btrim(title)) > 0),
  featuring      text,
  album          text not null,
  album_order    smallint not null,
  release_year   smallint not null check (release_year between 1990 and 2100),
  artwork_url    text,                       -- configurable later; the UI falls back to original generated art
  track_number   smallint not null check (track_number > 0),
  is_bonus_track boolean not null default false,
  is_interlude   boolean not null default false,  -- instrumental / spoken sample / transitional piece
  is_active      boolean not null default true,   -- admin switch: false = never enters a bracket
  created_at     timestamptz not null default now(),
  unique (album, track_number)
);

-- ───────────────────────────── tournaments ─────────────────────────────
create table if not exists public.tournaments (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null,
  status             text not null default 'active' check (status in ('active', 'paused', 'completed')),
  seed               text not null,           -- makes the initial bracket order deterministic & reproducible
  include_bonus      boolean not null,
  include_interludes boolean not null,
  song_count         int not null check (song_count >= 2),
  started_at         timestamptz not null,
  completed_at       timestamptz,
  champion_song_id   uuid references public.songs (id),
  created_at         timestamptz not null default now()
);
-- At most one tournament may be live (active or paused) at any time.
create unique index if not exists tournaments_one_live on public.tournaments ((true)) where status in ('active', 'paused');

-- ───────────────────────────── matchups ─────────────────────────────
create table if not exists public.matchups (
  id                  uuid primary key default gen_random_uuid(),
  tournament_id       uuid not null references public.tournaments (id) on delete cascade,
  round_number        int not null check (round_number >= 1),
  matchup_number      int not null check (matchup_number >= 1),
  round_size          int not null check (round_size >= 2),     -- songs that entered this round
  song_a_id           uuid not null references public.songs (id),
  song_b_id           uuid references public.songs (id),        -- null only for a bye
  starts_at           timestamptz,
  ends_at             timestamptz,
  status              text not null default 'scheduled' check (status in ('scheduled', 'open', 'finalized', 'bye')),
  winner_song_id      uuid references public.songs (id),
  loser_song_id       uuid references public.songs (id),
  decided_by_tiebreak boolean not null default false,
  final_votes_a       int,                                       -- written once, at finalization
  final_votes_b       int,
  finalized_at        timestamptz,
  created_at          timestamptz not null default now(),
  unique (tournament_id, round_number, matchup_number),
  check (song_b_id is null or song_a_id <> song_b_id),
  check ((status = 'bye') = (song_b_id is null)),
  check (status not in ('open', 'finalized') or (starts_at is not null and ends_at is not null and ends_at > starts_at)),
  check (status <> 'finalized' or (winner_song_id is not null and loser_song_id is not null and finalized_at is not null
                                   and final_votes_a is not null and final_votes_b is not null)),
  check (winner_song_id is null or winner_song_id in (song_a_id, song_b_id)),
  check (loser_song_id is null or loser_song_id in (song_a_id, song_b_id))
);
create unique index if not exists matchups_one_open on public.matchups (tournament_id) where status = 'open';
create unique index if not exists matchups_song_a_once_per_round on public.matchups (tournament_id, round_number, song_a_id);
create unique index if not exists matchups_song_b_once_per_round on public.matchups (tournament_id, round_number, song_b_id) where song_b_id is not null;
create index if not exists matchups_status_idx on public.matchups (tournament_id, status, ends_at);

-- Finalized and bye rows are history: nobody (not even a buggy query) edits them.
create or replace function public._matchups_immutable()
returns trigger language plpgsql as $$
begin
  if old.status in ('finalized', 'bye') then
    raise exception 'MATCHUP_IMMUTABLE' using detail = 'Finalized matchups cannot be modified.';
  end if;
  return new;
end $$;
drop trigger if exists matchups_immutable on public.matchups;
create trigger matchups_immutable before update on public.matchups
  for each row execute function public._matchups_immutable();

-- ───────────────────────────── votes ─────────────────────────────
create table if not exists public.votes (
  id               uuid primary key default gen_random_uuid(),
  matchup_id       uuid not null references public.matchups (id) on delete cascade,
  user_id          uuid not null references auth.users (id) on delete cascade,
  selected_song_id uuid not null references public.songs (id),
  created_at       timestamptz not null default now(),
  unique (matchup_id, user_id)                       -- one vote per user per matchup
);
create index if not exists votes_matchup_song_idx on public.votes (matchup_id, selected_song_id);

-- Live tallies are kept apart from `matchups` so the public can never read a running distribution.
create table if not exists public.matchup_tallies (
  matchup_id uuid primary key references public.matchups (id) on delete cascade,
  votes_a    int not null default 0,
  votes_b    int not null default 0
);

-- Server-side guard: whatever path inserts a vote (RPC, SQL console, future code) hits these rules.
create or replace function public._votes_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare m public.matchups; t public.tournaments;
begin
  select * into m from public.matchups where id = new.matchup_id;
  if not found then raise exception 'MATCHUP_NOT_FOUND'; end if;
  select * into t from public.tournaments where id = m.tournament_id;
  if t.status = 'paused' then raise exception 'VOTING_PAUSED'; end if;
  if t.status <> 'active' or m.status <> 'open' or now() < m.starts_at or now() >= m.ends_at then
    raise exception 'VOTING_CLOSED';
  end if;
  if new.selected_song_id is distinct from m.song_a_id and new.selected_song_id is distinct from m.song_b_id then
    raise exception 'INVALID_SONG';
  end if;
  return new;
end $$;
drop trigger if exists votes_guard on public.votes;
create trigger votes_guard before insert on public.votes
  for each row execute function public._votes_guard();

create or replace function public._votes_immutable()
returns trigger language plpgsql as $$
begin raise exception 'VOTE_IMMUTABLE'; end $$;
drop trigger if exists votes_no_update on public.votes;
create trigger votes_no_update before update on public.votes
  for each row execute function public._votes_immutable();

create or replace function public._votes_tally()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.matchup_tallies (matchup_id, votes_a, votes_b)
  select m.id, (new.selected_song_id = m.song_a_id)::int, (new.selected_song_id = m.song_b_id)::int
  from public.matchups m where m.id = new.matchup_id
  on conflict (matchup_id) do update
    set votes_a = public.matchup_tallies.votes_a + excluded.votes_a,
        votes_b = public.matchup_tallies.votes_b + excluded.votes_b;
  return new;
end $$;
drop trigger if exists votes_tally on public.votes;
create trigger votes_tally after insert on public.votes
  for each row execute function public._votes_tally();

-- ───────────────────────────── admin + scheduler bookkeeping ─────────────────────────────
create table if not exists public.admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.engine_state (
  id           int primary key check (id = 1),
  last_tick_at timestamptz,
  last_result  jsonb
);
