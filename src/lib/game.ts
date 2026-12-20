/**
 * "Stage Hop": your member runs along rooftop-style platforms on their own. One tap jumps: over gear, across gaps,
 * up onto higher platforms and down onto lower ones. Pure logic, no drawing. Everyone runs and jumps exactly the same.
 */
export const W = 300;
export const H = 220;
export const GROUND = 154;            // y of the first platform's surface (feet)
export const PLAYER_X = 64;
export const GRAVITY = 1500;
export const JUMP_V = 520;
export const AIR_TIME = (2 * JUMP_V) / GRAVITY;           // about 0.69 s
export const APEX = (JUMP_V * JUMP_V) / (2 * GRAVITY);    // about 90 units
export const HIT_HALF_W = 6;          // the hitbox is smaller than the drawing, so near-misses are forgiven
export const HIT_H = 34;
export const DUCK_H = 18;            // ducked, you are this tall: low enough to slide under a hanging hazard
export const HIGH_CLEAR = 26;        // a hanging hazard's underside is this far above the surface: standing (34) hits it, ducking (18) clears it by 8
export const FAST_FALL = 2.2;        // holding duck in the air makes you fall this much harder (never changes how high a jump goes)
export const FOOT_HALF_W = 7;         // your feet are a little wider, so you can land on the very edge of a platform
export const LEDGE_STEP = 8;          // a platform lip this much higher than your feet is climbed instead of hit
export const DEATH_Y = 250;           // feet this low means you fell down a gap
export const TOP_MIN = 104;           // the highest and lowest platform surfaces
export const TOP_MAX = 176;
export const BUFFER = 0.12;           // a tap just before landing still jumps
export const COYOTE = 0.08;           // a tap just after running off an edge still jumps
export const UNITS_PER_POINT = 12;
export const MIN_JUMP_V = 330;        // a quick tap is a hop this strong; holding the tap carries on up to JUMP_V
export const AIR_JUMP_V = 400;        // the second jump, in the air
export const AIR_JUMPS = 1;
export const AIR_BUFFER = 0.2;        // a tap in the air waits this long for the second jump to become available
export const RISE_LIMIT = 120;        // a second jump waits until you are near the top or falling, so a nervous double tap is not wasted
export const CEILING = 52;            // the highest your feet may climb above the camera's view (y), so your head stays on screen
export const CLOSE_GAP = 7;           // clearing gear by less than this many units is a close call
export const CLOSE_BONUS = 5;
export const PICK_R = 6;              // how big a pickup is for touching it
export const PICK_VALUE = 1;          // metres for each guitar pick
export const PERFECT_BONUS = 5;       // for collecting every pick in an arc or row
export const MAGNET_TIME = 8;         // seconds the magnet pulls picks in
export const MAGNET_RANGE = 80;
export const PROTECT_TIME = 1;        // seconds you pass through everything after the shield pops
export const CAM_FOLLOW = 0.8;        // how much the view follows the platform height you are on
export const BOUNCE_V = 640;          // a bounce pad throws you up this hard (a full jump is 520)
export const BOUNCE_TIME = (2 * BOUNCE_V) / GRAVITY;       // about 0.85 s in the air
export const PAD_W = 26;
export const CRUMBLE_TIME = 0.6;      // a stepping-stone plank falls this long after you first land on it
export const SLOW_TIME = 6;           // seconds the spotlight slows the world (real seconds)
export const MAX_BONUS_PER_SECOND = 6;  // the most bonus metres a run can earn each second (picks, perfects, close calls); the server enforces a limit above this
export const SLOW_FACTOR = 0.6;       // how fast the world runs while it lasts
const PLANK_GAP_MIN = 32;             // the shortest gap either side of a plank

export type ObstacleKind = 'amp' | 'amps' | 'monitor' | 'stack' | 'cable' | 'speaker' | 'lamp' | 'beam';
/** Hanging hazards hang from the rig above and reach up out of view, so they cannot be jumped, only ducked under. */
export const isHigh = (k: ObstacleKind) => k === 'speaker' || k === 'lamp' || k === 'beam';
/** base = the surface it stands on. gap = the closest your feet came above its top; passed = it is behind you now. */
export interface Obstacle { x: number; w: number; h: number; kind: ObstacleKind; base: number; gap?: number; passed?: boolean; high?: boolean }
export type PickupKind = 'pick' | 'shield' | 'magnet' | 'spot';
/** y is the middle of the pickup. grp is shared by every pick in one arc or row, to count a perfect one. */
export interface Pickup { x: number; y: number; kind: PickupKind; grp: { left: number; n: number } }
/** deck = the painted stage deck, truss = metal grating, roof = the top of an amp wall. Same physics, different look. */
export type SurfaceKind = 'deck' | 'truss' | 'roof' | 'plank';
/**
 * A plank (kind 'plank') is a short stepping stone in the middle of a wide gap. It has a `crumble` time: once you first land on it
 * it shakes (`touched` counts up) and then falls away. It is always short enough to cross well before that.
 */
