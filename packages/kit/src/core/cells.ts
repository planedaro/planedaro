/**
 * Invisible surface cells: the sphere split into 1,442 nearly equal cells (an icosahedron whose
 * faces are divided 12 times, one cell around each vertex: 12 pentagons, the rest hexagons).
 *
 * Objects keep free positions; cells are only an index over the surface, used to
 *  - cap how many objects may stand in one place (the validator enforces `LIMITS.cellCap`, so a
 *    hostile recipe cannot pile hundreds of objects onto one spot),
 *  - find nearby objects quickly (collision checks look at a few rings of cells),
 *  - snap a dragged object to a cell centre when the editor's "align" switch is on.
 *
 * Equal size: dividing flat faces and pushing the points out to the sphere makes cells near the
 * 12 corners about half the size of those mid-face (largest / smallest = 1.89). The points are
 * placed with warped weights w' = w(1 + A) / (w + A), A = 3.2, which evens the areas out to a
 * ratio of about 1.05 (measured with a spherical Voronoi diagram; the test checks the ratio).
 *
 * Everything here uses exact arithmetic only (+, -, *, /, sqrt), so every engine finds the
 * same cell for the same point.
 */
import type { Vec3 } from './sphere';
import { toVec } from './sphere';

/** Face divisions. Cells = 10 · FREQ² + 2. */
export const CELL_FREQ = 12;
/** Number of surface cells on every planet (10 · CELL_FREQ² + 2). */
export const CELL_COUNT = 10 * CELL_FREQ * CELL_FREQ + 2;
/** Weight warp that evens out cell areas (see the file comment). */
const WARP = 3.2;
const warp = (w: number) => (w * (1 + WARP)) / (w + WARP);

// Icosahedron: 12 corners and 20 faces (counter-clockwise seen from outside).
const P = (1 + Math.sqrt(5)) / 2;
const CORNERS: Vec3[] = [
  [-1, P, 0],
  [1, P, 0],
  [-1, -P, 0],
  [1, -P, 0],
  [0, -1, P],
  [0, 1, P],
  [0, -1, -P],
  [0, 1, -P],
  [P, 0, -1],
  [P, 0, 1],
  [-P, 0, -1],
  [-P, 0, 1],
].map((v) => unit(v as Vec3));
const FACES: [number, number, number][] = [
  [0, 11, 5],
  [0, 5, 1],
  [0, 1, 7],
  [0, 7, 10],
  [0, 10, 11],
  [1, 5, 9],
  [5, 11, 4],
  [11, 10, 2],
  [10, 7, 6],
  [7, 1, 8],
  [3, 9, 4],
  [3, 4, 2],
  [3, 2, 6],
  [3, 6, 8],
  [3, 8, 9],
  [4, 9, 5],
  [2, 4, 11],
  [6, 2, 10],
  [8, 6, 7],
  [9, 8, 1],
];

