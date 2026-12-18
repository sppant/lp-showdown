import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { LogIn, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { AuthDialog } from './AuthDialog';

const NAV = [
  { to: '/', label: 'Daily Battle', end: true },
  { to: '/hall-of-fame', label: 'Hall of Fame' },
  { to: '/statistics', label: 'Statistics' },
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
  const { configured, loading, email, isAdmin, signOut } = useAuth();
  const [open, setOpen] = useState(false);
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
                `label whitespace-nowrap border-b-2 px-1 py-2 transition-colors sm:px-3 ${isActive ? 'border-blood text-bone' : 'border-transparent hover:text-bone'}`}>
              {n.label}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {isAdmin && (
            <Link to="/admin" className="label inline-flex items-center gap-1.5 px-2 py-2 hover:text-bone"><ShieldCheck size={14} />Admin</Link>
          )}
          {configured && !loading && (email ? (
            <button type="button" onClick={() => signOut()} title={`Signed in as ${email}`}
              className="label inline-flex items-center gap-2 border border-white/15 px-3 py-2 hover:border-white/50 hover:text-bone">
              <LogOut size={14} /><span className="hidden max-w-[10rem] truncate sm:inline normal-case tracking-normal">{email}</span><span className="sm:hidden">Sign out</span>
            </button>
          ) : (
            <button type="button" onClick={() => setOpen(true)}
              className="label inline-flex items-center gap-2 border border-white/15 px-3 py-2 text-bone hover:border-blood hover:text-white">
              <LogIn size={14} />Sign in
            </button>
          ))}
        </div>
      </div>
      <p className="label border-t border-white/5 py-1.5 text-center text-[0.625rem] lg:hidden">Unofficial fan project</p>
      <AuthDialog open={open} onClose={() => setOpen(false)} />
    </header>
  );
}