export interface Platform { x: number; w: number; top: number; kind: SurfaceKind; crumble?: number; touched?: number }
/** A bounce pad on a platform: run over its middle and you are thrown high. hit counts down after a bounce, for the squash. */
export interface Pad { x: number; w: number; base: number; hit: number; used: boolean }
/** A fallen plank, tumbling away. Only for drawing. */
export interface Debris { x: number; w: number; top: number; dy: number; vy: number; age: number }
/** Things that happened this step, for sound-free feedback in the page (dust, popups, buzz). The page empties the list. */
export type GameEvent =
  | { kind: 'jump' } | { kind: 'air' } | { kind: 'close'; y: number }
  | { kind: 'pick'; x: number; y: number } | { kind: 'perfect'; y: number }
  | { kind: 'power'; power: 'shield' | 'magnet' | 'spot' } | { kind: 'saved' }
  | { kind: 'bounce'; x: number; y: number } | { kind: 'crumble'; x: number; y: number };
export type OverCause = 'hit' | 'wall' | 'fall';
export interface Game {
  y: number; vy: number; onGround: boolean;
  buffer: number; airTap: number; coyote: number;
  holding: boolean; cuttable: boolean; airJumps: number;
  ducking: boolean; crouch: boolean;               // duck is held, and you are actually crouched this step (held on the ground, or stuck under a hanging hazard)
  platforms: Platform[]; obstacles: Obstacle[]; pickups: Pickup[];
  pads: Pad[]; debris: Debris[];
  picks: number; shield: boolean; magnet: number; protect: number;   // picks collected, shield held, seconds of magnet left, seconds of passing through
  slow: number;                                    // seconds of spotlight slow-motion left
  floorTop: number; cam: number;                   // the surface you last stood on, and how far the view has moved to follow it
  dist: number; bonus: number; score: number; time: number; over: boolean; cause: OverCause | null;
  nextX: number; lastTop: number;                  // where the generated world ends, and the surface height there
  events: GameEvent[];
  rng: () => number;
  seed: number; count: number; wx: number;         // the stage's seed, how many platforms are built, and how far along it the world is built
}

const SIZES: Record<ObstacleKind, { w: number; h: number }> = {
  amp: { w: 20, h: 26 }, amps: { w: 34, h: 26 }, monitor: { w: 30, h: 18 }, stack: { w: 20, h: 44 }, cable: { w: 24, h: 13 },
  // h is the size of the hanging body that is drawn; what hangs above it runs out of view
  speaker: { w: 30, h: 26 }, lamp: { w: 26, h: 24 }, beam: { w: 54, h: 12 },
};

/**
 * The pace of the stage. It builds quickly to 330 in the first 40 seconds, then keeps climbing, more slowly, to 450 at 200 seconds
 * (3 minutes 20) and stays there; the gear, gaps and planks keep getting denser for a while after that (see `fill`). The server
 * checks scores against this same curve (migration 0016), so change both together.
 */
export const RAMP_FAST = 40, RAMP_END = 200, SPEED_START = 150, SPEED_MID = 330, SPEED_TOP = 450;
export const speedFor = (time: number) => time <= RAMP_FAST ? SPEED_START + time * 4.5
  : time <= RAMP_END ? SPEED_MID + ((time - RAMP_FAST) * (SPEED_TOP - SPEED_MID)) / (RAMP_END - RAMP_FAST) : SPEED_TOP;
/** How far along the long climb (0 at the start, 1 at four minutes) the stage is. Everything that gets harder over time follows it. */
export const hardness = (gt: number) => Math.min(Math.max(gt - RAMP_FAST, 0) / 200, 1);

/** Seconds in the air for a full jump that ends dy units lower (positive) or higher (negative) than it started. */
export const tAir = (dy: number) => (JUMP_V + Math.sqrt(Math.max(0, JUMP_V * JUMP_V + 2 * GRAVITY * dy))) / GRAVITY;

