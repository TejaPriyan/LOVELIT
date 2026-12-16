// Gentle ambient soundscapes synthesized cleanly in the browser with Web Audio.
// No external audio files or third-party hosts are required.

import type { SoundscapeId } from './types.ts';

export interface SoundscapeDef {
  id: SoundscapeId;
  label: string;
  blurb: string;
}

export const SOUNDSCAPES: SoundscapeDef[] = [
  { id: 'none', label: 'Quiet', blurb: 'No background music.' },
  { id: 'music-box', label: 'Music box', blurb: 'Delicate crystalline chimes in a slow waltz.' },
  { id: 'warm-piano', label: 'Warm keys', blurb: 'Soft felt-like chords that swell gently.' },
  { id: 'starlight-chimes', label: 'Starlight chimes', blurb: 'Airy pentatonic notes for evening wishes.' },
  { id: 'garden-breeze', label: 'Garden breeze', blurb: 'Gentle harp-like arpeggios and soft shimmer.' },
  { id: 'birthday-box', label: 'Birthday music box', blurb: 'Delicate celesta arrangement of the birthday melody.' },
  { id: 'rain-piano', label: 'Soft rain & piano', blurb: 'Warm felt piano chords layered with gentle rainfall.' },
  { id: 'warm-guitar', label: 'Acoustic warmth', blurb: 'Soft nylon-guitar fingerpicked arpeggios.' },
  { id: 'lullaby-bells', label: 'Lullaby bells', blurb: 'Dreamy celesta and bell lullaby arpeggios.' },
];

export const SOUNDSCAPE_BY_ID: Record<string, SoundscapeDef> = Object.fromEntries(SOUNDSCAPES.map((s) => [s.id, s]));
