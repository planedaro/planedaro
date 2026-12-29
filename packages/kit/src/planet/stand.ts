/**
 * Standing things on a planet's ground (0.4). On the plain ball this is exactly the older
 * `placeOnSurface` with `sinkFor`; on a planet with a form or terrain the object stands square to
 * the smooth form at the height of the land under it, and sinks just enough that no edge of its
 * base floats.
 */
import {
  Matrix4,
  Quaternion,
  Sphere,
  Vector3,
  type BufferGeometry,
  type Mesh,
  type Object3D,
  type Ray,
} from 'three';
import { placeOnSurface, sinkFor, surfaceMatrix } from '../craft/place';
import { accessoryPlaces } from '../core/catalog';
import { toVec, type Vec3 } from '../core/sphere';
import { HULL_RADIUS } from '../mixer/units';
import type { Surface } from '../mixer/surface';

const UP = new Vector3(0, 1, 0);
/** Points of the ring under an object's edge that are looked at. */
const RING = 16;
/** Deepest an object sinks on a slope (planet units); beyond it the pad under it does the work. */
const DEEPEST = 0.03;

/** How far (≤ 0) an object with a round base of radius `half` must sink at `v` so no edge floats. */
export function sinkOn(s: Surface, v: Vec3, half: number): number {
  if (s.round) return sinkFor(half, HULL_RADIUS);
  const p = s.point(v);
  const up = s.up(v);
  const side = new Vector3(...up).cross(Math.abs(up[1]) < 0.9 ? UP : new Vector3(1, 0, 0)).normalize();
  const other = new Vector3(...up).cross(side);
  let low = 0;
  for (let i = 0; i < RING; i++) {
    const a = (i / RING) * Math.PI * 2;
    const x = Math.cos(a) * half;
    const y = Math.sin(a) * half;
    const q: Vec3 = [
      p[0] + side.x * x + other.x * y,
      p[1] + side.y * x + other.y * y,
      p[2] + side.z * x + other.z * y,
    ];
    const l = Math.hypot(...q);
    const d: Vec3 = [q[0] / l, q[1] / l, q[2] / l];
    const g = s.radius(d);
    low = Math.min(low, (d[0] * g - p[0]) * up[0] + (d[1] * g - p[1]) * up[1] + (d[2] * g - p[2]) * up[2]);
  }
  return Math.max(-DEEPEST, low);
}

/** Stands an object at recipe position `at`, turned by `rot` turns, `half` wide at its base (scaled). */
export function standOn(
  o: Object3D,
  s: Surface,
  at: readonly [number, number],
  rot: number,
  half: number,
  scale: number,
): Object3D {
  if (s.round)
    return placeOnSurface(o, at[0], at[1], HULL_RADIUS, rot, sinkFor(half, HULL_RADIUS) - 0.002, scale);
  const v = toVec(at[0], at[1]);
  o.position.set(...s.point(v, sinkOn(s, v, half) - 0.002));
  turnTo(o.quaternion, s.up(v), rot);
  o.scale.setScalar(scale);
  return o;
}

/** The turn that points an object's y axis along `up`, after `rot` turns about it. */
export function turnTo(q: Quaternion, up: Vec3, rot = 0): Quaternion {
  q.setFromUnitVectors(UP, new Vector3(...up));
  if (rot) q.multiply(new Quaternion().setFromAxisAngle(UP, rot * Math.PI * 2));
  return q;
}

/** Frame on the ground at recipe position `at` (y up), turned by `rot` turns and lifted by `lift`. */
export function groundFrame(s: Surface, at: readonly [number, number], rot = 0, lift = 0): Matrix4 {
  if (s.round) return surfaceMatrix(at[0], at[1], HULL_RADIUS, rot, lift, 1);
  const v = toVec(at[0], at[1]);
  // Tools lie on the water, not on the sea bed.
  const over = s.top(v) - s.radius(v);
  return new Matrix4().compose(
    new Vector3(...s.point(v, over + lift)),
    turnTo(new Quaternion(), s.up(v), rot),
    new Vector3(1, 1, 1),
  );
}

/** Where a ray in the planet's own space meets the ground (or the sea), or null. */
export function groundHit(ray: Ray, s: Surface): Vector3 | null {
  if (s.round) return ray.intersectSphere(new Sphere(new Vector3(), HULL_RADIUS), new Vector3());
  const { origin: o, direction: d } = ray;
  const hit = s.hit([o.x, o.y, o.z], [d.x, d.y, d.z]);
  return hit ? new Vector3(...hit) : null;
}

/**
 * Fits something the planet wears (built for the plain ball) to the body it sits on, and returns how
 * much further it reaches. A hat keeps its own shape and moves to the crown; what lies round the
 * body (a band, a scarf, glasses) follows it point by point, so it neither floats nor cuts in.
 */
export function fitAccessory(o: Object3D, kind: string, s: Surface): number {
  if (s.round) return 1;
  const grow = (x: number, y: number, z: number) => {
    const l = Math.hypot(x, y, z) || 1;
    return (s.form([x / l, y / l, z / l]) + s.shore) / HULL_RADIUS;
  };
  const places = accessoryPlaces(kind);
  if (places.length === 1 && places[0] === 'head') {
    // It rests on a ring round the pole, not on the pole itself.
    let ring = 0;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ring += grow(Math.sin(a) * 0.4, 0.917, Math.cos(a) * 0.4) / 12;
    }
    const k = Math.min(ring, grow(0, 1, 0));
    o.scale.multiplyScalar(k);
    return k;
  }
  let most = 1;
  const p = new Vector3();
  const inverse = new Matrix4();
  const warp = (at: Vector3, m: Matrix4) => {
    at.applyMatrix4(m);
    const k = grow(at.x, at.y, at.z);
    most = Math.max(most, k);
    return at.multiplyScalar(k).applyMatrix4(inverse);
  };
  const done = new Set<BufferGeometry>();
  o.updateMatrixWorld(true);
  o.traverse((x) => {
    inverse.copy(x.matrixWorld).invert();
    const mark = x.userData.mark as { points: Vector3[] } | undefined;
    if (mark) for (const q of mark.points) warp(q, x.matrixWorld);
    const mesh = x as Mesh;
    if (!mesh.isMesh) return;
    // Two parts may share one geometry (a pair of ear cups): each gets its own.
    if (done.has(mesh.geometry)) mesh.geometry = mesh.geometry.clone();
    done.add(mesh.geometry);
    const pos = mesh.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      warp(p.fromBufferAttribute(pos, i), x.matrixWorld);
      pos.setXYZ(i, p.x, p.y, p.z);
    }
    pos.needsUpdate = true;
    mesh.geometry.computeBoundingSphere();
  });
  return most;
}
