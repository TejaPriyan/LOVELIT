// Procedural WAV synthesizer for server-side MP4 video export.
// Renders the same gentle ambient soundscapes as web/lib/sound.ts into a mono 16-bit PCM WAV buffer
// so exported videos carry their selected music track with zero external audio assets.

import type { SoundscapeId } from '../../shared/types.ts';

interface PresetPattern {
  notes: readonly (number | readonly number[])[];
  beats?: readonly number[];
  intervalMs: number;
  wave: 'sine' | 'triangle';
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
  'music-box': {
    notes: [523.25, 659.25, 783.99, 1046.5, 880.0, 659.25, 587.33, 698.46, 880.0, 1174.66, 987.77, 783.99],
    intervalMs: 680,
    wave: 'sine',
    attack: 0.012,
    decay: 1.9,
    gain: 0.24,
    cutoff: 3200,
  },
  'warm-piano': {
    notes: [261.63, 329.63, 392.0, 493.88, 220.0, 329.63, 392.0, 440.0, 174.61, 261.63, 349.23, 440.0],
    intervalMs: 1150,
    wave: 'triangle',
    attack: 0.08,
    decay: 2.8,
    gain: 0.26,
    cutoff: 1200,
  },
  'starlight-chimes': {
    notes: [587.33, 739.99, 880.0, 1108.73, 1174.66, 880.0, 659.25, 987.77, 1318.51, 880.0],
    intervalMs: 880,
    wave: 'sine',
    attack: 0.02,
    decay: 2.5,
    gain: 0.22,
    cutoff: 4200,
  },
  'garden-breeze': {
    notes: [329.63, 392.0, 493.88, 587.33, 659.25, 493.88, 392.0, 293.66, 392.0, 493.88, 659.25, 783.99],
    intervalMs: 540,
    wave: 'triangle',
    attack: 0.025,
    decay: 1.8,
    gain: 0.22,
    cutoff: 2000,
  },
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
    gain: 0.24,
    cutoff: 3600,
    overtoneRatio: 2,
    overtoneGain: 0.22,
    shimmerRatio: 3,
    shimmerGain: 0.07,
  },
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
    gain: 0.14,
    cutoff: 950,
    overtoneRatio: 2,
    overtoneGain: 0.08,
    chordSpreadSec: 0.05,
    rainGain: 0.12,
  },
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
    gain: 0.21,
    cutoff: 1650,
    overtoneRatio: 2,
    overtoneGain: 0.14,
    bodySineGain: 0.45,
  },
  'lullaby-bells': {
    notes: [
      523.25, 659.25, 783.99, 987.77, 1046.5, 783.99, 659.25, 587.33,
      698.46, 880.0, 1046.5, 880.0, 698.46, 523.25, 659.25, 783.99,
    ],
    intervalMs: 760,
    wave: 'sine',
    attack: 0.014,
    decay: 2.8,
    gain: 0.2,
    cutoff: 4800,
    overtoneRatio: 2,
    overtoneGain: 0.2,
    shimmerRatio: 3,
    shimmerGain: 0.11,
  },
};

const SAMPLE_RATE = 44_100;
const TWO_PI = Math.PI * 2;

function tri(phase: number): number {
  const t = phase - Math.floor(phase);
  return t < 0.25 ? t * 4 : t < 0.75 ? 2 - t * 4 : t * 4 - 4;
}

