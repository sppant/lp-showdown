import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { songA, songB } from './fixtures';

const api = vi.hoisted(() => ({ getSongs: vi.fn() }));
vi.mock('@/lib/api', () => api);
const img = vi.hoisted(() => ({ drawTop10: vi.fn(), canvasToBlob: vi.fn() }));
vi.mock('@/lib/top10Image', () => img);

import { TopTenDialog } from '@/components/TopTen';

const songs = [songA, songB, { ...songA, id: 'c', title: 'Numb', album: 'Meteora' }];
const renderIt = () => render(<TopTenDialog open onClose={() => undefined} />);

beforeEach(() => {
  vi.clearAllMocks();
  api.getSongs.mockResolvedValue(songs);
  img.drawTop10.mockResolvedValue(undefined);
  img.canvasToBlob.mockResolvedValue(new Blob(['x'], { type: 'image/png' }));
  Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  URL.createObjectURL = vi.fn(() => 'blob:x'); URL.revokeObjectURL = vi.fn();
});

describe('top 10 maker', () => {
  it('adds songs, reorders and removes them, and cannot add a song twice', async () => {
    renderIt(); const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Add Numb' }));
    await u.click(screen.getByRole('button', { name: 'Add Breaking the Habit' }));
    const list = screen.getByTestId('top10-list');
    expect(within(list).getAllByRole('listitem').map((l) => l.textContent)).toEqual([expect.stringContaining('Numb'), expect.stringContaining('Breaking the Habit')]);
    expect(screen.queryByRole('button', { name: 'Add Numb' })).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Move Breaking the Habit up' }));
    expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent('Breaking the Habit');
    await u.click(screen.getByRole('button', { name: 'Remove Breaking the Habit' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
  });

  it('stops at ten songs', async () => {
    api.getSongs.mockResolvedValue(Array.from({ length: 12 }, (_, i) => ({ ...songA, id: `s${i}`, title: `Song ${i}` })));
    renderIt(); const u = userEvent.setup();
    for (let i = 0; i < 10; i++) await u.click(await screen.findByRole('button', { name: `Add Song ${i}` }));
    expect(screen.getByText(/10\/10/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Song 10' })).toBeDisabled();
  });

  it('needs at least one song before making an image', async () => {
    renderIt();
    expect(await screen.findByRole('button', { name: /make my image/i })).toBeDisabled();
  });

  it('makes the image on the device, in the chosen order, and saves it when sharing is unavailable', async () => {
    renderIt(); const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Add Numb' }));
    await u.click(screen.getByRole('button', { name: 'Add Waiting for the End' }));
    await u.click(screen.getByRole('button', { name: /make my image/i }));
    expect(img.drawTop10).toHaveBeenCalledWith(expect.anything(), ['Numb', 'Waiting for the End']);
    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(await screen.findByText(/image saved/i)).toBeInTheDocument();
  });

  it('uses the share sheet when the browser offers one', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    renderIt(); const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Add Numb' }));
    await u.click(screen.getByRole('button', { name: /make my image/i }));
    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('shows an error if the image cannot be made', async () => {
    img.drawTop10.mockRejectedValue(new Error('Canvas is not available in this browser.'));
    renderIt(); const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Add Numb' }));
    await u.click(screen.getByRole('button', { name: /make my image/i }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});
