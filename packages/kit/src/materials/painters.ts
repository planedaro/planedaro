/**
 * Material painters. Each one paints a believable, worn material in every channel at once
 * (colour, height, roughness, metal, glow), using only the tones derived from the user's
 * colours, so any colour works. No three.js; runs in a worker.
 *
 * Painters are registered by material id. Add your own with `registerPainter()`.
 */
import { dcos, dsin } from '../core/dmath';
import { jitter, mix, shift, type Rgb, type Tones } from './color';
import type { ShapeFn, Surface } from './surface';

const sq = (x: number) => x * x;

/** What a painter gets besides the surface and tones: wear and the seed. */
export interface PaintOptions {
  /** Wear, grime and patina, 0..1. */
  wear: number;
}

/** Optional answer of a painter: normal strength, roughness and metalness overrides. */
export interface PainterResult {
  /** Normal-map strength (default 2). */
  normal?: number;
  /** Bevel blur radius in px at 1024 wide (default 2). */
  bevel?: number;
}

/** A material painter: draws onto a `Surface` using the material's tones. */
export type Painter = (s: Surface, t: Tones, o: PaintOptions) => PainterResult | void;

/** Starting roughness and metalness per material, before painting. */
export interface PainterSpec {
  paint: Painter;
  rough: number;
  metal: number;
}

const painters = new Map<string, PainterSpec>();

/** Adds a material painter under an id (or replaces one). */
export function registerPainter(id: string, spec: PainterSpec): void {
  painters.set(id, spec);
}

/** The painter registered under an id, or undefined. */
export function getPainter(id: string): PainterSpec | undefined {
  return painters.get(id);
}

/** Ids of every registered painter. */
export function painterIds(): string[] {
  return [...painters.keys()];
}

// ---------------------------------------------------------------- helpers

/** Rows of offset plates/bricks across the surface (wraps in x). */
function courses(
  s: Surface,
  rowH: number,
  colW: number,
  each: (x: number, y: number, w: number, h: number, row: number, col: number) => void,
  stagger = 0.5,
): void {
  let y = 0;
  let row = 0;
  while (y < s.h) {
    const h = Math.min(rowH * (0.85 + s.rng.next() * 0.3), s.h - y);
    const n = Math.max(1, Math.round(s.w / colW));
    const w = s.w / n;
    const off = (row % 2) * w * stagger + (s.rng.next() - 0.5) * w * 0.1;
    for (let c = 0; c < n; c++) each(off + c * w, y, w, h, row, c);
    y += h;
    row++;
  }
}

/** Streaks running down from a point (rain, rust, patina). */
function streaks(
  s: Surface,
  x: number,
  y: number,
  n: number,
  len: number,
  color: Rgb,
  alpha: number,
  width: number,
) {
  for (let i = 0; i < n; i++) {
    const sx = x + (s.rng.next() - 0.5) * width * 3;
    const l = len * (0.4 + s.rng.next() * 0.8);
    const pts = s.wobble(sx, y, sx + (s.rng.next() - 0.5) * width, y + l, 6, width * 0.4);
    s.line(pts, width * (0.5 + s.rng.next()), { c: color, a: alpha * (0.5 + s.rng.next() * 0.5) });
  }
}

/** Scratches: thin light lines in random directions. */
function scratches(s: Surface, n: number, color: Rgb, alpha: number, maxLen: number) {
  for (let i = 0; i < n; i++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    const a = s.rng.next() * Math.PI;
    const l = maxLen * (0.2 + s.rng.next() * 0.8);
    s.line([x, y, x + dcos(a) * l, y + dsin(a) * l], 0.8 * s.k + 0.4, {
      c: color,
      a: alpha,
      h: 0.46,
      ha: 0.5,
    });
  }
}

/** Seeded points with a minimum distance (for Voronoi cells and scattered items). */
function scatter(s: Surface, n: number, minDist: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let tries = 0; pts.length < n && tries < n * 30; tries++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    const ok = pts.every(([px, py]) => {
      let dx = Math.abs(px - x);
      if (s.wrapX) dx = Math.min(dx, s.w - dx);
      return dx * dx + (py - y) * (py - y) >= minDist * minDist;
    });
    if (ok) pts.push([x, y]);
  }
  return pts;
}

/**
 * Voronoi pass: for every pixel, the nearest and second-nearest seed. `fn` gets the cell
 * index and the distance to the cell edge (0 on the edge), and writes the pixel.
 */
function voronoi(
  s: Surface,
  seeds: [number, number][],
  fn: (cell: number, edge: number, i: number, ch: Channels) => void,
) {
  // Grid buckets keep this fast: each pixel checks the seeds in nearby buckets only.
  const cell = Math.max(8, Math.sqrt((s.w * s.h) / Math.max(1, seeds.length)));
  const gw = Math.ceil(s.w / cell);
  const gh = Math.ceil(s.h / cell);
  const buckets: number[][] = Array.from({ length: gw * gh }, () => []);
  seeds.forEach(([x, y], i) =>
    buckets[Math.min(gh - 1, Math.floor(y / cell)) * gw + Math.min(gw - 1, Math.floor(x / cell))]!.push(i),
  );
  s.pixels((x, y, i, ch) => {
    const bx = Math.floor(x / cell);
    const by = Math.floor(y / cell);
    let d1 = Infinity;
    let d2 = Infinity;
    let best = 0;
    for (let oy = -2; oy <= 2; oy++) {
      const yy = by + oy;
      if (yy < 0 || yy >= gh) continue;
      for (let ox = -2; ox <= 2; ox++) {
        let xx = bx + ox;
        let shiftX = 0;
        if (xx < 0 || xx >= gw) {
          if (!s.wrapX) continue;
          shiftX = xx < 0 ? -s.w : s.w;
          xx = (xx + gw) % gw;
        }
        for (const k of buckets[yy * gw + xx]!) {
          const [sx, sy] = seeds[k]!;
          const d = (sx + shiftX - x) * (sx + shiftX - x) + (sy - y) * (sy - y);
          if (d < d1) {
            d2 = d1;
            d1 = d;
            best = k;
          } else if (d < d2) d2 = d;
        }
      }
    }
    fn(best, (Math.sqrt(d2) - Math.sqrt(d1)) / 2, i, ch);
  });
}

type Channels = { c: Uint8ClampedArray; h: Uint8ClampedArray; r: Uint8ClampedArray; m: Uint8ClampedArray };

const setM = (ch: { m: Uint8ClampedArray }, i: number, v: number) => {
  ch.m[i] = ch.m[i + 1] = ch.m[i + 2] = v * 255;
};
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const setC = (ch: { c: Uint8ClampedArray }, i: number, c: Rgb, t = 1) => {
  ch.c[i] = ch.c[i]! * (1 - t) + c[0] * 255 * t;
  ch.c[i + 1] = ch.c[i + 1]! * (1 - t) + c[1] * 255 * t;
  ch.c[i + 2] = ch.c[i + 2]! * (1 - t) + c[2] * 255 * t;
};
const setH = (ch: { h: Uint8ClampedArray }, i: number, v: number) => {
  ch.h[i] = ch.h[i + 1] = ch.h[i + 2] = v * 255;
};
const setR = (ch: { r: Uint8ClampedArray }, i: number, v: number) => {
  ch.r[i] = ch.r[i + 1] = ch.r[i + 2] = v * 255;
};

/** Grime that gathers low: darker towards gaps and the lower part of each row. */
function grimeWash(s: Surface, t: Tones, amount: number, scale = 6) {
  if (amount <= 0) return;
  s.pixels((x, y, i, ch) => {
    const n = s.noiseAt(x, y, scale, 3, 7.7) * 0.5 + 0.5;
    const low = 1 - ch.h[i]! / 255;
    const k = Math.min(0.85, amount * (n * 0.7 + low * 0.9) * 0.8);
    setC(ch, i, t.grime, k * 0.6);
  }, 1);
}

// ---------------------------------------------------------------- painters

