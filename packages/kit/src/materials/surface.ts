/**
 * A painting surface with five channels that are always painted together, so a plate
 * that is painted in colour also has its raised edge, its roughness and its metal value:
 *
 *  - color   albedo (sRGB)
 *  - height  grey value, turned into a normal map at the end (bevels come from a blur)
 *  - rough   roughness 0..1
 *  - metal   metalness 0..1
 *  - glow    emissive colour (black = none)
 *
 * Pure JavaScript (K6): shapes are rasterised by `raster.ts` into plain RGBA byte arrays, not
 * by a browser canvas. The same request therefore gives the same bytes in every browser, on
 * every GPU, in a Web Worker and in Node (tested with texture hashes). No three.js, no DOM.
 */
import { type Rgb, parseHex } from './color';
import { fbm, makeNoise3, type Noise3 } from '../core/noise';
import { makeRng, type Rng } from '../core/rng';
import { dcos, dhypot, dsin } from '../core/dmath';
import { Path, fillCoverage, strokeCoverage, type Coverage } from './raster';

/** What one paint operation writes. Missing channels are left alone. */
export interface Ink {
  /** Colour (albedo). */
  c?: Rgb | string;
  /** Alpha for the colour only, 0..1 (default 1). */
  a?: number;
  /** Height 0..1 (0.5 = surface level). */
  h?: number;
  /** Alpha for the height only (default 1). */
  ha?: number;
  /** Roughness 0..1. */
  r?: number;
  /** Metalness 0..1. */
  m?: number;
  /** Emissive colour. */
  g?: Rgb | string;
  /** Alpha for the glow (default 1). */
  ga?: number;
}

/** Draws a shape into a path (the canvas-like subset in `raster.ts`). */
export type ShapeFn = (path: Path) => void;

/** The pixel maps a painter makes: colour, normal, roughness, metalness and glow. */
export interface PaintedMaps {
  width: number;
  height: number;
  color: Uint8ClampedArray;
  normal: Uint8ClampedArray;
  /** glTF layout: G = roughness, B = metalness. */
  orm: Uint8ClampedArray;
  /** Present only if something glows. */
  emissive: Uint8ClampedArray | null;
}

type Channel = Uint8ClampedArray;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** Colours are quantised to whole bytes first, as the canvas version did with CSS colours. */
const byte = (x: number) => Math.round(clamp01(x) * 255);
const rgbBytes = (c: Rgb | string): [number, number, number] => {
  const [r, g, b] = typeof c === 'string' ? parseHex(c) : c;
  return [byte(r), byte(g), byte(b)];
};

const grey = (x: number): [number, number, number] => [byte(x), byte(x), byte(x)];

function channel(w: number, h: number, v: [number, number, number]): Channel {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < d.length; i += 4) {
    d[i] = v[0];
    d[i + 1] = v[1];
    d[i + 2] = v[2];
    d[i + 3] = 255;
  }
  return d;
}

/** source-over: dst += (src - dst) · alpha · coverage, rounded to bytes by the array. */
function blend(d: Channel, cov: Coverage, W: number, v: [number, number, number], alpha: number): void {
  const { x0, y0, w, h, a } = cov;
  for (let y = 0; y < h; y++) {
    const row = (y0 + y) * W + x0;
    for (let x = 0; x < w; x++) {
      let k = a[y * w + x]!;
      if (k <= 0) continue;
      if (k > 1) k = 1;
      k *= alpha;
      const i = (row + x) * 4;
      d[i] = d[i]! + (v[0] - d[i]!) * k;
      d[i + 1] = d[i + 1]! + (v[1] - d[i + 1]!) * k;
      d[i + 2] = d[i + 2]! + (v[2] - d[i + 2]!) * k;
    }
  }
}

/** The canvas a painter draws on: colour, height, roughness, metalness and glow layers, with drawing helpers. */
export class Surface {
  readonly w: number;
  readonly h: number;
  /** Paint again at x ± w near the left and right edges (seamless wrap for spheres). */
  readonly wrapX: boolean;
  readonly rng: Rng;
  readonly noise: Noise3;
  /** Scale factor: 1 at 1024 px wide. Painters size their details with it. */
  readonly k: number;
  private readonly ch: { c: Channel; h: Channel; r: Channel; m: Channel; g: Channel };
  private glowUsed = false;

  constructor(
    w: number,
    h: number,
    seed: number,
    opts: { wrapX?: boolean; rough?: number; metal?: number } = {},
  ) {
    this.w = w;
    this.h = h;
    this.wrapX = opts.wrapX ?? true;
    this.rng = makeRng(seed);
    this.noise = makeNoise3(seed ^ 0x5bd1e995);
    this.k = w / 1024;
    this.ch = {
      c: channel(w, h, [128, 128, 128]),
      h: channel(w, h, grey(0.5)),
      r: channel(w, h, grey(opts.rough ?? 0.8)),
      m: channel(w, h, grey(opts.metal ?? 0)),
      g: channel(w, h, [0, 0, 0]),
    };
  }

