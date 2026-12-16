// Procedural Web Audio soundscape player for LOVELIT wishes.
// Generates gentle music-box chimes, warm felt chords, starlight arpeggios and tactile envelope notes
// entirely in the browser with zero external audio files.

import type { SoundscapeId } from '../../shared/types.ts';

interface PresetPattern {
  notes: readonly (number | readonly number[])[]; // Hz (single note or softly rolled chord)
  beats?: readonly number[]; // optional per-step rhythm multipliers relative to intervalMs
  intervalMs: number;
  wave: OscillatorType;
  attack: number;
  decay: number;
  gain: number;
  cutoff: number;
  overtoneRatio?: number;
  overtoneGain?: number;
  shimmerRatio?: number;
  shimmerGain?: number;
  bodySineGain?: number;
  chordSpreadSec?: number;
  rainGain?: number;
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
  // Classic Happy Birthday melody one octave up for a delicate celesta music-box feel
  'birthday-box': {
    notes: [
      523.25, 523.25, 587.33, 523.25, 698.46, 659.25,
      523.25, 523.25, 587.33, 523.25, 783.99, 698.46,
      523.25, 523.25, 1046.5, 880.0, 698.46, 659.25, 587.33,
      932.33, 932.33, 880.0, 698.46, 783.99, 698.46,
    ],
    beats: [
      0.65, 0.45, 1.0, 1.0, 1.0, 2.0,
      0.65, 0.45, 1.0, 1.0, 1.0, 2.0,
      0.65, 0.45, 1.0, 1.0, 1.0, 1.0, 1.8,
      0.65, 0.45, 1.0, 1.0, 1.0, 2.4,
    ],
    intervalMs: 440,
    wave: 'sine',
    attack: 0.008,
    decay: 1.65,
    gain: 0.062,
    cutoff: 3600,
    overtoneRatio: 2,
    overtoneGain: 0.22,
    shimmerRatio: 3,
    shimmerGain: 0.07,
  },
  // Warm low-passed felt piano chords layered with soft filtered rain ambience
  'rain-piano': {
    notes: [
      [174.61, 261.63, 329.63, 440.0],
      [146.83, 220.0, 261.63, 329.63],
      [116.54, 233.08, 293.66, 349.23],
      [130.81, 261.63, 329.63, 392.0],
      [174.61, 220.0, 329.63, 523.25],
      [146.83, 220.0, 293.66, 392.0],
    ],
    intervalMs: 2100,
    wave: 'triangle',
    attack: 0.06,
    decay: 3.1,
    gain: 0.042,
    cutoff: 950,
    overtoneRatio: 2,
    overtoneGain: 0.08,
    chordSpreadSec: 0.05,
    rainGain: 0.028,
  },
  // Soft nylon-guitar fingerpicked arpeggios with quick gentle pluck envelope
  'warm-guitar': {
    notes: [
      196.0, 293.66, 392.0, 493.88, 392.0, 293.66,
      164.81, 246.94, 329.63, 392.0, 329.63, 246.94,
      130.81, 261.63, 329.63, 493.88, 329.63, 261.63,
      146.83, 220.0, 293.66, 369.99, 293.66, 220.0,
    ],
    intervalMs: 420,
    wave: 'triangle',
    attack: 0.006,
    decay: 1.55,
    gain: 0.056,
    cutoff: 1650,
    overtoneRatio: 2,
    overtoneGain: 0.14,
    bodySineGain: 0.45,
  },
  // Dreamy celesta/bell lullaby arpeggio with crystalline harmonic overtone
  'lullaby-bells': {
    notes: [
      523.25, 659.25, 783.99, 987.77, 1046.5, 783.99, 659.25, 587.33,
      698.46, 880.0, 1046.5, 880.0, 698.46, 523.25, 659.25, 783.99,
    ],
    intervalMs: 760,
    wave: 'sine',
    attack: 0.014,
    decay: 2.8,
    gain: 0.052,
    cutoff: 4800,
    overtoneRatio: 2,
    overtoneGain: 0.2,
    shimmerRatio: 3,
    shimmerGain: 0.11,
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

function startRainBed(ctx: AudioContext, destination: AudioNode, level: number): AudioBufferSourceNode {
  const length = Math.max(1, Math.round(ctx.sampleRate * 3));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  // Soft pink-weighted noise for calm rainfall texture
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    channel[i] = (b0 + b1 + b2 + white * 0.1848) * 0.14;
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;

  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 1150;
  band.Q.value = 0.65;

  const smooth = ctx.createBiquadFilter();
  smooth.type = 'lowpass';
  smooth.frequency.value = 2100;

  const rainGain = ctx.createGain();
  rainGain.gain.value = level;

  src.connect(band);
  band.connect(smooth);
  smooth.connect(rainGain);
  rainGain.connect(destination);
  src.start();
  return src;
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

  const rainSource = pat.rainGain ? startRainBed(ctx, master, pat.rainGain) : null;

  let step = 0;
  let stopped = false;
  let timer = 0;

  const triggerVoice = (freq: number, startAt: number) => {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startAt);
    env.gain.linearRampToValueAtTime(pat.gain, startAt + pat.attack);
    env.gain.exponentialRampToValueAtTime(0.0001, startAt + pat.decay);
    env.connect(filter);

    const osc = ctx.createOscillator();
    osc.type = pat.wave;
    osc.frequency.setValueAtTime(freq, startAt);
    osc.connect(env);
    osc.start(startAt);
    osc.stop(startAt + pat.decay + 0.05);

    // Optional warm sine body layered with triangle pluck (nylon guitar)
    if (pat.bodySineGain) {
      const body = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      body.type = 'sine';
      body.frequency.setValueAtTime(freq, startAt);
      bodyGain.gain.setValueAtTime(pat.bodySineGain, startAt);
      body.connect(bodyGain);
      bodyGain.connect(env);
      body.start(startAt);
      body.stop(startAt + pat.decay + 0.05);
    }

    // Subtle harmonic overtone for warmth
    const over = ctx.createOscillator();
    const overGain = ctx.createGain();
    over.type = 'sine';
    over.frequency.setValueAtTime(freq * (pat.overtoneRatio ?? 2), startAt);
    overGain.gain.setValueAtTime(pat.overtoneGain ?? 0.16, startAt);
    over.connect(overGain);
    overGain.connect(env);
    over.start(startAt);
    over.stop(startAt + pat.decay + 0.05);

    // Optional crystalline high overtone with faster shimmer decay (celesta / lullaby bells)
    if (pat.shimmerRatio && pat.shimmerGain) {
      const shim = ctx.createOscillator();
      const shimEnv = ctx.createGain();
      const shimDecay = Math.max(0.18, pat.decay * 0.55);
      shim.type = 'sine';
      shim.frequency.setValueAtTime(freq * pat.shimmerRatio, startAt);
      shimEnv.gain.setValueAtTime(0.0001, startAt);
      shimEnv.gain.linearRampToValueAtTime(pat.gain * pat.shimmerGain, startAt + pat.attack);
      shimEnv.gain.exponentialRampToValueAtTime(0.0001, startAt + shimDecay);
      shim.connect(shimEnv);
      shimEnv.connect(filter);
      shim.start(startAt);
      shim.stop(startAt + shimDecay + 0.05);
    }
  };

  const playStep = () => {
    if (stopped || ctx.state === 'closed') return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const idx = step % pat.notes.length;
    const entry = pat.notes[idx]!;
    const beat = pat.beats ? (pat.beats[idx % pat.beats.length] ?? 1) : 1;
    step += 1;

    if (typeof entry === 'number') {
      triggerVoice(entry, now);
    } else {
      const spread = pat.chordSpreadSec ?? 0.045;
      entry.forEach((freq, i) => triggerVoice(freq, now + i * spread));
    }

    timer = window.setTimeout(playStep, Math.max(120, Math.round(pat.intervalMs * beat)));
  };

  void ctx.resume().catch(() => {});
  playStep();

  return {
    stop() {
      if (stopped) return;
      stopped = true;
      window.clearTimeout(timer);
      try {
        const now = ctx.currentTime;
        master.gain.cancelScheduledValues(now);
        master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
        master.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
        window.setTimeout(() => {
          try {
            rainSource?.stop();
          } catch {
            // already stopped
          }
          void ctx.close().catch(() => {});
        }, 300);
      } catch {
        try {
          rainSource?.stop();
        } catch {
          // ignore
        }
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