/** A small, fast seeded random generator (mulberry32): the same seed always gives the same numbers. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
/** The random numbers for platform number n of a stage: its own stream, so no platform depends on how many numbers another one used. */
const streamFor = (seed: number, n: number) => mulberry32(seed ^ Math.imul(n + 1, 0x9e3779b1));
/** The game clock at which the runner has covered `d` units (the inverse of the speed curve). */
export const timeAtDist = (d: number) => (d <= 9600 ? (-150 + Math.sqrt(22500 + 9 * Math.max(0, d))) / 4.5
  : d <= 72000 ? 40 + (-330 + Math.sqrt(330 * 330 + 1.5 * (d - 9600))) / 0.75 : 200 + (d - 72000) / 450);
/** Distance covered by game time t. */
export const distAtTime = (t: number) => (t <= 40 ? 150 * t + 2.25 * t * t : t <= 200 ? 9600 + 330 * (t - 40) + 0.375 * (t - 40) * (t - 40) : 72000 + 450 * (t - 200));
/** The stage everyone shares on a given day (the day is a text key such as 2026-12-19). */
export const createDailyGame = (day: string) => createGame(mulberry32(hashString(`lp-showdown-stage-hop:${day}`)));

export function createGame(rng: () => number = Math.random): Game {
  const g: Game = {
    y: GROUND, vy: 0, onGround: true, buffer: 0, airTap: 0, coyote: COYOTE, holding: false, cuttable: false, airJumps: AIR_JUMPS, ducking: false, crouch: false,
    platforms: [{ x: -80, w: 560, top: GROUND, kind: 'deck' }], obstacles: [], pickups: [], pads: [], debris: [], picks: 0, shield: false, magnet: 0, protect: 0, slow: 0, floorTop: GROUND, cam: 0,
    dist: 0, bonus: 0, score: 0, time: 0, over: false, cause: null, nextX: 480, lastTop: GROUND, events: [], rng, seed: Math.floor(rng() * 4294967296) >>> 0, count: 0, wx: 480 - PLAYER_X,
  };
  fill(g);
  return g;
}

/**
 * Press: one tap jumps. A tap just before landing is remembered for a moment.
 * Hold it to jump higher, let go early for a quick hop. Tap again in the air for a second jump.
 */
export function jump(g: Game) { if (!g.over) { g.buffer = BUFFER; g.airTap = AIR_BUFFER; g.holding = true; } }
/** Let go of the tap. Letting go while still rising cuts the jump short. */
export function release(g: Game) { g.holding = false; }
/** Hold to duck: slide under hanging hazards on the ground, or fall faster in the air. Let go to stand (you stay low while something hangs above you). */
export function duck(g: Game, on: boolean) { if (!g.over) g.ducking = on; }

const feetOver = (p: Platform) => PLAYER_X + FOOT_HALF_W > p.x && PLAYER_X - FOOT_HALF_W < p.x + p.w;

/** The surface just below your feet (or under them), or null over a gap. */
export function floorAt(g: Game): number | null {
  let best: number | null = null;
  for (const p of g.platforms) if (feetOver(p) && p.top >= g.y - 0.5 && (best === null || p.top < best)) best = p.top;
  return best;
}

/** Seconds until you touch down if nothing changes; Infinity over a gap. */
export function timeToLand(g: Game) {
  const floor = floorAt(g);
  if (floor === null) return Infinity;
  const d = Math.max(0, floor - g.y);
  return (-g.vy + Math.sqrt(g.vy * g.vy + 2 * GRAVITY * d)) / GRAVITY;
}

const emit = (g: Game, e: GameEvent) => { if (g.events.length < 40) g.events.push(e); };
const clampTop = (v: number) => Math.round(Math.min(TOP_MAX, Math.max(TOP_MIN, v)));

/**
 * Builds the world ahead, one platform at a time. Every join between two platforms is one you can cross with a full jump:
 * gaps are shorter than half of what a jump covers, a step up is never higher than a jump clears with room to spare, and
 * every platform is long enough to land, react and get ready for its next edge.
 * Distances use the speed you will be at when you arrive (never lower than now), so a later, faster run is never harder than planned.
 */
