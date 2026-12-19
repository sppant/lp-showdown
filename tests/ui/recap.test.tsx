import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { home, matchup, songA, songB } from './fixtures';
import type { PredictionStats } from '@/lib/types';

const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/lib/auth', () => ({ useAuth: () => auth.value }));
const api = vi.hoisted(() => ({
  getHome: vi.fn(), castVote: vi.fn(), getPulse: vi.fn(), getMatchupCountries: vi.fn(), getPredictionStats: vi.fn(), makePrediction: vi.fn(),
  getChampionBoard: vi.fn(), pickChampion: vi.fn(), getSongs: vi.fn(),
}));
vi.mock('@/lib/api', () => api);

import Home from '@/pages/Home';

const previous = (over = {}) => matchup({
  id: 'prev', day_number: 4, status: 'finalized', voting_open: false, winner_song_id: 'a', loser_song_id: 'b',
  results: { votes_a: 65, votes_b: 35 }, total_votes: 100, my_vote: 'b', ...over,
});
const stats = (over: Partial<PredictionStats> = {}): PredictionStats => ({
  streak: 3, best: 3, played: 3, correct: 3, current: { matchup_id: 'm1', guess_song_id: null, can_guess: true },
  last: { matchup_id: 'prev', day_number: 4, winner_song_id: 'a', guess_song_id: 'a', correct: true, crowd_right_pct: 71 }, ...over,
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-12-18T17:00:00Z') });
  vi.clearAllMocks();
  auth.value = {
    configured: true, loading: false, email: null, userId: 'u1', isAnonymous: true, isAdmin: false, recapSeen: null,
    ensureSession: vi.fn().mockResolvedValue(undefined), markRecapSeen: vi.fn().mockResolvedValue(undefined),
  };
  api.getPulse.mockResolvedValue({ online_now: 0, countries_count: 0, days: 1, series: [], hours: [], previews: [] });
  api.getMatchupCountries.mockResolvedValue({ available: true, countries: [
    { country: 'US', winner_votes: 30, loser_votes: 10 }, { country: 'DE', winner_votes: 8, loser_votes: 12 }, { country: 'BR', winner_votes: 1, loser_votes: 1 }, { country: 'GR', winner_votes: 5, loser_votes: 0 },
  ] });
  api.getChampionBoard.mockResolvedValue(null);
  api.getPredictionStats.mockResolvedValue(stats());
  api.getHome.mockResolvedValue(home({ previous: previous() }));
});
afterEach(() => vi.useRealTimers());
const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
const renderHome = () => render(<MemoryRouter><Home /></MemoryRouter>);

describe('welcome-back recap', () => {
  it('greets a returning voter with yesterday’s result, how they did, and where the votes came from', async () => {
    renderHome();
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(/day 4 result/i);
    expect(dialog).toHaveTextContent(songA.title);
    expect(dialog).toHaveTextContent(/advanced over.*waiting for the end.*65% – 35%/i);
    const you = within(dialog).getByTestId('recap-you');
    expect(you).toHaveTextContent(/you voted for waiting for the end/i);
    expect(you).toHaveTextContent(/crowd went the other way/i);
    await waitFor(() => expect(you).toHaveTextContent(/your guess was right.*3.*day streak.*71% of guessers/i));
    const countries = await within(dialog).findByTestId('recap-countries');
    expect(countries).toHaveTextContent(/United States/);
    expect(countries.textContent!.indexOf('United States')).toBeLessThan(countries.textContent!.indexOf('Germany')); // biggest first
    expect(countries).not.toHaveTextContent(/Brazil/);                                                              // top three only
  });

  it('marks the result as seen when the fan taps Play today, and not again for the same result', async () => {
    renderHome();
    await user().click(await screen.findByRole('button', { name: /play today/i }));
    expect(auth.value.markRecapSeen).toHaveBeenCalledWith('prev');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 3000 });
  });

  it('also counts closing with Escape as seen', async () => {
    renderHome();
    await screen.findByRole('dialog');
    await user().keyboard('{Escape}');
    expect(auth.value.markRecapSeen).toHaveBeenCalledWith('prev');
  });

  it('stays quiet when the fan has already seen this result', async () => {
    auth.value.recapSeen = 'prev';
    renderHome();
    await screen.findAllByRole('button', { name: /^vote for/i });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('stays quiet for someone who neither voted nor guessed that day', async () => {
    api.getHome.mockResolvedValue(home({ previous: previous({ my_vote: null }) }));
    api.getPredictionStats.mockResolvedValue(stats({ last: null }));
    renderHome();
    await screen.findAllByRole('button', { name: /^vote for/i });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('stays quiet for a brand-new visitor with no account', async () => {
    auth.value.userId = null;
    renderHome();
    await screen.findAllByRole('button', { name: /^vote for/i });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says when the fan was with the crowd, and mentions a champion that is out', async () => {
    api.getHome.mockResolvedValue(home({ previous: previous({ my_vote: 'a' }) }));
    api.getChampionBoard.mockResolvedValue({
      open: true, close_at_alive: 32, alive_now: 80, total_picks: 1, alive_song_ids: [], top: [],
      my_pick: { song: songB, alive: false, is_champion: false },
    });
    renderHome();
    const you = await screen.findByTestId('recap-you');
    expect(you).toHaveTextContent(/with the crowd/i);
    await waitFor(() => expect(you).toHaveTextContent(/your champion waiting for the end is out/i));
  });

  it('still shows the result if the country breakdown cannot be loaded', async () => {
    api.getMatchupCountries.mockRejectedValue(new Error('boom'));
    renderHome();
    expect(await screen.findByRole('dialog')).toHaveTextContent(/advanced over/i);
    expect(screen.queryByTestId('recap-countries')).toBeNull();
  });
});
