-- LP SHOWDOWN · 0006 · privacy-friendly analytics
-- No cookies, no IP addresses, no user agents are stored. The country comes from the edge's own
-- `cf-ipcountry` header, read server-side (it cannot be spoofed from the page). "Unique visitor" is a
-- salted hash of IP + user agent that ROTATES EVERY DAY, so a person cannot be followed across days.
-- Clients can only append events through `track_event`; only admins can read them (`admin_analytics`).

alter table public.votes add column if not exists country text check (country ~ '^[A-Z]{2}$');

-- ───────────────────────────── request helpers ─────────────────────────────
create or replace function public._req_header(p_name text)
returns text language sql stable as $$
  select nullif(current_setting('request.headers', true), '')::json ->> p_name
$$;

create or replace function public._request_country()
returns text language sql stable as $$
  select case when upper(h) ~ '^[A-Z]{2}$' and upper(h) not in ('XX', 'T1') then upper(h) end
    from (select public._req_header('cf-ipcountry') as h) x
$$;

create table if not exists public.analytics_secret (
  id   boolean primary key default true check (id),
  salt text not null default (gen_random_uuid()::text || gen_random_uuid()::text)
);
insert into public.analytics_secret (id) values (true) on conflict do nothing;

create table if not exists public.analytics_events (
  id            bigint generated always as identity primary key,
  at            timestamptz not null default now(),
  kind          text not null check (kind in ('pageview','visit','listen','signin_started','signed_in','vote')),
  path          text check (char_length(path) <= 120),
  country       text check (country ~ '^[A-Z]{2}$'),
  device        text check (device in ('mobile','tablet','desktop')),
  browser       text check (browser in ('chrome','safari','firefox','edge','other')),
  referrer_host text check (char_length(referrer_host) <= 80),
  visitor       text,        -- salted, daily-rotating hash; never an IP address
  matchup_id    uuid,
  song_id       uuid
);
create index if not exists analytics_events_at_idx      on public.analytics_events (at desc);
create index if not exists analytics_events_visitor_idx on public.analytics_events (visitor, at desc);
create index if not exists analytics_events_kind_idx    on public.analytics_events (kind, at desc);

