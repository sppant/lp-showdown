import { describe, it, expect } from 'vitest';
import { resultFacts, shareText, xIntentUrl, shortUrl, siteUrl, drawResultCard, wrapLines, cardFileName, CARD_W, CARD_H } from '@/lib/share';
import type { MatchupView, Song } from '@/lib/types';

const song = (id: string, title: string, album = 'Hybrid Theory', year = 2000): Song =>
  ({ id, slug: id, title, featuring: null, album, release_year: year, artwork_url: null, track_number: 1, youtube_id: null, preview_start: null });
const matchup = (o: Partial<MatchupView> = {}): MatchupView => ({
  id: 'm', round_number: 1, matchup_number: 4, round_size: 84, stage: 'Round of 84', day_number: 4, starts_at: null, ends_at: null, status: 'finalized',
  voting_open: false, voting_paused: false, winner_song_id: 'a', loser_song_id: 'b', decided_by_tiebreak: false, finalized_at: null,
  song_a: song('a', 'In the End'), song_b: song('b', 'Sorry for Now', 'One More Light', 2017), total_votes: 1133, my_vote: null,
  results: { votes_a: 731, votes_b: 402 }, ...o,
});

const px = (font: string) => Number(/(\d+)px/.exec(font)?.[1] ?? 10);
/** A canvas context that records what is drawn, so the card's content can be checked without a real canvas. */
function recorder() {
  const texts: { text: string; font: string; fill: unknown }[] = []; const rects: unknown[][] = [];
  const state: Record<string, unknown> = { font: '10px sans-serif' };
  const grad = { addColorStop: () => undefined };
  const ctx = new Proxy({}, {
    get: (_t, k: string) => {
      if (k === 'fillText') return (text: string) => texts.push({ text, font: String(state.font), fill: state.fillStyle });
      if (k === 'measureText') return (text: string) => ({ width: text.length * px(String(state.font)) * 0.5 });
      if (k === 'fillRect' || k === 'strokeRect') return (...a: unknown[]) => rects.push([k, ...a]);
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => grad;
      if (k in state) return state[k];
      return () => undefined;
    },
    set: (_t, k: string, v) => { state[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, texts, rects, words: () => texts.map((t) => t.text) };
}

describe('share a result', () => {
  it('only has something to share once the result is public', () => {
    expect(resultFacts(null)).toBeNull();
    expect(resultFacts(matchup({ status: 'open', winner_song_id: null }))).toBeNull();
    expect(resultFacts(matchup({ winner_song_id: null }))).toBeNull();
    expect(resultFacts(matchup())).toMatchObject({ day: 4, aWon: true, pctA: 65, pctB: 35, hasVotes: true, total: 1133 });
    expect(resultFacts(matchup({ winner_song_id: 'b' }))?.aWon).toBe(false);
  });

  it('writes a post with both songs, the percentages for the right songs, and an invitation to vote', () => {
    const f = resultFacts(matchup())!;
    expect(shareText(f)).toBe('Day 4 of LP Showdown: “In the End” advances over “Sorry for Now” (65%–35%). Who wins the next battle? Vote:');
    // when the second song won, the winner's percentage comes first
    const g = resultFacts(matchup({ winner_song_id: 'b', loser_song_id: 'a', results: { votes_a: 402, votes_b: 731 } }))!;
    expect(shareText(g)).toContain('“Sorry for Now” advances over “In the End” (65%–35%)');
  });

  it('says so on a tiebreak or with no votes, and never invents numbers', () => {
    expect(shareText(resultFacts(matchup({ decided_by_tiebreak: true }))!)).toContain('on a tiebreak');
    const none = resultFacts(matchup({ results: { votes_a: 0, votes_b: 0 } }))!;
    expect(none.hasVotes).toBe(false);
    expect(shareText(none)).not.toMatch(/%/);
  });

  it('keeps the post short, even with very long titles', () => {
    const long = 'A'.repeat(120);
    const f = resultFacts(matchup({ song_a: song('a', long), song_b: song('b', long) }))!;
    expect(shareText(f).length + 24).toBeLessThanOrEqual(280);                  // the link counts as 23 characters
  });

  it('builds the link that opens X with the text and the site filled in', () => {
    const u = new URL(xIntentUrl('Hello “there” & more', 'https://example.com/lp-showdown/'));
    expect(u.origin + u.pathname).toBe('https://x.com/intent/post');
    expect(u.searchParams.get('text')).toBe('Hello “there” & more');
    expect(u.searchParams.get('url')).toBe('https://example.com/lp-showdown/');
    expect(u.searchParams.get('hashtags')).toBe('LPShowdown,LinkinPark');
    expect(xIntentUrl('a b', 'https://e.com/')).not.toContain('+');              // spaces are %20, so X shows them as spaces
  });

  it('links to the site root (where the next battle is) and prints it without the protocol', () => {
    expect(siteUrl()).toMatch(/^https?:\/\/[^/]+\/.*\/$|^https?:\/\/[^/]+\/$/);
    expect(shortUrl('https://sppant.github.io/lp-showdown/')).toBe('sppant.github.io/lp-showdown');
    expect(cardFileName(resultFacts(matchup())!)).toBe('lp-showdown-day-4.png');
  });

  describe('the picture', () => {
    it('shows branding, both songs with albums, the final percentages, winner and eliminated, and the link', () => {
      const r = recorder();
      drawResultCard(r.ctx, resultFacts(matchup())!, 'https://sppant.github.io/lp-showdown/');
      const w = r.words();
      for (const t of ['LP', 'SHOWDOWN', 'DAY 4 · ROUND OF 84', '65%', '35%', 'IN THE END', 'SORRY FOR NOW', 'Hybrid Theory · 2000', 'One More Light · 2017',
        'ADVANCES', 'ELIMINATED', '1,133 votes', 'VOTE IN THE NEXT BATTLE', 'sppant.github.io/lp-showdown']) expect(w).toContain(t);
      expect(w.join(' ')).toMatch(/NOT AFFILIATED WITH LINKIN PARK/);
      expect(w).not.toContain('Decided by the tiebreak');
    });

    it('puts the winner on the side of the song that won', () => {
      const r = recorder();
      drawResultCard(r.ctx, resultFacts(matchup({ winner_song_id: 'b', loser_song_id: 'a', results: { votes_a: 402, votes_b: 731 } }))!, 'https://x.test/');
      const w = r.words();
      expect(w.indexOf('ELIMINATED')).toBeLessThan(w.indexOf('ADVANCES'));       // song A (left) was drawn first, and it lost
      expect(w.indexOf('35%')).toBeLessThan(w.indexOf('65%'));
    });

    it('handles a tiebreak and a matchup with no votes', () => {
      const t = recorder(); drawResultCard(t.ctx, resultFacts(matchup({ decided_by_tiebreak: true }))!, 'https://x.test/');
      expect(t.words()).toContain('Decided by the tiebreak');
      const n = recorder(); drawResultCard(n.ctx, resultFacts(matchup({ results: { votes_a: 0, votes_b: 0 } }))!, 'https://x.test/');
      expect(n.words()).toContain('No votes were cast');
      expect(n.words().some((x) => /%/.test(x))).toBe(false);
    });

    it('fits a very long title on at most two lines inside its panel, and draws nothing outside the card', () => {
      const r = recorder();
      const long = 'The Extraordinarily Long Title of a Song That Goes On and On and Never Seems to Finish at All';
      drawResultCard(r.ctx, resultFacts(matchup({ song_a: song('a', long) }))!, 'https://x.test/');
      const titleLines = r.texts.filter((t) => /EXTRAORDINARILY|NEVER SEEMS|FINISH/.test(t.text));
      expect(titleLines.length).toBeGreaterThan(0); expect(titleLines.length).toBeLessThanOrEqual(2);
      for (const t of titleLines) expect(t.text.length * px(t.font) * 0.5).toBeLessThanOrEqual(504 - 56 + 1);
      for (const [, x, y, w, h] of r.rects as number[][]) { if (typeof x === 'number') { expect(x + w).toBeLessThanOrEqual(CARD_W + 0.5); expect(y + h).toBeLessThanOrEqual(CARD_H + 0.5); } }
    });

    it('uses no pictures at all: only text and plain shapes, so no album art can appear', () => {
      const r = recorder(); const drawImage = Object.getOwnPropertyDescriptor(r.ctx, 'drawImage');
      drawResultCard(r.ctx, resultFacts(matchup())!, 'https://x.test/');
      expect(drawImage).toBeUndefined();
    });
  });

  it('wraps text to the width, with an ellipsis if it cannot fit', () => {
    const m = { measureText: (s: string) => ({ width: s.length * 10 }) as TextMetrics };
    expect(wrapLines(m, 'one two three four', 100, 2)).toEqual(['one two', 'three four']);
    const cut = wrapLines(m, 'aaa bbb ccc ddd eee fff', 80, 2);
    expect(cut).toHaveLength(2); expect(cut[1].endsWith('…')).toBe(true); expect(cut[1].length * 10).toBeLessThanOrEqual(80);
  });
});
