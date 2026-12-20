import { describe, it, expect } from 'vitest';
import { addRun, bumpStreak, dayBefore, doneCount, emptyProgress, emptyRun, goalsFor, isDone, newlyDone, nextTarget, progressFor, streakNow } from '@/lib/goals';

describe('daily goals', () => {
  it('are the same three for everyone on a day, and change from day to day', () => {
    expect(goalsFor('2026-12-19')).toEqual(goalsFor('2026-12-19'));
    expect(goalsFor('2026-12-19')).toHaveLength(3);
    const days = Array.from({ length: 14 }, (_, i) => JSON.stringify(goalsFor(`2026-12-${String(i + 1).padStart(2, '0')}`)));
    expect(new Set(days).size).toBeGreaterThan(8);
  });
  it('always include a distance goal and two different other goals, at three different difficulties', () => {
    for (let i = 1; i <= 28; i++) {
      const g = goalsFor(`2026-11-${String(i).padStart(2, '0')}`);
      expect(g[0].stat).toBe('best');
      expect(new Set(g.map((x) => x.stat)).size).toBe(3);
      expect(g.every((x) => x.target > 0 && x.label.includes(String(x.target)))).toBe(true);
    }
  });
});

describe('progress', () => {
  it('adds runs up (picks, perfects...) but keeps the best single run, and never changes its input', () => {
    const p0 = emptyProgress('2026-12-19');
    const p1 = addRun(p0, { ...emptyRun(), score: 120, picks: 10, perfects: 1 });
    const p2 = addRun(p1, { ...emptyRun(), score: 90, picks: 5, closes: 2, bounces: 1, powers: 1 });
    expect(p2).toMatchObject({ best: 120, picks: 15, perfects: 1, closes: 2, bounces: 1, powers: 1, runs: 2 });
    expect(p0.picks).toBe(0);
  });
  it('starts fresh on a new day', () => {
    const saved = { progress: addRun(emptyProgress('2026-12-19'), { ...emptyRun(), score: 50, picks: 9 }), streak: null };
    expect(progressFor(saved, '2026-12-19').picks).toBe(9);
    expect(progressFor(saved, '2026-12-20').picks).toBe(0);
    expect(progressFor(null, '2026-12-20').best).toBe(0);
  });
  it('knows when a goal is done and which ones a run just finished', () => {
    const goals = goalsFor('2026-12-19');
    const before = emptyProgress('2026-12-19');
    const after = { ...before, best: 999, picks: 999, perfects: 99, closes: 99, bounces: 99, powers: 99 };
    expect(doneCount(before, goals)).toBe(0);
    expect(newlyDone(before, after, goals)).toHaveLength(3);
    expect(newlyDone(after, after, goals)).toHaveLength(0);
    expect(goals.every((g) => isDone(after, g))).toBe(true);
  });
});

describe('streak', () => {
  it('counts the day before across months and years', () => {
    expect(dayBefore('2026-12-19')).toBe('2026-12-18');
    expect(dayBefore('2026-03-01')).toBe('2026-02-28');
    expect(dayBefore('2027-01-01')).toBe('2026-12-31');
  });
  it('never throws for a missing or odd day (the page asks before today\'s board has loaded), and shows no streak then', () => {
    for (const bad of ['', 'x', '2026-12', '2026-13-45x', 'undefined']) expect(() => dayBefore(bad)).not.toThrow();
    expect(dayBefore('')).toBe('');
    expect(streakNow({ last: '2026-12-19', n: 5 }, '')).toBe(0);
    expect(bumpStreak({ last: '2026-12-19', n: 5 }, '')).toEqual({ last: '', n: 1 });
  });
  it('grows by one on the next day, stays the same within a day, and starts again after a missed day', () => {
    const a = bumpStreak(null, '2026-12-17');
    expect(a).toEqual({ last: '2026-12-17', n: 1 });
    expect(bumpStreak(a, '2026-12-17')).toBe(a);
    const b = bumpStreak(a, '2026-12-18');
    expect(b.n).toBe(2);
    expect(bumpStreak(b, '2026-12-20')).toEqual({ last: '2026-12-20', n: 1 });
  });
  it('is still shown the morning after, but lapses after a missed day', () => {
    const s = { last: '2026-12-18', n: 4 };
    expect(streakNow(s, '2026-12-18')).toBe(4);
    expect(streakNow(s, '2026-12-19')).toBe(4);
    expect(streakNow(s, '2026-12-20')).toBe(0);
    expect(streakNow(null, '2026-12-20')).toBe(0);
  });
});

describe('nextTarget', () => {
  const rows = [{ rank: 1, score: 600, mine: false }, { rank: 2, score: 500, mine: false }, { rank: 3, score: 400, mine: false }, { rank: 4, score: 300, mine: true }];
  it('is the closest score above yours, not the leader, and never yourself', () => {
    expect(nextTarget(rows, 350)).toEqual({ rank: 3, gap: 50 });
    expect(nextTarget(rows, 100)).toEqual({ rank: 3, gap: 300 });
  });
  it('is nothing when you are ahead of everyone', () => { expect(nextTarget(rows, 700)).toBeNull(); });
});
