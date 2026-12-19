import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { drawMember, drawSide, RUN_CYCLE, SPRITE_H, SPRITE_W, type Pose } from '@/lib/sprites';
import { SHEETS, drawObstacleArt, drawSheetFrame, drawStage, sheetImage, stageReady } from '@/lib/sheets';
import { burst, drawParticles, dust, updateParticles, type Particle } from '@/lib/fx';
import { GROUND, H, MEMBERS, PLAYER_X, W, createGame, jump, speedFor, step, type Game, type Member, type Obstacle } from '@/lib/game';

const PX = 2;   // one sprite pixel is 2 world units
const wrap = (v: number, size: number) => ((v % size) + size) % size;

function Sprite({ member, size = 3 }: { member: Member; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const sheet = SHEETS[member.id];
  const cssH = SPRITE_H * size;
  const cssW = sheet ? Math.round((sheet.cellW / sheet.cellH) * cssH) : SPRITE_W * size;
  // Painted art is drawn at the screen's real pixel density (at least 2x), so it stays sharp on phones and retina screens.
  const k = sheet ? Math.min(4, Math.max(2, Math.ceil(typeof window === 'undefined' ? 2 : window.devicePixelRatio || 2))) : 1;
  useEffect(() => {
    const c = ref.current; const ctx = c?.getContext('2d'); if (!c || !ctx) return;
    const paint = () => { ctx.clearRect(0, 0, c.width, c.height); if (sheet) drawSheetFrame(ctx, sheet, 0, c.width / 2, c.height, c.height); else drawMember(ctx, member, 0, 0, size, 0); };
    paint();
    if (sheet && !sheetImage(sheet)) { const t = window.setInterval(() => { if (sheetImage(sheet)) { window.clearInterval(t); paint(); } }, 120); return () => window.clearInterval(t); }
  }, [member, size, sheet, k]);
  return <canvas ref={ref} width={cssW * k} height={cssH * k} aria-hidden style={{ width: cssW, height: cssH, imageRendering: sheet ? 'auto' : 'pixelated' }} />;
}

function drawObstacle(ctx: CanvasRenderingContext2D, o: Obstacle, t: number) {
  const x = Math.round(o.x), y = GROUND - o.h, w = o.w, h = o.h;
  if (drawObstacleArt(ctx, o.kind, x, y, w, h)) return;     // painted art when loaded; the drawn version below is the fallback
  const led = Math.floor(t * 3) % 2 === 0 ? '#ff4a3d' : '#a01c1c';
  const amp = (ax: number, aw: number) => {
    ctx.fillStyle = '#4a4a52'; ctx.fillRect(ax, y, aw, h);
    ctx.fillStyle = '#6a6a74'; ctx.fillRect(ax, y, aw, 2); ctx.fillRect(ax, y, 2, h);          // lit top and left edges
    ctx.fillStyle = '#26262b'; ctx.fillRect(ax + aw - 2, y + 2, 2, h - 2); ctx.fillRect(ax, y + h - 2, aw, 2);   // shaded edges
    ctx.fillStyle = '#17171b'; ctx.fillRect(ax + 3, y + 5, aw - 6, h - 9);
    ctx.fillStyle = '#2f2f36'; for (let gx = ax + 5; gx < ax + aw - 5; gx += 3) ctx.fillRect(gx, y + 6, 1, h - 11);
    ctx.fillStyle = '#c9c4b8'; ctx.fillRect(ax + 4, y + 2, 5, 1);                              // logo strip, no text
    ctx.fillStyle = led; ctx.fillRect(ax + aw - 7, y + 2, 2, 2);
  };
  switch (o.kind) {
    case 'amp': amp(x, w); break;
    case 'amps': amp(x, 24); amp(x + 26, 24); break;
    case 'monitor':
      ctx.fillStyle = '#7a1c1c'; ctx.fillRect(x, y + 2, w, h - 2);
      ctx.fillStyle = '#d62828'; ctx.fillRect(x, y, w, 4); ctx.fillStyle = '#ff6a5d'; ctx.fillRect(x + 2, y, w - 6, 1);
      ctx.fillStyle = '#17171b'; ctx.fillRect(x + 4, y + 6, w - 8, h - 8);
      ctx.fillStyle = '#34343a'; ctx.fillRect(x + 8, y + 7, w - 16, 3);
      break;
    case 'stack':
      ctx.fillStyle = '#34343a'; ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#4a4a52'; ctx.fillRect(x, y, w, 2); ctx.fillRect(x, y, 2, h);
      ctx.fillStyle = '#d62828'; ctx.fillRect(x + 2, y + 2, w - 4, 2);
      ctx.fillStyle = '#121216'; ctx.fillRect(x + 3, y + 6, w - 6, h - 9);
      ctx.fillStyle = '#2b2b31'; ctx.fillRect(x + 5, y + 9, w - 10, 10); ctx.fillRect(x + 5, y + 25, w - 10, 12);
      ctx.fillStyle = '#0a0a0c'; ctx.fillRect(x + 9, y + 13, w - 18, 3); ctx.fillRect(x + 9, y + 30, w - 18, 4);
      ctx.fillStyle = led; ctx.fillRect(x + w - 6, y + 5, 2, 2);
      break;
    case 'cable':
      ctx.fillStyle = '#0a0a0c'; ctx.fillRect(x + 2, y + 1, w - 4, h - 1); ctx.fillRect(x, y + 5, w, 3);
      ctx.fillStyle = '#1e1e23'; ctx.fillRect(x + 3, y + 1, w - 7, 1);
      ctx.fillStyle = '#d62828'; ctx.fillRect(x + w / 2 - 1, y + 1, 2, h - 1);
      break;
  }
  // A light outline keeps hazards readable against the busy wall behind them, even on a small phone screen.
  ctx.strokeStyle = 'rgba(233,230,223,0.55)'; ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}

/** Back to front: wall of amps, lighting truss with swinging beams, nearer amp stacks, haze, floor. */
function drawBackground(ctx: CanvasRenderingContext2D, g: Game) {
  const t = g.time, d = g.dist;
  ctx.fillStyle = '#0b0b0c'; ctx.fillRect(0, 0, W, H);
  if (stageReady()) { drawStage(ctx, d, W, H); return; }       // painted stage; the drawn one below is the fallback while it loads
  const glow = ctx.createLinearGradient(0, 0, 0, GROUND); glow.addColorStop(0, 'rgba(214,40,40,0.06)'); glow.addColorStop(1, 'rgba(214,40,40,0.30)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, GROUND);

  // Far wall: dark speaker cabinets.
  for (let i = -1; i < 9; i++) {
    const x = Math.round(i * 40 - wrap(d * 0.08, 40));
    ctx.fillStyle = '#111115'; ctx.fillRect(x, 30, 38, GROUND - 30);
    ctx.fillStyle = '#17171c'; for (let yy = 36; yy < GROUND - 8; yy += 30) { ctx.fillRect(x + 4, yy, 30, 24); ctx.fillStyle = '#0d0d10'; ctx.fillRect(x + 12, yy + 6, 14, 12); ctx.fillStyle = '#17171c'; }
  }
  // Truss across the top with lamps and swinging beams.
  ctx.fillStyle = '#1b1b20'; ctx.fillRect(0, 0, W, 12);
  ctx.fillStyle = '#2a2a31'; for (let xx = -wrap(d * 0.2, 18); xx < W; xx += 18) { ctx.fillRect(Math.round(xx), 2, 2, 8); ctx.fillRect(Math.round(xx) + 9, 0, 9, 2); ctx.fillRect(Math.round(xx) + 9, 10, 9, 2); }
  for (let i = 0; i < 5; i++) {
    const lx = wrap(i * 70 + 25 - d * 0.2, W + 70) - 35;
    const sway = Math.sin(t * 0.9 + i * 1.7) * 22;
    const red = i % 2 === 0;
    ctx.fillStyle = red ? 'rgba(255,74,61,0.13)' : 'rgba(233,230,223,0.09)';
    ctx.beginPath(); ctx.moveTo(lx - 3, 12); ctx.lineTo(lx + 3, 12); ctx.lineTo(lx + sway + 30, GROUND); ctx.lineTo(lx + sway - 30, GROUND); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#34343a'; ctx.fillRect(Math.round(lx) - 4, 10, 8, 5);
    ctx.fillStyle = red ? '#ff4a3d' : '#e9e6df'; ctx.fillRect(Math.round(lx) - 2, 14, 4, 2);
  }
  // Nearer amp stacks, moving faster.
  for (let i = -1; i < 6; i++) {
    const x = Math.round(i * 64 - wrap(d * 0.3, 64));
    ctx.fillStyle = '#16161a'; ctx.fillRect(x, GROUND - 52, 48, 52);
    ctx.fillStyle = '#1f1f25'; ctx.fillRect(x, GROUND - 52, 48, 2); ctx.fillRect(x, GROUND - 26, 48, 2);
    ctx.fillStyle = '#0e0e11'; for (let gx = x + 4; gx < x + 44; gx += 4) { ctx.fillRect(gx, GROUND - 46, 2, 16); ctx.fillRect(gx, GROUND - 22, 2, 18); }
    ctx.fillStyle = '#d62828'; ctx.fillRect(x + 40, GROUND - 50, 3, 2);
  }
  // Haze near the floor.
  const haze = ctx.createLinearGradient(0, GROUND - 60, 0, GROUND); haze.addColorStop(0, 'rgba(120,20,20,0)'); haze.addColorStop(1, 'rgba(160,30,30,0.22)');
  ctx.fillStyle = haze; ctx.fillRect(0, GROUND - 60, W, 60);

  // Floor: boards with a faint reflection of the red edge.
  ctx.fillStyle = '#1b1b20'; ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.fillStyle = '#d62828'; ctx.fillRect(0, GROUND, W, 2);
  ctx.fillStyle = 'rgba(214,40,40,0.18)'; ctx.fillRect(0, GROUND + 2, W, 6);
  ctx.fillStyle = '#26262d';
  for (let xx = -wrap(d, 36); xx < W; xx += 36) ctx.fillRect(Math.round(xx), GROUND + 8, 2, H - GROUND - 8);
  ctx.fillStyle = '#121216'; ctx.fillRect(0, GROUND + 18, W, 2); ctx.fillRect(0, GROUND + 32, W, 2);
}

interface Scene { fx: Particle[]; shake: number; wasOnGround: boolean; dustT: number }

function render(ctx: CanvasRenderingContext2D, g: Game, m: Member, s: Scene) {
  ctx.save();
  if (s.shake > 0) ctx.translate(Math.round((Math.random() - 0.5) * s.shake * 14), Math.round((Math.random() - 0.5) * s.shake * 10));
  drawBackground(ctx, g);
  for (const o of g.obstacles) if (o.x < W + 10) drawObstacle(ctx, o, g.time);

  // Speed streaks once you are fast.
  const fast = (speedFor(g.time) - 200) / 130;
  if (fast > 0 && !g.over) {
    ctx.fillStyle = `rgba(233,230,223,${0.10 * Math.min(fast, 1)})`;
    for (let i = 0; i < 5; i++) { const sx = wrap(i * 83 - g.dist * 1.6, W + 60) - 30; ctx.fillRect(Math.round(sx), 30 + ((i * 37) % (GROUND - 50)), 26, 1); }
  }

  if (!g.over) {
    const lift = GROUND - g.y;
    const sw = Math.max(6, 13 - lift / 8); ctx.fillStyle = `rgba(70,32,12,${Math.max(0.12, 0.38 - lift / 260)})`; ctx.beginPath(); ctx.ellipse(PLAYER_X - 2, GROUND + 2, sw, 2.2, 0, 0, Math.PI * 2); ctx.fill();
    const sheet = SHEETS[m.id];
    const painted = sheet && drawSheetFrame(ctx, sheet, !g.onGround ? sheet.jumpFrame : Math.floor(g.dist / 7) % sheet.runFrames, PLAYER_X, g.y + 1, sheet.heightUnits);
    if (!painted) {
      const pose: Pose = !g.onGround ? 'jump' : RUN_CYCLE[Math.floor(g.dist / 9) % RUN_CYCLE.length];
      drawSide(ctx, m, Math.round(PLAYER_X - (SPRITE_W * PX) / 2), Math.round(g.y - SPRITE_H * PX), PX, pose);
    }
  }
  drawParticles(ctx, s.fx);
  ctx.restore();
}

type Phase = 'pick' | 'ready' | 'play' | 'over';

export default function Play() {
  const auth = useAuth();
  const [phase, setPhase] = useState<Phase>('pick');
  const [member, setMember] = useState<Member>(MEMBERS[0]);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(auth.gameBest ?? 0);
  const [copied, setCopied] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const game = useRef<Game>(createGame());
  const scene = useRef<Scene>({ fx: [], shake: 0, wasOnGround: true, dustT: 0 });
  const overAt = useRef(0);

  useEffect(() => { if (auth.gameBest && auth.gameBest > best) setBest(auth.gameBest); }, [auth.gameBest]); // eslint-disable-line react-hooks/exhaustive-deps

  // The stage is drawn at the screen's real resolution (a whole multiple of the 300x220 world), so painted art stays sharp
  // and the pixel-art scenery keeps hard edges.
  const scale = useRef(3);
  const [px, setPx] = useState(3);
  const draw = useCallback(() => {
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    ctx.setTransform(scale.current, 0, 0, scale.current, 0, 0); ctx.imageSmoothingEnabled = false;
    render(ctx, game.current, member, scene.current);
  }, [member]);
  useEffect(() => {
    if (phase === 'pick') return;
    const c = canvasRef.current; if (!c) return;
    const fit = () => { const s = Math.max(2, Math.min(6, Math.ceil(((c.clientWidth || W) * (window.devicePixelRatio || 1)) / W))); scale.current = s; setPx(s); };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(fit); ro.observe(c);
    return () => ro.disconnect();
  }, [phase]);
  useEffect(() => { draw(); }, [px, draw]);
  const resetScene = () => { scene.current = { fx: [], shake: 0, wasOnGround: true, dustT: 0 }; };
  const begin = useCallback(() => { game.current = createGame(); resetScene(); setScore(0); setCopied(false); setPhase('play'); }, []);
  const choose = (m: Member) => { setMember(m); game.current = createGame(); resetScene(); setScore(0); setPhase('ready'); };

  // Start loading the painted layers as soon as the page opens, and keep the idle stage fresh until they arrive.
  useEffect(() => { stageReady(); }, []);
  useEffect(() => {
    if (phase !== 'ready') return;
    draw();
    const t = window.setInterval(draw, 250);
    return () => window.clearInterval(t);
  }, [phase, draw]);

  // The run.
  useEffect(() => {
    if (phase !== 'play') return;
    let raf = 0; let last = performance.now();
    const tick = (now: number) => {
      const g = game.current, s = scene.current;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      step(g, dt);
      // Dust: a puff on every landing and a trail while running.
      if (g.onGround && !s.wasOnGround) dust(s.fx, PLAYER_X - 4, GROUND, 7);
      s.wasOnGround = g.onGround;
      s.dustT += dt; if (g.onGround && s.dustT > 0.11) { s.dustT = 0; dust(s.fx, PLAYER_X - 8, GROUND, 1); }
      updateParticles(s.fx, dt);
      setScore((v) => (v === g.score ? v : g.score));
      if (g.over) {
        burst(s.fx, PLAYER_X, g.y - 18); s.shake = 1;
        overAt.current = now; setPhase('over');
        navigator.vibrate?.(25);
        if (g.score > best) { setBest(g.score); Promise.resolve().then(() => auth.saveGameBest(g.score)).catch(() => undefined); }
        draw();
        return;
      }
      draw();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, draw]); // eslint-disable-line react-hooks/exhaustive-deps

  // After a trip, keep animating the burst and the shake for a moment.
  useEffect(() => {
    if (phase !== 'over') return;
    let raf = 0; let last = performance.now();
    const tick = (now: number) => {
      const s = scene.current; const dt = Math.min(0.05, (now - last) / 1000); last = now;
      updateParticles(s.fx, dt); s.shake = Math.max(0, s.shake - dt * 3.5);
      draw();
      if (s.fx.length > 0 || s.shake > 0) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, draw]);

  // One tap anywhere on the stage jumps. The first tap also starts the run.
  const tap = useCallback(() => {
    if (phase === 'ready') begin();
    if (phase === 'ready' || phase === 'play') jump(game.current);
  }, [phase, begin]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') {
        e.preventDefault();
        if (phase === 'over') { if (performance.now() - overAt.current > 400) begin(); } else tap();
      } else if (e.key === 'Enter' && phase === 'over' && performance.now() - overAt.current > 400) { e.preventDefault(); begin(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tap, phase, begin]);

  async function copy() {
    const text = `I ran ${score} m as ${member.name} in LP Showdown's Stage Hop. Beat that: ${window.location.origin}${import.meta.env.BASE_URL}play`;
    try { await navigator.clipboard.writeText(text); setCopied(true); } catch { setCopied(false); }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:py-10">
      {phase === 'pick' ? (
        <>
          <p className="label text-blood-bright">Mini game · one tap</p>
          <h1 className="display mt-2 text-5xl sm:text-7xl">Stage Hop</h1>
          <p className="mt-3 max-w-xl text-bone-dim">Pick a member and run the stage. Tap anywhere to jump over the gear. How far can you get?</p>
        </>
      ) : <h1 className="display text-4xl sm:text-5xl">Stage Hop</h1>}

      {phase === 'pick' ? (
        <div className="mt-8" data-testid="member-picker">
          <p className="label">Choose your member</p>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {MEMBERS.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => choose(m)} aria-label={`Play as ${m.name}`}
                  className="flex w-full items-center gap-4 border border-white/10 bg-white/[0.02] p-4 text-left hover:border-white/30 hover:bg-white/5">
                  <Sprite member={m} /><span><span className="display block text-3xl">{m.name}</span><span className="label block normal-case tracking-normal text-bone-mute">{m.role}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="mt-4 flex flex-col items-center gap-4" data-testid="stage">
          <div className="relative w-full max-w-xl select-none border border-white/15" style={{ touchAction: 'none', aspectRatio: `${W} / ${H}` }}
            onPointerDown={(e) => { e.preventDefault(); tap(); }}>
            <canvas ref={canvasRef} width={W * px} height={H * px} className="block h-full w-full" role="img" aria-label={`Stage Hop as ${member.name}`} />
            <div className="pointer-events-none absolute left-3 top-3 flex items-baseline gap-2" style={{ textShadow: '0 2px 0 rgba(20,10,20,0.75), 0 0 10px rgba(20,10,20,0.5)' }} aria-live="polite">
              <span className="display text-4xl sm:text-5xl" data-testid="score">{score}</span><span className="label">m</span>
            </div>
            {phase === 'ready' && <p className="pointer-events-none absolute inset-x-0 bottom-3 text-center label text-bone" style={{ textShadow: '0 1px 0 rgba(0,0,0,0.9), 0 0 8px rgba(0,0,0,0.8)' }}>Tap to run and jump</p>}
            {phase === 'over' && (
              <div className="absolute inset-0 grid place-items-center bg-black/60 p-3 text-center" onPointerDown={(e) => e.stopPropagation()} data-testid="game-over">
                <div className="w-full max-w-[14rem]">
                  <p className="label text-blood-bright">Tripped</p>
                  <p className="display mt-1 text-5xl sm:text-6xl">{score}<span className="label ml-2">m</span></p>
                  <p className="label mt-1">{score > 0 && score >= best ? 'New best' : `Best ${best}`}</p>
                  <button type="button" autoFocus onClick={begin} className="btn-red mt-4 w-full">Again</button>
                  <div className="mt-2 flex gap-2">
                    <button type="button" onClick={copy} className="btn-ghost flex-1 whitespace-nowrap px-2">{copied ? 'Copied' : 'Copy score'}</button>
                    <button type="button" onClick={() => setPhase('pick')} className="btn-ghost flex-1 whitespace-nowrap px-2">Change</button>
                  </div>
                </div>
              </div>
            )}
          </div>
          <p className="flex items-center gap-3 text-sm text-bone-dim"><Sprite member={member} size={2} /><span><strong className="text-white">{member.name}</strong> · best {best} m</span></p>
          <p className="max-w-md text-center text-xs text-bone-mute">Tap anywhere on the stage (or press space) to jump. Everyone runs and jumps the same, so pick whoever you like.</p>
        </div>
      )}
    </main>
  );
}