function unit(v: Vec3): Vec3 {
  const l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Point from three corner weights (already warped), on the unit sphere. */
function blend(a: Vec3, wa: number, b: Vec3, wb: number, c: Vec3, wc: number): Vec3 {
  const s = wa + wb + wc;
  return unit([
    (a[0] * wa + b[0] * wb + c[0] * wc) / s,
    (a[1] * wa + b[1] * wb + c[1] * wc) / s,
    (a[2] * wa + b[2] * wb + c[2] * wc) / s,
  ]);
}

interface Grid {
  centers: Float64Array;
  neighbors: number[][];
  /** Buckets of a 3D grid over [-1, 1]³, for nearest-centre lookups. */
  buckets: Map<number, number[]>;
}

/** Bucket edge. Must exceed the largest point-to-nearest-centre distance (tested: ~0.06). */
export const CELL_BUCKET = 0.125;
const NB = Math.ceil(2 / CELL_BUCKET);
const bucketOf = (x: number) => Math.min(NB - 1, Math.max(0, Math.floor((x + 1) / CELL_BUCKET)));
const bucketKey = (i: number, j: number, k: number) => (i * NB + j) * NB + k;

let grid: Grid | null = null;

function makeGrid(): Grid {
  const n = CELL_FREQ;
  const centers = new Float64Array(CELL_COUNT * 3);
  const put = (i: number, v: Vec3) => {
    centers[i * 3] = v[0];
    centers[i * 3 + 1] = v[1];
    centers[i * 3 + 2] = v[2];
  };
  CORNERS.forEach((v, i) => put(i, v));

  // Edges in canonical order (lower corner first), so a point shared by two faces is computed
  // once, with the same operations, and gets one index.
  const edgeIndex = new Map<string, number>();
  const edges: [number, number][] = [];
  for (const f of FACES) {
    for (const [a, b] of [
      [f[0], f[1]],
      [f[1], f[2]],
      [f[2], f[0]],
    ] as [number, number][]) {
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const key = `${lo}-${hi}`;
      if (!edgeIndex.has(key)) {
        edgeIndex.set(key, edges.length);
        edges.push([lo, hi]);
      }
    }
  }
  const edgeBase = 12;
  edges.forEach(([lo, hi], e) => {
    for (let k = 1; k < n; k++) {
      put(
        edgeBase + e * (n - 1) + (k - 1),
        blend(CORNERS[lo]!, warp((n - k) / n), CORNERS[hi]!, warp(k / n), CORNERS[lo]!, 0),
      );
    }
  });
  const faceBase = edgeBase + edges.length * (n - 1);
  const perFace = ((n - 1) * (n - 2)) / 2;

  /** Index of lattice point (i along a→b, j along a→c) of face f. */
  const vertexAt = (fi: number, i: number, j: number): number => {
    const [a, b, c] = FACES[fi]!;
    const w = n - i - j;
    if (i === 0 && j === 0) return a;
    if (i === n) return b;
    if (j === n) return c;
    const onEdge = (from: number, to: number, step: number) => {
      const e = edgeIndex.get(`${Math.min(from, to)}-${Math.max(from, to)}`)!;
      const k = from < to ? step : n - step;
      return edgeBase + e * (n - 1) + (k - 1);
    };
    if (j === 0) return onEdge(a, b, i);
    if (i === 0) return onEdge(a, c, j);
    if (w === 0) return onEdge(b, c, j);
    // Interior: row-major over i = 1..n-2, j = 1..n-1-i.
    let local = 0;
    for (let r = 1; r < i; r++) local += n - 1 - r;
    return faceBase + fi * perFace + local + (j - 1);
  };

  for (let fi = 0; fi < FACES.length; fi++) {
    const [a, b, c] = FACES[fi]!;
    for (let i = 1; i < n - 1; i++) {
      for (let j = 1; j < n - i; j++) {
        const w = n - i - j;
        put(
          vertexAt(fi, i, j),
          blend(CORNERS[a]!, warp(w / n), CORNERS[b]!, warp(i / n), CORNERS[c]!, warp(j / n)),
        );
      }
    }
  }

  // Neighbours: the edges of the divided triangles.
  const nb: Set<number>[] = Array.from({ length: CELL_COUNT }, () => new Set<number>());
  const link = (x: number, y: number) => {
    nb[x]!.add(y);
    nb[y]!.add(x);
  };
  for (let fi = 0; fi < FACES.length; fi++) {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n - i; j++) {
        const p = vertexAt(fi, i, j);
        const q = vertexAt(fi, i + 1, j);
        const r = vertexAt(fi, i, j + 1);
        link(p, q);
        link(q, r);
        link(r, p);
      }
    }
  }
  const neighbors = nb.map((s) => [...s].sort((x, y) => x - y));

  const buckets = new Map<number, number[]>();
  for (let c = 0; c < CELL_COUNT; c++) {
    const key = bucketKey(
      bucketOf(centers[c * 3]!),
      bucketOf(centers[c * 3 + 1]!),
      bucketOf(centers[c * 3 + 2]!),
    );
    const list = buckets.get(key);
    if (list) list.push(c);
    else buckets.set(key, [c]);
  }
  return { centers, neighbors, buckets };
}

