import { describe, it, expect } from 'vitest';
import { createGame, step, jump, MEMBERS, GROUND, PLAYER_X, APEX, AIR_TIME, speedFor, BUFFER, type Game } from '@/lib/game';

const seeded = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

/** A player who jumps so that the top of the jump is over the middle of the next obstacle. */
function bot(g: Game) {
  const o = g.obstacles.find((q) => q.x + q.w > PLAYER_X - 6);
  if (!o || !g.onGround) return;
  const speed = speedFor(g.time);
  if ((o.x - PLAYER_X + o.w / 2) / speed <= AIR_TIME / 2 + 0.01) jump(g);
}

describe('stage hop engine', () => {
  it('jumps up and lands back on the floor', () => {
    const g = createGame(seeded());
    g.obstacles = []; g.nextX = 1e9;
    jump(g); step(g, 1 / 60);
    expect(g.onGround).toBe(false);
    let top = g.y;
    for (let i = 0; i < 60; i++) { step(g, 1 / 60); top = Math.min(top, g.y); }
    expect(GROUND - top).toBeGreaterThan(APEX - 8);
    expect(g.onGround).toBe(true); expect(g.y).toBe(GROUND);
  });

  it('remembers a tap made just before landing, and ignores one made far too early', () => {
    const g = createGame(seeded());
    g.obstacles = []; g.nextX = 1e9;
    jump(g); for (let i = 0; i < 20; i++) step(g, 1 / 60);        // in the air
    while (g.y < GROUND - 8) step(g, 1 / 60);                       // nearly down
    jump(g); for (let i = 0; i < 12; i++) step(g, 1 / 60);
    expect(g.y).toBeLessThan(GROUND);                              // jumped again on landing

    const h = createGame(seeded());
    h.obstacles = []; h.nextX = 1e9;
    jump(h); for (let i = 0; i < 12; i++) step(h, 1 / 60);
    jump(h); for (let i = 0; i < 8; i++) step(h, 1 / 60);          // tap well before landing
    for (let i = 0; i < 80; i++) step(h, 1 / 60);
    expect(h.onGround).toBe(true);                                 // it did not fire after the long wait
    expect(BUFFER).toBeLessThan(0.2);
  });

  it('ends the run when you run into gear, and ignores gear you jump over', () => {
    const g = createGame(seeded());
    g.obstacles = [{ x: PLAYER_X + 40, w: 22, h: 26, kind: 'amp' }]; g.nextX = 1e9;
    for (let i = 0; i < 60 && !g.over; i++) step(g, 1 / 60);
    expect(g.over).toBe(true);

    const h = createGame(seeded());
    h.obstacles = [{ x: PLAYER_X + 60, w: 22, h: 26, kind: 'amp' }]; h.nextX = 1e9;
    for (let i = 0; i < 90; i++) { bot(h); step(h, 1 / 60); }
    expect(h.over).toBe(false);
  });

  it('can be played: a well-timed player never hits anything, even at top speed', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const g = createGame(seeded(seed));
      for (let i = 0; i < 60 * 180 && !g.over; i++) { bot(g); step(g, 1 / 60); }   // three minutes
      expect(g.over).toBe(false);
      expect(g.score).toBeGreaterThan(2000);
    }
  });

  it('is beatable only by jumping: standing still always ends the run', () => {
    const g = createGame(seeded(9));
    for (let i = 0; i < 60 * 30 && !g.over; i++) step(g, 1 / 60);
    expect(g.over).toBe(true);
  });

  it('gets faster but has a top speed, and always leaves room to land and jump again', () => {
    expect(speedFor(0)).toBeLessThan(speedFor(30));
    expect(speedFor(10000)).toBeLessThanOrEqual(330);
    const g = createGame(seeded(4));
    for (let i = 0; i < 60 * 120; i++) { bot(g); step(g, 1 / 60); }
    const xs = g.obstacles.map((o) => ({ a: o.x, b: o.x + o.w })).sort((p, q) => p.a - q.a);
    for (let i = 1; i < xs.length; i++) expect(xs[i].a - xs[i - 1].b).toBeGreaterThan(speedFor(120) * AIR_TIME * 0.7);
  });

  it('is frozen after the run ends', () => {
    const g = createGame(seeded()); g.over = true;
    jump(g); step(g, 1);
    expect(g.buffer).toBe(0); expect(g.time).toBe(0);
  });

  it('gives every member the same abilities: only looks differ', () => {
    expect(MEMBERS).toHaveLength(6);
    expect(new Set(MEMBERS.map((m) => Object.keys(m).sort().join(','))).size).toBe(1);
    expect(MEMBERS.map((m) => m.name)).toEqual(['Mike', 'Brad', 'Mr Hahn', 'Dave', 'Emily', 'Colin']);
  });
});
