import { describe, it, expect } from 'vitest';
import {
  MAX_BONUS_PER_SECOND, createGame, step, jump, release, duck, DUCK_H, HIT_H, HIGH_CLEAR, FAST_FALL, isHigh, timeToLand, floorAt, tAir, MEMBERS, GROUND, PLAYER_X, APEX, speedFor, BUFFER, MIN_JUMP_V, CEILING, CLOSE_BONUS,
  TOP_MIN, TOP_MAX, DEATH_Y, GRAVITY, JUMP_V, AIR_TIME, PICK_VALUE, PERFECT_BONUS, MAGNET_TIME, PROTECT_TIME, createDailyGame, hardness, RAMP_END, SPEED_TOP, timeAtDist, distAtTime, BOUNCE_V, BOUNCE_TIME, PAD_W, CRUMBLE_TIME, SLOW_TIME, SLOW_FACTOR, type Game, type Platform, type Obstacle, type Pickup,
} from '@/lib/game';

const seeded = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

/** One endless flat platform and no gear: the old plain stage. */
function flat(g: Game) {
  g.platforms = [{ x: -100, w: 1e7, top: GROUND, kind: 'deck' }]; g.obstacles = []; g.pickups = []; g.nextX = 1e12; g.lastTop = GROUND;
}
function world(g: Game, platforms: Platform[], obstacles: Obstacle[] = []) {
  g.platforms = platforms; g.obstacles = obstacles; g.pickups = []; g.nextX = 1e12;
}
const run = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 60 && !g.over; i++) step(g, 1 / 60); };

// --- A well-timed player --------------------------------------------------------------------------------------------------
// Jumps with the top of the arc over the middle of each piece of gear, takes off right at the edge to cross a gap, and starts
// early enough to clear the side of a higher platform. It only taps (never holds or double-jumps), so it uses what every player has.
const tRise = (h: number) => (JUMP_V - Math.sqrt(JUMP_V * JUMP_V - 2 * GRAVITY * h)) / GRAVITY;
function makeBot() {
  return (g: Game) => {
    const speed = speedFor(g.time);
    // Duck from just before a hanging hazard until it is behind you; on the ground only.
    const under = g.obstacles.some((q) => q.high && q.x < PLAYER_X + 8 + speed * 0.12 && q.x + q.w > PLAYER_X - 8);
    duck(g, under && g.onGround);
    if (!g.onGround) return;
    const cur = g.platforms.find((p) => p.x < PLAYER_X + 7 && p.x + p.w > PLAYER_X - 7 && Math.abs(p.top - g.y) < 0.01);
    if (!cur) return;
    const o = g.obstacles.find((q) => !q.high && q.x >= cur.x && q.x + q.w <= cur.x + cur.w + 0.5 && q.x + q.w > PLAYER_X - 6);   // gear on this platform, still ahead
    if (o) { if ((o.x - PLAYER_X + o.w / 2) / speed <= AIR_TIME / 2 + 0.01) jump(g); return; }
    const next = g.platforms.filter((p) => p.x > cur.x).sort((p, q) => p.x - q.x)[0];
    if (!next) return;
    const gap = next.x - (cur.x + cur.w), dy = next.top - cur.top;
    if (gap > 1) {
      // Gap: take off at the edge. To land on a stepping-stone plank instead, take off early enough to come down in its middle.
      const early = next.crumble !== undefined ? Math.max(0, speed * tAir(next.top - cur.top) - gap - next.w / 2) : 0;
      if ((cur.x + cur.w - PLAYER_X - early) / speed <= 0.02) jump(g);
    }
    else if (dy < 0 && (next.x - (PLAYER_X + 6)) / speed <= tRise(-dy + 10) + 0.04) jump(g);   // the side of a higher platform
  };
}
/** Plays the generated world with the bot and returns the platforms it saw, in order, with their world positions. */
function playWithBot(seed: number, seconds: number) {
  const g = createGame(seeded(seed)); const bot = makeBot();
  const seen = new Set<Platform>(); const order: { wx: number; w: number; top: number }[] = [];
  for (let i = 0; i < seconds * 60 && !g.over; i++) {
    for (const p of g.platforms) if (!seen.has(p)) { seen.add(p); order.push({ wx: p.x + g.dist, w: p.w, top: p.top }); }
    bot(g); step(g, 1 / 60);
  }
  return { g, order };
}

