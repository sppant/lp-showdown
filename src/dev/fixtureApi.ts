// DEV ONLY — swapped in by `npm run dev:fixtures` (see vite.config.ts). Never part of `npm run build`.
// Lets the UI be developed and screenshotted without a Supabase project. All numbers here are placeholders.
import type { AllTimeBoard, AllTimeRow, GameBoard, GameBoardRow, ChampionBoard, PredictionStats, AdminOverview, AnalyticsData, AudienceData, HallData, MatchupCountries, PulseData, HomeData, MatchupView, Song, SongImport, StatsData } from '@/lib/types';
import { nextEtMidnight } from '@/lib/time';
import { ApiError } from '@/lib/errors';

const song = (n: number, slug: string, title: string, album: string, year: number, featuring: string | null = null): Song =>
  ({ id: `fx-${n}`, slug, title, featuring, album, release_year: year, artwork_url: null, track_number: n, youtube_id: null, preview_start: null });

const A = song(9, 'met-09-breaking-the-habit', 'Breaking the Habit', 'Meteora', 2003);
const B = song(8, 'ats-08-waiting-for-the-end', 'Waiting for the End', 'A Thousand Suns', 2010);

let voted: string | null = null;
let guessed: string | null = null;
let signedAdmin = true;
const base = { a: 412, b: 388 };

const view = (): MatchupView => {
  const va = base.a + (voted === A.id ? 1 : 0), vb = base.b + (voted === B.id ? 1 : 0);
  return {
    id: 'fx-m', round_number: 1, matchup_number: 5, round_size: 84, stage: 'Round of 84', day_number: 5,
    starts_at: new Date(nextEtMidnight(Date.now()) - 86_400_000).toISOString(), ends_at: new Date(nextEtMidnight(Date.now())).toISOString(),
    status: 'open', voting_open: true, voting_paused: false, winner_song_id: null, loser_song_id: null, decided_by_tiebreak: false,
    finalized_at: null, song_a: A, song_b: B, total_votes: va + vb, my_vote: voted,
    results: voted ? { votes_a: va, votes_b: vb } : null,
  };
};

export const getHome = async (): Promise<HomeData> => ({
  server_now: new Date().toISOString(),
  tournament: { id: 'fx-t', name: 'LP Showdown', status: 'active', started_at: new Date().toISOString(), completed_at: null, song_count: 84, total_matchups: 83, completed_matchups: 4, champion: null },
  current: view(),
  previous: {
    ...view(), id: 'fx-p', day_number: 4, matchup_number: 4, status: 'finalized', voting_open: false, my_vote: 'fx-7',
    song_a: song(1, 'ht-08-in-the-end', 'In the End', 'Hybrid Theory', 2000), song_b: song(7, 'oml-07-sorry-for-now', 'Sorry for Now', 'One More Light', 2017),
    winner_song_id: 'fx-1', loser_song_id: 'fx-7', results: { votes_a: 731, votes_b: 402 }, total_votes: 1133,
  },
});

const predictionStats = (): PredictionStats => ({
  streak: 2, best: 3, played: 4, correct: 3,
  current: { matchup_id: 'fx-m', guess_song_id: guessed, can_guess: !guessed && !voted },
  last: { matchup_id: 'fx-p', day_number: 4, winner_song_id: 'fx-1', guess_song_id: 'fx-1', correct: true, crowd_right_pct: 71 },
});
const FX_SONGS: Song[] = [
  song(1, 'ht-08-in-the-end', 'In the End', 'Hybrid Theory', 2000), song(2, 'ht-09-crawling', 'Crawling', 'Hybrid Theory', 2000),
  song(3, 'ht-05-one-step-closer', 'One Step Closer', 'Hybrid Theory', 2000), song(4, 'met-13-numb', 'Numb', 'Meteora', 2003),
  song(5, 'met-02-somewhere-i-belong', 'Somewhere I Belong', 'Meteora', 2003), A, song(6, 'mtm-02-given-up', 'Given Up', 'Minutes to Midnight', 2007),
  song(7, 'mtm-06-bleed-it-out', 'Bleed It Out', 'Minutes to Midnight', 2007), B, song(10, 'ats-10-iridescent', 'Iridescent', 'A Thousand Suns', 2010),
  song(11, 'lt-01-lost-in-the-echo', 'Lost in the Echo', 'Living Things', 2012), song(12, 'oml-07-sorry-for-now', 'Sorry for Now', 'One More Light', 2017),
  song(13, 'fz-02-the-emptiness-machine', 'The Emptiness Machine', 'From Zero', 2024),
];
export const getSongs = async (): Promise<Song[]> => FX_SONGS;
let champ: Song | null = null;
const championBoard = (): ChampionBoard => ({
  open: true, close_at_alive: 32, alive_now: 80, total_picks: 312 + (champ ? 1 : 0),
  my_pick: champ ? { song: champ, alive: true, is_champion: false } : null,
  alive_song_ids: FX_SONGS.map((s) => s.id),
  top: [
    { song_id: 'fx-1', title: 'In the End', album: 'Hybrid Theory', picks: 61, alive: true, is_champion: false },
    { song_id: 'fx-4', title: 'Numb', album: 'Meteora', picks: 48, alive: true, is_champion: false },
    { song_id: 'fx-7', title: 'Bleed It Out', album: 'Minutes to Midnight', picks: 22, alive: true, is_champion: false },
    { song_id: 'fx-8', title: 'Waiting for the End', album: 'A Thousand Suns', picks: 17, alive: true, is_champion: false },
  ],
});
export const getChampionBoard = async (): Promise<ChampionBoard> => championBoard();
export const pickChampion = async (songId: string): Promise<ChampionBoard> => {
  if (champ) throw new ApiError('ALREADY_PICKED');
  champ = FX_SONGS.find((s) => s.id === songId) ?? null; return championBoard();
};
export const getPredictionStats = async (): Promise<PredictionStats> => predictionStats();
export const makePrediction = async (_m: string, songId: string): Promise<PredictionStats> => {
  if (voted) throw new ApiError('PREDICTION_CLOSED');
  if (guessed) throw new ApiError('ALREADY_PREDICTED');
  guessed = songId; return predictionStats();
};
export const castVote = async (_m: string, songId: string): Promise<MatchupView> => { voted = songId; return view(); };

