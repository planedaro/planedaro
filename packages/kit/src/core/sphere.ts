/**
 * Small sphere maths (core, mixer, edit), without three.js: recipe coordinates (lon, lat in 0..1)
 * to unit vectors and back, great-circle distances and paths. Matches `surfacePoint` in
 * `craft/place.ts`: lon 0 faces +z, lat 0 is the south pole, 0.5 the equator.
 */

import { dsin, dcos, dasin, dacos, datan2, dhypot } from './dmath';
export type Vec3 = [number, number, number];

/** Surface position (lon, lat in 0..1) → unit vector, with exact maths. */
export function toVec(lon: number, lat: number): Vec3 {
  const phi = lon * Math.PI * 2;
  const theta = (lat - 0.5) * Math.PI;
  return [dcos(theta) * dsin(phi), dsin(theta), dcos(theta) * dcos(phi)];
}

/** Unit vector → surface position (lon, lat in 0..1), with exact maths. */
export function toLonLat(v: Vec3): [number, number] {
  const len = dhypot(v[0], v[1], v[2]) || 1;
  const y = Math.max(-1, Math.min(1, v[1] / len));
  const lat = dasin(y) / Math.PI + 0.5;
  let lon = datan2(v[0], v[2]) / (Math.PI * 2);
  if (lon < 0) lon += 1;
  return [lon, lat];
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec3): Vec3 => {
  const l = dhypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** Angle in radians between two unit vectors (great-circle distance on the unit sphere). */
export function angle(a: Vec3, b: Vec3): number {
  return dacos(Math.max(-1, Math.min(1, dot(a, b))));
}

/** The point at fraction `t` along the great circle from `a` to `b` (both unit vectors). */
export function slerp(a: Vec3, b: Vec3, t: number): Vec3 {
  const w = angle(a, b);
  if (w < 1e-9) return a;
  const s = dsin(w);
  const ka = dsin((1 - t) * w) / s;
  const kb = dsin(t * w) / s;
  return norm([a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb]);
}

/** The point `dist` radians away from `c` in direction `heading` (radians, 0 = towards the north pole). */
export function offset(c: Vec3, dist: number, heading: number): Vec3 {
  // Tangent basis at c: north (towards +y) and east.
  let east = cross([0, 1, 0], c);
  if (dhypot(east[0], east[1], east[2]) < 1e-9) east = [1, 0, 0];
  east = norm(east);
  const north = norm(cross(c, east));
  const t: Vec3 = [
    north[0] * dcos(heading) + east[0] * dsin(heading),
    north[1] * dcos(heading) + east[1] * dsin(heading),
    north[2] * dcos(heading) + east[2] * dsin(heading),
  ];
  return norm([
    c[0] * dcos(dist) + t[0] * dsin(dist),
    c[1] * dcos(dist) + t[1] * dsin(dist),
    c[2] * dcos(dist) + t[2] * dsin(dist),
  ]);
}

/** Moves from `a` towards `b` by `dist` radians along their great circle. */
export function towards(a: Vec3, b: Vec3, dist: number): Vec3 {
  const w = angle(a, b);
  if (w < 1e-9) return a;
  return slerp(a, b, Math.min(1, dist / w));
}

/**
 * Angle from `p` to the shortest great-circle arc between `s` and `e` (all unit vectors):
 * exact, not sampled, so nothing can slip between two sample points.
 */
export function arcDistance(p: Vec3, s: Vec3, e: Vec3): number {
  const n = cross(s, e);
  const len = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]);
  if (len < 1e-12) return Math.min(angle(p, s), angle(p, e));
  const u: Vec3 = [n[0] / len, n[1] / len, n[2] / len];
  const h = p[0] * u[0] + p[1] * u[1] + p[2] * u[2];
  const q: Vec3 = [p[0] - h * u[0], p[1] - h * u[1], p[2] - h * u[2]];
  const ql = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2]);
  if (ql > 1e-12) {
    const c: Vec3 = [q[0] / ql, q[1] / ql, q[2] / ql];
    const inside = (v: Vec3) => v[0] * u[0] + v[1] * u[1] + v[2] * u[2] >= 0;
    // The foot of p on the circle lies on the arc when it is between s and e.
    if (inside(cross(s, c)) && inside(cross(c, e))) return angle(p, c);
  }
  return Math.min(angle(p, s), angle(p, e));
}

/**
 * Tangent axes of an object standing at `n` with rotation 0, the same frame `surfaceMatrix` in
 * `craft/place.ts` builds (the shortest turn from +y to the normal, like three's
 * `Quaternion.setFromUnitVectors`): returns where the object's local +x and +z point.
 */
export function surfaceAxes(n: Vec3): { x: Vec3; z: Vec3 } {
  // q = normalise(cross(+y, n), 1 + n.y) = normalise(n.z, 0, -n.x, 1 + n.y)
  const w0 = 1 + n[1];
  if (w0 < 1e-9) return { x: [-1, 0, 0], z: [0, 0, 1] }; // south pole: three turns half around z
  const ql = dhypot(n[2], n[0], w0);
  const qx = n[2] / ql;
  const qz = -n[0] / ql;
  const qw = w0 / ql;
  // Rotate a vector by the quaternion (qx, 0, qz, qw).
  const rot = (v: Vec3): Vec3 => {
    const tx = 2 * (0 * v[2] - qz * v[1]);
    const ty = 2 * (qz * v[0] - qx * v[2]);
    const tz = 2 * (qx * v[1] - 0 * v[0]);
    return [
      v[0] + qw * tx + (0 * tz - qz * ty),
      v[1] + qw * ty + (qz * tx - qx * tz),
      v[2] + qw * tz + (qx * ty - 0 * tx),
    ];
  };
  return { x: rot([1, 0, 0]), z: rot([0, 0, 1]) };
}

/** Where an object at `n` turned by `rot` turns faces (its local +z), as a unit tangent. */
export function facingOf(n: Vec3, rot: number): Vec3 {
  const { x, z } = surfaceAxes(n);
  const t = rot * Math.PI * 2;
  const s = dsin(t);
  const c = dcos(t);
  // Turning by t around the normal maps +z to (sin t, 0, cos t) in the local frame.
  return norm([x[0] * s + z[0] * c, x[1] * s + z[1] * c, x[2] * s + z[2] * c]);
}

/** The rotation (turns, 0..1) that makes an object at `n` face the point `target`. */
export function rotTowards(n: Vec3, target: Vec3): number {
  const { x, z } = surfaceAxes(n);
  const d: Vec3 = [target[0] - n[0], target[1] - n[1], target[2] - n[2]];
  let r = datan2(dot(d, x), dot(d, z)) / (Math.PI * 2);
  if (r < 0) r += 1;
  return r;
}
