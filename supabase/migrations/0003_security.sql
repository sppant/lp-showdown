-- LP SHOWDOWN · 0003 · Row Level Security and grants
-- Principle: clients can READ public tables, can read their OWN votes, and can do everything else
-- only through whitelisted SECURITY DEFINER functions. Nothing is writable from the browser.

alter table public.songs           enable row level security;
alter table public.tournaments     enable row level security;
alter table public.matchups        enable row level security;
alter table public.votes           enable row level security;
alter table public.matchup_tallies enable row level security;   -- no policy: invisible to clients
alter table public.admins          enable row level security;   -- no policy: invisible to clients
alter table public.engine_state    enable row level security;   -- no policy: invisible to clients

drop policy if exists songs_read       on public.songs;
drop policy if exists tournaments_read on public.tournaments;
drop policy if exists matchups_read    on public.matchups;
drop policy if exists votes_read_own   on public.votes;
create policy songs_read       on public.songs       for select to anon, authenticated using (true);
create policy tournaments_read on public.tournaments for select to anon, authenticated using (true);
create policy matchups_read    on public.matchups    for select to anon, authenticated using (true);
create policy votes_read_own   on public.votes       for select to authenticated using (user_id = auth.uid());

-- Table privileges: start from zero, then grant read access only.
revoke all on all tables in schema public from anon, authenticated;
grant select on public.songs, public.tournaments, public.matchups to anon, authenticated;
grant select on public.votes to authenticated;

-- Function privileges: functions are executable by PUBLIC by default, so revoke everything first…
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

-- …then whitelist the public API.
grant execute on function public.get_home()          to anon, authenticated;
grant execute on function public.get_hall_of_fame()  to anon, authenticated;
grant execute on function public.get_stats()         to anon, authenticated;
grant execute on function public.is_admin()          to anon, authenticated;
grant execute on function public.cast_vote(uuid, uuid) to authenticated;

-- Admin API: callable by signed-in users, but each function rejects non-admins with NOT_AUTHORIZED.
grant execute on function public.admin_overview()                                   to authenticated;
grant execute on function public.admin_import_songs(jsonb)                          to authenticated;
grant execute on function public.admin_initialize_tournament(text, text, boolean, boolean, timestamptz) to authenticated;
grant execute on function public.admin_set_paused(boolean)                          to authenticated;
grant execute on function public.admin_run_finalization(boolean)                    to authenticated;
grant execute on function public.admin_reset_tournament(text)                       to authenticated;

-- Scheduler entry point: server-side only.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.run_tick() to service_role;
  end if;
end $$;
