// DEV ONLY — see fixtureApi.ts.
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { AuthValue } from '@/lib/auth';
import type { Saved } from '@/lib/goals';

const Ctx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [email, setEmail] = useState<string | null>(null);
  // Preview as a returning fan by default; add ?new to the address to see a first-time visitor.
  const [anon, setAnon] = useState(() => !new URLSearchParams(window.location.search).has('new'));
  const [seen, setSeen] = useState<string | null>(null);
  const [gameBest, setGameBest] = useState<number | null>(null);
  const [gameSaved, setGameSaved] = useState<Saved | null>(null);
  const value = useMemo<AuthValue>(() => ({
    configured: true, loading: false, email, userId: email ?? (anon ? 'anon-dev' : null), isAnonymous: anon && !email, isAdmin: !!email,
    ensureSession: async () => { if (!email) setAnon(true); },
    recapSeen: seen, markRecapSeen: async (id) => { setSeen(id); },
    gameBest, saveGameBest: async (n) => { setGameBest(n); },
    gameSaved, saveGameSaved: async (s) => { setGameSaved(s); },
    signInWithEmail: async () => undefined,
    verifyCode: async (e) => { setEmail(e || 'dev@example.com'); },
    signOut: async () => { setEmail(null); setAnon(false); },
  }), [email, anon, seen, gameBest, gameSaved]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="label fixed bottom-2 left-2 z-[80] bg-blood px-2 py-1 text-white">Fixtures mode — not real data. Voting needs no sign-in. Organizer login at /admin: any email, any 6-digit code</div>
    </Ctx.Provider>
  );
}
export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('no provider');
  return v;
}