function fill(g: Game) {
  while (g.nextX < W + 160) {
    // Everything about a platform comes from the seed, its number, and the time the runner reaches it (worked out from how far
    // along the stage it is). Never from the clock or the frame rate, so every player on the same seed gets exactly the same stage.
    const gt = timeAtDist(g.wx), rnd = streamFor(g.seed, g.count++);
    const f = Math.min(gt / 60, 1), h = hardness(gt);
    const vLo = speedFor(gt), vHi = speedFor(gt + 3);
    const prev = g.lastTop;
    const r = rnd();
    let top: number;
    if (r < 0.2) top = prev;
    else if (r < 0.5) top = prev - (24 + rnd() * 32);        // up 24 to 56
    else if (r < 0.8) top = prev + (20 + rnd() * 44);        // down 20 to 64
    else top = prev + (rnd() - 0.5) * 30;
    top = clampTop(top);
    let dy = top - prev;

    let gap = 0, from = prev;                                    // from = the surface you take off from for the last gap
    // Now and then a wide gap gets a stepping-stone plank in the middle: two shorter gaps, each as crossable as any other.
    // The plank is short enough to run across well before it falls, and sits between the two heights.
    let plank: Platform | null = null, gapIn = 0;
    if (gt > 8 && rnd() < 0.2 + 0.1 * f + 0.1 * h) {
      const topP = clampTop(Math.round((prev + top) / 2)), d1 = topP - prev, d2 = top - topP;
      const h1 = 0.33 * vLo * tAir(d1), h2 = 0.33 * vLo * tAir(d2);
      if (h1 >= PLANK_GAP_MIN + 6 && h2 >= PLANK_GAP_MIN + 6) {
        gapIn = PLANK_GAP_MIN + rnd() * (h1 - PLANK_GAP_MIN);
        gap = PLANK_GAP_MIN + rnd() * (h2 - PLANK_GAP_MIN);
        const pw = Math.round(Math.min(96, Math.max(44, 0.45 * vLo - 14)));
        plank = { x: g.nextX + gapIn, w: pw, top: topP, kind: 'plank', crumble: CRUMBLE_TIME };
        from = topP; dy = d2;
      }
    }
    if (!plank) {
      const maxGap = vLo * tAir(dy) * 0.55;
      if (rnd() < 0.3 + 0.3 * f + 0.1 * h && maxGap >= 44) gap = 44 + rnd() * (maxGap - 44);
      // Platforms that join with no gap must differ in height, or there would be no visible edge at all.
      if (gap === 0 && Math.abs(dy) < 14) { top = clampTop(prev > 140 ? prev - 30 : prev + 30); dy = top - prev; from = prev; }
    }

    const arrive = Math.max(0, vHi * tAir(dy) - gap);            // how far in you can land after jumping from the edge
    const lead = vHi * (0.3 - 0.05 * h) + 34 - 8 * h;              // room before the next edge, to get ready for it (a little less as the stage heats up)
    const hasObs = gt > 4 && rnd() < 0.55 + 0.15 * h;
    const hasPad = !hasObs && gt > 6 && rnd() < 0.2;
    let len: number, obsAt = 0, obsAt2 = -1, padAt = 0, kind: ObstacleKind = 'amp', kind2: ObstacleKind = 'amp', high = false;
    if (hasPad) {
      // A pad throws you into a long flight, so the platform has room to land again (and a little spare for a second jump).
      padAt = arrive + 30 + rnd() * 20;
      len = padAt + PAD_W + vHi * BOUNCE_TIME + 50 + lead + rnd() * 40;
    } else if (hasObs) {
      const r2 = rnd();
      // From about ten seconds in, some of the hazards hang from the rig above instead of standing on the deck: duck under those.
      high = gt > 9 && rnd() < 0.2 + 0.2 * f + 0.1 * h;
      if (high) kind = r2 < 0.4 ? 'speaker' : r2 < 0.75 ? 'lamp' : 'beam';
      else if (r2 < 0.28) kind = 'amp'; else if (r2 < 0.46) kind = 'monitor'; else if (r2 < 0.6) kind = 'cable';
      else if (r2 < 0.72 + 0.12 * f) kind = 'stack'; else kind = 'amps';
      const { w } = SIZES[kind];
      obsAt = arrive + vHi * 0.45 + 30 + rnd() * 40;
      let end = obsAt + w;
      // Later in a run, hazards come in pairs. After gear you land and there is just time to jump again (or to duck);
      // after a hanging hazard you jump straight out of the slide, so the second one is always gear to jump.
      if (gt > 50 && rnd() < 0.5 * h) {
        const r3 = rnd();
        if (high) { kind2 = r3 < 0.5 ? 'amp' : 'monitor'; obsAt2 = end + vHi * 0.5 + 24 + rnd() * 20; }
        else {
          const duckNext = rnd() < 0.55;
          kind2 = duckNext ? (r3 < 0.5 ? 'speaker' : 'lamp') : (r3 < 0.5 ? 'amp' : 'monitor');
          obsAt2 = end + vHi * (AIR_TIME + (duckNext ? 0.34 : 0.2)) + rnd() * 20;
        }
        end = obsAt2 + SIZES[kind2].w;
      }
      len = end + vHi * AIR_TIME * 0.6 + 40 + lead + rnd() * 50;
    } else {
      len = arrive + 80 + lead + rnd() * 120;
    }
    len = Math.max(120, Math.round(len));

    if (plank) g.platforms.push(plank);
    const x = (plank ? plank.x + plank.w : g.nextX) + gap;
    const rs = rnd();
    g.platforms.push({ x, w: len, top, kind: rs < 0.55 ? 'deck' : rs < 0.8 ? 'truss' : 'roof' });
    if (hasObs) g.obstacles.push({ x: x + obsAt, w: SIZES[kind].w, h: SIZES[kind].h, kind, base: top, ...(isHigh(kind) ? { high: true } : {}) });
    if (hasObs && obsAt2 >= 0) g.obstacles.push({ x: x + obsAt2, w: SIZES[kind2].w, h: SIZES[kind2].h, kind: kind2, base: top, ...(isHigh(kind2) ? { high: true } : {}) });
    if (hasPad) g.pads.push({ x: x + padAt, w: PAD_W, base: top, hit: 0, used: false });
    placePickups(g, { rnd, gt, x, len, top, prev: from, gap, dy, arrive, lead, hasObs, obsAt, obsW: hasObs ? SIZES[kind].w : 0, high, pad: hasPad ? padAt : undefined });
    g.wx += x + len - g.nextX;
    g.nextX = x + len; g.lastTop = top;
  }
}