const copperPlates: Painter = (s, t, { wear }) => {
  s.rect(0, 0, s.w, s.h, { c: t.shade, h: 0.3, r: 0.6, m: 0.9 });
  const rivet = 2.6 * s.k + 1;
  courses(s, 44 * s.k + 14, 76 * s.k + 22, (x, y, w, h) => {
    const tone = jitter(t.base, 0.12, s.rng.next(), s.rng.next());
    const g = 2.5 * s.k + 1;
    s.rect(
      x + g,
      y + g,
      w - 2 * g,
      h - 2 * g,
      { c: tone, h: 0.62, r: 0.38 + s.rng.next() * 0.15, m: 0.92 },
      2 * s.k,
    );
    // hammered dents
    for (let d = 0; d < 6; d++)
      s.circle(x + s.rng.next() * w, y + s.rng.next() * h, (4 + s.rng.next() * 10) * s.k, {
        h: 0.58,
        ha: 0.5,
        c: t.shade,
        a: 0.12,
      });
    // heat tint
    if (s.rng.chance(0.35))
      s.ellipse(x + w / 2, y + h / 2, w * 0.35, h * 0.3, 0, { c: shift(tone, 0.02, 1.25, -0.5), a: 0.18 });
    // rivets along the edges
    const nr = Math.max(2, Math.round(w / (22 * s.k + 6)));
    for (let r = 0; r < nr; r++) {
      const rx = x + ((r + 0.5) / nr) * w;
      for (const ry of [y + 6 * s.k + 2, y + h - 6 * s.k - 2]) {
        s.circle(rx, ry, rivet, { c: t.accentShade, h: 0.82, r: 0.35, m: 1 });
        s.circle(rx - rivet * 0.3, ry - rivet * 0.3, rivet * 0.45, { c: t.accentLight, a: 0.8 });
        if (wear > 0.2 && s.rng.chance(wear * 0.5))
          streaks(s, rx, ry + rivet, 2, h * 0.7, t.patina, 0.35 * wear, 2 * s.k + 1);
      }
    }
  });
  s.mottle(5, 0.12, 0.03, 0.08);
  scratches(s, Math.round(300 * s.k), t.light, 0.25, 30 * s.k);
  // patina blooms where water sits: soft-edged, matte and no longer metallic
  if (wear > 0) {
    s.pixels((x, y, i, ch) => {
      const n = s.noiseAt(x, y, 9, 4, 3.3) + s.noiseAt(x, y, 40, 2, 1.9) * 0.25;
      const low = 1 - ch.h[i]! / 255;
      const k =
        smoothstep(0.55 - wear * 0.5, 0.85 - wear * 0.4, n * 0.9 + low * 0.8) * Math.min(1, wear * 1.6);
      if (k > 0.01) {
        setC(ch, i, t.patina, k * 0.85);
        setR(ch, i, 0.45 + k * 0.4);
        setM(ch, i, 0.9 * (1 - k));
      }
    });
  }
  grimeWash(s, t, wear * 0.4);
  return { normal: 2.2, bevel: 1.5 };
};

const stonePlates: Painter = (s, t, { wear }) => {
  s.rect(0, 0, s.w, s.h, { c: t.deep, h: 0.25, r: 0.95 });
  courses(s, 70 * s.k + 18, 120 * s.k + 30, (x, y, w, h) => {
    const g = 3 * s.k + 1;
    const tone = jitter(t.base, 0.16, s.rng.next(), s.rng.next());
    // chipped polygon instead of a perfect rectangle
    const c = () => (s.rng.next() * 6 + 2) * s.k;
    const pts = [
      x + g + c(),
      y + g,
      x + w - g - c(),
      y + g,
      x + w - g,
      y + g + c(),
      x + w - g,
      y + h - g - c(),
      x + w - g - c(),
      y + h - g,
      x + g + c(),
      y + h - g,
      x + g,
      y + h - g - c(),
      x + g,
      y + g + c(),
    ];
    s.polygon(pts, { c: tone, h: 0.6 + s.rng.next() * 0.08, r: 0.85 });
    // chisel marks
    for (let k = 0; k < 5; k++) {
      const yy = y + g + s.rng.next() * (h - 2 * g);
      s.line([x + g * 2, yy, x + w - g * 2, yy + (s.rng.next() - 0.5) * 4], 1.2 * s.k, {
        c: t.shade,
        a: 0.15,
        h: 0.56,
        ha: 0.4,
      });
    }
    if (s.rng.chance(0.2)) {
      const cx = x + s.rng.next() * w;
      s.line(
        s.wobble(cx, y + g, cx + (s.rng.next() - 0.5) * w * 0.5, y + h - g, 6, 6 * s.k),
        1.5 * s.k + 0.5,
        {
          c: t.deep,
          a: 0.6,
          h: 0.35,
        },
      );
    }
  });
  s.mottle(6, 0.18, 0.06, 0.05);
  s.grain(0.12, 0.04);
  // moss and lichen in the gaps
  if (wear > 0) {
    const moss = mix(t.base, [0.36, 0.48, 0.22], 0.75);
    s.pixels((x, y, i, ch) => {
      const low = 1 - ch.h[i]! / 255;
      const n = s.noiseAt(x, y, 14, 3, 1.1) * 0.5 + 0.5;
      const k = (low - 0.45) * 3 * n * wear;
      if (k > 0) setC(ch, i, moss, Math.min(0.85, k));
    });
  }
  grimeWash(s, t, wear * 0.5);
  return { normal: 2.5, bevel: 2 };
};

const rock: Painter = (s, t, { wear }) => {
  s.rect(0, 0, s.w, s.h, { c: t.base, h: 0.5, r: 0.92 });
  s.mottle(4, 0.3, 0.2, 0.05);
  s.mottle(16, 0.15, 0.08, 0, 2.2);
  // strata bands
  s.pixels((x, y, i, ch) => {
    const n = s.noiseAt(x, y, 3, 3, 9.1);
    const band = dsin((y / s.h) * Math.PI * 18 + n * 6) * 0.5 + 0.5;
    setC(ch, i, band > 0.7 ? t.light : t.shade, 0.12 * Math.abs(band - 0.5) * 2);
  });
  // craters
  for (const [x, y] of scatter(s, Math.round(26 * s.k + 6), 60 * s.k)) {
    const r = (6 + sq(s.rng.next()) * 34) * s.k;
    s.circle(x, y, r * 1.25, { c: t.light, a: 0.25, h: 0.62, ha: 0.7 });
    s.circle(x, y, r, { c: t.shade, a: 0.55, h: 0.3 });
    s.circle(x + r * 0.2, y + r * 0.2, r * 0.7, { c: t.deep, a: 0.2, h: 0.28 });
  }
  // cracks
  for (let k = 0; k < 18 * s.k + 4; k++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    const a = s.rng.next() * Math.PI * 2;
    const l = (40 + s.rng.next() * 120) * s.k;
    s.line(s.wobble(x, y, x + dcos(a) * l, y + dsin(a) * l, 10, 8 * s.k), 1.4 * s.k + 0.4, {
      c: t.deep,
      a: 0.7,
      h: 0.3,
    });
  }
  // pebbles
  for (let k = 0; k < 400 * s.k; k++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    const r = (1 + s.rng.next() * 3) * s.k;
    s.circle(x, y, r, { c: jitter(t.light, 0.2, s.rng.next(), s.rng.next()), a: 0.7, h: 0.66 });
  }
  s.grain(0.14, 0.05);
  grimeWash(s, t, wear * 0.3);
  return { normal: 3, bevel: 1.5 };
};

const paper: Painter = (s, t, { wear }) => {
  const paperTone = mix(t.base, [0.95, 0.92, 0.84], 0.55);
  s.rect(0, 0, s.w, s.h, { c: paperTone, h: 0.5, r: 0.95 });
  // collage of torn pieces in the palette
  const swatches = [t.base, t.light, t.shade, t.accent, mix(t.base, t.accent, 0.5), paperTone];
  for (let k = 0; k < 70 * s.k + 10; k++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    const w = (40 + s.rng.next() * 140) * s.k;
    const h = (30 + s.rng.next() * 90) * s.k;
    const a = (s.rng.next() - 0.5) * 0.6;
    const pts: number[] = [];
    const corners: [number, number][] = [
      [-w / 2, -h / 2],
      [w / 2, -h / 2],
      [w / 2, h / 2],
      [-w / 2, h / 2],
    ];
    for (let c = 0; c < 4; c++) {
      const [ax, ay] = corners[c]!;
      const [bx, by] = corners[(c + 1) % 4]!;
      for (let j = 0; j < 8; j++) {
        const tt = j / 8;
        const jx = (s.rng.next() - 0.5) * 5 * s.k;
        const jy = (s.rng.next() - 0.5) * 5 * s.k;
        const px = ax + (bx - ax) * tt + jx;
        const py = ay + (by - ay) * tt + jy;
        pts.push(x + px * dcos(a) - py * dsin(a), y + px * dsin(a) + py * dcos(a));
      }
    }
    const tone = jitter(s.rng.pick(swatches), 0.08, s.rng.next(), s.rng.next());
    // shadow, torn white edge, then the piece
    s.polygon(
      pts.map((v, j) => v + (j % 2 ? 2 : 2) * s.k),
      { c: t.deep, a: 0.12 },
    );
    s.polygon(pts, { c: [0.97, 0.95, 0.9], h: 0.56 });
    s.polygon(
      pts.map((v, j) => v + ((j % 2 ? y : x) - v) * 0.04),
      { c: tone, h: 0.57 },
    );
    // printed lines on some pieces
    if (s.rng.chance(0.4))
      for (let l = 0; l < 5; l++) {
        const ly = y - h * 0.3 + l * h * 0.13;
        s.line([x - w * 0.35, ly, x + w * (0.1 + s.rng.next() * 0.25), ly], 1.4 * s.k, {
          c: t.deep,
          a: 0.35,
        });
      }
  }
  // fold creases
  for (let k = 0; k < 6; k++) {
    const y = s.rng.next() * s.h;
    s.line([0, y, s.w, y + (s.rng.next() - 0.5) * 40 * s.k], 2 * s.k, { h: 0.42, c: t.deep, a: 0.07 });
  }
  s.grain(0.06, 0.06);
  s.mottle(8, 0.06, 0.02);
  grimeWash(s, t, wear * 0.25, 4);
  return { normal: 1.5, bevel: 1 };
};

