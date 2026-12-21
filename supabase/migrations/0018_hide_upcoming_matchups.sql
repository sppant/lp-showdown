-- LP SHOWDOWN · 0018 · upcoming pairs are not public
-- 0003 let anyone read every matchup row, including 'scheduled' ones, so the pairs still to be voted on could be
-- read straight from the REST API. The app never reads this table directly (it uses get_home / get_hall_of_fame,
-- which are SECURITY DEFINER), so only the open and already-decided rows need to stay readable.
drop policy if exists matchups_read on public.matchups;
create policy matchups_read on public.matchups for select to anon, authenticated using (status <> 'scheduled');
