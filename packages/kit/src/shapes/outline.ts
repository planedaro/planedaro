/**
 * 2D outline helpers (no three.js): cleaning up drawn shapes before they become 3D.
 * An outline is a flat list [x0, y0, x1, y1, …], closed implicitly.
 */

export type Outline = number[];

/** Number of points in a flat outline (x, y pairs). */
export function pointCount(o: Outline): number {
  return Math.floor(o.length / 2);
}

/** Signed area; positive = counter-clockwise (y up). */
export function signedArea(o: Outline): number {
  let a = 0;
  const n = pointCount(o);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += o[i * 2]! * o[j * 2 + 1]! - o[j * 2]! * o[i * 2 + 1]!;
  }
  return a / 2;
}

/** Returns the outline in counter-clockwise order. */
export function ccw(o: Outline): Outline {
  if (signedArea(o) >= 0) return o.slice();
  const out: number[] = [];
  for (let i = pointCount(o) - 1; i >= 0; i--) out.push(o[i * 2]!, o[i * 2 + 1]!);
  return out;
}

/** Length of an outline, closed by default. */
export function perimeter(o: Outline, closed = true): number {
  let p = 0;
  const n = pointCount(o);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n;
    p += Math.hypot(o[j * 2]! - o[i * 2]!, o[j * 2 + 1]! - o[i * 2 + 1]!);
  }
  return p;
}

/** Points spaced evenly along the outline. */
export function resample(o: Outline, count: number, closed = true): Outline {
  const n = pointCount(o);
  if (n < 2 || count < 2) return o.slice();
  const total = perimeter(o, closed);
  const step = total / (closed ? count : count - 1);
  const out: number[] = [o[0]!, o[1]!];
  let need = step;
  for (let i = 0; i < (closed ? n : n - 1) && out.length / 2 < count; i++) {
    const j = (i + 1) % n;
    const ax = o[i * 2]!;
    const ay = o[i * 2 + 1]!;
    const bx = o[j * 2]!;
    const by = o[j * 2 + 1]!;
    const seg = Math.hypot(bx - ax, by - ay);
    let used = 0;
    while (seg - used >= need && out.length / 2 < count) {
      used += need;
      const t = used / seg;
      out.push(ax + (bx - ax) * t, ay + (by - ay) * t);
      need = step;
    }
    need -= seg - used;
  }
  return out;
}

/** Chaikin smoothing: rounds corners, keeps the overall shape. */
export function smooth(o: Outline, iterations = 2, closed = true): Outline {
  let cur = o;
  for (let it = 0; it < iterations; it++) {
    const n = pointCount(cur);
    const out: number[] = [];
    if (!closed) out.push(cur[0]!, cur[1]!);
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const j = (i + 1) % n;
      const ax = cur[i * 2]!;
      const ay = cur[i * 2 + 1]!;
      const bx = cur[j * 2]!;
      const by = cur[j * 2 + 1]!;
      out.push(ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25, ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75);
    }
    if (!closed) out.push(cur[(n - 1) * 2]!, cur[(n - 1) * 2 + 1]!);
    cur = out;
  }
  return cur;
}

/** Ramer–Douglas–Peucker simplification. */
export function simplify(o: Outline, tolerance: number): Outline {
  const n = pointCount(o);
  if (n < 3) return o.slice();
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const ax = o[a * 2]!;
    const ay = o[a * 2 + 1]!;
    const bx = o[b * 2]!;
    const by = o[b * 2 + 1]!;
    const len = Math.hypot(bx - ax, by - ay) || 1;
    let best = -1;
    let bestD = tolerance;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - o[i * 2 + 1]!) - (ax - o[i * 2]!) * (by - ay)) / len;
      if (d > bestD) [bestD, best] = [d, i];
    }
    if (best >= 0) {
      keep[best] = 1;
      stack.push([a, best], [best, b]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(o[i * 2]!, o[i * 2 + 1]!);
  return out;
}

/** Moves and scales the outline so it fits a box of `size` centred on the origin, y up. */
export function normalize(o: Outline, size = 1, flipY = false): Outline {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 1 < o.length; i += 2) {
    minX = Math.min(minX, o[i]!);
    maxX = Math.max(maxX, o[i]!);
    minY = Math.min(minY, o[i + 1]!);
    maxY = Math.max(maxY, o[i + 1]!);
  }
  const s = size / Math.max(maxX - minX, maxY - minY, 1e-9);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const out: number[] = [];
  for (let i = 0; i + 1 < o.length; i += 2)
    out.push((o[i]! - cx) * s, (o[i + 1]! - cy) * s * (flipY ? -1 : 1));
  return out;
}

/** True when the point lies inside the outline. */
export function pointInPolygon(x: number, y: number, o: Outline): boolean {
  let inside = false;
  const n = pointCount(o);
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = o[i * 2]!;
    const yi = o[i * 2 + 1]!;
    const xj = o[j * 2]!;
    const yj = o[j * 2 + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Distance from a point to the outline's edges. */
export function distanceToOutline(x: number, y: number, o: Outline): number {
  let best = Infinity;
  const n = pointCount(o);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = o[i * 2]!;
    const ay = o[i * 2 + 1]!;
    const dx = o[j * 2]! - ax;
    const dy = o[j * 2 + 1]! - ay;
    const l2 = dx * dx + dy * dy || 1e-12;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return best;
}

/** A regular star or polygon, handy for tests and examples. */
export function star(points: number, outer: number, inner: number): Outline {
  const out: number[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    out.push(Math.cos(a) * r, Math.sin(a) * r);
  }
  return out;
}