const inkPaper: Painter = (s, t, { wear }) => {
  const cream = mix([0.96, 0.93, 0.86], t.base, 0.12);
  const ink = mix([0.08, 0.08, 0.1], t.accent, 0.15);
  s.rect(0, 0, s.w, s.h, { c: cream, h: 0.5, r: 0.9 });
  // paper fibres: short faint strands, raised or sunk, mostly lying one way
  for (let k = 0; k < 1400 * s.k + 200; k++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    const a = (s.rng.next() - 0.5) * 1.2;
    const l = (6 + s.rng.next() * 14) * s.k + 2;
    s.line([x, y, x + dcos(a) * l, y + dsin(a) * l], 0.8 * s.k + 0.5, {
      c: shift(cream, s.rng.next() > 0.5 ? 0.03 : -0.03),
      a: 0.25,
      h: s.rng.next() > 0.5 ? 0.6 : 0.4,
      ha: 0.5,
    });
  }
  s.grain(0.05, 0.05);
  // contour lines like a hand-drawn map; the pen presses a faint groove into the paper
  for (let lvl = 0; lvl < 7; lvl++) {
    const th = -0.5 + lvl * 0.16;
    s.pixels((x, y, i, ch) => {
      const n = s.noiseAt(x, y, 3, 4, 5.5);
      if (Math.abs(n - th) < 0.006) {
        setC(ch, i, ink, 0.75);
        setH(ch, i, 0.38);
      }
    });
  }
  // hatching patches
  for (let k = 0; k < 40 * s.k + 6; k++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    const r = (14 + s.rng.next() * 30) * s.k;
    const a = s.rng.next() > 0.5 ? 0.8 : -0.8;
    for (let l = -r; l < r; l += 4 * s.k + 1) {
      const len = Math.sqrt(Math.max(0, r * r - l * l));
      s.line(
        [x + l - len * dcos(a) * 0.3, y - len * 0.6, x + l + len * dcos(a) * 0.3, y + len * 0.6],
        1 * s.k + 0.3,
        {
          c: ink,
          a: 0.55,
          h: 0.42,
          ha: 0.6,
        },
      );
    }
  }
  // sketchy ink strokes and dots
  for (let k = 0; k < 60 * s.k; k++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    const l = (20 + s.rng.next() * 60) * s.k;
    s.line(s.wobble(x, y, x + l, y + (s.rng.next() - 0.5) * l, 5, 3 * s.k), (1 + s.rng.next() * 1.5) * s.k, {
      c: ink,
      a: 0.8,
      h: 0.38,
    });
  }
  if (wear > 0)
    for (let k = 0; k < 8 * wear; k++)
      s.circle(s.rng.next() * s.w, s.rng.next() * s.h, (20 + s.rng.next() * 50) * s.k, {
        c: [0.6, 0.45, 0.25],
        a: 0.08,
      });
  return { normal: 1, bevel: 1 };
};

const iceGlass: Painter = (s, t, { wear }) => {
  const ice = mix(t.base, [0.82, 0.93, 1], 0.5);
  const depth = shift(ice, -0.25, 1.3, 0.1);
  s.rect(0, 0, s.w, s.h, { c: ice, h: 0.5, r: 0.12 });
  const seeds = scatter(s, Math.round(90 * s.k + 20), 40 * s.k);
  const tonesPer = seeds.map(() => mix(ice, depth, s.rng.next() * 0.7));
  voronoi(s, seeds, (cell, edge, i, ch) => {
    const e = Math.min(1, edge / (3 * s.k + 1));
    setC(ch, i, tonesPer[cell]!, 1);
    if (e < 1) setC(ch, i, [0.95, 0.99, 1], (1 - e) * 0.85);
    setH(ch, i, 0.45 + e * 0.12);
    setR(ch, i, 0.08 + (1 - e) * 0.3);
  });
  // frost speckles and bubbles
  for (let k = 0; k < 900 * s.k; k++)
    s.circle(s.rng.next() * s.w, s.rng.next() * s.h, (0.6 + s.rng.next() * 1.6) * s.k, {
      c: [1, 1, 1],
      a: 0.5,
      r: 0.6,
    });
  s.mottle(5, 0.08, 0.03, 0.1);
  if (wear > 0) s.mottle(12, 0, 0, wear * 0.25, 4.4);
  return { normal: 1.5, bevel: 1 };
};

const sand: Painter = (s, t, { wear }) => {
  s.rect(0, 0, s.w, s.h, { c: t.base, h: 0.5, r: 0.95 });
  s.pixels((x, y, i, ch) => {
    const n = s.noiseAt(x, y, 3, 3, 1.7);
    const ripple = dsin((y / s.w) * 150 + n * 14 + s.noiseAt(x, y, 10, 2) * 2);
    const r = ripple * 0.5 + 0.5;
    setH(ch, i, 0.42 + r * 0.16);
    setC(ch, i, r > 0.5 ? t.light : t.shade, Math.abs(r - 0.5) * 0.35);
  });
  s.mottle(4, 0.12, 0.05);
  s.grain(0.22, 0.08);
  // scattered dark pebbles and a few dry shrubs
  for (let k = 0; k < 160 * s.k; k++)
    s.circle(s.rng.next() * s.w, s.rng.next() * s.h, (0.8 + s.rng.next() * 2) * s.k, {
      c: t.deep,
      a: 0.6,
      h: 0.6,
    });
  grimeWash(s, t, wear * 0.2, 3);
  return { normal: 2, bevel: 2 };
};

const moss: Painter = (s, t, { wear }) => {
  const green = mix(t.base, [0.3, 0.45, 0.2], 0.35);
  s.rect(0, 0, s.w, s.h, { c: shift(green, -0.12), h: 0.4, r: 0.95 });
  // stones peeking through
  for (const [x, y] of scatter(s, Math.round(60 * s.k + 6), 40 * s.k)) {
    const r = (4 + s.rng.next() * 9) * s.k;
    s.ellipse(x, y, r, r * 0.7, s.rng.next() * 3, { c: mix([0.55, 0.53, 0.5], t.base, 0.2), h: 0.62 });
  }
  // clumps: many small soft blobs, light on top
  for (let k = 0; k < 9000 * s.k; k++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    const r = (1.2 + s.rng.next() * 3.5) * s.k;
    const tone = jitter(green, 0.25, s.rng.next(), s.rng.next());
    s.circle(x, y, r, { c: tone, h: 0.5 + s.rng.next() * 0.2, a: 0.9 });
    if (s.rng.chance(0.3)) s.circle(x - r * 0.3, y - r * 0.3, r * 0.5, { c: shift(tone, 0.1), a: 0.7 });
  }
  // tiny flowers in the accent colour
  for (let k = 0; k < 220 * s.k; k++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    s.circle(x, y, 1.6 * s.k + 0.4, { c: t.accent, h: 0.72 });
    s.circle(x, y, 0.6 * s.k + 0.2, { c: t.accentLight });
  }
  s.mottle(5, 0.2, 0.08);
  grimeWash(s, t, wear * 0.2);
  return { normal: 2.5, bevel: 1 };
};

