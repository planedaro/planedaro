/**
 * Tree: a bent trunk with a round, conical or clustered crown of lumpy leaf balls, optionally
 * in a riveted brass planter.
 * Local space: y up.
 */
import { BufferAttribute, CircleGeometry, Group, IcosahedronGeometry, Mesh, Vector3 } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, makeNoise3 } from '../core/noise';
import { boxUV, tube } from '../shapes/index';
import { circle, cyl, mark, rivetStep, spun, type FamilyBuilder, type FamilyContext } from './parts';

/**
 * A lumpy ball of leaves, width `size`: one closed surface, so no face is hidden inside
 * another (crossed flat blobs hid about half of their triangles inside each other).
 */
function lump(c: FamilyContext, size: number, detail: number): Mesh {
  const noise = makeNoise3(Math.floor(c.rng.next() * 2 ** 31));
  const g = mergeVertices(new IcosahedronGeometry(size / 2, detail));
  const pos = g.getAttribute('position') as BufferAttribute;
  const v = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = v.clone().normalize();
    const k = 1 + 0.22 * fbm(noise, n.x * 2.2, n.y * 2.2, n.z * 2.2, 3);
    v.multiplyScalar(k);
    // Flatter underneath, so it sits on its trunk.
    if (v.y < -size * 0.2) v.y = -size * 0.2 + (v.y + size * 0.2) * 0.45;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return new Mesh(boxUV(g, 0.15), c.mats.foliage);
}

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

  if (p.crown === 'round') {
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