interface Spot { rnd: () => number; gt: number; x: number; len: number; top: number; prev: number; gap: number; dy: number; arrive: number; lead: number; hasObs: boolean; obsAt: number; obsW: number; high?: boolean; pad?: number }
/** A full jump's feet height above where it started, t seconds in. */
const arcLift = (t: number) => JUMP_V * t - 0.5 * GRAVITY * t * t;
function addPicks(g: Game, pts: { x: number; y: number }[], floor = 14) {
  if (pts.length < 2) return;
  const grp = { left: pts.length, n: pts.length };
  for (const p of pts) g.pickups.push({ x: p.x, y: Math.max(floor, p.y), kind: 'pick', grp });
}
/**
 * Pickups never get in the way: they only sit where you can reach them. An arc follows the path of a full jump (so it shows you
 * where to jump), over a piece of gear or across a gap. Platforms with nothing else on them get a row of picks, or now and then a power-up.
 */
function placePickups(g: Game, s: Spot) {
  const rnd = s.rnd, v = speedFor(s.gt + 1.5), roll = rnd();
  if (s.pad !== undefined) {                                      // a high arc over the pad: it follows the flight the bounce gives
    if (roll < 0.9) {
      const cx = s.x + s.pad + PAD_W / 2, n = 7, pts: { x: number; y: number }[] = [];
      for (let k = 0; k < n; k++) { const t = 0.15 + (k * (BOUNCE_TIME - 0.3)) / (n - 1); pts.push({ x: cx + v * t, y: s.top - (BOUNCE_V * t - 0.5 * GRAVITY * t * t) - 16 }); }
      addPicks(g, pts, -400);
    }
  } else if (s.hasObs && s.high) {                                // under a hanging hazard: a short row of picks at ground level shows where to duck
    if (roll < 0.8) {
      const n = 4, x0 = s.x + s.obsAt + s.obsW / 2 - 18;
      addPicks(g, Array.from({ length: n }, (_, k) => ({ x: x0 + k * 12, y: s.top - 8 })));
    }
  } else if (s.hasObs) {
    if (roll < 0.8) {                                             // over the gear
      const cx = s.x + s.obsAt + s.obsW / 2, n = 6, pts: { x: number; y: number }[] = [];
      for (let k = 0; k < n; k++) { const t = 0.1 + (k * (AIR_TIME - 0.2)) / (n - 1); pts.push({ x: cx + v * (t - AIR_TIME / 2), y: s.top - arcLift(t) - 16 }); }
      addPicks(g, pts);
    }
  } else if (s.gap > 0 && roll < 0.7) {                          // across the gap, from the edge you take off at
    const ex = s.x - s.gap, pts: { x: number; y: number }[] = [], tEnd = tAir(s.dy) - 0.12;
    for (let t = 0.12; t < tEnd && pts.length < 6; t += 0.1) pts.push({ x: ex + v * t, y: s.prev - arcLift(t) - 16 });
    addPicks(g, pts);
  } else if (roll < 0.62) {                                      // a row to run through
    const n = 4 + Math.floor(rnd() * 3), x0 = s.x + s.arrive + 50;
    if (x0 + n * 20 < s.x + s.len - s.lead - 20) addPicks(g, Array.from({ length: n }, (_, k) => ({ x: x0 + k * 20, y: s.top - 16 })));
  } else if (roll < 0.74 && s.gt > 8) {                        // a power-up
    const pr = rnd();
    g.pickups.push({ x: s.x + s.len * 0.5, y: s.top - 16, kind: pr < 0.34 ? 'shield' : pr < 0.67 ? 'magnet' : 'spot', grp: { left: 1, n: 1 } });
  }
}

