import { supabase } from './supabase';
import { ApiError, toApiError } from './errors';
import type {
  AdminOverview, AnalyticsData, AudienceData, HallData, MatchupCountries, PulseData, HomeData, MatchupView, SongImport, StatsData, PredictionStats } from './types';

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new ApiError('NOT_CONFIGURED');
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw toApiError(error);
  return data as T;
}

export const getHome = () => rpc<HomeData>('get_home');
export const getHallOfFame = () => rpc<HallData>('get_hall_of_fame');
export const getStats = () => rpc<StatsData>('get_stats');
export const getMatchupCountries = (matchupId: string) => rpc<MatchupCountries>('get_matchup_countries', { p_matchup_id: matchupId });
export const getPulse = (days = 14) => rpc<PulseData>('get_pulse', { p_days: days });
export const deleteMyAccount = () => rpc<void>('delete_my_account');
export const getAudience = () => rpc<AudienceData>('get_audience');
export const adminAnalytics = (days: number) => rpc<AnalyticsData>('admin_analytics', { p_days: days });
export const getPredictionStats = () => rpc<PredictionStats>('get_prediction_stats');
export const makePrediction = (matchupId: string, songId: string) =>
  rpc<PredictionStats>('make_prediction', { p_matchup_id: matchupId, p_song_id: songId });
export const castVote = (matchupId: string, songId: string) =>
  rpc<MatchupView>('cast_vote', { p_matchup_id: matchupId, p_song_id: songId });

export const isAdmin = async () => {
  try {
    return (await rpc<boolean>('is_admin')) === true;
  } catch {
    return false;
  }
};

export const adminOverview = () => rpc<AdminOverview>('admin_overview');
export const adminImportSongs = (songs: SongImport[]) => rpc<number>('admin_import_songs', { p_songs: songs });
export const adminInitialize = (a: { name: string; seed: string; includeBonus: boolean; includeInterludes: boolean; startAt: string | null }) =>
  rpc<string>('admin_initialize_tournament', {
    p_name: a.name, p_seed: a.seed, p_include_bonus: a.includeBonus, p_include_interludes: a.includeInterludes, p_start_at: a.startAt,
  });
export const adminSetPaused = (paused: boolean) => rpc<string>('admin_set_paused', { p_paused: paused });
export const adminRunFinalization = (force: boolean) => rpc<Record<string, unknown>>('admin_run_finalization', { p_force: force });
export const adminReset = (confirm: string) => rpc<void>('admin_reset_tournament', { p_confirm: confirm });
