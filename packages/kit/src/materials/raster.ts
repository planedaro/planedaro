/**
 * A small, exact rasteriser for the material painters: paths are filled and stroked with our own
 * code instead of a browser canvas, so the same recipe gives the same pixels in every browser,
 * on every GPU, in a Web Worker and in Node.
 *
 * Only exact operations are used (+, -, *, /, Math.sqrt, floor, and core/dmath for arcs), and
 * every loop runs in a fixed order. Anti-aliasing:
 *  - fill: 4 sub-scanlines per pixel row, with exact horizontal coverage on each (non-zero
 *    winding rule, like canvas),
 *  - stroke: distance from the pixel centre to the nearest segment (round caps and joins, like
 *    the canvas settings the painters always used).
 */
import { dcos, dsin } from '../core/dmath';

const TAU = Math.PI * 2;
/** Largest distance (px) between a curve and the straight segments that replace it. */
const ARC_TOLERANCE = 0.01;
const SUB = 4;

interface SubPath {
  pts: number[];
  closed: boolean;
}

/**
 * Records a shape with the subset of the canvas path API the painters use: moveTo, lineTo, arc,
 * ellipse, rect, roundRect, closePath and translate. Curves become short straight segments.
 */
export class Path {
  readonly subs: SubPath[] = [];
  private cur: SubPath | null = null;
  private tx = 0;
  private ty = 0;

  translate(x: number, y: number): void {
    this.tx += x;
    this.ty += y;
  }

  moveTo(x: number, y: number): void {
    this.cur = { pts: [x + this.tx, y + this.ty], closed: false };
    this.subs.push(this.cur);
  }

  lineTo(x: number, y: number): void {
    if (!this.cur) this.moveTo(x, y);
    else this.cur.pts.push(x + this.tx, y + this.ty);
  }

  closePath(): void {
    if (!this.cur) return;
    this.cur.closed = true;
    const [x, y] = this.cur.pts;
    // Like canvas: drawing goes on from the start point, in a new subpath.
    this.cur = { pts: [x!, y!], closed: false };
    this.subs.push(this.cur);
  }

  rect(x: number, y: number, w: number, h: number): void {
    this.moveTo(x, y);
    this.lineTo(x + w, y);
    this.lineTo(x + w, y + h);
    this.lineTo(x, y + h);
    this.closePath();
  }

  roundRect(x: number, y: number, w: number, h: number, radius: number): void {
    const r = Math.max(0, Math.min(radius, Math.abs(w) / 2, Math.abs(h) / 2));
    if (r === 0) return this.rect(x, y, w, h);
    const x0 = Math.min(x, x + w);
    const y0 = Math.min(y, y + h);
    const x1 = Math.max(x, x + w);
    const y1 = Math.max(y, y + h);
    this.moveTo(x0 + r, y0);
    this.arc(x1 - r, y0 + r, r, -Math.PI / 2, 0);
    this.arc(x1 - r, y1 - r, r, 0, Math.PI / 2);
    this.arc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI);
    this.arc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5);
    this.closePath();
  }

  arc(x: number, y: number, r: number, a0: number, a1: number, ccw = false): void {
    this.ellipse(x, y, r, r, 0, a0, a1, ccw);
  }

  ellipse(
    x: number,
    y: number,
    rx: number,
    ry: number,
    rot: number,
    a0: number,
    a1: number,
    ccw = false,
  ): void {
    if (!(rx > 0) || !(ry > 0) || !Number.isFinite(a0) || !Number.isFinite(a1)) return;
    // Sweep as canvas defines it: a full turn or more draws a whole ellipse, otherwise the sweep
    // is taken modulo one turn in the drawing direction.
    let sweep: number;
    if (!ccw) sweep = a1 - a0 >= TAU ? TAU : (((a1 - a0) % TAU) + TAU) % TAU;
    else sweep = a0 - a1 >= TAU ? -TAU : -((((a0 - a1) % TAU) + TAU) % TAU);
    const rmax = Math.max(rx, ry);
    // Chord error r(1 - cos(θ/2)) ≈ rθ²/8 stays below ARC_TOLERANCE.
    const step = Math.min(Math.PI / 4, Math.sqrt((8 * ARC_TOLERANCE) / rmax));
    const n = Math.max(1, Math.min(1024, Math.ceil(Math.abs(sweep) / step)));
    const cr = dcos(rot);
    const sr = dsin(rot);
    for (let i = 0; i <= n; i++) {
      const a = a0 + (sweep * i) / n;
      const ex = rx * dcos(a);
      const ey = ry * dsin(a);
      const px = x + ex * cr - ey * sr;
      const py = y + ex * sr + ey * cr;
      if (i === 0 && this.cur) this.lineTo(px, py);
      else if (i === 0) this.moveTo(px, py);
      else this.lineTo(px, py);
    }
  }

  /** Horizontal extent of everything recorded, or null when nothing was. */
  bounds(): [number, number, number, number] | null {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const s of this.subs)
      for (let i = 0; i + 1 < s.pts.length; i += 2) {
        const x = s.pts[i]!;
        const y = s.pts[i + 1]!;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    return x0 <= x1 && Number.isFinite(x0 + x1 + y0 + y1) ? [x0, y0, x1, y1] : null;
  }
}

