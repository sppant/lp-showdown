import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/lib/errors';
import { home, matchup, songA, songB, tournament } from './fixtures';

const api = vi.hoisted(() => ({ getHome: vi.fn(), castVote: vi.fn(), getPulse: vi.fn(), getMatchupCountries: vi.fn(), getPredictionStats: vi.fn(), makePrediction: vi.fn(), getChampionBoard: vi.fn().mockResolvedValue(null), pickChampion: vi.fn(), getSongs: vi.fn() }));
vi.mock('@/lib/api', () => api);

const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/lib/auth', () => ({ useAuth: () => auth.value }));

import Home from '@/pages/Home';

const signedOut = () => (auth.value = { configured: true, loading: false, email: null, userId: null, isAnonymous: false, isAdmin: false, ensureSession: vi.fn().mockResolvedValue(undefined), signInWithEmail: vi.fn(), verifyCode: vi.fn(), signOut: vi.fn() });
const signedIn = () => (auth.value = { ...auth.value, email: 'fan@example.com' });

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-12-18T17:00:00Z') });
  vi.clearAllMocks();
  signedOut();
});
afterEach(() => vi.useRealTimers());

const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

describe('Home — loading and error states', () => {
  it('shows a loading skeleton first', async () => {
    api.getHome.mockReturnValue(new Promise(() => {}));
    render(<MemoryRouter><Home /></MemoryRouter>);
    expect(screen.getByRole('status', { name: /loading matchup/i })).toBeInTheDocument();
  });

  it('shows an error with a working retry', async () => {
    api.getHome.mockRejectedValueOnce(new ApiError('NETWORK')).mockResolvedValueOnce(home());
    render(<MemoryRouter><Home /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent(/cannot reach the server/i);
    await user().click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByRole('heading', { name: 'Breaking the Habit' })).toBeInTheDocument();
  });

  it('explains when the backend is not configured', async () => {
    auth.value = { ...auth.value, configured: false };
    api.getHome.mockRejectedValue(new ApiError('NOT_CONFIGURED'));
    render(<MemoryRouter><Home /></MemoryRouter>);
    expect(await screen.findByText(/backend not connected/i)).toBeInTheDocument();
  });

  it('shows a friendly state before the tournament exists', async () => {
    api.getHome.mockResolvedValue({ server_now: '2026-12-18T17:00:00Z', tournament: null, current: null, previous: null });
    render(<MemoryRouter><Home /></MemoryRouter>);
    expect(await screen.findByText(/hasn’t started/i)).toBeInTheDocument();
  });
});

describe('Home — play a game', () => {
  it('shows an obvious Play a game button that links to the game, even before the matchup loads', async () => {
    api.getHome.mockReturnValue(new Promise(() => {}));
    render(<MemoryRouter><Home /></MemoryRouter>);
    const cta = screen.getByTestId('play-cta');
    expect(cta).toHaveTextContent(/play a game/i);
    expect(cta).toHaveAttribute('href', '/play');
  });
});

