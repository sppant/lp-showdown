import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { TestDb } from './harness';

let t: TestDb;
beforeAll(async () => { t = await TestDb.create(); });
beforeEach(async () => { await t.reset(); });

const song = (o: object) => ({ slug: 'a', title: 'A', album: 'X', album_order: 1, release_year: 2000, track_number: 1, ...o });

describe('song media (YouTube id + preview start)', () => {
  it('rejects malformed video ids and negative start times', async () => {
    const admin = await t.makeAdmin();
    const imp = (o: object) => t.as('authenticated', admin, () => t.q(`select public.admin_import_songs($1::jsonb)`, [JSON.stringify([song(o)])]));
    expect(await t.err(() => imp({ youtube_id: 'not an id' }))).toMatch(/check constraint/i);
    expect(await t.err(() => imp({ youtube_id: 'abcdefghijk', preview_start: -1 }))).toMatch(/check constraint/i);
    await imp({ youtube_id: 'abcdefghijk', preview_start: 62 });
    expect(await t.one(`select youtube_id, preview_start from public.songs`)).toEqual({ youtube_id: 'abcdefghijk', preview_start: 62 });
  });

  it('keeps stored media when a later import omits it, and lets an explicit value replace it', async () => {
    const admin = await t.makeAdmin();
    const imp = (o: object) => t.as('authenticated', admin, () => t.q(`select public.admin_import_songs($1::jsonb)`, [JSON.stringify([song(o)])]));
    await imp({ youtube_id: 'abcdefghijk', preview_start: 62, artwork_url: 'https://example.com/a.jpg' });
    await imp({ title: 'A (fixed)' });
    expect(await t.one(`select title, youtube_id, preview_start, artwork_url from public.songs`))
      .toEqual({ title: 'A (fixed)', youtube_id: 'abcdefghijk', preview_start: 62, artwork_url: 'https://example.com/a.jpg' });
    await imp({ youtube_id: 'zzzzzzzzzzz', preview_start: 10 });
    expect(await t.one(`select youtube_id, preview_start from public.songs`)).toEqual({ youtube_id: 'zzzzzzzzzzz', preview_start: 10 });
  });

  it('exposes the media fields to the public matchup payload', async () => {
    await t.songs(2);
    await t.q(`update public.songs set youtube_id = 'abcdefghijk', preview_start = 40 where slug = 's001'`);
    await t.init();
    const home = (await t.as('anon', null, () => t.one(`select public.get_home() as h`))).h;
    const songs = [home.current.song_a, home.current.song_b];
    expect(songs.find((s: any) => s.slug === 's001')).toMatchObject({ youtube_id: 'abcdefghijk', preview_start: 40 });
    expect(songs.find((s: any) => s.slug === 's002')).toMatchObject({ youtube_id: null, preview_start: null });
  });
});
