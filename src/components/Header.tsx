import { Link, NavLink } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth';

const NAV = [
  { to: '/', label: 'Daily Battle', end: true },
  { to: '/hall-of-fame', label: 'Hall of Fame' },
  { to: '/statistics', label: 'Statistics' },
  { to: '/play', label: 'Play' },
];

export function Wordmark() {
  return (
    <Link to="/" aria-label="LP SHOWDOWN — home" className="group flex items-center gap-2.5">
      <span aria-hidden className="grid h-8 w-8 place-items-center bg-blood display text-lg text-white transition-transform group-hover:-rotate-3">LP</span>
      <span className="display text-2xl tracking-wide">SHOWDOWN</span>
    </Link>
  );
}

export function Header() {
  const { isAdmin } = useAuth();
  return (
    <header className="relative z-20 border-b border-white/10 bg-ink-950/80 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4 sm:px-8">
        <div className="flex items-center gap-4">
          <Wordmark />
          <span className="label hidden border-l border-white/15 pl-4 lg:inline">Unofficial fan project</span>
        </div>

        <nav aria-label="Primary" className="order-3 flex w-full items-center justify-between gap-1 sm:order-none sm:w-auto sm:gap-2">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}
              className={({ isActive }) =>
                `label whitespace-nowrap border-b-2 px-0.5 py-2 text-[0.625rem] tracking-[0.08em] transition-colors sm:px-3 sm:text-[0.6875rem] sm:tracking-[0.18em] ${isActive ? 'border-blood text-bone' : 'border-transparent hover:text-bone'}`}>
              {n.label}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {isAdmin && (
            <Link to="/admin" className="label inline-flex items-center gap-1.5 px-2 py-2 hover:text-bone"><ShieldCheck size={14} />Admin</Link>
          )}
        </div>
      </div>
      <p className="label border-t border-white/5 py-1.5 text-center text-[0.625rem] lg:hidden">Unofficial fan project</p>
    </header>
  );
}
