import type { AlbumStat } from './types';

export interface AlbumStanding {
  /** Albums from most to fewest surviving songs. Equal albums are kept in release order, never ranked by a hidden tiebreak. */
  sorted: AlbumStat[];
  /** Surviving-song count of the front of the field (0 when there is no meaningful leader). */
  top: number;
  /** Every album sharing that count. Empty before anyone has been eliminated. */
  leaders: AlbumStat[];
  /** More than one album shares the lead. */
  tied: boolean;
}

/**
 * "Most successful" means most songs still alive. Albums with the same count are TIED: we do not pick one
 * (not by wins, not by release order). Before the first elimination every album is simply "all alive", so no lead is declared.
 */
export function albumStanding(albums: AlbumStat[]): AlbumStanding {
  const sorted = [...albums].sort((a, b) => b.alive - a.alive || a.release_year - b.release_year || a.album.localeCompare(b.album));
  const anyEliminated = albums.some((a) => a.alive < a.entered);
  const top = sorted[0]?.alive ?? 0;
  const leaders = anyEliminated && top > 0 ? sorted.filter((a) => a.alive === top) : [];
  return { sorted, top, leaders, tied: leaders.length > 1 };
}
