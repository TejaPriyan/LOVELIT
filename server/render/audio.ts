// Procedural WAV synthesizer for server-side MP4 video export.
// Renders the same gentle ambient soundscapes as web/lib/sound.ts into a mono 16-bit PCM WAV buffer
// so exported videos carry their selected music track with zero external audio assets.

import type { SoundscapeId } from '../../shared/types.ts';

interface PresetPattern {
  notes: readonly number[];
  intervalMs: number;
  wave: 'sine' | 'triangle';
  attack: number;
  decay: number;
  gain: number;
  cutoff: number;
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

  let step = 0;
  for (let start = 0; start < totalSamples; start += stepSamples) {
    const freq = pat.notes[step % pat.notes.length] as number;
    step += 1;
    const end = Math.min(totalSamples, start + decaySamples);
    const omega = (TWO_PI * freq) / SAMPLE_RATE;
    const freqPerSample = freq / SAMPLE_RATE;

    for (let i = start; i < end; i++) {
      const age = i - start;
      const env = age < attackSamples ? age / attackSamples : Math.exp(decayRate * (age - attackSamples));
      const fundamental = pat.wave === 'triangle' ? tri(age * freqPerSample) : Math.sin(age * omega);
      const overtone = Math.sin(age * omega * 2) * 0.16;
      mix[i] = (mix[i] as number) + (fundamental + overtone) * env * pat.gain;
    }
  }

  // Gentle one-pole lowpass filter matching each soundscape's warmth cutoff
  const rc = 1 / (TWO_PI * pat.cutoff);
  const dt = 1 / SAMPLE_RATE;
  const alpha = dt / (rc + dt);
  let prev = 0;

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
    let amp = 1;
    if (fadeIn > 0 && i < fadeIn) amp *= i / fadeIn;
    if (fadeOut > 0 && i >= totalSamples - fadeOut) amp *= (totalSamples - 1 - i) / fadeOut;
    const sample = Math.tanh(prev * amp);
    const pcm = Math.max(-32768, Math.min(32767, Math.round(sample * 32767)));
    buf.writeInt16LE(pcm, 44 + i * 2);
  }

  return buf;
}