describe('Home — the daily matchup', () => {
  it('renders both songs, hero status, deadline and total votes (no distribution before voting)', async () => {
    api.getHome.mockResolvedValue(home());
    render(<MemoryRouter><Home /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: /which song deserves to survive/i })).toBeInTheDocument();
    for (const s of [songA, songB]) {
      expect(screen.getByRole('heading', { name: s.title })).toBeInTheDocument();
      expect(screen.getByText(new RegExp(`${s.album} · ${s.release_year}`))).toBeInTheDocument();
    }
    expect(screen.getAllByRole('button', { name: /^vote for/i })).toHaveLength(2);
    const hero = screen.getByTestId('hero-status');
    expect(hero).toHaveTextContent('12 / 83');
    expect(hero).toHaveTextContent(/round of 84/i);
    expect(hero).toHaveTextContent(/voting open/i);
    expect(screen.getByTestId('total-votes')).toHaveTextContent('40');
    expect(screen.queryByTestId('percent')).toBeNull();           // no percentages before voting
    expect(screen.getByTestId('voting-info')).toHaveTextContent(/Dec 19, 12:00 AM EST/); // Eastern Time deadline
  });

  it('counts down to the server deadline (17:00Z → 05:00Z next day = 12 h)', async () => {
    api.getHome.mockResolvedValue(home());
    render(<MemoryRouter><Home /></MemoryRouter>);
    await screen.findByTestId('voting-info');
    expect(screen.getByTestId('countdown')).toHaveAttribute('data-text', '12:00:00');
  });

  it('lets a visitor vote without signing in: a session is created on the first tap, then the vote is cast', async () => {
    api.getHome.mockResolvedValue(home());
    api.castVote.mockResolvedValue(matchup({ my_vote: 'a' }));
    render(<MemoryRouter><Home /></MemoryRouter>);
    await user().click((await screen.findAllByRole('button', { name: /^vote for breaking/i }))[0]);
    expect(auth.value.ensureSession).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(api.castVote).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('never shows a sign-in: if the voting session cannot be created, the fan sees a plain error', async () => {
    api.getHome.mockResolvedValue(home());
    auth.value.ensureSession = vi.fn().mockRejectedValue(new ApiError('AUTH_REQUIRED'));
    render(<MemoryRouter><Home /></MemoryRouter>);
    await user().click((await screen.findAllByRole('button', { name: /^vote for breaking/i }))[0]);
    expect(await screen.findByRole('alert')).toHaveTextContent(/temporarily unavailable/i);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText(/sign in/i)).toBeNull();
    expect(api.castVote).not.toHaveBeenCalled();
  });

  it('lets a signed-in user vote and then shows the confirmation with percentages and totals', async () => {
    signedIn();
    api.getHome.mockResolvedValue(home());
    api.castVote.mockResolvedValue(matchup({ my_vote: 'a', total_votes: 41, results: { votes_a: 31, votes_b: 10 } }));
    render(<MemoryRouter><Home /></MemoryRouter>);
    await user().click((await screen.findAllByRole('button', { name: /^vote for breaking/i }))[0]);
    expect(api.castVote).toHaveBeenCalledWith('m1', 'a');
    expect(await screen.findByText(/your vote has been counted/i)).toBeInTheDocument();
    const pcts = screen.getAllByTestId('percent').map((n) => n.textContent);
    expect(pcts).toEqual(['76%', '24%']);
    expect(pcts.reduce((s, p) => s + parseInt(p!, 10), 0)).toBe(100);
    expect(screen.getByText('Your pick')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^vote for/i })).toBeNull(); // voting UI replaced
    expect(screen.getAllByText(/41/).length).toBeGreaterThan(0);
  });

  it('shows results on load for a user who already voted, and handles a 0-vote edge gracefully', async () => {
    signedIn();
    api.getHome.mockResolvedValue(home({ current: matchup({ my_vote: 'b', total_votes: 0, results: { votes_a: 0, votes_b: 0 } }) }));
    render(<MemoryRouter><Home /></MemoryRouter>);
    expect(await screen.findByText(/your vote has been counted/i)).toBeInTheDocument();
    expect(screen.getAllByTestId('percent').map((n) => n.textContent)).toEqual(['—', '—']);
  });

  it('shows a server error when the vote is rejected (e.g. duplicate) and keeps the buttons', async () => {
    signedIn();
    api.getHome.mockResolvedValue(home());
    api.castVote.mockRejectedValue(new ApiError('ALREADY_VOTED'));
    render(<MemoryRouter><Home /></MemoryRouter>);
    await user().click((await screen.findAllByRole('button', { name: /^vote for breaking/i }))[0]);
    expect(await screen.findByRole('alert')).toHaveTextContent(/already voted/i);
    expect(screen.getAllByRole('button', { name: /^vote for/i })).toHaveLength(2);
  });

  it('disables voting once the deadline has passed on the clock, even before the server closes it', async () => {
    api.getHome.mockResolvedValue(home({ server_now: '2026-12-19T05:00:05Z', current: matchup({ ends_at: '2026-12-19T05:00:00Z' }) }));
    vi.setSystemTime(new Date('2026-12-19T05:00:05Z'));
    render(<MemoryRouter><Home /></MemoryRouter>);
    await waitFor(() => expect(screen.getAllByText(/voting closed/i).length).toBeGreaterThan(0));
    expect(screen.queryByRole('button', { name: /^vote for/i })).toBeNull();
    expect(screen.getByTestId('countdown')).toHaveAttribute('data-text', '00:00:00');
  });

  it('shows paused and not-yet-open states', async () => {
    api.getHome.mockResolvedValue(home({ current: matchup({ voting_open: false, voting_paused: true }) }));
    const { unmount } = render(<MemoryRouter><Home /></MemoryRouter>);
    expect((await screen.findAllByText(/voting paused/i)).length).toBeGreaterThan(0);
    unmount();
    api.getHome.mockResolvedValue(home({ current: matchup({ status: 'scheduled', voting_open: false, starts_at: null, ends_at: null }) }));
    render(<MemoryRouter><Home /></MemoryRouter>);
    expect((await screen.findAllByText(/opens soon/i)).length).toBeGreaterThan(0);
  });

  it('presents final results publicly for a finalized matchup and the champion when complete', async () => {
    api.getHome.mockResolvedValue(home({
      tournament: { ...tournament, status: 'completed', champion: songA, completed_matchups: 83 }, current: null,
      previous: matchup({ status: 'finalized', voting_open: false, winner_song_id: 'a', loser_song_id: 'b', results: { votes_a: 6, votes_b: 4 }, total_votes: 10 }),
    }));
    render(<MemoryRouter><Home /></MemoryRouter>);
    expect(await screen.findByText('★ Champion')).toBeInTheDocument();
    expect(within(screen.getByTestId('hero-status')).getByText(/champion crowned/i)).toBeInTheDocument();
    expect(screen.getByTestId('side-reveal')).toHaveTextContent(/advanced over.*60% – 40%/);
  });

  it('stacks the two songs on mobile and side by side from md up, with a VS marker', async () => {
    api.getHome.mockResolvedValue(home());
    render(<MemoryRouter><Home /></MemoryRouter>);
    const grid = await screen.findByTestId('matchup-grid');
    expect(grid.className).toMatch(/\bgrid-cols-1\b/);
    expect(grid.className).toMatch(/\bmd:grid-cols-2\b/);
    expect(within(grid).getAllByTestId('song-panel')).toHaveLength(2);
    expect(within(grid).getByText('VS')).toBeInTheDocument();
  });
});

