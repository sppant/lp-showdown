import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { getGameBoard, getGameChallenge, getGameGhost, startGameRun, submitGameScore } from '@/lib/api';
import { useSearchParams } from 'react-router-dom';
import { createRecorder, defaultRace, ghostAt, ghostEnd, isRecording, isRunId, record } from '@/lib/ghost';
import type { GameBoard, GhostData } from '@/lib/types';
import { drawMember, drawSide, RUN_CYCLE, SPRITE_H, SPRITE_W, type Pose } from '@/lib/sprites';
import { SHEETS, drawDeckBlock, drawObstacleArt, drawSheetFrame, drawStage, sheetImage, stageReady } from '@/lib/sheets';
import { burst, drawParticles, dust, ring, sparkle, trailSparks, updateParticles, type Particle } from '@/lib/fx';
import { ShareCardDialog, type CardSource } from '@/components/ShareResult';
import { newUnlocks, nextTrail, trailFor, TRAILS, isUnlocked } from '@/lib/trails';
import { playUrl, renderRunPng, runFileName, runShareText, type RunFacts } from '@/lib/shareRun';
import { isMuted, setMuted, sfx, startLoop, stopLoop, unlock } from '@/lib/audio';
import { addRun, bumpStreak, doneCount, emptyRun, goalsFor, isDone, newlyDone, nextTarget, progressFor, streakNow, valueOf, type Goal, type Progress, type RunStats, type Saved } from '@/lib/goals';
import { CLOSE_BONUS, PERFECT_BONUS, GROUND, H, MEMBERS, PLAYER_X, W, createDailyGame, createGame, floorAt, jump, release, speedFor, step, type Game, type Member, type Obstacle, type Pad, type Debris, type Pickup, type Platform } from '@/lib/game';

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
  const x = Math.round(o.x), y = o.base - o.h, w = o.w, h = o.h;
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

const GOLD = ['#ffd23f', '#fff0a8', '#e8a820'];
const BLUE = ['#7fd8ff', '#e9f8ff', '#3aa8e8'];

/** Guitar picks spin and bob; the shield and the magnet are drawn as small badges. */
function drawPickup(ctx: CanvasRenderingContext2D, k: Pickup, t: number) {
  const x = k.x, y = k.y + Math.sin(t * 4 + k.x * 0.05) * 1.5;
  if (x < -12 || x > W + 12) return;
  ctx.save(); ctx.translate(x, y);
  if (k.kind === 'pick') {
    ctx.scale(Math.abs(Math.cos(t * 3.2 + k.x * 0.04)) * 0.65 + 0.35, 1);
    ctx.shadowColor = 'rgba(255,210,63,0.9)'; ctx.shadowBlur = 6;
    ctx.beginPath(); ctx.moveTo(0, 7.5); ctx.bezierCurveTo(-9, 2, -8.5, -6.5, 0, -6.5); ctx.bezierCurveTo(8.5, -6.5, 9, 2, 0, 7.5); ctx.closePath();
    ctx.fillStyle = '#ffd23f'; ctx.fill(); ctx.shadowBlur = 0;
    ctx.lineWidth = 1.2; ctx.strokeStyle = '#a56d00'; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(-3, -4, 2, 4);
  } else {
    const glow = k.kind === 'shield' ? '125,216,255' : k.kind === 'spot' ? '255,236,150' : '255,110,96';
    ctx.shadowColor = `rgba(${glow},0.95)`; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.arc(0, 0, 8.5, 0, Math.PI * 2); ctx.fillStyle = '#17171c'; ctx.fill(); ctx.shadowBlur = 0;
    ctx.lineWidth = 1.6; ctx.strokeStyle = `rgb(${glow})`; ctx.stroke();
    if (k.kind === 'shield') {
      ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(5, -3); ctx.lineTo(4, 2); ctx.lineTo(0, 6); ctx.lineTo(-4, 2); ctx.lineTo(-5, -3); ctx.closePath();
      ctx.fillStyle = '#7fd8ff'; ctx.fill();
    } else if (k.kind === 'spot') {                      // a stage light shining down
      ctx.fillStyle = 'rgba(255,240,170,0.5)'; ctx.beginPath(); ctx.moveTo(-1.6, -1); ctx.lineTo(1.6, -1); ctx.lineTo(5.5, 6); ctx.lineTo(-5.5, 6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e9e6df'; ctx.fillRect(-3.5, -6, 7, 5);
      ctx.fillStyle = '#ffe98a'; ctx.fillRect(-2.5, -2.2, 5, 1.6);
    } else {                                             // a horseshoe magnet
      ctx.lineWidth = 2.6; ctx.lineCap = 'butt'; ctx.strokeStyle = '#ff6e60';
      ctx.beginPath(); ctx.arc(0, -0.5, 3.6, Math.PI, 0); ctx.lineTo(3.6, 3.4); ctx.moveTo(-3.6, -0.5); ctx.lineTo(-3.6, 3.4); ctx.stroke();
      ctx.fillStyle = '#e9e6df'; ctx.fillRect(-5, 3.4, 3.2, 2); ctx.fillRect(1.8, 3.4, 3.2, 2);
    }
  }
  ctx.restore();
}

/** Scaffolding under a platform: posts and cross braces, tied to the platform so they move with it. */
function drawScaffold(ctx: CanvasRenderingContext2D, x: number, w: number, y0: number, y1: number, dist: number) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y0, w, y1 - y0); ctx.clip();
  const g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, '#1d1a23'); g.addColorStop(1, '#0c0a10');
  ctx.fillStyle = g; ctx.fillRect(x, y0, w, y1 - y0);
  ctx.strokeStyle = '#34303d'; ctx.lineWidth = 2; ctx.fillStyle = '#34303d';
  const bay = 36, first = Math.floor((x + dist) / bay) * bay - dist;
  for (let px = first; px < x + w + bay; px += bay) {
    ctx.fillRect(Math.round(px), y0, 3, y1 - y0);
    for (let yy = y0; yy < y1; yy += bay) {
      ctx.beginPath(); ctx.moveTo(px, yy); ctx.lineTo(px + bay, yy + bay); ctx.moveTo(px + bay, yy); ctx.lineTo(px, yy + bay); ctx.stroke();
    }
  }
  ctx.restore();
}

/** A loose plank: a short stepping stone that shakes and cracks once you have landed on it. Also used for the pieces as they fall. */
function drawPlank(ctx: CanvasRenderingContext2D, x: number, w: number, vtop: number, cracked: number) {
  ctx.fillStyle = '#4a3526'; ctx.fillRect(x, vtop, w, 15);
  ctx.fillStyle = '#7a5a3c'; ctx.fillRect(x, vtop, w, 4);                                       // lit top
  ctx.fillStyle = '#2b1e15'; ctx.fillRect(x, vtop + 12, w, 3);
  ctx.fillStyle = '#2b1e15'; for (let bx = x + 14; bx < x + w - 6; bx += 14) ctx.fillRect(Math.round(bx), vtop + 4, 1, 8);   // board joins
  ctx.fillStyle = '#d62828'; ctx.fillRect(x, vtop + 4, 5, 8); ctx.fillRect(x + w - 5, vtop + 4, 5, 8);                         // hazard ends
  ctx.fillStyle = '#e9e6df'; ctx.fillRect(x + 1, vtop + 6, 3, 2); ctx.fillRect(x + w - 4, vtop + 6, 3, 2);
  if (cracked > 0) {
    ctx.strokeStyle = 'rgba(15,8,4,0.95)'; ctx.lineWidth = 1.2; ctx.beginPath();
    const n = 2 + Math.floor(cracked * 4);
    for (let i = 0; i < n; i++) { const cx = x + ((i + 0.5) * w) / n; ctx.moveTo(cx, vtop + 1); ctx.lineTo(cx - 3, vtop + 6); ctx.lineTo(cx + 2, vtop + 10); ctx.lineTo(cx - 1, vtop + 15); }
    ctx.stroke();
  }
}

