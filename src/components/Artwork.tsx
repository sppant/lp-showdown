import { useState } from 'react';
import type { Song } from '@/lib/types';

// Original, procedurally generated cover art. It deliberately does NOT imitate any official artwork.
// When a song has an `artwork_url` (set later by an admin with properly licensed imagery) it is shown instead.

function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RED = '#e1251b';
const BONE = '#f4f1ec';
const MOTIFS = ['rings', 'bars', 'horizon', 'rays', 'circles', 'shards', 'dots', 'zero'] as const;
const ALBUM_MOTIF: Record<string, (typeof MOTIFS)[number]> = {
  'Hybrid Theory': 'rings', Meteora: 'bars', 'Minutes to Midnight': 'horizon', 'A Thousand Suns': 'rays',
  'Living Things': 'circles', 'The Hunting Party': 'shards', 'One More Light': 'dots', 'From Zero': 'zero',
};

function Motif({ kind, r }: { kind: (typeof MOTIFS)[number]; r: () => number }) {
  const rot = Math.floor(r() * 360);
  switch (kind) {
    case 'rings': {
      const hex = (rad: number) => Array.from({ length: 6 }, (_, i) => `${200 + rad * Math.cos((Math.PI / 3) * i)},${200 + rad * Math.sin((Math.PI / 3) * i)}`).join(' ');
      return (
        <g transform={`rotate(${rot % 60} 200 200)`} fill="none" stroke={BONE}>
          {[170, 140, 110, 80, 50].map((rad, i) => <polygon key={rad} points={hex(rad)} strokeWidth={i === 2 ? 3 : 1.2} opacity={0.25 + i * 0.12} />)}
          <polygon points={hex(24)} fill={RED} stroke="none" />
        </g>
      );
    }
    case 'bars':
      return (
        <g transform={`rotate(-24 200 200)`}>
          {Array.from({ length: 9 }, (_, i) => {
            const w = 14 + r() * 46;
            return <rect key={i} x={-60 + i * 56} y={-40} width={w} height={520} fill={i === 4 ? RED : BONE} opacity={i === 4 ? 1 : 0.1 + r() * 0.5} />;
          })}
        </g>
      );
    case 'horizon': {
      const cy = 150 + r() * 30;
      return (
        <g>
          <circle cx="200" cy={cy} r="86" fill={RED} />
          {Array.from({ length: 12 }, (_, i) => <rect key={i} x="0" y={cy + 8 + i * 18} width="400" height={2 + i * 1.6} fill="#0b0b0c" />)}
          <line x1="0" y1={cy + 6} x2="400" y2={cy + 6} stroke={BONE} strokeWidth="1.5" opacity="0.7" />
        </g>
      );
    }
    case 'rays': {
      const n = 28 + Math.floor(r() * 10);
      return (
        <g transform={`rotate(${rot} 200 200)`} stroke={BONE}>
          {Array.from({ length: n }, (_, i) => {
            const a = (Math.PI * 2 * i) / n;
            const r0 = 40 + r() * 20, r1 = 120 + r() * 90;
            return <line key={i} x1={200 + r0 * Math.cos(a)} y1={200 + r0 * Math.sin(a)} x2={200 + r1 * Math.cos(a)} y2={200 + r1 * Math.sin(a)} strokeWidth={i % 7 === 0 ? 3 : 1} opacity={i % 7 === 0 ? 0.9 : 0.35} />;
          })}
          <circle cx="200" cy="200" r="30" fill={RED} stroke="none" />
        </g>
      );
    }
    case 'circles':
      return (
        <g fill="none" stroke={BONE} strokeWidth="1.6" transform={`rotate(${rot} 200 200)`}>
          <circle cx="160" cy="200" r="90" opacity="0.7" />
          <circle cx="240" cy="200" r="90" opacity="0.7" />
          <circle cx="200" cy="140" r="90" opacity="0.7" />
          <circle cx="200" cy="200" r="34" fill={RED} stroke="none" />
        </g>
      );
    case 'shards':
      return (
        <g>
          {Array.from({ length: 7 }, (_, i) => {
            const x = r() * 400, y = r() * 400;
            const pts = [[x, y], [x + 60 + r() * 140, y + (r() - 0.5) * 120], [x + (r() - 0.3) * 120, y + 80 + r() * 140]];
            return <polygon key={i} points={pts.map((p) => p.join(',')).join(' ')} fill={i === 2 ? RED : 'none'} stroke={BONE} strokeWidth="1.4" opacity={i === 2 ? 0.95 : 0.2 + r() * 0.5} />;
          })}
        </g>
      );
    case 'dots': {
      const lit = Math.floor(r() * 36);
      return (
        <g>
          {Array.from({ length: 49 }, (_, i) => {
            const x = 70 + (i % 7) * 43, y = 70 + Math.floor(i / 7) * 43;
            const d = Math.hypot(x - 200, y - 200) / 220;
            return <circle key={i} cx={x} cy={y} r={i === lit ? 11 : 4.5 - d * 2.5} fill={i === lit ? RED : BONE} opacity={i === lit ? 1 : 0.85 - d * 0.6} />;
          })}
        </g>
      );
    }
    case 'zero':
    default:
      return (
        <g transform={`rotate(${rot} 200 200)`}>
          <circle cx="200" cy="200" r="104" fill="none" stroke={BONE} strokeWidth="26" strokeDasharray="560 94" opacity="0.92" />
          <line x1="90" y1="310" x2="310" y2="90" stroke={RED} strokeWidth="6" />
        </g>
      );
  }
}

