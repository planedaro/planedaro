/**
 * Delaunay triangulation (Bowyer–Watson) for inflating drawn shapes. Small inputs only
 * (a few thousand points), no three.js.
 */

/** Returns triangle vertex indices (CCW) for the given points [x0, y0, x1, y1, …]. */
export function delaunay(pts: readonly number[]): number[] {
  const n = pts.length / 2;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    minX = Math.min(minX, pts[i * 2]!);
    maxX = Math.max(maxX, pts[i * 2]!);
    minY = Math.min(minY, pts[i * 2 + 1]!);
    maxY = Math.max(maxY, pts[i * 2 + 1]!);
  }
  const d = Math.max(maxX - minX, maxY - minY) * 20 + 1;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const P = [...pts, cx - d, cy - d, cx + d, cy - d, cx, cy + d];
  const X = (i: number) => P[i * 2]!;
  const Y = (i: number) => P[i * 2 + 1]!;

  interface Tri {
    a: number;
    b: number;
    c: number;
    x: number;
    y: number;
    r2: number;
  }
  const circum = (a: number, b: number, c: number): Tri => {
    const ax = X(a);
    const ay = Y(a);
    const bx = X(b);
    const by = Y(b);
    const qx = X(c);
    const qy = Y(c);
    const D = 2 * (ax * (by - qy) + bx * (qy - ay) + qx * (ay - by)) || 1e-12;
    const ux =
      ((ax * ax + ay * ay) * (by - qy) + (bx * bx + by * by) * (qy - ay) + (qx * qx + qy * qy) * (ay - by)) /
      D;
    const uy =
      ((ax * ax + ay * ay) * (qx - bx) + (bx * bx + by * by) * (ax - qx) + (qx * qx + qy * qy) * (bx - ax)) /
      D;
    return { a, b, c, x: ux, y: uy, r2: (ax - ux) ** 2 + (ay - uy) ** 2 };
  };

  let tris: Tri[] = [circum(n, n + 1, n + 2)];
  for (let p = 0; p < n; p++) {
    const px = X(p);
    const py = Y(p);
    const bad: Tri[] = [];
    const keep: Tri[] = [];
    for (const t of tris) ((px - t.x) ** 2 + (py - t.y) ** 2 < t.r2 ? bad : keep).push(t);
    // Boundary of the hole: edges used by exactly one bad triangle.
    const edges = new Map<string, [number, number]>();
    for (const t of bad) {
      for (const [u, v] of [
        [t.a, t.b],
        [t.b, t.c],
        [t.c, t.a],
      ] as [number, number][]) {
        const k = u < v ? `${u},${v}` : `${v},${u}`;
        if (edges.has(k)) edges.delete(k);
        else edges.set(k, [u, v]);
      }
    }
    for (const [u, v] of edges.values()) keep.push(circum(u, v, p));
    tris = keep;
  }
  const out: number[] = [];
  for (const t of tris) {
    if (t.a >= n || t.b >= n || t.c >= n) continue;
    const area = (X(t.b) - X(t.a)) * (Y(t.c) - Y(t.a)) - (X(t.c) - X(t.a)) * (Y(t.b) - Y(t.a));
    if (area > 0) out.push(t.a, t.b, t.c);
    else if (area < 0) out.push(t.a, t.c, t.b);
  }
  return out;
}