function die(g: Game, cause: OverCause) { g.over = true; g.cause = cause; }
/** The shield takes one hit, then you pass through everything for a moment so the same hit cannot land twice. */
function absorb(g: Game): boolean {
  if (g.protect > 0) return true;
  if (!g.shield) return false;
  g.shield = false; g.protect = PROTECT_TIME; emit(g, { kind: 'saved' });
  return true;
}

export function step(g: Game, dt: number) {
  if (g.over) return;
  // The spotlight slows the whole world, you included, so there is more time to think; its own clock runs in real seconds.
  if (g.slow > 0) { g.slow = Math.max(0, g.slow - dt); dt *= SLOW_FACTOR; }
  g.time += dt;
  const speed = speedFor(g.time);
  g.dist += speed * dt;
  g.score = Math.floor(g.dist / UNITS_PER_POINT) + g.bonus;
  for (const p of g.platforms) p.x -= speed * dt;
  for (const o of g.obstacles) o.x -= speed * dt;
  g.nextX -= speed * dt;
  fill(g);
  for (const k of g.pickups) k.x -= speed * dt;
  for (const b of g.pads) { b.x -= speed * dt; b.hit = Math.max(0, b.hit - dt); }
  for (const d of g.debris) { d.x -= speed * dt; d.vy += GRAVITY * 0.7 * dt; d.dy += d.vy * dt; d.age += dt; }
  g.platforms = g.platforms.filter((p) => p.x + p.w > -60);
  g.obstacles = g.obstacles.filter((o) => o.x + o.w > -40);
  g.pickups = g.pickups.filter((k) => k.x > -30);
  g.pads = g.pads.filter((b) => b.x + b.w > -30);
  g.debris = g.debris.filter((d) => d.age < 1.3 && d.x + d.w > -30);
  g.protect = Math.max(0, g.protect - dt);

  g.buffer = Math.max(0, g.buffer - dt);
  g.airTap = Math.max(0, g.airTap - dt);
  // Running off the end of a platform: you start to fall, with a moment left to jump anyway.
  if (g.onGround && !g.platforms.some((p) => feetOver(p) && Math.abs(p.top - g.y) < 0.01)) { g.onGround = false; g.vy = 0; }
  g.coyote = g.onGround ? COYOTE : Math.max(0, g.coyote - dt);
  if (g.buffer > 0 && (g.onGround || g.coyote > 0)) {
    g.vy = -JUMP_V; g.onGround = false; g.coyote = 0; g.buffer = 0; g.airTap = 0; g.cuttable = true;
    emit(g, { kind: 'jump' });
  } else if (g.airTap > 0 && !g.onGround && g.airJumps > 0 && g.vy > -RISE_LIMIT && timeToLand(g) > BUFFER && g.y - (g.cam + CEILING) > 12) {
    // A second jump, as strong as there is headroom for. A tap right before landing is kept for a ground jump instead.
    const v = Math.min(AIR_JUMP_V, Math.sqrt(2 * GRAVITY * (g.y - (g.cam + CEILING))));
    g.vy = Math.min(g.vy, -v); g.airJumps -= 1; g.buffer = 0; g.airTap = 0; g.cuttable = false;
    emit(g, { kind: 'air' });
  }
  // Let go early and the jump is cut short, down to a hop.
  if (g.cuttable && !g.holding && g.vy < -MIN_JUMP_V) g.vy = -MIN_JUMP_V;

  if (!g.onGround) {
    const prevY = g.y;
    g.vy += GRAVITY * dt * (g.ducking && g.vy > 0 ? FAST_FALL : 1);       // hold duck on the way down to drop faster
    g.y += g.vy * dt;
    if (g.vy >= 0) {
      // Coming down: land on the highest surface you crossed this step.
      let landed: Platform | null = null;
      for (const p of g.platforms) if (feetOver(p) && prevY <= p.top + 0.5 && g.y >= p.top && (!landed || p.top < landed.top)) landed = p;
      if (landed) { g.y = landed.top; g.vy = 0; g.onGround = true; g.cuttable = false; g.airJumps = AIR_JUMPS; g.floorTop = landed.top; }
    }
  } else g.floorTop = g.y;

  const left = PLAYER_X - HIT_HALF_W, right = PLAYER_X + HIT_HALF_W;
  // Crouched while duck is held on the ground. If you were crouched and let go while still under a hanging hazard, you stay low until you are
  // clear (letting go a moment early is forgiven). Standing up into one by walking into it is not: that is a hit.
  const hangs = (o: Obstacle) => !!o.high && right > o.x + 2 && left < o.x + o.w - 2;
  g.crouch = g.onGround && (g.ducking || (g.crouch && g.obstacles.some((o) => hangs(o) && g.y - HIT_H < o.base - HIGH_CLEAR - 2)));
  const top = g.y - (g.crouch ? DUCK_H : HIT_H);
  // The side of a higher platform is a wall; a lip only a little higher is climbed.
  for (const p of g.platforms) {
    if (right > p.x + 2 && left < p.x + p.w - 2 && g.y > p.top + 0.5) {
      if (g.y - p.top > LEDGE_STEP && !absorb(g)) { die(g, 'wall'); return; }      // with the shield, you are lifted onto the platform
      g.y = p.top; g.floorTop = p.top;
      if (g.vy >= 0) { g.vy = 0; g.onGround = true; g.cuttable = false; g.airJumps = AIR_JUMPS; }
    }
  }
  // Planks: the first time you stand on one it starts to shake, and it drops away a moment later, wherever you are by then.
  for (const p of g.platforms) {
    if (p.crumble === undefined) continue;
    if (p.touched === undefined && g.onGround && feetOver(p) && Math.abs(p.top - g.y) < 0.01) p.touched = 0;
    if (p.touched !== undefined) p.touched += dt;
  }
  for (const p of g.platforms) {
    if (p.crumble !== undefined && p.touched !== undefined && p.touched >= p.crumble) {
      g.debris.push({ x: p.x, w: p.w, top: p.top, dy: 0, vy: 0, age: 0 });
      emit(g, { kind: 'crumble', x: p.x + p.w / 2, y: p.top });
      p.w = -1000; p.x = -1000;                                   // removed below, with the others that left the view
    }
  }
  g.platforms = g.platforms.filter((p) => p.w > 0);
  // Bounce pads: run over the middle of one and you are thrown high, with your second jump ready again.
  if (g.onGround) {
    for (const b of g.pads) {
      if (b.used || Math.abs(b.base - g.y) > 0.5 || PLAYER_X < b.x + b.w / 2 - 3 || PLAYER_X > b.x + b.w + 4) continue;
      b.used = true; b.hit = 0.3;
      g.vy = -BOUNCE_V; g.onGround = false; g.cuttable = false; g.airJumps = AIR_JUMPS; g.coyote = 0; g.buffer = 0; g.airTap = 0;
      emit(g, { kind: 'bounce', x: PLAYER_X, y: g.y });
      break;
    }
  }
  if (g.y > DEATH_Y) { die(g, 'fall'); return; }
  for (const o of g.obstacles) {
    if (o.high) { if (hangs(o) && top < o.base - HIGH_CLEAR - 2 && !absorb(g)) { die(g, 'hit'); return; } continue; }
    if (right > o.x + 2 && left < o.x + o.w - 2 && g.y > o.base - o.h + 2 && top < o.base && !absorb(g)) { die(g, 'hit'); return; }
  }

  // Pickups: touch one with your body to collect it. The magnet pulls picks toward you first.
  if (g.magnet > 0) {
    g.magnet = Math.max(0, g.magnet - dt);
    for (const k of g.pickups) {
      if (k.kind !== 'pick') continue;
      const dx = PLAYER_X - k.x, dyy = g.y - 17 - k.y, d = Math.hypot(dx, dyy);
      if (d < MAGNET_RANGE && d > 1) { const m = Math.min(d, 460 * dt); k.x += (dx / d) * m; k.y += (dyy / d) * m; }
    }
  }
  for (const k of g.pickups) {
    if (Math.abs(k.x - PLAYER_X) > HIT_HALF_W + PICK_R || k.y < top - PICK_R || k.y > g.y + PICK_R) continue;
    k.x = -1000;                                                  // collected: removed at the start of the next step
    if (k.kind === 'pick') {
      g.picks += 1; g.bonus += PICK_VALUE; g.score += PICK_VALUE; emit(g, { kind: 'pick', x: PLAYER_X, y: k.y });
      if (--k.grp.left === 0 && k.grp.n > 1) { g.bonus += PERFECT_BONUS; g.score += PERFECT_BONUS; emit(g, { kind: 'perfect', y: g.y }); }
    } else if (k.kind === 'shield') { g.shield = true; emit(g, { kind: 'power', power: 'shield' }); }
    else if (k.kind === 'spot') { g.slow = SLOW_TIME; emit(g, { kind: 'power', power: 'spot' }); }
    else { g.magnet = MAGNET_TIME; emit(g, { kind: 'power', power: 'magnet' }); }
  }

  // Close calls: remember how near your feet came to the top of each piece of gear, and pay out once it is behind you.
  for (const o of g.obstacles) {
    if (o.passed) continue;
    if (o.high) { if (o.x + o.w - 2 <= left) o.passed = true; continue; }          // no close-call bonus for ducking: nothing to measure above your feet
    if (right > o.x + 2 && left < o.x + o.w - 2) o.gap = Math.min(o.gap ?? Infinity, o.base - o.h - g.y);
    else if (o.x + o.w - 2 <= left) {
      o.passed = true;
      if (o.gap !== undefined && o.gap < CLOSE_GAP) { g.bonus += CLOSE_BONUS; g.score += CLOSE_BONUS; emit(g, { kind: 'close', y: g.y }); }
    }
  }

  // The view eases toward the height you are running at, so high platforms and drops stay on screen. A big bounce lifts it quickly,
  // so you never fly off the top.
  let target = (g.floorTop - GROUND) * CAM_FOLLOW;
  const follow = g.y - CEILING - 4, rising = follow < target;
  if (rising) target = follow;
  g.cam += (target - g.cam) * Math.min(1, dt * (rising ? 9 : 3));
}

