/**
 * Squash, stretch, lean, the double-jump flip and the tumble when you are hit. These are drawing-only effects applied to the painted
 * frames: nothing here touches the game's rules, timing or score, so every run plays exactly the same with or without them.
 */
export const TAKEOFF_T = 0.12;
export const LAND_T = 0.14;
export const FLIP_T = 0.4;
export const TUMBLE_T = 0.9;

export interface Tumble { x: number; y: number; vx: number; vy: number; rot: number; spin: number; t: number }
export interface Anim { takeoff: number; land: number; flip: number; air: number; duck: number; tumble: Tumble | null }
export interface Xform { sx: number; sy: number; lean: number; flip: number }

export const newAnim = (): Anim => ({ takeoff: 0, land: 0, flip: 0, air: 0, duck: 0, tumble: null });

/** One full run cycle (all the painted frames) covers this much distance. The old pace played it 4 to 8 times a second, which blurs into a flicker. */
export const STRIDE = 84;
export const AIR_BLEND_T = 0.07;
/** How long the change between running and the slide takes (drawing only: the crouch itself is instant). */
export const DUCK_BLEND_T = 0.07;
/** Which run frame to show after covering `dist`, steady and tied to the ground so the feet keep up with the stage. */
export const runFrame = (dist: number, frames: number) => Math.floor((((dist / STRIDE) % 1) + 1) % 1 * frames) % frames;

export function tickAnim(a: Anim, dt: number, onGround?: boolean, crouch = false) {
  a.duck = Math.max(0, Math.min(1, a.duck + (crouch ? dt : -dt) / DUCK_BLEND_T));
  if (onGround !== undefined) a.air = Math.max(0, Math.min(1, a.air + (onGround ? -dt : dt) / AIR_BLEND_T));
  a.takeoff = Math.max(0, a.takeoff - dt); a.land = Math.max(0, a.land - dt); a.flip = Math.max(0, a.flip - dt);
  const t = a.tumble;
  if (t && t.t < TUMBLE_T) { t.t += dt; t.vy += 520 * dt; t.x += t.vx * dt; t.y += t.vy * dt; t.rot += t.spin * dt; }
}

/** Thrown back when you hit gear, and simply carried on falling when you miss a platform. */
export function startTumble(cause: string | null, x: number, y: number): Tumble {
  return cause === 'hit' ? { x, y, vx: -70, vy: -170, rot: 0, spin: -9, t: 0 } : { x, y, vx: 0, vy: 40, rot: 0, spin: 2.5, t: 0 };
}
export const tumbling = (a: Anim) => !!a.tumble && a.tumble.t < TUMBLE_T;
export const tumbleAlpha = (t: Tumble) => Math.max(0, Math.min(1, (TUMBLE_T - t.t) / 0.35));

const ease = (p: number) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);

/**
 * How to draw the runner this frame. vy is the vertical speed in world units per second (negative is up), speed01 runs from 0 at the
 * starting pace to 1 at top speed, idleT is a clock for the breathing on the ready screen (pass null while running).
 */
export function poseXform(a: Anim, o: { onGround: boolean; vy: number; speed01: number; idleT: number | null }): Xform {
  let sx = 1, sy = 1, lean: number;
  if (o.idleT !== null) {                                   // standing at the start: a slow breath
    const b = Math.sin(o.idleT * 2.4);
    return { sx: 1 - 0.008 * b, sy: 1 + 0.014 * b, lean: 0, flip: 0 };
  }
  if (a.land > 0) { const k = a.land / LAND_T; sy -= 0.2 * k; sx += 0.14 * k; }
  else if (a.takeoff > 0) { const k = a.takeoff / TAKEOFF_T; sy += 0.15 * k; sx -= 0.1 * k; }
  else if (!o.onGround) { const k = Math.min(1, Math.abs(o.vy) / 520); sy += 0.05 * k; sx -= 0.03 * k; }
  let flip = 0;
  if (a.flip > 0) { flip = 2 * Math.PI * ease(1 - a.flip / FLIP_T); lean = 0; }
  else if (o.onGround) lean = 0.05 + 0.07 * Math.max(0, Math.min(1, o.speed01));
  else lean = Math.max(-0.12, Math.min(0.18, o.vy / 1800));
  return { sx, sy, lean, flip };
}
