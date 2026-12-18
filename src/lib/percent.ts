export interface Split {
  a: number;
  b: number;
  total: number;
  /** false when there are no votes at all; percentages are then 0/0 and callers should say so. */
  hasVotes: boolean;
}

/** Whole-number percentages that always add up to exactly 100 (or 0/0 with no votes). */
export function splitPercent(votesA: number, votesB: number): Split {
  const total = votesA + votesB;
  if (total <= 0) return { a: 0, b: 0, total: 0, hasVotes: false };
  const a = Math.round((votesA / total) * 100);
  return { a, b: 100 - a, total, hasVotes: true };
}
