import { describe, expect, it } from 'vitest';
import { bracketTree, roundNames, type BracketNode } from '@/lib/bracket';
import type { HallEntry } from '@/lib/types';

const entry = (round: number, winner: string, loser: string) =>
  ({ id: `${round}-${winner}`, round_number: round, winner: { id: winner, title: winner }, loser: { id: loser, title: loser } }) as HallEntry;
const shape = (n: BracketNode): string =>
  `${n.kind === 'next' ? `next:${n.song.title}` : `${n.entry.winner.title}>${n.entry.loser.title}`}${n.children.length ? `(${n.children.map(shape).join(' ')})` : ''}`;

describe('bracketTree', () => {
  it('does not join two winners who have not played each other yet', () => {
    expect(bracketTree([entry(1, 'Numb', 'Faint'), entry(1, 'Crawling', 'Lost')], false).map(shape))
      .toEqual(['next:Crawling(Crawling>Lost)', 'next:Numb(Numb>Faint)']);
  });

  it('joins them once that matchup is decided', () => {
    const entries = [entry(1, 'Numb', 'Faint'), entry(1, 'Crawling', 'Lost'), entry(2, 'Numb', 'Crawling')];
    expect(bracketTree(entries, false).map(shape)).toEqual(['next:Numb(Numb>Crawling(Numb>Faint Crawling>Lost))']);
    expect(bracketTree(entries, true).map(shape)).toEqual(['Numb>Crawling(Numb>Faint Crawling>Lost)']);
  });

  it('keeps a song that had a bye in its round', () => {
    const [root] = bracketTree([entry(1, 'Numb', 'Faint'), entry(3, 'Numb', 'Bye Song')], true);
    expect(shape(root!)).toBe('Numb>Bye Song(Numb>Faint)');
  });
});

describe('roundNames', () => {
  it('runs from the first round to the final, odd rounds included', () => {
    expect(roundNames(84)).toEqual(['Round of 84', 'Round of 42', 'Round of 21', 'Round of 11', 'Quarterfinals', 'Semifinals', 'Final']);
  });
});
