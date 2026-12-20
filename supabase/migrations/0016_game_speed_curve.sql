-- LP SHOWDOWN · 0016 · Stage Hop keeps getting faster
-- The stage used to stop speeding up at 330 after 40 seconds. It now keeps climbing, more slowly, to 450 at 200 seconds
-- (see speedFor in src/lib/game.ts). The server's score check works out how far a run could have gone in the time it claims,
-- so it has to follow the same curve or it would refuse honest long runs as impossible.
-- Apply this BEFORE the game version that uses the new curve goes live: it only ever allows more, so older game versions
-- keep working while the new one rolls out.
create or replace function public._game_distance(p_secs numeric)
returns numeric language sql immutable as $$
  select case when p_secs <= 40  then 150 * p_secs + 2.25 * p_secs * p_secs
              when p_secs <= 200 then 9600 + 330 * (p_secs - 40) + 0.375 * (p_secs - 40) * (p_secs - 40)
              else 72000 + 450 * (p_secs - 200) end
$$;
revoke all on function public._game_distance(numeric) from public, anon, authenticated;
