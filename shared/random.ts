// A small seeded random generator. Drawings, particles and templates must come out the same every
// time for the same seed (so a picture export matches the screen, and a video matches both).

export type Rng = () => number;

/** mulberry32: fast, 32 bits of state, good enough for art */
export function rng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** a 32-bit hash of a string, for turning an id into a seed */
export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const between = (r: Rng, lo: number, hi: number) => lo + (hi - lo) * r();
export const pick = <T>(r: Rng, items: readonly T[]): T => items[Math.floor(r() * items.length) % items.length] as T;
export const jitter = (r: Rng, amount: number) => (r() - 0.5) * 2 * amount;
