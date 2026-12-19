import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/lib/auth', () => ({ useAuth: () => auth.value }));
const api = vi.hoisted(() => ({ deleteMyAccount: vi.fn() }));
vi.mock('@/lib/api', () => api);

import Privacy from '@/pages/Privacy';
import Terms from '@/pages/Terms';
import { Footer } from '@/components/Footer';

const base = { configured: true, loading: false, isAdmin: false, signOut: vi.fn() };
beforeEach(() => { vi.clearAllMocks(); api.deleteMyAccount.mockResolvedValue(undefined); });

describe('legal pages', () => {
  it('states what is collected, that no cookies are set, and who handles data', () => {
    auth.value = { ...base, email: null };
    render(<MemoryRouter><Privacy /></MemoryRouter>);
    expect(screen.getByText(/we set/i)).toHaveTextContent(/no cookies/i);
    for (const t of [/supabase/i, /github pages/i, /youtube/i, /do not track/i, /12 months/i, /children/i]) expect(screen.getAllByText(t).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: /github\.com\/sppant\/lp-showdown\/issues/i })).toBeInTheDocument();
  });

  it('lets a signed-in fan delete their account after a confirmation step', async () => {
    auth.value = { ...base, email: 'fan@example.com' };
    render(<MemoryRouter><Privacy /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: /delete my account/i }));
    expect(api.deleteMyAccount).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /yes, delete everything/i }));
    expect(api.deleteMyAccount).toHaveBeenCalledOnce();
    expect(base.signOut).toHaveBeenCalled();
    expect(await screen.findByText(/have been deleted/i)).toBeInTheDocument();
  });

  it('does not offer deletion to administrators or signed-out visitors', () => {
    auth.value = { ...base, email: 'admin@example.com', isAdmin: true };
    const { unmount } = render(<MemoryRouter><Privacy /></MemoryRouter>);
    expect(screen.queryByRole('button', { name: /delete my account/i })).toBeNull();
    unmount();
    auth.value = { ...base, email: null };
    render(<MemoryRouter><Privacy /></MemoryRouter>);
    expect(screen.queryByRole('button', { name: /delete my account/i })).toBeNull();
  });

  it('carries the fan-project and takedown notices, and the footer links to both pages', () => {
    render(<MemoryRouter><Terms /><Footer /></MemoryRouter>);
    expect(screen.getAllByText(/not affiliated with/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/rights holder/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
    expect(screen.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', '/terms');
    expect(screen.queryByText(/no official cover art is used/i)).toBeNull();
  });
});

describe('footer', () => {
  it('has no link to the source code repository', () => {
    const { container } = render(<MemoryRouter><Footer /></MemoryRouter>);
    expect(container.querySelector('a[href*="github.com"]')).toBeNull();
    expect(screen.queryByText(/source/i)).toBeNull();
  });
});

describe('no fan sign-in', () => {
  it('the header offers no sign-in or sign-out, only an Admin link for organizers', async () => {
    const { Header } = await import('@/components/Header');
    auth.value = { ...base, email: null, isAdmin: false };
    const { unmount } = render(<MemoryRouter><Header /></MemoryRouter>);
    expect(screen.queryByRole('button', { name: /sign in|sign out/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /admin/i })).toBeNull();
    unmount();
    auth.value = { ...base, email: 'admin@example.com', isAdmin: true };
    render(<MemoryRouter><Header /></MemoryRouter>);
    expect(screen.getByRole('link', { name: /admin/i })).toBeInTheDocument();
  });
});