  /**
   * Paints a shape into every channel the ink names. The shape is recorded once, then
   * rasterised; with `wrapX` it is drawn again one width to the left or right when it crosses
   * an edge, so textures wrap around a sphere without a seam. (`minX`/`maxX` are kept for
   * compatibility; the recorded path knows its own extent.)
   */
  paint(
    shape: ShapeFn,
    ink: Ink,
    mode: 'fill' | 'stroke' = 'fill',
    lineWidth = 1,
    _minX = -Infinity,
    _maxX = Infinity,
  ): void {
    const path = new Path();
    shape(path);
    const b = path.bounds();
    if (!b) return;
    const pad = mode === 'stroke' ? lineWidth / 2 + 1 : 0;
    const offsets = !this.wrapX
      ? [0]
      : [0, ...(b[2] + pad > this.w ? [-this.w] : []), ...(b[0] - pad < 0 ? [this.w] : [])];
    const jobs: [Channel, [number, number, number], number][] = [];
    if (ink.c !== undefined) jobs.push([this.ch.c, rgbBytes(ink.c), clamp01(ink.a ?? 1)]);
    if (ink.h !== undefined)
      jobs.push([this.ch.h, [byte(ink.h), byte(ink.h), byte(ink.h)], clamp01(ink.ha ?? 1)]);
    if (ink.r !== undefined) jobs.push([this.ch.r, [byte(ink.r), byte(ink.r), byte(ink.r)], 1]);
    if (ink.m !== undefined) jobs.push([this.ch.m, [byte(ink.m), byte(ink.m), byte(ink.m)], 1]);
    if (ink.g !== undefined) {
      jobs.push([this.ch.g, rgbBytes(ink.g), clamp01(ink.ga ?? 1)]);
      this.glowUsed = true;
    }
    if (!jobs.length) return;
    for (const ox of offsets) {
      const cov =
        mode === 'fill'
          ? fillCoverage(path, ox, this.w, this.h)
          : strokeCoverage(path, ox, lineWidth, this.w, this.h);
      if (!cov) continue;
      for (const [d, v, alpha] of jobs) blend(d, cov, this.w, v, alpha);
    }
  }

  rect(x: number, y: number, w: number, h: number, ink: Ink, radius = 0): void {
    this.paint(
      (c) => {
        if (radius > 0) c.roundRect(x, y, w, h, radius);
        else c.rect(x, y, w, h);
      },
      ink,
      'fill',
      1,
      x,
      x + w,
    );
  }

