-- LP SHOWDOWN · 0005 · song media: YouTube video + preview start time
-- Nothing is hosted by us. `youtube_id` points at an official video; the site shows YouTube's own
-- thumbnail and plays previews through YouTube's embedded player (youtube-nocookie.com).
alter table public.songs
  add column if not exists youtube_id    text check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  add column if not exists preview_start smallint check (preview_start >= 0);

create or replace function public._song_json(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', s.id, 'slug', s.slug, 'title', s.title, 'featuring', s.featuring, 'album', s.album,
    'release_year', s.release_year, 'artwork_url', s.artwork_url, 'track_number', s.track_number,
    'youtube_id', s.youtube_id, 'preview_start', s.preview_start)
  from public.songs s where s.id = p_id
$$;

-- Imports now carry the media fields. Omitted media fields keep their stored value (they are never
-- wiped by re-importing the bundled catalogue); send an explicit value to change one.
create or replace function public.admin_import_songs(p_songs jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform public._require_admin();
  if jsonb_typeof(p_songs) <> 'array' then raise exception 'INVALID_INPUT'; end if;
  insert into public.songs (slug, title, featuring, album, album_order, release_year, artwork_url,
                            track_number, is_bonus_track, is_interlude, is_active, youtube_id, preview_start)
  select x.slug, x.title, x.featuring, x.album, x.album_order, x.release_year, x.artwork_url,
         x.track_number, coalesce(x.is_bonus_track, false), coalesce(x.is_interlude, false),
         coalesce(x.is_active, true), x.youtube_id, x.preview_start
    from jsonb_to_recordset(p_songs) as x(slug text, title text, featuring text, album text, album_order smallint,
         release_year smallint, artwork_url text, track_number smallint, is_bonus_track boolean,
         is_interlude boolean, is_active boolean, youtube_id text, preview_start smallint)
  on conflict (slug) do update set
    title = excluded.title, featuring = excluded.featuring, album = excluded.album,
    album_order = excluded.album_order, release_year = excluded.release_year,
    artwork_url = coalesce(excluded.artwork_url, public.songs.artwork_url),
    track_number = excluded.track_number, is_bonus_track = excluded.is_bonus_track,
    is_interlude = excluded.is_interlude, is_active = excluded.is_active,
    youtube_id = coalesce(excluded.youtube_id, public.songs.youtube_id),
    preview_start = coalesce(excluded.preview_start, public.songs.preview_start);
  get diagnostics n = row_count;
  return n;
end $$;
