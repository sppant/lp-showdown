// DEV ONLY — see fixtureApi.ts.
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { AuthValue } from '@/lib/auth';

const Ctx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [email, setEmail] = useState<string | null>(null);
  const value = useMemo<AuthValue>(() => ({
    configured: true, loading: false, email, isAdmin: !!email,
    signInWithEmail: async () => undefined,
    verifyCode: async (e) => { setEmail(e || 'dev@example.com'); },
    signOut: async () => setEmail(null),
  }), [email]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="label fixed bottom-2 left-2 z-[80] bg-blood px-2 py-1 text-white">Fixtures mode — not real data. Sign in: any email, any 6-digit code</div>
    </Ctx.Provider>
  );
}
export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('no provider');
  return v;
}
