/**
 * Tree: a bent trunk with a round, conical or clustered crown of lumpy leaf balls, optionally
 * in a riveted brass planter. The style's form can make the crown folded facets, crystal
 * shards, wool pompoms or clipped topiary instead of leaves.
 * Local space: y up.
 */
import {
  BufferAttribute,
  CircleGeometry,
  ConeGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  SphereGeometry,
  Vector3,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, makeNoise3 } from '../core/noise';
import { boxUV, tube } from '../shapes/index';
import { circle, cyl, mark, rivetStep, spun, type FamilyBuilder, type FamilyContext } from './parts';

/**
 * A lumpy ball of leaves, width `size`: one closed surface, so no face is hidden inside
 * another (crossed flat blobs hid about half of their triangles inside each other).
 */
export function lump(c: FamilyContext, size: number, detail: number, amount = 0.22): Mesh {
  const noise = makeNoise3(Math.floor(c.rng.next() * 2 ** 31));
  const g = mergeVertices(new IcosahedronGeometry(size / 2, detail));
  const pos = g.getAttribute('position') as BufferAttribute;
  const v = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = v.clone().normalize();
    const k = 1 + amount * fbm(noise, n.x * 2.2, n.y * 2.2, n.z * 2.2, 3);
    v.multiplyScalar(k);
    // Flatter underneath, so it sits on its trunk.
    if (v.y < -size * 0.2) v.y = -size * 0.2 + (v.y + size * 0.2) * 0.45;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return new Mesh(boxUV(g, 0.15), c.mats.foliage);
}

/** Builds one tree from its checked params and colours (a family builder). */
export const buildTree: FamilyBuilder = (p, c) => {
  const g = new Group();
  const h = p.height as number;
  const bend = p.bend as number;
  const cs = 0.07 * (p.crownSize as number);
  const heading = c.rng.next() * Math.PI * 2;
  const dx = Math.cos(heading);
  const dz = Math.sin(heading);
  const lean = bend * 0.022;
  const trunkPts = [0, -0.004, 0, dx * lean * 0.3, h * 0.5, dz * lean * 0.3, dx * lean, h, dz * lean];
  g.add(new Mesh(tube(trunkPts, { radius: 0.005, radialSegments: 7, segments: 10 }), c.mats.wood));
  const flare = spun(c.mats.wood, [0.005, 0.016, 0.009, 0.002, 0.011, -0.002], 7);
  g.add(flare);
  const top = new Vector3(dx * lean, h, dz * lean);

  const crown = c.style.form.crown;
  if (crown !== 'lump') g.add(styledCrown(c, crown, p.crown as string, top, cs));
  else if (p.crown === 'round') {
    const b = lump(c, cs * 1.05, 3);
    b.rotation.y = c.rng.next() * Math.PI * 2;
    b.position.copy(top).add(new Vector3(0, cs * 0.3, 0));
    g.add(b);
  } else if (p.crown === 'cone') {
    for (let i = 0; i < 3; i++) {
      const r = cs * 0.5 * (1 - i * 0.24);
      const tier = spun(c.mats.foliage, [0, cs * 0.55, r, 0, r * 0.6, -0.006], 12);
      tier.position.copy(top).add(new Vector3(0, -cs * 0.12 + i * cs * 0.3, 0));
      tier.rotation.y = c.rng.next() * Math.PI;
      g.add(tier);
    }
  } else {
    for (let i = 0; i < 4; i++) {
      const b = lump(c, cs * 0.62, 2);
      const a = (i / 4) * Math.PI * 2 + c.rng.next() * 0.6;
      b.rotation.y = c.rng.next() * Math.PI;
      const off =
        i === 3
          ? new Vector3(0, cs * 0.42, 0)
          : new Vector3(Math.cos(a) * cs * 0.24, cs * 0.12, Math.sin(a) * cs * 0.24);
      b.position.copy(top).add(off);
      g.add(b);
    }
  }

  if (p.planter) {
    const { trim, stone } = c.mats;
    // Open at the top and closed by a flat disc of soil: a solid lid under the soil would be
    // hidden, and so would the soil's own underside.
    g.add(
      cyl(
        trim,
        {
          radiusTop: 0.017,
          radiusBottom: 0.014,
          height: 0.016,
          radial: 20,
          bevel: 0.002,
          openTop: true,
          openBottom: true,
        },
        0,
        0.008,
        0,
      ),
    );
    const soil = new Mesh(new CircleGeometry(0.015, 20), stone);
    soil.rotation.x = -Math.PI / 2;
    soil.position.y = 0.016;
    g.add(soil);
    mark(
      g,
      'rivet',
      circle(0.0165, 0.011, Math.max(8, Math.round((Math.PI * 2 * 0.0165) / rivetStep(c.style)))),
    );
  }
  return g;
};

