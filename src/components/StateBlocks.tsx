import type { ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { describeError } from '@/lib/errors';
import { Artwork } from './Artwork';
import type { Song } from '@/lib/types';

export function Section({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`mx-auto w-full max-w-7xl px-5 sm:px-8 ${className}`}>{children}</section>;
}

export function PageTitle({ eyebrow, title, children }: { eyebrow: string; title: ReactNode; children?: ReactNode }) {
  return (
    <Section className="pb-10 pt-14 sm:pt-20">
      <p className="label text-blood-bright">{eyebrow}</p>
      <h1 className="display mt-3 text-balance text-6xl sm:text-8xl">{title}</h1>
      {children && <p className="mt-5 max-w-2xl text-lg text-bone-dim">{children}</p>}
    </Section>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="border border-blood/50 bg-blood/5 p-8">
      <AlertTriangle className="text-blood-bright" size={28} />
      <h2 className="display mt-4 text-4xl">Signal lost.</h2>
      <p className="mt-2 max-w-xl text-bone-dim">{describeError(error)}</p>
      {onRetry && <button type="button" onClick={onRetry} className="btn-ghost mt-6"><RefreshCw size={18} />Try again</button>}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="border border-white/10 p-10 text-center">
      <h2 className="display text-4xl sm:text-5xl">{title}</h2>
      {children && <p className="mx-auto mt-3 max-w-xl text-bone-dim">{children}</p>}
    </div>
  );
}

export function ConfigNeeded() {
  return (
    <div className="border border-white/15 p-8" role="status">
      <p className="label text-blood-bright">Setup required</p>
      <h2 className="display mt-2 text-4xl">Backend not connected.</h2>
      <p className="mt-3 max-w-2xl text-bone-dim">
        This build has no Supabase credentials. Set <code className="font-mono text-bone">VITE_SUPABASE_URL</code> and{' '}
        <code className="font-mono text-bone">VITE_SUPABASE_ANON_KEY</code> (see <code className="font-mono text-bone">.env.example</code> and the README), then rebuild.
      </p>
    </div>
  );
}

export function MatchupSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading matchup" role="status" className="relative grid grid-cols-1 gap-5 md:grid-cols-2 md:gap-10">
      {[0, 1].map((i) => (
        <div key={i} className="animate-pulse border border-white/10 bg-ink-900/60">
          <div className="aspect-square bg-ink-700" />
          <div className="space-y-4 p-7"><div className="h-12 w-3/4 bg-ink-700" /><div className="h-3 w-1/2 bg-ink-700" /><div className="h-16 bg-ink-700" /></div>
        </div>
      ))}
      <span className="sr-only">Loading…</span>
    </div>
  );
}

export function Champion({ song, caption = 'The ultimate Linkin Park song' }: { song: Song; caption?: string }) {
  return (
    <div className="relative overflow-hidden border border-blood/60 bg-ink-900">
      <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-blood/20 blur-3xl" aria-hidden />
      <div className="grid items-center md:grid-cols-[minmax(0,26rem)_1fr]">
        <Artwork song={song} />
        <div className="p-7 sm:p-12">
          <p className="label text-blood-bright">★ Champion</p>
          <h2 className="display mt-3 text-balance text-6xl sm:text-8xl">{song.title}</h2>
          <p className="label mt-5 text-bone-dim">{song.album} · {song.release_year}</p>
          <p className="mt-6 max-w-md text-bone-dim">{caption}. Every other song was eliminated by the community, one day at a time.</p>
        </div>
      </div>
    </div>
  );
}
