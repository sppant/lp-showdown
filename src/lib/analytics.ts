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

// Nothing is written to the visitor's device: "already counted this visit" lives in memory only.
let visited = false;
let signedInCounted = false;

export function externalReferrerHost(referrer: string, ownHost: string): string | undefined {
  try {
    const h = new URL(referrer).host.toLowerCase().replace(/^www\./, '');
    return h && h !== ownHost.toLowerCase().replace(/^www\./, '') && /^[a-z0-9.-]{1,80}$/.test(h) ? h : undefined;
  } catch { return undefined; }
}

export function trackPageview(path: string): void {
  if (!allowed()) return;
  if (!visited) {
    visited = true;
    track('visit', { path, referrer: externalReferrerHost(document.referrer, location.host) });
  }
  track('pageview', { path });
}

export const trackSignInStarted = (): void => track('signin_started');

/** True when this page load came from clicking the emailed sign-in link (read before the auth client clears the URL). */
export const landedFromSignInLink = typeof location !== 'undefined' && /[#&?]access_token=|[?&]code=/.test(location.hash + location.search);

export function trackSignedIn(): void {
  if (signedInCounted) return;
  signedInCounted = true;
  track('signed_in');
}
