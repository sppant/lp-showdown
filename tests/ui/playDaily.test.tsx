import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { GameBoard } from '@/lib/types';

const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/lib/auth', () => ({ useAuth: () => auth.value }));
const api = vi.hoisted(() => ({ getGameBoard: vi.fn(), startGameRun: vi.fn(), submitGameScore: vi.fn() }));
vi.mock('@/lib/api', () => api);

import Play from '@/pages/Play';

const board = (over: Partial<GameBoard> = {}): GameBoard => ({
  day: '2026-12-19', total: 3, my_name: 'LoudRiff12', mine: null,
  top: [
    { rank: 1, name: 'NeonEcho01', member: 'emily', score: 612, mine: false },
    { rank: 2, name: 'CrimsonPick07', member: 'joe', score: 540, mine: false },
    { rank: 3, name: 'DustyAmp88', member: 'mike', score: 431, mine: false },
  ], ...over,
});

beforeEach(() => {
  auth.value = { gameBest: null, saveGameBest: vi.fn().mockResolvedValue(undefined), ensureSession: vi.fn().mockResolvedValue(undefined) };
  api.getGameBoard.mockReset().mockResolvedValue(board());
  api.startGameRun.mockReset().mockResolvedValue('run-1');
  api.submitGameScore.mockReset().mockImplementation(async (_r: string, score: number) => board({ mine: { rank: 4, name: 'LoudRiff12', member: 'mike', score }, total: 4 }));
});
const renderIt = () => render(<MemoryRouter><Play /></MemoryRouter>);

describe("Stage Hop daily run", () => {
  it("shows today's board with nicknames and members, and offers today's run and a free run", async () => {
    renderIt();
    const b = await screen.findByTestId('game-board');
    expect(within(b).getByText('NeonEcho01')).toBeInTheDocument();
    expect(within(b).getByText('Mr Hahn')).toBeInTheDocument();                    // member ids show as names
    expect(within(b).getByText(/3 runners/)).toBeInTheDocument();
    expect(within(b).getByText(/your nickname is LoudRiff12/i)).toBeInTheDocument();
    const modes = screen.getByRole('group', { name: /game mode/i });
    expect(within(modes).getByRole('button', { name: /today's run/i })).toHaveAttribute('aria-pressed', 'true');
    expect(within(modes).getByRole('button', { name: /free run/i })).toHaveAttribute('aria-pressed', 'false');
  });

  it('says so when nobody has posted yet', async () => {
    api.getGameBoard.mockResolvedValue(board({ total: 0, top: [] }));
    renderIt();
    expect(await screen.findByText(/be the first/i)).toBeInTheDocument();
  });

  it('offers no daily run, and plays as before, when the server cannot be reached', async () => {
    api.getGameBoard.mockRejectedValue(new Error('NOT_CONFIGURED'));
    renderIt();
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Play as Mike' }));
    expect(screen.queryByRole('group', { name: /game mode/i })).not.toBeInTheDocument();
    expect(screen.queryByTestId('daily-note')).not.toBeInTheDocument();
    expect(screen.getByText(/tap to run and jump/i)).toBeInTheDocument();
  });

  it('starts a ranked run on the server for the chosen member and day, then posts the score and shows your rank', async () => {
    renderIt();
    const user = userEvent.setup();
    await screen.findByTestId('game-board');
    await user.click(screen.getByRole('button', { name: 'Play as Dave' }));
    expect(screen.getByTestId('daily-note')).toHaveTextContent(/same stage for everyone/i);
    await user.keyboard(' ');                                                      // the first tap starts the run
    await waitFor(() => expect(api.startGameRun).toHaveBeenCalledWith('dave', '2026-12-19'));
    expect(auth.value.ensureSession).toHaveBeenCalled();
    // stand still until you fall off the first platform
    await screen.findByTestId('game-over', {}, { timeout: 9000 });
    await waitFor(() => expect(api.submitGameScore).toHaveBeenCalledTimes(1));
    const [run, score, picks, secs] = api.submitGameScore.mock.calls[0];
    expect(run).toBe('run-1'); expect(score).toBeGreaterThan(10); expect(picks).toBe(0);
    expect(secs).toBeGreaterThan(1); expect(secs).toBeLessThan(10);
    expect(await screen.findByTestId('rank')).toHaveTextContent('You are #4 today');
  }, 15000);

  it('does not start or post anything in a free run', async () => {
    renderIt();
    const user = userEvent.setup();
    await screen.findByTestId('game-board');
    await user.click(screen.getByRole('button', { name: /free run/i }));
    await user.click(screen.getByRole('button', { name: 'Play as Colin' }));
    expect(screen.queryByTestId('daily-note')).not.toBeInTheDocument();
    await user.keyboard(' ');
    await screen.findByTestId('game-over', {}, { timeout: 9000 });
    expect(api.startGameRun).not.toHaveBeenCalled(); expect(api.submitGameScore).not.toHaveBeenCalled();
    expect(screen.queryByTestId('rank')).not.toBeInTheDocument();
  }, 15000);

  it('says the run was not posted when the server refuses it, and still shows the score', async () => {
    api.submitGameScore.mockRejectedValue(new Error('IMPOSSIBLE_SCORE'));
    renderIt();
    const user = userEvent.setup();
    await screen.findByTestId('game-board');
    await user.click(screen.getByRole('button', { name: 'Play as Emily' }));
    await user.keyboard(' ');
    await screen.findByTestId('game-over', {}, { timeout: 9000 });
    expect(await screen.findByTestId('rank')).toHaveTextContent(/not posted/i);
    expect(screen.getByTestId('game-over')).toHaveTextContent(/best/i);
  }, 15000);
});
