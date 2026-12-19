import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { GameBoard } from '@/lib/types';

const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/lib/auth', () => ({ useAuth: () => auth.value }));
const api = vi.hoisted(() => ({ getGameBoard: vi.fn(), getGameGhost: vi.fn().mockResolvedValue(null), getGameChallenge: vi.fn().mockResolvedValue(null), startGameRun: vi.fn(), submitGameScore: vi.fn() }));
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

beforeEach(() => {
  auth.value = { gameBest: null, saveGameBest: vi.fn().mockResolvedValue(undefined), ensureSession: vi.fn().mockResolvedValue(undefined) };
  api.getGameBoard.mockReset().mockResolvedValue(board()); api.getGameGhost.mockReset().mockResolvedValue(null); api.getGameChallenge.mockReset().mockResolvedValue(null);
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

  const ghost = (name: string, score: number, secs = 10, mine = false) => {
    const samples: number[] = [];
    for (let i = 0; i <= secs * 10; i++) samples.push(Math.round(150 * (i / 10) + 2.25 * (i / 10) ** 2), 154, 0);
    return { name, member: 'emily', score, samples, mine };
  };
  const ID = '3f2c1a9e-5b7d-4c1e-9a3f-0123456789ab';

  it('offers the leader\'s ghost, then your own best once you have one, and lets you switch it off', async () => {
    api.getGameGhost.mockImplementation(async (w: string) => (w === 'leader' ? ghost('NeonEcho01', 612) : null));
    renderIt();
    const user = userEvent.setup();
    const r = await screen.findByTestId('race');
    expect(within(r).getByRole('button', { name: /Leader NeonEcho01 · 612 m/ })).toHaveAttribute('aria-pressed', 'true');      // the default with no best yet
    await user.click(within(r).getByRole('button', { name: /no ghost/i }));
    expect(within(r).getByRole('button', { name: /no ghost/i })).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows no ghost section at all when there is none yet', async () => {
    renderIt();
    await screen.findByTestId('game-board');
    expect(screen.queryByTestId('race')).not.toBeInTheDocument();
  });

  it('races the ghost: shows who you run against, the result against it at the end, and sends your recording when you beat your best', async () => {
    api.getGameGhost.mockImplementation(async (w: string) => (w === 'leader' ? ghost('NeonEcho01', 612) : null));
    renderIt();
    const user = userEvent.setup();
    await screen.findByTestId('race');
    await user.click(screen.getByRole('button', { name: 'Play as Mike' }));
    await user.keyboard(' ');
    expect(await screen.findByTestId('vs')).toHaveTextContent('vs NeonEcho01 · 612 m');
    await screen.findByTestId('game-over', {}, { timeout: 9000 });
    expect(screen.getByTestId('ghost-result')).toHaveTextContent(/m behind NeonEcho01/);
    await waitFor(() => expect(api.submitGameScore).toHaveBeenCalled());
    const rec = api.submitGameScore.mock.calls[0][4] as number[];
    expect(Array.isArray(rec) && rec.length >= 6 && rec.length % 3 === 0).toBe(true);
    expect(api.getGameGhost).toHaveBeenCalledWith('mine');            // reloaded after the run
  }, 15000);

  it('does not send a recording for a run that is not your best of the day', async () => {
    api.getGameBoard.mockResolvedValue(board({ mine: { rank: 1, name: 'LoudRiff12', member: 'mike', score: 99999 } }));
    renderIt();
    const user = userEvent.setup();
    await screen.findByTestId('game-board');
    await user.click(screen.getByRole('button', { name: 'Play as Mike' }));
    await user.keyboard(' ');
    await screen.findByTestId('game-over', {}, { timeout: 9000 });
    await waitFor(() => expect(api.submitGameScore).toHaveBeenCalled());
    expect(api.submitGameScore.mock.calls[0][4]).toBeUndefined();
  }, 15000);

  it('opens a friend\'s challenge from the link, makes it the ghost to race, and runs without it when the link is old', async () => {
    api.getGameChallenge.mockResolvedValue(ghost('CrimsonPick07', 540));
    const { unmount } = renderIt(`/play?c=${ID}`);
    const c = await screen.findByTestId('challenge');
    expect(await within(c).findByText(/CrimsonPick07 challenges you/)).toBeInTheDocument();
    expect(api.getGameChallenge).toHaveBeenCalledWith(ID);
    expect(await screen.findByRole('button', { name: /CrimsonPick07 · 540 m/ })).toHaveAttribute('aria-pressed', 'true');
    unmount();
    api.getGameChallenge.mockResolvedValue(null);
    renderIt(`/play?c=${ID}`);
    expect(await screen.findByText(/that challenge has ended/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play as Mike' })).toBeInTheDocument();      // still playable
  });

  it('ignores a challenge parameter that is not a run id, and asks the server for nothing', async () => {
    renderIt('/play?c=../../etc/passwd');
    await screen.findByTestId('game-board');
    expect(screen.queryByTestId('challenge')).not.toBeInTheDocument();
    expect(api.getGameChallenge).not.toHaveBeenCalled();
  });

  it('puts the run in the share link once it is ranked, so a friend can race it', async () => {
    renderIt();
    const user = userEvent.setup();
    await screen.findByTestId('game-board');
    await user.click(screen.getByRole('button', { name: 'Play as Mike' }));
    await user.keyboard(' ');
    await screen.findByTestId('game-over', {}, { timeout: 9000 });
    await screen.findByText(/you are #4 today/i);
    await user.click(screen.getByTestId('share-run'));
    const t = await screen.findByTestId('share-text');
    expect(t).toHaveTextContent(/race my ghost/i);
    expect(t).toHaveTextContent(/\/play\?c=run-1/);
  }, 15000);
});
