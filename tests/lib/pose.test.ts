import { describe, it, expect } from 'vitest';
import { AIR_BLEND_T, FLIP_T, LAND_T, STRIDE, TAKEOFF_T, TUMBLE_T, newAnim, runFrame, poseXform, startTumble, tickAnim, tumbleAlpha, tumbling } from '@/lib/pose';

const run = { onGround: true, vy: 0, speed01: 0, idleT: null as number | null };

describe('runner pose', () => {
  it('is plain at rest on the ground except for a slight forward lean that grows with speed', () => {
    const slow = poseXform(newAnim(), { ...run, speed01: 0 }), fast = poseXform(newAnim(), { ...run, speed01: 1 });
    expect(slow.sx).toBe(1); expect(slow.sy).toBe(1); expect(slow.flip).toBe(0);
    expect(fast.lean).toBeGreaterThan(slow.lean); expect(fast.lean).toBeLessThan(0.2);
  });
  it('squashes on landing, stretches on take-off, and settles back to normal', () => {
    const a = newAnim(); a.land = LAND_T;
    const sq = poseXform(a, run); expect(sq.sy).toBeLessThan(1); expect(sq.sx).toBeGreaterThan(1);
    const b = newAnim(); b.takeoff = TAKEOFF_T;
    const st = poseXform(b, { ...run, onGround: false, vy: -500 }); expect(st.sy).toBeGreaterThan(1); expect(st.sx).toBeLessThan(1);
    tickAnim(a, 1); expect(poseXform(a, run).sy).toBe(1);
  });
  it('spins one full turn during the double jump flip, forward, then stops', () => {
    const a = newAnim(); a.flip = FLIP_T;
    const start = poseXform(a, { ...run, onGround: false }).flip; expect(start).toBe(0);
    tickAnim(a, FLIP_T / 2); const mid = poseXform(a, { ...run, onGround: false }).flip; expect(mid).toBeGreaterThan(Math.PI * 0.8); expect(mid).toBeLessThan(Math.PI * 1.2);
    tickAnim(a, FLIP_T); expect(a.flip).toBe(0); expect(poseXform(a, { ...run, onGround: false }).flip).toBe(0);
  });
  it('leans back a little while rising and forward while falling', () => {
    const up = poseXform(newAnim(), { ...run, onGround: false, vy: -400 }), down = poseXform(newAnim(), { ...run, onGround: false, vy: 400 });
    expect(up.lean).toBeLessThan(0); expect(down.lean).toBeGreaterThan(0);
  });
  it('breathes while standing at the start, and never squashes the runner more than a couple of percent', () => {
    for (let t = 0; t < 6; t += 0.1) { const x = poseXform(newAnim(), { ...run, idleT: t }); expect(Math.abs(x.sy - 1)).toBeLessThan(0.02); expect(x.lean).toBe(0); }
  });
  it('throws the runner back when hit and lets them fall on when they miss a platform, then fades out', () => {
    const hit = startTumble('hit', 100, 150), fall = startTumble('fall', 100, 150);
    expect(hit.vy).toBeLessThan(0); expect(hit.vx).toBeLessThan(0); expect(fall.vy).toBeGreaterThanOrEqual(0); expect(fall.vx).toBe(0);
    const a = newAnim(); a.tumble = hit; expect(tumbling(a)).toBe(true);
    tickAnim(a, 0.2); expect(a.tumble.x).toBeLessThan(100); expect(a.tumble.rot).not.toBe(0);
    expect(tumbleAlpha(a.tumble)).toBe(1);
    tickAnim(a, TUMBLE_T); expect(tumbling(a)).toBe(false); expect(tumbleAlpha(a.tumble)).toBe(0);
  });

  it('plays the run cycle at a natural pace at every speed, and steadily', () => {
    // frames per second of the painted cycle = speed / STRIDE * frames; at the old pace it ran 4 to 8 full cycles a second
    for (const speed of [150, 330, 450]) { const cps = speed / STRIDE; expect(cps).toBeGreaterThan(1.5); expect(cps).toBeLessThan(6); }
    const seen: number[] = []; for (let d = 0; d < STRIDE; d += 0.5) { const f = runFrame(d, 6); if (seen[seen.length - 1] !== f) seen.push(f); }
    expect(seen).toEqual([0, 1, 2, 3, 4, 5]);                               // every frame once, in order, then it starts again
    expect(runFrame(STRIDE, 6)).toBe(0); expect(runFrame(-1, 6)).toBe(5);
  });
  it('fades between the run and jump poses over a short moment, both ways', () => {
    const a = newAnim();                                                       // the third argument is whether the runner is on the ground
    tickAnim(a, AIR_BLEND_T / 2, true); expect(a.air).toBe(0);                 // standing on the ground keeps it at zero
    tickAnim(a, AIR_BLEND_T / 2, false); expect(a.air).toBeCloseTo(0.5, 5);    // half way into the jump pose
    tickAnim(a, 1, false); expect(a.air).toBe(1);
    tickAnim(a, AIR_BLEND_T / 2, true); expect(a.air).toBeCloseTo(0.5, 5);     // and half way back after landing
    tickAnim(a, 1, true); expect(a.air).toBe(0);
  });
});