const lavaCrust: Painter = (s, t, { wear }) => {
  const crust = mix([0.12, 0.1, 0.1], t.base, 0.25);
  const glow = mix([1, 0.45, 0.1], t.accent, 0.35);
  s.rect(0, 0, s.w, s.h, { c: crust, h: 0.5, r: 0.85 });
  const seeds = scatter(s, Math.round(70 * s.k + 15), 45 * s.k);
  const lift = seeds.map(() => 0.55 + s.rng.next() * 0.1);
  // Crust plates are raised; the cracks between them are low and molten.
  const crackW = (5 - wear * 2) * s.k + 1;
  voronoi(s, seeds, (cell, edge, i, ch) => {
    const e = Math.min(1, edge / crackW);
    setH(ch, i, e < 1 ? 0.25 + e * 0.3 : lift[cell]!);
    setC(ch, i, e < 1 ? mix(shift(glow, 0.12), crust, e * e) : jitter(crust, 0.25, lift[cell]!, 0.5), 1);
    setR(ch, i, e < 1 ? 0.45 : 0.9);
  });
  s.mottle(6, 0.25, 0.06);
  s.grain(0.15, 0.06);
  s.glowFrom(
    (r, g, b) => {
      const d = Math.abs(r / 255 - glow[0]) + Math.abs(g / 255 - glow[1]) + Math.abs(b / 255 - glow[2]);
      return Math.max(0, 1 - d / 0.7);
    },
    shift(glow, 0.05),
  );
  return { normal: 3, bevel: 1.5 };
};

const crystal: Painter = (s, t, { wear }) => {
  const seeds = scatter(s, Math.round(110 * s.k + 20), 35 * s.k);
  const facet = seeds.map(() => [s.rng.next(), s.rng.next()] as const);
  voronoi(s, seeds, (cell, edge, i, ch) => {
    const [a, b] = facet[cell]!;
    const e = Math.min(1, edge / (2.5 * s.k + 1));
    const c = mix(mix(t.base, t.accent, a * 0.5), [0.95, 0.97, 1], b * 0.35);
    setC(ch, i, e < 1 ? mix([1, 1, 1], c, e) : c, 1);
    setH(ch, i, 0.4 + a * 0.3 - (1 - e) * 0.15);
    setR(ch, i, 0.08 + b * 0.12);
  });
  for (let k = 0; k < 500 * s.k; k++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    const r = (1 + s.rng.next() * 2.5) * s.k;
    s.line([x - r * 2, y, x + r * 2], 0.7 * s.k + 0.3, { c: [1, 1, 1], a: 0.8 });
    s.line([x, y - r * 2, x, y + r * 2], 0.7 * s.k + 0.3, { c: [1, 1, 1], a: 0.8 });
  }
  if (wear > 0) s.mottle(7, -0.1 * wear, 0, 0.3 * wear);
  return { normal: 2, bevel: 0.8 };
};

const knit: Painter = (s, t, { wear }) => {
  const stitchW = 14 * s.k + 4;
  const stitchH = 12 * s.k + 4;
  const bands = [t.base, t.base, t.accent, t.base, t.light, t.base, t.shade];
  const cols = Math.round(s.w / stitchW);
  const sw = s.w / cols;
  for (let row = 0, y = 0; y < s.h; row++, y += stitchH) {
    const band = bands[Math.floor(row / 3) % bands.length]!;
    for (let c = 0; c < cols; c++) {
      const x = c * sw;
      const tone = jitter(band, 0.08, s.rng.next(), s.rng.next());
      // one V stitch = two slanted loops
      for (const side of [-1, 1]) {
        const cx = x + sw / 2 + side * sw * 0.22;
        s.ellipse(cx, y + stitchH * 0.55, sw * 0.26, stitchH * 0.62, side * 0.5, {
          c: shift(tone, -0.08),
          h: 0.45,
        });
        s.ellipse(cx, y + stitchH * 0.5, sw * 0.2, stitchH * 0.52, side * 0.5, { c: tone, h: 0.7 });
        s.ellipse(cx - side * sw * 0.04, y + stitchH * 0.35, sw * 0.07, stitchH * 0.25, side * 0.5, {
          c: shift(tone, 0.08),
          a: 0.7,
        });
      }
    }
  }
  // fuzz
  for (let k = 0; k < 3000 * s.k; k++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    const a = s.rng.next() * Math.PI * 2;
    const l = (2 + s.rng.next() * 5) * s.k;
    s.line([x, y, x + dcos(a) * l, y + dsin(a) * l], 0.5 * s.k + 0.2, { c: t.light, a: 0.25 });
  }
  s.mottle(6, 0.08, 0.02);
  grimeWash(s, t, wear * 0.3);
  return { normal: 2.5, bevel: 0.8 };
};

const gasBands: Painter = (s, t, { wear }) => {
  const palette = [t.base, t.light, t.shade, mix(t.base, t.accent, 0.4), t.accentLight, t.base];
  const bandCount = 9 + s.rng.range(0, 6);
  const edges = Array.from({ length: bandCount }, (_, i) => (i + s.rng.next() * 0.6) / bandCount).sort(
    (a, b) => a - b,
  );
  const bandTones = edges.map(() => s.rng.pick(palette));
  s.pixels((x, y, i, ch) => {
    const warp = s.noiseAt(x, y, 4, 4, 2.1) * 0.06 + s.noiseAt(x, y, 14, 2, 8.8) * 0.01;
    const v = y / s.h + warp;
    let b = 0;
    while (b < edges.length - 1 && v > edges[b + 1]!) b++;
    const next = Math.min(edges.length - 1, b + 1);
    const span = edges[next]! - edges[b]! || 1;
    const tt = Math.min(1, Math.max(0, (v - edges[b]!) / span));
    const soft = tt > 0.85 ? (tt - 0.85) / 0.15 : 0;
    setC(ch, i, mix(bandTones[b]!, bandTones[next]!, soft), 1);
    setH(ch, i, 0.5 + warp * 2);
    setR(ch, i, 0.75);
  });
  // storms
  for (let k = 0; k < 3 + s.rng.range(0, 4); k++) {
    const x = s.rng.next() * s.w;
    const y = s.h * (0.25 + s.rng.next() * 0.5);
    const rx = (40 + s.rng.next() * 70) * s.k;
    for (let r = 0; r < 6; r++)
      s.ellipse(x, y, rx * (1 - r * 0.14), rx * 0.45 * (1 - r * 0.14), 0, {
        c: r % 2 ? t.accent : t.light,
        a: 0.25,
      });
  }
  s.mottle(20, 0.06, 0.01, 0, 6);
  if (wear > 0) s.mottle(8, -0.08 * wear, 0);
  return { normal: 0.6, bevel: 2 };
};

// --- object materials

const wood: Painter = (s, t, { wear }) => {
  s.rect(0, 0, s.w, s.h, { c: t.deep, h: 0.3, r: 0.8 });
  const plankH = 90 * s.k + 16;
  courses(
    s,
    plankH,
    700 * s.k + 120,
    (x, y, w, h) => {
      const tone = jitter(t.base, 0.14, s.rng.next(), s.rng.next());
      s.rect(x + 1.5 * s.k, y + 1.5 * s.k, w - 3 * s.k, h - 3 * s.k, { c: tone, h: 0.6, r: 0.75 }, 1.5 * s.k);
      // grain lines
      const lines = 6 + s.rng.range(0, 5);
      for (let l = 0; l < lines; l++) {
        const ly = y + ((l + 0.5) / lines) * h;
        s.line(
          s.wobble(x + 2, ly, x + w - 2, ly + (s.rng.next() - 0.5) * 6 * s.k, 12, 1.5 * s.k),
          0.9 * s.k + 0.3,
          {
            c: shift(tone, -0.1),
            a: 0.5,
            h: 0.56,
          },
        );
      }
      // knots
      if (s.rng.chance(0.4)) {
        const kx = x + s.rng.next() * w;
        const ky = y + h / 2;
        for (let r = 4; r > 0; r--)
          s.ellipse(kx, ky, r * 3 * s.k, r * 1.8 * s.k, 0, { c: shift(tone, -0.04 * r), a: 0.6 });
      }
      // nails at plank ends
      for (const nx of [x + 6 * s.k, x + w - 6 * s.k])
        for (const ny of [y + h * 0.3, y + h * 0.7])
          s.circle(nx, ny, 1.6 * s.k + 0.5, { c: [0.2, 0.2, 0.22], h: 0.7, m: 1, r: 0.4 });
    },
    0.37,
  );
  s.mottle(6, 0.1, 0.03);
  grimeWash(s, t, wear * 0.4);
  return { normal: 2, bevel: 1 };
};

