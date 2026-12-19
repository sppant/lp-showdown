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

export type ObstacleKind = 'amp' | 'amps' | 'monitor' | 'stack' | 'cable';
/** base = the surface it stands on. gap = the closest your feet came above its top; passed = it is behind you now. */
export interface Obstacle { x: number; w: number; h: number; kind: ObstacleKind; base: number; gap?: number; passed?: boolean }
export type PickupKind = 'pick' | 'shield' | 'magnet';
/** y is the middle of the pickup. grp is shared by every pick in one arc or row, to count a perfect one. */
export interface Pickup { x: number; y: number; kind: PickupKind; grp: { left: number; n: number } }
/** deck = the painted stage deck, truss = metal grating, roof = the top of an amp wall. Same physics, different look. */
export type SurfaceKind = 'deck' | 'truss' | 'roof';
export interface Platform { x: number; w: number; top: number; kind: SurfaceKind }
/** Things that happened this step, for sound-free feedback in the page (dust, popups, buzz). The page empties the list. */
export type GameEvent =
  | { kind: 'jump' } | { kind: 'air' } | { kind: 'close'; y: number }
  | { kind: 'pick'; x: number; y: number } | { kind: 'perfect'; y: number }
  | { kind: 'power'; power: 'shield' | 'magnet' } | { kind: 'saved' };
export type OverCause = 'hit' | 'wall' | 'fall';
export interface Game {
  y: number; vy: number; onGround: boolean;
  buffer: number; airTap: number; coyote: number;
  holding: boolean; cuttable: boolean; airJumps: number;
  platforms: Platform[]; obstacles: Obstacle[]; pickups: Pickup[];
  picks: number; shield: boolean; magnet: number; protect: number;   // picks collected, shield held, seconds of magnet left, seconds of passing through
  floorTop: number; cam: number;                   // the surface you last stood on, and how far the view has moved to follow it
  dist: number; bonus: number; score: number; time: number; over: boolean; cause: OverCause | null;
  nextX: number; lastTop: number;                  // where the generated world ends, and the surface height there
  events: GameEvent[];
  rng: () => number;
}

const SIZES: Record<ObstacleKind, { w: number; h: number }> = {
  amp: { w: 20, h: 26 }, amps: { w: 34, h: 26 }, monitor: { w: 30, h: 18 }, stack: { w: 20, h: 44 }, cable: { w: 24, h: 13 },
};

export const speedFor = (time: number) => Math.min(150 + time * 4.5, 330);

/** Seconds in the air for a full jump that ends dy units lower (positive) or higher (negative) than it started. */
export const tAir = (dy: number) => (JUMP_V + Math.sqrt(Math.max(0, JUMP_V * JUMP_V + 2 * GRAVITY * dy))) / GRAVITY;

export function createGame(rng: () => number = Math.random): Game {
  const g: Game = {
    y: GROUND, vy: 0, onGround: true, buffer: 0, airTap: 0, coyote: COYOTE, holding: false, cuttable: false, airJumps: AIR_JUMPS,
    platforms: [{ x: -80, w: 560, top: GROUND, kind: 'deck' }], obstacles: [], pickups: [], picks: 0, shield: false, magnet: 0, protect: 0, floorTop: GROUND, cam: 0,
    dist: 0, bonus: 0, score: 0, time: 0, over: false, cause: null, nextX: 480, lastTop: GROUND, events: [], rng,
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
    const f = Math.min(g.time / 60, 1);
    const vLo = speedFor(g.time), vHi = speedFor(g.time + 3);
    const prev = g.lastTop;
    const r = g.rng();
    let top: number;
    if (r < 0.2) top = prev;
    else if (r < 0.5) top = prev - (24 + g.rng() * 32);        // up 24 to 56
    else if (r < 0.8) top = prev + (20 + g.rng() * 44);        // down 20 to 64
    else top = prev + (g.rng() - 0.5) * 30;
    top = clampTop(top);
    let dy = top - prev;

    let gap = 0;
    const maxGap = vLo * tAir(dy) * 0.55;
    if (g.rng() < 0.3 + 0.3 * f && maxGap >= 44) gap = 44 + g.rng() * (maxGap - 44);
    // Platforms that join with no gap must differ in height, or there would be no visible edge at all.
    if (gap === 0 && Math.abs(dy) < 14) { top = clampTop(prev > 140 ? prev - 30 : prev + 30); dy = top - prev; }

    const arrive = Math.max(0, vHi * tAir(dy) - gap);            // how far in you can land after jumping from the edge
    const lead = vHi * 0.3 + 34;                                  // room before the next edge, to get ready for it
    const hasObs = g.time > 4 && g.rng() < 0.55;
    let len: number, obsAt = 0, kind: ObstacleKind = 'amp';
    if (hasObs) {
      const r2 = g.rng();
      if (r2 < 0.28) kind = 'amp'; else if (r2 < 0.46) kind = 'monitor'; else if (r2 < 0.6) kind = 'cable';
      else if (r2 < 0.72 + 0.12 * f) kind = 'stack'; else kind = 'amps';
      const { w } = SIZES[kind];
      obsAt = arrive + vHi * 0.45 + 30 + g.rng() * 40;
      len = obsAt + w + vHi * AIR_TIME * 0.6 + 40 + lead + g.rng() * 50;
    } else {
      len = arrive + 80 + lead + g.rng() * 120;
    }
    len = Math.max(120, Math.round(len));

    const x = g.nextX + gap;
    const rs = g.rng();
    g.platforms.push({ x, w: len, top, kind: rs < 0.55 ? 'deck' : rs < 0.8 ? 'truss' : 'roof' });
    if (hasObs) g.obstacles.push({ x: x + obsAt, w: SIZES[kind].w, h: SIZES[kind].h, kind, base: top });
    placePickups(g, { x, len, top, prev, gap, dy, arrive, lead, hasObs, obsAt, obsW: hasObs ? SIZES[kind].w : 0 });
    g.nextX = x + len; g.lastTop = top;
  }
}

