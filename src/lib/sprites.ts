import type { Member } from './game';

export const SPRITE_W = 14;
export const SPRITE_H = 22;
type Px = string | null;

const OUTLINE = '#0a0a0c';
const DARK = '#15151a';

function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => c(v).toString(16).padStart(2, '0')).join('')}`;
}

/** Builds one frame (0 or 1) of a falling member as a pixel grid, with a dark outline. Frame 1 flails the other way. */
export function buildSprite(m: Member, frame: 0 | 1): Px[][] {
  const g: Px[][] = Array.from({ length: SPRITE_H }, () => Array<Px>(SPRITE_W).fill(null));
  const set = (x: number, y: number, c: Px) => { if (x >= 0 && x < SPRITE_W && y >= 0 && y < SPRITE_H) g[y][x] = c; };
  const rect = (x: number, y: number, w: number, h: number, c: Px) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, c); };

  const skinShade = shade(m.skin, 0.82);
  const hairLite = shade(m.hair, 1.5);

  // Legs and shoes (frame 1 kicks apart).
  const lx = frame ? 3 : 4, rx = frame ? 9 : 8;
  rect(lx, 16, 2, 5, m.pants); rect(rx, 16, 2, 5, m.pants);
  rect(lx - 0, 20, 2, 1, m.pants);
  rect(lx - 1, 21, 3, 1, m.accent); rect(rx, 21, 3, 1, m.accent);

  // Torso, with a lighter highlight and a darker side.
  rect(3, 10, 8, 6, m.shirt);
  rect(3, 10, 8, 1, shade(m.shirt, 1.35));
  rect(10, 11, 1, 5, shade(m.shirt, 0.7));
  rect(3, 13, 8, 1, m.accent);                       // stripe
  rect(5, 15, 4, 1, DARK);                           // belt

  // Arms flail: frame 0 up and in, frame 1 out wide.
  const ax = frame ? 0 : 1, bx = frame ? 12 : 11;
  const sleeve = m.sleeves ? m.skin : m.shirt;
  rect(ax, 9, 2, 4, sleeve); rect(bx, 9, 2, 4, sleeve);
  rect(frame ? 0 : 1, 7, 2, 2, m.skin); rect(frame ? 12 : 11, 7, 2, 2, m.skin);   // hands up: they are falling
  if (m.sleeves) { set(ax, 10, DARK); set(ax + 1, 11, DARK); set(bx + 1, 10, DARK); set(bx, 11, DARK); }

  // Neck and head.
  rect(6, 9, 2, 1, skinShade);
  rect(4, 3, 6, 6, m.skin);
  rect(9, 4, 1, 5, skinShade);                       // shaded cheek
  rect(5, 8, 4, 1, m.skin);

  // Hair, by style.
  const top = (c: string) => rect(4, 2, 6, 2, c);
  switch (m.hairStyle) {
    case 'short': top(m.hair); rect(3, 3, 1, 3, m.hair); rect(10, 3, 1, 3, m.hair); rect(5, 2, 2, 1, hairLite); break;
    case 'spiky': top(m.hair); rect(3, 3, 1, 2, m.hair); rect(10, 3, 1, 2, m.hair);
      set(4, 1, m.hair); set(6, 0, m.hair); set(6, 1, m.hair); set(8, 1, m.hair); set(9, 0, m.hair); set(9, 1, m.hair); set(5, 2, hairLite); break;
    case 'long': top(m.hair); rect(3, 3, 1, 9, m.hair); rect(10, 3, 1, 9, m.hair); rect(2, 6, 1, 5, m.hair); rect(11, 6, 1, 5, m.hair); rect(5, 2, 2, 1, hairLite); break;
    case 'cap': rect(3, 2, 8, 2, m.accent); rect(4, 1, 6, 1, m.accent); rect(3, 4, 8, 1, shade(m.accent, 0.7)); rect(3, 4, 1, 2, m.hair); rect(10, 4, 1, 2, m.hair); break;
    case 'bandana': rect(3, 2, 8, 3, m.accent); rect(4, 1, 6, 1, m.accent); set(11, 4, m.accent); set(12, 5, m.accent); rect(3, 5, 1, 2, m.hair); rect(10, 5, 1, 2, m.hair); set(5, 3, shade(m.accent, 0.7)); set(8, 3, shade(m.accent, 0.7)); break;
  }

  // Face.
  set(5, 6, DARK); set(8, 6, DARK);                  // eyes
  if (m.glasses) { rect(4, 5, 3, 3, null); rect(4, 5, 2, 1, DARK); rect(4, 7, 2, 1, DARK); set(4, 6, DARK); set(7, 6, DARK); rect(8, 5, 2, 1, DARK); rect(8, 7, 2, 1, DARK); set(9, 6, DARK); set(6, 6, DARK); set(5, 6, '#9fb4c8'); set(8, 6, '#9fb4c8'); }
  rect(6, 8, 2, 1, skinShade);                       // mouth
  if (m.beard) { rect(4, 8, 6, 1, m.hair); rect(4, 7, 1, 1, m.hair); rect(9, 7, 1, 1, m.hair); rect(6, 8, 2, 1, shade(m.hair, 1.4)); }

  // Outline: any empty cell that touches a filled cell.
  const out = g.map((row) => row.slice());
  for (let y = 0; y < SPRITE_H; y++) for (let x = 0; x < SPRITE_W; x++) {
    if (g[y][x]) continue;
    const touch = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !!g[y + dy]?.[x + dx]);
    if (touch) out[y][x] = OUTLINE;
  }
  return out;
}

const cache = new Map<string, Px[][]>();
/** Draws the member at (x, y) with each sprite pixel being `px` canvas pixels. */
export function drawMember(ctx: CanvasRenderingContext2D, m: Member, x: number, y: number, px: number, frame: 0 | 1 = 0) {
  const key = `${m.id}:${frame}:${JSON.stringify(m)}`;
  let sprite = cache.get(key);
  if (!sprite) { sprite = buildSprite(m, frame); cache.set(key, sprite); }
  for (let j = 0; j < SPRITE_H; j++) for (let i = 0; i < SPRITE_W; i++) {
    const c = sprite[j][i]; if (!c) continue;
    ctx.fillStyle = c; ctx.fillRect(x + i * px, y + j * px, px, px);
  }
}

/** Side view, facing right, for running. Poses: two run frames and a jump. */
export type Pose = 'run0' | 'run1' | 'run2' | 'jump';
/** The four-step run cycle: reach, pass, reach, pass. */
export const RUN_CYCLE: Pose[] = ['run0', 'run2', 'run1', 'run2'];

export function buildSideSprite(m: Member, pose: Pose): Px[][] {
  const g: Px[][] = Array.from({ length: SPRITE_H }, () => Array<Px>(SPRITE_W).fill(null));
  const set = (x: number, y: number, c: Px) => { if (x >= 0 && x < SPRITE_W && y >= 0 && y < SPRITE_H) g[y][x] = c; };
  const rect = (x: number, y: number, w: number, h: number, c: Px) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, c); };
  const skinShade = shade(m.skin, 0.82);
  const hairLite = shade(m.hair, 1.5);

  // Back arm first (so the body covers it), then legs, torso, front arm, head.
  const sleeve = m.sleeves ? m.skin : m.shirt;
  const arm = (x: number, y: number, w: number, h: number, hand: [number, number]) => {
    rect(x, y, w, h, sleeve); set(hand[0], hand[1], m.skin);
    if (m.sleeves) set(x, y + 1, DARK);
  };
  if (pose === 'run0') arm(3, 10, 2, 4, [3, 14]);
  else if (pose === 'run1') arm(8, 10, 2, 4, [9, 14]);
  else if (pose === 'run2') arm(4, 10, 2, 5, [4, 15]);
  else arm(3, 8, 2, 4, [3, 7]);

  // Legs.
  if (pose === 'run0') {
    rect(8, 16, 2, 3, m.pants); rect(9, 19, 2, 2, m.pants); rect(9, 21, 3, 1, m.accent);       // front leg forward
    rect(4, 16, 2, 3, m.pants); rect(3, 19, 2, 2, m.pants); rect(1, 21, 3, 1, m.accent);       // back leg trailing
  } else if (pose === 'run1') {
    rect(6, 16, 2, 5, m.pants); rect(6, 21, 3, 1, m.accent);
    rect(5, 16, 2, 4, m.pants); rect(4, 20, 3, 1, m.accent);
  } else if (pose === 'run2') {
    rect(7, 16, 2, 5, m.pants); rect(7, 21, 3, 1, m.accent);                                     // planted leg
    rect(5, 16, 2, 3, m.pants); rect(3, 18, 3, 2, m.pants); rect(2, 19, 2, 1, m.accent);          // other foot kicked up behind
  } else {
    rect(8, 16, 3, 2, m.pants); rect(10, 18, 2, 2, m.pants); rect(11, 20, 2, 1, m.accent);      // knee up
    rect(4, 16, 2, 3, m.pants); rect(2, 18, 3, 2, m.pants); rect(1, 19, 2, 1, m.accent);        // trailing foot
  }

  // Torso.
  rect(5, 9, 5, 7, m.shirt); rect(5, 9, 5, 1, shade(m.shirt, 1.35)); rect(5, 10, 1, 6, shade(m.shirt, 0.7));
  rect(5, 12, 5, 1, m.accent); rect(5, 15, 5, 1, DARK);

  // Front arm.
  if (pose === 'run0') arm(8, 10, 2, 4, [9, 14]);
  else if (pose === 'run1') arm(4, 10, 2, 4, [4, 14]);
  else if (pose === 'run2') arm(8, 10, 2, 5, [9, 15]);
  else arm(9, 6, 2, 4, [10, 5]);

  // Neck and head in profile.
  rect(7, 8, 2, 1, skinShade);
  rect(5, 2, 6, 6, m.skin); set(11, 5, m.skin);
  rect(5, 7, 5, 1, skinShade);
  set(9, 4, DARK);                                      // eye
  rect(8, 7, 2, 1, skinShade);                          // mouth line

  const hy = pose === 'jump' ? -1 : pose === 'run1' ? 1 : 0;      // long hair and tails lift and fall with the stride
  switch (m.hairStyle) {
    case 'short': rect(5, 1, 6, 2, m.hair); rect(4, 2, 2, 4, m.hair); set(7, 1, hairLite); break;
    case 'spiky': rect(5, 1, 6, 2, m.hair); rect(4, 2, 2, 4, m.hair); set(6, 0, m.hair); set(8, 0, m.hair); set(10, 0, m.hair); set(7, 1, hairLite); break;
    case 'long': rect(5, 1, 6, 2, m.hair); rect(3, 2, 3, 3, m.hair); rect(3, 4 + hy, 3, 7, m.hair); rect(2, 6 + hy, 2, 5, m.hair); set(7, 1, hairLite); break;   // hair streams behind
    case 'cap': rect(5, 1, 6, 2, m.accent); rect(9, 3, 4, 1, m.accent); rect(4, 2, 2, 3, m.hair); break;
    case 'bandana': rect(5, 1, 6, 3, m.accent); rect(4, 2, 2, 4, m.hair); rect(1, 3 + hy, 4, 1, m.accent); rect(0, 4 + hy, 3, 1, m.accent); break;
  }
  if (m.glasses) { rect(8, 4, 3, 1, DARK); set(9, 4, '#9fb4c8'); set(7, 4, DARK); }
  if (m.beard) { rect(8, 6, 3, 2, m.hair); set(7, 7, m.hair); }

  const out = g.map((row) => row.slice());
  for (let y = 0; y < SPRITE_H; y++) for (let x = 0; x < SPRITE_W; x++) {
    if (g[y][x]) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !!g[y + dy]?.[x + dx])) out[y][x] = OUTLINE;
  }
  return out;
}

const sideCache = new Map<string, Px[][]>();
export function drawSide(ctx: CanvasRenderingContext2D, m: Member, x: number, y: number, px: number, pose: Pose) {
  const key = `${m.id}:${pose}:${JSON.stringify(m)}`;
  let sprite = sideCache.get(key);
  if (!sprite) { sprite = buildSideSprite(m, pose); sideCache.set(key, sprite); }
  for (let j = 0; j < SPRITE_H; j++) for (let i = 0; i < SPRITE_W; i++) {
    const c = sprite[j][i]; if (!c) continue;
    ctx.fillStyle = c; ctx.fillRect(x + i * px, y + j * px, px, px);
  }
}