const brick: Painter = (s, t, { wear }) => {
  const mortar = mix([0.78, 0.75, 0.7], t.base, 0.15);
  s.rect(0, 0, s.w, s.h, { c: mortar, h: 0.35, r: 0.95 });
  courses(
    s,
    30 * s.k + 6,
    70 * s.k + 14,
    (x, y, w, h) => {
      const g = 2.6 * s.k + 0.8;
      const tone = jitter(t.base, 0.2, s.rng.next(), s.rng.next());
      s.rect(x + g, y + g, w - 2 * g, h - 2 * g, { c: tone, h: 0.6, r: 0.9 }, 1.5 * s.k);
      if (s.rng.chance(0.2)) s.rect(x + g, y + g, w - 2 * g, h - 2 * g, { c: t.deep, a: 0.25 }, 1.5 * s.k);
      if (s.rng.chance(0.15))
        s.circle(x + s.rng.next() * w, y + s.rng.next() * h, 3 * s.k, { c: t.shade, h: 0.45 });
    },
    0.5,
  );
  s.grain(0.12, 0.05);
  s.mottle(8, 0.1, 0.03);
  grimeWash(s, t, wear * 0.6);
  return { normal: 2.5, bevel: 1.2 };
};

const roofTiles: Painter = (s, t, { wear }) => {
  s.rect(0, 0, s.w, s.h, { c: t.deep, h: 0.2, r: 0.85 });
  const tileW = 34 * s.k + 8;
  const rowH = 26 * s.k + 6;
  const cols = Math.round(s.w / tileW);
  const tw = s.w / cols;
  // painted top row first so lower rows overlap upper ones
  for (let row = 0, y = -rowH; y < s.h; row++, y += rowH) {
    for (let c = 0; c <= cols; c++) {
      const x = c * tw + (row % 2) * tw * 0.5;
      const tone = jitter(t.base, 0.16, s.rng.next(), s.rng.next());
      // The tile from `top` down to its rounded lower edge.
      const part =
        (top: number): ShapeFn =>
        (ctx) => {
          ctx.moveTo(x - tw / 2, y + top);
          ctx.lineTo(x + tw / 2, y + top);
          ctx.lineTo(x + tw / 2, y + rowH);
          ctx.arc(x, y + rowH, tw / 2, 0, Math.PI);
          ctx.closePath();
        };
      // Cast shadow on the row below: at least 1.5 px, so the edge survives small textures.
      const drop = Math.max(1.5, 3 * s.k);
      s.paint(
        (ctx) => {
          ctx.translate(0, drop);
          part(0)(ctx);
        },
        { c: t.deep, a: 0.5, h: 0.22 },
      );
      // A real tile tilts out of the roof: tucked under the row above at the top, standing
      // proud at its lower edge. Height rises in bands that follow the rounded edge.
      s.paint(part(0), { c: tone, h: 0.4, r: 0.7 });
      s.paint(part(rowH * 0.35), { h: 0.5 });
      s.paint(part(rowH * 0.7), { h: 0.6 });
      s.line([x - tw * 0.3, y + rowH * 1.2, x + tw * 0.3, y + rowH * 1.2], 1.5 * s.k, {
        c: shift(tone, 0.08),
        a: 0.5,
        h: 0.62,
      });
    }
  }
  s.mottle(7, 0.12, 0.03);
  if (wear > 0) {
    const lichen = mix([0.75, 0.72, 0.45], t.base, 0.3);
    s.pixels((x, y, i, ch) => {
      const n = s.noiseAt(x, y, 16, 3, 2.9);
      if (n > 0.55 - wear * 0.25) setC(ch, i, lichen, 0.6);
    });
  }
  grimeWash(s, t, wear * 0.4);
  return { normal: 2.5, bevel: 1 };
};

const plaster: Painter = (s, t, { wear }) => {
  s.rect(0, 0, s.w, s.h, { c: t.base, h: 0.5, r: 0.92 });
  // patches of fresher and older plaster: a wall is never one even colour
  for (let k = 0; k < 18 * s.k + 4; k++)
    s.ellipse(
      s.rng.next() * s.w,
      s.rng.next() * s.h,
      (30 + s.rng.next() * 70) * s.k,
      (20 + s.rng.next() * 40) * s.k,
      s.rng.next() * 3,
      { c: s.rng.next() > 0.5 ? t.light : t.shade, a: 0.12, h: 0.52, ha: 0.3 },
    );
  s.mottle(5, 0.12, 0.04);
  s.mottle(20, 0.04, 0.03, 0, 1.3);
  s.grain(0.05, 0.08);
  // trowel arcs
  for (let k = 0; k < 120 * s.k; k++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    const r = (20 + s.rng.next() * 40) * s.k;
    s.paint(
      (c) => c.arc(x, y, r, s.rng.next() * 6, s.rng.next() * 6 + 1),
      { h: 0.54, ha: 0.4, c: t.light, a: 0.08 },
      'stroke',
      3 * s.k,
    );
  }
  // cracks, chipped patches showing brick
  for (let k = 0; k < 6 * wear * s.k + 1; k++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    s.line(
      s.wobble(x, y, x + (s.rng.next() - 0.5) * 120 * s.k, y + s.rng.next() * 80 * s.k, 9, 6 * s.k),
      1.2 * s.k,
      { c: t.deep, a: 0.6, h: 0.35 },
    );
  }
  if (wear > 0.3)
    for (let k = 0; k < 4 * wear; k++) {
      const x = s.rng.next() * s.w;
      const y = s.rng.next() * s.h;
      s.ellipse(x, y, (14 + s.rng.next() * 20) * s.k, (8 + s.rng.next() * 10) * s.k, s.rng.next(), {
        c: [0.62, 0.32, 0.22],
        h: 0.38,
      });
    }
  // rain streaks from the top
  if (wear > 0)
    for (let k = 0; k < 20 * wear; k++)
      streaks(s, s.rng.next() * s.w, 0, 2, s.h * 0.6, t.grime, 0.12 * wear, 3 * s.k);
  return { normal: 2, bevel: 1.5 };
};

const brass: Painter = (s, t, { wear }) => {
  const metal = mix(t.accent, [0.79, 0.64, 0.31], 0.3);
  s.rect(0, 0, s.w, s.h, { c: metal, h: 0.5, r: 0.35, m: 1 });
  // brushed lines
  for (let k = 0; k < 2500 * s.k; k++) {
    const y = s.rng.next() * s.h;
    const x = s.rng.next() * s.w;
    const l = (30 + s.rng.next() * 120) * s.k;
    s.line([x, y, x + l, y], 0.6 * s.k + 0.2, {
      c: s.rng.next() > 0.5 ? shift(metal, 0.06) : shift(metal, -0.06),
      a: 0.3,
      r: 0.28 + s.rng.next() * 0.15,
      // brushing leaves fine grooves you can see in the highlights
      h: s.rng.next() > 0.5 ? 0.54 : 0.46,
      ha: 0.5,
    });
  }
  // engraved border lines
  for (const y of [s.h * 0.12, s.h * 0.88])
    s.line([0, y, s.w, y], 2 * s.k, { c: shift(metal, -0.25), h: 0.38 });
  s.mottle(5, 0.08, 0.01, 0.08);
  if (wear > 0)
    s.pixels((x, y, i, ch) => {
      const n = s.noiseAt(x, y, 4, 4, 6.1);
      const k = smoothstep(0.55 - wear * 0.3, 0.8 - wear * 0.3, n) * 0.8;
      if (k > 0.01) {
        setC(ch, i, mix(t.patina, [0.3, 0.25, 0.15], 0.3), 0.7 * k);
        setR(ch, i, 0.35 + 0.45 * k);
        setM(ch, i, 1 - k * 0.8);
      }
    });
  return { normal: 1, bevel: 1 };
};

const canvasCloth: Painter = (s, t, { wear }) => {
  s.rect(0, 0, s.w, s.h, { c: t.base, h: 0.5, r: 0.95 });
  const step = 4 * s.k + 1.5;
  for (let y = 0; y < s.h; y += step)
    s.line([0, y, s.w, y], step * 0.5, { c: shift(t.base, 0.05), a: 0.35, h: 0.6, ha: 0.6 });
  for (let x = 0; x < s.w; x += step)
    s.line([x, 0, x, s.h], step * 0.5, { c: shift(t.base, -0.05), a: 0.35, h: 0.58, ha: 0.6 });
  // seams with stitches
  for (let k = 0; k < 4; k++) {
    const y = s.rng.next() * s.h;
    s.line([0, y, s.w, y], 3 * s.k, { c: t.shade, h: 0.4 });
    for (let x = 0; x < s.w; x += 12 * s.k)
      s.line([x, y - 4 * s.k, x + 5 * s.k, y - 4 * s.k], 1.4 * s.k, { c: t.accent, h: 0.62 });
  }
  s.mottle(6, 0.08, 0.02);
  grimeWash(s, t, wear * 0.4, 5);
  return { normal: 1.6, bevel: 0.6 };
};

