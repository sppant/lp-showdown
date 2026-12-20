-- LP SHOWDOWN · 0017 · Stage Hop all-time top 10
-- A permanent board: each player's single best score ever, across every day, top 10. Nothing in the game deletes a score when
-- the day changes (only the short-lived `game_runs` rows are cleaned up), so this is simply a different view of the same table:
-- an old score stays on the board until a better one beats it. The only way a score leaves is the player deleting their own
-- account, which erases everything of theirs (see the Privacy page). Same rules as the daily board: auto nicknames, no ids.
create index if not exists game_scores_user_best on public.game_scores (user_id, score desc, created_at);

create or replace function public.get_game_alltime()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_top jsonb; v_mine jsonb; v_total int;
begin
  select count(distinct user_id) into v_total from public.game_scores;
  with best as (
    select distinct on (s.user_id) s.user_id, s.member, s.score, s.day, s.created_at
      from public.game_scores s order by s.user_id, s.score desc, s.created_at
  ), ranked as (
    select b.*, rank() over (order by b.score desc, b.created_at) as rank from best b
  )
  select coalesce(jsonb_agg(jsonb_build_object('rank', r.rank, 'name', public._game_handle(r.user_id), 'member', r.member,
                                               'score', r.score, 'day', to_char(r.day, 'YYYY-MM-DD'), 'mine', coalesce(r.user_id = uid, false))
                            order by r.rank, r.created_at), '[]'::jsonb)
    into v_top from ranked r where r.rank <= 10;
  if uid is not null then
    with best as (
      select distinct on (s.user_id) s.user_id, s.member, s.score, s.day, s.created_at
        from public.game_scores s order by s.user_id, s.score desc, s.created_at
    ), ranked as (
      select b.*, rank() over (order by b.score desc, b.created_at) as rank from best b
    )
    select jsonb_build_object('rank', r.rank, 'name', public._game_handle(r.user_id), 'member', r.member, 'score', r.score, 'day', to_char(r.day, 'YYYY-MM-DD'))
      into v_mine from ranked r where r.user_id = uid;
  end if;
  return jsonb_build_object('total', v_total, 'top', v_top, 'mine', v_mine);
end $$;

revoke all on function public.get_game_alltime() from public, anon, authenticated;
grant execute on function public.get_game_alltime() to anon, authenticated;
