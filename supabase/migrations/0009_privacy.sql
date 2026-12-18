-- LP SHOWDOWN · 0009 · privacy: self-service erasure and analytics retention

-- A signed-in user can delete their own account. Their votes go with it (cascade); the anonymous
-- tallies already folded into finished matchups stay, because they identify nobody.
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public, auth as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if exists (select 1 from public.admins where user_id = uid) then raise exception 'ADMIN_CANNOT_SELF_DELETE'; end if;
  delete from auth.users where id = uid;
end $$;

-- Analytics events are kept for 12 months, then deleted.
create or replace function public._prune_analytics()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.analytics_events where at < now() - interval '12 months';
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.delete_my_account(), public._prune_analytics() from public, anon, authenticated;
grant execute on function public.delete_my_account() to authenticated;

do $$ begin
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'lp-showdown-prune';
  perform cron.schedule('lp-showdown-prune', '17 4 * * *', 'select public._prune_analytics()');
exception when others then
  raise notice 'pg_cron unavailable (%); schedule public._prune_analytics() daily by other means', sqlerrm;
end $$;
