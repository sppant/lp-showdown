import { snap } from '@/lib/snap';
import emilyUrl from '@/assets/runner/emily.png';
import bradUrl from '@/assets/runner/brad.png';
import colinUrl from '@/assets/runner/colin.png';
import daveUrl from '@/assets/runner/dave.png';
import joeUrl from '@/assets/runner/joe.png';
import mikeUrl from '@/assets/runner/mike.png';
import slidesUrl from '@/assets/runner/slides.png';

/** Painted run-cycle strips. Members without one are drawn by code in sprites.ts. */
export interface Sheet { url: string; cellW: number; cellH: number; runFrames: number; jumpFrame: number; heightUnits: number }

export const SHEETS: Record<string, Sheet> = {
  emily: { url: emilyUrl, cellW: 110, cellH: 168, runFrames: 6, jumpFrame: 6, heightUnits: 46 },
  brad: { url: bradUrl, cellW: 110, cellH: 168, runFrames: 6, jumpFrame: 6, heightUnits: 46 },
  colin: { url: colinUrl, cellW: 110, cellH: 168, runFrames: 6, jumpFrame: 6, heightUnits: 46 },
  dave: { url: daveUrl, cellW: 110, cellH: 168, runFrames: 6, jumpFrame: 6, heightUnits: 46 },
  joe: { url: joeUrl, cellW: 110, cellH: 168, runFrames: 6, jumpFrame: 6, heightUnits: 46 },
  mike: { url: mikeUrl, cellW: 110, cellH: 168, runFrames: 6, jumpFrame: 6, heightUnits: 46 },
};

