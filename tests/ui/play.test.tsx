import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/lib/auth', () => ({ useAuth: () => auth.value }));

import Play from '@/pages/Play';

beforeEach(() => {
  auth.value = { gameBest: null, saveGameBest: vi.fn().mockResolvedValue(undefined) };
});
const renderIt = () => render(<MemoryRouter><Play /></MemoryRouter>);

describe('Stage Hop page', () => {
  it('lets you pick any of the six members, with no sign-in', () => {
    renderIt();
    const picker = screen.getByTestId('member-picker');
    expect(within(picker).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(
      ['Mike', 'Brad', 'Mr Hahn', 'Dave', 'Emily', 'Colin'].map((n) => `Play as ${n}`));
  });

  it('shows the stage for the chosen member, with their saved best, and a way to change', async () => {
    auth.value = { gameBest: 12, saveGameBest: vi.fn() };
    renderIt();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Play as Emily' }));
    expect(screen.getByTestId('stage')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /stage hop as emily/i })).toBeInTheDocument();
    expect(screen.getByText(/best 12 m/i)).toBeInTheDocument();
    expect(screen.getByText(/tap to run and jump/i)).toBeInTheDocument();
    expect(screen.getByTestId('score')).toHaveTextContent('0');
  });

  it('explains the controls', async () => {
    renderIt();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Play as Colin' }));
    expect(screen.getByText(/everyone runs and jumps the same/i)).toBeInTheDocument();
  });
});
