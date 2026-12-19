import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const api = vi.hoisted(() => ({ adminAnalytics: vi.fn(), getAudience: vi.fn(), getStats: vi.fn(), getPulse: vi.fn(), getChampionBoard: vi.fn().mockResolvedValue(null) }));
vi.mock('@/lib/api', () => api);
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ configured: true }) }));

import { AnalyticsPanel } from '@/components/AnalyticsPanel';
import Statistics from '@/pages/Statistics';
import { flag, countryName } from '@/lib/geo';
import { trackingAllowed, externalReferrerHost } from '@/lib/analytics';

const series = [
  { day: '2026-12-16', pageviews: 10, visitors: 6, votes: 2, listens: 1 },
  { day: '2026-12-17', pageviews: 30, visitors: 12, votes: 5, listens: 4 },
];
const data = {
  days: 7, server_now: '2026-12-18T17:00:00Z', online_now: 4, first_event_at: '2026-12-16T01:00:00Z', series,
  countries: [{ country: 'GR', visitors: 9, pageviews: 30, votes: 4 }, { country: 'US', visitors: 3, pageviews: 8, votes: 1 }, { country: '??', visitors: 1, pageviews: 2, votes: 0 }],
  hours: [{ hour: 20, n: 25 }, { hour: 9, n: 15 }],
  devices: [{ name: 'mobile', n: 10 }, { name: 'desktop', n: 5 }], browsers: [{ name: 'chrome', n: 8 }],
  referrers: [{ name: 'reddit.com', n: 3 }], pages: [{ name: '/', n: 30 }],
  previews: [{ title: 'Numb', album: 'Meteora', n: 5 }],
  funnel: { visited: 18, listened: 5, signin_started: 4, signed_in: 3, voted: 7 },
};

beforeEach(() => { vi.clearAllMocks(); api.getPulse.mockResolvedValue(null); });

