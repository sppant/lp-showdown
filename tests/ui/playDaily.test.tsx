import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AllTimeBoard, GameBoard } from '@/lib/types';

const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/lib/auth', () => ({ useAuth: () => auth.value }));
const api = vi.hoisted(() => ({ getGameBoard: vi.fn(), getGameAlltime: vi.fn(), startGameRun: vi.fn(), submitGameScore: vi.fn() }));
vi.mock('@/lib/api', () => api);
vi.mock('@/lib/shareRun', async (orig) => ({ ...(await orig<typeof import('@/lib/shareRun')>()), renderRunPng: vi.fn().mockResolvedValue(new Blob(['x'], { type: 'image/png' })) }));

import Play from '@/pages/Play';

const board = (over: Partial<GameBoard> = {}): GameBoard => ({
  day: '2026-12-19', total: 3, my_name: 'LoudRiff12', mine: null,
  top: [
    { rank: 1, name: 'NeonEcho01', member: 'emily', score: 612, mine: false },
    { rank: 2, name: 'CrimsonPick07', member: 'joe', score: 540, mine: false },
    { rank: 3, name: 'DustyAmp88', member: 'mike', score: 431, mine: false },
  ], ...over,
});

const alltimeBoard = (over: Partial<AllTimeBoard> = {}): AllTimeBoard => ({
  total: 14, mine: null,
  top: [
    { rank: 1, name: 'SilentSpark92', member: 'joe', score: 10273, day: '2026-12-14', mine: false },
    { rank: 2, name: 'BurningStrobe73', member: 'mike', score: 7161, day: '2026-12-11', mine: false },
  ], ...over,
});

