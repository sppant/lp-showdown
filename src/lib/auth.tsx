import { landedFromSignInLink, trackSignInStarted, trackSignedIn } from './analytics';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, isConfigured } from './supabase';
import { isAdmin as fetchIsAdmin } from './api';
import { ApiError } from './errors';
import type { Saved } from './goals';

export interface AuthValue {
  configured: boolean;
  loading: boolean;
  email: string | null;
  /** Id of the current session's user, anonymous or not. */
  userId: string | null;
  /** True for the invisible account created when someone votes without signing in. */
  isAnonymous: boolean;
  isAdmin: boolean;
  /** The last result the fan has already seen in the welcome-back recap (kept in their account, not on the device). */
  recapSeen: string | null;
  markRecapSeen: (matchupId: string) => Promise<void>;
  /** Best Stage Dive score, kept in the anonymous account (not on the device). */
  gameBest: number | null;
  saveGameBest: (score: number) => Promise<void>;
  /** Stage Hop daily goal progress, day streak and the sound switch, kept in the account (not on the device). */
  gameSaved: Saved | null;
  saveGameSaved: (s: Saved) => Promise<void>;
  /** Makes sure there is a session to vote with, creating an anonymous one if needed (no email, no form). */
  ensureSession: () => Promise<void>;
  /** Sends a magic link (and a 6-digit code, if the email template includes {{ .Token }}). */
  signInWithEmail: (email: string) => Promise<void>;
  verifyCode: (email: string, code: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(isConfigured);
  const [admin, setAdmin] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((evt, s) => { setSession(s); if (evt === 'SIGNED_IN' && landedFromSignInLink) trackSignedIn(); });
    return () => { active = false; sub.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    let active = true;
    if (!session || session.user.is_anonymous) { setAdmin(false); return; }
    fetchIsAdmin().then((v) => active && setAdmin(v));
    return () => { active = false; };
  }, [session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const signInWithEmail = useCallback(async (email: string) => {
    if (!supabase) throw new ApiError('NOT_CONFIGURED');
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}${import.meta.env.BASE_URL}`, shouldCreateUser: true },
    });
    if (error) throw new Error(error.message);
    trackSignInStarted();
  }, []);

  const verifyCode = useCallback(async (email: string, code: string) => {
    if (!supabase) throw new ApiError('NOT_CONFIGURED');
    const { error } = await supabase.auth.verifyOtp({ email, token: code.trim(), type: 'email' });
    if (error) throw new Error(error.message);
    trackSignedIn();
  }, []);

  const ensureSession = useCallback(async () => {
    if (!supabase) throw new ApiError('NOT_CONFIGURED');
    const { data } = await supabase.auth.getSession();
    if (data.session) return;
    const { error } = await supabase.auth.signInAnonymously();
    if (error) throw new ApiError('AUTH_REQUIRED'); // anonymous sign-ins unavailable: the UI falls back to email sign-in
  }, []);

  const markRecapSeen = useCallback(async (matchupId: string) => {
    if (!supabase) return;
    const { error } = await supabase.auth.updateUser({ data: { recap_seen: matchupId } });
    if (error) throw new Error(error.message);
  }, []);

  const saveGameBest = useCallback(async (score: number) => {
    if (!supabase) return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;          // no account yet: the best only lasts for this visit
    const { error } = await supabase.auth.updateUser({ data: { game_best: score } });
    if (error) throw new Error(error.message);
  }, []);

  const saveGameSaved = useCallback(async (saved: Saved) => {
    if (!supabase) return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;          // no account yet: it only lasts for this visit
    const { error } = await supabase.auth.updateUser({ data: { game_saved: saved } });
    if (error) throw new Error(error.message);
  }, []);

  const signOut = useCallback(async () => { await supabase?.auth.signOut(); }, []);

  const value = useMemo<AuthValue>(
    () => ({
      configured: isConfigured, loading, email: session?.user.email ?? null, userId: session?.user.id ?? null,
      isAnonymous: !!session?.user.is_anonymous, isAdmin: admin, ensureSession,
      recapSeen: (session?.user.user_metadata?.recap_seen as string | undefined) ?? null, markRecapSeen,
      gameBest: (session?.user.user_metadata?.game_best as number | undefined) ?? null, saveGameBest,
      gameSaved: (session?.user.user_metadata?.game_saved as Saved | undefined) ?? null, saveGameSaved, signInWithEmail, verifyCode, signOut,
    }),
    [loading, session, admin, ensureSession, markRecapSeen, saveGameBest, saveGameSaved, signInWithEmail, verifyCode, signOut],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside <AuthProvider>');
  return v;
}
