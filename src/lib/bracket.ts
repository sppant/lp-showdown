import type { HallEntry, Song } from './types';

/**
 * The bracket is drawn backwards from what has been played. Two results are only joined once the matchup between
 * their winners is decided; until then each winner waits alone, because joining them would show who plays whom.
 */
export type BracketNode = { key: string; round: number; children: BracketNode[] } &
  ({ kind: 'match'; entry: HallEntry } | { kind: 'next'; song: Song });

/** Column names, first round to final, matching the server's stage labels. */
export function roundNames(songCount: number): string[] {
  const names: string[] = [];
  for (let n = songCount; n > 1; n = Math.ceil(n / 2)) {
    names.push(n <= 2 ? 'Final' : n <= 4 ? 'Semifinals' : n <= 8 ? 'Quarterfinals' : `Round of ${n}`);
  }
  return names;
}

/** Roots of the drawn trees, furthest round first, then by title so their order says nothing about the draw. */
export function bracketTree(entries: HallEntry[], finished: boolean): BracketNode[] {
  const wins = new Map<string, HallEntry[]>();
  for (const e of entries) wins.set(e.winner.id, [...(wins.get(e.winner.id) ?? []), e]);
  const lastWinBefore = (song: Song, round: number) =>
    (wins.get(song.id) ?? []).filter((e) => e.round_number < round).sort((a, b) => b.round_number - a.round_number)[0];

  const match = (entry: HallEntry): BracketNode => ({
    key: entry.id, kind: 'match', entry, round: entry.round_number,
    children: [entry.winner, entry.loser]
      .map((s) => lastWinBefore(s, entry.round_number))
      .filter((e): e is HallEntry => !!e)
      .map(match),
  });

  const fedForward = new Set<string>();
  for (const e of entries) for (const s of [e.winner, e.loser]) {
    const earlier = lastWinBefore(s, e.round_number);
    if (earlier) fedForward.add(earlier.id);
  }
  const lastRound = Math.max(0, ...entries.map((e) => e.round_number));
  const title = (n: BracketNode) => (n.kind === 'next' ? n.song.title : n.entry.winner.title);

  return entries
    .filter((e) => !fedForward.has(e.id))
    .map((e): BracketNode => (finished && e.round_number === lastRound
      ? match(e)
      : { key: `next-${e.id}`, kind: 'next', song: e.winner, round: e.round_number + 1, children: [match(e)] }))
    .sort((a, b) => b.round - a.round || title(a).localeCompare(title(b)));
}
