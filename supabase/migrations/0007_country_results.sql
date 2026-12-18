-- LP SHOWDOWN · 0007 · how each country voted, per finished matchup
-- Public, but only after a matchup is finalized, and a country is listed on its own only when it cast at
-- least 5 votes on that matchup (smaller ones are pooled into "other"), so no single voter can be singled out.
create or replace function public.get_matchup_countries(p_matchup_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare m public.matchups; floor_n constant int := 5;
begin
  select * into m from public.matchups where id = p_matchup_id;
  if not found or m.status <> 'finalized' then return jsonb_build_object('available', false); end if;
  return (
    with c as (
      select coalesce(country, '??') as country,
             count(*) filter (where selected_song_id = m.winner_song_id)::int as w,
             count(*) filter (where selected_song_id = m.loser_song_id)::int  as l
        from public.votes where matchup_id = m.id group by 1),
    shown as (select * from c where w + l >= floor_n and country <> '??'),
    rest  as (select coalesce(sum(w), 0)::int as w, coalesce(sum(l), 0)::int as l from c
               where not (w + l >= floor_n and country <> '??'))
    select jsonb_build_object(
      'available', true, 'min_votes', floor_n,
      'countries', coalesce((select jsonb_agg(jsonb_build_object('country', country, 'winner_votes', w, 'loser_votes', l) order by w + l desc, country) from shown), '[]'::jsonb),
      'other', (select jsonb_build_object('winner_votes', w, 'loser_votes', l) from rest)));
end $$;

revoke all on function public.get_matchup_countries(uuid) from public, anon, authenticated;
grant execute on function public.get_matchup_countries(uuid) to anon, authenticated;
