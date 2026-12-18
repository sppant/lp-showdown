-- LP SHOWDOWN · 0010 · instant voting: per-network vote cap
-- Fans vote without an email (an anonymous Supabase session is created on their first tap), so the database
-- also limits how many votes one network address can cast per matchup.

-- The client address as the edge saw it. Cloudflare's own header cannot be forged by a visitor; the first
-- X-Forwarded-For entry can, so only the LAST entry (added by the proxy) is used as a fallback.
create or replace function public._client_ip()
returns text language sql stable as $$
  select coalesce(
    nullif(trim(public._req_header('cf-connecting-ip')), ''),
    nullif(trim((regexp_split_to_array(coalesce(public._req_header('x-forwarded-for'), ''), '\s*,\s*'))[
      array_length(regexp_split_to_array(coalesce(public._req_header('x-forwarded-for'), ''), '\s*,\s*'), 1)]), ''),
    '')
$$;

create table if not exists public.vote_ip_guard (
  matchup_id uuid not null,
  ip_hash    text not null,
  n          int  not null default 0,
  primary key (matchup_id, ip_hash)
);
alter table public.vote_ip_guard enable row level security;   -- no policy: invisible to clients
revoke all on public.vote_ip_guard from anon, authenticated;

create or replace function public._log_event(p_kind text, p_path text, p_referrer text, p_matchup uuid, p_song uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  ua      text := coalesce(public._req_header('user-agent'), '');
  ip      text := public._client_ip();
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

create or replace function public._votes_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare m public.matchups; t public.tournaments; v_ip text; v_n int; v_cap constant int := 5;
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

  -- Per-network cap: at most v_cap votes per matchup from one network address (households, schools and phone
  -- carriers share addresses, so the cap is not 1). Only a salted hash is kept, and only until the matchup is long over.
  v_ip := public._client_ip();
  if v_ip <> '' then
    insert into public.vote_ip_guard (matchup_id, ip_hash, n)
    values (m.id, md5((select salt from public.analytics_secret) || ':vote:' || m.id::text || ':' || v_ip), 1)
    on conflict (matchup_id, ip_hash) do update set n = public.vote_ip_guard.n + 1
    returning n into v_n;
    if v_n > v_cap then raise exception 'RATE_LIMITED'; end if;
  end if;
  return new;
end $$;

-- Retention: guard rows disappear two days after their matchup is decided.
create or replace function public._prune_analytics()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.analytics_events where at < now() - interval '12 months';
  get diagnostics n = row_count;
  delete from public.vote_ip_guard g
   where not exists (select 1 from public.matchups m where m.id = g.matchup_id)            -- e.g. after an admin reset
      or exists (select 1 from public.matchups m where m.id = g.matchup_id and m.status = 'finalized'
                  and m.finalized_at < now() - interval '2 days');
  return n;
end $$;

revoke all on function public._client_ip(), public._log_event(text, text, text, uuid, uuid), public._votes_guard(), public._prune_analytics()
  from public, anon, authenticated;
