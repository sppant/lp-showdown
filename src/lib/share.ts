// Sharing a finished matchup: the words for a post, the link that opens X's composer, and a 1200x675 result card drawn with the
// canvas (no server, nothing uploaded). The card shows the two song titles with their albums, the final percentages, who advanced
// and who went out, the branding and the link to the next battle. It never uses album art or any official artwork.
import { splitPercent } from './percent';
import type { MatchupView, Song } from './types';

export const CARD_W = 1200;
export const CARD_H = 675;

export interface ResultFacts {
  day: number; stage: string; tiebreak: boolean;
  a: Song; b: Song; aWon: boolean;
  pctA: number; pctB: number; hasVotes: boolean; total: number;
}

/** What a finished matchup says, or null while it is still open (there is nothing to share before the result is public). */
export function resultFacts(m: MatchupView | null | undefined): ResultFacts | null {
  if (!m || m.status !== 'finalized' || !m.winner_song_id) return null;
  const s = splitPercent(m.results?.votes_a ?? 0, m.results?.votes_b ?? 0);
  return {
    day: m.day_number, stage: m.stage, tiebreak: m.decided_by_tiebreak,
    a: m.song_a, b: m.song_b, aWon: m.winner_song_id === m.song_a.id,
    pctA: s.a, pctB: s.b, hasVotes: s.hasVotes, total: s.total,
  };
}
const winnerOf = (f: ResultFacts) => (f.aWon ? f.a : f.b);
const loserOf = (f: ResultFacts) => (f.aWon ? f.b : f.a);

/** The link to the site (the next battle is always on the home page), with a trailing slash. */
export function siteUrl(): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
  return `${window.location.origin}${base}`;
}
/** The link without the protocol, for printing on the card. */
export const shortUrl = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');

const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

/** The post text. The link is added separately by X (it counts as 23 characters), so this stays well under the limit. */
export function shareText(f: ResultFacts): string {
  const w = clip(winnerOf(f).title, 48), l = clip(loserOf(f).title, 48);
  const wp = f.aWon ? f.pctA : f.pctB, lp = f.aWon ? f.pctB : f.pctA;
  const score = f.hasVotes ? ` (${wp}%–${lp}%)` : '';
  return `Day ${f.day} of LP Showdown: “${w}” advances over “${l}”${score}${f.tiebreak ? ' on a tiebreak' : ''}. Who wins the next battle? Vote:`;
}

/** The address that opens X's composer with the text and link filled in. (X's web composer cannot attach a picture for us.) */
export function xIntentUrl(text: string, url: string): string {
  const q = new URLSearchParams({ text, url, hashtags: 'LPShowdown,LinkinPark' });
  return `https://x.com/intent/post?${q.toString().replace(/\+/g, '%20')}`;
}

export const cardFileName = (f: ResultFacts) => `lp-showdown-day-${f.day}.png`;

// --- the card -------------------------------------------------------------------------------------------------------------

const RED = '#e1251b', BONE = '#f4f1ec', MUTE = '#a9a6a1';
const DISPLAY = "Anton, Impact, 'Arial Narrow Bold', sans-serif";
const MONO = "'JetBrains Mono', ui-monospace, Menlo, monospace";

type Ctx = CanvasRenderingContext2D;

/** Breaks text into at most `maxLines` lines that each fit `width`; the last line gets an ellipsis if there is more. */
export function wrapLines(ctx: Pick<Ctx, 'measureText'>, text: string, width: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (let i = 0; i < words.length; i++) {
    const trial = cur ? `${cur} ${words[i]}` : words[i];
    if (ctx.measureText(trial).width <= width || !cur) cur = trial;
    else { lines.push(cur); cur = words[i]; if (lines.length === maxLines - 1) { cur = words.slice(i).join(' '); break; } }
  }
  if (cur) lines.push(cur);
  const last = lines.length - 1;
  while (last >= 0 && ctx.measureText(lines[last]).width > width && lines[last].length > 1) lines[last] = `${lines[last].slice(0, -2).trimEnd()}…`;
  return lines.slice(0, maxLines);
}

function pill(ctx: Ctx, text: string, x: number, y: number, fill: string, color: string) {
  ctx.font = `700 20px ${MONO}`;
  const w = ctx.measureText(text).width + 28;
  ctx.fillStyle = fill; ctx.fillRect(x, y, w, 36);
  ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(text, x + 14, y + 19);
  ctx.textBaseline = 'alphabetic';
}

