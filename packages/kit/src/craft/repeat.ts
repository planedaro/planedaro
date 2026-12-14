/**
 * Small repeats: the rivets, stitches, tiles and window rows that make an object read as made
 * by someone. Repeats are instanced (one draw call per kind), never separate meshes.
 */
import {
  BufferGeometry,
  Color,
  InstancedMesh,
  Matrix4,
  Object3D,
  Quaternion,
  Vector3,
  type Material,
} from 'three';
import type { Rng } from '../core/rng';

/** Points every `spacing` along a polyline [x0, y0, z0, …], with the direction at each. */
export function alongPath(
  points: readonly number[],
  spacing: number,
  offset = 0,
): { p: Vector3; dir: Vector3 }[] {
  const out: { p: Vector3; dir: Vector3 }[] = [];
  let carry = offset;
  for (let i = 0; i + 5 < points.length; i += 3) {
    const a = new Vector3(points[i], points[i + 1], points[i + 2]);
    const b = new Vector3(points[i + 3], points[i + 4], points[i + 5]);
    const seg = a.distanceTo(b);
    const dir = b.clone().sub(a).normalize();
    let d = carry;
    while (d <= seg) {
      out.push({ p: a.clone().addScaledVector(dir, d), dir: dir.clone() });
      d += spacing;
    }
    carry = d - seg;
  }
  return out;
}

/** Options of `instances()`: scale and turn variation, seed. */
export interface InstanceOptions {
  /** Random scale variation, e.g. 0.1 = ±10 %. */
  scaleJitter?: number;
  /** Random turn around the local y axis, in turns. */
  turnJitter?: number;
  /** Per-instance colour variation around white (multiplies the material colour). */
  colorJitter?: number;
  rng?: Rng;
  /** Normal to orient instances along (local y → normal). Default: keep upright. */
  normal?: Vector3;
}

/** One InstancedMesh for many copies of the same small part. */
export function instances(
  geometry: BufferGeometry,
  material: Material,
  positions: Vector3[],
  o: InstanceOptions = {},
): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, Math.max(1, positions.length));
  mesh.count = positions.length;
  const m = new Matrix4();
  const q = new Quaternion();
  const s = new Vector3();
  const up = new Vector3(0, 1, 0);
  const base = o.normal
    ? new Quaternion().setFromUnitVectors(up, o.normal.clone().normalize())
    : new Quaternion();
  const c = new Color();
  positions.forEach((p, i) => {
    const r = o.rng;
    const k = 1 + (r ? (r.next() - 0.5) * 2 * (o.scaleJitter ?? 0) : 0);
    q.copy(base);
    if (r && o.turnJitter)
      q.multiply(new Quaternion().setFromAxisAngle(up, (r.next() - 0.5) * 2 * o.turnJitter * Math.PI * 2));
    m.compose(p, q, s.set(k, k, k));
    mesh.setMatrixAt(i, m);
    if (o.colorJitter && r) mesh.setColorAt(i, c.setScalar(1 - r.next() * o.colorJitter));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Rivets along a path on a face whose outward normal is `normal`. */
export function rivetRow(
  geometry: BufferGeometry,
  material: Material,
  points: readonly number[],
  spacing: number,
  normal: Vector3,
  rng?: Rng,
): InstancedMesh {
  const at = alongPath(points, spacing, spacing / 2).map((x) => x.p);
  return instances(geometry, material, at, { normal, rng, scaleJitter: 0.08, colorJitter: 0.15 });
}

/** Options of `windowRow()`: how many windows, their size and gap, and frames. */
export interface WindowRowOptions {
  count: number;
  /** Window size and gap between windows. */
  width: number;
  height: number;
  gap: number;
  /** Frame thickness (default 0.004). */
  frame?: number;
  /** Fraction of windows lit at night (default 0.7). */
  lit?: number;
  rng?: Rng;
}

/**
 * A row of windows centred on the origin in the xy plane, facing +z. Returns the frame
 * positions and the glass panes split into lit and dark ones, so lit panes can use a glow
 * material at night.
 */
export function windowRow(o: WindowRowOptions): { centers: Vector3[]; lit: Vector3[]; dark: Vector3[] } {
  const total = o.count * o.width + (o.count - 1) * o.gap;
  const centers: Vector3[] = [];
  const lit: Vector3[] = [];
  const dark: Vector3[] = [];
  for (let i = 0; i < o.count; i++) {
    const p = new Vector3(-total / 2 + o.width / 2 + i * (o.width + o.gap), 0, 0);
    centers.push(p);
    ((o.rng ? o.rng.next() : 0) < (o.lit ?? 0.7) ? lit : dark).push(p);
  }
  return { centers, lit, dark };
}

/** Moves every child's matrix into a common parent space and returns the parent. */
export function group(...children: Object3D[]): Object3D {
  const g = new Object3D();
  for (const c of children) g.add(c);
  return g;
}
