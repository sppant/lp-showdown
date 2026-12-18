import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const api = vi.hoisted(() => ({ getMatchupCountries: vi.fn() }));
vi.mock('@/lib/api', () => api);
import { CountryResults } from '@/components/CountryResults';
import { songA, songB } from './fixtures';

const entry = { id: 'm1', round_number: 1, matchup_number: 1, stage: 'Round of 84', day_number: 1, starts_at: '', ends_at: '', finalized_at: '',
  winner: songA, loser: songB, winner_votes: 10, loser_votes: 6, total_votes: 16, decided_by_tiebreak: false };
beforeEach(() => vi.clearAllMocks());

describe('CountryResults', () => {
  it('fetches only when opened and summarises how many countries each song carried', async () => {
    api.getMatchupCountries.mockResolvedValue({ available: true, min_votes: 5,
      countries: [{ country: 'GR', winner_votes: 4, loser_votes: 1 }, { country: 'BR', winner_votes: 1, loser_votes: 6 }, { country: 'US', winner_votes: 5, loser_votes: 2 }],
      other: { winner_votes: 1, loser_votes: 0 } });
    render(<CountryResults entry={entry} />);
    expect(api.getMatchupCountries).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /how the world voted/i }));
    const box = await screen.findByTestId('country-results');
    expect(api.getMatchupCountries).toHaveBeenCalledWith('m1');
    expect(box).toHaveTextContent('won in 2 of 3 countries');
    expect(box).toHaveTextContent('Brazil');
    expect(box).toHaveTextContent('pooled so small groups stay anonymous');
  });

  it('explains when no country reached the minimum', async () => {
    api.getMatchupCountries.mockResolvedValue({ available: true, min_votes: 5, countries: [], other: { winner_votes: 2, loser_votes: 1 } });
    render(<CountryResults entry={entry} />);
    await userEvent.click(screen.getByRole('button', { name: /how the world voted/i }));
    expect(await screen.findByText(/at least 5 per country/i)).toBeInTheDocument();
  });
});