const cache = new Map<string, HTMLImageElement>();
/** Returns the loaded image, or null while it loads (or where images do not load, e.g. tests). */
export function sheetImage(sheet: Sheet): HTMLImageElement | null {
  let img = cache.get(sheet.url);
  if (!img) {
    if (typeof Image === 'undefined') return null;
    img = new Image(); img.src = sheet.url; cache.set(sheet.url, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

/** The same frame, squashed, leaned or spun about its feet or body (see pose.ts), with a warm pool of light on the deck beneath it. */
export function drawRunner(ctx: CanvasRenderingContext2D, sheet: Sheet, frame: number, x: number, feetY: number, dh: number,
  xf: { sx: number; sy: number; lean: number; flip: number }, alpha = 1, over?: { frame: number; w: number }) {
  const img = sheetImage(sheet); if (!img) return false;
  const dw = (sheet.cellW / sheet.cellH) * dh;
  ctx.save();
  ctx.translate(x, feetY); ctx.rotate(xf.lean); ctx.scale(xf.sx, xf.sy);
  if (xf.flip) { ctx.translate(0, -dh * 0.45); ctx.rotate(xf.flip); ctx.translate(0, dh * 0.45); }
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  const cell = (f: number, a: number) => { ctx.globalAlpha = a; ctx.drawImage(img, f * sheet.cellW, 0, sheet.cellW, sheet.cellH, -dw / 2, -dh, dw, dh); };
  if (over && over.w > 0.01) { cell(frame, alpha * (1 - over.w)); cell(over.frame, alpha * over.w); }   // a short cross-fade between two poses, instead of a pop
  else cell(frame, alpha);
  ctx.restore(); ctx.imageSmoothingEnabled = false;
  return true;
}

/**
 * The slide: one baked pose per member (their run frame, laid back with the legs out front), in a strip of equal cells with the figure
 * resting on the bottom edge. Drawn at the same scale as the run frames, a little flatter, so it fits under hanging hazards.
 */
const SLIDE_ORDER = ['mike', 'brad', 'joe', 'dave', 'emily', 'colin'];
const SLIDE_CELL = { w: 172, h: 108 };
export const SLIDE_SQUASH = 0.82;
export function drawSlide(ctx: CanvasRenderingContext2D, sheet: Sheet, id: string, x: number, feetY: number, alpha = 1) {
  const img = layer(slidesUrl), i = SLIDE_ORDER.indexOf(id); if (!img || i < 0) return false;
  const k = sheet.heightUnits / sheet.cellH, dw = SLIDE_CELL.w * k, dh = SLIDE_CELL.h * k * SLIDE_SQUASH;
  ctx.save(); ctx.globalAlpha = alpha; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, i * SLIDE_CELL.w, 0, SLIDE_CELL.w, SLIDE_CELL.h, x - dw / 2 + 2, feetY + 1 - dh, dw, dh);
  ctx.restore(); ctx.imageSmoothingEnabled = false;
  return true;
}

export function drawSheetFrame(ctx: CanvasRenderingContext2D, sheet: Sheet, frame: number, dx: number, dyBottom: number, dh: number) {
  const img = sheetImage(sheet); if (!img) return false;
  const dw = (sheet.cellW / sheet.cellH) * dh;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, frame * sheet.cellW, 0, sheet.cellW, sheet.cellH, Math.round(dx - dw / 2), Math.round(dyBottom - dh), Math.round(dw), Math.round(dh));
  ctx.imageSmoothingEnabled = false;
  return true;
}

import skyUrl from '@/assets/runner/sky.jpg';
import midUrl from '@/assets/runner/mid.png';
import deckUrl from '@/assets/runner/deck.png';
import obstaclesUrl from '@/assets/runner/obstacles.png';

/** The painted environment, in layers like a polished runner: sky and far haze, festival structures, then the deck. */
const layerCache = new Map<string, HTMLImageElement>();
function layer(url: string): HTMLImageElement | null {
  let img = layerCache.get(url);
  if (!img) { if (typeof Image === 'undefined') return null; img = new Image(); img.src = url; layerCache.set(url, img); }
  return img.complete && img.naturalWidth > 0 ? img : null;
}
export function stageReady(): boolean { layer(slidesUrl); return !!(layer(skyUrl) && layer(midUrl) && layer(deckUrl)); }

export const DECK_TOP = 144;      // world y where the deck's lit top begins; the runner stands a little below it

export function drawStage(ctx: CanvasRenderingContext2D, dist: number, worldW: number, worldH = 220, top = 0) {
  const sky = layer(skyUrl), mid = layer(midUrl), deck = layer(deckUrl);
  if (!sky || !mid || !deck) return;
  // Each layer is mirrored end to end so it loops without a seam; nearer layers move faster.
  const tile = (img: HTMLImageElement, dy: number, dh: number, offset: number) => {
    const dw = Math.ceil((img.naturalWidth / img.naturalHeight) * dh), period = dw * 2, start = -(((offset % period) + period) % period);
    for (let i = 0; start + i * dw < worldW + 1; i++) {
      const x = start + i * dw;                      // a fractional position: the far layers drift a fraction of a pixel a frame, so snapping them to whole units would make them step
      if (i % 2 === 0) ctx.drawImage(img, x, dy, dw + 1.5, dh);
      else { ctx.save(); ctx.translate(x + dw + 1.5, 0); ctx.scale(-1, 1); ctx.drawImage(img, 0, dy, dw + 1.5, dh); ctx.restore(); }
    }
  };
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  tile(sky, -top, worldH + top, dist * 0.04);      // extra sky above the stage on tall phone screens
  tile(mid, 52, 100, dist * 0.3);
  const mist = ctx.createLinearGradient(0, 100, 0, DECK_TOP + 6);               // the structures melt into mist at their base
  mist.addColorStop(0, 'rgba(255,226,205,0)'); mist.addColorStop(1, 'rgba(255,222,200,0.62)');
  ctx.fillStyle = mist; ctx.fillRect(0, 100, worldW, DECK_TOP + 6 - 100);
  ctx.imageSmoothingEnabled = false;
  // Below the platforms is the dark space under the stage, so a gap looks like a drop.
  const y0 = DECK_TOP - 28, pit = ctx.createLinearGradient(0, y0, 0, worldH + 40);
  pit.addColorStop(0, 'rgba(22,10,16,0)'); pit.addColorStop(0.2, 'rgba(22,10,16,0.5)'); pit.addColorStop(0.42, 'rgba(14,7,12,0.93)'); pit.addColorStop(1, 'rgba(8,4,8,1)');
  ctx.fillStyle = pit; ctx.fillRect(0, y0, worldW, worldH + 80 - y0);
}

/** Painted deck for one platform, anchored to the platform so its texture moves with it. `top` is the surface the runner stands on. */
export function drawDeckBlock(ctx: CanvasRenderingContext2D, x: number, w: number, top: number, dist: number): boolean {
  const deck = layer(deckUrl); if (!deck) return false;
  const dy = top - (GROUND_REF - DECK_TOP), dh = 76, dw = Math.ceil((deck.naturalWidth / deck.naturalHeight) * dh);
  ctx.save();
  ctx.beginPath(); ctx.rect(snap(x), dy, snap(w), dh); ctx.clip();
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  const u0 = Math.floor((x + dist) / dw), u1 = Math.ceil((x + w + dist) / dw);
  for (let i = u0; i <= u1; i++) {
    const sx = snap(i * dw - dist);
    if (((i % 2) + 2) % 2 === 0) ctx.drawImage(deck, sx, dy, dw + 1, dh);
    else { ctx.save(); ctx.translate(sx + dw + 1, 0); ctx.scale(-1, 1); ctx.drawImage(deck, 0, dy, dw + 1, dh); ctx.restore(); }
  }
  ctx.restore();
  return true;
}
const GROUND_REF = 154;      // where the runner's feet sit when the deck art's top is at DECK_TOP

/** Painted hazards: one strip, [x, y, w, h] of each in image pixels. They are drawn at the hitbox size. */
const OBSTACLES: Record<string, [number, number, number, number]> = {
  amp: [0, 144, 160, 208], amps: [160, 144, 272, 208], monitor: [432, 208, 240, 144], stack: [672, 0, 160, 352], cable: [832, 248, 192, 104],
};
let obstacleImg: HTMLImageElement | null = null;
export function drawObstacleArt(ctx: CanvasRenderingContext2D, kind: string, x: number, y: number, w: number, h: number): boolean {
  const r = OBSTACLES[kind]; if (!r) return false;
  if (!obstacleImg) { if (typeof Image === 'undefined') return false; obstacleImg = new Image(); obstacleImg.src = obstaclesUrl; }
  if (!obstacleImg.complete || obstacleImg.naturalWidth === 0) return false;
  ctx.save();
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.shadowColor = 'rgba(40,16,16,0.55)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;      // a soft dark edge so hazards stand out from the bright scenery
  ctx.drawImage(obstacleImg, r[0], r[1], r[2], r[3], snap(x), snap(y), w, h);
  ctx.restore();
  return true;
}