/** Synthesizes a mono 16-bit PCM WAV buffer matching `sound` for `durationMs`, or null when silent. */
export function synthesizeSoundscapeWav(sound: SoundscapeId | undefined, durationMs: number): Buffer | null {
  if (!sound || sound === 'none' || !(sound in PATTERNS)) return null;
  if (!Number.isFinite(durationMs) || durationMs <= 0) return null;

  const pat = PATTERNS[sound];
  const totalSamples = Math.max(1, Math.round((durationMs / 1000) * SAMPLE_RATE));
  const mix = new Float32Array(totalSamples);

  const stepSamples = Math.max(1, Math.round((pat.intervalMs / 1000) * SAMPLE_RATE));
  const attackSamples = Math.max(1, Math.round(pat.attack * SAMPLE_RATE));
  const decaySamples = Math.max(attackSamples + 1, Math.round(pat.decay * SAMPLE_RATE));
  // Decay factor so the envelope reaches ~0.001 at decaySamples
  const decayRate = Math.log(0.001) / Math.max(1, decaySamples - attackSamples);
  const overRatio = pat.overtoneRatio ?? 2;
  const overGain = pat.overtoneGain ?? 0.16;
  const bodyGain = pat.bodySineGain ?? 0;
  const shimRatio = pat.shimmerRatio ?? 0;
  const shimGain = pat.shimmerGain ?? 0;
  const spreadSamples = Math.round((pat.chordSpreadSec ?? 0.045) * SAMPLE_RATE);

  const renderVoice = (freq: number, voiceStart: number) => {
    if (voiceStart >= totalSamples) return;
    const end = Math.min(totalSamples, voiceStart + decaySamples);
    const omega = (TWO_PI * freq) / SAMPLE_RATE;
    const freqPerSample = freq / SAMPLE_RATE;

    for (let i = voiceStart; i < end; i++) {
      const age = i - voiceStart;
      const env = age < attackSamples ? age / attackSamples : Math.exp(decayRate * (age - attackSamples));
      const fundamental = pat.wave === 'triangle' ? tri(age * freqPerSample) : Math.sin(age * omega);
      const body = bodyGain > 0 ? Math.sin(age * omega) * bodyGain : 0;
      const overtone = Math.sin(age * omega * overRatio) * overGain;
      let sample = (fundamental + body + overtone) * env;
      if (shimRatio > 0 && shimGain > 0) {
        const shimEnv = age < attackSamples ? age / attackSamples : Math.exp(decayRate * 1.8 * (age - attackSamples));
        sample += Math.sin(age * omega * shimRatio) * shimGain * shimEnv;
      }
      mix[i] = (mix[i] as number) + sample * pat.gain;
    }
  };

  let step = 0;
  let cursor = 0;
  while (cursor < totalSamples) {
    const idx = step % pat.notes.length;
    const entry = pat.notes[idx]!;
    const beat = pat.beats ? (pat.beats[idx % pat.beats.length] ?? 1) : 1;
    step += 1;

    if (typeof entry === 'number') {
      renderVoice(entry, cursor);
    } else {
      for (let v = 0; v < entry.length; v++) {
        renderVoice(entry[v] as number, cursor + v * spreadSamples);
      }
    }

    cursor += Math.max(1, Math.round(stepSamples * beat));
  }

  // Gentle one-pole lowpass filter matching each soundscape's warmth cutoff
  const rc = 1 / (TWO_PI * pat.cutoff);
  const dt = 1 / SAMPLE_RATE;
  const alpha = dt / (rc + dt);
  let prev = 0;

  // Optional deterministic filtered rain ambience (bandpass + lowpass noise bed)
  const rainLevel = pat.rainGain ?? 0;
  const rcHp = 1 / (TWO_PI * 420);
  const alphaHp = rcHp / (rcHp + dt);
  const rcLp = 1 / (TWO_PI * 1750);
  const alphaLp = dt / (rcLp + dt);
  let seed = 0x5241494e;
  let prevWhite = 0;
  let rainHp = 0;
  let rainLp = 0;

  const fadeIn = Math.min(Math.round(0.35 * SAMPLE_RATE), Math.floor(totalSamples / 2));
  const fadeOut = Math.min(Math.round(0.65 * SAMPLE_RATE), Math.floor(totalSamples / 2));

  const dataBytes = totalSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);

  // Standard RIFF/WAVE header (PCM, 1 channel, 44100 Hz, 16-bit)
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // audio format = PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 2, 28); // byte rate
  buf.writeUInt16LE(2, 32); // block align
  buf.writeUInt16LE(16, 34); // bits per sample
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < totalSamples; i++) {
    prev = prev + alpha * ((mix[i] as number) - prev);
    let signal = prev;
    if (rainLevel > 0) {
      // Deterministic xorshift32 white noise -> gentle bandpass/lowpass rain bed
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      const white = ((seed >>> 0) / 0xffffffff) * 2 - 1;
      rainHp = alphaHp * (rainHp + white - prevWhite);
      prevWhite = white;
      rainLp = rainLp + alphaLp * (rainHp - rainLp);
      const swell = 0.85 + 0.15 * Math.sin((TWO_PI * 0.18 * i) / SAMPLE_RATE);
      signal += rainLp * rainLevel * swell;
    }
    let amp = 1;
    if (fadeIn > 0 && i < fadeIn) amp *= i / fadeIn;
    if (fadeOut > 0 && i >= totalSamples - fadeOut) amp *= (totalSamples - 1 - i) / fadeOut;
    const sample = Math.tanh(signal * amp);
    const pcm = Math.max(-32768, Math.min(32767, Math.round(sample * 32767)));
    buf.writeInt16LE(pcm, 44 + i * 2);
  }

  return buf;
}
