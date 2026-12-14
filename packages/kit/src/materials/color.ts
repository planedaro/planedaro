/**
 * Colour helpers (no three.js). Tones are derived in OKLab, so a colour the user picks
 * freely always gets believable shadows, highlights, grime and patina: free colour never
 * looks flat.
 */

import { dcbrt, dcos, dhypot, datan2, dpow, dsin } from '../core/dmath';

export type Rgb = [number, number, number];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const cube = (x: number) => x * x * x;

/** "#rrggbb" or "#rgb" → [r, g, b] in 0..1. Invalid input gives mid grey. */
export function parseHex(hex: string): Rgb {
  let s = hex.trim().replace(/^#/, '');
  if (s.length === 3) s = s.replace(/./g, (c) => c + c);
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return [0.5, 0.5, 0.5];
  const n = Number.parseInt(s, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const hex2 = (x: number) =>
  Math.round(clamp01(x) * 255)
    .toString(16)
    .padStart(2, '0');

/** RGB (0..255) → "#rrggbb". */
export function toHex([r, g, b]: Rgb): string {
  const h = hex2;
  return `#${h(r)}${h(g)}${h(b)}`;
}

/** CSS colour string with optional alpha, for canvas painting. */
export function css(c: Rgb | string, alpha = 1): string {
  const [r, g, b] = typeof c === 'string' ? parseHex(c) : c;
  const v = (x: number) => Math.round(clamp01(x) * 255);
  return alpha >= 1 ? `rgb(${v(r)},${v(g)},${v(b)})` : `rgba(${v(r)},${v(g)},${v(b)},${clamp01(alpha)})`;
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : dpow((c + 0.055) / 1.055, 2.4));
const toSrgb = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * dpow(c, 1 / 2.4) - 0.055);

/** sRGB → OKLab [L, a, b]. */
export function toOklab(rgb: Rgb): Rgb {
  const [r, g, b] = rgb.map(toLinear) as Rgb;
  const l = dcbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = dcbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = dcbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** OKLab → sRGB (clamped). */
export function fromOklab([L, A, B]: Rgb): Rgb {
  const l = cube(L + 0.3963377774 * A + 0.2158037573 * B);
  const m = cube(L - 0.1055613458 * A - 0.0638541728 * B);
  const s = cube(L - 0.0894841775 * A - 1.291485548 * B);
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((c) => clamp01(toSrgb(Math.max(0, c)))) as Rgb;
}

/** Changes lightness, chroma and hue (radians) in OKLCH. */
export function shift(c: Rgb, dL: number, chroma = 1, dHue = 0): Rgb {
  const [L, A, B] = toOklab(c);
  const C = dhypot(A, B) * chroma;
  const h = datan2(B, A) + dHue;
  return fromOklab([Math.min(0.98, Math.max(0.03, L + dL)), C * dcos(h), C * dsin(h)]);
}

/** Mixes two colours in OKLab, t = 0 → a, t = 1 → b. */
export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  const x = toOklab(a);
  const y = toOklab(b);
  return fromOklab([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

/** Perceived lightness of a colour (Oklab L, 0..1). */
export function lightness(c: Rgb): number {
  return toOklab(c)[0];
}

/** A family of tones derived from one picked colour. */
export interface Tones {
  base: Rgb;
  /** Darker, slightly warmer: crevices and plate gaps. */
  shade: Rgb;
  /** Much darker: deep gaps and holes. */
  deep: Rgb;
  /** Lighter, slightly cooler: worn edges and highlights. */
  light: Rgb;
  /** Desaturated brown-grey: dirt and soot. */
  grime: Rgb;
  /** Blue-green weathering (copper, bronze). */
  patina: Rgb;
  /** Orange-brown weathering (iron). */
  rust: Rgb;
  /** Accent colour (trim, rivets, details). */
  accent: Rgb;
  accentShade: Rgb;
  accentLight: Rgb;
}

const GRIME: Rgb = [0.23, 0.2, 0.17];
const PATINA: Rgb = [0.37, 0.66, 0.6];
const RUST: Rgb = [0.55, 0.28, 0.13];

/** Derives tones from a main colour and an accent. */
export function tones(main: string, accent: string): Tones {
  const base = parseHex(main);
  const acc = parseHex(accent);
  return {
    base,
    shade: shift(base, -0.14, 0.95, 0.06),
    deep: shift(base, -0.32, 0.7, 0.1),
    light: shift(base, 0.1, 0.85, -0.04),
    grime: mix(base, GRIME, 0.7),
    patina: mix(PATINA, base, 0.2),
    rust: mix(RUST, base, 0.25),
    accent: acc,
    accentShade: shift(acc, -0.15, 0.95, 0.05),
    accentLight: shift(acc, 0.12, 0.85, -0.03),
  };
}

/** Small, seeded variation of a colour (for plates, bricks, tiles that differ a little). */
export function jitter(c: Rgb, amount: number, r: number, g: number): Rgb {
  return shift(c, (r - 0.5) * amount, 1 + (g - 0.5) * amount, (g - r) * amount * 0.3);
}