interface Spot { x: number; len: number; top: number; prev: number; gap: number; dy: number; arrive: number; lead: number; hasObs: boolean; obsAt: number; obsW: number }
/** A full jump's feet height above where it started, t seconds in. */
const arcLift = (t: number) => JUMP_V * t - 0.5 * GRAVITY * t * t;
function addPicks(g: Game, pts: { x: number; y: number }[]) {
  if (pts.length < 2) return;
  const grp = { left: pts.length, n: pts.length };
  for (const p of pts) g.pickups.push({ x: p.x, y: Math.max(14, p.y), kind: 'pick', grp });
}
/**
 * Pickups never get in the way: they only sit where you can reach them. An arc follows the path of a full jump (so it shows you
 * where to jump), over a piece of gear or across a gap. Platforms with nothing else on them get a row of picks, or now and then a power-up.
 */
function placePickups(g: Game, s: Spot) {
  const v = speedFor(g.time + 1.5), roll = g.rng();
  if (s.hasObs) {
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
    const n = 4 + Math.floor(g.rng() * 3), x0 = s.x + s.arrive + 50;
    if (x0 + n * 20 < s.x + s.len - s.lead - 20) addPicks(g, Array.from({ length: n }, (_, k) => ({ x: x0 + k * 20, y: s.top - 16 })));
  } else if (roll < 0.74 && g.time > 8) {                        // a power-up
    g.pickups.push({ x: s.x + s.len * 0.5, y: s.top - 16, kind: g.rng() < 0.5 ? 'shield' : 'magnet', grp: { left: 1, n: 1 } });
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
  g.time += dt;
  const speed = speedFor(g.time);
  g.dist += speed * dt;
  g.score = Math.floor(g.dist / UNITS_PER_POINT) + g.bonus;
  for (const p of g.platforms) p.x -= speed * dt;
  for (const o of g.obstacles) o.x -= speed * dt;
  g.nextX -= speed * dt;
  fill(g);
  for (const k of g.pickups) k.x -= speed * dt;
  g.platforms = g.platforms.filter((p) => p.x + p.w > -60);
  g.obstacles = g.obstacles.filter((o) => o.x + o.w > -40);
  g.pickups = g.pickups.filter((k) => k.x > -30);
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
    g.vy += GRAVITY * dt;
    g.y += g.vy * dt;
    if (g.vy >= 0) {
      // Coming down: land on the highest surface you crossed this step.
      let landed: Platform | null = null;
      for (const p of g.platforms) if (feetOver(p) && prevY <= p.top + 0.5 && g.y >= p.top && (!landed || p.top < landed.top)) landed = p;
      if (landed) { g.y = landed.top; g.vy = 0; g.onGround = true; g.cuttable = false; g.airJumps = AIR_JUMPS; g.floorTop = landed.top; }
    }
  } else g.floorTop = g.y;

  const left = PLAYER_X - HIT_HALF_W, right = PLAYER_X + HIT_HALF_W, top = g.y - HIT_H;
  // The side of a higher platform is a wall; a lip only a little higher is climbed.
  for (const p of g.platforms) {
    if (right > p.x + 2 && left < p.x + p.w - 2 && g.y > p.top + 0.5) {
      if (g.y - p.top > LEDGE_STEP && !absorb(g)) { die(g, 'wall'); return; }      // with the shield, you are lifted onto the platform
      g.y = p.top; g.floorTop = p.top;
      if (g.vy >= 0) { g.vy = 0; g.onGround = true; g.cuttable = false; g.airJumps = AIR_JUMPS; }
    }
  }
  if (g.y > DEATH_Y) { die(g, 'fall'); return; }
  for (const o of g.obstacles) {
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
    else { g.magnet = MAGNET_TIME; emit(g, { kind: 'power', power: 'magnet' }); }
  }

  // Close calls: remember how near your feet came to the top of each piece of gear, and pay out once it is behind you.
  for (const o of g.obstacles) {
    if (o.passed) continue;
    if (right > o.x + 2 && left < o.x + o.w - 2) o.gap = Math.min(o.gap ?? Infinity, o.base - o.h - g.y);
    else if (o.x + o.w - 2 <= left) {
      o.passed = true;
      if (o.gap !== undefined && o.gap < CLOSE_GAP) { g.bonus += CLOSE_BONUS; g.score += CLOSE_BONUS; emit(g, { kind: 'close', y: g.y }); }
    }
  }

  // The view eases toward the height you are running at, so high platforms and drops stay on screen.
  const target = (g.floorTop - GROUND) * CAM_FOLLOW;
  g.cam += (target - g.cam) * Math.min(1, dt * 3);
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
