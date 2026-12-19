import { describe, it, expect } from 'vitest';
import { albumStanding } from '@/lib/albums';
import type { AlbumStat } from '@/lib/types';

const a = (album: string, year: number, entered: number, alive: number, wins = 0): AlbumStat => ({ album, release_year: year, entered, alive, wins });

describe('album standings', () => {
  it('declares no leader before anyone has been eliminated, even though one album has more songs', () => {
    const s = albumStanding([a('Meteora', 2003, 17, 17), a('Hybrid Theory', 2000, 12, 12)]);
    expect(s.leaders).toEqual([]);
    expect(s.tied).toBe(false);
  });

  it('names a single leader when one album has strictly the most songs alive', () => {
    const s = albumStanding([a('Hybrid Theory', 2000, 12, 12, 2), a('Meteora', 2003, 12, 11, 1)]);
    expect(s.leaders.map((x) => x.album)).toEqual(['Hybrid Theory']);
    expect(s.tied).toBe(false);
  });

  it('treats equal counts as a tie and never breaks it by wins', () => {
    const s = albumStanding([a('Meteora', 2003, 12, 11, 0), a('Hybrid Theory', 2000, 12, 11, 5), a('Living Things', 2012, 12, 10)]);
    expect(s.leaders.map((x) => x.album)).toEqual(['Hybrid Theory', 'Meteora']); // release order, not "who won more"
    expect(s.tied).toBe(true);
    expect(s.top).toBe(11);
  });

  it('keeps equal albums in release order so the list order does not imply a winner', () => {
    const s = albumStanding([a('C', 2012, 10, 9), a('A', 2000, 10, 9), a('B', 2007, 10, 9), a('D', 2014, 10, 10)]);
    expect(s.sorted.map((x) => x.album)).toEqual(['D', 'A', 'B', 'C']);
  });

  it('handles an empty list', () => {
    expect(albumStanding([])).toMatchObject({ leaders: [], tied: false, top: 0 });
  });
});
