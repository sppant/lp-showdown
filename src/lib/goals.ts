/**
 * Stage Hop daily goals and the day streak. Pure logic: the page tells it what happened and shows what it returns.
 * Three goals a day, the same for everyone, picked from the day's text key (such as 2026-12-19). Progress is per day and
 * is kept in the fan's account (never on the device), so a new day always starts at zero.
 */
import { hashString, mulberry32 } from './game';

export type GoalStat = 'best' | 'picks' | 'perfects' | 'closes' | 'bounces' | 'powers';
export interface Goal { id: string; stat: GoalStat; target: number; label: string }
/** What a fan has done so far on one day. `best` is the longest single run; the others add up over every run. */
export interface Progress { day: string; best: number; picks: number; perfects: number; closes: number; bounces: number; powers: number; runs: number }
export interface Streak { last: string; n: number }
/** Everything saved for a fan. mute is the sound switch, picks all the guitar picks ever collected, trail the chosen run trail. */
export interface Saved { progress: Progress; streak: Streak | null; mute?: boolean; picks?: number; trail?: string }
/** What one run did. */
export interface RunStats { score: number; picks: number; perfects: number; closes: number; bounces: number; powers: number }

export const emptyProgress = (day: string): Progress => ({ day, best: 0, picks: 0, perfects: 0, closes: 0, bounces: 0, powers: 0, runs: 0 });
export const emptyRun = (): RunStats => ({ score: 0, picks: 0, perfects: 0, closes: 0, bounces: 0, powers: 0 });

// Each pool has an easy, a medium and a hard target; the day picks one rung per goal.
const POOLS: { stat: Exclude<GoalStat, 'best'>; targets: [number, number, number]; text: (n: number) => string }[] = [
  { stat: 'picks', targets: [25, 45, 70], text: (n) => `Collect ${n} guitar picks` },
  { stat: 'perfects', targets: [1, 2, 3], text: (n) => `Finish ${n} Perfect arc${n === 1 ? '' : 's'}` },
  { stat: 'closes', targets: [2, 4, 6], text: (n) => `Make ${n} close calls over gear` },
  { stat: 'bounces', targets: [2, 4, 6], text: (n) => `Ride ${n} bounce pads` },
  { stat: 'powers', targets: [1, 2, 3], text: (n) => `Grab ${n} power-up${n === 1 ? '' : 's'}` },
];
const DISTANCE = [150, 250, 350];

/** Today's three goals: one distance goal, then two others from the pool, each at a different difficulty. */
export function goalsFor(day: string): Goal[] {
  const rnd = mulberry32(hashString(`lp-showdown-goals:${day}`));
  const pool = POOLS.slice();
  const pickOne = () => pool.splice(Math.floor(rnd() * pool.length), 1)[0];
  const rungs = [0, 1, 2];                                   // a shuffle (not Array.sort with a random compare: engines differ)
  for (let i = rungs.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [rungs[i], rungs[j]] = [rungs[j], rungs[i]]; }
  const dist = DISTANCE[rungs[0]];
  const goals: Goal[] = [{ id: `best-${dist}`, stat: 'best', target: dist, label: `Run ${dist} m in one go` }];
  for (const r of [rungs[1], rungs[2]]) {
    const p = pickOne(), n = p.targets[r];
    goals.push({ id: `${p.stat}-${n}`, stat: p.stat, target: n, label: p.text(n) });
  }
  return goals;
}

export const valueOf = (p: Progress, g: Goal) => p[g.stat];
export const isDone = (p: Progress, g: Goal) => valueOf(p, g) >= g.target;
export const doneCount = (p: Progress, goals: Goal[]) => goals.filter((g) => isDone(p, g)).length;

/** Progress for the day: whatever was saved for that day, or a fresh start. */
export function progressFor(saved: Saved | null | undefined, day: string): Progress {
  const p = saved?.progress;
  return p && p.day === day ? { ...emptyProgress(day), ...p } : emptyProgress(day);
}

/** Adds one finished (or running) run to the day's progress. Does not change the input. */
export function addRun(p: Progress, r: RunStats, runs = 1): Progress {
  return {
    ...p, best: Math.max(p.best, r.score), picks: p.picks + r.picks, perfects: p.perfects + r.perfects, closes: p.closes + r.closes,
    bounces: p.bounces + r.bounces, powers: p.powers + r.powers, runs: p.runs + runs,
  };
}

/** The day before a day key such as 2026-12-19 (calendar arithmetic in UTC, so it never depends on the device's time zone). */
export function dayBefore(day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return '';          // before today's board has loaded the day is '': no day, no streak, and no crash
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/** A run today keeps or grows the streak: the same day changes nothing, the day after the last one adds one, a gap starts again at 1. */
export function bumpStreak(s: Streak | null | undefined, day: string): Streak {
  if (s && s.last === day) return s;
  if (s && s.last === dayBefore(day)) return { last: day, n: s.n + 1 };
  return { last: day, n: 1 };
}
/** The streak to show: still alive if the last run was today or yesterday, otherwise it has lapsed (0). */
export function streakNow(s: Streak | null | undefined, day: string): number {
  return s && (s.last === day || s.last === dayBefore(day)) ? s.n : 0;
}

/** Goals that this run completed that were not done before it. */
export function newlyDone(before: Progress, after: Progress, goals: Goal[]): Goal[] {
  return goals.filter((g) => !isDone(before, g) && isDone(after, g));
}

/** The nearest score above yours on the board, so the end screen can say how far the next rank is. */
export function nextTarget(rows: { rank: number; score: number; mine: boolean }[], score: number): { rank: number; gap: number } | null {
  let best: { rank: number; gap: number } | null = null;
  for (const r of rows) if (!r.mine && r.score > score && (!best || r.score - score < best.gap)) best = { rank: r.rank, gap: r.score - score };
  return best;
}
