import { describe, expect, it } from 'vitest';
import {
  CELL_BUCKET,
  CELL_COUNT,
  CELL_COVER,
  cellAt,
  cellCenter,
  cellNeighbors,
  cellOf,
  cellRings,
  makeRng,
  offset,
  ringsFor,
  toLonLat,
  toVec,
  type Vec3,
} from '../src/core/index';

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const ang = (a: Vec3, b: Vec3) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))));

/** Voronoi corners of a cell, in order around it. */
function corners(c: number): Vec3[] {
  const p = cellCenter(c);
  const ref = unit(sub(cellCenter(cellNeighbors(c)[0]!), p));
  const side = cross(p, ref);
  const ring = [...cellNeighbors(c)].sort((x, y) => {
    const dx = sub(cellCenter(x), p);
    const dy = sub(cellCenter(y), p);
    return Math.atan2(dot(dx, side), dot(dx, ref)) - Math.atan2(dot(dy, side), dot(dy, ref));
  });
  return ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    let v = unit(cross(sub(cellCenter(a), p), sub(cellCenter(b), p)));
    if (dot(v, p) < 0) v = [-v[0], -v[1], -v[2]];
    return v;
  });
}

/** Area of a spherical triangle (unit sphere). */
function tri(a: Vec3, b: Vec3, c: Vec3): number {
  return 2 * Math.atan2(Math.abs(dot(a, cross(b, c))), 1 + dot(a, b) + dot(b, c) + dot(c, a));
}

describe('surface cells', () => {
  it('has 1,442 cells: 12 pentagons, the rest hexagons, neighbours symmetric', () => {
    expect(CELL_COUNT).toBe(1442);
    let pent = 0;
    for (let c = 0; c < CELL_COUNT; c++) {
      const nb = cellNeighbors(c);
      if (nb.length === 5) pent++;
      else expect(nb.length).toBe(6);
      for (const d of nb) expect(cellNeighbors(d)).toContain(c);
    }
    expect(pent).toBe(12);
  });

  it('cells are nearly equal in area and cover the sphere exactly', () => {
    let total = 0;
    let min = Infinity;
    let max = 0;
    let cover = 0;
    for (let c = 0; c < CELL_COUNT; c++) {
      const p = cellCenter(c);
      const k = corners(c);
      let a = 0;
      for (let i = 0; i < k.length; i++) {
        a += tri(p, k[i]!, k[(i + 1) % k.length]!);
        cover = Math.max(cover, ang(p, k[i]!));
      }
      total += a;
      min = Math.min(min, a);
      max = Math.max(max, a);
    }
    expect(total).toBeCloseTo(4 * Math.PI, 6);
    // Plain subdivision gives 1.89; the warped weights must keep it close to equal.
    expect(max / min).toBeLessThan(1.07);
    // Every point is within CELL_COVER of its centre, and the lookup buckets are larger than that.
    expect(cover).toBeLessThan(CELL_COVER);
    expect(2 * Math.sin(CELL_COVER / 2)).toBeLessThan(CELL_BUCKET);
  });

  it('finds the same cell as a brute-force search', () => {
    const rng = makeRng(42);
    for (let i = 0; i < 20_000; i++) {
      const v: Vec3 = unit([rng.float(-1, 1), rng.float(-1, 1), rng.float(-1, 1)]);
      let best = 0;
      let bd = -2;
      for (let c = 0; c < CELL_COUNT; c++) {
        const d = dot(v, cellCenter(c));
        if (d > bd) {
          bd = d;
          best = c;
        }
      }
      expect(cellOf(v)).toBe(best);
    }
    for (let c = 0; c < CELL_COUNT; c++) expect(cellOf(cellCenter(c))).toBe(c);
  });

  it('handles the poles, recipe positions and junk input', () => {
    for (const at of [
      [0, 0],
      [0.5, 0],
      [0, 1],
      [0.73, 1],
    ] as [number, number][]) {
      const c = cellAt(at);
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBe(cellOf(toVec(...toLonLat(toVec(at[0], at[1])))));
    }
    expect(cellOf([0, 0, 0])).toBe(0);
    expect(cellOf([Number.NaN, 1, 0])).toBe(0);
  });

  it('ringsFor finds every neighbour within the distance (against brute force)', () => {
    const rng = makeRng(7);
    for (let i = 0; i < 300; i++) {
      const a: Vec3 = unit([rng.float(-1, 1), rng.float(-1, 1), rng.float(-1, 1)]);
      const d = rng.float(0.01, 0.6);
      const near = new Set(cellRings(cellOf(a), ringsFor(d)));
      for (let j = 0; j < 200; j++) {
        // Points up to the distance away, most of them near the edge of the circle.
        const b = offset(a, d * Math.sqrt(rng.next()), rng.float(0, Math.PI * 2));
        expect(near.has(cellOf(b))).toBe(true);
      }
    }
  });
});
