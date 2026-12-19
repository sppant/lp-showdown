import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/lib/errors';
import { home, matchup } from './fixtures';
import type { PredictionStats } from '@/lib/types';

const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/lib/auth', () => ({ useAuth: () => auth.value }));
const api = vi.hoisted(() => ({
  getHome: vi.fn(), castVote: vi.fn(), getPulse: vi.fn(), getMatchupCountries: vi.fn(), getPredictionStats: vi.fn(), makePrediction: vi.fn(),
}));
vi.mock('@/lib/api', () => api);

import Home from '@/pages/Home';

const stats = (over: Partial<PredictionStats> = {}): PredictionStats => ({
  streak: 0, best: 0, played: 0, correct: 0,
  current: { matchup_id: 'm1', guess_song_id: null, can_guess: true }, last: null, ...over,
});
const withSession = () => (auth.value = { ...auth.value, userId: 'u1' });

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-12-18T17:00:00Z') });
  vi.clearAllMocks();
  auth.value = { configured: true, loading: false, email: null, userId: null, isAnonymous: false, isAdmin: false, ensureSession: vi.fn().mockResolvedValue(undefined) };
  api.getPulse.mockResolvedValue({ online_now: 0, countries_count: 0, days: 1, series: [], hours: [], previews: [] });
  api.getMatchupCountries.mockResolvedValue({ available: false });
  api.getHome.mockResolvedValue(home());
});
afterEach(() => vi.useRealTimers());
const renderHome = () => render(<MemoryRouter><Home /></MemoryRouter>);
const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

describe('guess the winner', () => {
  it('lets a brand-new visitor guess before voting: a silent session is created, then the guess is recorded', async () => {
    api.makePrediction.mockResolvedValue(stats({ current: { matchup_id: 'm1', guess_song_id: 'b', can_guess: false } }));
    renderHome();
    await user().click(await screen.findByRole('button', { name: /guess waiting for the end/i }));
    expect(auth.value.ensureSession).toHaveBeenCalledTimes(1);
    expect(api.makePrediction).toHaveBeenCalledWith(expect.any(String), 'b');
    const strip = await screen.findByTestId('guess-strip');
    expect(strip).toHaveTextContent(/guess locked/i);
    expect(strip).toHaveTextContent(/waiting for the end/i);
    expect(screen.queryByRole('button', { name: /^guess /i })).toBeNull(); // one guess only
  });

  it('shows the streak, the record and yesterday’s result in the side panel', async () => {
    withSession();
    api.getHome.mockResolvedValue(home({ current: matchup({ my_vote: 'a', results: { votes_a: 5, votes_b: 5 } }) }));
    api.getPredictionStats.mockResolvedValue(stats({
      streak: 3, best: 5, played: 8, correct: 6, current: { matchup_id: 'm1', guess_song_id: null, can_guess: false },
      last: { matchup_id: 'p1', day_number: 4, winner_song_id: 'a', guess_song_id: 'a', correct: true, crowd_right_pct: 71 },
    }));
    renderHome();
    const card = await screen.findByTestId('side-guess');
    await waitFor(() => expect(within(card).getByTestId('guess-streak')).toHaveTextContent('3'));
    expect(card).toHaveTextContent(/best 5 · 6 of 8 right/i);
    expect(screen.queryByTestId('guess-strip')).toBeNull(); // already voted: guessing is closed
  });

  it('hides the strip once the fan has voted, and explains why in the side panel', async () => {
    withSession();
    api.getHome.mockResolvedValue(home({ current: matchup({ my_vote: 'b', results: { votes_a: 5, votes_b: 5 } }) }));
    api.getPredictionStats.mockResolvedValue(stats({ current: { matchup_id: 'm1', guess_song_id: null, can_guess: false } }));
    renderHome();
    expect(await screen.findByText(/guesses close once you vote/i)).toBeInTheDocument();
    expect(screen.queryByTestId('guess-strip')).toBeNull();
  });

  it('keeps the guess locked for a returning visitor who guessed but has not voted yet', async () => {
    withSession();
    api.getPredictionStats.mockResolvedValue(stats({ current: { matchup_id: 'm1', guess_song_id: 'a', can_guess: false } }));
    renderHome();
    expect(await screen.findByTestId('guess-strip')).toHaveTextContent(/breaking the habit/i);
    expect(screen.getAllByRole('button', { name: /^vote for/i })).toHaveLength(2);
  });

  it('shows the server’s message if the guess is rejected', async () => {
    api.makePrediction.mockRejectedValue(new ApiError('PREDICTION_CLOSED'));
    renderHome();
    await user().click(await screen.findByRole('button', { name: /guess breaking the habit/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/guesses close once you have voted/i);
  });

  it('offers no guess when voting is closed or the tournament is complete', async () => {
    api.getHome.mockResolvedValue(home({ current: matchup({ voting_open: false, voting_paused: true }) }));
    renderHome();
    await screen.findAllByText(/voting paused/i);
    expect(screen.queryByTestId('guess-strip')).toBeNull();
  });
});
