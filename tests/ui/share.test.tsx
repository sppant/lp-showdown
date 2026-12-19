import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MatchupView, Song } from '@/lib/types';

const draw = vi.hoisted(() => ({ png: vi.fn() }));
vi.mock('@/lib/share', async (orig) => ({ ...(await orig<typeof import('@/lib/share')>()), renderResultPng: draw.png }));

vi.mock('@/lib/api', () => ({ getMatchupCountries: vi.fn().mockResolvedValue({ available: false, min_votes: 5, countries: [], other: { winner_votes: 0, loser_votes: 0 } }) }));
import { ShareResultButton } from '@/components/ShareResult';
import { RecapDialog } from '@/components/Recap';

const song = (id: string, title: string): Song => ({ id, slug: id, title, featuring: null, album: 'Meteora', release_year: 2003, artwork_url: null, track_number: 1, youtube_id: null, preview_start: null });
const matchup = (o: Partial<MatchupView> = {}): MatchupView => ({
  id: 'm', round_number: 1, matchup_number: 4, round_size: 84, stage: 'Round of 84', day_number: 4, starts_at: null, ends_at: null, status: 'finalized',
  voting_open: false, voting_paused: false, winner_song_id: 'a', loser_song_id: 'b', decided_by_tiebreak: false, finalized_at: null,
  song_a: song('a', 'Numb'), song_b: song('b', 'Faint'), total_votes: 100, my_vote: null, results: { votes_a: 70, votes_b: 30 }, ...o,
});

const blob = new Blob(['png'], { type: 'image/png' });
let open: ReturnType<typeof vi.fn>; let write: ReturnType<typeof vi.fn>;
beforeEach(() => {
  draw.png.mockReset().mockResolvedValue(blob);
  open = vi.fn().mockReturnValue({}); vi.stubGlobal('open', open);
  write = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('ClipboardItem', class { constructor(public items: unknown) {} });
  Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  URL.createObjectURL = vi.fn(() => 'blob:card'); URL.revokeObjectURL = vi.fn();
});
afterEach(() => { vi.unstubAllGlobals(); });

async function openDialog() {
  const user = userEvent.setup();
  Object.defineProperty(navigator, 'clipboard', { value: { write }, configurable: true });   // after setup: user-event installs its own clipboard
  render(<ShareResultButton matchup={matchup()} />);
  await user.click(screen.getByTestId('share-open'));
  await screen.findByAltText(/result card for day 4/i);
  return user;
}

describe('Share result', () => {
  it('is not offered until the result is public', () => {
    render(<ShareResultButton matchup={matchup({ status: 'open', winner_song_id: null })} />);
    expect(screen.queryByTestId('share-open')).not.toBeInTheDocument();
    render(<ShareResultButton matchup={null} />);
    expect(screen.queryByTestId('share-open')).not.toBeInTheDocument();
  });

  it('shows the picture and the words that will be posted', async () => {
    await openDialog();
    expect(draw.png).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('share-text')).toHaveTextContent('Day 4 of LP Showdown: “Numb” advances over “Faint” (70%–30%). Who wins the next battle? Vote:');
    expect(screen.getByText(/never uploaded/i)).toBeInTheDocument();
  });

  it('opens X with the post filled in, and copies the picture so it can be pasted', async () => {
    const user = await openDialog();
    await user.click(screen.getByTestId('share-x'));
    expect(open).toHaveBeenCalledTimes(1);
    const [href, target, features] = open.mock.calls[0];
    const u = new URL(href);
    expect(u.origin + u.pathname).toBe('https://x.com/intent/post');
    expect(u.searchParams.get('text')).toContain('“Numb” advances over “Faint”');
    expect(u.searchParams.get('url')).toMatch(/^https?:\/\//);
    expect(target).toBe('_blank'); expect(features).toContain('noopener');
    await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/picture is copied: paste it/i)).toBeInTheDocument();
  });

  it('tells you to save the picture when it cannot be put on the clipboard', async () => {
    write.mockRejectedValue(new Error('denied'));
    const user = await openDialog();
    await user.click(screen.getByTestId('share-x'));
    expect(open).toHaveBeenCalled();
    expect(await screen.findByText(/save the picture here and attach it/i)).toBeInTheDocument();
  });

  it('says so if the browser blocks the pop-up', async () => {
    open.mockReturnValue(null);
    const user = await openDialog();
    await user.click(screen.getByTestId('share-x'));
    expect(await screen.findByText(/blocked the pop-up/i)).toBeInTheDocument();
    expect(write).not.toHaveBeenCalled();
  });

  it('saves the picture under a clear file name', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { expect(this.download).toBe('lp-showdown-day-4.png'); expect(this.href).toBe('blob:card'); });
    const user = await openDialog();
    await user.click(screen.getByRole('button', { name: /save picture/i }));
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });

  it('offers the phone share sheet only where the browser can share a picture', async () => {
    let user = await openDialog();
    expect(screen.queryByRole('button', { name: /share picture/i })).not.toBeInTheDocument();
    cleanup(); user = userEvent.setup();
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    render(<ShareResultButton matchup={matchup()} />);
    await user.click(screen.getByTestId('share-open'));
    await user.click(await screen.findByRole('button', { name: /share picture/i }));
    expect(share).toHaveBeenCalledTimes(1);
    expect(share.mock.calls[0][0].files[0].name).toBe('lp-showdown-day-4.png');
    expect(share.mock.calls[0][0].text).toContain('Numb');
  });

  it('shows a clear message if the picture cannot be drawn', async () => {
    draw.png.mockRejectedValue(new Error('NO_CANVAS'));
    const user = userEvent.setup();
    render(<ShareResultButton matchup={matchup()} />);
    await user.click(screen.getByTestId('share-open'));
    expect(await screen.findByText(/could not draw the picture/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save picture/i })).toBeDisabled();
  });

  it('is also offered in the welcome-back recap, next to the way back to today', async () => {
    render(<RecapDialog open onClose={() => undefined} previous={matchup({ my_vote: 'a' })} pred={null} champion={null} />);
    expect(await screen.findByRole('button', { name: /play today/i })).toBeInTheDocument();
    expect(screen.getByTestId('share-open')).toBeInTheDocument();
  });
});