  circle(x: number, y: number, r: number, ink: Ink): void {
    this.paint((c) => c.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2), ink, 'fill', 1, x - r, x + r);
  }

  ellipse(x: number, y: number, rx: number, ry: number, rot: number, ink: Ink): void {
    const m = Math.max(rx, ry);
    this.paint(
      (c) => c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, Math.PI * 2),
      ink,
      'fill',
      1,
      x - m,
      x + m,
    );
  }

  polygon(pts: readonly number[], ink: Ink): void {
    const [lo, hi] = xRange(pts, 0);
    this.paint(
      (c) => {
        c.moveTo(pts[0] ?? 0, pts[1] ?? 0);
        for (let i = 2; i + 1 < pts.length; i += 2) c.lineTo(pts[i]!, pts[i + 1]!);
        c.closePath();
      },
      ink,
      'fill',
      1,
      lo,
      hi,
    );
  }

  line(pts: readonly number[], width: number, ink: Ink): void {
    const [lo, hi] = xRange(pts, width);
    this.paint(
      (c) => {
        c.moveTo(pts[0] ?? 0, pts[1] ?? 0);
        for (let i = 2; i + 1 < pts.length; i += 2) c.lineTo(pts[i]!, pts[i + 1]!);
      },
      ink,
      'stroke',
      width,
      lo,
      hi,
    );
  }

  /** A wobbly line from (x0, y0) to (x1, y1): cracks, seams, ink strokes. */
  wobble(x0: number, y0: number, x1: number, y1: number, steps: number, amp: number): number[] {
    const pts: number[] = [];
    const nx = -(y1 - y0);
    const ny = x1 - x0;
    const len = dhypot(nx, ny) || 1;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const o = i === 0 || i === steps ? 0 : (this.rng.next() - 0.5) * 2 * amp;
      pts.push(x0 + (x1 - x0) * t + (nx / len) * o, y0 + (y1 - y0) * t + (ny / len) * o);
    }
    return pts;
  }

  /** Seamless (in x) fractal noise at pixel coordinates; `scale` = features per texture width. */
  fbmAt(x: number, y: number, scale: number, octaves = 4, salt = 0): number {
    const a = (x / this.w) * Math.PI * 2;
    const R = scale / (Math.PI * 2);
    return fbm(this.noise, dcos(a) * R + salt, (y / this.w) * scale, dsin(a) * R - salt, octaves);
  }

  private fields = new Map<string, { gw: number; gh: number; grid: Float32Array }>();

  /**
   * Like `fbmAt`, but sampled from a cached quarter-resolution grid with bilinear filtering:
   * about 16× cheaper, for per-pixel passes. Seamless in x like `fbmAt`.
   */
  noiseAt(x: number, y: number, scale: number, octaves = 4, salt = 0): number {
    const key = `${scale}|${octaves}|${salt}`;
    const s = 4;
    let f = this.fields.get(key);
    if (!f) {
      const gw = Math.ceil(this.w / s) + 2;
      const gh = Math.ceil(this.h / s) + 2;
      const grid = new Float32Array(gw * gh);
      for (let gy = 0; gy < gh; gy++)
        for (let gx = 0; gx < gw; gx++) grid[gy * gw + gx] = this.fbmAt(gx * s, gy * s, scale, octaves, salt);
      f = { gw, gh, grid };
      this.fields.set(key, f);
    }
    const fx = x / s;
    const fy = y / s;
    const x0 = Math.min(f.gw - 2, Math.max(0, Math.floor(fx)));
    const y0 = Math.min(f.gh - 2, Math.max(0, Math.floor(fy)));
    const tx = fx - x0;
    const ty = fy - y0;
    const g = f.grid;
    const i = y0 * f.gw + x0;
    return (
      (g[i]! * (1 - tx) + g[i + 1]! * tx) * (1 - ty) + (g[i + f.gw]! * (1 - tx) + g[i + f.gw + 1]! * tx) * ty
    );
  }

  /**
   * Per-pixel pass over colour, height and roughness. The callback gets the pixel and
   * the channel arrays (RGBA bytes) and the index of its first byte.
   */
  pixels(
    fn: (
      x: number,
      y: number,
      i: number,
      ch: { c: Uint8ClampedArray; h: Uint8ClampedArray; r: Uint8ClampedArray; m: Uint8ClampedArray },
    ) => void,
    step = 1,
  ): void {
    const { w, h } = this;
    const ch = { c: this.ch.c, h: this.ch.h, r: this.ch.r, m: this.ch.m };
    for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) fn(x, y, (y * w + x) * 4, ch);
  }

  /**
   * Low-frequency variation over the whole surface: colour brightness and height follow
   * seamless noise. Every material calls this so nothing is ever flat.
   */
  mottle(scale: number, colorAmount: number, heightAmount: number, roughAmount = 0, salt = 0): void {
    // Computed at quarter resolution and interpolated: fast enough for 1024 × 512 in a worker.
    const s = 4;
    const gw = Math.ceil(this.w / s) + 1;
    const gh = Math.ceil(this.h / s) + 1;
    const grid = new Float32Array(gw * gh);
    for (let gy = 0; gy < gh; gy++)
      for (let gx = 0; gx < gw; gx++) grid[gy * gw + gx] = this.fbmAt(gx * s, gy * s, scale, 4, salt);
    const g = (xx: number, yy: number) => grid[Math.min(gh - 1, yy) * gw + Math.min(gw - 1, xx)]!;
    this.pixels((x, y, i, ch) => {
      const fx = x / s;
      const fy = y / s;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const tx = fx - x0;
      const ty = fy - y0;
      const n =
        (g(x0, y0) * (1 - tx) + g(x0 + 1, y0) * tx) * (1 - ty) +
        (g(x0, y0 + 1) * (1 - tx) + g(x0 + 1, y0 + 1) * tx) * ty;
      const f = 1 + n * colorAmount;
      ch.c[i] = ch.c[i]! * f;
      ch.c[i + 1] = ch.c[i + 1]! * f;
      ch.c[i + 2] = ch.c[i + 2]! * f;
      const hv = ch.h[i]! + n * heightAmount * 255;
      ch.h[i] = ch.h[i + 1] = ch.h[i + 2] = hv;
      if (roughAmount) {
        const rv = ch.r[i]! + n * roughAmount * 255;
        ch.r[i] = ch.r[i + 1] = ch.r[i + 2] = rv;
      }
    });
  }

  /** Fine grain: per-pixel speckle in colour and height (sand, paper fibre, cast metal). */
  grain(colorAmount: number, heightAmount: number): void {
    const r = this.rng;
    this.pixels((_x, _y, i, ch) => {
      const n = r.next() - 0.5;
      const f = 1 + n * colorAmount;
      ch.c[i] = ch.c[i]! * f;
      ch.c[i + 1] = ch.c[i + 1]! * f;
      ch.c[i + 2] = ch.c[i + 2]! * f;
      const hv = ch.h[i]! + n * heightAmount * 255;
      ch.h[i] = ch.h[i + 1] = ch.h[i + 2] = hv;
    });
  }

  /**
   * Writes the glow channel from the colour map: `fn` returns 0..1 for how much a pixel
   * glows (for example molten cracks or lit windows already painted in colour).
   */
  glowFrom(fn: (r: number, g: number, b: number) => number, color: Rgb): void {
    const { w, h } = this;
    const c = this.ch.c;
    const d = this.ch.g;
    for (let i = 0; i < w * h * 4; i += 4) {
      const k = fn(c[i]!, c[i + 1]!, c[i + 2]!);
      if (k <= 0) continue;
      d[i] = Math.max(d[i]!, color[0] * 255 * k);
      d[i + 1] = Math.max(d[i + 1]!, color[1] * 255 * k);
      d[i + 2] = Math.max(d[i + 2]!, color[2] * 255 * k);
    }
    this.glowUsed = true;
  }

  /**
   * Finishes the surface: blurs the height a little (this is what makes edges look bevelled
   * instead of cut), then builds the normal map and packs roughness and metalness.
   */
  finish(normalStrength = 2, bevel = 2): PaintedMaps {
    const { w, h } = this;
    const hd = this.ch.h;
    let height: Float32Array = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) height[i] = hd[i * 4]! / 255;
    // No forced minimum: on a small texture a 1 px blur would already wipe out fine detail
    // such as cloth weave (the blur is meant to scale with the texture, like every detail).
    const radius = Math.round(bevel * this.k);
    if (radius > 0) for (let pass = 0; pass < 2; pass++) height = boxBlur(height, w, h, radius, this.wrapX);

    const normal = new Uint8ClampedArray(w * h * 4);
    const s = normalStrength * (w / 256);
    for (let y = 0; y < h; y++) {
      const ym = Math.max(0, y - 1);
      const yp = Math.min(h - 1, y + 1);
      for (let x = 0; x < w; x++) {
        const xm = x > 0 ? x - 1 : this.wrapX ? w - 1 : 0;
        const xp = x < w - 1 ? x + 1 : this.wrapX ? 0 : w - 1;
        const dx = (height[y * w + xp]! - height[y * w + xm]!) * s;
        const dy = (height[yp * w + x]! - height[ym * w + x]!) * s;
        const len = dhypot(dx, dy, 1);
        const o = (y * w + x) * 4;
        // Tangent-space normal, OpenGL convention (green up), as three.js and glTF expect.
        normal[o] = (-dx / len) * 127.5 + 127.5;
        normal[o + 1] = (dy / len) * 127.5 + 127.5;
        normal[o + 2] = (1 / len) * 127.5 + 127.5;
        normal[o + 3] = 255;
      }
    }

    const rd = this.ch.r;
    const md = this.ch.m;
    const orm = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      orm[i * 4] = 255;
      orm[i * 4 + 1] = rd[i * 4]!;
      orm[i * 4 + 2] = md[i * 4]!;
      orm[i * 4 + 3] = 255;
    }
    return {
      width: w,
      height: h,
      color: this.ch.c,
      normal,
      orm,
      emissive: this.glowUsed ? this.ch.g : null,
    };
  }
}

/** Separable box blur on a float map; wraps in x when asked. */
function boxBlur(src: Float32Array, w: number, h: number, r: number, wrapX: boolean): Float32Array {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const n = r * 2 + 1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += src[row + idx(k, w, wrapX)]!;
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum / n;
      sum += src[row + idx(x + r + 1, w, wrapX)]! - src[row + idx(x - r, w, wrapX)]!;
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += tmp[Math.min(h - 1, Math.max(0, k)) * w + x]!;
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / n;
      sum += tmp[Math.min(h - 1, y + r + 1) * w + x]! - tmp[Math.max(0, y - r) * w + x]!;
    }
  }
  return out;
}

function idx(x: number, w: number, wrap: boolean): number {
  if (wrap) return ((x % w) + w) % w;
  return Math.min(w - 1, Math.max(0, x));
}

function xRange(pts: readonly number[], pad: number): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    lo = Math.min(lo, pts[i]!);
    hi = Math.max(hi, pts[i]!);
  }
  return [lo - pad, hi + pad];
}