function drawPad(ctx: CanvasRenderingContext2D, b: Pad) {
  if (b.x > W + 20 || b.x + b.w < -20) return;
  const squash = b.hit > 0 ? Math.sin((1 - b.hit / 0.3) * Math.PI) * 0.0 + (b.hit / 0.3 > 0.6 ? 0.35 : 1.25) : 1;     // squashed at the launch, then springs out
  const x = Math.round(b.x), cx = x + b.w / 2, bottom = b.base - 4, h = 13 * squash, topY = bottom - h;
  ctx.fillStyle = '#17171b'; ctx.fillRect(x, bottom - 2, b.w, 4);
  ctx.strokeStyle = '#c9c4b8'; ctx.lineWidth = 1.6; ctx.beginPath();
  for (let i = 0; i <= 4; i++) { const yy = bottom - 2 - ((i / 4) * (h - 4)); const xx = cx + (i % 2 === 0 ? -6 : 6); if (i === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy); }
  ctx.stroke();
  ctx.fillStyle = '#d62828'; ctx.fillRect(x - 1, topY - 3, b.w + 2, 4);
  ctx.fillStyle = '#ff6a5d'; ctx.fillRect(x - 1, topY - 3, b.w + 2, 1);
  ctx.fillStyle = '#e9e6df'; ctx.beginPath(); ctx.moveTo(cx, topY - 9); ctx.lineTo(cx + 4, topY - 5); ctx.lineTo(cx - 4, topY - 5); ctx.closePath(); ctx.fill();   // arrow
}

function drawDebris(ctx: CanvasRenderingContext2D, d: Debris) {
  ctx.save(); ctx.globalAlpha = Math.max(0, 1 - d.age / 1.3);
  ctx.translate(d.x + d.w / 2, d.top - 10 + d.dy + 7); ctx.rotate(d.age * 1.8 * (d.w % 2 === 0 ? 1 : -1));
  drawPlank(ctx, -d.w / 2, d.w, -7, 1);
  ctx.restore();
}

