/**
 * Seeded randomness. Nothing in the kit uses `Math.random`: the same seed gives the
 * same sequence on every device, so the same recipe always builds the same planet.
 */

/** 32-bit FNV-1a hash of a string. */
export function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Scrambles a 32-bit integer (murmur3 finaliser). */
export function mix32(x: number): number {
  let h = x >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * A stable sub-seed for one part of a planet (`seed` + `label`).
 * Adding a new option to the rings never shifts the shape of the surface, because each
 * part draws from its own stream.
 */
export function subSeed(seed: number, label: string): number {
  return mix32((seed >>> 0) ^ hash32(label));
}

/** A seeded random number generator (`makeRng`). Same seed, same numbers, in every engine. */
export interface Rng {
  /** Float in [0, 1). */
  next(): number;
  /** Unsigned integer in [0, 2^32). */
  int(): number;
  /** Integer in [min, max], both inclusive. */
  range(min: number, max: number): number;
  /** Float in [a, b). */
  float(a: number, b: number): number;
  /** One element of a non-empty array. */
  pick<T>(items: readonly T[]): T;
  /** True with probability `p`. */
  chance(p: number): boolean;
  /** A new array with the same items in a seeded order. */
  shuffle<T>(items: readonly T[]): T[];
}

/** sfc32: small, fast, well distributed. */
export function makeRng(seed: number): Rng {
  let a = 0x9e3779b9;
  let b = 0x243f6a88;
  let c = 0xb7e15162;
  let d = seed >>> 0;
  const int = (): number => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return t >>> 0;
  };
  for (let i = 0; i < 12; i++) int();
  const next = () => int() / 4294967296;
  const rng: Rng = {
    next,
    int,
    range: (min, max) => min + Math.floor(next() * (max - min + 1)),
    float: (x, y) => x + next() * (y - x),
    pick: <T>(items: readonly T[]): T => {
      if (items.length === 0) throw new RangeError('pick() needs a non-empty array');
      return items[Math.floor(next() * items.length)] as T;
    },
    chance: (p) => next() < p,
    shuffle: <T>(items: readonly T[]): T[] => {
      const out = items.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j] as T, out[i] as T];
      }
      return out;
    },
  };
  return rng;
}

/**
 * A fresh seed for "roll the dice". Uses the crypto source when available.
 * This is the only non-deterministic function in core, and it is never called while building.
 */
export function freshSeed(): number {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.getRandomValues) return c.getRandomValues(new Uint32Array(1))[0] ?? 0;
  return mix32(Date.now() >>> 0);
}
