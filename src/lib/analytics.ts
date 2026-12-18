import { supabase } from './supabase';

/** Honour Do Not Track and Global Privacy Control; never track local development. */
export function trackingAllowed(env: { dev: boolean; dnt?: string | null; gpc?: boolean }): boolean {
  return !env.dev && env.dnt !== '1' && env.dnt !== 'yes' && !env.gpc;
}

const allowed = () =>
  !!supabase && trackingAllowed({
    dev: import.meta.env.DEV,
    dnt: typeof navigator === 'undefined' ? null : navigator.doNotTrack,
    gpc: typeof navigator === 'undefined' ? false : (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl,
  });

type Kind = 'pageview' | 'visit' | 'listen' | 'signin_started' | 'signed_in';

/** Fire-and-forget. The server derives country, device and the anonymous daily visitor hash itself. */
export function track(kind: Kind, o: { path?: string; referrer?: string; song?: string } = {}): void {
  if (!allowed() || !supabase) return;
  Promise.resolve(supabase.rpc('track_event', { p_kind: kind, p_path: o.path ?? null, p_referrer: o.referrer ?? null, p_song: o.song ?? null }))
    .then(undefined, () => { /* analytics must never affect the app */ });
}

const SESSION_FLAG = 'lps_visit';
const SIGNIN_FLAG = 'lps_signin';

export function externalReferrerHost(referrer: string, ownHost: string): string | undefined {
  try {
    const h = new URL(referrer).host.toLowerCase().replace(/^www\./, '');
    return h && h !== ownHost.toLowerCase().replace(/^www\./, '') && /^[a-z0-9.-]{1,80}$/.test(h) ? h : undefined;
  } catch { return undefined; }
}

export function trackPageview(path: string): void {
  if (!allowed()) return;
  try {
    if (!sessionStorage.getItem(SESSION_FLAG)) {
      sessionStorage.setItem(SESSION_FLAG, '1');
      track('visit', { path, referrer: externalReferrerHost(document.referrer, location.host) });
    }
  } catch { /* storage blocked: still count the pageview */ }
  track('pageview', { path });
}

export function trackSignInStarted(): void {
  try { sessionStorage.setItem(SIGNIN_FLAG, '1'); } catch { /* ignore */ }
  track('signin_started');
}

/** Counts a completed sign-in only when this session started one (not every restored session). */
export function trackSignedInIfStarted(): void {
  try {
    if (sessionStorage.getItem(SIGNIN_FLAG)) { sessionStorage.removeItem(SIGNIN_FLAG); track('signed_in'); }
  } catch { /* ignore */ }
}