/**
 * A coverage mask: how much of each pixel inside a rectangle the shape covers, 0..1.
 * `x0`/`y0` is the top-left pixel of the rectangle in surface coordinates.
 */
export interface Coverage {
  x0: number;
  y0: number;
  w: number;
  h: number;
  a: Float32Array;
}

/** Fills the path with the non-zero winding rule. Every subpath is closed for filling. */
export function fillCoverage(path: Path, dx: number, W: number, H: number): Coverage | null {
  const b = path.bounds();
  if (!b) return null;
  const x0 = Math.max(0, Math.floor(b[0] + dx));
  const x1 = Math.min(W, Math.ceil(b[2] + dx));
  const y0 = Math.max(0, Math.floor(b[1]));
  const y1 = Math.min(H, Math.ceil(b[3]));
  if (x1 <= x0 || y1 <= y0) return null;
  // Edges as [xa, ya, xb, yb, dir] with ya < yb.
  const edges: number[] = [];
  for (const s of path.subs) {
    const p = s.pts;
    const n = p.length >> 1;
    if (n < 2) continue;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = p[i * 2]! + dx;
      const ay = p[i * 2 + 1]!;
      const bx = p[j * 2]! + dx;
      const by = p[j * 2 + 1]!;
      if (ay === by) continue;
      if (ay < by) edges.push(ax, ay, bx, by, 1);
      else edges.push(bx, by, ax, ay, -1);
    }
  }
  const w = x1 - x0;
  const h = y1 - y0;
  const a = new Float32Array(w * h);
  const xs: number[] = [];
  const ds: number[] = [];
  const order: number[] = [];
  for (let row = 0; row < h; row++) {
    for (let k = 0; k < SUB; k++) {
      const sy = y0 + row + (k + 0.5) / SUB;
      xs.length = 0;
      ds.length = 0;
      for (let e = 0; e < edges.length; e += 5) {
        const ya = edges[e + 1]!;
        const yb = edges[e + 3]!;
        if (sy < ya || sy >= yb) continue;
        const xa = edges[e]!;
        const xb = edges[e + 2]!;
        xs.push(xa + ((sy - ya) * (xb - xa)) / (yb - ya));
        ds.push(edges[e + 4]!);
      }
      if (xs.length < 2) continue;
      order.length = 0;
      for (let i = 0; i < xs.length; i++) order.push(i);
      // Sort crossings left to right; ties are broken by index so the order is always the same.
      order.sort((i, j) => xs[i]! - xs[j]! || i - j);
      let wind = 0;
      let start = 0;
      const base = row * w;
      for (let q = 0; q < order.length; q++) {
        const i = order[q]!;
        const x = xs[i]!;
        if (wind === 0) start = x;
        wind += ds[i]!;
        if (wind === 0) addSpan(a, base, start - x0, x - x0, w);
      }
    }
  }
  return { x0, y0, w, h, a };
}