-- Internal writer shared by `track_event` (client events) and the vote trigger (server-observed votes).
create or replace function public._log_event(p_kind text, p_path text, p_referrer text, p_matchup uuid, p_song uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  ua      text := coalesce(public._req_header('user-agent'), '');
  ip      text := coalesce(nullif(trim(split_part(coalesce(public._req_header('x-forwarded-for'), ''), ',', 1)), ''),
                           public._req_header('cf-connecting-ip'), '');
  v_hash  text;
  v_path  text;
  v_ref   text;
begin
  v_hash := case when ua = '' and ip = '' then null else
    md5((select salt from public.analytics_secret) || ':' || ((now() at time zone 'America/New_York')::date)::text || ':' || ip || ':' || ua) end;

  -- Flood protection: one visitor may log at most 60 events a minute; the rest are dropped silently.
  if v_hash is not null and (select count(*) from public.analytics_events
                              where visitor = v_hash and at > now() - interval '1 minute') >= 60 then
    return;
  end if;

  v_path := case when p_path ~ '^/[A-Za-z0-9/_.-]{0,100}$' then p_path when p_path is null then null else '/other' end;
  v_ref  := case when p_referrer ~ '^[a-z0-9.-]{1,80}$' then p_referrer end;

  insert into public.analytics_events (kind, path, country, device, browser, referrer_host, visitor, matchup_id, song_id)
  values (p_kind, v_path, public._request_country(),
          case when ua = '' then null when ua ~* 'ipad|tablet' then 'tablet' when ua ~* 'mobi|iphone|android' then 'mobile' else 'desktop' end,
          case when ua = '' then null when ua ~* 'edg/|edga/|edgios/' then 'edge' when ua ~* 'firefox|fxios' then 'firefox'
               when ua ~* 'opr/|opera' then 'other' when ua ~* 'chrome|crios' then 'chrome' when ua ~* 'safari' then 'safari' else 'other' end,
          v_ref, v_hash, p_matchup, p_song);
end $$;

create or replace function public.track_event(p_kind text, p_path text default null, p_referrer text default null, p_song uuid default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  -- 'vote' is recorded by the database itself and cannot be claimed by a client.
  if p_kind not in ('pageview','visit','listen','signin_started','signed_in') then return; end if;
  perform public._log_event(p_kind, p_path, p_referrer, null, p_song);
end $$;

-- ───────────────────────────── votes: where they come from ─────────────────────────────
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
  new.country := public._request_country();   -- server-derived; any client-supplied value is overwritten
  return new;
end $$;

create or replace function public._votes_analytics()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public._log_event('vote', null, null, new.matchup_id, new.selected_song_id);
  return new;
end $$;
drop trigger if exists votes_analytics on public.votes;
create trigger votes_analytics after insert on public.votes
  for each row execute function public._votes_analytics();

-- ───────────────────────────── public: where the votes come from ─────────────────────────────
create or replace function public.get_audience()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'countries', coalesce((select jsonb_agg(jsonb_build_object('country', country, 'votes', n) order by n desc, country)
                             from (select country, count(*)::int n from public.votes where country is not null group by country) c), '[]'::jsonb),
    'unknown_votes', (select count(*)::int from public.votes where country is null),
    'total_votes',   (select count(*)::int from public.votes))
$$;

-- ───────────────────────────── admin: the dashboard ─────────────────────────────
create or replace function public.admin_analytics(p_days int default 14)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  d      int := least(greatest(coalesce(p_days, 14), 1), 90);
  today  date := (now() at time zone 'America/New_York')::date;
  since  timestamptz;
  r      jsonb;
begin
  perform public._require_admin();
  since := (today - (d - 1))::timestamp at time zone 'America/New_York';

  with ev as (
    select e.*, (e.at at time zone 'America/New_York')::date as day,
           extract(hour from e.at at time zone 'America/New_York')::int as hr,
           e.visitor || (e.at at time zone 'America/New_York')::date::text as vday
      from public.analytics_events e where e.at >= since),
  series as (
    select (today - i) as day,
           count(*) filter (where ev.kind = 'pageview')                         as pageviews,
           count(distinct ev.vday) filter (where ev.kind = 'pageview')          as visitors,
           count(*) filter (where ev.kind = 'vote')                             as votes,
           count(*) filter (where ev.kind = 'listen')                           as listens
      from generate_series(0, d - 1) i left join ev on ev.day = today - i
     group by i order by (today - i)),
  countries as (
    select coalesce(country, '??') as country,
           count(distinct vday) filter (where kind = 'pageview') as visitors,
           count(*) filter (where kind = 'pageview')             as pageviews,
           count(*) filter (where kind = 'vote')                 as votes
      from ev group by 1 order by visitors desc, pageviews desc, votes desc limit 40),
  hours as (select hr, count(*) n from ev where kind = 'pageview' group by hr),
  devices as (select coalesce(device, 'unknown') k, count(distinct vday) n from ev where kind = 'pageview' group by 1 order by n desc),
  browsers as (select coalesce(browser, 'unknown') k, count(distinct vday) n from ev where kind = 'pageview' group by 1 order by n desc),
  referrers as (select coalesce(referrer_host, 'direct') k, count(*) n from ev where kind = 'visit' group by 1 order by n desc limit 10),
  pages as (select coalesce(path, '/') k, count(*) n from ev where kind = 'pageview' group by 1 order by n desc limit 8),
  previews as (
    select s.title, s.album, count(*)::int n from ev join public.songs s on s.id = ev.song_id
     where ev.kind = 'listen' group by s.title, s.album order by n desc, s.title limit 8),
  funnel as (
    select count(distinct vday) filter (where kind = 'pageview')       as visited,
           count(distinct vday) filter (where kind = 'listen')         as listened,
           count(distinct vday) filter (where kind = 'signin_started') as signin_started,
           count(distinct vday) filter (where kind = 'signed_in')      as signed_in,
           count(distinct vday) filter (where kind = 'vote')           as voted
      from ev)
  select jsonb_build_object(
    'days', d,
    'server_now', now(),
    'online_now', (select count(distinct visitor) from public.analytics_events where at > now() - interval '5 minutes'),
    'first_event_at', (select min(at) from public.analytics_events),
    'series',    (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'pageviews', pageviews, 'visitors', visitors, 'votes', votes, 'listens', listens) order by day), '[]') from series),
    'countries', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from countries c),
    'hours',     (select coalesce(jsonb_agg(jsonb_build_object('hour', hr, 'n', n) order by hr), '[]') from hours),
    'devices',   (select coalesce(jsonb_agg(jsonb_build_object('name', k, 'n', n)), '[]') from devices),
    'browsers',  (select coalesce(jsonb_agg(jsonb_build_object('name', k, 'n', n)), '[]') from browsers),
    'referrers', (select coalesce(jsonb_agg(jsonb_build_object('name', k, 'n', n)), '[]') from referrers),
    'pages',     (select coalesce(jsonb_agg(jsonb_build_object('name', k, 'n', n)), '[]') from pages),
    'previews',  (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from previews p),
    'funnel',    (select to_jsonb(f) from funnel f)
  ) into r;
  return r;
end $$;

-- ───────────────────────────── privileges ─────────────────────────────
alter table public.analytics_events enable row level security;   -- no policy: invisible to clients
alter table public.analytics_secret enable row level security;   -- no policy: invisible to clients
revoke all on public.analytics_events, public.analytics_secret from anon, authenticated;

revoke all on function public._req_header(text), public._request_country(),
              public._log_event(text, text, text, uuid, uuid), public._votes_analytics(),
              public.track_event(text, text, text, uuid), public.get_audience(), public.admin_analytics(int)
  from public, anon, authenticated;
grant execute on function public.track_event(text, text, text, uuid) to anon, authenticated;
grant execute on function public.get_audience()                      to anon, authenticated;
grant execute on function public.admin_analytics(int)                to authenticated;
