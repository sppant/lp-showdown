import { describe, it, expect } from 'vitest';
import { splitPercent } from '@/lib/percent';

describe('splitPercent', () => {
  it('always totals exactly 100 when there are votes', () => {
    for (let a = 0; a <= 60; a++) for (let b = 0; b <= 60; b++) {
      if (a + b === 0) continue;
      const s = splitPercent(a, b);
      expect(s.a + s.b).toBe(100);
      expect(s.hasVotes).toBe(true);
    }
  });
  it('handles zero-vote matchups gracefully', () => {
    expect(splitPercent(0, 0)).toEqual({ a: 0, b: 0, total: 0, hasVotes: false });
  });
  it('rounds sensibly', () => {
    expect(splitPercent(1, 2)).toMatchObject({ a: 33, b: 67 });
    expect(splitPercent(1, 0)).toMatchObject({ a: 100, b: 0 });
  });
});
