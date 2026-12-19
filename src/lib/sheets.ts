import emilyUrl from '@/assets/runner/emily.png';
import bradUrl from '@/assets/runner/brad.png';
import colinUrl from '@/assets/runner/colin.png';
import daveUrl from '@/assets/runner/dave.png';
import joeUrl from '@/assets/runner/joe.png';
import mikeUrl from '@/assets/runner/mike.png';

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
export function stageReady(): boolean { return !!(layer(skyUrl) && layer(midUrl) && layer(deckUrl)); }

export const DECK_TOP = 144;      // world y where the deck's lit top begins; the runner stands a little below it

export function drawStage(ctx: CanvasRenderingContext2D, dist: number, worldW: number, worldH = 220) {
  const sky = layer(skyUrl), mid = layer(midUrl), deck = layer(deckUrl);
  if (!sky || !mid || !deck) return;
  // Each layer is mirrored end to end so it loops without a seam; nearer layers move faster.
  const tile = (img: HTMLImageElement, dy: number, dh: number, offset: number) => {
    const dw = Math.ceil((img.naturalWidth / img.naturalHeight) * dh), period = dw * 2, start = -(((offset % period) + period) % period);
    for (let i = 0; start + i * dw < worldW + 1; i++) {
      const x = Math.floor(start + i * dw);
      if (i % 2 === 0) ctx.drawImage(img, x, dy, dw + 1, dh);
      else { ctx.save(); ctx.translate(x + dw + 1, 0); ctx.scale(-1, 1); ctx.drawImage(img, 0, dy, dw + 1, dh); ctx.restore(); }
    }
  };
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  tile(sky, 0, worldH, dist * 0.04);
  tile(mid, 52, 100, dist * 0.3);
  const mist = ctx.createLinearGradient(0, 100, 0, DECK_TOP + 6);               // the structures melt into mist at their base
  mist.addColorStop(0, 'rgba(255,226,205,0)'); mist.addColorStop(1, 'rgba(255,222,200,0.62)');
  ctx.fillStyle = mist; ctx.fillRect(0, 100, worldW, DECK_TOP + 6 - 100);
  tile(deck, DECK_TOP, worldH - DECK_TOP, dist * 0.9);
  ctx.imageSmoothingEnabled = false;
}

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
  ctx.drawImage(obstacleImg, r[0], r[1], r[2], r[3], Math.round(x), Math.round(y), w, h);
  ctx.restore();
  return true;
}