function getGrid(): Grid {
  grid ??= makeGrid();
  return grid;
}

/** Centre of a cell as a unit vector. */
export function cellCenter(cell: number): Vec3 {
  const c = getGrid().centers;
  return [c[cell * 3]!, c[cell * 3 + 1]!, c[cell * 3 + 2]!];
}

/** Cells that share an edge with `cell` (5 for the 12 pentagons, 6 otherwise), sorted. */
export function cellNeighbors(cell: number): readonly number[] {
  return getGrid().neighbors[cell] ?? [];
}

/**
 * The cell a direction falls in: the nearest centre (largest dot product; on an exact tie the
 * lower index wins, so every engine agrees). `v` need not be normalised.
 */
export function cellOf(v: Vec3): number {
  const l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  if (!(l > 0) || !Number.isFinite(l)) return 0;
  const x = v[0] / l;
  const y = v[1] / l;
  const z = v[2] / l;
  const g = getGrid();
  const bi = bucketOf(x);
  const bj = bucketOf(y);
  const bk = bucketOf(z);
  let best = -1;
  let bestDot = -2;
  for (let i = bi - 1; i <= bi + 1; i++) {
    if (i < 0 || i >= NB) continue;
    for (let j = bj - 1; j <= bj + 1; j++) {
      if (j < 0 || j >= NB) continue;
      for (let k = bk - 1; k <= bk + 1; k++) {
        if (k < 0 || k >= NB) continue;
        for (const c of g.buckets.get(bucketKey(i, j, k)) ?? []) {
          const d = g.centers[c * 3]! * x + g.centers[c * 3 + 1]! * y + g.centers[c * 3 + 2]! * z;
          if (d > bestDot || (d === bestDot && c < best)) {
            bestDot = d;
            best = c;
          }
        }
      }
    }
  }
  return best < 0 ? 0 : best;
}

/** The cell of a recipe position [lon, lat]. */
export function cellAt(at: readonly [number, number]): number {
  return cellOf(toVec(at[0], at[1]));
}

/**
 * Every cell within `rings` steps of `cell` (the cell itself is ring 0), in a fixed order:
 * ring by ring, each ring sorted.
 */
export function cellRings(cell: number, rings: number): number[] {
  const seen = new Set<number>([cell]);
  const out = [cell];
  let front = [cell];
  for (let r = 0; r < rings; r++) {
    const next: number[] = [];
    for (const c of front)
      for (const m of cellNeighbors(c))
        if (!seen.has(m)) {
          seen.add(m);
          next.push(m);
        }
    next.sort((a, b) => a - b);
    out.push(...next);
    front = next;
  }
  return out;
}

/**
 * Largest angle (radians) between any point and the centre of its cell. Measured ~0.0612;
 * the test checks that no point lies further, and the bucket size relies on it.
 */
export const CELL_COVER = 0.065;

let minStep = 0;
/** Smallest angle between the centres of two neighbouring cells. */
function smallestStep(): number {
  if (minStep) return minStep;
  let m = 4;
  for (let c = 0; c < CELL_COUNT; c++) {
    const a = cellCenter(c);
    for (const d of cellNeighbors(c)) {
      const b = cellCenter(d);
      const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
      // Chord length is exact (sqrt only) and always below the angle, so it is a safe stand-in.
      const chord = Math.sqrt(Math.max(0, 2 - 2 * dot));
      if (chord < m) m = chord;
    }
  }
  minStep = m;
  return m;
}

/**
 * How many rings around a cell are enough to find every object whose position is within
 * `angle` radians of a point in that cell. Generous by design (a straight line across hexagons
 * advances at least ~0.86 of a step per ring); the test compares it with a brute-force search.
 */
export function ringsFor(angle: number): number {
  return Math.ceil((angle + 2 * CELL_COVER) / (smallestStep() * 0.85)) + 1;
}
