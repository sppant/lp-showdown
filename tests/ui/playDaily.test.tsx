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

describe('Stage Hop daily run', () => {
  it("shows today's board with nicknames and members, and only one way to play: today's ranked run", async () => {
    renderIt();
    const b = await screen.findByTestId('game-board');
    expect(within(b).getByText('NeonEcho01')).toBeInTheDocument();
    expect(within(b).getByText('Mr Hahn')).toBeInTheDocument();                    // member ids show as names
    expect(within(b).getByText(/3 runners/)).toBeInTheDocument();
    expect(within(b).getByText(/your nickname is LoudRiff12/i)).toBeInTheDocument();
    expect(screen.getByText(/everyone runs the same stage today/i)).toBeInTheDocument();
    expect(screen.queryByText(/free run/i)).not.toBeInTheDocument();                  // there is no unranked mode
    expect(screen.queryByRole('group', { name: /game mode/i })).not.toBeInTheDocument();
  });

  it('says so when nobody has posted yet', async () => {
    api.getGameBoard.mockResolvedValue(board({ total: 0, top: [] }));
    renderIt();
    expect(await screen.findByText(/be the first/i)).toBeInTheDocument();
  });

  it('does not let you play without the server: it says so and offers to try again, and then works', async () => {
    api.getGameBoard.mockRejectedValueOnce(new Error('NETWORK'));
    renderIt();
    expect(await screen.findByText(/today's run is not available right now/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Play as Mike' })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByRole('button', { name: 'Play as Mike' })).toBeInTheDocument();
    expect(api.getGameBoard).toHaveBeenCalledTimes(2);
  });

  it('shows a loading message until today\'s board arrives', async () => {
    let done: (b: GameBoard) => void = () => undefined;
    api.getGameBoard.mockReturnValue(new Promise<GameBoard>((r) => { done = r; }));
    renderIt();
    expect(screen.getByText(/loading today's stage/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Play as Mike' })).not.toBeInTheDocument();
    done(board());
    expect(await screen.findByRole('button', { name: 'Play as Mike' })).toBeInTheDocument();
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

  it('makes every run a ranked one: Again starts another run on the server and the best of the day is kept by the server', async () => {
    renderIt();
    const user = userEvent.setup();
    await screen.findByTestId('game-board');
    await user.click(screen.getByRole('button', { name: 'Play as Colin' }));
    await user.keyboard(' ');
    await screen.findByTestId('game-over', {}, { timeout: 9000 });
    await user.click(screen.getByRole('button', { name: /again/i }));
    await waitFor(() => expect(api.startGameRun).toHaveBeenCalledTimes(2));
    expect(api.startGameRun).toHaveBeenLastCalledWith('colin', '2026-12-19');
  }, 20000);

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
