import { describe, it, expect } from 'vitest';
import { isMuted, setMuted, sfx, startLoop, stopLoop, unlock } from '@/lib/audio';

describe('sound', () => {
  it('does nothing, and never throws, where the browser has no Web Audio', () => {
    expect(() => { unlock(); sfx('jump'); sfx('pick', 3); sfx('crash'); startLoop(); stopLoop(); }).not.toThrow();
  });
  it('remembers the mute switch', () => {
    setMuted(true); expect(isMuted()).toBe(true);
    setMuted(false); expect(isMuted()).toBe(false);
  });
});
