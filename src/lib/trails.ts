/** Stage Hop run trails: cosmetic sparks behind your runner, unlocked by the guitar picks you have collected over all your runs. */
export interface Trail { id: string; name: string; need: number; colors: string[] | null }
export const TRAILS: Trail[] = [
  { id: 'dust', name: 'Stage dust', need: 0, colors: null },
  { id: 'gold', name: 'Gold dust', need: 50, colors: ['#ffd23f', '#fff0a8', '#e8a820'] },
  { id: 'ember', name: 'Ember', need: 150, colors: ['#ff6a3d', '#ffb347', '#d62828'] },
  { id: 'frost', name: 'Frost', need: 300, colors: ['#7fd8ff', '#e9f8ff', '#3aa8e8'] },
  { id: 'neon', name: 'Neon', need: 500, colors: ['#ff4fd8', '#4ff0ff', '#b6ff4f'] },
];
export const isUnlocked = (t: Trail, picks: number) => picks >= t.need;
/** The trail to use: the chosen one if it is unlocked, otherwise plain stage dust. */
export const trailFor = (id: string | undefined, picks: number): Trail => {
  const t = TRAILS.find((x) => x.id === id);
  return t && isUnlocked(t, picks) ? t : TRAILS[0];
};
/** Trails that the step from `before` to `after` lifetime picks unlocked. */
export const newUnlocks = (before: number, after: number): Trail[] => TRAILS.filter((t) => t.need > before && t.need <= after);
/** The next locked trail and how many picks are still needed, or null when all are unlocked. */
export function nextTrail(picks: number): { trail: Trail; left: number } | null {
  const t = TRAILS.find((x) => x.need > picks);
  return t ? { trail: t, left: t.need - picks } : null;
}
