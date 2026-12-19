import { describe, it, expect } from 'vitest';
import {
  createGame, step, jump, release, timeToLand, floorAt, tAir, MEMBERS, GROUND, PLAYER_X, APEX, speedFor, BUFFER, MIN_JUMP_V, CEILING, CLOSE_BONUS,
  TOP_MIN, TOP_MAX, DEATH_Y, GRAVITY, JUMP_V, AIR_TIME, PICK_VALUE, PERFECT_BONUS, MAGNET_TIME, PROTECT_TIME, type Game, type Platform, type Obstacle, type Pickup,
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
    if (!g.onGround) return;
    const speed = speedFor(g.time);
    const cur = g.platforms.find((p) => p.x < PLAYER_X + 7 && p.x + p.w > PLAYER_X - 7 && Math.abs(p.top - g.y) < 0.01);
    if (!cur) return;
    const o = g.obstacles.find((q) => q.x >= cur.x && q.x + q.w <= cur.x + cur.w + 0.5 && q.x + q.w > PLAYER_X - 6);   // gear on this platform, still ahead
    if (o) { if ((o.x - PLAYER_X + o.w / 2) / speed <= AIR_TIME / 2 + 0.01) jump(g); return; }
    const next = g.platforms.filter((p) => p.x > cur.x).sort((p, q) => p.x - q.x)[0];
    if (!next) return;
    const gap = next.x - (cur.x + cur.w), dy = next.top - cur.top;
    if (gap > 1) { if ((cur.x + cur.w - PLAYER_X) / speed <= 0.02) jump(g); }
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
          if (gap > 1) { expect(gap).toBeGreaterThanOrEqual(43); expect(gap).toBeLessThanOrEqual(0.55 * speedFor(120) * tAir(dy) + 1); }
          else expect(Math.abs(dy)).toBeGreaterThanOrEqual(13);       // an edge you can see
          expect(dy).toBeGreaterThanOrEqual(-60);                      // a step up well inside what a jump clears
        }
      }
    });

    it('uses every surface look and a real spread of heights', () => {
      const kinds = new Set<string>(), tops = new Set<number>();
      for (const seed of [21, 22]) {
        const g = createGame(seeded(seed)); const bot = makeBot();
        for (let i = 0; i < 60 * 40 && !g.over; i++) { for (const p of g.platforms) { kinds.add(p.kind); tops.add(p.top); } bot(g); step(g, 1 / 60); }
      }
      expect([...kinds].sort()).toEqual(['deck', 'roof', 'truss']);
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
            expect(k.y).toBeGreaterThanOrEqual(14); expect(k.y).toBeLessThanOrEqual(TOP_MAX);
            // a pick must not sit inside a piece of gear
            for (const o of g.obstacles) expect(k.x > o.x - 2 && k.x < o.x + o.w + 2 && k.y > o.base - o.h - 2 && k.y < o.base).toBe(false);
          }
          bot(g); step(g, 1 / 60);
        }
        for (const [grp, n] of groups) expect(grp.left).toBeLessThanOrEqual(n);
        expect(g.over).toBe(false);
      }
      expect([...kinds].sort()).toEqual(['magnet', 'pick', 'shield']);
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

  it('gets faster but has a top speed', () => {
    expect(speedFor(0)).toBeLessThan(speedFor(30));
    expect(speedFor(10000)).toBeLessThanOrEqual(330);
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
});
