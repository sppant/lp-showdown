// Sharing a Stage Hop run: the words for a post and a 1200x675 card drawn with the canvas (no server, nothing uploaded).
// It shows the runner, the score, today's rank, picks, goals and streak, the branding and the link to play today's stage.
import { SHEETS, drawSheetFrame, sheetImage } from './sheets';
import { shortUrl, siteUrl } from './share';

export const RUN_CARD_W = 1200;
export const RUN_CARD_H = 675;

export interface RunFacts {
  day: string; score: number; memberId: string; memberName: string; picks: number;
  rank?: number; runners?: number; goalsDone: number; goalsTotal: number; streak: number; cause: string;
}

/** Where a shared run sends people: the game page of the site. */
export const playUrl = (challengeRun?: string) => `${siteUrl()}play${challengeRun ? `?c=${challengeRun}` : ''}`;

/** The post text. The link is added separately. */
export function runShareText(f: RunFacts, challenge = false): string {
  const rank = f.rank ? ` (#${f.rank} on today's board)` : '';
  return `I ran ${f.score} m as ${f.memberName} in today's LP Showdown Stage Hop${rank}. ${challenge ? 'Race my ghost on the same stage:' : 'Same stage for everyone: can you beat it?'}`;
}
export const runFileName = (f: RunFacts) => `lp-showdown-stage-hop-${f.day}.png`;

const RED = '#e1251b', BONE = '#f4f1ec', MUTE = '#a9a6a1', GOLD = '#ffd23f';
const DISPLAY = "Anton, Impact, 'Arial Narrow Bold', sans-serif";
const MONO = "'JetBrains Mono', ui-monospace, Menlo, monospace";

export function drawRunCard(ctx: CanvasRenderingContext2D, f: RunFacts, url: string) {
  const W = RUN_CARD_W, H = RUN_CARD_H;
  ctx.save();
  ctx.fillStyle = '#0b0b0c'; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.28, H * 0.6, 40, W * 0.28, H * 0.6, 620);
  glow.addColorStop(0, 'rgba(225,37,27,0.38)'); glow.addColorStop(1, 'rgba(225,37,27,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = RED; ctx.fillRect(56, 38, 52, 52);
  ctx.fillStyle = '#ffffff'; ctx.font = `34px ${DISPLAY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('LP', 82, 66);
  ctx.textAlign = 'left'; ctx.fillStyle = BONE; ctx.font = `46px ${DISPLAY}`; ctx.fillText('SHOWDOWN', 122, 66);
  ctx.textAlign = 'right'; ctx.fillStyle = MUTE; ctx.font = `22px ${MONO}`; ctx.fillText(`STAGE HOP · ${f.day}`, W - 56, 66);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';

  // the runner, big, on a strip of stage
  ctx.fillStyle = '#1b1b20'; ctx.fillRect(56, 500, 420, 8);
  ctx.fillStyle = RED; ctx.fillRect(56, 500, 420, 3);
  const sheet = SHEETS[f.memberId];
  if (sheet && sheetImage(sheet)) { ctx.imageSmoothingEnabled = true; drawSheetFrame(ctx, sheet, sheet.jumpFrame, 266, 492, 340); }

  // the score
  const x = 540;
  ctx.fillStyle = MUTE; ctx.font = `700 22px ${MONO}`; ctx.fillText(`${f.memberName.toUpperCase()} RAN`, x, 138);
  ctx.fillStyle = '#ffffff'; ctx.font = `230px ${DISPLAY}`; ctx.fillText(String(f.score), x - 6, 360);
  const sw = ctx.measureText(String(f.score)).width;
  ctx.fillStyle = RED; ctx.font = `64px ${DISPLAY}`; ctx.fillText('M', x + sw + 4, 360);
  if (f.rank) {
    ctx.fillStyle = BONE; ctx.font = `54px ${DISPLAY}`;
    ctx.fillText(`#${f.rank} TODAY${f.runners ? ` OF ${f.runners}` : ''}`, x, 428);
  }
  ctx.fillStyle = GOLD; ctx.font = `700 24px ${MONO}`;
  const bits = [`${f.picks} ${f.picks === 1 ? 'PICK' : 'PICKS'}`, `${f.goalsDone} OF ${f.goalsTotal} GOALS`];
  if (f.streak > 0) bits.push(`${f.streak}-DAY STREAK`);
  ctx.fillText(bits.join('  ·  '), x, 480);

  ctx.fillStyle = '#2c2c31'; ctx.fillRect(56, 580, W - 112, 2);
  ctx.fillStyle = '#ffffff'; ctx.font = `48px ${DISPLAY}`; ctx.fillText("BEAT IT ON TODAY'S STAGE", 56, 636);
  ctx.textAlign = 'right'; ctx.fillStyle = RED; ctx.font = `700 30px ${MONO}`; ctx.fillText(shortUrl(url), W - 56, 634);
  ctx.textAlign = 'left'; ctx.fillStyle = '#6f6c68'; ctx.font = `14px ${MONO}`; ctx.fillText('FAN-MADE · UNOFFICIAL · NOT AFFILIATED WITH LINKIN PARK', 56, 662);
  ctx.restore();
}

/** Draws the card into a real canvas and returns it as a PNG. Waits for the site's fonts so the card matches the page. */
export async function renderRunPng(f: RunFacts, url: string): Promise<Blob> {
  try { await Promise.all([document.fonts?.load(`60px Anton`), document.fonts?.load(`700 20px 'JetBrains Mono'`)]); } catch { /* fall back to system fonts */ }
  const canvas = document.createElement('canvas');
  canvas.width = RUN_CARD_W; canvas.height = RUN_CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('NO_CANVAS');
  drawRunCard(ctx, f, url);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('NO_IMAGE'))), 'image/png'));
}
