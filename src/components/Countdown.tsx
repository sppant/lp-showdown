import { useEffect, useRef, useState } from 'react';
import { formatCountdown } from '@/lib/time';

export function useServerNow(skewMs: number, tickMs = 250) {
  const [now, setNow] = useState(() => Date.now() + skewMs);
  useEffect(() => {
    setNow(Date.now() + skewMs);
    const id = window.setInterval(() => setNow(Date.now() + skewMs), tickMs);
    return () => window.clearInterval(id);
  }, [skewMs, tickMs]);
  return now;
}

/** Live HH:MM:SS to the backend-provided deadline. The deadline itself is computed in PostgreSQL. */
export function Countdown({ endsAt, skewMs, onExpire, label = 'Voting closes in', compact = false }: {
  endsAt: string; skewMs: number; onExpire?: () => void; label?: string; compact?: boolean;
}) {
  const now = useServerNow(skewMs);
  const remaining = Date.parse(endsAt) - now;
  const text = formatCountdown(remaining);
  const fired = useRef<string | null>(null);

  useEffect(() => {
    if (remaining <= 0 && fired.current !== endsAt) { fired.current = endsAt; onExpire?.(); }
  }, [remaining, endsAt, onExpire]);

  const parts = text.split(':');
  return (
    <div>
      <p className="label text-bone-dim">{label}</p>
      <div role="timer" aria-label={`${label} ${text}`} data-testid="countdown" data-text={text}
        className={`flex items-baseline gap-1 font-mono font-bold leading-none tracking-tight tabular-nums ${compact ? 'mt-1 text-lg text-blood-bright sm:text-3xl' : 'mt-2 text-5xl sm:text-7xl'}`}>
        {parts.map((p, i) => (
          <span key={i} className="flex items-baseline gap-1">
            <span className={remaining <= 0 ? 'text-bone-mute' : compact ? '' : 'text-bone'}>{p}</span>
            {i < 2 && <span className="text-blood" aria-hidden>:</span>}
          </span>
        ))}
      </div>
    </div>
  );
}
