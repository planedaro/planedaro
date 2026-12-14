/**
 * Potted plant: a turned pot with a rim, soil and a lumpy plant (round, tall or flowering).
 * Small: it sits in slots (a porch, the top of a crate). Local space: y up.
 */
import { BufferAttribute, CircleGeometry, Group, IcosahedronGeometry, Mesh, Vector3 } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, makeNoise3 } from '../core/noise';
import { boxUV } from '../shapes/index';
import { radialOf, spun, type FamilyBuilder } from './parts';

/** Builds one pot from its checked params and colours (a family builder). */
export const buildPot: FamilyBuilder = (p, c) => {
  const g = new Group();
  const r = p.size as number;
  const h = r * 1.15;
  const { stone, trim, foliage } = c.mats;
  // Profile top to bottom: rim lip, body tapering to a narrower foot. Open at the top: the soil
  // closes it, so no lid is hidden underneath.
  g.add(spun(stone, [r * 0.86, h, r, h, r, h * 0.86, r * 0.74, 0.0015, r * 0.7, 0, 0, 0], radialOf(c, 18)));
  const soil = new Mesh(new CircleGeometry(r * 0.86, radialOf(c, 18)), stone);
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = h * 0.94;
  g.add(soil);

  const noise = makeNoise3(Math.floor(c.rng.next() * 2 ** 31));
  const tall = p.plant === 'tall';
  const geo = mergeVertices(new IcosahedronGeometry(r * 1.05, 2));
  const pos = geo.getAttribute('position') as BufferAttribute;
  const v = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = v.clone().normalize();
    v.multiplyScalar(1 + 0.18 * fbm(noise, n.x * 2.4, n.y * 2.4, n.z * 2.4, 3));
    if (tall) v.y *= 1.7;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const plant = new Mesh(boxUV(geo, 0.12), foliage);
  plant.position.y = h * 0.94 + r * (tall ? 1.4 : 0.8);
  g.add(plant);
  if (p.plant === 'flower') {
    // A few blooms in the trim colour, on the side facing out.
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + c.rng.next();
      const bloom = new Mesh(new IcosahedronGeometry(r * 0.26, 0), trim);
      bloom.position.set(Math.cos(a) * r * 0.7, plant.position.y + r * 0.45, Math.sin(a) * r * 0.7);
      g.add(bloom);
    }
  }
  return g;
};
