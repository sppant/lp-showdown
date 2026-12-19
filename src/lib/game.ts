/**
 * "Stage Hop": your member runs along the stage on their own and one tap makes them jump over the gear.
 * Pure logic, no drawing. Everyone runs and jumps exactly the same.
 */
export const W = 300;
export const H = 220;
export const GROUND = 154;            // y of the floor (feet)
export const PLAYER_X = 64;
export const GRAVITY = 1500;
export const JUMP_V = 520;
export const AIR_TIME = (2 * JUMP_V) / GRAVITY;           // about 0.69 s
export const APEX = (JUMP_V * JUMP_V) / (2 * GRAVITY);    // about 90 units
export const HIT_HALF_W = 6;          // the hitbox is smaller than the drawing, so near-misses are forgiven
export const HIT_H = 34;
export const BUFFER = 0.12;           // a tap just before landing still jumps
export const COYOTE = 0.08;           // a tap just after running off... the floor still jumps
export const UNITS_PER_POINT = 12;

export type ObstacleKind = 'amp' | 'amps' | 'monitor' | 'stack' | 'cable';
export interface Obstacle { x: number; w: number; h: number; kind: ObstacleKind }
export interface Game {
  y: number; vy: number; onGround: boolean;
  buffer: number; coyote: number;
  obstacles: Obstacle[];
  dist: number; score: number; time: number; over: boolean;
  nextX: number;
  rng: () => number;
}

const SIZES: Record<ObstacleKind, { w: number; h: number }> = {
  amp: { w: 20, h: 26 }, amps: { w: 34, h: 26 }, monitor: { w: 30, h: 18 }, stack: { w: 20, h: 44 }, cable: { w: 24, h: 13 },
};

export const speedFor = (time: number) => Math.min(150 + time * 4.5, 330);

export function createGame(rng: () => number = Math.random): Game {
  const g: Game = { y: GROUND, vy: 0, onGround: true, buffer: 0, coyote: COYOTE, obstacles: [], dist: 0, score: 0, time: 0, over: false, nextX: W + 220, rng };
  fill(g, speedFor(0));
  return g;
}

/** One tap = one jump. A tap just before landing is remembered for a moment. */
export function jump(g: Game) { if (!g.over) g.buffer = BUFFER; }

function fill(g: Game, speed: number) {
  while (g.nextX < W + 120) {
    const r = g.rng();
    const f = Math.min(g.time / 60, 1);
    let kind: ObstacleKind;
    if (r < 0.28) kind = 'amp';
    else if (r < 0.46) kind = 'monitor';
    else if (r < 0.6) kind = 'cable';
    else if (r < 0.6 + 0.12 + 0.12 * f) kind = 'stack';
    else kind = 'amps';
    const { w, h } = SIZES[kind];
    g.obstacles.push({ x: g.nextX, w, h, kind });
    // Always enough room to land, react and jump again, and a little less as you get faster.
    g.nextX += w + speed * AIR_TIME * 0.95 + 70 - f * 25 + g.rng() * 110;
  }
}

export function step(g: Game, dt: number) {
  if (g.over) return;
  g.time += dt;
  const speed = speedFor(g.time);
  g.dist += speed * dt;
  g.score = Math.floor(g.dist / UNITS_PER_POINT);
  for (const o of g.obstacles) o.x -= speed * dt;
  g.nextX -= speed * dt;
  fill(g, speed);
  g.obstacles = g.obstacles.filter((o) => o.x + o.w > -40);

  g.buffer = Math.max(0, g.buffer - dt);
  g.coyote = g.onGround ? COYOTE : Math.max(0, g.coyote - dt);
  if (g.buffer > 0 && (g.onGround || g.coyote > 0)) { g.vy = -JUMP_V; g.onGround = false; g.coyote = 0; g.buffer = 0; }

  g.vy += GRAVITY * dt;
  g.y += g.vy * dt;
  if (g.y >= GROUND) { g.y = GROUND; g.vy = 0; g.onGround = true; }

  const left = PLAYER_X - HIT_HALF_W, right = PLAYER_X + HIT_HALF_W, top = g.y - HIT_H;
  for (const o of g.obstacles) {
    if (right > o.x + 2 && left < o.x + o.w - 2 && g.y > GROUND - o.h + 2 && top < GROUND) { g.over = true; return; }
  }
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
