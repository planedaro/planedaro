/**
 * Seeded 3D simplex noise and fractal helpers (no three.js).
 * Used for variation: wear, grime, placement jitter, terrain hints.
 */
import { makeRng } from './rng';

const G3 = [
  [1, 1, 0],
  [-1, 1, 0],
  [1, -1, 0],
  [-1, -1, 0],
  [1, 0, 1],
  [-1, 0, 1],
  [1, 0, -1],
  [-1, 0, -1],
  [0, 1, 1],
  [0, -1, 1],
  [0, 1, -1],
  [0, -1, -1],
] as const;

/** A 3D noise function: (x, y, z) → a value in about [-1, 1]. */
export type Noise3 = (x: number, y: number, z: number) => number;

/** Returns a seeded simplex noise function with output in roughly [-1, 1]. */
export function makeNoise3(seed: number): Noise3 {
  const rng = makeRng(seed);
  const p = rng.shuffle(Array.from({ length: 256 }, (_, i) => i));
  const perm = new Uint8Array(512);
  const permMod12 = new Uint8Array(512);
  for (let i = 0; i < 512; i++) {
    perm[i] = p[i & 255]!;
    permMod12[i] = perm[i]! % 12;
  }
  const F3 = 1 / 3;
  const G = 1 / 6;
  return (xin, yin, zin) => {
    const s = (xin + yin + zin) * F3;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const k = Math.floor(zin + s);
    const t = (i + j + k) * G;
    const x0 = xin - (i - t);
    const y0 = yin - (j - t);
    const z0 = zin - (k - t);
    let i1, j1, k1, i2, j2, k2;
    if (x0 >= y0) {
      if (y0 >= z0) [i1, j1, k1, i2, j2, k2] = [1, 0, 0, 1, 1, 0];
      else if (x0 >= z0) [i1, j1, k1, i2, j2, k2] = [1, 0, 0, 1, 0, 1];
      else [i1, j1, k1, i2, j2, k2] = [0, 0, 1, 1, 0, 1];
    } else if (y0 < z0) [i1, j1, k1, i2, j2, k2] = [0, 0, 1, 0, 1, 1];
    else if (x0 < z0) [i1, j1, k1, i2, j2, k2] = [0, 1, 0, 0, 1, 1];
    else [i1, j1, k1, i2, j2, k2] = [0, 1, 0, 1, 1, 0];
    // The four corners of the simplex (written out: this runs millions of times for a terrain, and
    // an array per call is most of the cost). Same operations in the same order as ever.
    let n = 0;
    let x = x0;
    let y = y0;
    let z = z0;
    let gi = permMod12[(i & 255) + perm[(j & 255) + perm[k & 255]!]!]!;
    for (let c = 0; ; c++) {
      let tt = 0.6 - x * x - y * y - z * z;
      if (tt > 0) {
        const g = G3[gi]!;
        tt *= tt;
        n += tt * tt * (g[0] * x + g[1] * y + g[2] * z);
      }
      if (c === 0) {
        x = x0 - i1 + G;
        y = y0 - j1 + G;
        z = z0 - k1 + G;
        gi = permMod12[((i + i1) & 255) + perm[((j + j1) & 255) + perm[(k + k1) & 255]!]!]!;
      } else if (c === 1) {
        x = x0 - i2 + 2 * G;
        y = y0 - j2 + 2 * G;
        z = z0 - k2 + 2 * G;
        gi = permMod12[((i + i2) & 255) + perm[((j + j2) & 255) + perm[(k + k2) & 255]!]!]!;
      } else if (c === 2) {
        x = x0 - 1 + 3 * G;
        y = y0 - 1 + 3 * G;
        z = z0 - 1 + 3 * G;
        gi = permMod12[((i + 1) & 255) + perm[((j + 1) & 255) + perm[(k + 1) & 255]!]!]!;
      } else break;
    }
    return 32 * n;
  };
}

/** Fractal Brownian motion: several octaves of noise, output roughly in [-1, 1]. */
export function fbm(noise: Noise3, x: number, y: number, z: number, octaves = 5, lacunarity = 2, gain = 0.5) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise(x * freq, y * freq, z * freq);
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return sum / norm;
}

/** Ridged fractal noise in [0, 1]: sharp crests, good for mountains and cracks. */
export function ridged(noise: Noise3, x: number, y: number, z: number, octaves = 5) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    const n = 1 - Math.abs(noise(x * freq, y * freq, z * freq));
    sum += amp * n * n;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}
