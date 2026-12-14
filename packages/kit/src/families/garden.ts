/**
 * Garden families: bush, flower and rock. Bushes follow the style's crown shape like trees do
 * (leaves, facets, shards, pompoms, topiary); flowers are small and sit in slots (a sill, a
 * desk); rocks are lumpy stones with an optional cap of moss. Local space: y up, front +z.
 */
import { BufferAttribute, Group, IcosahedronGeometry, Mesh, Vector3 } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, makeNoise3 } from '../core/noise';
import { boxUV } from '../shapes/index';
import { cyl, spun, type FamilyBuilder, type FamilyContext } from './parts';
import { lump, styledCrown } from './tree';

/** Builds one bush from its checked params and colours (a family builder). */
export const buildBush: FamilyBuilder = (p, c) => {
  const g = new Group();
  const s = p.size as number;
  const shape = p.shape as string;
  const crown = c.style.form.crown;
  if (crown !== 'lump') {
    // The style's own crown, low on the ground; a hedge is the same crown drawn out sideways.
    const k = styledCrown(c, crown, shape === 'round' ? 'round' : 'cluster', new Vector3(0, s * 0.22, 0), s);
    if (shape === 'hedge') k.scale.set(1.5, 0.85, 0.85);
    g.add(k);
  } else if (shape === 'round') {
    const b = lump(c, s, 2);
    b.position.y = s * 0.37;
    g.add(b);
  } else if (shape === 'wide') {
    for (const [x, z, k] of [
      [-0.3, 0.05, 0.72],
      [0.3, -0.04, 0.68],
      [0, 0, 0.8],
    ] as const) {
      const b = lump(c, s * k, 2);
      b.position.set(x * s, s * k * 0.37, z * s);
      b.rotation.y = c.rng.next() * Math.PI;
      g.add(b);
    }
  } else {
    // Hedge: one long clipped lump.
    const b = lump(c, s, 2, 0.12);
    b.scale.set(1.55, 0.85, 0.85);
    b.position.y = s * 0.32;
    g.add(b);
  }
  if (p.berries) {
    // A few berries on the side facing out, in the accent (trim) colour.
    for (let i = 0; i < 5; i++) {
      const a = -0.9 + i * 0.45 + c.rng.next() * 0.2;
      const berry = new Mesh(new IcosahedronGeometry(s * 0.06, 0), c.mats.trim);
      berry.position.set(Math.sin(a) * s * 0.4, s * (0.4 + 0.12 * Math.cos(i * 1.7)), Math.cos(a) * s * 0.4);
      g.add(berry);
    }
  }
  return g;
};

/** One flower head on its stem, at (x, z), `h` tall. */
function bloom(c: FamilyContext, kind: string, x: number, z: number, h: number, k: number): Group {
  const g = new Group();
  const { foliage, wallAlt, trim, roof, wood } = c.mats;
  g.add(cyl(foliage, { radiusTop: 0.0006 * k, radiusBottom: 0.0009 * k, height: h, radial: 5 }, x, h / 2, z));
  // One leaf halfway up, a flattened lump.
  const leaf = new Mesh(new IcosahedronGeometry(0.0026 * k, 0), foliage);
  leaf.scale.set(1, 0.35, 0.55);
  leaf.position.set(x + 0.0022 * k, h * 0.4, z);
  leaf.rotation.z = -0.5;
  g.add(leaf);
  if (kind === 'tulip') {
    // A closed cup.
    const cup = spun(roof, [0.0001, 0.0062 * k, 0.0032 * k, 0.0052 * k, 0.003 * k, 0.0015 * k, 0, 0], 7);
    cup.position.set(x, h, z);
    g.add(cup);
  } else {
    const big = kind === 'sunflower';
    const petals = big ? 9 : 7;
    const pr = (big ? 0.0048 : 0.0036) * k;
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2;
      const pt = new Mesh(new IcosahedronGeometry(pr * 0.5, 0), big ? trim : wallAlt);
      pt.scale.set(1, 0.3, 0.45);
      pt.rotation.y = -a;
      // Faces the viewer a little: heads tip forward.
      pt.position.set(x + Math.cos(a) * pr * 0.75, h + Math.sin(a) * pr * 0.25, z + Math.sin(a) * pr * 0.55);
      g.add(pt);
    }
    const centre = new Mesh(new IcosahedronGeometry((big ? 0.0024 : 0.0013) * k, 1), big ? wood : trim);
    centre.scale.y = 0.6;
    centre.position.set(x, h + 0.0006 * k, z);
    g.add(centre);
  }
  return g;
}

/** Builds one flower from its checked params and colours (a family builder). */
export const buildFlower: FamilyBuilder = (p, c) => {
  const g = new Group();
  const k = p.size as number;
  const n = p.stems as number;
  const kind = p.kind as string;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.6;
    const r = n === 1 ? 0 : 0.0042 * k;
    const h = (kind === 'sunflower' ? 0.022 : 0.018) * k * (1 - 0.14 * i);
    g.add(bloom(c, kind, Math.cos(a) * r, Math.sin(a) * r, h, k));
  }
  return g;
};

/** Builds one rock from its checked params and colours (a family builder). */
export const buildRock: FamilyBuilder = (p, c) => {
  const g = new Group();
  const s = p.size as number;
  const flat = p.flat as number;
  const count = p.count as number;
  const noise = makeNoise3(Math.floor(c.rng.next() * 2 ** 31));
  const stone = (size: number, x: number, z: number) => {
    const r0 = size / 2;
    const geo = mergeVertices(new IcosahedronGeometry(r0, 1));
    const pos = geo.getAttribute('position') as BufferAttribute;
    const v = new Vector3();
    const o = c.rng.next() * 10;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const nn = v.clone().normalize();
      v.multiplyScalar(1 + 0.28 * fbm(noise, nn.x * 1.8 + o, nn.y * 1.8, nn.z * 1.8, 3));
      v.y *= flat;
      // A flat underside that rests on the ground.
      if (v.y < -0.2 * r0 * flat) v.y = -0.2 * r0 * flat;
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const m = new Mesh(boxUV(geo, 0.12), c.mats.stone);
    m.position.set(x, 0.2 * r0 * flat, z);
    m.rotation.y = c.rng.next() * Math.PI * 2;
    g.add(m);
    return m;
  };
  stone(s, 0, 0);
  const side = c.rng.next() * Math.PI * 2;
  for (let i = 1; i < count; i++) {
    const a = side + i * 2.1;
    stone(s * 0.45, Math.cos(a) * s * 0.62, Math.sin(a) * s * 0.62);
  }
  if (p.moss) {
    const m = lump(c, s * 0.62, 1, 0.12);
    // Only the upper half of the moss shows above the stone: the lower half is left out.
    const geo = m.geometry;
    const pos = geo.getAttribute('position');
    const idx = geo.index!;
    const keep: number[] = [];
    for (let i = 0; i < idx.count; i += 3) {
      const t = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
      if (Math.max(...t.map((v) => pos.getY(v))) > 0) keep.push(...t);
    }
    geo.setIndex(keep);
    m.scale.set(1, 0.32, 1);
    m.position.y = s * 0.5 * flat * 0.92;
    g.add(m);
  }
  return g;
};
