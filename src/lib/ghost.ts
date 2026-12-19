/**
 * Stage Hop ghosts. Everyone runs the same stage on a given day and the runner always stays at the same spot on the screen, so a
 * run is fully described by how high the runner was over time. The recording is a flat list of whole numbers, three per tenth of
 * a second of game time: how far along the stage, how high (y in the stage's own units) and whether in the air (0 or 1).
 */
import type { Game } from './game';
import type { GhostData } from './types';

export const SAMPLE_DT = 0.1;
export const MAX_SAMPLES = 2000;          // 200 seconds; the server accepts up to the same

export interface Recorder { n: number; data: number[] }
export const createRecorder = (): Recorder => ({ n: 0, data: [] });

/** Adds a sample for every tenth of a second the game clock has passed. Call once per step. */
export function record(r: Recorder, g: Pick<Game, 'time' | 'dist' | 'y' | 'onGround'>) {
  while (r.n < MAX_SAMPLES && g.time + 1e-9 >= r.n * SAMPLE_DT) { r.data.push(Math.round(g.dist), Math.round(g.y), g.onGround ? 0 : 1); r.n++; }
}

/** True for a list that looks like a recording: whole count of samples, numbers only. */
export const isRecording = (s: unknown): s is number[] => Array.isArray(s) && s.length >= 6 && s.length % 3 === 0 && s.length <= MAX_SAMPLES * 3 && s.every((v) => typeof v === 'number' && Number.isFinite(v));

export interface GhostPose { dist: number; y: number; air: boolean }
/** Where the ghost is at game time t (between two samples it is a straight blend). Null once the recording has ended. */
export function ghostAt(samples: number[], t: number): GhostPose | null {
  const n = samples.length / 3;
  if (n === 0) return null;
  const f = t / SAMPLE_DT, i = Math.floor(f + 1e-9);          // the tiny extra keeps 0.3 s from reading as 2.9999999
  if (i >= n - 1) return null;
  const k = Math.max(0, f - i), a = i * 3, b = a + 3;
  return { dist: samples[a] + (samples[b] - samples[a]) * k, y: samples[a + 1] + (samples[b + 1] - samples[a + 1]) * k, air: samples[a + 2] === 1 };
}
/** The last thing the recording shows: how far the run got, how high they were, and when. */
export function ghostEnd(samples: number[]): { dist: number; y: number; t: number } {
  const n = samples.length / 3 - 1;
  return { dist: samples[n * 3], y: samples[n * 3 + 1], t: n * SAMPLE_DT };
}

/** Which ghost to race when none was picked: a friend's challenge, else your own best, else today's leader. */
export function defaultRace(g: { challenge?: GhostData | null; mine?: GhostData | null; leader?: GhostData | null }): 'challenge' | 'mine' | 'leader' | 'off' {
  if (g.challenge) return 'challenge';
  if (g.mine) return 'mine';
  if (g.leader) return 'leader';
  return 'off';
}

/** Is `s` a challenge link's run id? (A random id; anything else is ignored.) */
export const isRunId = (s: string | null | undefined): s is string => !!s && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