type ArtSong = Pick<Song, 'slug' | 'title' | 'album' | 'release_year' | 'track_number' | 'artwork_url'> & Partial<Pick<Song, 'youtube_id'>>;

/** Image sources in order of preference: explicit artwork, then the official video's thumbnail. */
export function artworkSources(song: ArtSong): string[] {
  const out: string[] = [];
  if (song.artwork_url) out.push(song.artwork_url);
  if (song.youtube_id) out.push(`https://i.ytimg.com/vi/${song.youtube_id}/maxresdefault.jpg`, `https://i.ytimg.com/vi/${song.youtube_id}/hqdefault.jpg`);
  return out;
}

export function Artwork({ song, className = '' }: { song: ArtSong; className?: string }) {
  const sources = artworkSources(song);
  const [failed, setFailed] = useState(0); // how many sources have failed so far
  const src = sources[failed];
  if (src) {
    return (
      <img src={src} alt={`${song.title} — ${song.album}`} loading="lazy" referrerPolicy="no-referrer" key={src}
        onError={() => setFailed((n) => n + 1)}
        // YouTube answers a missing max-res thumbnail with a tiny grey placeholder instead of a 404.
        onLoad={(e) => { if (e.currentTarget.naturalWidth <= 120) setFailed((n) => n + 1); }}
        className={`aspect-square w-full bg-ink-900 object-cover ${className}`} />
    );
  }
  const seed = hash(song.slug);
  const kind = ALBUM_MOTIF[song.album] ?? MOTIFS[seed % MOTIFS.length];
  return (
    <svg viewBox="0 0 400 400" role="img" aria-label={`Generated artwork for ${song.title}`}
      className={`aspect-square w-full bg-ink-900 ${className}`} preserveAspectRatio="xMidYMid slice">
      <defs>
        <pattern id={`sc-${seed}`} width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="1" fill="#fff" opacity="0.035" /></pattern>
      </defs>
      <rect width="400" height="400" fill="#0b0b0c" />
      <Motif kind={kind} r={rng(seed)} />
      <rect width="400" height="400" fill={`url(#sc-${seed})`} />
      <rect x="10" y="10" width="380" height="380" fill="none" stroke={BONE} strokeOpacity="0.12" />
      <text x="24" y="378" fill={BONE} fillOpacity="0.55" fontFamily="JetBrains Mono, monospace" fontSize="11" letterSpacing="3">
        {String(song.track_number).padStart(2, '0')} / {song.release_year}
      </text>
    </svg>
  );
}
