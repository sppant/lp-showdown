import { Link } from 'react-router-dom';
import { REPO_URL } from '@/lib/legal';

export function Footer() {
  return (
    <footer className="relative z-10 mt-24 border-t border-white/10">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-5 py-8 sm:px-8">
        <p className="label">LP SHOWDOWN · Unofficial fan project</p>
        <p className="max-w-3xl text-xs leading-relaxed text-bone-mute">
          Not affiliated with, endorsed by, or connected to Linkin Park, Warner Records, Machine Shop Recordings or YouTube. Linkin Park and
          all song and album titles are the property of their respective owners and are used here only to identify songs. Song pictures and
          previews are provided by YouTube’s own thumbnails and embedded player; no music is hosted here.
        </p>
        <nav aria-label="Legal" className="label flex flex-wrap gap-x-6 gap-y-2">
          <Link to="/privacy" className="hover:text-white">Privacy</Link>
          <Link to="/terms" className="hover:text-white">Terms</Link>
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="hover:text-white">Source &amp; contact</a>
        </nav>
      </div>
    </footer>
  );
}
