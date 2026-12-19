import { describe, it, expect } from 'vitest';
import { MAX_SAMPLES, createRecorder, defaultRace, ghostAt, ghostEnd, isRecording, isRunId, record } from '@/lib/ghost';
import { createDailyGame, step, jump } from '@/lib/game';

describe('ghost recording', () => {
  it('takes one sample for every tenth of a second of game time, however the frames come', () => {
    for (const dt of [1 / 60, 1 / 30, 0.05]) {
      const g = { time: 0, dist: 0, y: 154, onGround: true }, r = createRecorder();
      record(r, g);
      for (let i = 0; i < Math.round(5 / dt); i++) { g.time += dt; g.dist += 150 * dt; record(r, g); }
      expect(r.n).toBeGreaterThanOrEqual(50); expect(r.n).toBeLessThanOrEqual(52);
      expect(r.data).toHaveLength(r.n * 3);
      expect(r.data.every(Number.isInteger)).toBe(true);
    }
  });
  it('is flat numbers: distance never goes back, and the air flag is 0 or 1', () => {
    const g = createDailyGame('2026-12-19'), r = createRecorder();
    for (let i = 0; i < 300; i++) { if (i === 40) jump(g); step(g, 1 / 60); record(r, g); }
    let prev = -1, air = 0;
    for (let i = 0; i < r.n; i++) { expect(r.data[i * 3]).toBeGreaterThanOrEqual(prev); prev = r.data[i * 3]; expect([0, 1]).toContain(r.data[i * 3 + 2]); air += r.data[i * 3 + 2]; }
    expect(air).toBeGreaterThan(0);                                   // the jump shows
  });
  it('stops at the most the server accepts', () => {
    const r = createRecorder();
    record(r, { time: 9999, dist: 1, y: 1, onGround: true });
    expect(r.n).toBe(MAX_SAMPLES);
  });
});

describe('ghost playback', () => {
  const s = [0, 150, 0, 15, 140, 1, 30, 120, 1, 45, 154, 0];            // four samples: 0 s, 0.1 s, 0.2 s, 0.3 s
  it('blends between samples and reports the air flag', () => {
    expect(ghostAt(s, 0)).toEqual({ dist: 0, y: 150, air: false });
    expect(ghostAt(s, 0.05)!.dist).toBeCloseTo(7.5, 5); expect(ghostAt(s, 0.05)).toMatchObject({ y: 145, air: false });
    expect(ghostAt(s, 0.15)!.dist).toBeCloseTo(22.5, 5); expect(ghostAt(s, 0.15)).toMatchObject({ y: 130, air: true });
  });
  it('is gone once the recording has ended, and says where and when it ended', () => {
    expect(ghostAt(s, 0.3)).toBeNull();
    expect(ghostAt(s, 5)).toBeNull();
    expect(ghostAt([], 0)).toBeNull();
    expect(ghostEnd(s)).toEqual({ dist: 45, y: 154, t: expect.closeTo(0.3, 5) });
  });
});

describe('ghost helpers', () => {
  it('recognises a recording and rejects other shapes', () => {
    expect(isRecording([0, 1, 0, 2, 1, 1])).toBe(true);
    expect(isRecording([0, 1])).toBe(false); expect(isRecording([0, 1, 0, 2, 1])).toBe(false);
    expect(isRecording([0, 1, 0, 2, 1, NaN])).toBe(false); expect(isRecording('abc')).toBe(false); expect(isRecording(null)).toBe(false);
    expect(isRecording(['a', 'b', 'c', 'd', 'e', 'f'])).toBe(false);
  });
  it('only accepts a real run id from a link', () => {
    expect(isRunId('3f2c1a9e-5b7d-4c1e-9a3f-0123456789ab')).toBe(true);
    for (const bad of ['', null, undefined, 'abc', '../../x', '3f2c1a9e-5b7d-4c1e-9a3f-0123456789ab<script>', 'run-1']) expect(isRunId(bad as string)).toBe(false);
  });
  it('picks a friend first, then your best, then the leader', () => {
    const gh = { name: 'A', member: 'mike', score: 1, samples: [], mine: false };
    expect(defaultRace({ challenge: gh, mine: gh, leader: gh })).toBe('challenge');
    expect(defaultRace({ mine: gh, leader: gh })).toBe('mine');
    expect(defaultRace({ leader: gh })).toBe('leader');
    expect(defaultRace({})).toBe('off');
  });
});
