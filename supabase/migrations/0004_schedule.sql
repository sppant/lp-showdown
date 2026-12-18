-- LP SHOWDOWN · 0004 · scheduling with pg_cron
-- Every minute the database runs public.run_tick(): it finalizes any matchup past its deadline and opens
-- the next one. Because the tick is idempotent and processes "everything overdue", missed or delayed runs
-- (maintenance, outages) are recovered automatically on the next successful run.
--
-- On Supabase, pg_cron is available on all plans. If this migration cannot enable it (self-hosted
-- Postgres, local tests), it only emits a notice — call public.run_tick() from any other scheduler.

do $$
begin
  create extension if not exists pg_cron;
exception when others then
  raise notice 'pg_cron could not be enabled (%). Schedule select public.run_tick() externally.', sqlerrm;
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'lp-showdown-tick';
    perform cron.schedule('lp-showdown-tick', '* * * * *', 'select public.run_tick()');
  end if;
end $$;
