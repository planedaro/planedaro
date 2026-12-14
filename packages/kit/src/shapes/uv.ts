import { BufferAttribute, type BufferGeometry } from 'three';

/**
 * Box (triplanar-style) UV projection: each vertex takes the plane its normal faces most.
 * Gives every object the same texel density, so a brick is the same size on a wall and a
 * chimney. `scale` = world units per texture repeat.
 */
export function boxUV(g: BufferGeometry, scale = 0.25): BufferGeometry {
  const p = g.getAttribute('position') as BufferAttribute;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const n = g.getAttribute('normal') as BufferAttribute;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    let u: number;
    let v: number;
    if (ax >= ay && ax >= az) [u, v] = [p.getZ(i) * Math.sign(n.getX(i) || 1), p.getY(i)];
    else if (ay >= az) [u, v] = [p.getX(i), p.getZ(i) * Math.sign(n.getY(i) || 1)];
    else [u, v] = [p.getX(i) * Math.sign(n.getZ(i) || 1), p.getY(i)];
    uv[i * 2] = u / scale;
    uv[i * 2 + 1] = v / scale;
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  return g;
}

/**
 * Cylindrical UVs around the y axis, for tanks, towers and pipes standing upright. The
 * number of texture repeats around is rounded to a whole number, so a texture that wraps
 * left to right (every hull painter) has no seam. `scale` = world units per repeat.
 */
export function cylinderUV(g: BufferGeometry, scale = 0.25): BufferGeometry {
  const p = g.getAttribute('position') as BufferAttribute;
  let rMax = 0;
  for (let i = 0; i < p.count; i++) rMax = Math.max(rMax, Math.hypot(p.getX(i), p.getZ(i)));
  const around = Math.max(1, Math.round((Math.PI * 2 * rMax) / scale));
  const uv = new Float32Array(p.count * 2);
  const old = g.getAttribute('uv') as BufferAttribute | undefined;
  for (let i = 0; i < p.count; i++) {
    let u = Math.atan2(p.getX(i), p.getZ(i)) / (Math.PI * 2) + 0.5;
    // Keep the seam column on the right side of the seam (lathe vertices carry u = 0 and 1).
    if (old && old.getX(i) > 0.99 && u < 0.01) u = 1;
    uv[i * 2] = u * around;
    uv[i * 2 + 1] = p.getY(i) / scale;
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  return g;
}
