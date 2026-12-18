-- LP SHOWDOWN · 0008 · public community pulse
-- Aggregate-only numbers for everyone to see: fans online, daily fans, votes, preview plays, busiest hours,
-- most-played songs. No per-visitor data, devices, browsers or referrers (those stay admin-only).
create or replace function public.get_pulse(p_days int default 14)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  d     int := least(greatest(coalesce(p_days, 14), 1), 30);
  today date := (now() at time zone 'America/New_York')::date;
  since timestamptz := ((now() at time zone 'America/New_York')::date - (least(greatest(coalesce(p_days, 14), 1), 30) - 1))::timestamp at time zone 'America/New_York';
begin
  return (
    with ev as (
      select e.*, (e.at at time zone 'America/New_York')::date as day,
             extract(hour from e.at at time zone 'America/New_York')::int as hr,
             e.visitor || (e.at at time zone 'America/New_York')::date::text as vday
        from public.analytics_events e where e.at >= since),
    series as (
      select (today - i) as day,
             count(*) filter (where ev.kind = 'pageview')                pv,
             count(distinct ev.vday) filter (where ev.kind = 'pageview') fans,
             count(*) filter (where ev.kind = 'vote')                    votes,
             count(*) filter (where ev.kind = 'listen')                  listens
        from generate_series(0, d - 1) i left join ev on ev.day = today - i
       group by i order by (today - i)),
    hours as (select hr, count(*) n from ev where kind = 'pageview' group by hr),
    previews as (
      select s.title, s.album, count(*)::int n from ev join public.songs s on s.id = ev.song_id
       where ev.kind = 'listen' group by s.title, s.album order by n desc, s.title limit 8)
    select jsonb_build_object(
      'days', d,
      'online_now', (select count(distinct visitor) from public.analytics_events where at > now() - interval '5 minutes'),
      'countries_count', (select count(distinct country) from ev where country is not null),
      'series',   (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'pageviews', pv, 'visitors', fans, 'votes', votes, 'listens', listens) order by day), '[]') from series),
      'hours',    (select coalesce(jsonb_agg(jsonb_build_object('hour', hr, 'n', n) order by hr), '[]') from hours),
      'previews', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from previews p)));
end $$;

revoke all on function public.get_pulse(int) from public, anon, authenticated;
grant execute on function public.get_pulse(int) to anon, authenticated;
