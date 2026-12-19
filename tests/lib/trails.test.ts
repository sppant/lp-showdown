import { describe, it, expect } from 'vitest';
import { TRAILS, isUnlocked, newUnlocks, nextTrail, trailFor } from '@/lib/trails';

describe('run trails', () => {
  it('start with free stage dust and unlock in order as picks add up', () => {
    expect(TRAILS[0]).toMatchObject({ id: 'dust', need: 0 });
    expect(TRAILS.map((t) => t.need)).toEqual([...TRAILS.map((t) => t.need)].sort((a, b) => a - b));
    expect(isUnlocked(TRAILS[1], 49)).toBe(false);
    expect(isUnlocked(TRAILS[1], 50)).toBe(true);
  });
  it('fall back to stage dust when the chosen trail is not unlocked or unknown', () => {
    expect(trailFor('ember', 10).id).toBe('dust');
    expect(trailFor('nope', 999).id).toBe('dust');
    expect(trailFor(undefined, 999).id).toBe('dust');
    expect(trailFor('ember', 150).id).toBe('ember');
  });
  it('say which trails a run unlocked, including several at once', () => {
    expect(newUnlocks(40, 49)).toEqual([]);
    expect(newUnlocks(40, 55).map((t) => t.id)).toEqual(['gold']);
    expect(newUnlocks(0, 400).map((t) => t.id)).toEqual(['gold', 'ember', 'frost']);
    expect(newUnlocks(50, 50)).toEqual([]);
  });
  it('say how far away the next one is, and nothing when all are unlocked', () => {
    expect(nextTrail(20)).toMatchObject({ trail: { id: 'gold' }, left: 30 });
    expect(nextTrail(10_000)).toBeNull();
  });
});