// ---------------------------------------------------------------- K6b: painters of the new styles

/** Ink hatching: cream paper drawn over with pen strokes, denser where the paper sits lower. */
const inkHatch: Painter = (s, t, { wear }) => {
  const cream = mix([0.95, 0.92, 0.85], t.base, 0.35);
  const ink = mix([0.09, 0.08, 0.09], t.deep, 0.2);
  s.rect(0, 0, s.w, s.h, { c: cream, h: 0.5, r: 0.9 });
  s.mottle(4, 0.05, 0.03);
  s.grain(0.05, 0.05);
  // hatch fields: parallel strokes in patches, crossed where the noise is darkest
  const step = 5 * s.k + 1.5;
  for (const [angle, salt, th] of [
    [0.75, 1.1, 0.05],
    [-0.75, 2.3, 0.3],
  ] as const) {
    const ca = dcos(angle);
    const sa = dsin(angle);
    const span = s.w + s.h;
    for (let d = -span; d < span; d += step) {
      // walk along the stroke, drawing only where this field is dark enough
      let run: number[] = [];
      for (let u = -span; u < span; u += 6 * s.k + 2) {
        const x = d * ca - u * sa + s.w / 2;
        const y = d * sa + u * ca + s.h / 2;
        const inside = x >= -4 && x <= s.w + 4 && y >= -4 && y <= s.h + 4;
        const dark =
          inside &&
          s.noiseAt(Math.min(s.w - 1, Math.max(0, x)), Math.min(s.h - 1, Math.max(0, y)), 3, 3, salt) > th;
        if (dark) run.push(x + (s.rng.next() - 0.5) * s.k, y);
        else if (run.length) {
          if (run.length >= 4) s.line(run, 0.9 * s.k + 0.35, { c: ink, a: 0.7, h: 0.42, ha: 0.5 });
          run = [];
        }
      }
      if (run.length >= 4) s.line(run, 0.9 * s.k + 0.35, { c: ink, a: 0.7, h: 0.42, ha: 0.5 });
    }
  }
  // a few contour strokes, as if the pen went round a shape
  for (let k = 0; k < 18 * s.k + 3; k++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    const l = (40 + s.rng.next() * 90) * s.k;
    s.line(
      s.wobble(x, y, x + l, y + (s.rng.next() - 0.5) * l * 0.3, 6, 2 * s.k),
      (1.4 + s.rng.next()) * s.k,
      {
        c: ink,
        a: 0.85,
        h: 0.38,
      },
    );
  }
  if (wear > 0)
    for (let k = 0; k < 6 * wear; k++)
      s.circle(s.rng.next() * s.w, s.rng.next() * s.h, (16 + s.rng.next() * 40) * s.k, {
        c: [0.55, 0.42, 0.25],
        a: 0.07,
      });
  return { normal: 1, bevel: 1 };
};

/** Folded paper: one flat colour, crease lines that catch the light, faint fibres. */
const foldedPaper: Painter = (s, t, { wear }) => {
  const sheet = mix(t.base, [0.97, 0.95, 0.9], 0.08);
  s.rect(0, 0, s.w, s.h, { c: sheet, h: 0.5, r: 0.92 });
  // big facets: the sheet is lit a little differently on each side of a fold
  const seeds = scatter(s, Math.round(9 + 6 * s.k), 120 * s.k);
  const tilt = seeds.map(() => s.rng.next() - 0.5);
  voronoi(s, seeds, (cell, edge, i, ch) => {
    const k = tilt[cell]!;
    setC(ch, i, k > 0 ? shift(sheet, 0.04 * k * 2) : shift(sheet, 0.05 * k * 2), 1);
    if (edge < 1.2 * s.k + 0.6) {
      setC(ch, i, shift(sheet, -0.08), 0.6);
      setH(ch, i, 0.44);
    }
  });
  // straight creases right across (valley and mountain folds)
  for (let k = 0; k < 5; k++) {
    const y0 = s.rng.next() * s.h;
    const y1 = s.rng.next() * s.h;
    const up = s.rng.next() > 0.5;
    s.line([0, y0, s.w, y1], 1.6 * s.k + 0.5, {
      c: up ? shift(sheet, 0.08) : shift(sheet, -0.1),
      a: 0.7,
      h: up ? 0.58 : 0.42,
    });
  }
  // fibres
  for (let k = 0; k < 900 * s.k + 100; k++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    const a = s.rng.next() * Math.PI;
    const l = (4 + s.rng.next() * 8) * s.k + 1;
    s.line([x, y, x + dcos(a) * l, y + dsin(a) * l], 0.6 * s.k + 0.3, {
      c: shift(sheet, 0.03),
      a: 0.2,
      h: 0.53,
      ha: 0.4,
    });
  }
  s.grain(0.03, 0.04);
  grimeWash(s, t, wear * 0.15, 4);
  return { normal: 1.4, bevel: 0.8 };
};

/** Marble: veined stone, polished. */
const marble: Painter = (s, t, { wear }) => {
  const stone = mix(t.base, [0.93, 0.91, 0.87], 0.25);
  const vein = mix(t.deep, t.accent, 0.25);
  s.rect(0, 0, s.w, s.h, { c: stone, h: 0.5, r: 0.22 });
  // veins: where folded noise crosses zero
  s.pixels((x, y, i, ch) => {
    const n = s.noiseAt(x, y, 3, 5, 4.2) + s.noiseAt(x, y, 9, 3, 1.7) * 0.35;
    const v = Math.abs(n);
    const k = 1 - smoothstep(0.0, 0.05, v);
    const soft = 1 - smoothstep(0.0, 0.18, v);
    if (soft > 0) setC(ch, i, shift(stone, -0.06), soft * 0.5);
    if (k > 0) {
      setC(ch, i, vein, k * 0.8);
      setH(ch, i, 0.46); // veins are softer and wear in a little
    }
  });
  // cut slabs
  courses(s, 160 * s.k + 30, 220 * s.k + 40, (x, y, w, h) => {
    // a sunken joint between slabs (polished faces stay flat, the joints give the relief)
    s.line([x, y, x + w, y], 2.4 * s.k + 1, { c: shift(stone, -0.18), a: 0.7, h: 0.3 });
    s.line([x, y, x, y + h], 2.4 * s.k + 1, { c: shift(stone, -0.18), a: 0.7, h: 0.3 });
  });
  s.mottle(5, 0.05, 0.01, 0.05);
  if (wear > 0) s.mottle(7, -0.05 * wear, 0, 0.3 * wear, 2.2);
  return { normal: 0.8, bevel: 0.8 };
};

/** Lacquer: deep glossy colour, with thin bright pin-lines. */
const lacquer: Painter = (s, t, { wear }) => {
  const deep = shift(t.base, -0.04, 1.1);
  s.rect(0, 0, s.w, s.h, { c: deep, h: 0.5, r: 0.12 });
  s.mottle(3, 0.06, 0.01, 0.04);
  // panels framed by gold pin-lines
  courses(
    s,
    120 * s.k + 30,
    120 * s.k + 30,
    (x, y, w, h) => {
      const g = 8 * s.k + 2;
      // each panel sits a little proud of its frame
      s.rect(x + g, y + g, w - 2 * g, h - 2 * g, { h: 0.56, ha: 1 });
      s.paint(
        (c) => c.rect(x + g, y + g, w - 2 * g, h - 2 * g),
        { c: t.accent, a: 0.85, h: 0.55, r: 0.3, m: 1 },
        'stroke',
        1.2 * s.k + 0.4,
      );
    },
    0,
  );
  // the soft "orange peel" ripple every sprayed lacquer has
  s.grain(0, 0.05);
  scratches(s, Math.round(80 * s.k * (0.3 + wear)), shift(deep, 0.15), 0.25, 18 * s.k);
  return { normal: 0.8, bevel: 0.6 };
};

