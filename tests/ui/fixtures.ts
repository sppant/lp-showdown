import type { HomeData, MatchupView, Song, TournamentInfo } from '@/lib/types';

export const songA: Song = { id: 'a', slug: 'met-09-breaking-the-habit', title: 'Breaking the Habit', featuring: null, album: 'Meteora', release_year: 2003, artwork_url: null, track_number: 9, youtube_id: 'abcdefghijk', preview_start: 62 };
export const songB: Song = { id: 'b', slug: 'ats-08-waiting-for-the-end', title: 'Waiting for the End', featuring: null, album: 'A Thousand Suns', release_year: 2010, artwork_url: null, track_number: 8, youtube_id: null, preview_start: null };

export const tournament: TournamentInfo = {
  id: 't', name: 'LP Showdown', status: 'active', started_at: '2026-12-01T05:00:00Z', completed_at: null,
  song_count: 84, total_matchups: 83, completed_matchups: 11, champion: null,
};

export function matchup(over: Partial<MatchupView> = {}): MatchupView {
  return {
    id: 'm1', round_number: 1, matchup_number: 12, round_size: 84, stage: 'Round of 84', day_number: 12,
    starts_at: '2026-12-18T05:00:00Z', ends_at: '2026-12-19T05:00:00Z', status: 'open', voting_open: true, voting_paused: false,
    winner_song_id: null, loser_song_id: null, decided_by_tiebreak: false, finalized_at: null,
    song_a: songA, song_b: songB, total_votes: 40, my_vote: null, results: null, ...over,
  };
}

export function home(over: Partial<HomeData> = {}): HomeData {
  return { server_now: '2026-12-18T17:00:00Z', tournament, current: matchup(), previous: null, ...over };
}
