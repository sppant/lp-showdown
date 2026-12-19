import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/lib/errors';
import { home, songA, songB } from './fixtures';
import type { ChampionBoard } from '@/lib/types';

const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/lib/auth', () => ({ useAuth: () => auth.value }));
const api = vi.hoisted(() => ({
  getHome: vi.fn(), castVote: vi.fn(), getPulse: vi.fn(), getMatchupCountries: vi.fn(), getPredictionStats: vi.fn(), makePrediction: vi.fn(),
  getChampionBoard: vi.fn(), pickChampion: vi.fn(), getSongs: vi.fn(),
}));
vi.mock('@/lib/api', () => api);

import Home from '@/pages/Home';
import { ChampionBoardPanel } from '@/components/Champion';

const board = (over: Partial<ChampionBoard> = {}): ChampionBoard => ({
  open: true, close_at_alive: 32, alive_now: 80, total_picks: 12, my_pick: null, alive_song_ids: [songA.id, songB.id], top: [], ...over,
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-12-18T17:00:00Z') });
  vi.clearAllMocks();
  auth.value = { configured: true, loading: false, email: null, userId: null, isAnonymous: false, isAdmin: false, ensureSession: vi.fn().mockResolvedValue(undefined) };
  api.getPulse.mockResolvedValue({ online_now: 0, countries_count: 0, days: 1, series: [], hours: [], previews: [] });
  api.getMatchupCountries.mockResolvedValue({ available: false });
  api.getHome.mockResolvedValue(home());
  api.getSongs.mockResolvedValue([songA, songB, { ...songA, id: 'dead', title: 'Eliminated Song' }]);
});
afterEach(() => vi.useRealTimers());
const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
const renderHome = () => render(<MemoryRouter><Home /></MemoryRouter>);

describe('champion pick on the home page', () => {
  it('invites a fan to pick, lists only songs still alive, and needs a confirmation before locking', async () => {
    api.getChampionBoard.mockResolvedValue(board());
    api.pickChampion.mockResolvedValue(board({ my_pick: { song: songB, alive: true, is_champion: false } }));
    renderHome();
    const u = user();
    await u.click(await screen.findByRole('button', { name: /pick my champion/i }));
    const list = await screen.findByTestId('champion-list');
    await waitFor(() => expect(within(list).getAllByRole('button')).toHaveLength(2));   // the eliminated song is not offered
    expect(within(list).queryByText('Eliminated Song')).toBeNull();

    await u.click(within(list).getByRole('button', { name: /choose waiting for the end/i }));
    expect(api.pickChampion).not.toHaveBeenCalled();                                     // not yet: confirm first
    expect(screen.getByTestId('champion-confirm')).toHaveTextContent(/can’t change it/i);
    await u.click(screen.getByRole('button', { name: /lock it in/i }));

    expect(auth.value.ensureSession).toHaveBeenCalledTimes(1);
    expect(api.pickChampion).toHaveBeenCalledWith(songB.id);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByTestId('side-champion')).toHaveTextContent(/waiting for the end/i);
    expect(screen.queryByRole('button', { name: /pick my champion/i })).toBeNull();      // one pick only
  });

  it('filters the list as you type', async () => {
    api.getChampionBoard.mockResolvedValue(board());
    renderHome();
    const u = user();
    await u.click(await screen.findByRole('button', { name: /pick my champion/i }));
    await u.type(await screen.findByLabelText(/search songs/i), 'waiting');
    const list = screen.getByTestId('champion-list');
    expect(within(list).getAllByRole('button')).toHaveLength(1);
  });

  it('shows the server’s message when the pick is refused', async () => {
    api.getChampionBoard.mockResolvedValue(board());
    api.pickChampion.mockRejectedValue(new ApiError('PICKS_CLOSED'));
    renderHome();
    const u = user();
    await u.click(await screen.findByRole('button', { name: /pick my champion/i }));
    await u.click(await screen.findByRole('button', { name: /choose breaking the habit/i }));
    await u.click(screen.getByRole('button', { name: /lock it in/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/champion picks have closed/i);
  });

  it('shows a locked pick with its status and how many fans share it', async () => {
    api.getChampionBoard.mockResolvedValue(board({
      my_pick: { song: songA, alive: false, is_champion: false },
      top: [{ song_id: songA.id, title: songA.title, album: songA.album, picks: 7, alive: false, is_champion: false }],
    }));
    renderHome();
    const card = await screen.findByTestId('side-champion');
    expect(card).toHaveTextContent(/breaking the habit/i);
    expect(card).toHaveTextContent(/eliminated\. your pick is final/i);
    expect(card).toHaveTextContent(/7 fans picked it/i);
  });

  it('celebrates a winning pick', async () => {
    api.getChampionBoard.mockResolvedValue(board({ open: false, my_pick: { song: songA, alive: true, is_champion: true } }));
    renderHome();
    expect(await screen.findByText(/you called it/i)).toBeInTheDocument();
  });

  it('says picks have closed, with no button, once the field is small', async () => {
    api.getChampionBoard.mockResolvedValue(board({ open: false, alive_now: 31, total_picks: 1500, alive_song_ids: [] }));
    renderHome();
    const card = await screen.findByTestId('side-champion');
    expect(card).toHaveTextContent(/picks have closed/i);
    expect(card).toHaveTextContent('1,500');
    expect(screen.queryByRole('button', { name: /pick my champion/i })).toBeNull();
  });

  it('shows nothing if the board cannot be loaded', async () => {
    api.getChampionBoard.mockRejectedValue(new Error('boom'));
    renderHome();
    await screen.findAllByRole('button', { name: /^vote for/i });
    expect(screen.queryByTestId('side-champion')).toBeNull();
  });
});

describe('champion board on Statistics', () => {
  it('is hidden until someone has picked', async () => {
    api.getChampionBoard.mockResolvedValue(board({ total_picks: 0 }));
    const { container } = render(<ChampionBoardPanel />);
    await waitFor(() => expect(api.getChampionBoard).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('ranks the most-picked songs, with counts only, and marks eliminated ones', async () => {
    api.getChampionBoard.mockResolvedValue(board({
      total_picks: 9,
      top: [
        { song_id: 'a', title: 'In the End', album: 'Hybrid Theory', picks: 5, alive: true, is_champion: false },
        { song_id: 'b', title: 'Numb', album: 'Meteora', picks: 4, alive: false, is_champion: false },
      ],
    }));
    render(<ChampionBoardPanel />);
    const panel = await screen.findByTestId('champion-board');
    expect(panel).toHaveTextContent(/9 fans have locked in a champion/i);
    expect(panel).toHaveTextContent('In the End');
    expect(within(panel).getByText('Eliminated')).toBeInTheDocument();
    expect(panel).toHaveTextContent(/only totals are shown/i);
  });
});
