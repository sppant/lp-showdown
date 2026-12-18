import { ExternalLink, Pause, Play } from 'lucide-react';
import type { Song } from '@/lib/types';

/** Privacy-friendly embed: nothing is requested from YouTube until the visitor presses Listen. */
export function previewUrl(song: Pick<Song, 'youtube_id' | 'preview_start'>): string {
  const start = Math.max(0, Math.round(song.preview_start ?? 0));
  const q = new URLSearchParams({ start: String(start), autoplay: '1', rel: '0', modestbranding: '1', playsinline: '1' });
  return `https://www.youtube-nocookie.com/embed/${song.youtube_id}?${q.toString()}`;
}

export function SongPreview({ song, playing, onToggle }: { song: Song; playing: boolean; onToggle: () => void }) {
  if (!song.youtube_id) return null;
  return (
    <div data-testid="song-preview">
      <div className="flex items-center gap-4">
        <button type="button" onClick={onToggle} aria-pressed={playing} aria-label={`${playing ? 'Stop' : 'Listen to'} ${song.title}`}
          className="label inline-flex items-center gap-2 border border-white/20 px-3 py-2 text-bone transition-colors hover:border-white/60 hover:bg-white/5">
          {playing ? <Pause size={14} /> : <Play size={14} />}{playing ? 'Stop' : 'Listen'}
        </button>
        <a href={`https://www.youtube.com/watch?v=${song.youtube_id}`} target="_blank" rel="noopener noreferrer"
          className="label inline-flex items-center gap-1.5 hover:text-bone">YouTube<ExternalLink size={12} /></a>
      </div>
      {!playing && <p className="mt-2 text-[11px] leading-snug text-bone-mute">Pressing Listen loads YouTube’s player (Google).</p>}
      {playing && (
        <div className="mt-4 aspect-video w-full overflow-hidden border border-white/10 bg-black">
          <iframe title={`Preview: ${song.title}`} src={previewUrl(song)} className="h-full w-full"
            allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
        </div>
      )}
    </div>
  );
}
