import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MatchupBoard } from '@/components/MatchupBoard';
import { Artwork, artworkSources } from '@/components/Artwork';
import { previewUrl } from '@/components/SongPreview';
import { matchup, songA, songB } from './fixtures';

describe('song previews', () => {
  it('loads nothing from YouTube until Listen is pressed, then embeds at the chorus start', async () => {
    render(<MatchupBoard view={matchup()} signedIn expired={false} onVote={async () => {}} onNeedAuth={() => {}} />);
    expect(document.querySelector('iframe')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /listen to breaking the habit/i }));
    const frame = document.querySelector('iframe')!;
    expect(frame.src).toContain('youtube-nocookie.com/embed/abcdefghijk');
    expect(frame.src).toContain('start=62');
    expect(frame.src).toContain('autoplay=1');
    await userEvent.click(screen.getByRole('button', { name: /stop breaking the habit/i }));
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('shows no Listen button for a song without a video', () => {
    render(<MatchupBoard view={matchup()} signedIn expired={false} onVote={async () => {}} onNeedAuth={() => {}} />);
    expect(screen.queryByRole('button', { name: new RegExp(`listen to ${songB.title}`, 'i') })).toBeNull();
    expect(screen.getAllByTestId('song-preview')).toHaveLength(1);
  });

  it('plays one preview at a time and stops it when voting', async () => {
    const both = matchup({ song_b: { ...songB, youtube_id: 'bbbbbbbbbbb', preview_start: 30 } });
    render(<MatchupBoard view={both} signedIn expired={false} onVote={async () => {}} onNeedAuth={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: /listen to breaking/i }));
    await userEvent.click(screen.getByRole('button', { name: /listen to waiting/i }));
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
    expect(document.querySelector('iframe')!.src).toContain('bbbbbbbbbbb');
    await userEvent.click(screen.getAllByRole('button', { name: /^vote for/i })[0]);
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('builds the thumbnail chain: explicit artwork, then max-res, then hq, then generated art', () => {
    expect(artworkSources({ ...songA, artwork_url: 'https://x/y.jpg' })).toEqual([
      'https://x/y.jpg', 'https://i.ytimg.com/vi/abcdefghijk/maxresdefault.jpg', 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg']);
    expect(artworkSources({ ...songB })).toEqual([]);
    const { container } = render(<Artwork song={songB} />);
    expect(container.querySelector('svg')).toBeTruthy();
  });

  it('formats the embed URL safely', () => {
    expect(previewUrl({ youtube_id: 'abcdefghijk', preview_start: null })).toContain('start=0');
  });
});
