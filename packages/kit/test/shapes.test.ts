import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import {
  boxUV,
  carve,
  ccw,
  cylinderUV,
  delaunay,
  distanceToOutline,
  extrudeOutline,
  inflate,
  lathe,
  normalize,
  paperCut,
  perimeter,
  pointInPolygon,
  resample,
  roundedBox,
  roundedCylinder,
  signedArea,
  simplify,
  smooth,
  star,
  tube,
} from '../src/shapes/index';

/** Every edge shared by exactly two triangles = closed, watertight surface. */
function isClosed(g: BufferGeometry): boolean {
  const pos = g.getAttribute('position');
  // weld by position so seams in UVs do not count as holes
  const r = (v: number) => Math.round(v * 1e5) + 0;
  const key = (i: number) => `${r(pos.getX(i))},${r(pos.getY(i))},${r(pos.getZ(i))}`;
  const id = new Map<string, number>();
  const vid = (i: number) => {
    const k = key(i);
    if (!id.has(k)) id.set(k, id.size);
    return id.get(k)!;
  };
  const idx = g.index ? Array.from(g.index.array) : Array.from({ length: pos.count }, (_, i) => i);
  const edges = new Map<string, number>();
  for (let t = 0; t < idx.length; t += 3) {
    const v = [vid(idx[t]!), vid(idx[t + 1]!), vid(idx[t + 2]!)];
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue; // degenerate
    for (let e = 0; e < 3; e++) {
      const a = v[e]!;
      const b = v[(e + 1) % 3]!;
      const k = a < b ? `${a}-${b}` : `${b}-${a}`;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  }
  return [...edges.values()].every((n) => n === 2);
}

const finite = (g: BufferGeometry) => Array.from(g.getAttribute('position').array).every(Number.isFinite);

describe('outline helpers', () => {
  const square = [0, 0, 1, 0, 1, 1, 0, 1];
  it('measures area, orientation and perimeter', () => {
    expect(signedArea(square)).toBeCloseTo(1);
    expect(signedArea(ccw([0, 0, 0, 1, 1, 1, 1, 0]))).toBeGreaterThan(0);
    expect(perimeter(square)).toBeCloseTo(4);
  });
  it('resamples evenly', () => {
    const r = resample(square, 16);
    expect(r.length).toBe(32);
    expect(perimeter(r)).toBeCloseTo(4, 1);
  });
  it('smooths and simplifies', () => {
    expect(smooth(square, 2).length).toBe(square.length * 4);
    const noisy = [0, 0, 0.5, 0.001, 1, 0, 1, 1];
    expect(simplify(noisy, 0.01).length).toBeLessThan(noisy.length);
  });
  it('normalises into a box centred on the origin', () => {
    const n = normalize([10, 10, 30, 10, 30, 20], 2);
    expect(Math.max(...n.filter((_, i) => i % 2 === 0))).toBeCloseTo(1);
  });
  it('tests points and distances', () => {
    expect(pointInPolygon(0.5, 0.5, square)).toBe(true);
    expect(pointInPolygon(1.5, 0.5, square)).toBe(false);
    expect(distanceToOutline(0.5, 0.5, square)).toBeCloseTo(0.5);
  });
});

describe('delaunay', () => {
  it('triangulates a grid with positive-area triangles', () => {
    const pts: number[] = [];
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) pts.push(x + (y % 2) * 0.3, y);
    const t = delaunay(pts);
    expect(t.length / 3).toBeGreaterThanOrEqual(25);
    for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [t[i]!, t[i + 1]!, t[i + 2]!];
      const area =
        (pts[b * 2]! - pts[a * 2]!) * (pts[c * 2 + 1]! - pts[a * 2 + 1]!) -
        (pts[c * 2]! - pts[a * 2]!) * (pts[b * 2 + 1]! - pts[a * 2 + 1]!);
      expect(area).toBeGreaterThan(0);
    }
  });
});

describe('primitives', () => {
  it('builds closed, finite solids', () => {
    for (const g of [
      roundedBox(0.2, 0.1, 0.1, 0.01),
      roundedCylinder({ radiusTop: 0.05, height: 0.1 }),
      extrudeOutline(star(5, 0.1, 0.05), { depth: 0.03 }),
      inflate(star(6, 1, 0.6)),
      inflate(
        normalize(
          smooth([0, 0, 30, -18, 70, -10, 95, 10, 110, 40, 90, 70, 55, 78, 20, 72, -5, 50, -15, 20], 3),
          0.3,
        ),
      ),
    ]) {
      expect(finite(g)).toBe(true);
      expect(isClosed(g)).toBe(true);
    }
  });

  it('extrudes with a hole', () => {
    const hole: number[] = [];
    for (let i = 0; i < 16; i++)
      hole.push(Math.cos((i / 16) * Math.PI * 2) * 0.02, Math.sin((i / 16) * Math.PI * 2) * 0.02);
    const g = extrudeOutline(star(5, 0.1, 0.05), { depth: 0.03, holes: [hole] });
    expect(isClosed(g)).toBe(true);
    g.computeBoundingBox();
    expect(g.boundingBox!.max.z - g.boundingBox!.min.z).toBeCloseTo(0.03, 3);
  });

  it('inflates a concave drawing without triangles outside it', () => {
    const c = star(5, 1, 0.4);
    const g = inflate(c, { back: 0 });
    const pos = g.getAttribute('position');
    const idx = g.index!.array;
    for (let t = 0; t < idx.length; t += 3) {
      const cx = (pos.getX(idx[t]!) + pos.getX(idx[t + 1]!) + pos.getX(idx[t + 2]!)) / 3;
      const cy = (pos.getY(idx[t]!) + pos.getY(idx[t + 1]!) + pos.getY(idx[t + 2]!)) / 3;
      expect(pointInPolygon(cx, cy, c)).toBe(true);
    }
    g.computeBoundingBox();
    expect(g.boundingBox!.max.z).toBeGreaterThan(0.1);
  });

  it('makes lathe, tube and paper shapes', () => {
    expect(finite(lathe([0, 0, 1, 0, 1, 1, 0, 1]))).toBe(true);
    expect(finite(tube([0, 0, 0, 0, 1, 0, 1, 1, 0], { radius: 0.05 }))).toBe(true);
    const p = paperCut(star(5, 0.1, 0.05), { curl: 0.3 });
    expect(p.groups.length).toBeGreaterThanOrEqual(2);
  });

  it('projects box and cylinder UVs', () => {
    const g = boxUV(roundedBox(0.5, 0.5, 0.5, 0.01), 0.25);
    expect(Math.max(...Array.from(g.getAttribute('uv').array))).toBeCloseTo(1, 1);
    const c = cylinderUV(roundedCylinder({ radiusTop: 0.1, height: 0.2 }), 0.2);
    expect(c.getAttribute('uv').count).toBe(c.getAttribute('position').count);
  });
});

describe('carve (manifold-3d)', () => {
  it('cuts a door into a wall and keeps it closed', async () => {
    const wall = roundedBox(0.3, 0.2, 0.05, 0.005);
    const door = roundedBox(0.06, 0.12, 0.2, 0.004);
    door.translate(0, -0.05, 0);
    const g = await carve(wall, door);
    expect(finite(g)).toBe(true);
    expect(isClosed(g)).toBe(true);
    expect(g.getAttribute('uv')).toBeTruthy();
    g.computeBoundingBox();
    expect(g.boundingBox!.max.x).toBeCloseTo(0.15, 3);
  });
});