/** `?rounds` shows a made-up 8-song tournament a few rounds in, for working on the bracket. */
const laterRounds = async (): Promise<HallData> => {
  const h = await getHome();
  const at = new Date().toISOString();
  const [a, b, c, d, e, f, g, x] = FX_SONGS;
  const m = (n: number, round: number, w: Song, l: Song) => ({
    id: `fx-r${n}`, round_number: round, matchup_number: n, stage: '', day_number: n, starts_at: at, ends_at: at, finalized_at: at,
    winner: w, loser: l, winner_votes: 60 + n, loser_votes: 40, total_votes: 100 + n, decided_by_tiebreak: false,
  });
  return {
    tournament: { ...h.tournament!, song_count: 8 },
    entries: [m(1, 1, a!, b!), m(2, 1, c!, d!), m(3, 1, e!, f!), m(4, 1, g!, x!), m(5, 2, a!, c!)],
  };
};

export const getHallOfFame = async (): Promise<HallData> => {
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('rounds')) return laterRounds();
  const h = await getHome();
  const e = (n: number, w: Song, l: Song, wv: number, lv: number) => ({
    id: `fx-e${n}`, round_number: 1, matchup_number: n, stage: 'Round of 84', day_number: n,
    starts_at: new Date(Date.now() - (5 - n) * 86_400_000).toISOString(), ends_at: new Date().toISOString(), finalized_at: new Date().toISOString(),
    winner: w, loser: l, winner_votes: wv, loser_votes: lv, total_votes: wv + lv, decided_by_tiebreak: false,
  });
  return { tournament: h.tournament, entries: [
    e(1, song(5, 'ht-05-crawling', 'Crawling', 'Hybrid Theory', 2000), song(3, 'lt-03-burn-it-down', 'Burn It Down', 'Living Things', 2012), 604, 551),
    e(2, song(7, 'met-07-faint', 'Faint', 'Meteora', 2003), song(2, 'mtm-02-given-up', 'Given Up', 'Minutes to Midnight', 2007), 980, 310),
    e(3, song(14, 'ats-14-the-catalyst', 'The Catalyst', 'A Thousand Suns', 2010), song(4, 'fz-04-heavy-is-the-crown', 'Heavy Is the Crown', 'From Zero', 2024), 777, 776),
    e(4, song(8, 'ht-08-in-the-end', 'In the End', 'Hybrid Theory', 2000), song(7, 'oml-07-sorry-for-now', 'Sorry for Now', 'One More Light', 2017), 731, 402),
  ] };
};