function panel(ctx: Ctx, f: ResultFacts, song: Song, pct: number, won: boolean, x: number) {
  const y = 126, w = 504, h = 350;
  ctx.fillStyle = won ? '#1c1110' : '#121214'; ctx.fillRect(x, y, w, h);
  ctx.lineWidth = won ? 5 : 2; ctx.strokeStyle = won ? RED : '#2c2c31'; ctx.strokeRect(x + ctx.lineWidth / 2, y + ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth);
  pill(ctx, won ? 'ADVANCES' : 'ELIMINATED', x + 28, y + 26, won ? RED : '#2c2c31', won ? '#ffffff' : MUTE);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = won ? '#ffffff' : '#8d8a86'; ctx.font = `150px ${DISPLAY}`;
  ctx.fillText(f.hasVotes ? `${pct}%` : '–', x + 24, y + 212);
  let size = 46, lines: string[] = [];
  for (; size >= 32; size -= 4) { ctx.font = `${size}px ${DISPLAY}`; lines = wrapLines(ctx, song.title.toUpperCase(), w - 56, 2); if (lines.length < 2 || ctx.measureText(lines[1]).width <= w - 56) break; }
  ctx.fillStyle = won ? '#ffffff' : '#b8b5b0'; ctx.font = `${size}px ${DISPLAY}`;
  lines.forEach((ln, i) => ctx.fillText(ln, x + 28, y + 262 + i * (size + 4)));
  ctx.fillStyle = MUTE; ctx.font = `20px ${MONO}`;
  ctx.fillText(clip(`${song.album} · ${song.release_year}`, 40), x + 28, y + h - 24);
}

/** Draws the card onto a CARD_W x CARD_H canvas context. */
export function drawResultCard(ctx: Ctx, f: ResultFacts, url: string) {
  ctx.save();
  ctx.fillStyle = '#0b0b0c'; ctx.fillRect(0, 0, CARD_W, CARD_H);
  const glow = ctx.createRadialGradient(CARD_W / 2, -80, 40, CARD_W / 2, -80, 760);
  glow.addColorStop(0, 'rgba(225,37,27,0.35)'); glow.addColorStop(1, 'rgba(225,37,27,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, CARD_W, CARD_H);

  // branding and the matchup's place in the tournament
  ctx.fillStyle = RED; ctx.fillRect(56, 38, 52, 52);
  ctx.fillStyle = '#ffffff'; ctx.font = `34px ${DISPLAY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('LP', 82, 66);
  ctx.textAlign = 'left'; ctx.fillStyle = BONE; ctx.font = `46px ${DISPLAY}`; ctx.fillText('SHOWDOWN', 122, 66);
  ctx.textAlign = 'right'; ctx.fillStyle = MUTE; ctx.font = `22px ${MONO}`; ctx.fillText(`DAY ${f.day} · ${f.stage.toUpperCase()}`, CARD_W - 56, 66);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';

  // the two songs
  panel(ctx, f, f.a, f.pctA, f.aWon, 56);
  panel(ctx, f, f.b, f.pctB, !f.aWon, CARD_W - 56 - 504);
  ctx.fillStyle = '#0b0b0c'; ctx.beginPath(); ctx.arc(CARD_W / 2, 301, 34, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#2c2c31'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = BONE; ctx.font = `34px ${DISPLAY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('VS', CARD_W / 2, 303);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';

  // the split of the vote
  const barX = 56, barW = CARD_W - 112, barY = 500;
  ctx.fillStyle = '#222226'; ctx.fillRect(barX, barY, barW, 16);
  if (f.hasVotes) {
    const aw = Math.round((barW * f.pctA) / 100);
    ctx.fillStyle = f.aWon ? RED : '#5a5a60'; ctx.fillRect(barX, barY, aw, 16);
    ctx.fillStyle = f.aWon ? '#5a5a60' : RED; ctx.fillRect(barX + aw, barY, barW - aw, 16);
  }
  ctx.fillStyle = MUTE; ctx.font = `20px ${MONO}`;
  ctx.fillText(f.hasVotes ? `${f.total.toLocaleString('en-US')} ${f.total === 1 ? 'vote' : 'votes'}` : 'No votes were cast', barX, 552);
  if (f.tiebreak) { ctx.textAlign = 'right'; ctx.fillText('Decided by the tiebreak', barX + barW, 552); ctx.textAlign = 'left'; }

  // the invitation to the next battle
  ctx.fillStyle = '#2c2c31'; ctx.fillRect(56, 580, CARD_W - 112, 2);
  ctx.fillStyle = '#ffffff'; ctx.font = `48px ${DISPLAY}`; ctx.fillText('VOTE IN THE NEXT BATTLE', 56, 636);
  ctx.textAlign = 'right'; ctx.fillStyle = RED; ctx.font = `700 30px ${MONO}`; ctx.fillText(shortUrl(url), CARD_W - 56, 634);
  ctx.textAlign = 'left'; ctx.fillStyle = '#6f6c68'; ctx.font = `14px ${MONO}`; ctx.fillText('FAN-MADE · UNOFFICIAL · NOT AFFILIATED WITH LINKIN PARK', 56, 662);
  ctx.restore();
}

/** Draws the card into a real canvas and returns it as a PNG. Waits for the site's fonts so the card matches the page. */
export async function renderResultPng(f: ResultFacts, url: string): Promise<Blob> {
  try { await Promise.all([document.fonts?.load(`60px Anton`), document.fonts?.load(`700 20px 'JetBrains Mono'`)]); } catch { /* fall back to system fonts */ }
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W; canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('NO_CANVAS');
  drawResultCard(ctx, f, url);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('NO_IMAGE'))), 'image/png'));
}
