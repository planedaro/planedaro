/**
 * Placing things on a sphere: a surface frame whose y axis points away from the centre,
 * so every object stands upright on the planet wherever it is put.
 */
import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';

const UP = new Vector3(0, 1, 0);

/**
 * Surface position from recipe coordinates: `lon` 0..1 around the equator, `lat` 0..1 from
 * south pole (0) to north pole (1), 0.5 = equator.
 */
export function surfacePoint(lon: number, lat: number, radius: number, target = new Vector3()): Vector3 {
  const phi = lon * Math.PI * 2;
  const theta = (lat - 0.5) * Math.PI;
  return target
    .set(Math.cos(theta) * Math.sin(phi), Math.sin(theta), Math.cos(theta) * Math.cos(phi))
    .multiplyScalar(radius);
}

/**
 * Matrix that stands an object on the surface: y along the normal, turned by `rot` turns
 * around it, lifted by `lift` (negative sinks it in, which hides seams on curved ground).
 */
export function surfaceMatrix(
  lon: number,
  lat: number,
  radius: number,
  rot = 0,
  lift = 0,
  scale = 1,
): Matrix4 {
  const n = surfacePoint(lon, lat, 1);
  const q = new Quaternion().setFromUnitVectors(UP, n);
  if (rot) q.multiply(new Quaternion().setFromAxisAngle(UP, rot * Math.PI * 2));
  const p = n.clone().multiplyScalar(radius + lift);
  return new Matrix4().compose(p, q, new Vector3(scale, scale, scale));
}

/** Applies a surface matrix to an object (replaces its position, rotation and scale). */
export function placeOnSurface(
  o: Object3D,
  lon: number,
  lat: number,
  radius: number,
  rot = 0,
  lift = 0,
  scale = 1,
): Object3D {
  surfaceMatrix(lon, lat, radius, rot, lift, scale).decompose(o.position, o.quaternion, o.scale);
  return o;
}

/**
 * How far an object of footprint `halfWidth` must sink so its flat base does not float at
 * its edges on a sphere of `radius`.
 */
export function sinkFor(halfWidth: number, radius: number): number {
  return -(radius - Math.sqrt(Math.max(0, radius * radius - halfWidth * halfWidth)));
}