/** Gold leaf: metal squares laid edge to edge, a little crinkled, worn through to red bole. */
const goldLeaf: Painter = (s, t, { wear }) => {
  const gold = mix(t.accent, [0.83, 0.66, 0.3], 0.45);
  s.rect(0, 0, s.w, s.h, { c: shift(gold, -0.1), h: 0.5, r: 0.3, m: 1 });
  courses(
    s,
    60 * s.k + 16,
    60 * s.k + 16,
    (x, y, w, h) => {
      const tone = jitter(gold, 0.1, s.rng.next(), s.rng.next());
      s.rect(x + 0.5, y + 0.5, w - 1, h - 1, { c: tone, h: 0.56, r: 0.2 + s.rng.next() * 0.15, m: 1 });
      // where two leaves overlap, the upper edge stands up a little
      s.line([x, y, x + w, y], 1.2 * s.k + 0.5, { c: shift(gold, 0.12), a: 0.6, h: 0.64 });
      s.line([x, y + h, x + w, y + h], 0.8 * s.k + 0.4, { h: 0.42 });
    },
    0.5,
  );
  // crinkles: the thin sheet never lies flat, and fine creases cross it
  s.mottle(3, 0, 0.12);
  for (let k = 0; k < 400 * s.k; k++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    const a = s.rng.next() * Math.PI;
    const l = (3 + s.rng.next() * 10) * s.k;
    s.line([x, y, x + dcos(a) * l, y + dsin(a) * l], 0.6 * s.k + 0.3, {
      c: shift(gold, 0.1),
      a: 0.4,
      h: 0.6,
      ha: 0.7,
    });
  }
  if (wear > 0)
    s.pixels((x, y, i, ch) => {
      const k = smoothstep(0.6 - wear * 0.25, 0.75 - wear * 0.2, s.noiseAt(x, y, 6, 4, 8.8));
      if (k > 0.01) {
        setC(ch, i, [0.5, 0.2, 0.14], k * 0.8);
        setM(ch, i, 1 - k);
        setR(ch, i, 0.3 + k * 0.5);
      }
    });
  return { normal: 1.6, bevel: 0.6 };
};

/** Frosted glass: milky panes with a cold inner light, bright where light gathers. */
const frostedGlass: Painter = (s, t, { wear }) => {
  const milk = mix(t.base, [0.9, 0.95, 1], 0.4);
  s.rect(0, 0, s.w, s.h, { c: milk, h: 0.5, r: 0.35 });
  const seeds = scatter(s, Math.round(40 * s.k + 10), 60 * s.k);
  const lift = seeds.map(() => s.rng.next());
  voronoi(s, seeds, (cell, edge, i, ch) => {
    const e = Math.min(1, edge / (3 * s.k + 1));
    const k = lift[cell]!;
    setC(ch, i, e < 1 ? mix([1, 1, 1], milk, e) : shift(milk, (k - 0.5) * 0.08), 1);
    setH(ch, i, 0.45 + k * 0.15 - (1 - e) * 0.1);
    setR(ch, i, 0.25 + k * 0.2);
  });
  s.grain(0.04, 0.08);
  // a faint glow from inside the brightest panes
  s.glowFrom((r, g, b) => smoothstep(225, 250, (r + g + b) / 3) * 0.35, mix(t.accent, [0.7, 0.9, 1], 0.5));
  if (wear > 0) s.mottle(6, -0.06 * wear, 0, 0.2 * wear);
  return { normal: 1.2, bevel: 1 };
};

/** Hard candy: smooth clear sugar with soft flowing streaks and a few tiny bubbles. */
const sugarGloss: Painter = (s, t, { wear }) => {
  const g0 = shift(t.base, 0.01, 1.08);
  s.rect(0, 0, s.w, s.h, { c: g0, h: 0.5, r: 0.14 });
  s.pixels((x, y, i, ch) => {
    const n = s.noiseAt(x, y * 0.35, 4, 3, 6.1);
    setC(ch, i, n > 0 ? shift(g0, 0.08, 0.96) : shift(g0, -0.05), Math.min(1, Math.abs(n) * 1.2));
    setH(ch, i, 0.5 + n * 0.05);
  });
  for (let k = 0; k < Math.round(70 * s.k + 10); k++) {
    const r = (0.8 + s.rng.next() * 1.8) * s.k + 0.3;
    s.circle(s.rng.next() * s.w, s.rng.next() * s.h, r, { c: shift(g0, 0.16, 0.9), a: 0.4, h: 0.53 });
  }
  if (wear > 0) s.mottle(6, -0.03 * wear, 0, 0.25 * wear, 4.4);
  return { normal: 0.5, bevel: 0.6 };
};

/** Toy plastic: one clear colour, moulded smooth, with the fine scuffs of being played with. */
const toyPlastic: Painter = (s, t, { wear }) => {
  s.rect(0, 0, s.w, s.h, { c: t.base, h: 0.5, r: 0.22 });
  s.mottle(3, 0.025, 0.012, 0.04);
  s.grain(0.01, 0.03);
  scratches(s, Math.round(60 * s.k * (0.2 + wear)), shift(t.base, 0.12), 0.18, 14 * s.k);
  return { normal: 0.6, bevel: 0.6 };
};

/** Terracotta: fired clay, hand-pressed, with kiln flashing and chipped edges. */
const terracotta: Painter = (s, t, { wear }) => {
  const clay = mix(t.base, [0.72, 0.4, 0.27], 0.3);
  s.rect(0, 0, s.w, s.h, { c: clay, h: 0.5, r: 0.88 });
  s.mottle(4, 0.12, 0.04);
  s.mottle(14, 0.06, 0.03, 0, 2.1);
  // thumb-pressed dimples and kiln flashing
  for (let k = 0; k < 160 * s.k + 20; k++)
    s.ellipse(
      s.rng.next() * s.w,
      s.rng.next() * s.h,
      (5 + s.rng.next() * 9) * s.k,
      (4 + s.rng.next() * 6) * s.k,
      s.rng.next() * 3,
      {
        c: shift(clay, (s.rng.next() - 0.5) * 0.1),
        a: 0.3,
        h: 0.46,
        ha: 0.35,
      },
    );
  for (let k = 0; k < 6; k++)
    s.ellipse(
      s.rng.next() * s.w,
      s.rng.next() * s.h,
      (60 + s.rng.next() * 90) * s.k,
      (30 + s.rng.next() * 40) * s.k,
      s.rng.next() * 3,
      {
        c: shift(clay, -0.12, 0.8),
        a: 0.12,
      },
    );
  s.grain(0.07, 0.1);
  grimeWash(s, t, wear * 0.35, 5);
  return { normal: 1.8, bevel: 1.5 };
};

/** Glaze: glossy ceramic glaze, pooling darker, with fine crazing. */
const glaze: Painter = (s, t, { wear }) => {
  const g0 = shift(t.base, 0, 1.1);
  s.rect(0, 0, s.w, s.h, { c: g0, h: 0.5, r: 0.12 });
  // glaze runs: lighter where thin, darker where it pooled low
  s.pixels((x, y, i, ch) => {
    const n = s.noiseAt(x, y * 0.4, 5, 4, 3.9);
    setC(ch, i, n > 0 ? shift(g0, -0.1) : shift(g0, 0.06, 0.9), Math.min(1, Math.abs(n) * 1.6));
    setH(ch, i, 0.5 + n * 0.08); // glaze stands thicker where it pooled
  });
  // crazing: a fine net of thin dark lines
  const seeds = scatter(s, Math.round(260 * s.k + 30), 22 * s.k);
  voronoi(s, seeds, (_cell, edge, i, ch) => {
    if (edge < 0.6 * s.k + 0.3) {
      setC(ch, i, shift(g0, -0.2), 0.35);
      setH(ch, i, 0.44);
    }
  });
  s.grain(0.02, 0.02);
  if (wear > 0) s.mottle(6, -0.05 * wear, 0, 0.3 * wear, 4.4);
  return { normal: 0.7, bevel: 0.8 };
};