/**
 * A crown in a style's own shape, in the same space as the leaf crowns (so it stays inside the
 * same footprint): facets, shards, pompoms or topiary, round, cone or cluster.
 */
export function styledCrown(c: FamilyContext, kind: string, shape: string, top: Vector3, cs: number): Group {
  const g = new Group();
  const mat = c.mats.foliage;
  const at = (m: Mesh, x: number, y: number, z: number) => {
    m.position.copy(top).add(new Vector3(x, y, z));
    m.rotation.y = c.rng.next() * Math.PI;
    g.add(m);
    return m;
  };
  if (kind === 'shard') {
    // Hexagonal crystal points leaning out from the trunk top.
    const n = shape === 'cluster' ? 5 : 3;
    for (let i = 0; i < n; i++) {
      const h = cs * (shape === 'cone' ? 1.1 : 0.8) * (i === 0 ? 1 : 0.7);
      const m = at(new Mesh(new ConeGeometry(cs * 0.16, h, 6), mat), 0, h * 0.4, 0);
      if (i > 0) {
        const a = (i / (n - 1)) * Math.PI * 2;
        m.rotation.set(Math.sin(a) * 0.45, 0, Math.cos(a) * 0.45);
      }
    }
    return g;
  }
  if (kind === 'facet') {
    // Folded paper: low, flat-faced shapes.
    if (shape === 'cone')
      for (let i = 0; i < 2; i++)
        at(new Mesh(new ConeGeometry(cs * (0.46 - i * 0.12), cs * 0.6, 6), mat), 0, cs * (0.12 + i * 0.3), 0);
    else if (shape === 'cluster')
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        at(
          new Mesh(new IcosahedronGeometry(cs * 0.3, 0), mat),
          Math.cos(a) * cs * 0.2,
          cs * 0.25,
          Math.sin(a) * cs * 0.2,
        );
      }
    else at(new Mesh(new IcosahedronGeometry(cs * 0.5, 0), mat), 0, cs * 0.3, 0);
    return g;
  }
  if (kind === 'topiary') {
    // Clipped: smooth balls and cones, stacked.
    if (shape === 'cone') at(new Mesh(new ConeGeometry(cs * 0.4, cs * 1.1, 16), mat), 0, cs * 0.45, 0);
    else if (shape === 'cluster')
      for (let i = 0; i < 3; i++)
        at(new Mesh(new SphereGeometry(cs * (0.3 - i * 0.07), 14, 8), mat), 0, cs * (0.15 + i * 0.36), 0);
    else at(new Mesh(new SphereGeometry(cs * 0.48, 16, 10), mat), 0, cs * 0.3, 0);
    return g;
  }
  // Pompom: wool balls, fuller and smoother than leaves.
  if (shape === 'cluster')
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const b = lump(c, cs * 0.6, 2, 0.08);
      b.position.copy(top).add(new Vector3(Math.cos(a) * cs * 0.2, cs * 0.25, Math.sin(a) * cs * 0.2));
      g.add(b);
    }
  else if (shape === 'cone') {
    // One tall wool ball: a cone crown has the smallest triangle allowance of the three.
    const b = lump(c, cs * 0.8, 1, 0.08);
    b.position.copy(top).add(new Vector3(0, cs * 0.35, 0));
    b.scale.set(0.85, 1.45, 0.85);
    g.add(b);
  } else {
    const b = lump(c, cs, 2, 0.08);
    b.position.copy(top).add(new Vector3(0, cs * 0.3, 0));
    g.add(b);
  }
  return g;
}
