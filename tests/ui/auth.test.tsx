import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const auth = vi.hoisted(() => ({
  value: { configured: true, loading: false, email: null as string | null, isAdmin: false,
    signInWithEmail: vi.fn(), verifyCode: vi.fn(), signOut: vi.fn() },
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => auth.value }));

import { AuthDialog } from '@/components/AuthDialog';

beforeEach(() => {
  auth.value.email = null;
  auth.value.signInWithEmail = vi.fn().mockResolvedValue(undefined);
  auth.value.verifyCode = vi.fn().mockResolvedValue(undefined);
});

describe('passwordless authentication flow', () => {
  it('sends a magic link, then accepts the emailed code', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><AuthDialog open onClose={() => {}} /></MemoryRouter>);
    await user.type(screen.getByLabelText(/email address/i), 'fan@example.com');
    await user.click(screen.getByRole('button', { name: /email me a sign-in link/i }));
    expect(auth.value.signInWithEmail).toHaveBeenCalledWith('fan@example.com');
    expect(await screen.findByRole('status')).toHaveTextContent('fan@example.com');
    expect(screen.getByTestId('spam-hint')).toHaveTextContent(/spam or promotions folder/i);

    await user.type(screen.getByLabelText(/sign-in code/i), '123456');
    await user.click(screen.getByRole('button', { name: /verify code/i }));
    expect(auth.value.verifyCode).toHaveBeenCalledWith('fan@example.com', '123456');
  });

  it('shows an error when the link cannot be sent and stays on the email step', async () => {
    auth.value.signInWithEmail = vi.fn().mockRejectedValue(new Error('Email rate limit exceeded'));
    const user = userEvent.setup();
    render(<MemoryRouter><AuthDialog open onClose={() => {}} /></MemoryRouter>);
    await user.type(screen.getByLabelText(/email address/i), 'fan@example.com');
    await user.click(screen.getByRole('button', { name: /email me/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/rate limit/i);
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
  });

  it('shows an error for a wrong code', async () => {
    auth.value.verifyCode = vi.fn().mockRejectedValue(new Error('Token has expired or is invalid'));
    const user = userEvent.setup();
    render(<MemoryRouter><AuthDialog open onClose={() => {}} /></MemoryRouter>);
    await user.type(screen.getByLabelText(/email address/i), 'fan@example.com');
    await user.click(screen.getByRole('button', { name: /email me/i }));
    await user.type(await screen.findByLabelText(/sign-in code/i), '000000');
    await user.click(screen.getByRole('button', { name: /verify code/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/expired or is invalid/i);
  });

  it('closes on Escape and when sign-in completes', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<MemoryRouter><AuthDialog open onClose={onClose} /></MemoryRouter>);
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    auth.value.email = 'fan@example.com';
    rerender(<MemoryRouter><AuthDialog open onClose={onClose} /></MemoryRouter>);
    await waitFor(() => expect(onClose.mock.calls.length).toBeGreaterThan(1));
  });

  it('renders nothing when closed', () => {
    render(<MemoryRouter><AuthDialog open={false} onClose={() => {}} /></MemoryRouter>);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