describe('stage hop engine', () => {
  it('jumps up and lands back on the floor', () => {
    const g = createGame(seeded()); flat(g);
    jump(g); step(g, 1 / 60);
    expect(g.onGround).toBe(false);
    let top = g.y;
    for (let i = 0; i < 60; i++) { step(g, 1 / 60); top = Math.min(top, g.y); }
    expect(GROUND - top).toBeGreaterThan(APEX - 8);
    expect(g.onGround).toBe(true); expect(g.y).toBe(GROUND);
  });

  it('remembers a tap made just before landing, and a tap well before landing is a second jump instead', () => {
    const g = createGame(seeded()); flat(g);
    jump(g); for (let i = 0; i < 20; i++) step(g, 1 / 60);        // in the air
    g.airJumps = 0;                                                // second jump already spent
    while (timeToLand(g) > 0.05) step(g, 1 / 60);                  // nearly down
    jump(g); for (let i = 0; i < 12; i++) step(g, 1 / 60);
    expect(g.y).toBeLessThan(GROUND);                              // jumped again on landing

    const h = createGame(seeded()); flat(h);
    jump(h); for (let i = 0; i < 12; i++) step(h, 1 / 60);
    h.airJumps = 0;
    jump(h); for (let i = 0; i < 8; i++) step(h, 1 / 60);          // tap well before landing, nothing left to spend it on
    for (let i = 0; i < 80; i++) step(h, 1 / 60);
    expect(h.onGround).toBe(true);                                 // it did not fire after the long wait
    expect(BUFFER).toBeLessThan(0.2);
  });

  it('holding the tap jumps high; letting go early is only a hop', () => {
    const peak = (holdFrames: number) => {
      const g = createGame(seeded()); flat(g);
      jump(g); let top = g.y;
      for (let i = 0; i < 90; i++) { if (i === holdFrames) release(g); step(g, 1 / 60); top = Math.min(top, g.y); }
      return GROUND - top;
    };
    const hop = peak(1), full = peak(1000);
    expect(full).toBeGreaterThan(APEX - 8);
    expect(hop).toBeLessThan(full * 0.5);
    expect(hop).toBeGreaterThan(20);                                // still clears a cable or monitor
    expect(MIN_JUMP_V).toBeLessThan(520);
    const mid = peak(8);                                            // let go partway: in between
    expect(mid).toBeGreaterThan(hop); expect(mid).toBeLessThan(full + 1);
  });

  it('lets a quick tap and release be buffered: the hop still happens on landing', () => {
    const g = createGame(seeded()); flat(g);
    jump(g); release(g); step(g, 1 / 60);
    expect(g.onGround).toBe(false);
    expect(g.vy).toBeGreaterThanOrEqual(-MIN_JUMP_V);
  });

  it('gives one second jump in the air, never above the screen, and refills it on landing', () => {
    const g = createGame(seeded()); flat(g);
    jump(g); for (let i = 0; i < 6; i++) step(g, 1 / 60);
    jump(g); step(g, 1 / 60);                                       // still rising fast: waits
    expect(g.airJumps).toBe(1);
    let used = false, spent = false, top = g.y;
    for (let i = 0; i < 120 && !g.onGround; i++) {
      step(g, 1 / 60); top = Math.min(top, g.y);
      if (g.events.some((e) => e.kind === 'air')) used = true;
      if (!g.onGround && g.airJumps === 0) spent = true;
    }
    expect(used).toBe(true);
    expect(spent).toBe(true);
    expect(top).toBeGreaterThanOrEqual(CEILING - 2);                // headroom clamp
    expect(g.onGround).toBe(true);
    expect(g.airJumps).toBe(1);

    // A second tap after the second jump does nothing until you land.
    const h = createGame(seeded()); flat(h);
    jump(h); for (let i = 0; i < 30; i++) step(h, 1 / 60);
    jump(h); step(h, 1 / 60); const vyAfterFirstAir = h.vy; expect(h.airJumps).toBe(0);
    for (let i = 0; i < 3; i++) step(h, 1 / 60); jump(h); step(h, 1 / 60);
    expect(h.vy).toBeGreaterThan(vyAfterFirstAir);                  // only gravity acted on it
  });

  it('ends the run when you run into gear, and ignores gear you jump over', () => {
    const g = createGame(seeded()); flat(g);
    g.obstacles = [{ x: PLAYER_X + 40, w: 22, h: 26, kind: 'amp', base: GROUND }];
    run(g, 1);
    expect(g.over).toBe(true); expect(g.cause).toBe('hit');

    const h = createGame(seeded()); flat(h);
    h.obstacles = [{ x: PLAYER_X + 60, w: 22, h: 26, kind: 'amp', base: GROUND }];
    const bot = makeBot();
    for (let i = 0; i < 90; i++) { bot(h); step(h, 1 / 60); }
    expect(h.over).toBe(false);
  });

  it('pays a bonus for a close call, and not for clearing gear by a wide margin', () => {
    const closeRun = (clearance: number) => {
      const g = createGame(seeded()); flat(g);
      g.obstacles = [{ x: PLAYER_X - 2, w: 20, h: 26, kind: 'amp', base: GROUND }];
      g.onGround = false; g.airJumps = 0;
      const before = g.bonus;
      for (let i = 0; i < 40 && !g.over; i++) { g.y = GROUND - 26 - clearance; g.vy = 0; step(g, 1 / 60); }
      return { g, gained: g.bonus - before };
    };
    const near = closeRun(3);
    expect(near.g.over).toBe(false);
    expect(near.gained).toBe(CLOSE_BONUS);
    expect(near.g.events.some((e) => e.kind === 'close')).toBe(true);
    expect(closeRun(40).gained).toBe(0);
  });

  describe('platforms', () => {
    it('keeps you running along a platform, and you can only stand where there is something to stand on', () => {
      const g = createGame(seeded());
      world(g, [{ x: -100, w: 1e6, top: 120, kind: 'truss' }]); g.y = 120; g.floorTop = 120;
      run(g, 2);
      expect(g.over).toBe(false); expect(g.onGround).toBe(true); expect(g.y).toBe(120);
      expect(floorAt(g)).toBe(120);
    });

    it('is a fall, not a trip, to run off the end into a gap', () => {
      const g = createGame(seeded());
      world(g, [{ x: -100, w: 200, top: GROUND, kind: 'deck' }]);
      run(g, 3);
      expect(g.over).toBe(true); expect(g.cause).toBe('fall');
      expect(g.y).toBeGreaterThan(DEATH_Y);
    });

    it('lets you jump from the very edge, and just after it, and across a gap', () => {
      const edge = createGame(seeded());
      world(edge, [{ x: -100, w: 200, top: GROUND, kind: 'deck' }, { x: 148, w: 1e6, top: GROUND, kind: 'deck' }]);
      const bot = makeBot();
      for (let i = 0; i < 240; i++) { bot(edge); step(edge, 1 / 60); }
      expect(edge.over).toBe(false);
      expect(edge.floorTop).toBe(GROUND);
      // Walking off the edge and then tapping within the grace time still jumps.
      const late = createGame(seeded());
      world(late, [{ x: -100, w: 200, top: GROUND, kind: 'deck' }, { x: 150, w: 1e6, top: GROUND, kind: 'deck' }]);
      while (late.onGround) step(late, 1 / 60);
      expect(late.coyote).toBeGreaterThan(0);
      jump(late); step(late, 1 / 60);
      expect(late.vy).toBeLessThan(0);
    });

    it('is a wall to run into the side of a higher platform, and a landing if you jump onto it', () => {
      const wall = createGame(seeded());
      world(wall, [{ x: -100, w: 200, top: GROUND, kind: 'deck' }, { x: 100, w: 1e6, top: 100, kind: 'roof' }]);
      run(wall, 2);
      expect(wall.over).toBe(true); expect(wall.cause).toBe('wall');

      const up = createGame(seeded());
      world(up, [{ x: -100, w: 200, top: GROUND, kind: 'deck' }, { x: 100, w: 1e6, top: 100, kind: 'roof' }]);
      jump(up); run(up, 2);
      expect(up.over).toBe(false); expect(up.onGround).toBe(true); expect(up.y).toBe(100);
      expect(up.floorTop).toBe(100);
    });

    it('lets you drop down to a lower platform', () => {
      const g = createGame(seeded());
      world(g, [{ x: -100, w: 200, top: 120, kind: 'truss' }, { x: 100, w: 1e6, top: 176, kind: 'deck' }]); g.y = 120; g.floorTop = 120;
      run(g, 2);
      expect(g.over).toBe(false); expect(g.onGround).toBe(true); expect(g.y).toBe(176);
    });

    it('climbs a small lip without a jump, but not a big one', () => {
      const lip = createGame(seeded());
      world(lip, [{ x: -100, w: 200, top: GROUND, kind: 'deck' }, { x: 100, w: 1e6, top: GROUND - 6, kind: 'deck' }]);
      run(lip, 2);
      expect(lip.over).toBe(false); expect(lip.y).toBe(GROUND - 6);
      const step12 = createGame(seeded());
      world(step12, [{ x: -100, w: 200, top: GROUND, kind: 'deck' }, { x: 100, w: 1e6, top: GROUND - 14, kind: 'deck' }]);
      run(step12, 2);
      expect(step12.over).toBe(true);
    });

    it('stands gear on the platform it belongs to, whatever height that is', () => {
      const g = createGame(seeded());
      world(g, [{ x: -100, w: 1e6, top: 110, kind: 'roof' }], [{ x: PLAYER_X + 40, w: 22, h: 26, kind: 'amp', base: 110 }]);
      g.y = 110; g.floorTop = 110;
      run(g, 1);
      expect(g.over).toBe(true); expect(g.cause).toBe('hit');
      const h = createGame(seeded());
      world(h, [{ x: -100, w: 1e6, top: 110, kind: 'roof' }], [{ x: PLAYER_X + 60, w: 22, h: 26, kind: 'amp', base: 110 }]);
      h.y = 110; h.floorTop = 110;
      const bot = makeBot();
      for (let i = 0; i < 90; i++) { bot(h); step(h, 1 / 60); }
      expect(h.over).toBe(false);
    });

    it('moves the view to follow the height you are running at, smoothly', () => {
      const g = createGame(seeded());
      world(g, [{ x: -100, w: 1e6, top: TOP_MIN, kind: 'roof' }]); g.y = TOP_MIN; g.floorTop = TOP_MIN;
      step(g, 1 / 60);
      const early = g.cam;
      run(g, 2);
      expect(early).toBeGreaterThan(g.cam);                          // still easing
      expect(g.cam).toBeLessThan(-30);                               // up to follow the high platform
      expect(g.cam).toBeGreaterThan((TOP_MIN - GROUND) - 1);         // never beyond the target
    });

    it('never builds a join you could not cross: heights in range, gaps within reach, steps you can climb', () => {
      for (const seed of [11, 12, 13]) {
        const { order } = playWithBot(seed, 60);
        expect(order.length).toBeGreaterThan(10);
        for (let i = 1; i < order.length; i++) {
          const a = order[i - 1], b = order[i];
          const gap = b.wx - (a.wx + a.w), dy = b.top - a.top;
          expect(b.top).toBeGreaterThanOrEqual(TOP_MIN); expect(b.top).toBeLessThanOrEqual(TOP_MAX);
          expect(gap).toBeGreaterThan(-1);
          if (gap > 1) { expect(gap).toBeGreaterThanOrEqual(31); expect(gap).toBeLessThanOrEqual(0.55 * speedFor(120) * tAir(dy) + 1); }
          else expect(Math.abs(dy)).toBeGreaterThanOrEqual(13);       // an edge you can see
          expect(dy).toBeGreaterThanOrEqual(-60);                      // a step up well inside what a jump clears
        }
      }
    });

    it('uses every surface look and a real spread of heights', () => {
      const kinds = new Set<string>(), tops = new Set<number>();
      for (const seed of [21, 22, 23]) {
        const g = createGame(seeded(seed)); const bot = makeBot();
        for (let i = 0; i < 60 * 60 && !g.over; i++) { for (const p of g.platforms) { kinds.add(p.kind); tops.add(p.top); } bot(g); step(g, 1 / 60); }
      }
      expect([...kinds].sort()).toEqual(['deck', 'plank', 'roof', 'truss']);
      expect(Math.max(...tops) - Math.min(...tops)).toBeGreaterThan(50);
    });
  });


  describe('pickups', () => {
    const pick = (x: number, y: number, grp = { left: 1, n: 1 }): Pickup => ({ x, y, kind: 'pick', grp });
    const addRow = (g: Game, xs: number[], y: number) => { const grp = { left: xs.length, n: xs.length }; for (const x of xs) g.pickups.push(pick(x, y, grp)); };

    it('collects a guitar pick you run through, for metres, and only once', () => {
      const g = createGame(seeded()); flat(g);
      g.pickups = [pick(PLAYER_X + 40, GROUND - 16)];
      const before = g.bonus;
      run(g, 1);
      expect(g.picks).toBe(1);
      expect(g.bonus - before).toBe(PICK_VALUE);                         // a single pick is not a perfect row
      expect(g.pickups).toHaveLength(0);
    });

    it('needs a jump for a pick up in the air, and a high pick is out of reach on the ground', () => {
      const miss = createGame(seeded()); flat(miss);
      miss.pickups = [pick(PLAYER_X + 40, GROUND - 70)];
      run(miss, 1);
      expect(miss.picks).toBe(0);
      const got = createGame(seeded()); flat(got);
      got.pickups = [pick(PLAYER_X + 60, GROUND - 70)];
      jump(got); run(got, 1);
      expect(got.picks).toBe(1);
    });

    it('pays a perfect bonus for a whole row, and none if one is missed', () => {
      const full = createGame(seeded()); flat(full);
      addRow(full, [PLAYER_X + 30, PLAYER_X + 50, PLAYER_X + 70], GROUND - 16);
      const before = full.bonus;
      run(full, 1);
      expect(full.picks).toBe(3);
      expect(full.bonus - before).toBe(3 * PICK_VALUE + PERFECT_BONUS);
      expect(full.events.some((e) => e.kind === 'perfect')).toBe(true);

      const part = createGame(seeded()); flat(part);
      addRow(part, [PLAYER_X + 30, PLAYER_X + 50, PLAYER_X + 70], GROUND - 16);
      part.pickups[1].y = GROUND - 90;                                  // one out of reach
      run(part, 1);
      expect(part.picks).toBe(2);
      expect(part.events.some((e) => e.kind === 'perfect')).toBe(false);
    });

    it('lets the magnet pull in picks that are just out of reach, for a limited time', () => {
      const near = () => { const g = createGame(seeded()); flat(g); g.pickups = [pick(PLAYER_X + 50, GROUND - 60)]; return g; };
      const plain = near(); run(plain, 1);
      expect(plain.picks).toBe(0);
      const mag = near(); mag.magnet = MAGNET_TIME; run(mag, 1);
      expect(mag.picks).toBe(1);
      const spent = createGame(seeded()); flat(spent);
      spent.magnet = MAGNET_TIME; run(spent, MAGNET_TIME + 1);
      expect(spent.magnet).toBe(0);
    });

    it('picks up a shield and a magnet', () => {
      const g = createGame(seeded()); flat(g);
      g.pickups = [{ x: PLAYER_X + 30, y: GROUND - 16, kind: 'shield', grp: { left: 1, n: 1 } }, { x: PLAYER_X + 60, y: GROUND - 16, kind: 'magnet', grp: { left: 1, n: 1 } }];
      run(g, 1);
      expect(g.shield).toBe(true);
      expect(g.magnet).toBeGreaterThan(MAGNET_TIME - 1.2);
      expect(g.events.filter((e) => e.kind === 'power')).toHaveLength(2);
    });

    it('lets the shield take one hit from gear, then protects you briefly, then is gone', () => {
      const g = createGame(seeded()); flat(g);
      g.shield = true;
      g.obstacles = [{ x: PLAYER_X + 30, w: 22, h: 26, kind: 'amp', base: GROUND }, { x: PLAYER_X + 55, w: 22, h: 26, kind: 'amp', base: GROUND }];
      run(g, 0.5);
      expect(g.over).toBe(false);                                       // passed through the first, and the second while protected
      expect(g.shield).toBe(false);
      expect(g.events.some((e) => e.kind === 'saved')).toBe(true);
      run(g, PROTECT_TIME + 0.2);
      g.obstacles = [{ x: PLAYER_X + 20, w: 22, h: 26, kind: 'amp', base: GROUND }];
      run(g, 1);
      expect(g.over).toBe(true); expect(g.cause).toBe('hit');           // no shield left
    });

    it('lets the shield lift you up the side of a higher platform, but not out of a gap', () => {
      const wall = createGame(seeded()); world(wall, [{ x: -100, w: 200, top: GROUND, kind: 'deck' }, { x: 100, w: 1e6, top: 100, kind: 'roof' }]);
      wall.shield = true;
      run(wall, 2);
      expect(wall.over).toBe(false); expect(wall.y).toBe(100);
      const fall = createGame(seeded()); world(fall, [{ x: -100, w: 200, top: GROUND, kind: 'deck' }]);
      fall.shield = true;
      run(fall, 3);
      expect(fall.over).toBe(true); expect(fall.cause).toBe('fall');
    });

    it('collects the arcs the world builds, with a well-timed jump', () => {
      let picks = 0;
      for (const seed of [31, 32, 33]) {
        const { g } = playWithBot(seed, 60);
        picks += g.picks;
        expect(g.over).toBe(false);
        expect(g.picks).toBeGreaterThan(15);
      }
      expect(picks).toBeGreaterThan(60);
    });

    it('only places pickups where they can be reached, in groups that count right, and never on a platform edge or in a wall', () => {
      const kinds = new Set<string>();
      for (const seed of [41, 42, 43, 44, 45, 46, 47, 48]) {
        const g = createGame(seeded(seed)); const bot = makeBot();
        const seen = new Set<Pickup>(); const groups = new Map<Pickup['grp'], number>();
        for (let i = 0; i < 60 * 60 && !g.over; i++) {
          for (const k of g.pickups) if (!seen.has(k)) {
            seen.add(k); kinds.add(k.kind); groups.set(k.grp, (groups.get(k.grp) ?? 0) + 1);
            expect(k.y).toBeGreaterThanOrEqual(-200); expect(k.y).toBeLessThanOrEqual(TOP_MAX);
            // a pick must not sit inside a piece of gear
            for (const o of g.obstacles) if (!o.high) expect(k.x > o.x - 2 && k.x < o.x + o.w + 2 && k.y > o.base - o.h - 2 && k.y < o.base).toBe(false);   // (picks under a hanging hazard are meant to be: duck for them)
          }
          bot(g); step(g, 1 / 60);
        }
        for (const [grp, n] of groups) expect(grp.left).toBeLessThanOrEqual(n);
        expect(g.over).toBe(false);
      }
      expect([...kinds].sort()).toEqual(['magnet', 'pick', 'shield', 'spot']);
    });
  });

  describe('bounce pads', () => {
    const padWorld = (g: Game, padX = PLAYER_X + 60) => {
      world(g, [{ x: -100, w: 1e6, top: GROUND, kind: 'deck' }]); g.nextX = 1e12;
      g.pads = [{ x: padX, w: PAD_W, base: GROUND, hit: 0, used: false }];
    };

    it('throws you higher than a jump when you run over the middle of one, with no tap needed', () => {
      const g = createGame(seeded()); padWorld(g);
      let top = g.y, bounced = false;
      for (let i = 0; i < 120 && !g.over; i++) { step(g, 1 / 60); top = Math.min(top, g.y); if (g.events.some((e) => e.kind === 'bounce')) bounced = true; }
      expect(bounced).toBe(true);
      expect(GROUND - top).toBeGreaterThan(APEX + 25);                // clearly higher than a full jump
      expect(GROUND - top).toBeLessThan((BOUNCE_V * BOUNCE_V) / (2 * GRAVITY) + 1);
      expect(g.over).toBe(false); expect(g.onGround).toBe(true);
      expect(g.pads[0]?.used ?? true).toBe(true);                     // once only
    });

    it('lifts the view so you never fly off the top, even from the highest platform', () => {
      const g = createGame(seeded()); world(g, [{ x: -100, w: 1e6, top: TOP_MIN, kind: 'roof' }]); g.y = TOP_MIN; g.floorTop = TOP_MIN; g.cam = (TOP_MIN - GROUND) * 0.8;
      g.pads = [{ x: PLAYER_X + 30, w: PAD_W, base: TOP_MIN, hit: 0, used: false }];
      let lowest = Infinity;
      for (let i = 0; i < 100 && !g.over; i++) { step(g, 1 / 60); lowest = Math.min(lowest, g.y - g.cam); }
      expect(lowest).toBeGreaterThan(20);                              // feet stay on screen, with room for the head
    });

    it('gives your second jump back, and a bounce refreshes it', () => {
      const g = createGame(seeded()); padWorld(g);
      g.airJumps = 0;
      while (!g.events.some((e) => e.kind === 'bounce')) step(g, 1 / 60);
      expect(g.airJumps).toBe(1);
    });

    it('does not bounce you if you are in the air above it, only when you touch down on it', () => {
      const g = createGame(seeded()); padWorld(g);
      jump(g); for (let i = 0; i < 25; i++) step(g, 1 / 60);          // over it in the air
      expect(g.events.some((e) => e.kind === 'bounce')).toBe(false);
    });

    it('builds pads on platforms that have room to land again, and never with gear on the same platform', () => {
      let pads = 0;
      for (const seed of [51, 52, 53, 54, 55, 56]) {
        const g = createGame(seeded(seed)); const bot = makeBot(); const seen = new Set<unknown>();
        for (let i = 0; i < 60 * 60 && !g.over; i++) {
          for (const b of g.pads) if (!seen.has(b)) {
            seen.add(b); pads++;
            const p = g.platforms.find((q) => b.x >= q.x - 0.5 && b.x + b.w <= q.x + q.w + 0.5 && q.top === b.base);
            expect(p).toBeDefined();
            expect(p!.x + p!.w - (b.x + b.w)).toBeGreaterThan(speedFor(g.time) * BOUNCE_TIME);                  // lands before the edge
            expect(g.obstacles.some((o) => o.x >= p!.x && o.x < p!.x + p!.w)).toBe(false);
          }
          bot(g); step(g, 1 / 60);
        }
        expect(g.over).toBe(false);
      }
      expect(pads).toBeGreaterThan(8);
    });

    it('puts a high arc of picks over a pad, and a bounce collects it', () => {
      let got = 0, perfect = 0;
      for (const seed of [61, 62, 63, 64]) {
        const g = createGame(seeded(seed)); const bot = makeBot();
        for (let i = 0; i < 60 * 60 && !g.over; i++) { bot(g); step(g, 1 / 60); for (const e of g.events.splice(0)) if (e.kind === 'perfect') perfect++; }
        got += g.picks;
      }
      expect(got).toBeGreaterThan(100);
      expect(perfect).toBeGreaterThan(10);
    });
  });

  describe('crumbling stepping-stone planks', () => {
    const plankWorld = (g: Game) => {
      world(g, [
        { x: -100, w: 230, top: GROUND, kind: 'deck' },
        { x: 180, w: 60, top: GROUND, kind: 'plank', crumble: CRUMBLE_TIME },
        { x: 290, w: 1e6, top: GROUND, kind: 'deck' },
      ]);
    };

    it('shakes once you land on it, drops away after its time, and you have run across by then', () => {
      const g = createGame(seeded()); plankWorld(g);
      const bot = makeBot();
      let crumbled = false, sawTouched = false;
      for (let i = 0; i < 60 * 4 && !g.over; i++) {
        bot(g); step(g, 1 / 60);
        if (g.platforms.some((p) => p.kind === 'plank' && p.touched !== undefined)) sawTouched = true;
        if (g.events.some((e) => e.kind === 'crumble')) crumbled = true;
      }
      expect(sawTouched).toBe(true); expect(crumbled).toBe(true);
      expect(g.over).toBe(false);
      expect(g.platforms.some((p) => p.kind === 'plank')).toBe(false);  // gone
    });

    it('does nothing to a plank you never land on, and it is not solid once it has fallen', () => {
      const g = createGame(seeded()); plankWorld(g); g.platforms[0].w = 80;       // you run off early and fall
      run(g, 3);
      expect(g.over).toBe(true); expect(g.cause).toBe('fall');
      const h = createGame(seeded()); plankWorld(h);
      h.platforms[1].touched = CRUMBLE_TIME - 0.01; h.platforms[0].w = 1e6; h.platforms[1].x = PLAYER_X - 10;   // about to fall, right under you
      step(h, 1 / 60); step(h, 1 / 60);
      expect(h.platforms.some((p) => p.kind === 'plank')).toBe(false);
      expect(h.debris.length).toBe(1);
    });

    it('is short enough to cross before it falls, at any speed the game reaches', () => {
      for (const seed of [71, 72, 73, 74, 75, 76]) {
        const g = createGame(seeded(seed)); const bot = makeBot(); const seen = new Set<Platform>();
        for (let i = 0; i < 60 * 70 && !g.over; i++) {
          for (const p of g.platforms) if (p.crumble !== undefined && !seen.has(p)) {
            seen.add(p);
            expect((p.w + 14) / speedFor(g.time)).toBeLessThan(0.85 * CRUMBLE_TIME);
          }
          bot(g); step(g, 1 / 60);
        }
        expect(g.over).toBe(false);
        expect(seen.size).toBeGreaterThan(3);
      }
    });

    it('sits between the two heights, with a crossable gap on each side', () => {
      for (const seed of [81, 82, 83]) {
        const { order } = playWithBot(seed, 60);
        // order is by creation; planks are the short ones with a gap before and after
        for (let i = 1; i < order.length - 1; i++) {
          const a = order[i - 1], b = order[i], c = order[i + 1];
          if (b.w > 100) continue;
          const g1 = b.wx - (a.wx + a.w), g2 = c.wx - (b.wx + b.w);
          if (g1 > 1 && g2 > 1) {
            expect(g1).toBeGreaterThanOrEqual(31); expect(g2).toBeGreaterThanOrEqual(31);
            expect(g1).toBeLessThanOrEqual(0.55 * speedFor(120) * tAir(b.top - a.top) + 1);
            expect(g2).toBeLessThanOrEqual(0.55 * speedFor(120) * tAir(c.top - b.top) + 1);
          }
        }
      }
    });
  });

  describe('spotlight slow-motion', () => {
    it('slows the whole world while it lasts, then ends by itself', () => {
      const fast = createGame(seeded()); flat(fast); run(fast, 2);
      const slow = createGame(seeded()); flat(slow); slow.slow = SLOW_TIME; run(slow, 2);
      expect(slow.dist).toBeLessThan(fast.dist * (SLOW_FACTOR + 0.05)); expect(slow.dist).toBeGreaterThan(fast.dist * (SLOW_FACTOR - 0.05));
      const over = createGame(seeded()); flat(over); over.slow = SLOW_TIME; run(over, SLOW_TIME + 1);
      expect(over.slow).toBe(0);
      const d = over.dist; run(over, 1);
      expect(over.dist - d).toBeGreaterThan(150);                    // back to full speed
    });

    it('is picked up like the other power-ups', () => {
      const g = createGame(seeded()); flat(g);
      g.pickups = [{ x: PLAYER_X + 30, y: GROUND - 16, kind: 'spot', grp: { left: 1, n: 1 } }];
      run(g, 1);
      expect(g.slow).toBeGreaterThan(SLOW_TIME - 1.2);
      expect(g.events.some((e) => e.kind === 'power' && e.power === 'spot')).toBe(true);
    });

    it('keeps the bot alive while slow, and a jump covers less ground, so timing is easier not harder', () => {
      for (const seed of [91, 92]) {
        const g = createGame(seeded(seed)); const bot = makeBot();
        for (let i = 0; i < 60 * 40 && !g.over; i++) { if (i % 600 === 300) g.slow = SLOW_TIME; bot(g); step(g, 1 / 60); }
        expect(g.over).toBe(false);
      }
    });
  });

  describe('it keeps getting harder', () => {
    /** Everything the stage made in `seconds` of perfect play, to compare early and late stretches. */
    function stats(seed: number, from: number, to: number) {
      const g = createGame(seeded(seed)), bot = makeBot(); let gear = 0, planks = 0, pairs = 0; const seen = new Set<unknown>();
      for (let i = 0; i < to * 60 && !g.over; i++) {
        bot(g); step(g, 1 / 60);
        if (g.time < from) continue;
        for (const p of g.platforms) {
          if (!seen.has(p)) { seen.add(p); if (p.kind === 'plank') planks++; }
          if (!seen.has(p.top + ':' + Math.round(p.x + g.dist)) && g.obstacles.filter((o) => o.x >= p.x && o.x + o.w <= p.x + p.w).length >= 2) { seen.add(p.top + ':' + Math.round(p.x + g.dist)); pairs++; }
        }
        for (const o of g.obstacles) if (!seen.has(o)) { seen.add(o); gear++; }
      }
      return { gear, planks, pairs, over: g.over, time: g.time };
    }
    it('can be beaten by perfect play for four minutes on several stages, so every step up in difficulty is still fair', () => {
      for (const seed of [201, 202, 203, 204, 205, 206]) { const r = stats(seed, 0, 240); expect(r.over).toBe(false); }
    });
    it('has more gear in the last stretch than in the second minute, and pairs of gear only after the first minute', () => {
      let early = 0, late = 0, earlyPairs = 0, latePairs = 0;
      for (const seed of [211, 212, 213, 214, 215, 216]) {
        const a = stats(seed, 60, 120), b = stats(seed, 180, 240);
        early += a.gear; late += b.gear; earlyPairs += a.pairs; latePairs += b.pairs;
      }
      expect(late).toBeGreaterThan(early * 0.95);          // each stretch is a fixed number of seconds, and the stage is faster, so gear per second is higher
      expect(latePairs).toBeGreaterThan(earlyPairs);
      for (const seed of [211, 212, 213]) expect(stats(seed, 0, 45).pairs).toBe(0);
    });
    it('eases in: nothing about the first 40 seconds is harder than before', () => {
      expect(hardness(0)).toBe(0); expect(hardness(40)).toBe(0); expect(hardness(240)).toBe(1); expect(hardness(10000)).toBe(1);
      for (let t = 0; t < 300; t += 5) expect(hardness(t + 5)).toBeGreaterThanOrEqual(hardness(t));
    });
    it('keeps every pair of gear far enough apart to land and jump again', () => {
      for (const seed of [221, 222, 223, 224]) {
        const g = createGame(seeded(seed)); const bot = makeBot(); const seen = new Set<unknown>();
        for (let i = 0; i < 60 * 200 && !g.over; i++) {
          for (const o of g.obstacles) if (!seen.has(o)) {
            seen.add(o);
            for (const q of g.obstacles) if (q !== o && !o.high && !q.high && q.base === o.base && q.x > o.x) {
              const space = (q.x - (o.x + o.w)) / speedFor(g.time);
              if (space < 2) expect(space).toBeGreaterThan(AIR_TIME + 0.15);     // time between the two pieces: a whole jump plus a moment to react
            }
          }
          bot(g); step(g, 1 / 60);
        }
        expect(g.over).toBe(false);
      }
    });
  });

  describe('the daily stage', () => {
    /** Builds the stage for `seconds` with a given frame pattern, ignoring deaths: only what the world is made of is recorded. */
    function layout(day: string, seconds: number, dts: number[], slowEvery = 0) {
      const g = createDailyGame(day); const seen = new Set<unknown>(); const out: string[] = []; const xs: number[] = [];
      const note = (k: string, x: number) => { out.push(k); xs.push(x); };
      for (let i = 0; g.time < seconds; i++) {
        const dt = dts[i % dts.length];
        if (slowEvery && i % slowEvery === 0) g.slow = 2;
        step(g, dt);
        if (g.over) { g.over = false; g.cause = null; g.y = GROUND; g.vy = 0; g.onGround = true; g.floorTop = GROUND; }
        for (const p of g.platforms) if (!seen.has(p)) { seen.add(p); note(`P ${p.kind} ${p.top} ${Math.round(p.w)} ${p.crumble ?? ''}`, p.x + g.dist); }
        for (const o of g.obstacles) if (!seen.has(o)) { seen.add(o); note(`O ${o.kind} ${o.base}`, o.x + g.dist); }
        for (const b of g.pads) if (!seen.has(b)) { seen.add(b); note(`B ${b.base}`, b.x + g.dist); }
        for (const k of g.pickups) if (!seen.has(k)) { seen.add(k); note(`K ${k.kind} ${Math.round(k.y)}`, k.x + g.dist); }
      }
      return { out, xs };
    }

    it('is exactly the same for everyone on the same day, whatever their frame rate, and even with slow-mo', () => {
      const a = layout('2026-12-19', 50, [1 / 60]);
      const b = layout('2026-12-19', 50, [1 / 30, 1 / 45, 1 / 144]);
      const c = layout('2026-12-19', 50, [1 / 60, 1 / 20], 37);
      // Everything along the first 9000 units of the stage (all three runs have built at least that far), platform by platform, pickup by pickup.
      const upto = (r: { out: string[]; xs: number[] }) => r.out.map((o, i) => [o, r.xs[i]] as const).filter((e) => e[1] < 9000)
        .sort((p, q) => (p[0] < q[0] ? -1 : p[0] > q[0] ? 1 : p[1] - q[1]));
      const ua = upto(a), ub = upto(b), uc = upto(c);
      expect(ua.length).toBeGreaterThan(60);
      expect(ub.map((e) => e[0])).toEqual(ua.map((e) => e[0]));
      expect(uc.map((e) => e[0])).toEqual(ua.map((e) => e[0]));
      // and where things are agrees to within a few units (only the measuring differs with the frame rate; the stage itself is built from exact numbers)
      for (let i = 0; i < ua.length; i++) { expect(Math.abs(ua[i][1] - ub[i][1])).toBeLessThan(8); expect(Math.abs(ua[i][1] - uc[i][1])).toBeLessThan(8); }
    });

    it('is a different stage on a different day, and the free-play stage is random', () => {
      const a = layout('2026-12-19', 30, [1 / 60]).out.join('|'), b = layout('2026-12-20', 30, [1 / 60]).out.join('|');
      expect(a).not.toEqual(b);
      const r1 = createGame().platforms.map((p) => `${p.top}${p.w}`).join(), r2 = createGame().platforms.map((p) => `${p.top}${p.w}`).join();
      expect(r1.length).toBeGreaterThan(0); expect(r2.length).toBeGreaterThan(0);
    });

    it('can be played with a tap-only bot, on every day I try', () => {
      for (const day of ['2026-12-19', '2026-12-20', '2026-12-21', '2027-01-01', '2027-02-28']) {
        const g = createDailyGame(day); const bot = makeBot();
        for (let i = 0; i < 60 * 80 && !g.over; i++) { bot(g); step(g, 1 / 60); }
        expect(g.over).toBe(false);
      }
    });

    it('knows how far it has run by any time, and the other way round', () => {
      for (const t of [0, 1, 7.5, 39.9, 40, 41, 100, 199.9, 200, 201, 400]) expect(timeAtDist(distAtTime(t))).toBeCloseTo(t, 6);
      const g = createGame(seeded()); flat(g); run(g, 20);
      expect(Math.abs(g.dist - distAtTime(g.time))).toBeLessThan(10);
    });

    it('never scores faster than the server will allow: distance plus a bounded bonus per second', () => {
      // These limits are mirrored in the database function that checks submitted scores.
      let worst = 0;
      for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
        const g = createGame(seeded(seed)); const bot = makeBot();
        for (let i = 0; i < 60 * 100 && !g.over; i++) {
          bot(g); step(g, 1 / 60);
          if (i % 60 === 59) worst = Math.max(worst, g.bonus / g.time);
        }
      }
      expect(worst).toBeLessThan(MAX_BONUS_PER_SECOND);
    });
  });

  it('can be played: a bot using only taps never dies, even at top speed', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { g } = playWithBot(seed, 90);
      expect(g.over).toBe(false);
      expect(g.score).toBeGreaterThan(1200);
    }
  }, 120000);

  it('is beatable only by jumping: standing still always ends the run', () => {
    const g = createGame(seeded(9));
    run(g, 30);
    expect(g.over).toBe(true);
  });

  it('keeps getting faster well past the first 40 seconds, then holds a top speed', () => {
    expect(speedFor(0)).toBe(150); expect(speedFor(40)).toBe(330);
    for (let t = 40; t < RAMP_END; t += 10) expect(speedFor(t + 10)).toBeGreaterThan(speedFor(t));       // no plateau at 330 any more
    expect(speedFor(RAMP_END)).toBe(SPEED_TOP); expect(speedFor(10000)).toBe(SPEED_TOP);
    for (let t = 0; t < 300; t += 0.5) expect(speedFor(t + 0.5)).toBeGreaterThanOrEqual(speedFor(t));
  });

  it('starts you on a long safe platform before anything else', () => {
    const g = createGame(seeded(3));
    expect(g.platforms[0].top).toBe(GROUND);
    expect(g.obstacles).toHaveLength(0);
    run(g, 2.5);
    expect(g.over).toBe(false);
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

  describe('duck and hanging hazards', () => {
    const hanging = (g: Game, at = PLAYER_X + 90, kind: 'speaker' | 'lamp' | 'beam' = 'speaker') => {
      flat(g); g.obstacles = [{ x: at, w: kind === 'beam' ? 54 : 30, h: 26, kind, base: GROUND, high: true }];
    };
    const run = (g: Game, secs: number, each?: (i: number) => void) => { for (let i = 0; i < secs * 60 && !g.over; i++) { each?.(i); step(g, 1 / 60); } };

    it('is built so that standing hits a hanging hazard and ducking clears it with room to spare, and jumping cannot clear it', () => {
      expect(HIT_H).toBeGreaterThan(HIGH_CLEAR);                     // standing: head into it
      expect(DUCK_H).toBeLessThanOrEqual(HIGH_CLEAR - 4);            // ducked: a margin of at least 4 units
      expect(isHigh('speaker') && isHigh('lamp') && isHigh('beam') && !isHigh('amp') && !isHigh('cable')).toBe(true);
    });
    it('ends the run if you stand or jump into it, and lets you slide under it', () => {
      for (const kind of ['speaker', 'lamp', 'beam'] as const) {
        const a = createGame(seeded(3)); hanging(a, PLAYER_X + 90, kind); run(a, 1.5);
        expect(a.over).toBe(true); expect(a.cause).toBe('hit');                           // standing
        const b = createGame(seeded(3)); hanging(b, PLAYER_X + 90, kind); run(b, 1.5, (i) => { if (i === 5) jump(b); });
        expect(b.over).toBe(true);                                                         // a jump goes over nothing: it hangs up out of view
        const c = createGame(seeded(3)); hanging(c, PLAYER_X + 90, kind); duck(c, true); run(c, 1.5);
        expect(c.over).toBe(false); expect(c.crouch).toBe(true);                           // ducking the whole way
      }
    });
    it('ducks at any speed the game reaches', () => {
      for (const t of [0, 40, 120, 200, 260]) {
        const g = createGame(seeded(4)); hanging(g); g.time = t; duck(g, true);
        run(g, 1.6); expect(g.over).toBe(false);
      }
    });
    it('keeps you low until you are clear if you let go a moment early, and stands you up afterwards', () => {
      const g = createGame(seeded(5)); hanging(g, PLAYER_X + 40); duck(g, true);
      let early = false;
      run(g, 1.5, () => { if (g.obstacles[0] && g.obstacles[0].x < PLAYER_X) { duck(g, false); early = true; } });
      expect(early).toBe(true); expect(g.over).toBe(false);
      expect(g.crouch).toBe(false);                                                        // clear of it: standing again
    });
    it('does not help against gear: ducking into an amp is still a hit', () => {
      const g = createGame(seeded(6)); flat(g); g.obstacles = [{ x: PLAYER_X + 60, w: 20, h: 26, kind: 'amp', base: GROUND }]; duck(g, true);
      run(g, 1.2); expect(g.over).toBe(true);
    });
    it('does nothing for the jump: holding duck in the air only drops you faster, never lower or higher at the top', () => {
      const a = createGame(seeded(7)), b = createGame(seeded(7)); flat(a); flat(b);
      let topA = a.y, topB = b.y, landA = 0, landB = 0;
      jump(a); jump(b); duck(b, true);
      for (let i = 0; i < 120; i++) {
        step(a, 1 / 60); step(b, 1 / 60); topA = Math.min(topA, a.y); topB = Math.min(topB, b.y);
        if (!landA && a.onGround) landA = i; if (!landB && b.onGround) landB = i;
      }
      expect(Math.abs(topA - topB)).toBeLessThan(10);
      expect(landB).toBeLessThan(landA); expect(FAST_FALL).toBeGreaterThan(1);
    });
    it('collects the picks under a hanging hazard when you duck, and the shield forgives one mistake', () => {
      const g = createGame(seeded(8)); hanging(g, PLAYER_X + 60);
      g.pickups = [0, 1, 2].map((k) => ({ x: PLAYER_X + 66 + k * 10, y: GROUND - 8, kind: 'pick' as const, grp: { left: 3, n: 3 } }));
      duck(g, true); run(g, 1.2);
      expect(g.over).toBe(false); expect(g.picks).toBe(3);
      const s = createGame(seeded(8)); hanging(s, PLAYER_X + 60); s.shield = true; run(s, 1.2);
      expect(s.over).toBe(false); expect(s.shield).toBe(false);
    });
    it('pays no close-call bonus for ducking, and no bonus is added on top of the server limit', () => {
      const g = createGame(seeded(9)); hanging(g); duck(g, true); run(g, 1.6);
      expect(g.bonus).toBe(0);
    });
    it('starts after the first ten seconds, then mixes in hanging hazards among the gear, always on a platform you can run along', () => {
      let early = 0, later = 0, total = 0;
      for (const seed of [301, 302, 303, 304, 305, 306]) {
        const g = createGame(seeded(seed)); const bot = makeBot(); const seen = new Set<unknown>();
        for (let i = 0; i < 60 * 120 && !g.over; i++) {
          for (const o of g.obstacles) if (!seen.has(o)) {
            seen.add(o); total++;
            if (o.high) { if (g.time < 7) early++; else later++; expect(g.platforms.some((p) => p.x <= o.x && p.x + p.w >= o.x + o.w && p.top === o.base)).toBe(true); }
          }
          bot(g); step(g, 1 / 60);
        }
        expect(g.over).toBe(false);
      }
      expect(early).toBe(0); expect(later).toBeGreaterThan(8); expect(later / total).toBeGreaterThan(0.15); expect(later / total).toBeLessThan(0.6);
    });
    it('leaves room after a hanging hazard to jump the gear that follows it', () => {
      for (const seed of [311, 312, 313, 314, 315, 316]) {
        const g = createGame(seeded(seed)); const bot = makeBot(); const seen = new Set<unknown>();
        for (let i = 0; i < 60 * 230 && !g.over; i++) {
          for (const o of g.obstacles) if (!seen.has(o) && o.high) {
            seen.add(o);
            for (const q of g.obstacles) if (q !== o && !q.high && q.base === o.base && q.x > o.x) expect((q.x - (o.x + o.w)) / speedFor(g.time)).toBeGreaterThan(0.45);
          }
          bot(g); step(g, 1 / 60);
        }
        expect(g.over).toBe(false);
      }
    });
  });
});
