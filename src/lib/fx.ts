/** Tiny particle effects for the runner: dust and the burst when you trip. */
export interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number; gravity: number }

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export function dust(ps: Particle[], x: number, y: number, n: number) {
  for (let i = 0; i < n; i++) ps.push({ x: x + rand(-3, 3), y, vx: rand(-60, -15), vy: rand(-40, -8), life: 0, max: rand(0.25, 0.45), color: Math.random() < 0.5 ? '#4a4a52' : '#6b6b73', size: 2, gravity: 40 });
}

export function burst(ps: Particle[], x: number, y: number) {
  const colors = ['#d62828', '#e9e6df', '#ff5a4d', '#34343a'];
  for (let i = 0; i < 30; i++) {
    const a = rand(-Math.PI, 0), s = rand(60, 190);
    ps.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0, max: rand(0.5, 0.9), color: colors[i % colors.length], size: i % 3 === 0 ? 3 : 2, gravity: 420 });
  }
}

/** A quick ring of sparks for the second jump. */
export function ring(ps: Particle[], x: number, y: number) {
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    ps.push({ x, y, vx: Math.cos(a) * 70, vy: Math.sin(a) * 50, life: 0, max: 0.32, color: i % 2 ? '#e9e6df' : '#ff8a7a', size: 2, gravity: 0 });
  }
}

/** A small spray of sparks in the given colours, for picks, power-ups and the shield popping. */
export function sparkle(ps: Particle[], x: number, y: number, colors: string[], n = 6, speed = 70) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = rand(speed * 0.4, speed);
    ps.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20, life: 0, max: rand(0.25, 0.5), color: colors[i % colors.length], size: 2, gravity: 120 });
  }
}

/** A few sparks left behind the runner in a chosen trail's colours. */
export function trailSparks(ps: Particle[], x: number, y: number, colors: string[]) {
  ps.push({ x: x + rand(-2, 2), y: y - rand(2, 30), vx: rand(-55, -20), vy: rand(-12, 12), life: 0, max: rand(0.3, 0.5), color: colors[Math.floor(Math.random() * colors.length)], size: Math.random() < 0.3 ? 3 : 2, gravity: 0 });
}

export function updateParticles(ps: Particle[], dt: number) {
  for (const p of ps) { p.life += dt; p.vy += p.gravity * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  for (let i = ps.length - 1; i >= 0; i--) if (ps[i].life >= ps[i].max) ps.splice(i, 1);
}

export function drawParticles(ctx: CanvasRenderingContext2D, ps: Particle[]) {
  for (const p of ps) { ctx.globalAlpha = Math.max(0, 1 - p.life / p.max); ctx.fillStyle = p.color; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size); }
  ctx.globalAlpha = 1;
}