/** Adds the coverage of [xa, xb) on one sub-scanline to a row of the mask. */
function addSpan(a: Float32Array, base: number, xa: number, xb: number, w: number): void {
  if (xb <= 0 || xa >= w || xb <= xa) return;
  const lo = Math.max(0, xa);
  const hi = Math.min(w, xb);
  const i0 = Math.floor(lo);
  const i1 = Math.floor(hi);
  const unit = 1 / SUB;
  if (i0 === i1) {
    a[base + i0] = a[base + i0]! + (hi - lo) * unit;
    return;
  }
  a[base + i0] = a[base + i0]! + (i0 + 1 - lo) * unit;
  for (let i = i0 + 1; i < i1; i++) a[base + i] = a[base + i]! + unit;
  if (i1 < w) a[base + i1] = a[base + i1]! + (hi - i1) * unit;
}

/**
 * Strokes the path with round caps and joins. Coverage of a pixel is how far its centre lies
 * inside the line (a one-pixel soft edge); overlapping segments do not add up, like canvas.
 * Lines thinner than a pixel fade out instead of staying one pixel wide.
 */
export function strokeCoverage(path: Path, dx: number, width: number, W: number, H: number): Coverage | null {
  const b = path.bounds();
  if (!b || !(width > 0)) return null;
  const hw = width / 2;
  const pad = hw + 1;
  const x0 = Math.max(0, Math.floor(b[0] + dx - pad));
  const x1 = Math.min(W, Math.ceil(b[2] + dx + pad));
  const y0 = Math.max(0, Math.floor(b[1] - pad));
  const y1 = Math.min(H, Math.ceil(b[3] + pad));
  if (x1 <= x0 || y1 <= y0) return null;
  const w = x1 - x0;
  const h = y1 - y0;
  const a = new Float32Array(w * h);
  const thin = width < 1;
  const seg = (ax: number, ay: number, bx: number, by: number) => {
    const sx0 = Math.max(x0, Math.floor(Math.min(ax, bx) - pad));
    const sx1 = Math.min(x1, Math.ceil(Math.max(ax, bx) + pad));
    const sy0 = Math.max(y0, Math.floor(Math.min(ay, by) - pad));
    const sy1 = Math.min(y1, Math.ceil(Math.max(ay, by) + pad));
    const ex = bx - ax;
    const ey = by - ay;
    const len2 = ex * ex + ey * ey;
    for (let y = sy0; y < sy1; y++) {
      const py = y + 0.5 - ay;
      for (let x = sx0; x < sx1; x++) {
        const px = x + 0.5 - ax;
        let t = len2 > 0 ? (px * ex + py * ey) / len2 : 0;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const qx = px - t * ex;
        const qy = py - t * ey;
        const d = Math.sqrt(qx * qx + qy * qy);
        let c = thin ? width * (1 - d) : hw + 0.5 - d;
        if (c <= 0) continue;
        if (c > 1) c = 1;
        const i = (y - y0) * w + (x - x0);
        if (c > a[i]!) a[i] = c;
      }
    }
  };
  for (const s of path.subs) {
    const p = s.pts;
    const n = p.length >> 1;
    for (let i = 0; i + 1 < n; i++) seg(p[i * 2]! + dx, p[i * 2 + 1]!, p[i * 2 + 2]! + dx, p[i * 2 + 3]!);
    if (s.closed && n > 2) seg(p[(n - 1) * 2]! + dx, p[(n - 1) * 2 + 1]!, p[0]! + dx, p[1]!);
  }
  return { x0, y0, w, h, a };
}