/** Adobe: sun-dried mud, smoothed by hand, with straw flecks and soft cracks. */
const adobe: Painter = (s, t, { wear }) => {
  const mud = mix(t.base, [0.78, 0.64, 0.47], 0.3);
  s.rect(0, 0, s.w, s.h, { c: mud, h: 0.5, r: 0.95 });
  // hand-smoothed swirls
  for (let k = 0; k < 90 * s.k + 10; k++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    const r = (18 + s.rng.next() * 36) * s.k;
    s.paint(
      (c) => c.arc(x, y, r, s.rng.next() * 6, s.rng.next() * 6 + 1.5),
      { h: s.rng.next() > 0.5 ? 0.55 : 0.46, ha: 0.45, c: shift(mud, (s.rng.next() - 0.5) * 0.08), a: 0.25 },
      'stroke',
      (6 + s.rng.next() * 6) * s.k,
    );
  }
  s.mottle(5, 0.08, 0.05);
  s.mottle(2.5, 0, 0.14, 0, 3.1); // hand-laid lumps of mud
  // straw
  for (let k = 0; k < 500 * s.k + 50; k++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    const a = s.rng.next() * Math.PI;
    const l = (3 + s.rng.next() * 6) * s.k + 1;
    s.line([x, y, x + dcos(a) * l, y + dsin(a) * l], 0.6 * s.k + 0.3, {
      c: [0.84, 0.72, 0.42],
      a: 0.55,
      h: 0.53,
    });
  }
  for (let k = 0; k < 5 * wear * s.k + 1; k++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    s.line(
      s.wobble(x, y, x + (s.rng.next() - 0.5) * 90 * s.k, y + s.rng.next() * 70 * s.k, 8, 5 * s.k),
      1.1 * s.k,
      {
        c: t.deep,
        a: 0.45,
        h: 0.38,
      },
    );
  }
  s.grain(0.05, 0.08);
  grimeWash(s, t, wear * 0.3, 4);
  return { normal: 2, bevel: 2 };
};

/** Felt: pressed wool, soft and matte, with fuzz and a few running stitches. */
const felt: Painter = (s, t, { wear }) => {
  s.rect(0, 0, s.w, s.h, { c: t.base, h: 0.5, r: 1 });
  s.mottle(6, 0.07, 0.04);
  s.mottle(30, 0.05, 0.05, 0, 3.1);
  for (let k = 0; k < 5000 * s.k; k++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    const a = s.rng.next() * Math.PI * 2;
    const l = (2 + s.rng.next() * 6) * s.k;
    s.line([x, y, x + dcos(a) * l, y + dsin(a) * l], 0.5 * s.k + 0.2, {
      c: s.rng.next() > 0.5 ? t.light : t.shade,
      a: 0.25,
      h: 0.54,
      ha: 0.3,
    });
  }
  // running stitches along a few seams, in the accent colour
  for (let k = 0; k < 3; k++) {
    const y = ((k + 0.5) / 3) * s.h + (s.rng.next() - 0.5) * 20 * s.k;
    s.line([0, y + 2 * s.k, s.w, y + 2 * s.k], 2.5 * s.k, { c: t.shade, a: 0.5, h: 0.42 });
    for (let x = 0; x < s.w; x += 16 * s.k + 4)
      s.line([x, y, x + 8 * s.k + 2, y], 2 * s.k + 0.5, { c: t.accent, h: 0.62 });
  }
  grimeWash(s, t, wear * 0.25, 5);
  return { normal: 1.8, bevel: 1.2 };
};

/** Wet asphalt: dark, rough grit with glossy puddles that mirror the lights. */
const wetAsphalt: Painter = (s, t, { wear }) => {
  const tar = mix(t.base, [0.12, 0.12, 0.14], 0.6);
  s.rect(0, 0, s.w, s.h, { c: tar, h: 0.5, r: 0.85 });
  s.grain(0.25, 0.25);
  s.mottle(7, 0.1, 0.03);
  // puddles: smooth, darker and mirror-glossy
  s.pixels((x, y, i, ch) => {
    const n = s.noiseAt(x, y, 4, 4, 9.3);
    const k = smoothstep(0.1, 0.25, n);
    if (k > 0) {
      setC(ch, i, shift(tar, -0.05), k * 0.6);
      setH(ch, i, 0.44);
      setR(ch, i, 0.85 - k * 0.78);
    }
  });
  // cracks and old paint marks
  for (let k = 0; k < 10 * s.k + 2; k++) {
    const x = s.rng.next() * s.w;
    const y = s.rng.next() * s.h;
    s.line(
      s.wobble(x, y, x + (s.rng.next() - 0.5) * 120 * s.k, y + (s.rng.next() - 0.5) * 80 * s.k, 8, 5 * s.k),
      1.2 * s.k,
      {
        c: [0.05, 0.05, 0.06],
        a: 0.7,
        h: 0.38,
      },
    );
  }
  if (s.rng.chance(0.8))
    for (let k = 0; k < 4; k++) {
      const y = s.rng.next() * s.h;
      s.rect(s.rng.next() * s.w, y, 60 * s.k, 6 * s.k, {
        c: mix(t.accent, [0.9, 0.9, 0.85], 0.5),
        a: 0.25 + wear * 0.1,
        h: 0.51,
      });
    }
  return { normal: 1.6, bevel: 0.6 };
};

/** Neon tube: dark fittings with a glowing tube in the accent colour along every band. */
const neonTube: Painter = (s, t, { wear }) => {
  const dark: Rgb = [0.1, 0.1, 0.12];
  const tube = shift(t.accent, 0.12, 1.2);
  s.rect(0, 0, s.w, s.h, { c: dark, h: 0.5, r: 0.5, m: 0.6 });
  // the tube fills most of the surface (a band is thin: what you see is the tube)
  const pad = s.h * 0.12;
  s.rect(0, pad, s.w, s.h - 2 * pad, { c: tube, h: 0.62, r: 0.2, m: 0, g: tube }, (s.h - 2 * pad) / 2);
  // the tube is round: height follows its circular cross-section
  const top = pad;
  const half = (s.h - 2 * pad) / 2;
  s.pixels((_x, y, i, ch) => {
    const u = (y + 0.5 - top - half) / half;
    if (u > -1 && u < 1) setH(ch, i, 0.56 + 0.3 * Math.sqrt(1 - u * u));
  });
  // brighter core line
  s.line([0, s.h / 2, s.w, s.h / 2], s.h * 0.18, {
    c: mix(tube, [1, 1, 1], 0.6),
    g: mix(tube, [1, 1, 1], 0.5),
  });
  // clips holding the tube
  for (let x = 0; x < s.w; x += 90 * s.k + 20)
    s.rect(x, pad * 0.5, 8 * s.k + 2, s.h - pad, { c: dark, h: 0.66, r: 0.4, m: 0.8 });
  if (wear > 0) s.mottle(5, -0.08 * wear, 0, 0);
  return { normal: 1, bevel: 0.6 };
};

const BUILT_IN: [string, Painter, number, number][] = [
  ['rock', rock, 0.92, 0],
  ['stone-plates', stonePlates, 0.9, 0],
  ['copper-plates', copperPlates, 0.45, 0.9],
  ['paper', paper, 0.95, 0],
  ['ice-glass', iceGlass, 0.15, 0],
  ['sand', sand, 0.95, 0],
  ['moss', moss, 0.95, 0],
  ['lava-crust', lavaCrust, 0.85, 0],
  ['crystal', crystal, 0.12, 0],
  ['knit', knit, 0.98, 0],
  ['ink-paper', inkPaper, 0.9, 0],
  ['gas-bands', gasBands, 0.8, 0],
  ['wood', wood, 0.8, 0],
  ['brick', brick, 0.92, 0],
  ['roof-tiles', roofTiles, 0.8, 0],
  ['plaster', plaster, 0.92, 0],
  ['brass', brass, 0.35, 1],
  ['canvas-cloth', canvasCloth, 0.95, 0],
  // K6b: the materials of the new styles (appended, never reordered)
  ['ink-hatch', inkHatch, 0.9, 0],
  ['folded-paper', foldedPaper, 0.92, 0],
  ['marble', marble, 0.22, 0],
  ['lacquer', lacquer, 0.12, 0],
  ['gold-leaf', goldLeaf, 0.3, 1],
  ['frosted-glass', frostedGlass, 0.35, 0],
  ['terracotta', terracotta, 0.88, 0],
  ['glaze', glaze, 0.12, 0],
  ['adobe', adobe, 0.95, 0],
  ['felt', felt, 1, 0],
  ['wet-asphalt', wetAsphalt, 0.85, 0],
  ['neon-tube', neonTube, 0.5, 0.6],
];
/**
 * Painters of the content packs. They ship with the kit, because painting happens in a worker that
 * does not load packs, but their ids join `bodyMaterials` only when a pack brings them.
 */
const FOR_PACKS: readonly (typeof BUILT_IN)[number][] = [
  ['sugar-gloss', sugarGloss, 0.14, 0],
  ['toy-plastic', toyPlastic, 0.22, 0],
];
for (const [id, paint, rough, metal] of [...BUILT_IN, ...FOR_PACKS])
  registerPainter(id, { paint, rough, metal });
