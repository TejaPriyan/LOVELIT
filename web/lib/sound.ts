// Procedural Web Audio soundscape player for LOVELIT wishes.
// Generates gentle music-box chimes, warm felt chords, starlight arpeggios and tactile envelope notes
// entirely in the browser with zero external audio files.

import type { SoundscapeId } from '../../shared/types.ts';

interface PresetPattern {
  notes: number[]; // Hz
  intervalMs: number;
  wave: OscillatorType;
  attack: number;
  decay: number;
  gain: number;
  cutoff: number;
}

const PATTERNS: Record<Exclude<SoundscapeId, 'none'>, PresetPattern> = {
  // F major / D minor music box waltz
  'music-box': {
    notes: [523.25, 659.25, 783.99, 1046.5, 880.0, 659.25, 587.33, 698.46, 880.0, 1174.66, 987.77, 783.99],
    intervalMs: 680,
    wave: 'sine',
    attack: 0.012,
    decay: 1.9,
    gain: 0.065,
    cutoff: 3200,
  },
  // Warm low-passed triangle pad chords
  'warm-piano': {
    notes: [261.63, 329.63, 392.0, 493.88, 220.0, 329.63, 392.0, 440.0, 174.61, 261.63, 349.23, 440.0],
    intervalMs: 1150,
    wave: 'triangle',
    attack: 0.08,
    decay: 2.8,
    gain: 0.075,
    cutoff: 1200,
  },
  // Airy high pentatonic chimes
  'starlight-chimes': {
    notes: [587.33, 739.99, 880.0, 1108.73, 1174.66, 880.0, 659.25, 987.77, 1318.51, 880.0],
    intervalMs: 880,
    wave: 'sine',
    attack: 0.02,
    decay: 2.5,
    gain: 0.055,
    cutoff: 4200,
  },
  // Gentle harp arpeggios
  'garden-breeze': {
    notes: [329.63, 392.0, 493.88, 587.33, 659.25, 493.88, 392.0, 293.66, 392.0, 493.88, 659.25, 783.99],
    intervalMs: 540,
    wave: 'triangle',
    attack: 0.025,
    decay: 1.8,
    gain: 0.058,
    cutoff: 2000,
  },
};

function makeContext(): AudioContext | null {
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    return Ctor ? new Ctor() : null;
  } catch {
    return null;
  }
}

export interface SoundHandle {
  stop(): void;
}

/** Starts looping a gentle procedural soundscape. Call from a user gesture so browsers allow audio. */
export function startSoundscape(id: SoundscapeId): SoundHandle | null {
  if (id === 'none' || !(id in PATTERNS)) return null;
  const ctx = makeContext();
  if (!ctx) return null;
  const pat = PATTERNS[id];

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, ctx.currentTime);
  master.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 0.6);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = pat.cutoff;
  filter.connect(master);
  master.connect(ctx.destination);

  let step = 0;
  let stopped = false;

  const playNote = () => {
    if (stopped || ctx.state === 'closed') return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const freq = pat.notes[step % pat.notes.length] as number;
    step += 1;

    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = pat.wave;
    osc.frequency.setValueAtTime(freq, now);

    // Subtle harmonic overtone for warmth
    const over = ctx.createOscillator();
    const overGain = ctx.createGain();
    over.type = 'sine';
    over.frequency.setValueAtTime(freq * 2, now);
    overGain.gain.setValueAtTime(0.16, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(pat.gain, now + pat.attack);
    env.gain.exponentialRampToValueAtTime(0.0001, now + pat.decay);

    osc.connect(env);
    over.connect(overGain);
    overGain.connect(env);
    env.connect(filter);

    osc.start(now);
    over.start(now);
    osc.stop(now + pat.decay + 0.05);
    over.stop(now + pat.decay + 0.05);
  };

  void ctx.resume().catch(() => {});
  playNote();
  const timer = window.setInterval(playNote, pat.intervalMs);

  return {
    stop() {
      if (stopped) return;
      stopped = true;
      window.clearInterval(timer);
      try {
        const now = ctx.currentTime;
        master.gain.cancelScheduledValues(now);
        master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
        master.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
        window.setTimeout(() => void ctx.close().catch(() => {}), 300);
      } catch {
        void ctx.close().catch(() => {});
      }
    },
  };
}

let sharedChimeCtx: AudioContext | null = null;

function getChimeContext(): AudioContext | null {
  if (sharedChimeCtx && sharedChimeCtx.state !== 'closed') return sharedChimeCtx;
  sharedChimeCtx = makeContext();
  return sharedChimeCtx;
}

/** A soft three-note shimmer played when breaking a wax seal, unwrapping a wish or sending a thank-you reaction. */
export function playChime(notes: readonly number[] = [523.25, 659.25, 783.99]): void {
  const ctx = getChimeContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  const now = ctx.currentTime;
  notes.forEach((freq, i) => {
    const start = now + i * 0.09;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.055, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.95);
  });
}

const SPARKLE_NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
let sparkleStep = 0;

/** A delicate single pentatonic sparkle note for interactive taps and page turns. */
export function playTapSparkle(): void {
  const ctx = getChimeContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  const freq = SPARKLE_NOTES[sparkleStep % SPARKLE_NOTES.length] as number;
  sparkleStep += 1;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.032, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.52);
}