export type HairStyle = 'short' | 'long' | 'spiky' | 'cap' | 'bandana';
export interface Member {
  id: string; name: string; role: string;
  hairStyle: HairStyle; hair: string; skin: string;
  beard: boolean; glasses: boolean; sleeves: boolean;   // sleeves = tattooed arms
  shirt: string; accent: string; pants: string;
}
const SKIN = '#e2b890';
export const MEMBERS: Member[] = [
  { id: 'mike',  name: 'Mike',  role: 'Vocals · rhythm guitar', hairStyle: 'spiky', hair: '#18120d', skin: SKIN, beard: false, glasses: false, sleeves: false, shirt: '#26262b', accent: '#d62828', pants: '#14141a' },
  { id: 'brad',  name: 'Brad',  role: 'Lead guitar',            hairStyle: 'short', hair: '#17120e', skin: SKIN, beard: false, glasses: true,  sleeves: false, shirt: '#6b1a1a', accent: '#e9e6df', pants: '#1a1a22' },
  { id: 'joe',   name: 'Mr Hahn',   role: 'Turntables',             hairStyle: 'cap',   hair: '#22201c', skin: SKIN, beard: true,  glasses: false, sleeves: false, shirt: '#3a3f4a', accent: '#d62828', pants: '#16161c' },
  { id: 'dave',  name: 'Dave',  role: 'Bass',                   hairStyle: 'long',  hair: '#2a2018', skin: SKIN, beard: true,  glasses: false, sleeves: true,  shirt: '#1f3a2e', accent: '#e9e6df', pants: '#15151a' },
  { id: 'emily', name: 'Emily', role: 'Vocals',                 hairStyle: 'long',  hair: '#8a6a3b', skin: SKIN, beard: false, glasses: false, sleeves: true,  shirt: '#2b2b33', accent: '#d62828', pants: '#18181e' },
  { id: 'colin', name: 'Colin', role: 'Drums',                  hairStyle: 'bandana', hair: '#3a2a1c', skin: SKIN, beard: true, glasses: false, sleeves: false, shirt: '#4a3a1a', accent: '#e9e6df', pants: '#1a1a20' },
];
