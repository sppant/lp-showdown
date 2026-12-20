export interface Song {
  id: string;
  slug: string;
  title: string;
  featuring: string | null;
  album: string;
  release_year: number;
  artwork_url: string | null;
  track_number: number;
  /** Official YouTube video used for the thumbnail and the audio preview. */
  youtube_id: string | null;
  /** Second at which the preview starts (around the first chorus). */
  preview_start: number | null;
}

export type MatchupStatus = 'scheduled' | 'open' | 'finalized' | 'bye';

export interface MatchupView {
  id: string;
  round_number: number;
  matchup_number: number;
  round_size: number;
  stage: string;
  day_number: number;
  starts_at: string | null;
  ends_at: string | null;
  status: MatchupStatus;
  voting_open: boolean;
  voting_paused: boolean;
  winner_song_id: string | null;
  loser_song_id: string | null;
  decided_by_tiebreak: boolean;
  finalized_at: string | null;
  song_a: Song;
  song_b: Song;
  total_votes: number;
  my_vote: string | null;
  /** Only present when the caller has voted or the matchup is finalized. */
  results: { votes_a: number; votes_b: number } | null;
}

export interface TournamentInfo {
  id: string;
  name: string;
  status: 'active' | 'paused' | 'completed';
  started_at: string;
  completed_at: string | null;
  song_count: number;
  total_matchups: number;
  completed_matchups: number;
  champion: Song | null;
}

export interface HomeData {
  server_now: string;
  tournament: TournamentInfo | null;
  current: MatchupView | null;
  previous: MatchupView | null;
}

export interface HallEntry {
  id: string;
  round_number: number;
  matchup_number: number;
  stage: string;
  day_number: number;
  starts_at: string;
  ends_at: string;
  finalized_at: string;
  winner: Song;
  loser: Song;
  winner_votes: number;
  loser_votes: number;
  total_votes: number;
  decided_by_tiebreak: boolean;
}

export interface HallData {
  tournament: TournamentInfo | null;
  entries: HallEntry[];
}

export interface Highlight {
  matchup_id: string;
  stage: string;
  winner: Song;
  loser: Song;
  winner_votes: number;
  loser_votes: number;
  total: number;
  margin: number;
}

export interface AlbumStat {
  album: string;
  release_year: number;
  entered: number;
  alive: number;
  wins: number;
}

export interface StatsData {
  tournament: TournamentInfo | null;
  total_votes?: number;
  completed_matchups?: number;
  songs?: number;
  songs_alive?: number;
  stage?: string;
  champion?: Song | null;
  closest?: Highlight | null;
  biggest_victory?: Highlight | null;
  albums?: AlbumStat[];
  best_album?: AlbumStat | null;
}

export interface AdminSong {
  id: string;
  slug: string;
  title: string;
  featuring: string | null;
  album: string;
  album_order: number;
  release_year: number;
  track_number: number;
  is_bonus_track: boolean;
  is_interlude: boolean;
  is_active: boolean;
  artwork_url: string | null;
}

export interface AdminOverview {
  server_now: string;
  tournament: TournamentInfo | null;
  tournament_config: { seed: string; include_bonus: boolean; include_interludes: boolean } | null;
  current: MatchupView | null;
  live: { votes_a: number; votes_b: number } | null;
  recent: MatchupView[];
  scheduled_remaining: number;
  songs_total: number;
  songs_active: number;
  songs: AdminSong[];
  cron_scheduled: boolean;
  last_tick_at: string | null;
  last_tick_result: { finalized: number; opened: number } | null;
}

export interface SongImport {
  slug: string;
  title: string;
  featuring?: string | null;
  album: string;
  album_order: number;
  release_year: number;
  track_number: number;
  is_bonus_track?: boolean;
  is_interlude?: boolean;
  is_active?: boolean;
  artwork_url?: string | null;
  youtube_id?: string | null;
  preview_start?: number | null;
}

export interface AudienceData {
  countries: { country: string; votes: number }[];
  unknown_votes: number;
  total_votes: number;
}

export interface AnalyticsData {
  days: number;
  server_now: string;
  online_now: number;
  first_event_at: string | null;
  series: { day: string; pageviews: number; visitors: number; votes: number; listens: number }[];
  countries: { country: string; visitors: number; pageviews: number; votes: number }[];
  hours: { hour: number; n: number }[];
  devices: { name: string; n: number }[];
  browsers: { name: string; n: number }[];
  referrers: { name: string; n: number }[];
  pages: { name: string; n: number }[];
  previews: { title: string; album: string; n: number }[];
  funnel: { visited: number; listened: number; signin_started: number; signed_in: number; voted: number };
}

export interface MatchupCountries {
  available: boolean;
  min_votes?: number;
  countries?: { country: string; winner_votes: number; loser_votes: number }[];
  other?: { winner_votes: number; loser_votes: number };
}

export interface PulseData {
  days: number;
  online_now: number;
  countries_count: number;
  series: AnalyticsData['series'];
  hours: AnalyticsData['hours'];
  previews: AnalyticsData['previews'];
}

export interface PredictionStats {
  streak: number;
  best: number;
  played: number;
  correct: number;
  /** Today's matchup: the caller's guess, and whether a guess can still be made (no guess yet, no vote yet). */
  current: { matchup_id: string; guess_song_id: string | null; can_guess: boolean } | null;
  /** The most recently decided matchup, with the caller's result. */
  last: { matchup_id: string; day_number: number; winner_song_id: string; guess_song_id: string | null; correct: boolean; crowd_right_pct: number | null } | null;
}

export interface ChampionBoard {
  open: boolean;
  /** Picks close once this few songs are left. */
  close_at_alive: number;
  alive_now: number;
  total_picks: number;
  my_pick: { song: Song; alive: boolean; is_champion: boolean } | null;
  /** Candidates, only while picks are open. */
  alive_song_ids: string[];
  top: { song_id: string; title: string; album: string; picks: number; alive: boolean; is_champion: boolean }[];
}

/** Stage Hop's daily board. Nicknames are generated by the server; there is no free-text name and no account id. */
export interface GameBoardRow { rank: number; name: string; member: string; score: number; mine: boolean }
/** Stage Hop's all-time top 10: each player's best score ever. The same server-made nicknames; `day` is when that score was set. */
export interface AllTimeRow { rank: number; name: string; member: string; score: number; day: string; mine: boolean }
export interface AllTimeBoard {
  total: number;                                 // players with a score, ever
  top: AllTimeRow[];                             // the best 10
  mine: { rank: number; name: string; member: string; score: number; day: string } | null;
}
export interface GameBoard {
  day: string;                                   // the game day, e.g. 2026-12-19; it seeds the stage everyone shares
  total: number;                                 // fans with a score today
  top: GameBoardRow[];                           // the best 20
  mine: { rank: number; name: string; member: string; score: number } | null;
  my_name: string | null;
}