/** One platform. `top` is where the runner's feet stand; the painted deck's lit edge is a little above that. */
function drawPlatform(ctx: CanvasRenderingContext2D, p: Platform, dist: number, bottom: number) {
  const x = Math.round(p.x), w = Math.round(p.w), vtop = p.top - 10;
  if (x > W + 20 || x + w < -20) return;
  if (p.kind === 'plank') {
    const t = p.touched ?? 0, k = p.crumble ? Math.min(1, t / p.crumble) : 0;
    drawPlank(ctx, x + (t > 0 ? Math.round(Math.sin(t * 90) * 1.2 * (0.4 + k)) : 0), w, vtop + (t > 0 ? Math.round(Math.sin(t * 60) * 1.5 * k) : 0), t > 0 ? k : 0);
    return;
  }
  if (p.kind === 'deck') {
    if (!drawDeckBlock(ctx, x, w, p.top, dist)) { ctx.fillStyle = '#6b4a36'; ctx.fillRect(x, vtop, w, 20); }
    drawScaffold(ctx, x, w, p.top + 66, bottom, dist);
  } else if (p.kind === 'truss') {
    drawScaffold(ctx, x, w, vtop, bottom, dist);
    ctx.fillStyle = '#2a2d37'; ctx.fillRect(x, vtop, w, 20);
    ctx.fillStyle = '#a3a9b8'; ctx.fillRect(x, vtop, w, 3);                       // lit top edge
    ctx.fillStyle = '#1a1c23'; ctx.fillRect(x, vtop + 17, w, 3);
    ctx.fillStyle = '#4a4f5e';
    for (let gx = Math.floor((x + dist) / 8) * 8 - dist; gx < x + w; gx += 8) if (gx >= x - 8) ctx.fillRect(Math.max(x, Math.round(gx)), vtop + 6, Math.min(5, x + w - Math.round(gx)), 8);   // grating
    ctx.fillStyle = '#d62828'; ctx.fillRect(x, vtop + 3, 2, 14);
  } else {
    drawScaffold(ctx, x, w, vtop + 50, bottom, dist);
    ctx.save(); ctx.beginPath(); ctx.rect(x, vtop, w, 50); ctx.clip();
    ctx.fillStyle = '#1c1b22'; ctx.fillRect(x, vtop, w, 50);
    ctx.fillStyle = '#3d3c47'; ctx.fillRect(x, vtop, w, 6);                        // the slab you run on
    ctx.fillStyle = '#d62828'; ctx.fillRect(x, vtop, w, 2);
    for (let cx = Math.floor((x + dist) / 26) * 26 - dist; cx < x + w; cx += 26) {   // speaker cabinets below it
      ctx.fillStyle = '#26252e'; ctx.fillRect(Math.round(cx) + 1, vtop + 9, 24, 38);
      ctx.fillStyle = '#0d0c11'; ctx.beginPath(); ctx.arc(Math.round(cx) + 13, vtop + 28, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3a3945'; ctx.beginPath(); ctx.arc(Math.round(cx) + 13, vtop + 28, 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(255,236,210,0.5)'; ctx.fillRect(x, vtop, w, 1);              // a crisp edge so the surface always reads
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x, vtop, 1, bottom - vtop);
}

/** Back to front: wall of amps, lighting truss with swinging beams, nearer amp stacks, haze, floor. */
function drawBackground(ctx: CanvasRenderingContext2D, g: Game, top: number) {
  const t = g.time, d = g.dist;
  ctx.fillStyle = '#0b0b0c'; ctx.fillRect(0, -top, W, H + top);
  if (stageReady()) { drawStage(ctx, d, W, H, top); return; }       // painted stage; the drawn one below is the fallback while it loads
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

interface Pop { x: number; y: number; text: string; life: number }
interface GhostRun { data: GhostData; end: { dist: number; y: number; t: number }; passed: boolean }
interface Scene { fx: Particle[]; pops: Pop[]; shake: number; wasOnGround: boolean; dustT: number; spot: number; trailT?: number; ghost?: GhostRun }

/** The ghost: a see-through copy of a recorded run, with a flag where that run ended. Drawn in the world, under the live runner. */
function drawGhost(ctx: CanvasRenderingContext2D, g: Game, gh: GhostRun) {
  const fx = PLAYER_X + (gh.end.dist - g.dist);
  if (fx > -20 && fx < W + 30) {                                  // the flag, where the ghost's run ended
    const fy = Math.min(gh.end.y, 168);
    ctx.fillStyle = '#e9e6df'; ctx.fillRect(Math.round(fx), fy - 40, 2, 40);
    ctx.fillStyle = '#7fd8ff'; ctx.beginPath(); ctx.moveTo(fx + 2, fy - 40); ctx.lineTo(fx + 20, fy - 34); ctx.lineTo(fx + 2, fy - 28); ctx.closePath(); ctx.fill();
    ctx.font = "8px Anton, Impact, sans-serif"; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(233,248,255,0.95)'; ctx.fillText(`${gh.data.score} m`, fx + 3, fy - 44); ctx.textAlign = 'start';
  }
  const pose = ghostAt(gh.data.samples, g.time);
  if (!pose) return;
  const sheet = SHEETS[gh.data.member];
  ctx.save(); ctx.globalAlpha = 0.4;
  if (sheet) drawSheetFrame(ctx, sheet, pose.air ? sheet.jumpFrame : Math.floor(pose.dist / 7) % sheet.runFrames, PLAYER_X, pose.y + 1, sheet.heightUnits);
  else { ctx.fillStyle = '#7fd8ff'; ctx.fillRect(PLAYER_X - 5, pose.y - 30, 10, 30); }
  ctx.globalAlpha = 0.85; ctx.font = "7px Anton, Impact, sans-serif"; ctx.textAlign = 'center'; ctx.fillStyle = '#bfe8ff'; ctx.fillText(gh.data.name, PLAYER_X, pose.y - 46); ctx.textAlign = 'start';
  ctx.restore();
}

/** A phone held upright gets a narrower, taller view, so the runner and the gear are drawn bigger. */
interface View { w: number; h: number; top: number }
const FULL: View = { w: W, h: H, top: 0 };
const COMPACT: View = { w: 270, h: 256, top: 36 };
const POP_LIFE = 0.9;

function render(ctx: CanvasRenderingContext2D, g: Game, m: Member, s: Scene, top: number) {
  ctx.save();
  if (s.shake > 0) ctx.translate(Math.round((Math.random() - 0.5) * s.shake * 14), Math.round((Math.random() - 0.5) * s.shake * 10));
  ctx.translate(0, top);
  drawBackground(ctx, g, top);
  ctx.translate(0, -Math.round(g.cam * 2) / 2);          // from here on, everything is in the world that the view follows
  for (const p of g.platforms) drawPlatform(ctx, p, g.dist, H + 60);
  for (const d of g.debris) drawDebris(ctx, d);
  for (const b of g.pads) drawPad(ctx, b);
  for (const o of g.obstacles) if (o.x < W + 10) drawObstacle(ctx, o, g.time);
  for (const k of g.pickups) drawPickup(ctx, k, g.time);
  if (s.ghost) drawGhost(ctx, g, s.ghost);

  // Speed streaks once you are fast.
  const fast = (speedFor(g.time) - 200) / 130;
  if (fast > 0 && !g.over) {
    ctx.fillStyle = `rgba(233,230,223,${0.10 * Math.min(fast, 1)})`;
    for (let i = 0; i < 5; i++) { const sx = wrap(i * 83 - g.dist * 1.6, W + 60) - 30; ctx.fillRect(Math.round(sx), 30 + ((i * 37) % (GROUND - 50)), 26, 1); }
  }

  if (!g.over) {
    const floor = floorAt(g);
    if (floor !== null) {                                   // a shadow only where there is something to land on
      const lift = floor - g.y;
      const sw = Math.max(6, 13 - lift / 8); ctx.fillStyle = `rgba(70,32,12,${Math.max(0.12, 0.38 - lift / 260)})`; ctx.beginPath(); ctx.ellipse(PLAYER_X - 2, floor + 2, sw, 2.2, 0, 0, Math.PI * 2); ctx.fill();
    }
    const sheet = SHEETS[m.id];
    const painted = sheet && drawSheetFrame(ctx, sheet, !g.onGround ? sheet.jumpFrame : Math.floor(g.dist / 7) % sheet.runFrames, PLAYER_X, g.y + 1, sheet.heightUnits);
    if (!painted) {
      const pose: Pose = !g.onGround ? 'jump' : RUN_CYCLE[Math.floor(g.dist / 9) % RUN_CYCLE.length];
      drawSide(ctx, m, Math.round(PLAYER_X - (SPRITE_W * PX) / 2), Math.round(g.y - SPRITE_H * PX), PX, pose);
    }
  }
  if (!g.over && g.magnet > 0) {                           // a soft pulsing ring while the magnet pulls
    const pulse = (g.time * 1.6) % 1;
    ctx.strokeStyle = `rgba(255,110,96,${0.35 * (1 - pulse)})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(PLAYER_X, g.y - 17, 14 + pulse * 56, 0, Math.PI * 2); ctx.stroke();
  }
  if (!g.over && (g.shield || g.protect > 0)) {            // the shield bubble; it flickers while you pass through things
    const flick = g.protect > 0 ? 0.45 + 0.4 * Math.sin(g.time * 40) : 1;
    ctx.globalAlpha = Math.max(0.15, flick);
    ctx.fillStyle = 'rgba(127,216,255,0.16)'; ctx.strokeStyle = 'rgba(160,226,255,0.95)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(PLAYER_X - 1, g.y - 21, 15, 27, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  drawParticles(ctx, s.fx);
  // Floating bonus text, e.g. "Close! +5".
  ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.font = "11px Anton, Impact, 'Arial Narrow Bold', sans-serif";
  for (const p of s.pops) {
    ctx.globalAlpha = Math.max(0, 1 - p.life / POP_LIFE);
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(20,10,20,0.85)'; ctx.strokeText(p.text, p.x, p.y);
    ctx.fillStyle = '#ffd23f'; ctx.fillText(p.text, p.x, p.y);
  }
  ctx.globalAlpha = 1; ctx.textAlign = 'start';
  if (s.spot > 0.01) {                                      // the spotlight: the stage goes dark and a cone of light follows you
    ctx.save(); ctx.translate(0, Math.round(g.cam * 2) / 2);           // back to screen coordinates
    const px = PLAYER_X, py = g.y - g.cam - 20;
    const dark = ctx.createRadialGradient(px, py, 24, px, py, 135);
    dark.addColorStop(0, 'rgba(6,4,14,0)'); dark.addColorStop(1, `rgba(6,4,14,${0.66 * s.spot})`);
    ctx.fillStyle = dark; ctx.fillRect(-30, -top - 30, W + 60, H + top + 60);
    const cone = ctx.createLinearGradient(0, -top, 0, py + 22); cone.addColorStop(0, `rgba(255,244,200,${0.04 * s.spot})`); cone.addColorStop(1, `rgba(255,244,200,${0.2 * s.spot})`);
    ctx.fillStyle = cone; ctx.beginPath(); ctx.moveTo(px - 7, -top); ctx.lineTo(px + 7, -top); ctx.lineTo(px + 36, py + 24); ctx.lineTo(px - 36, py + 24); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

const memberName = (id: string) => MEMBERS.find((m) => m.id === id)?.name ?? id;

/** Today's board: rank, nickname, member and score. Nicknames come from the server; nothing here identifies a person. */
function Board({ board, limit = 10 }: { board: GameBoard; limit?: number }) {
  const rows = board.top.slice(0, limit);
  return (
    <section className="w-full max-w-xl" data-testid="game-board" aria-label="Today's Stage Hop board">
      <div className="flex items-baseline justify-between">
        <h2 className="display text-2xl">Today&apos;s board</h2>
        <span className="label">{board.total === 0 ? 'No runs yet' : `${board.total} ${board.total === 1 ? 'runner' : 'runners'}`}</span>
      </div>
      {rows.length === 0 ? <p className="mt-2 text-sm text-bone-dim">Nobody has posted a score today. Be the first.</p> : (
        <ol className="mt-2 divide-y divide-white/10 border border-white/10">
          {rows.map((r) => (
            <li key={r.rank + r.name} className={`flex items-center gap-3 px-3 py-1.5 text-sm ${r.mine ? 'bg-white/10' : ''}`} data-mine={r.mine || undefined}>
              <span className="display w-7 text-xl text-bone-mute">{r.rank}</span>
              <span className="min-w-0 flex-1 truncate">{r.name}{r.mine && <span className="label ml-2 text-blood-bright">You</span>}</span>
              <span className="label hidden sm:inline">{memberName(r.member)}</span>
              <span className="display text-xl">{r.score}<span className="label ml-1">m</span></span>
            </li>
          ))}
        </ol>
      )}
      {board.mine && !rows.some((r) => r.mine) && (
        <p className="mt-2 text-sm text-bone-dim">You: <strong className="text-white">#{board.mine.rank}</strong> · {board.mine.name} · {board.mine.score} m</p>
      )}
      {board.my_name && <p className="mt-2 text-xs text-bone-mute">Your nickname is {board.my_name}. It is picked for you, so nobody needs a name or an account.</p>}
    </section>
  );
}

/** Today's three goals with how far along they are, and the day streak. */
function Goals({ goals, progress, streak }: { goals: Goal[]; progress: Progress; streak: number }) {
  const done = doneCount(progress, goals);
  return (
    <section className="w-full max-w-xl" data-testid="goals" aria-label="Today's goals">
      <div className="flex items-baseline justify-between">
        <h2 className="display text-2xl">Today&apos;s goals</h2>
        <span className="label" data-testid="goals-count">{done} of {goals.length} done{streak > 0 && <> · <span className="text-[#ffd23f]" data-testid="streak">{streak}-day streak</span></>}</span>
      </div>
      <ul className="mt-2 divide-y divide-white/10 border border-white/10">
        {goals.map((g) => {
          const v = Math.min(g.target, valueOf(progress, g)), ok = isDone(progress, g);
          return (
            <li key={g.id} className="px-3 py-2 text-sm" data-done={ok || undefined}>
              <div className="flex items-center justify-between gap-3"><span className={ok ? 'text-[#ffd23f]' : ''}>{ok ? '✓ ' : ''}{g.label}</span><span className="label shrink-0">{v}/{g.target}</span></div>
              <div className="mt-1.5 h-1 bg-white/10"><div className={`h-full ${ok ? 'bg-[#ffd23f]' : 'bg-blood-bright'}`} style={{ width: `${(v / g.target) * 100}%` }} /></div>
            </li>
          );
        })}
      </ul>
      {streak === 0 && <p className="mt-2 text-xs text-bone-mute">Run once a day to build a streak. Goals and the streak are kept in your invisible account, never on your device.</p>}
    </section>
  );
}

/** Run trails: unlocked by lifetime guitar picks. Tap an unlocked one to use it. */
function Trails({ picks, current, onChoose, fresh }: { picks: number; current: string; onChoose: (id: string) => void; fresh: string[] }) {
  const next = nextTrail(picks);
  return (
    <section className="w-full max-w-xl" data-testid="trails" aria-label="Run trails">
      <div className="flex items-baseline justify-between">
        <h2 className="display text-2xl">Run trails</h2>
        <span className="label" data-testid="lifetime-picks">{picks} picks collected</span>
      </div>
      {fresh.length > 0 && <p className="mt-2 text-sm text-[#ffd23f]" role="status" data-testid="unlocked-now">New trail unlocked: {fresh.join(', ')}. Pick it below.</p>}
      <ul className="mt-2 flex flex-wrap gap-2">
        {TRAILS.map((t) => {
          const ok = isUnlocked(t, picks), on = t.id === current;
          return (
            <li key={t.id}>
              <button type="button" disabled={!ok} aria-pressed={on} onClick={() => onChoose(t.id)} data-trail={t.id}
                className={`label flex items-center gap-2 border px-3 py-2 ${on ? 'border-white bg-white/10 text-white' : ok ? 'border-white/25 text-bone hover:border-white/60' : 'border-white/10 text-bone-mute'}`}>
                <span className="flex gap-0.5" aria-hidden>{(t.colors ?? ['#6b6b73', '#4a4a52']).map((c) => <i key={c} className="block h-2.5 w-2.5" style={{ background: ok ? c : '#2c2c31' }} />)}</span>
                {t.name}{!ok && <span className="normal-case tracking-normal"> · {t.need} picks</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {next && <p className="mt-2 text-xs text-bone-mute">{next.left} more {next.left === 1 ? 'pick' : 'picks'} unlocks {next.trail.name}. Picks you collect in any run count. They are kept in your invisible account, never on your device.</p>}
    </section>
  );
}

type RaceKey = 'challenge' | 'mine' | 'leader' | 'off';
/** Choose which ghost to race: a friend's challenge, your best, today's leader, or none. */
function RaceChips({ ghosts, value, onChoose }: { ghosts: { challenge?: GhostData | null; mine?: GhostData | null; leader?: GhostData | null }; value: RaceKey; onChoose: (k: RaceKey) => void }) {
  const opts: { key: RaceKey; label: string }[] = [];
  if (ghosts.challenge) opts.push({ key: 'challenge', label: `${ghosts.challenge.name} · ${ghosts.challenge.score} m` });
  if (ghosts.mine) opts.push({ key: 'mine', label: `Your best · ${ghosts.mine.score} m` });
  if (ghosts.leader && !ghosts.leader.mine && ghosts.leader.name !== ghosts.challenge?.name) opts.push({ key: 'leader', label: `Leader ${ghosts.leader.name} · ${ghosts.leader.score} m` });
  if (opts.length === 0) return null;
  opts.push({ key: 'off', label: 'No ghost' });
  return (
    <section className="w-full max-w-xl" data-testid="race" aria-label="Race a ghost">
      <div className="flex items-baseline justify-between"><h2 className="display text-2xl">Race a ghost</h2><span className="label">See-through replay of a real run</span></div>
      <ul className="mt-2 flex flex-wrap gap-2">
        {opts.map((o) => (
          <li key={o.key}><button type="button" aria-pressed={value === o.key} onClick={() => onChoose(o.key)} data-race={o.key}
            className={`label border px-3 py-2 ${value === o.key ? 'border-white bg-white/10 text-white' : 'border-white/25 text-bone hover:border-white/60'}`}>{o.label}</button></li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-bone-mute">Everyone runs the same stage today, so a ghost shows exactly where it jumped. A flag marks where its run ended: get past it to beat it.</p>
    </section>
  );
}

function ChallengeBanner({ state, ghost }: { state: 'none' | 'loading' | 'ready' | 'gone'; ghost: GhostData | null | undefined }) {
  if (state === 'none') return null;
  return (
    <div className="max-w-xl border border-[#7fd8ff]/40 bg-[#7fd8ff]/[0.06] p-4" data-testid="challenge" role="status">
      {state === 'loading' && <p className="text-sm text-bone-dim">Opening your friend&apos;s challenge…</p>}
      {state === 'ready' && ghost && (<><p className="label text-[#7fd8ff]">Challenge</p><p className="display mt-1 text-2xl">{ghost.mine ? 'This is your own run' : `${ghost.name} challenges you`}</p>
        <p className="mt-1 text-sm text-bone-dim">{ghost.score} m as {memberName(ghost.member)} on today&apos;s stage. Their ghost runs with you: pass the flag to win.</p></>)}
      {state === 'gone' && (<><p className="label text-bone-mute">Challenge</p><p className="mt-1 text-sm text-bone-dim">That challenge has ended. Challenges last for one day, because the stage changes at midnight. Run today&apos;s stage and send your own.</p></>)}
    </div>
  );
}

const CAUSE: Record<string, string> = { hit: 'Hit the gear', wall: 'Ran into a wall', fall: 'Fell in a gap' };

type Phase = 'pick' | 'ready' | 'play' | 'over';
type Rank = { status: 'none' | 'posting' | 'ranked' | 'unranked'; rank?: number };

export default function Play() {
  const auth = useAuth();
  const [phase, setPhase] = useState<Phase>('pick');
  const [member, setMember] = useState<Member>(MEMBERS[0]);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(auth.gameBest ?? 0);
  const [board, setBoard] = useState<GameBoard | null>(null);
  const [boardState, setBoardState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [rank, setRank] = useState<Rank>({ status: 'none' });
  const runP = useRef<Promise<string> | null>(null);   // the server's id for that run, once it has been started
  const [hud, setHud] = useState({ picks: 0, shield: false, magnet: 0, slow: 0 });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const game = useRef<Game>(createGame());
  const scene = useRef<Scene>({ fx: [], pops: [], shake: 0, wasOnGround: true, dustT: 0, spot: 0 });
  const overAt = useRef(0);
  // Daily goals, streak and the sound switch live in the fan's account. savedRef always holds the latest, for the game loop.
  const [saved, setSaved] = useState<Saved | null>(auth.gameSaved ?? null);
  const savedRef = useRef<Saved | null>(saved);
  const [muted, setMutedState] = useState(() => { const m = !!auth.gameSaved?.mute; setMuted(m); return m; });
  const runStats = useRef<RunStats>(emptyRun());
  const announced = useRef<Set<string>>(new Set());
  const combo = useRef({ n: 0, t: -9 });
  useEffect(() => { if (auth.gameSaved && !savedRef.current) { savedRef.current = auth.gameSaved; setSaved(auth.gameSaved); if (auth.gameSaved.mute) { setMuted(true); setMutedState(true); } } }, [auth.gameSaved]);
  useEffect(() => () => stopLoop(), []);
  const day = board?.day ?? '';
  const goals = useMemo(() => (day ? goalsFor(day) : []), [day]);
  const progress = progressFor(saved, day);
  const streak = streakNow(saved?.streak, day);
  const nearTarget = phase === 'over' && board ? nextTarget(board.top, score) : null;
  const persist = (next: Saved) => { savedRef.current = next; setSaved(next); Promise.resolve().then(() => auth.saveGameSaved?.(next)).catch(() => undefined); };
  const merge = (patch: Partial<Saved>) => persist({ progress: progressFor(savedRef.current, day), streak: savedRef.current?.streak ?? null, ...(savedRef.current ?? {}), ...patch });
  const toggleSound = () => { unlock(); const m = !isMuted(); setMuted(m); setMutedState(m); merge({ mute: m }); };
  const lifetime = saved?.picks ?? 0;
  const trail = trailFor(saved?.trail, lifetime);
  const trailRef = useRef(trail); trailRef.current = trail;
  const [unlockedNow, setUnlockedNow] = useState<string[]>([]);
  const [sharing, setSharing] = useState(false);
  const chooseTrail = (id: string) => merge({ trail: id });

  // Every run is today's ranked run, so the game needs today's board first: it also carries the day that seeds the shared stage.
  const loadBoard = useCallback(() => {
    setBoardState('loading');
    return getGameBoard().then((b) => { setBoard(b); setBoardState('ready'); }).catch(() => setBoardState('error'));
  }, []);
  useEffect(() => { void loadBoard(); }, [loadBoard]);

  // Ghosts: today's leader and your own best, plus a friend's run when you came from a challenge link (?c=<run id>).
  // A ghost is a bonus: when it cannot be loaded the game is simply played without one.
  const [search] = useSearchParams();
  const challengeId = useMemo(() => { const c = search.get('c'); return isRunId(c) ? c : null; }, [search]);
  const [ghosts, setGhosts] = useState<{ leader?: GhostData | null; mine?: GhostData | null; challenge?: GhostData | null }>({});
  const [challengeState, setChallengeState] = useState<'none' | 'loading' | 'ready' | 'gone'>(challengeId ? 'loading' : 'none');
  const [race, setRace] = useState<RaceKey | null>(null);                    // null: the default for what is available
  const [raced, setRaced] = useState<GhostData | null>(null);                // the ghost in the run on screen, for the HUD and the end screen
  const rec = useRef(createRecorder());
  const dayKey = board?.day;
  const loadGhosts = useCallback(() => {
    const safe = (f: () => Promise<GhostData | null>) => Promise.resolve().then(f).then((v) => (v && isRecording(v.samples) ? v : null)).catch(() => null);
    return Promise.all([safe(() => getGameGhost('leader')), safe(() => getGameGhost('mine'))]).then(([leader, mine]) => setGhosts((g) => ({ ...g, leader, mine })));
  }, []);
  useEffect(() => { if (dayKey) void loadGhosts(); }, [dayKey, loadGhosts]);
  useEffect(() => {
    if (!dayKey || !challengeId) return;
    let alive = true;
    Promise.resolve().then(() => getGameChallenge(challengeId)).then((v) => (v && isRecording(v.samples) ? v : null)).catch(() => null)
      .then((v) => { if (!alive) return; setGhosts((g) => ({ ...g, challenge: v })); setChallengeState(v ? 'ready' : 'gone'); });
    return () => { alive = false; };
  }, [dayKey, challengeId]);
  const raceKey: RaceKey = race && (race === 'off' || ghosts[race]) ? race : defaultRace(ghosts);
  const chosenGhost = raceKey === 'off' ? null : ghosts[raceKey] ?? null;
  const [runId, setRunId] = useState<string | null>(null);
  useEffect(() => { if (auth.gameBest && auth.gameBest > best) setBest(auth.gameBest); }, [auth.gameBest]); // eslint-disable-line react-hooks/exhaustive-deps

  // The stage is drawn at the screen's real resolution (a whole multiple of the 300x220 world), so painted art stays sharp
  // and the pixel-art scenery keeps hard edges.
  const scale = useRef(3);
  const [px, setPx] = useState(3);
  const [compact, setCompact] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 639px)').matches);
  useEffect(() => {
    const mq = window.matchMedia?.('(max-width: 639px)'); if (!mq) return;
    const on = () => setCompact(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  const view = compact ? COMPACT : FULL;
  const draw = useCallback(() => {
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    ctx.setTransform(scale.current, 0, 0, scale.current, 0, 0); ctx.imageSmoothingEnabled = false;
    render(ctx, game.current, member, scene.current, view.top);
  }, [member, view.top]);
  useEffect(() => {
    if (phase === 'pick') return;
    const c = canvasRef.current; if (!c) return;
    const fit = () => { const s = Math.max(2, Math.min(6, Math.ceil(((c.clientWidth || view.w) * (window.devicePixelRatio || 1)) / view.w))); scale.current = s; setPx(s); };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(fit); ro.observe(c);
    return () => ro.disconnect();
  }, [phase, view.w]);
  useEffect(() => { draw(); }, [px, draw]);
  const resetScene = () => { scene.current = { fx: [], pops: [], shake: 0, wasOnGround: true, dustT: 0, spot: 0 }; };
  const begin = useCallback(() => {
    // A daily run is the same stage for everyone today. The server is told when it starts, so it can check the score when it ends.
    if (!board) return;
    runP.current = null; setRank({ status: 'none' });
    game.current = createDailyGame(board.day);
    const day = board.day;
    runP.current = Promise.resolve().then(() => auth.ensureSession?.()).then(() => startGameRun(member.id, day));
    runP.current.catch(() => undefined);
    setUnlockedNow([]); setSharing(false);
    runStats.current = emptyRun(); announced.current = new Set(); combo.current = { n: 0, t: -9 };
    unlock(); startLoop(() => 1 + Math.min(0.35, (speedFor(game.current.time) - 150) / 500));
    resetScene(); setScore(0); setHud({ picks: 0, shield: false, magnet: 0, slow: 0 }); setPhase('play');
    rec.current = createRecorder(); setRunId(null); setRaced(chosenGhost);
    if (chosenGhost) scene.current.ghost = { data: chosenGhost, end: ghostEnd(chosenGhost.samples), passed: false };
  }, [board, member.id, auth, chosenGhost]); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (m: Member) => { if (!board) return; setMember(m); game.current = createDailyGame(board.day); resetScene(); setScore(0); setHud({ picks: 0, shield: false, magnet: 0, slow: 0 }); setPhase('ready'); };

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
      step(g, dt); record(rec.current, g);
      if (s.ghost && !s.ghost.passed && g.dist > s.ghost.end.dist) { s.ghost.passed = true; s.pops.push({ x: PLAYER_X + 24, y: Math.max(16, g.y - g.cam - 78), text: `Passed ${s.ghost.data.name}!`, life: 0 }); sfx('goal'); navigator.vibrate?.(15); }
      // Dust: a puff on every landing and a trail while running.
      if (g.onGround && !s.wasOnGround) { dust(s.fx, PLAYER_X - 4, g.y, 7); sfx('land'); }
      s.wasOnGround = g.onGround;
      const tr = trailRef.current; if (tr.colors && !g.over) { s.trailT = (s.trailT ?? 0) + dt; while (s.trailT > 0.03) { s.trailT -= 0.03; trailSparks(s.fx, PLAYER_X - 6, g.y, tr.colors); } }
      s.dustT += dt; if (g.onGround && s.dustT > 0.11) { s.dustT = 0; dust(s.fx, PLAYER_X - 8, g.y, 1); }
      for (const e of g.events.splice(0)) {
        const pop = (text: string, y: number) => s.pops.push({ x: PLAYER_X + 30, y: Math.max(16, y), text, life: 0 });
        const rs = runStats.current;
        if (e.kind === 'jump') { dust(s.fx, PLAYER_X - 4, g.y, 4); sfx('jump'); }
        else if (e.kind === 'air') { ring(s.fx, PLAYER_X, g.y - 18); navigator.vibrate?.(8); sfx('air'); }
        else if (e.kind === 'close') { rs.closes++; sfx('close'); pop(`Close! +${CLOSE_BONUS}`, e.y - 54); navigator.vibrate?.(12); }
        else if (e.kind === 'pick') { rs.picks++; combo.current = { n: g.time - combo.current.t < 0.5 ? combo.current.n + 1 : 0, t: g.time }; sfx('pick', combo.current.n); sparkle(s.fx, e.x + 6, e.y, GOLD, 5); }
        else if (e.kind === 'perfect') { rs.perfects++; sfx('perfect'); pop(`Perfect! +${PERFECT_BONUS}`, e.y - 62); sparkle(s.fx, PLAYER_X, g.y - 20, GOLD, 14, 110); navigator.vibrate?.(15); }
        else if (e.kind === 'power') {
          rs.powers++; sfx('power');
          pop(e.power === 'shield' ? 'Shield!' : e.power === 'spot' ? 'Spotlight!' : 'Magnet!', g.y - 56);
          sparkle(s.fx, PLAYER_X, g.y - 20, e.power === 'shield' ? BLUE : e.power === 'spot' ? ['#ffe98a', '#fffbe0'] : ['#ff6e60', '#ffd0ca'], 12, 100); navigator.vibrate?.(10);
        }
        else if (e.kind === 'bounce') { rs.bounces++; sfx('bounce'); ring(s.fx, PLAYER_X, e.y - 6); dust(s.fx, PLAYER_X, e.y, 8); sparkle(s.fx, PLAYER_X, e.y - 10, ['#ff6a5d', '#e9e6df'], 8, 90); s.shake = Math.max(s.shake, 0.3); navigator.vibrate?.(14); }
        else if (e.kind === 'crumble') { sfx('crumble'); dust(s.fx, e.x, e.y, 10); s.shake = Math.max(s.shake, 0.2); }
        else { sfx('saved'); pop('Saved!', g.y - 56); sparkle(s.fx, PLAYER_X, g.y - 20, BLUE, 18, 130); s.shake = Math.max(s.shake, 0.5); navigator.vibrate?.(20); }
      }
      if (goals.length) {
        const before = progressFor(savedRef.current, board?.day ?? ''), after = addRun(before, { ...runStats.current, score: g.score }, 0);
        for (const gl of newlyDone(before, after, goals)) if (!announced.current.has(gl.id)) {
          announced.current.add(gl.id); s.pops.push({ x: PLAYER_X + 10, y: Math.max(16, g.y - g.cam - 70), text: 'Goal done!', life: 0 }); sfx('goal'); navigator.vibrate?.(15);
        }
      }
      for (const p of s.pops) { p.life += dt; p.y -= 18 * dt; }
      s.pops = s.pops.filter((p) => p.life < POP_LIFE);
      updateParticles(s.fx, dt);
      setScore((v) => (v === g.score ? v : g.score));
      const mg = Math.ceil(g.magnet), sl = Math.ceil(g.slow);
      setHud((h) => (h.picks === g.picks && h.shield === g.shield && h.magnet === mg && h.slow === sl ? h : { picks: g.picks, shield: g.shield, magnet: mg, slow: sl }));
      s.spot += ((g.slow > 0 ? 1 : 0) - s.spot) * Math.min(1, dt * 5);
      s.shake = Math.max(0, s.shake - dt * 3.5);
      if (g.over) {
        burst(s.fx, PLAYER_X, Math.min(g.y - 18, g.cam + H - 24)); s.shake = 1;
        overAt.current = now; setPhase('over');
        navigator.vibrate?.(25); stopLoop(); sfx('crash');
        if (g.score > 0 && board) {
          const prev = savedRef.current, before = progressFor(prev, board.day);
          const was = prev?.picks ?? 0, now = was + runStats.current.picks;
          setUnlockedNow(newUnlocks(was, now).map((t) => t.name));
          persist({ ...(prev ?? {}), progress: addRun(before, { ...runStats.current, score: g.score }), streak: bumpStreak(prev?.streak, board.day), mute: isMuted(), picks: now });
        }
        if (runP.current && g.score > 0) {
          setRank({ status: 'posting' });
          const secs = Math.max(0.1, Math.floor(g.time * 100) / 100);
          const ghostData = g.score > (board?.mine?.score ?? 0) ? rec.current.data : undefined;     // only a run that is now the best needs a recording
          runP.current.then((id) => { setRunId(id); return submitGameScore(id, g.score, g.picks, secs, ghostData); })
            .then((b) => { setBoard(b); setRank({ status: 'ranked', rank: b.mine?.rank }); void loadGhosts(); })
            .catch((e: unknown) => { setRank({ status: 'unranked' }); if (String((e as Error)?.message ?? e).includes('WRONG_DAY')) void loadBoard(); });
        }
        if (g.score > best) { setBest(g.score); Promise.resolve().then(() => auth.saveGameBest(g.score)).catch(() => undefined); }
        draw();
        return;
      }
      draw();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, draw, goals]); // eslint-disable-line react-hooks/exhaustive-deps

  // After a trip, keep animating the burst and the shake for a moment.
  useEffect(() => {
    if (phase !== 'over') return;
    let raf = 0; let last = performance.now();
    const tick = (now: number) => {
      const s = scene.current; const dt = Math.min(0.05, (now - last) / 1000); last = now;
      updateParticles(s.fx, dt); s.shake = Math.max(0, s.shake - dt * 3.5);
      for (const p of s.pops) { p.life += dt; p.y -= 18 * dt; }
      s.pops = s.pops.filter((p) => p.life < POP_LIFE);
      draw();
      if (s.fx.length > 0 || s.pops.length > 0 || s.shake > 0) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, draw]);

  // One tap anywhere on the stage jumps. The first tap also starts the run.
  const tap = useCallback(() => {
    unlock();
    if (phase === 'ready') begin();
    if (phase === 'ready' || phase === 'play') jump(game.current);
  }, [phase, begin]);

  useEffect(() => {
    const isJumpKey = (e: KeyboardEvent) => e.key === ' ' || e.key === 'ArrowUp' || e.key.toLowerCase() === 'w';
    const onKey = (e: KeyboardEvent) => {
      if (phase === 'pick' || e.metaKey || e.ctrlKey || e.altKey) return;       // only while a game is on screen, and never steal shortcuts
      // These keys scroll the page. Stop that for every press, including the repeats sent while a key is held for a high jump.
      if (isJumpKey(e) || e.key === 'ArrowDown') e.preventDefault();
      if (e.repeat) return;
      if (isJumpKey(e)) {
        if (phase === 'over') { if (performance.now() - overAt.current > 400) begin(); } else tap();
      } else if (e.key === 'Enter' && phase === 'over' && performance.now() - overAt.current > 400) { e.preventDefault(); begin(); }
    };
    const onKeyUp = (e: KeyboardEvent) => { if (isJumpKey(e)) release(game.current); };
    // Letting go anywhere ends the hold, even if a finger slides off the stage.
    const onUp = () => release(game.current);
    window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onUp); window.addEventListener('blur', onUp);
    return () => {
      window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp); window.removeEventListener('blur', onUp);
    };
  }, [tap, phase, begin]);

  const facts: RunFacts = {
    day, score, memberId: member.id, memberName: member.name, picks: hud.picks, rank: rank.rank, runners: board?.total,
    goalsDone: doneCount(progress, goals), goalsTotal: goals.length, streak, cause: game.current.cause ?? 'hit',
  };
  const link = rank.status === 'ranked' && runId ? playUrl(runId) : playUrl();      // a ranked run's link carries the run, so friends can race it
  const runCard: CardSource = {
    eyebrow: 'Stage Hop', title: 'Share this run', text: runShareText(facts, link !== playUrl()), url: link, fileName: runFileName(facts),
    alt: `Run card: ${runShareText(facts, link !== playUrl())}`, render: () => renderRunPng(facts, playUrl()),
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:py-10">
      {phase === 'pick' ? (
        <>
          <p className="label text-blood-bright">Mini game · one tap</p>
          <h1 className="display mt-2 text-5xl sm:text-7xl">Stage Hop</h1>
          <p className="mt-3 max-w-xl text-bone-dim">Pick a member and run the rooftops of the stage. Tap anywhere to jump over the gear, across the gaps and up onto higher platforms. Bounce off pads, hop across loose planks. How far can you get today?</p>
        </>
      ) : <h1 className="display text-4xl sm:text-5xl">Stage Hop</h1>}

      {phase === 'pick' ? (
        <div className="mt-8" data-testid="member-picker">
          {boardState === 'loading' && <p className="text-bone-dim" role="status">Loading today&apos;s stage…</p>}
          {boardState === 'error' && (
            <div className="max-w-xl border border-white/10 bg-white/[0.02] p-4" role="alert">
              <p className="display text-2xl">Today&apos;s run is not available right now</p>
              <p className="mt-2 text-sm text-bone-dim">Every run is today&apos;s ranked run, so Stage Hop needs a connection to today&apos;s board. Check your connection and try again.</p>
              <button type="button" onClick={() => void loadBoard()} className="btn-red mt-4 px-5 py-3">Try again</button>
            </div>
          )}
          {board && <div className="mb-6 max-w-xl"><p className="label text-[#ffd23f]">Today&apos;s run</p><p className="mt-1 text-sm text-bone-dim">Everyone runs the same stage today. Your best score goes on today&apos;s board.</p></div>}
          {board && <><p className="label">Choose your member</p>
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
          <div className="mt-8 flex flex-col gap-8"><ChallengeBanner state={challengeState} ghost={ghosts.challenge} /><RaceChips ghosts={ghosts} value={raceKey} onChoose={setRace} /><Goals goals={goals} progress={progress} streak={streak} /><Trails picks={lifetime} current={trail.id} onChoose={chooseTrail} fresh={unlockedNow} /><Board board={board} limit={10} /></div></>}
        </div>
      ) : (
        <div className="mt-4 flex flex-col items-center gap-4" data-testid="stage">
          <div className="relative -mx-4 w-[calc(100%+2rem)] max-w-none select-none border-y border-white/15 sm:mx-0 sm:w-full sm:max-w-xl sm:border" style={{ touchAction: 'none', aspectRatio: `${view.w} / ${view.h}` }}
            onPointerDown={(e) => { e.preventDefault(); tap(); }}>
            <canvas ref={canvasRef} width={view.w * px} height={view.h * px} className="block h-full w-full" role="img" aria-label={`Stage Hop as ${member.name}`} />
            <div className="pointer-events-none absolute left-3 top-3 flex items-baseline gap-2" style={{ textShadow: '0 2px 0 rgba(20,10,20,0.75), 0 0 10px rgba(20,10,20,0.5)' }} aria-live="polite">
              <span className="display text-4xl sm:text-5xl" data-testid="score">{score}</span><span className="label">m</span>
            </div>
            {phase === 'play' && raced && <p className="pointer-events-none absolute left-3 top-[3.4rem] label text-[#bfe8ff] sm:top-[4rem]" style={{ textShadow: '0 1px 0 #000, 0 0 6px #000' }} data-testid="vs">vs {raced.name} · {raced.score} m</p>}
            {phase !== 'over' && <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={toggleSound} aria-pressed={!muted} data-testid="sound"
              className="label absolute left-1/2 top-3 -translate-x-1/2 border border-white/20 bg-black/50 px-2 py-1 text-bone hover:text-white">Sound {muted ? 'off' : 'on'}</button>}
            {phase !== 'ready' && (
              <div className="pointer-events-none absolute right-3 top-3 flex flex-col items-end gap-1" style={{ textShadow: '0 2px 0 rgba(20,10,20,0.75), 0 0 10px rgba(20,10,20,0.5)' }} data-testid="hud">
                <span className="flex items-center gap-1.5">
                  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden><path d="M8 15C3 11 2 5 8 1c6 4 5 10 0 14z" fill="#ffd23f" stroke="#a56d00" strokeWidth="1" /></svg>
                  <span className="display text-2xl sm:text-3xl" data-testid="picks" aria-label="Guitar picks collected">{hud.picks}</span>
                </span>
                {hud.shield && <span className="label text-[#7fd8ff]" data-testid="hud-shield">Shield</span>}
                {hud.magnet > 0 && <span className="label text-[#ff8a7a]" data-testid="hud-magnet">Magnet {hud.magnet}s</span>}
                {hud.slow > 0 && <span className="label text-[#ffe98a]" data-testid="hud-slow">Spotlight {hud.slow}s</span>}
              </div>
            )}
            {phase === 'ready' && (
              <div className="pointer-events-none absolute inset-x-0 bottom-3 text-center" style={{ textShadow: '0 1px 0 rgba(0,0,0,0.9), 0 0 8px rgba(0,0,0,0.8)' }}>
                <p className="display animate-pulse text-2xl text-white">Tap to run and jump</p>
                <p className="label mt-1 text-bone">Hold to jump higher · tap again in the air to jump twice</p>
                <p className="label mt-1 text-[#ffd23f]" data-testid="daily-note">Today&apos;s run · same stage for everyone</p>
              </div>
            )}
            {phase === 'play' && score < 25 && <p className="pointer-events-none absolute inset-x-0 bottom-3 text-center label whitespace-nowrap text-white" style={{ textShadow: '0 1px 0 #000, 0 0 6px #000, 0 0 12px #000' }}>Hold = higher · air tap = 2nd jump</p>}
            {phase === 'over' && (
              <div className="absolute inset-0 grid place-items-center bg-black/60 p-3 text-center" onPointerDown={(e) => e.stopPropagation()} data-testid="game-over">
                <div className="w-full max-w-[14rem]">
                  <p className="label text-blood-bright" data-testid="cause">{CAUSE[game.current.cause ?? 'hit']}</p>
                  <p className="display mt-1 text-5xl sm:text-6xl">{score}<span className="label ml-2">m</span></p>
                  <p className="label mt-1" data-testid="best-line">{score > 0 && score >= best ? 'New best!' : `${best - score} m short of your best (${best})`}</p>
                  {raced && <p className="label mt-1 text-[#7fd8ff]" data-testid="ghost-result">{score > raced.score ? `Beat ${raced.name} by ${score - raced.score} m` : score === raced.score ? `Tied with ${raced.name}` : `${raced.score - score} m behind ${raced.name}`}</p>}
                  {nearTarget && <p className="label mt-1 text-white" data-testid="next-rank">{nearTarget.gap} m to pass #{nearTarget.rank}</p>}
                  <p className="label mt-1 text-[#ffd23f]">{hud.picks} {hud.picks === 1 ? 'pick' : 'picks'}</p>
                  {rank.status === 'posting' && <p className="label mt-1" data-testid="rank">Posting to today&apos;s board…</p>}
                  {rank.status === 'ranked' && <p className="label mt-1 text-white" data-testid="rank">{rank.rank ? `You are #${rank.rank} today` : 'On today\'s board'}</p>}
                  {rank.status === 'unranked' && <p className="label mt-1" data-testid="rank">Not posted to the board</p>}
                  <button type="button" autoFocus onClick={begin} className="btn-red mt-4 w-full">Again</button>
                  <div className="mt-2 flex gap-2">
                    <button type="button" onClick={() => setSharing(true)} className="btn-ghost flex-1 whitespace-nowrap px-2" data-testid="share-run">Share</button>
                    <button type="button" onClick={() => setPhase('pick')} className="btn-ghost flex-1 whitespace-nowrap px-2">Change</button>
                  </div>
                </div>
              </div>
            )}
          </div>
          {board && (phase === 'ready' || phase === 'over') && <ChallengeBanner state={challengeState} ghost={ghosts.challenge} />}
          {board && (phase === 'ready' || phase === 'over') && <RaceChips ghosts={ghosts} value={raceKey} onChoose={setRace} />}
          {board && (phase === 'ready' || phase === 'over') && <Goals goals={goals} progress={progress} streak={streak} />}
          {board && (phase === 'ready' || phase === 'over') && <Trails picks={lifetime} current={trail.id} onChoose={chooseTrail} fresh={unlockedNow} />}
          {board && (phase === 'ready' || phase === 'over') && <Board board={board} limit={5} />}
          <p className="flex items-center gap-3 text-sm text-bone-dim"><Sprite member={member} size={2} /><span><strong className="text-white">{member.name}</strong> · best {best} m</span></p>
          <p className="max-w-md text-center text-xs text-bone-mute">Tap anywhere on the stage (or press space) to jump. Tap quickly for a hop, hold for a high jump, and tap again in the air for a second jump. Skim close over the gear for bonus metres, and follow the arcs of guitar picks: a whole arc is a Perfect. Bounce pads throw you high, so ride one and grab the arc above it. Loose planks in a wide gap fall soon after you land, so keep moving. A shield takes one hit, a magnet pulls picks in and the spotlight slows the stage for a few seconds. Everyone runs and jumps the same, so pick whoever you like.</p>
        </div>
      )}
      {phase === 'over' && <ShareCardDialog open={sharing} onClose={() => setSharing(false)} card={runCard} note="The picture is drawn on your device and never uploaded. It shows your runner, score and rank, nothing about you." />}
    </main>
  );
}
