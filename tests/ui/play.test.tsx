import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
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
    expect(screen.getByText(/hold for a high jump/i)).toBeInTheDocument();
    expect(screen.getByText(/tap again in the air for a second jump/i)).toBeInTheDocument();
  });

  it('shows how many guitar picks you have, starting at none, and explains the pickups', async () => {
    renderIt();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Play as Colin' }));
    expect(screen.getByText(/follow the arcs of guitar picks/i)).toBeInTheDocument();
    expect(screen.getByText(/a shield takes one hit, a magnet pulls picks in and the spotlight slows the stage/i)).toBeInTheDocument();
    expect(screen.getByText(/bounce pads throw you high/i)).toBeInTheDocument();
    expect(screen.queryByTestId('hud')).not.toBeInTheDocument();           // not on the ready screen
    fireEvent.keyDown(window, { key: ' ' });                                // the first tap starts the run
    expect(await screen.findByTestId('picks')).toHaveTextContent('0');
    expect(screen.queryByTestId('hud-shield')).not.toBeInTheDocument();
    expect(screen.queryByTestId('hud-magnet')).not.toBeInTheDocument();
  });

  it('tells you on the ready screen how to jump higher and jump twice', async () => {
    renderIt();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Play as Mike' }));
    expect(screen.getByText(/tap to run and jump/i)).toBeInTheDocument();
    expect(screen.getByText(/hold to jump higher/i)).toBeInTheDocument();
  });

  it('does not scroll the page with the game keys, including while a key is held down', async () => {
    renderIt();
    // On the member picker nothing is taken over, so the page scrolls as usual.
    expect(fireEvent.keyDown(window, { key: 'ArrowDown' })).toBe(true);
    expect(fireEvent.keyDown(window, { key: ' ' })).toBe(true);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Play as Mike' }));
    // On the stage: a first press, the repeats a held key sends, and the down arrow are all kept from scrolling.
    for (const key of [' ', 'ArrowUp', 'w', 'ArrowDown']) {
      expect(fireEvent.keyDown(window, { key })).toBe(false);
      expect(fireEvent.keyDown(window, { key, repeat: true })).toBe(false);
      fireEvent.keyUp(window, { key });
    }
    // Browser shortcuts are left alone.
    expect(fireEvent.keyDown(window, { key: 'w', metaKey: true })).toBe(true);
    expect(fireEvent.keyDown(window, { key: 'ArrowDown', ctrlKey: true })).toBe(true);
    // Other keys are left alone too.
    expect(fireEvent.keyDown(window, { key: 'PageDown' })).toBe(true);
  });
});