beforeEach(() => {
  api.getGameAlltime.mockReset().mockResolvedValue(alltimeBoard());
  auth.value = { gameBest: null, saveGameBest: vi.fn().mockResolvedValue(undefined), ensureSession: vi.fn().mockResolvedValue(undefined) };
  api.getGameBoard.mockReset().mockResolvedValue(board());
  api.startGameRun.mockReset().mockResolvedValue('run-1');
  api.submitGameScore.mockReset().mockImplementation(async (_r: string, score: number) => board({ mine: { rank: 4, name: 'LoudRiff12', member: 'mike', score }, total: 4 }));
});
const renderIt = (url = '/play') => render(<MemoryRouter initialEntries={[url]}><Play /></MemoryRouter>);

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

  it("shows today's three goals before you play, and the same goals under the stage afterwards", async () => {
    renderIt();
    const user = userEvent.setup();
    const g = await screen.findByTestId('goals');
    expect(within(g).getAllByRole('listitem')).toHaveLength(3);
    expect(within(g).getByTestId('goals-count')).toHaveTextContent('0 of 3 done');
    await user.click(screen.getByRole('button', { name: 'Play as Mike' }));
    expect(screen.getByTestId('goals')).toBeInTheDocument();
  });

  it('says what ended the run and how far from your best and the next rank, then keeps the run in your goals and streak', async () => {
    const saved = vi.fn().mockResolvedValue(undefined);
    auth.value = { ...auth.value, saveGameSaved: saved };
    renderIt();
    const user = userEvent.setup();
    await screen.findByTestId('game-board');
    await user.click(screen.getByRole('button', { name: 'Play as Brad' }));
    await user.keyboard(' ');
    await screen.findByTestId('game-over', {}, { timeout: 9000 });
    expect(screen.getByTestId('cause')).toHaveTextContent(/hit the gear|ran into a wall|fell in a gap/i);
    expect(screen.getByTestId('best-line')).toHaveTextContent(/new best/i);
    await waitFor(() => expect(saved).toHaveBeenCalled());
    const [next] = saved.mock.calls[0];
    expect(next.progress.day).toBe('2026-12-19'); expect(next.progress.runs).toBe(1); expect(next.progress.best).toBeGreaterThan(10);
    expect(next.streak).toEqual({ last: '2026-12-19', n: 1 });
    expect(await screen.findByTestId('next-rank')).toHaveTextContent(/m to pass #\d/);
    expect(screen.getByTestId('streak')).toHaveTextContent('1-day streak');
  }, 15000);

  it('has a sound switch that is on at first and can be turned off and on', async () => {
    renderIt();
    const user = userEvent.setup();
    await screen.findByTestId('game-board');
    await user.click(screen.getByRole('button', { name: 'Play as Mike' }));
    const b = screen.getByTestId('sound');
    expect(b).toHaveTextContent('Sound on');
    await user.click(b); expect(b).toHaveTextContent('Sound off');
    await user.click(b); expect(b).toHaveTextContent('Sound on');
  });

  it('lets you use the run trails your lifetime picks have unlocked, and keeps the locked ones locked', async () => {
    const saved = vi.fn().mockResolvedValue(undefined);
    auth.value = { ...auth.value, saveGameSaved: saved, gameSaved: { progress: { day: '2026-12-19', best: 0, picks: 0, perfects: 0, closes: 0, bounces: 0, powers: 0, runs: 0 }, streak: null, picks: 120 } };
    renderIt();
    const user = userEvent.setup();
    const t = await screen.findByTestId('trails');
    expect(within(t).getByTestId('lifetime-picks')).toHaveTextContent('120 picks');
    expect(t.querySelector('[data-trail="gold"]')).not.toBeDisabled();
    expect(t.querySelector('[data-trail="ember"]')).toBeDisabled();
    expect(t.querySelector('[data-trail="dust"]')).toHaveAttribute('aria-pressed', 'true');
    await user.click(t.querySelector('[data-trail="gold"]') as HTMLElement);
    expect(t.querySelector('[data-trail="gold"]')).toHaveAttribute('aria-pressed', 'true');
    expect(saved.mock.calls.at(-1)![0]).toMatchObject({ trail: 'gold', picks: 120 });
    expect(within(t).getByText(/30 more picks unlocks Ember/i)).toBeInTheDocument();
  });

  it('opens a share card for your run after it ends, with the words ready for X', async () => {
    renderIt();
    const user = userEvent.setup();
    await screen.findByTestId('game-board');
    await user.click(screen.getByRole('button', { name: 'Play as Mike' }));
    await user.keyboard(' ');
    await screen.findByTestId('game-over', {}, { timeout: 9000 });
    await user.click(screen.getByTestId('share-run'));
    expect(await screen.findByRole('heading', { name: /share this run/i })).toBeInTheDocument();
    expect(await screen.findByTestId('share-text')).toHaveTextContent(/I ran \d+ m as Mike in today's LP Showdown Stage Hop/);
    expect(screen.getByTestId('share-x')).toBeInTheDocument();
  }, 15000);

  it('opens for a returning player (saved streak, goals and picks) while today\'s board is still loading, and then shows their streak', async () => {
    auth.value = { ...auth.value, gameSaved: { progress: { day: '2026-12-19', best: 50, picks: 3, perfects: 0, closes: 0, bounces: 0, powers: 0, runs: 2 }, streak: { last: '2026-12-19', n: 3 }, picks: 80, trail: 'gold' } };
    let done: (b: GameBoard) => void = () => undefined;
    api.getGameBoard.mockReturnValue(new Promise<GameBoard>((r) => { done = r; }));
    renderIt();
    expect(screen.getByText(/loading today's stage/i)).toBeInTheDocument();           // the first paint: no day yet, saved data present
    done(board());
    expect(await screen.findByTestId('streak')).toHaveTextContent('3-day streak');
    expect(screen.getByTestId('lifetime-picks')).toHaveTextContent('80 picks');
  });

  describe('the all-time top 10', () => {
    it('is a tab next to today, asks the server only when you open it, and lists each player once with their best and the day', async () => {
      renderIt();
      const user = userEvent.setup();
      await screen.findByTestId('game-board');
      expect(api.getGameAlltime).not.toHaveBeenCalled();
      expect(screen.getByTestId('tab-today')).toHaveAttribute('aria-selected', 'true');
      await user.click(screen.getByTestId('tab-alltime'));
      const b = await screen.findByTestId('alltime-board');
      expect(api.getGameAlltime).toHaveBeenCalledTimes(1);
      expect(within(b).getByText('SilentSpark92')).toBeInTheDocument();
      expect(within(b).getByText(/10273/)).toBeInTheDocument();
      expect(within(b).getByText(/Mr Hahn · /)).toBeInTheDocument();
      expect(within(b).getByText(/14 runners ever/)).toBeInTheDocument();
      expect(screen.queryByTestId('game-board')).not.toBeInTheDocument();
      await user.click(screen.getByTestId('tab-today'));
      expect(await screen.findByTestId('game-board')).toBeInTheDocument();
    });
    it('marks your row, and shows your place when you are below the top ten', async () => {
      api.getGameAlltime.mockResolvedValue(alltimeBoard({ mine: { rank: 23, name: 'LoudRiff12', member: 'mike', score: 412, day: '2026-12-19' } }));
      renderIt(); const user = userEvent.setup();
      await screen.findByTestId('game-board'); await user.click(screen.getByTestId('tab-alltime'));
      expect(await screen.findByText(/#23/)).toBeInTheDocument();
      expect(screen.getByText(/LoudRiff12 · 412 m/)).toBeInTheDocument();
    });
    it('says so when nobody is on it yet, and says so (and tries again on the next open) when it cannot load', async () => {
      api.getGameAlltime.mockResolvedValueOnce(alltimeBoard({ total: 0, top: [] }));
      renderIt(); const user = userEvent.setup();
      await screen.findByTestId('game-board'); await user.click(screen.getByTestId('tab-alltime'));
      expect(await screen.findByText(/nobody is on the all-time board yet/i)).toBeInTheDocument();
      cleanup();
      api.getGameAlltime.mockReset().mockRejectedValueOnce(new Error('down')).mockResolvedValue(alltimeBoard());
      renderIt();
      await screen.findByTestId('game-board'); await user.click(screen.getByTestId('tab-alltime'));
      expect(await screen.findByTestId('alltime-error')).toBeInTheDocument();
      await user.click(screen.getByTestId('tab-today')); await user.click(screen.getByTestId('tab-alltime'));
      expect(await screen.findByTestId('alltime-board')).toBeInTheDocument();
    });
    it('refreshes after a ranked run if you have it open, so a new best shows up', async () => {
      renderIt(); const user = userEvent.setup();
      await screen.findByTestId('game-board'); await user.click(screen.getByTestId('tab-alltime')); await screen.findByTestId('alltime-board');
      await user.click(screen.getByRole('button', { name: 'Play as Dave' }));
      await user.keyboard(' ');
      await screen.findByTestId('game-over', {}, { timeout: 9000 });
      await waitFor(() => expect(api.getGameAlltime.mock.calls.length).toBeGreaterThanOrEqual(2));
    }, 15000);
  });

  it('never runs the game backwards because the animation clock and performance.now() disagree: standing still stays safe for a moment, whatever the gap', async () => {
    // In a browser the two clocks are only a frame apart, but in a long-lived process they can be seconds apart. The first step used to be the
    // difference between them, so a gap pushed the whole stage out from under the runner at once.
    for (const behind of [400, 8000, 30000]) {
      const orig = window.requestAnimationFrame.bind(window);
      const spy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => orig((t) => cb(t - behind)));
      try {
        renderIt(); const user = userEvent.setup();
        await screen.findByTestId('game-board'); await user.click(screen.getByRole('button', { name: 'Play as Mike' }));
        await user.keyboard(' ');
        await waitFor(() => expect(api.startGameRun).toHaveBeenCalled());
        await new Promise((r) => setTimeout(r, 900));
        expect(screen.queryByTestId('game-over')).not.toBeInTheDocument();       // the first platform is long and safe
      } finally { spy.mockRestore(); cleanup(); }
    }
  }, 20000);

  describe('duck', () => {
    it('tells you about it before the run, and shows a hold-to-duck button while you run (not before)', async () => {
      renderIt(); const user = userEvent.setup();
      await screen.findByTestId('game-board'); await user.click(screen.getByRole('button', { name: 'Play as Mike' }));
      expect(screen.getByTestId('duck-hint')).toHaveTextContent(/↓ or S to duck/i);
      expect(screen.queryByTestId('duck')).not.toBeInTheDocument();
      await user.keyboard(' ');
      expect(await screen.findByTestId('duck')).toHaveAccessibleName(/duck/i);
      expect(screen.queryByTestId('duck-hint')).not.toBeInTheDocument();
    });
    it('the keys and the button do not start, jump or break the run; the page still ends the run normally', async () => {
      renderIt(); const user = userEvent.setup();
      await screen.findByTestId('game-board'); await user.click(screen.getByRole('button', { name: 'Play as Dave' }));
      await user.keyboard(' ');
      const btn = await screen.findByTestId('duck');
      fireEvent.pointerDown(btn, { pointerId: 7 }); fireEvent.pointerUp(btn, { pointerId: 7 });
      await user.keyboard('{ArrowDown>}'); await user.keyboard('{/ArrowDown}'); await user.keyboard('s');
      await screen.findByTestId('game-over', {}, { timeout: 9000 });
      expect(screen.queryByTestId('duck')).not.toBeInTheDocument();
      await waitFor(() => expect(api.submitGameScore).toHaveBeenCalledTimes(1));
    }, 15000);
  });
});
