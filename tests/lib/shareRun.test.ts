import { describe, it, expect, vi } from 'vitest';
import { drawRunCard, runFileName, runShareText, playUrl, type RunFacts } from '@/lib/shareRun';

const facts = (o: Partial<RunFacts> = {}): RunFacts => ({ day: '2026-12-19', score: 446, memberId: 'joe', memberName: 'Mr Hahn', picks: 31, rank: 2, runners: 5, goalsDone: 2, goalsTotal: 3, streak: 4, cause: 'hit', ...o });

describe('run share', () => {
  it('words the post with the score, member and rank, and stays short enough for a post', () => {
    const t = runShareText(facts());
    expect(t).toContain('446 m'); expect(t).toContain('Mr Hahn'); expect(t).toContain('#2 on today');
    expect(t.length).toBeLessThan(200);
    expect(runShareText(facts({ rank: undefined }))).not.toContain('#');
  });
  it('names the file by day and links to the game page', () => {
    expect(runFileName(facts())).toBe('lp-showdown-stage-hop-2026-12-19.png');
    expect(playUrl()).toMatch(/\/play$/);
  });
  it('draws the whole card without throwing, with and without a rank or streak, and shows the score, rank and branding', () => {
    const texts: string[] = [];
    const ctx = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 100 }) : k === 'fillText' ? (s: string) => texts.push(s) : k === 'createRadialGradient' ? () => ({ addColorStop: vi.fn() }) : () => undefined), set: () => true }) as unknown as CanvasRenderingContext2D;
    expect(() => drawRunCard(ctx, facts(), 'https://x.test/lp/play')).not.toThrow();
    expect(texts).toContain('446'); expect(texts).toContain('SHOWDOWN'); expect(texts.some((t) => t.includes('#2 TODAY OF 5'))).toBe(true);
    expect(texts.some((t) => t.includes('4-DAY STREAK'))).toBe(true);
    texts.length = 0;
    expect(() => drawRunCard(ctx, facts({ rank: undefined, streak: 0, picks: 1 }), 'https://x.test/lp/play')).not.toThrow();
    expect(texts.some((t) => t.includes('#'))).toBe(false); expect(texts.some((t) => t.includes('1 PICK') && !t.includes('PICKS'))).toBe(true);
  });
});
