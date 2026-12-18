import { useCallback, useEffect, useRef, useState } from 'react';
import { getHome } from '@/lib/api';
import type { HomeData, MatchupView } from './types';

export interface HomeState {
  data: HomeData | null;
  error: unknown;
  loading: boolean;
  /** serverTime − clientTime, so the countdown follows the server clock even if the device clock is off. */
  skewMs: number;
}

/** Loads the home payload and keeps it fresh. Re-fetches when the user signs in/out. */
export function useHome(userKey: string | null) {
  const [state, setState] = useState<HomeState>({ data: null, error: null, loading: true, skewMs: 0 });
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const d = await getHome();
      if (!alive.current) return;
      setState({ data: d, error: null, loading: false, skewMs: Date.parse(d.server_now) - Date.now() });
    } catch (e) {
      if (!alive.current) return;
      setState((s) => ({ ...s, loading: false, error: s.data ? null : e })); // keep showing stale data on a blip
    }
  }, []);

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { setState((s) => ({ ...s, loading: s.data === null })); load(); }, [load, userKey]);

  // Poll: fast while we are waiting for the scheduler to close the matchup, slow otherwise.
  const cur = state.data?.current;
  const overdue = !!cur && cur.status === 'open' && !!cur.ends_at && Date.parse(cur.ends_at) <= Date.now() + state.skewMs;
  const interval = overdue ? 5_000 : cur?.status === 'open' ? 30_000 : 60_000;
  useEffect(() => {
    const id = window.setInterval(load, interval);
    return () => window.clearInterval(id);
  }, [load, interval]);

  const applyCurrent = useCallback((view: MatchupView) => {
    setState((s) => (s.data ? { ...s, data: { ...s.data, current: view } } : s));
  }, []);

  return { ...state, reload: load, applyCurrent };
}
