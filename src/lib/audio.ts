/**
 * Stage Hop sound, made from scratch with the browser's Web Audio (no sound files, nothing licensed, no music by anyone else):
 * short synthesized effects and a quiet drum-and-bass loop that speeds up as the run does. It starts only after a tap or key
 * press (browsers require that), does nothing where Web Audio is missing, and the sound can be switched off.
 */
type Ctx = AudioContext;
let ctx: Ctx | null = null, master: GainNode | null = null, muted = false;
let loopTimer = 0, nextBeat = 0, beat = 0, tempoOf: () => number = () => 1;

const make = (): Ctx | null => {
  if (ctx) return ctx;
  const C = typeof window === 'undefined' ? undefined : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  if (!C) return null;
  try { ctx = new C(); master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination); } catch { ctx = null; }
  return ctx;
};

/** Call from a tap or key press: creates and wakes up the audio (needed once, harmless after). */
export function unlock() { const c = make(); if (c && c.state === 'suspended') void c.resume(); }
export const isMuted = () => muted;
export function setMuted(m: boolean) { muted = m; if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.02); }

interface Tone { f: number; to?: number; type?: OscillatorType; dur: number; vol?: number; at?: number }
function tone(t: Tone) {
  if (muted || !ctx || !master) return;
  const t0 = ctx.currentTime + (t.at ?? 0), o = ctx.createOscillator(), g = ctx.createGain();
  o.type = t.type ?? 'square'; o.frequency.setValueAtTime(t.f, t0);
  if (t.to) o.frequency.exponentialRampToValueAtTime(t.to, t0 + t.dur);
  const v = t.vol ?? 0.15;
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t0 + t.dur);
  o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + t.dur + 0.02);
}
function noise(dur: number, vol: number, hp = 800, at = 0) {
  if (muted || !ctx || !master) return;
  const t0 = ctx.currentTime + at, len = Math.max(1, Math.floor(ctx.sampleRate * dur)), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = buf; f.type = 'highpass'; f.frequency.value = hp;
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t0);
}

// A minor pentatonic ladder: guitar picks climb it as you chain them, so a good arc sounds like a riff.
const LADDER = [440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5];
export type Sfx = 'jump' | 'air' | 'pick' | 'perfect' | 'close' | 'power' | 'saved' | 'bounce' | 'crumble' | 'goal' | 'crash' | 'land';
/** `n` is how many picks in a row (for the climbing pick note). */
export function sfx(name: Sfx, n = 0) {
  switch (name) {
    case 'jump': tone({ f: 260, to: 520, dur: 0.12, vol: 0.12 }); break;
    case 'air': tone({ f: 420, to: 840, dur: 0.12, type: 'triangle', vol: 0.14 }); break;
    case 'land': noise(0.05, 0.06, 400); break;
    case 'pick': tone({ f: LADDER[Math.min(n, LADDER.length - 1)], dur: 0.14, type: 'triangle', vol: 0.16 }); break;
    case 'perfect': [0, 1, 2, 3].forEach((i) => tone({ f: LADDER[4 + i] ?? 1318, dur: 0.16, type: 'triangle', vol: 0.15, at: i * 0.06 })); break;
    case 'close': tone({ f: 880, to: 1320, dur: 0.1, type: 'square', vol: 0.09 }); break;
    case 'power': [523.25, 659.25, 783.99].forEach((f, i) => tone({ f, dur: 0.14, type: 'square', vol: 0.1, at: i * 0.07 })); break;
    case 'saved': noise(0.25, 0.18, 300); tone({ f: 200, to: 80, dur: 0.25, type: 'sawtooth', vol: 0.16 }); break;
    case 'bounce': tone({ f: 180, to: 700, dur: 0.22, type: 'sine', vol: 0.22 }); break;
    case 'crumble': noise(0.22, 0.14, 200); break;
    case 'goal': [659.25, 783.99, 987.77, 1318.5].forEach((f, i) => tone({ f, dur: 0.18, type: 'triangle', vol: 0.15, at: i * 0.09 })); break;
    case 'crash': noise(0.45, 0.3, 150); tone({ f: 220, to: 50, dur: 0.4, type: 'sawtooth', vol: 0.2 }); break;
  }
}

// The loop: 16 steps. Kick on the beat, hat between, and a short bass riff.
const BASS = [55, 0, 55, 0, 65.4, 0, 55, 0, 49, 0, 49, 0, 58.3, 0, 65.4, 0];
function step16(i: number, at: number) {
  if (muted || !ctx) return;
  const w = at - ctx.currentTime;
  if (i % 4 === 0) { tone({ f: 120, to: 40, dur: 0.14, type: 'sine', vol: 0.3, at: w }); }
  if (i % 4 === 2) noise(0.04, 0.05, 6000, w);
  if (i % 8 === 4) noise(0.1, 0.1, 1500, w);
  const b = BASS[i % 16]; if (b) tone({ f: b, dur: 0.16, type: 'sawtooth', vol: 0.09, at: w });
}
/** Starts the beat. `tempo` is asked for each step, so the loop can speed up with the run (1 is normal). */
export function startLoop(tempo: () => number = () => 1) {
  const c = make(); if (!c) return;
  stopLoop(); tempoOf = tempo; beat = 0; nextBeat = c.currentTime + 0.05;
  loopTimer = window.setInterval(() => {
    if (!ctx) return;
    while (nextBeat < ctx.currentTime + 0.12) { step16(beat, nextBeat); beat = (beat + 1) % 16; nextBeat += 0.125 / Math.max(0.5, tempoOf()); }
  }, 30);
}
export function stopLoop() { if (loopTimer) { window.clearInterval(loopTimer); loopTimer = 0; } }