export const getStats = async (): Promise<StatsData> => {
  const h = await getHallOfFame();
  const [, f, c] = h.entries;
  const hl = (x: typeof f, margin: number) => ({ matchup_id: x.id, stage: x.stage, winner: x.winner, loser: x.loser, winner_votes: x.winner_votes, loser_votes: x.loser_votes, total: x.total_votes, margin });
  return {
    tournament: h.tournament, total_votes: 4517, completed_matchups: 4, songs: 84, songs_alive: 80, stage: 'Round of 84', champion: null,
    closest: hl(c, 1), biggest_victory: hl(f, 670),
    albums: [
      { album: 'Hybrid Theory', release_year: 2000, entered: 11, alive: 11, wins: 2 }, { album: 'Meteora', release_year: 2003, entered: 11, alive: 11, wins: 1 },
      { album: 'Minutes to Midnight', release_year: 2007, entered: 11, alive: 10, wins: 0 }, { album: 'A Thousand Suns', release_year: 2010, entered: 10, alive: 10, wins: 1 },
      { album: 'Living Things', release_year: 2012, entered: 11, alive: 10, wins: 0 }, { album: 'The Hunting Party', release_year: 2014, entered: 10, alive: 10, wins: 0 },
      { album: 'One More Light', release_year: 2017, entered: 10, alive: 9, wins: 0 }, { album: 'From Zero', release_year: 2024, entered: 10, alive: 9, wins: 0 },
    ],
    best_album: { album: 'Hybrid Theory', release_year: 2000, entered: 11, alive: 11, wins: 2 },
  };
};

export const isAdmin = async () => signedAdmin;
const unavailable = async (): Promise<never> => { throw new Error('Not available in fixtures mode.'); };
export const adminOverview = async (): Promise<AdminOverview> => {
  const h = await getHome();
  return { server_now: h.server_now, tournament: h.tournament, tournament_config: { seed: 'fx', include_bonus: false, include_interludes: false }, current: h.current,
    live: { votes_a: base.a, votes_b: base.b }, recent: h.previous ? [h.previous] : [], scheduled_remaining: 78, songs_total: 0, songs_active: 0, songs: [],
    cron_scheduled: true, last_tick_at: new Date(Date.now() - 20_000).toISOString(), last_tick_result: { finalized: 0, opened: 0 } };
};
export const adminImportSongs = async (_s: SongImport[]) => unavailable() as unknown as number;
export const adminInitialize = unavailable as unknown as (a: unknown) => Promise<string>;
export const adminSetPaused = unavailable as unknown as (p: boolean) => Promise<string>;
export const adminRunFinalization = unavailable as unknown as (f: boolean) => Promise<Record<string, unknown>>;
export const adminReset = unavailable as unknown as (c: string) => Promise<void>;

export const getAudience = async (): Promise<AudienceData> => ({
  countries: [['US', 1480], ['DE', 612], ['BR', 540], ['GB', 377], ['MX', 301], ['GR', 244], ['FR', 190], ['JP', 133], ['IT', 98], ['PL', 61], ['CA', 44]].map(([country, votes]) => ({ country: country as string, votes: votes as number })),
  unknown_votes: 12, total_votes: 4517,
});

export const adminAnalytics = async (days: number): Promise<AnalyticsData> => {
  const today = new Date();
  const series = Array.from({ length: days }, (_, i) => {
    const d = new Date(today.getTime() - (days - 1 - i) * 86_400_000);
    const wave = 1 + 0.5 * Math.sin(i / 2.2);
    return { day: d.toISOString().slice(0, 10), pageviews: Math.round(420 * wave + i * 9), visitors: Math.round(190 * wave + i * 4), votes: Math.round(120 * wave + i * 3), listens: Math.round(75 * wave) };
  });
  return {
    days, server_now: today.toISOString(), online_now: 23, first_event_at: series[0].day + 'T00:00:00Z', series,
    countries: [['US', 2100, 5200, 1480], ['DE', 880, 2100, 612], ['BR', 760, 1800, 540], ['GB', 520, 1300, 377], ['MX', 430, 990, 301], ['GR', 330, 800, 244], ['FR', 270, 640, 190], ['JP', 190, 460, 133], ['IT', 140, 330, 98], ['PL', 90, 210, 61], ['CA', 70, 160, 44], ['??', 12, 20, 0]]
      .map(([country, visitors, pageviews, votes]) => ({ country: country as string, visitors: visitors as number, pageviews: pageviews as number, votes: votes as number })),
    hours: Array.from({ length: 24 }, (_, hour) => ({ hour, n: Math.round(40 + 160 * Math.exp(-((hour - 20) ** 2) / 18) + 70 * Math.exp(-((hour - 9) ** 2) / 10)) })),
    devices: [{ name: 'mobile', n: 3800 }, { name: 'desktop', n: 2600 }, { name: 'tablet', n: 190 }],
    browsers: [{ name: 'chrome', n: 3400 }, { name: 'safari', n: 2300 }, { name: 'firefox', n: 520 }, { name: 'edge', n: 280 }, { name: 'other', n: 90 }],
    referrers: [{ name: 'direct', n: 1900 }, { name: 'reddit.com', n: 1200 }, { name: 't.co', n: 640 }, { name: 'instagram.com', n: 410 }],
    pages: [{ name: '/', n: 5100 }, { name: '/statistics', n: 1300 }, { name: '/hall-of-fame', n: 900 }],
    previews: [{ title: 'Numb', album: 'Meteora', n: 311 }, { title: 'In the End', album: 'Hybrid Theory', n: 287 }, { title: 'Faint', album: 'Meteora', n: 190 }],
    funnel: { visited: 6600, listened: 2400, signin_started: 1500, signed_in: 1180, voted: 1050 },
  };
};

