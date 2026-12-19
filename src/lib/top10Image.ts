/** Draws the "My top 10" share image on a canvas: text only (no artwork), so the canvas can always be exported. */
export const TOP10_SIZE = { w: 1080, h: 1350 };
export const SITE_LABEL = 'LP SHOWDOWN · sppant.github.io/lp-showdown';

export async function drawTop10(canvas: HTMLCanvasElement, titles: string[]): Promise<void> {
  const { w, h } = TOP10_SIZE;
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  try { await Promise.all([document.fonts.load("96px Anton"), document.fonts.load("32px 'JetBrains Mono'"), document.fonts.load("40px Inter")]); } catch { /* fall back to system fonts */ }

  ctx.fillStyle = '#0b0b0c'; ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w * 0.85, 0, 0, w * 0.85, 0, h * 0.8);
  g.addColorStop(0, 'rgba(214,40,40,0.35)'); g.addColorStop(1, 'rgba(214,40,40,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#d62828'; ctx.fillRect(70, 90, 8, 250);

  ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#d62828';
  ctx.font = "30px 'JetBrains Mono', monospace"; ctx.fillText('MY LINKIN PARK', 104, 130);
  ctx.fillStyle = '#ffffff'; ctx.font = '170px Anton, Impact, sans-serif'; ctx.fillText('TOP 10', 100, 300);

  let y = 440;
  titles.slice(0, 10).forEach((title, i) => {
    ctx.fillStyle = i === 0 ? '#d62828' : '#8a8782';
    ctx.font = "34px 'JetBrains Mono', monospace"; ctx.fillText(String(i + 1).padStart(2, '0'), 100, y);
    ctx.fillStyle = '#ffffff';
    let size = i === 0 ? 62 : 52;
    ctx.font = `${size}px Anton, Impact, sans-serif`;
    const max = w - 260;
    while (ctx.measureText(title.toUpperCase()).width > max && size > 28) { size -= 2; ctx.font = `${size}px Anton, Impact, sans-serif`; }
    ctx.fillText(title.toUpperCase(), 190, y + 4);
    y += i === 0 ? 100 : 88;
  });

  ctx.fillStyle = '#8a8782'; ctx.font = "26px 'JetBrains Mono', monospace";
  ctx.fillText(SITE_LABEL, 100, h - 70);
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the image.'))), 'image/png'));
}
