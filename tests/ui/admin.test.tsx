import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/lib/auth', () => ({ useAuth: () => auth.value }));
const api = vi.hoisted(() => ({
  adminOverview: vi.fn(), adminImportSongs: vi.fn(), adminInitialize: vi.fn(), adminSetPaused: vi.fn(),
  adminRunFinalization: vi.fn(), adminReset: vi.fn(), adminAnalytics: vi.fn(),
}));
vi.mock('@/lib/api', () => api);

import Admin from '@/pages/Admin';

const base = { configured: true, loading: false, signInWithEmail: vi.fn(), verifyCode: vi.fn(), signOut: vi.fn() };
beforeEach(() => { vi.clearAllMocks(); api.adminAnalytics.mockReturnValue(new Promise(() => {})); });

describe('Admin page gating', () => {
  it('shows no controls to signed-out visitors', () => {
    auth.value = { ...base, email: null, isAdmin: false };
    render(<MemoryRouter><Admin /></MemoryRouter>);
    expect(screen.getByRole('button', { name: /^sign in$/i })).toBeInTheDocument();
    expect(screen.queryByText(/force-close/i)).toBeNull();
    expect(api.adminOverview).not.toHaveBeenCalled();
  });

  it('shows "not authorized" to signed-in non-admins and never calls admin RPCs', () => {
    auth.value = { ...base, email: 'fan@example.com', isAdmin: false };
    render(<MemoryRouter><Admin /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: /not authorized/i })).toBeInTheDocument();
    expect(api.adminOverview).not.toHaveBeenCalled();
  });

  it('shows the dashboard to admins, with live totals', async () => {
    auth.value = { ...base, email: 'admin@example.com', isAdmin: true };
    const { matchup, tournament } = await import('./fixtures');
    api.adminOverview.mockResolvedValue({
      server_now: '2026-12-18T17:00:00Z', tournament, tournament_config: null, current: matchup(), live: { votes_a: 7, votes_b: 3 },
      recent: [], scheduled_remaining: 70, songs_total: 100, songs_active: 100, songs: [], cron_scheduled: true,
      last_tick_at: '2026-12-18T16:59:30Z', last_tick_result: { finalized: 0, opened: 0 },
    });
    render(<MemoryRouter><Admin /></MemoryRouter>);
    expect(await screen.findByTestId('live-totals')).toHaveTextContent('7');
    expect(screen.getByText(/force-close current matchup/i)).toBeInTheDocument();
    expect(screen.getByText(/last run 30s ago/i)).toBeInTheDocument();
  });
});