export const getMatchupCountries = async (_id: string): Promise<MatchupCountries> => ({
  available: true, min_votes: 5,
  countries: [['US', 210, 120], ['DE', 90, 41], ['BR', 38, 77], ['GB', 60, 52], ['MX', 20, 45], ['GR', 33, 10]]
    .map(([country, w, l]) => ({ country: country as string, winner_votes: w as number, loser_votes: l as number })),
  other: { winner_votes: 14, loser_votes: 9 },
});

export const getPulse = async (days = 14): Promise<PulseData> => {
  const a = await adminAnalytics(days);
  return { days, online_now: a.online_now, countries_count: 38, series: a.series, hours: a.hours, previews: a.previews };
};

export const deleteMyAccount = async () => {};

// Stage Hop daily board: made-up nicknames and scores, only for looking at the layout.
const gameDay = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
const fxRows: Omit<GameBoardRow, 'rank' | 'mine'>[] = [
  { name: 'NeonRiff42', member: 'emily', score: 612 }, { name: 'CrimsonEcho07', member: 'brad', score: 540 }, { name: 'LoudTempo88', member: 'mike', score: 431 },
  { name: 'StaticPick13', member: 'joe', score: 388 }, { name: 'RapidMosh25', member: 'dave', score: 301 }, { name: 'DustyFader90', member: 'colin', score: 244 },
];
let fxMine: { score: number; member: string } | null = null;
const gameBoard = (): GameBoard => {
  const all = [...fxRows.map((r) => ({ ...r, mine: false })), ...(fxMine ? [{ name: 'GoldenSiren31', member: fxMine.member, score: fxMine.score, mine: true }] : [])]
    .sort((a, b) => b.score - a.score).map((r, i) => ({ ...r, rank: i + 1 }));
  const mine = all.find((r) => r.mine);
  return { day: gameDay(), total: all.length, top: all.slice(0, 20), mine: mine ? { rank: mine.rank, name: mine.name, member: mine.member, score: mine.score } : null, my_name: 'GoldenSiren31' };
};
// Made-up all-time rows, only for looking at the layout.
const fxAll: Omit<AllTimeRow, 'rank' | 'mine'>[] = [
  { name: 'SilentSpark92', member: 'joe', score: 10273, day: '2026-12-20' }, { name: 'BurningStrobe73', member: 'mike', score: 7161, day: '2026-12-20' },
  { name: 'GoldenVerse76', member: 'emily', score: 6947, day: '2026-12-19' }, { name: 'NeonSpark82', member: 'colin', score: 4802, day: '2026-12-19' },
  { name: 'LoudMosh07', member: 'joe', score: 3571, day: '2026-12-18' }, { name: 'RapidVerse60', member: 'dave', score: 2506, day: '2026-12-18' },
  { name: 'LuckyRiff75', member: 'emily', score: 1910, day: '2026-12-17' }, { name: 'DustyRiff92', member: 'emily', score: 1442, day: '2026-12-17' },
  { name: 'StaticPick44', member: 'mike', score: 1230, day: '2026-12-16' }, { name: 'RapidRoadie26', member: 'brad', score: 987, day: '2026-12-15' },
  { name: 'NeonSiren72', member: 'mike', score: 712, day: '2026-12-15' },
];
export const getGameAlltime = async (): Promise<AllTimeBoard> => {
  const all = [...fxAll.map((r) => ({ ...r, mine: false })), ...(fxMine ? [{ name: 'GoldenSiren31', member: fxMine.member, score: fxMine.score, day: gameDay(), mine: true }] : [])]
    .sort((a, b) => b.score - a.score).map((r, i) => ({ ...r, rank: i + 1 }));
  const mine = all.find((r) => r.mine);
  return { total: all.length, top: all.slice(0, 10), mine: mine ? { rank: mine.rank, name: mine.name, member: mine.member, score: mine.score, day: mine.day } : null };
};
let fxRun = 0; const fxMembers = new Map<string, string>();
export const getGameBoard = async (): Promise<GameBoard> => gameBoard();
export const startGameRun = async (member: string, _day: string): Promise<string> => { const id = `fx-run-${++fxRun}`; fxMembers.set(id, member); return id; };
export const submitGameScore = async (run: string, score: number, _picks: number, _secs: number): Promise<GameBoard> => {
  if (score > 0 && (!fxMine || score > fxMine.score)) fxMine = { score, member: fxMembers.get(run) ?? 'mike' };
  return gameBoard();
};
