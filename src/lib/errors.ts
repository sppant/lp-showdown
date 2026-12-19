export class ApiError extends Error {
  constructor(public code: string, message?: string) {
    super(message ?? code);
    this.name = 'ApiError';
  }
}

const MESSAGES: Record<string, string> = {
  AUTH_REQUIRED: 'Voting is temporarily unavailable. Please try again in a moment.',
  RATE_LIMITED: 'Too many votes have come from your network address for this matchup. Try again from another connection.',
  PICKS_CLOSED: 'Champion picks have closed.',
  ALREADY_PICKED: 'You already locked in your champion.',
  PREDICTION_CLOSED: 'Guesses close once you have voted.',
  ALREADY_PREDICTED: 'You already made your guess for this matchup.',
  ALREADY_VOTED: 'You already voted in this matchup. Votes are final.',
  VOTING_CLOSED: 'Voting for this matchup has closed.',
  VOTING_PAUSED: 'Voting is paused right now. Check back soon.',
  INVALID_SONG: 'That song is not part of this matchup.',
  MATCHUP_NOT_FOUND: 'This matchup no longer exists. Refreshing…',
  NOT_AUTHORIZED: 'You are not authorized to do that.',
  NOT_CONFIGURED: 'The backend is not configured yet.',
  NETWORK: 'Cannot reach the server. Check your connection and try again.',
  TOURNAMENT_EXISTS: 'A tournament is already running. Reset it first to start a new one.',
  NOT_ENOUGH_SONGS: 'Not enough eligible songs to build a bracket.',
  NO_OPEN_MATCHUP: 'There is no open matchup to close.',
  NO_LIVE_TOURNAMENT: 'There is no running tournament.',
  CONFIRMATION_REQUIRED: 'Confirmation text did not match.',
  INVALID_INPUT: 'The input is not valid.',
};

export function describeError(e: unknown): string {
  if (e instanceof ApiError) return MESSAGES[e.code] ?? e.message;
  if (e instanceof Error) return e.message;
  return 'Something went wrong.';
}

/** Maps a PostgREST / fetch error to an ApiError carrying the machine code raised by our SQL functions. */
export function toApiError(err: { message?: string; code?: string } | unknown): ApiError {
  const message = (err as { message?: string })?.message ?? '';
  if (/^[A-Z][A-Z_]{3,}$/.test(message)) return new ApiError(message);
  if (/permission denied for function (cast_vote)/i.test(message)) return new ApiError('AUTH_REQUIRED');
  if (/failed to fetch|networkerror|load failed|fetch failed/i.test(message)) return new ApiError('NETWORK');
  return new ApiError('UNKNOWN', message || 'Unexpected error');
}