describe('analytics dashboard', () => {
  it('shows totals, live visitors, countries with flags and the funnel', async () => {
    api.adminAnalytics.mockResolvedValue(data);
    render(<AnalyticsPanel />);
    expect(await screen.findByTestId('kpi-pageviews')).toHaveTextContent('40');
    expect(screen.getByTestId('kpi-visitors')).toHaveTextContent('18');
    expect(screen.getByTestId('kpi-votes')).toHaveTextContent('7');
    expect(screen.getByTestId('online-now')).toHaveTextContent('4 online now');
    const countries = within(screen.getByTestId('admin-countries'));
    expect(countries.getByText('Greece')).toBeInTheDocument();
    expect(countries.getByText('🇬🇷')).toBeInTheDocument();
    expect(countries.getByText('Unknown')).toBeInTheDocument();
    expect(within(screen.getByTestId('funnel')).getByText('Signed in')).toBeInTheDocument();
    expect(screen.getByText(/no cookies, no ip addresses stored/i)).toBeInTheDocument();
  });

  it('reloads for the chosen period', async () => {
    api.adminAnalytics.mockResolvedValue(data);
    render(<AnalyticsPanel />);
    await screen.findByTestId('kpi-pageviews');
    expect(api.adminAnalytics).toHaveBeenLastCalledWith(14);
    await userEvent.click(screen.getByRole('button', { name: '30d' }));
    expect(api.adminAnalytics).toHaveBeenLastCalledWith(30);
  });

  it('shows a readable error instead of blank charts', async () => {
    api.adminAnalytics.mockRejectedValue(new Error('boom'));
    render(<AnalyticsPanel />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});

describe('public "Around the world"', () => {
  const stats = { tournament: { id: 't', name: 'T', status: 'active', total_matchups: 83, completed_matchups: 1 }, total_votes: 5, completed_matchups: 1, songs: 84, songs_alive: 83, stage: 'Round of 84', albums: [] };
  it('lists vote totals per country and says nothing about individuals', async () => {
    api.getStats.mockResolvedValue(stats);
    api.getAudience.mockResolvedValue({ countries: [{ country: 'BR', votes: 3 }, { country: 'DE', votes: 2 }], unknown_votes: 0, total_votes: 5 });
    render(<MemoryRouter><Statistics /></MemoryRouter>);
    const box = await screen.findByTestId('audience');
    expect(box).toHaveTextContent('2 countries');
    expect(within(box).getByText('Brazil')).toBeInTheDocument();
    expect(box).toHaveTextContent(/never linked to who cast it/i);
  });
  it('hides the section until a vote has a known country', async () => {
    api.getStats.mockResolvedValue(stats);
    api.getAudience.mockResolvedValue({ countries: [], unknown_votes: 2, total_votes: 2 });
    render(<MemoryRouter><Statistics /></MemoryRouter>);
    await screen.findByTestId('album-bars');
    expect(screen.queryByTestId('audience')).toBeNull();
  });
});

describe('tracking client', () => {
  it('respects Do Not Track, Global Privacy Control and development mode', () => {
    expect(trackingAllowed({ dev: false, dnt: null, gpc: false })).toBe(true);
    expect(trackingAllowed({ dev: false, dnt: '0' })).toBe(true);
    expect(trackingAllowed({ dev: true })).toBe(false);
    expect(trackingAllowed({ dev: false, dnt: '1' })).toBe(false);
    expect(trackingAllowed({ dev: false, gpc: true })).toBe(false);
  });
  it('reports only external referrer hosts', () => {
    expect(externalReferrerHost('https://www.reddit.com/r/linkinpark/comments/x?utm=1', 'sppant.github.io')).toBe('reddit.com');
    expect(externalReferrerHost('https://sppant.github.io/lp-showdown/', 'sppant.github.io')).toBeUndefined();
    expect(externalReferrerHost('', 'x.io')).toBeUndefined();
    expect(externalReferrerHost('not a url', 'x.io')).toBeUndefined();
  });
  it('turns country codes into flags and names', () => {
    expect(flag('GR')).toBe('🇬🇷'); expect(flag('??')).toBe('🌐');
    expect(countryName('JP')).toBe('Japan'); expect(countryName('??')).toBe('Unknown');
  });
});

describe('public community pulse', () => {
  const stats = { tournament: { id: 't', name: 'T', status: 'active', total_matchups: 83, completed_matchups: 1 }, total_votes: 5, completed_matchups: 1, songs: 84, songs_alive: 83, stage: 'Round of 84', albums: [] };
  it('shows aggregate fan stats to everyone, with no admin-only breakdowns', async () => {
    api.getStats.mockResolvedValue(stats);
    api.getAudience.mockResolvedValue({ countries: [], unknown_votes: 0, total_votes: 0 });
    api.getPulse.mockResolvedValue({ days: 14, online_now: 1, countries_count: 3, series, hours: data.hours, previews: data.previews });
    render(<MemoryRouter><Statistics /></MemoryRouter>);
    expect(await screen.findByTestId('pulse')).toHaveTextContent('3 countries');
    expect(screen.getByTestId('pulse-online')).toHaveTextContent('1 fan here now');
    expect(screen.getByTestId('pulse-fans')).toHaveTextContent('18');
    expect(screen.getByTestId('pulse-votes')).toHaveTextContent('7');
    expect(screen.queryByText(/devices|browsers|traffic sources|funnel/i)).toBeNull();
  });
  it('stays hidden until there is some traffic', async () => {
    api.getStats.mockResolvedValue(stats);
    api.getAudience.mockResolvedValue({ countries: [], unknown_votes: 0, total_votes: 0 });
    api.getPulse.mockResolvedValue({ days: 14, online_now: 0, countries_count: 0, series: series.map((s) => ({ ...s, pageviews: 0, visitors: 0, votes: 0, listens: 0 })), hours: [], previews: [] });
    render(<MemoryRouter><Statistics /></MemoryRouter>);
    await screen.findByTestId('album-bars');
    expect(screen.queryByTestId('pulse')).toBeNull();
  });
});

describe('album survival headline', () => {
  const base = { tournament: { id: 't', name: 'T', status: 'active', total_matchups: 83, completed_matchups: 4 }, total_votes: 5, completed_matchups: 4, songs: 84, songs_alive: 80, stage: 'Round of 84' };
  const alb = (album: string, release_year: number, entered: number, alive: number, wins = 0) => ({ album, release_year, entered, alive, wins });
  const show = async (albums: ReturnType<typeof alb>[]) => {
    api.getStats.mockResolvedValue({ ...base, albums, best_album: albums[0] });
    api.getAudience.mockResolvedValue(null);
    render(<MemoryRouter><Statistics /></MemoryRouter>);
    await screen.findByTestId('album-bars');
  };

  it('says "tied" and marks every tied album, instead of crowning one', async () => {
    await show([alb('Hybrid Theory', 2000, 11, 11, 2), alb('Meteora', 2003, 11, 11, 1), alb('Living Things', 2012, 11, 10)]);
    expect(screen.getByText(/tied for the most songs still alive \(11 each\)/i)).toBeInTheDocument();
    expect(screen.queryByText(/most successful/i)).toBeNull();
    expect(screen.getAllByTestId('album-lead').map((n) => n.textContent)).toEqual(['Tied lead', 'Tied lead']);
  });

  it('names one leader when there is no tie', async () => {
    await show([alb('Hybrid Theory', 2000, 11, 11), alb('Meteora', 2003, 11, 10)]);
    expect(screen.getByText(/most songs still alive:/i)).toHaveTextContent('Hybrid Theory');
    expect(screen.getAllByTestId('album-lead').map((n) => n.textContent)).toEqual(['Leads']);
  });

  it('declares no leader before the first elimination', async () => {
    await show([alb('Hybrid Theory', 2000, 11, 11), alb('Meteora', 2003, 17, 17)]);
    expect(screen.getByText(/nobody has been eliminated yet/i)).toBeInTheDocument();
    expect(screen.queryByTestId('album-lead')).toBeNull();
  });

  it('collapses a many-way tie into a count instead of listing every album', async () => {
    await show([alb('A', 2000, 10, 9), alb('B', 2003, 10, 9), alb('C', 2007, 10, 9), alb('D', 2010, 10, 9), alb('E', 2012, 10, 8)]);
    expect(screen.getByText(/4 albums are tied for the most songs still alive \(9 each\)/i)).toBeInTheDocument();
  });
});
