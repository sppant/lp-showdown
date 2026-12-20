/** Light and air over the stage, drawn on top of the scene: soft beams, drifting dust in the light, and darkened corners. Drawing only. */

/** Slow beams from the lighting rig, added to the picture behind the runner. */
export function drawBeams(ctx: CanvasRenderingContext2D, clock: number, w: number, groundY: number, top: number) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) {
    const x0 = w * (0.18 + i * 0.32), sway = Math.sin(clock * 0.45 + i * 2.1) * 34, warm = i !== 1;
    const g = ctx.createLinearGradient(0, -top, 0, groundY);
    g.addColorStop(0, warm ? 'rgba(255,205,150,0.10)' : 'rgba(255,255,255,0.07)'); g.addColorStop(1, 'rgba(255,205,150,0)');
    ctx.fillStyle = g; ctx.beginPath();
    ctx.moveTo(x0 - 4, -top); ctx.lineTo(x0 + 4, -top); ctx.lineTo(x0 + sway + 46, groundY); ctx.lineTo(x0 + sway - 46, groundY); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

/** Specks of dust and embers drifting through the light, a little faster than the stage so they read as nearer. Fixed pattern, no state. */
export function drawMotes(ctx: CanvasRenderingContext2D, clock: number, dist: number, w: number, groundY: number) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 16; i++) {
    const seed = i * 97.13, speed = 0.9 + (i % 4) * 0.25;
    const x = (((i * 61 - dist * speed - clock * 6) % (w + 20)) + (w + 20)) % (w + 20) - 10;
    const y = 14 + ((i * 53) % (groundY - 30)) + Math.sin(clock * 0.8 + seed) * 5;
    const a = 0.22 + 0.22 * Math.sin(clock * 1.7 + seed);
    ctx.fillStyle = i % 3 === 0 ? `rgba(255,170,120,${a})` : `rgba(255,236,210,${a * 0.8})`;
    ctx.fillRect(Math.round(x), Math.round(y), i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1);
  }
  ctx.restore();
}

/** Darkens the corners so the eye stays on the runner and the picture feels lit instead of flat. */
export function drawVignette(ctx: CanvasRenderingContext2D, w: number, h: number, top: number) {
  const cx = w * 0.42, cy = (h - top) * 0.5, r = Math.hypot(w, h) * 0.62;
  const g = ctx.createRadialGradient(cx, cy, r * 0.42, cx, cy, r);
  g.addColorStop(0, 'rgba(10,4,8,0)'); g.addColorStop(1, 'rgba(10,4,8,0.5)');
  ctx.fillStyle = g; ctx.fillRect(-30, -top - 30, w + 60, h + top + 60);
}

/** A warm glow on the deck under the runner's feet, so they sit in the light instead of on top of the picture. */
export function drawFootGlow(ctx: CanvasRenderingContext2D, x: number, y: number, lift: number) {
  const a = Math.max(0, 0.34 - lift / 240); if (a <= 0.01) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y + 1, 1, x, y + 1, 26);
  g.addColorStop(0, `rgba(255,170,110,${a})`); g.addColorStop(1, 'rgba(255,170,110,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y + 1, 26, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
