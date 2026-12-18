import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { Countdown } from '@/components/Countdown';

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-18T23:59:00Z') }));
afterEach(() => vi.useRealTimers());

describe('Countdown', () => {
  it('shows HH:MM:SS to the backend deadline and ticks down', () => {
    // deadline = midnight ET on 2026-12-19 = 05:00:00Z
    render(<Countdown endsAt="2026-12-19T05:00:00Z" skewMs={0} />);
    expect(screen.getByTestId('countdown')).toHaveAttribute('data-text', '05:01:00');
    act(() => { vi.advanceTimersByTime(61_000); });
    expect(screen.getByTestId('countdown')).toHaveAttribute('data-text', '04:59:59');
  });

  it('follows the server clock, not a wrong device clock', () => {
    // device is 10 minutes fast; server says it is 23:49Z → 5h11m left
    render(<Countdown endsAt="2026-12-19T05:00:00Z" skewMs={-10 * 60_000} />);
    expect(screen.getByTestId('countdown')).toHaveAttribute('data-text', '05:11:00');
  });

  it('fires onExpire once when it reaches zero and never goes negative', () => {
    const onExpire = vi.fn();
    render(<Countdown endsAt="2026-12-18T23:59:03Z" skewMs={0} onExpire={onExpire} />);
    expect(onExpire).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(5_000); });
    expect(onExpire).toHaveBeenCalledTimes(1);
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(onExpire).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('countdown')).toHaveAttribute('data-text', '00:00:00');
  });
});