describe('Home — which song you voted for', () => {
  // The real database gives every song a unique id, and my_vote is that id. The shared fixtures use the ids 'a' and 'b',
  // which once let a wrong comparison pass, so these use ids like the real ones.
  const first = { ...songA, id: '7b0c3f5e-1d1a-4a57-9a8e-000000000001' };
  const second = { ...songB, id: '7b0c3f5e-1d1a-4a57-9a8e-000000000002' };

  for (const [label, voted, other] of [['the first song', first, second], ['the second song', second, first]] as const) {
    it(`shows ${label} in both the confirmation and the side card when that is the one you picked`, async () => {
      signedIn();
      api.getHome.mockResolvedValue(home({ current: matchup({ song_a: first, song_b: second, my_vote: voted.id, total_votes: 16, results: { votes_a: 14, votes_b: 2 } }) }));
      render(<MemoryRouter><Home /></MemoryRouter>);
      const confirm = await screen.findByText(/your vote has been counted/i);
      const box = confirm.closest('[role="status"]') as HTMLElement;
      expect(within(box).getByText('You picked').parentElement).toHaveTextContent(voted.title);
      expect(within(box).getByText('You picked').parentElement).not.toHaveTextContent(other.title);
      const side = screen.getByTestId('side-pick');
      expect(side).toHaveTextContent(voted.title);
      expect(side).not.toHaveTextContent(other.title);
    });
  }
});
