/**
 * The cute pack's objects: sweets one could live in, toys, and small things for a tea party.
 * Every builder works in local space (y up, front +z) around a size of 1 and asks the style for its
 * colours, like the kit's own families, so a cupcake can also be folded from paper or knitted.
 */
import { Group, Vector3, type Object3D } from 'three';
import type { Params } from '../../mixer/families';
import {
  box,
  circle,
  cyl,
  dome,
  mark,
  moving,
  pyramid,
  radialOf,
  spun,
  type FamilyBuilder,
  type FamilyContext,
} from '../../families/parts';
import { ell } from '../../families/creatures';
import { flavour, heart, icing, nth, ring, rod, slab, smile, spunAt, star, stick } from './parts';
import { PICNIC, TABLE_R, TABLE_TOP } from './sizes';

type Make = (g: Group, k: number, p: Params, c: FamilyContext) => void;

/** A builder from a function that fills a group at size `k`. */
const make =
  (fn: Make): FamilyBuilder =>
  (p, c) => {
    const g = new Group();
    fn(g, p.size as number, p, c);
    return g;
  };

/** A round-topped door and a pair of round windows on the front of a little house. */
function front(g: Object3D, c: FamilyContext, w: number, z: number, k: number, windowsY = 0.052): void {
  g.add(box(c.mats.wood, 0.026 * k, 0.03 * k, 0.005 * k, 0, 0.015 * k, z, 0));
  const top = cyl(
    c.mats.wood,
    { radiusTop: 0.013 * k, height: 0.005 * k, radial: 14, bevel: 0 },
    0,
    0.03 * k,
    z,
  );
  top.rotation.x = Math.PI / 2;
  g.add(top);
  g.add(ell(c.mats.trim, 0.0018 * k, 0.0018 * k, 0.0018 * k, 0.008 * k, 0.018 * k, z + 0.003 * k, 0));
  for (const s of [-1, 1]) {
    const x = s * w;
    const pane = cyl(
      c.glass,
      { radiusTop: 0.0095 * k, height: 0.003 * k, radial: 14, bevel: 0 },
      x,
      windowsY * k,
      z,
    );
    pane.rotation.x = Math.PI / 2;
    g.add(pane);
    g.add(
      ring(c.mats.wallAlt, 0.0102 * k, 0.0022 * k, {
        x,
        y: windowsY * k,
        z: z + 0.001 * k,
        radial: 5,
        segs: 14,
      }),
    );
  }
}

const cakeHouse = make((g, k, p, c) => {
  const n = radialOf(c, 24);
  const tiers = p.tiers as number;
  const cream = c.mats.wallAlt;
  let r = 0.068 * k;
  let y = 0;
  g.add(
    cyl(
      c.mats.stone,
      { radiusTop: 0.078 * k, height: 0.006 * k, radial: n, bevel: 0.002 * k },
      0,
      0.003 * k,
      0,
    ),
  );
  y = 0.006 * k;
  for (let i = 0; i < tiers; i++) {
    const h = (i === 0 ? 0.072 : 0.044) * k;
    g.add(
      cyl(
        i % 2 ? c.mats.metal : c.mats.wall,
        { radiusTop: r, height: h, radial: n, bevel: 0.004 * k },
        0,
        y + h / 2,
        0,
      ),
    );
    g.add(ring(cream, r, 0.0045 * k, { y: y + 0.004 * k, flat: true, radial: 5, segs: n }));
    y += h;
    g.add(icing(c, i % 2 ? cream : c.mats.roof, r, y, 0.012 * k, 9));
    y += 0.008 * k;
    r *= 0.68;
  }
  front(g, c, 0.036 * k, 0.066 * k, k, 0.05);
  const top = y + 0.004 * k;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const x = Math.sin(a) * r * 0.75;
    const z = Math.cos(a) * r * 0.75;
    g.add(stick(nth(c, i + 1), 0.0028 * k, 0.026 * k, x, top - 0.003 * k, z, 6));
    mark(g, 'light', [new Vector3(x, top + 0.029 * k, z)]);
  }
  g.add(ell(c.mats.roof, 0.009 * k, 0.009 * k, 0.009 * k, 0, top + 0.006 * k, 0, 1));
});

const iceCreamTower = make((g, k, p, c) => {
  const n = radialOf(c, 18);
  const scoops = p.scoops as number;
  // A waffle cone stands in a ring of cream; the scoops are the upper floors.
  g.add(ring(c.mats.wallAlt, 0.034 * k, 0.012 * k, { y: 0.01 * k, flat: true, radial: 7, segs: n }));
  g.add(
    cyl(
      c.mats.wood,
      { radiusTop: 0.046 * k, radiusBottom: 0.026 * k, height: 0.1 * k, radial: n, bevel: 0.003 * k },
      0,
      0.05 * k,
      0,
    ),
  );
  for (let i = 0; i < 3; i++)
    g.add(
      ring(c.mats.trim, (0.031 + i * 0.0065) * k, 0.002 * k, {
        y: (0.03 + i * 0.03) * k,
        flat: true,
        radial: 4,
        segs: n,
      }),
    );
  let y = 0.112 * k;
  let r = 0.05 * k;
  for (let i = 0; i < scoops; i++) {
    const mat = i === 0 ? c.mats.roof : nth(c, i + 2);
    g.add(ell(mat, r, r * 0.86, r, 0, y, 0, 2));
    g.add(ring(mat, r * 0.92, r * 0.16, { y: y - r * 0.38, flat: true, radial: 6, segs: n }));
    const pane = cyl(
      c.glass,
      { radiusTop: 0.0085 * k, height: 0.006 * k, radial: 12, bevel: 0 },
      0,
      y,
      r * 0.97,
    );
    pane.rotation.x = Math.PI / 2;
    g.add(pane);
    g.add(ring(c.mats.wallAlt, 0.0095 * k, 0.002 * k, { y, z: r * 0.99, radial: 5, segs: 12 }));
    y += r * 1.15;
    r *= 0.8;
  }
  g.add(ell(c.mats.roof, 0.011 * k, 0.011 * k, 0.011 * k, 0, y - r * 0.12, 0, 1));
  g.add(
    rod(
      c.mats.foliage,
      [0, y, 0, 0.004 * k, y + 0.014 * k, 0, 0.012 * k, y + 0.022 * k, 0],
      0.0013 * k,
      5,
      4,
    ),
  );
  // A wafer stuck in at the side.
  const wafer = cyl(
    c.mats.trim,
    { radiusTop: 0.006 * k, height: 0.05 * k, radial: 8, bevel: 0.001 * k },
    0.028 * k,
    y - r * 0.4,
    0,
  );
  wafer.rotation.z = -0.5;
  g.add(wafer);
});

const gingerbreadHouse = make((g, k, p, c) => {
  const w = 0.1 * k;
  const h = 0.066 * k;
  const d = 0.086 * k;
  const cream = c.mats.wallAlt;
  g.add(box(c.mats.wood, w, h, d, 0, h / 2, 0, 0.004 * k));
  // The gable: a stubby triangle front to back.
  const gable = [-w / 2, 0, w / 2, 0, 0, 0.056 * k];
  g.add(slab(c.mats.wood, gable, d * 0.98, 0, h - 0.002 * k, 0));
  // Two thick icing slopes with a wavy hem of cream balls.
  const slope = Math.atan2(0.056 * k, w / 2);
  const len = Math.hypot(0.056 * k, w / 2) * 1.16;
  for (const s of [-1, 1]) {
    const side = box(c.mats.roof, len, 0.011 * k, d * 1.14, 0, 0, 0, 0.004 * k);
    side.position.set(s * w * 0.27, h + 0.0275 * k, 0);
    side.rotation.z = -s * slope;
    g.add(side);
    for (let i = 0; i < 6; i++)
      g.add(
        ell(
          cream,
          0.0062 * k,
          0.0055 * k,
          0.0085 * k,
          s * 0.0585 * k,
          h - 0.005 * k,
          ((i - 2.5) / 6) * d * 1.12,
          0,
        ),
      );
  }
  for (let i = 0; i < 5; i++)
    g.add(ell(nth(c, i), 0.0065 * k, 0.0065 * k, 0.0065 * k, 0, h + 0.063 * k, ((i - 2) / 5) * d * 1.1, 1));
  front(g, c, 0.031 * k, d / 2 + 0.001 * k, k, 0.04);
  g.add(slab(cream, heart(0.009 * k, 16), 0.004 * k, 0, h + 0.02 * k, d * 0.5));
  if (p.chimney) {
    g.add(stick(c.mats.wall, 0.009 * k, 0.05 * k, 0.026 * k, h + 0.022 * k, -0.018 * k, 10));
    g.add(ell(cream, 0.0115 * k, 0.005 * k, 0.0115 * k, 0.026 * k, h + 0.073 * k, -0.018 * k, 1));
    mark(g, 'steam', [new Vector3(0.026 * k, h + 0.078 * k, -0.018 * k)]);
  }
});

const mushroomHouse = make((g, k, p, c) => {
  const n = radialOf(c, 22);
  g.add(
    spun(
      c.mats.wallAlt,
      [
        0.026 * k,
        0.07 * k,
        0.03 * k,
        0.045 * k,
        0.037 * k,
        0.018 * k,
        0.041 * k,
        0.004 * k,
        0.038 * k,
        0,
        0,
        0,
      ],
      n,
    ),
  );
  const cap = dome(flavour(p, c), 0.066 * k, 7, n);
  cap.position.y = 0.062 * k;
  g.add(cap);
  g.add(spunAt(c.mats.wall, [0.0655 * k, 0.001 * k, 0.024 * k, -0.007 * k], 0.062 * k, n));
  // Spots lying on the cap.
  for (let i = 0; i < 8; i++) {
    const a = i * 2.39996;
    const lat = 0.35 + (i / 8) * 1.05;
    const s = (0.012 - i * 0.0006) * k;
    const spot = ell(c.mats.wallAlt, s, s * 0.32, s, 0, 0, 0, 1);
    const n3 = new Vector3(Math.sin(a) * Math.cos(lat), Math.sin(lat), Math.cos(a) * Math.cos(lat));
    spot.position.copy(n3).multiplyScalar(0.0655 * k);
    spot.position.y += 0.062 * k;
    spot.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), n3);
    g.add(spot);
  }
  front(g, c, 0.0215 * k, 0.036 * k, k * 0.86, 0.054);
  mark(g, 'light', [new Vector3(0, 0.05 * k, 0.0415 * k)]);
});

const toyCastle = make((g, k, p, c) => {
  const n = radialOf(c, 14);
  const wall = c.mats.wall;
  const w = 0.07 * k;
  g.add(box(wall, w * 1.5, 0.06 * k, w * 1.1, 0, 0.03 * k, 0, 0.003 * k));
  // Battlements on the front and back walls.
  for (const z of [-1, 1])
    for (let i = 0; i < 5; i++)
      g.add(
        box(
          c.mats.wallAlt,
          0.011 * k,
          0.011 * k,
          0.01 * k,
          ((i - 2) * w * 1.2) / 5,
          0.0655 * k,
          z * w * 0.48,
          0.002 * k,
          ['ny'],
        ),
      );
  for (const [i, [x, z]] of (
    [
      [-1, 1],
      [1, 1],
      [-1, -1],
      [1, -1],
    ] as const
  ).entries()) {
    const h = (z > 0 ? 0.088 : 0.11) * k;
    const px = x * w * 0.75;
    const pz = z * w * 0.55;
    g.add(
      cyl(c.mats.wallAlt, { radiusTop: 0.0165 * k, height: h, radial: n, bevel: 0.002 * k }, px, h / 2, pz),
    );
    const cone = spunAt(
      nth(c, i),
      [0, 0.036 * k, 0.021 * k, 0.001 * k, 0.019 * k, -0.002 * k, 0, -0.002 * k],
      h,
      n,
    );
    cone.position.x = px;
    cone.position.z = pz;
    g.add(cone);
    g.add(ell(c.mats.trim, 0.0036 * k, 0.0036 * k, 0.0036 * k, px, h + 0.037 * k, pz, 0));
    if (z > 0) g.add(box(c.glass, 0.007 * k, 0.012 * k, 0.003 * k, px, h * 0.68, pz + 0.0155 * k, 0));
  }
  if (p.keep) {
    g.add(
      cyl(wall, { radiusTop: 0.023 * k, height: 0.13 * k, radial: n, bevel: 0.003 * k }, 0, 0.065 * k, 0),
    );
    g.add(
      spunAt(
        c.mats.roof,
        [0, 0.05 * k, 0.03 * k, 0.001 * k, 0.027 * k, -0.002 * k, 0, -0.002 * k],
        0.13 * k,
        n,
      ),
    );
    g.add(slab(c.mats.trim, star(0.009 * k), 0.004 * k, 0, 0.187 * k, 0));
  }
  front(g, c, 0.027 * k, w * 0.555, k * 0.95, 0.044);
});

const blockTower = make((g, k, p, c) => {
  const s = 0.036 * k;
  const levels = p.levels as number;
  let y = 0;
  const twist = c.rng.float(-0.25, 0.25);
  for (let i = 0; i < levels; i++) {
    const q = s * (1 - i * 0.07);
    const o = new Group();
    o.position.y = y + q / 2;
    o.rotation.y = twist * (i % 2 ? 1 : -0.6) + i * 0.1;
    o.add(box(nth(c, i), q, q, q, 0, 0, 0, 0.003 * k));
    // A raised shape on the front and the back of each block.
    const shape = i % 3 === 0 ? heart(q * 0.27, 16) : i % 3 === 1 ? star(q * 0.31) : null;
    for (const z of [-1, 1])
      if (shape) o.add(slab(c.mats.wallAlt, shape, q * 0.08, 0, 0, z * q * 0.52));
      else {
        const dot = cyl(
          c.mats.wallAlt,
          { radiusTop: q * 0.26, height: q * 0.08, radial: 14, bevel: 0 },
          0,
          0,
          z * q * 0.52,
        );
        dot.rotation.x = Math.PI / 2;
        o.add(dot);
      }
    g.add(o);
    y += q;
  }
  const roof = pyramid(c.mats.roof, s * 0.9, s * 0.9, s * 0.62);
  roof.position.y = y;
  g.add(roof);
});

const candyCane = make((g, k, p, c) => {
  const h = 0.085 * k;
  const r = 0.0056 * k;
  const pts: number[] = [];
  const bend = 0.016 * k;
  for (let i = 0; i <= 4; i++) pts.push(0, (h * i) / 4, 0);
  for (let i = 1; i <= 6; i++) {
    const a = (i / 6) * Math.PI * 1.05;
    pts.push(bend - Math.cos(a) * bend, h + Math.sin(a) * bend, 0);
  }
  for (let i = 0; i < pts.length; i += 3) pts[i]! -= bend * 0.5;
  g.add(rod(c.mats.wallAlt, pts, r, 24, 8));
  // The stripe winds round the rod: slanted rings along its straight part and the bend.
  const stripe = flavour(p, c);
  for (let i = 0; i < 6; i++) {
    const t = ring(stripe, r * 1.02, r * 0.3, {
      x: -bend * 0.5,
      y: h * (0.1 + i * 0.165),
      flat: true,
      radial: 5,
      segs: 10,
    });
    t.rotation.z = 0.5;
    g.add(t);
  }
  for (let i = 1; i <= 3; i++) {
    const a = (i / 3.6) * Math.PI;
    const t = ring(stripe, r * 1.02, r * 0.3, { flat: true, radial: 5, segs: 10 });
    t.position.set(bend * 0.5 - Math.cos(a) * bend, h + Math.sin(a) * bend, 0);
    t.rotation.z = Math.PI / 2 - a + 1.9;
    g.add(t);
  }
  if (p.bow) {
    for (const s of [-1, 1]) {
      const loop = ell(
        c.mats.foliage,
        0.0085 * k,
        0.0055 * k,
        0.0035 * k,
        -bend * 0.5 + s * 0.0085 * k,
        h * 0.62,
        r,
        1,
      );
      loop.rotation.z = s * 0.35;
      g.add(loop);
    }
    g.add(ell(c.mats.trim, 0.0036 * k, 0.0036 * k, 0.0036 * k, -bend * 0.5, h * 0.62, r * 1.4, 1));
  }
});

const lollipop = make((g, k, p, c) => {
  const y = 0.082 * k;
  const r = 0.024 * k;
  g.add(ell(c.mats.wood, 0.009 * k, 0.004 * k, 0.009 * k, 0, 0.002 * k, 0, 1));
  g.add(stick(c.mats.wallAlt, 0.0026 * k, y, 0, 0, 0, 8));
  const disc = cyl(
    flavour(p, c),
    { radiusTop: r, height: 0.011 * k, radial: 24, bevel: 0.004 * k },
    0,
    y + r * 0.7,
    0,
  );
  disc.rotation.x = Math.PI / 2;
  g.add(disc);
  // The swirl on both sides.
  const pts: number[] = [];
  for (let i = 0; i <= 22; i++) {
    const a = i * 0.62;
    const q = r * 0.86 * (i / 22);
    pts.push(Math.cos(a) * q, y + r * 0.7 + Math.sin(a) * q, 0);
  }
  for (const s of [-1, 1]) {
    const m = rod(c.mats.wallAlt, pts, 0.0018 * k, 44, 4);
    m.position.z = s * 0.0055 * k;
    g.add(m);
  }
});

const donutArch = make((g, k, p, c) => {
  const r = 0.036 * k;
  const t = 0.015 * k;
  const y = r + t * 0.72;
  g.add(ring(c.mats.wood, r, t, { y, radial: 9, segs: 26 }));
  const glaze = ring(flavour(p, c), r, t * 0.94, { y, z: t * 0.16, radial: 9, segs: 26 });
  g.add(glaze);
  for (let i = 0; i < 16; i++) {
    const a = i * 2.39996;
    const q = r + (((i * 7) % 5) - 2) * t * 0.22;
    g.add(
      ell(
        nth(c, i + 1),
        0.0024 * k,
        0.0024 * k,
        0.0024 * k,
        Math.sin(a) * q,
        y + Math.cos(a) * q,
        t * 1.04,
        0,
      ),
    );
  }
});

const gumdrop = make((g, k, p, c) => {
  const n = radialOf(c, 16);
  g.add(
    spun(
      flavour(p, c),
      [
        0,
        0.034 * k,
        0.008 * k,
        0.0325 * k,
        0.0145 * k,
        0.026 * k,
        0.019 * k,
        0.013 * k,
        0.0215 * k,
        0.003 * k,
        0.02 * k,
        0,
        0,
        0,
      ],
      n,
    ),
  );
  for (let i = 0; i < 12; i++) {
    const a = i * 2.39996;
    const u = (i + 0.5) / 12;
    const q = (0.0213 - u * u * 0.015) * k;
    g.add(
      ell(
        c.mats.wallAlt,
        0.0014 * k,
        0.0014 * k,
        0.0014 * k,
        Math.sin(a) * q,
        (0.004 + u * 0.026) * k,
        Math.cos(a) * q,
        0,
      ),
    );
  }
});

const milkCarton = make((g, k, p, c) => {
  const w = 0.034 * k;
  const h = 0.05 * k;
  g.add(box(c.mats.wallAlt, w, h, w, 0, h / 2, 0, 0.0025 * k));
  g.add(box(flavour(p, c), w * 1.02, h * 0.36, w * 1.02, 0, h * 0.2, 0, 0.0025 * k));
  g.add(slab(flavour(p, c), [-w / 2, 0, w / 2, 0, 0.003 * k, 0.02 * k, -0.003 * k, 0.02 * k], w, 0, h, 0));
  g.add(box(c.mats.wallAlt, 0.005 * k, 0.012 * k, w, 0, h + 0.024 * k, 0, 0.002 * k));
  const cap = cyl(
    c.mats.trim,
    { radiusTop: 0.0055 * k, height: 0.006 * k, radial: 12, bevel: 0.001 * k },
    0.0125 * k,
    h + 0.0125 * k,
    0,
  );
  cap.rotation.z = -0.92;
  g.add(cap);
  smile(c, g, 0.014 * k, h * 0.68, w / 2 + 0.0004 * k);
});

const crayon = make((g, k, p, c) => {
  const n = radialOf(c, 12);
  const mat = flavour(p, c);
  const h = 0.082 * k;
  g.add(cyl(mat, { radiusTop: 0.0098 * k, height: h, radial: n, bevel: 0.002 * k }, 0, h / 2, 0));
  g.add(
    cyl(
      c.mats.wallAlt,
      { radiusTop: 0.0104 * k, height: h * 0.62, radial: n, bevel: 0.0006 * k },
      0,
      h * 0.44,
      0,
    ),
  );
  for (const y of [0.2, 0.68])
    g.add(ring(c.ink, 0.0103 * k, 0.0009 * k, { y: h * y, flat: true, radial: 4, segs: n }));
  g.add(spunAt(mat, [0, 0.019 * k, 0.0022 * k, 0.018 * k, 0.0078 * k, 0, 0, 0], h, n));
});

const rainbow = make((g, k, p, c) => {
  const bands = p.bands as number;
  const t = 0.0058 * k;
  for (let i = 0; i < bands; i++) {
    const r = (0.062 - i * 0.0104) * k;
    g.add(ring(nth(c, i), r, t, { y: 0.004 * k, radial: 7, segs: 22, arc: Math.PI }));
  }
  // A cloud at each foot hides where the bands meet the ground.
  const mid = (0.062 - ((bands - 1) * 0.0104) / 2) * k;
  for (const s of [-1, 1])
    for (const [dx, dy, dz, q] of [
      [0, 0.008, 0, 0.0155],
      [0.015, 0.006, 0.004, 0.0105],
      [-0.015, 0.006, -0.003, 0.0105],
      [0.004, 0.006, 0.011, 0.0095],
    ] as const)
      g.add(ell(c.mats.wallAlt, q * k, q * 0.85 * k, q * k, s * mid + dx * k, dy * k + 0.004 * k, dz * k, 1));
});

const heartTree = make((g, k, p, c) => {
  const h = 0.05 * k;
  g.add(
    cyl(
      c.mats.wood,
      { radiusTop: 0.0056 * k, radiusBottom: 0.0085 * k, height: h, radial: 9, bevel: 0.001 * k },
      0,
      h / 2,
      0,
    ),
  );
  g.add(slab(flavour(p, c), heart(0.034 * k, 40), 0.021 * k, 0, h + 0.028 * k, 0));
  for (const [x, y, s] of [
    [-0.013, 0.036, 0.0062],
    [0.012, 0.028, 0.0052],
    [-0.001, 0.014, 0.0046],
  ] as const)
    for (const z of [-1, 1])
      g.add(slab(c.mats.wallAlt, heart(s * k, 14), 0.003 * k, x * k, h + y * k, z * 0.0108 * k));
});

const starLamp = make((g, k, p, c) => {
  const h = 0.066 * k;
  g.add(
    cyl(
      c.mats.stone,
      { radiusTop: 0.0105 * k, height: 0.007 * k, radial: 12, bevel: 0.002 * k },
      0,
      0.0035 * k,
      0,
    ),
  );
  g.add(stick(c.mats.wallAlt, 0.0025 * k, h, 0, 0, 0, 8));
  g.add(slab(c.glass, star(0.0165 * k), 0.007 * k, 0, h + 0.012 * k, 0));
  g.add(ring(c.mats.trim, 0.0058 * k, 0.0016 * k, { y: h - 0.003 * k, flat: true, radial: 5, segs: 12 }));
  mark(g, 'light', [new Vector3(0, h + 0.012 * k, 0)]);
  if (p.bunting)
    for (const s of [-1, 1]) {
      g.add(
        rod(
          c.mats.trim,
          [0, h * 0.8, 0, s * 0.008 * k, h * 0.7, 0, s * 0.0155 * k, h * 0.74, 0],
          0.0007 * k,
          6,
          3,
        ),
      );
      g.add(
        slab(
          nth(c, s + 2),
          [-0.0038 * k, 0, 0.0038 * k, 0, 0, -0.008 * k],
          0.0018 * k,
          s * 0.0095 * k,
          h * 0.695,
          0,
        ),
      );
    }
});

const cupcake = make((g, k, p, c) => {
  const n = radialOf(c, 14);
  g.add(
    cyl(
      c.mats.wood,
      { radiusTop: 0.0066 * k, radiusBottom: 0.0048 * k, height: 0.0072 * k, radial: n, bevel: 0.0006 * k },
      0,
      0.0036 * k,
      0,
    ),
  );
  const cream = flavour(p, c);
  for (const [r, y] of [
    [0.0052, 0.0082],
    [0.0038, 0.0112],
    [0.0022, 0.0138],
  ] as const)
    g.add(ell(cream, r * 1.32 * k, 0.0026 * k, r * 1.32 * k, 0, y * k, 0, 1));
  g.add(ell(c.mats.roof, 0.0019 * k, 0.0019 * k, 0.0019 * k, 0, 0.0168 * k, 0, 1));
});

const macarons = make((g, k, p, c) => {
  const n = radialOf(c, 12);
  const count = p.count as number;
  for (let i = 0; i < count; i++) {
    const y = i * 0.0062 * k;
    const x = (i % 2 ? 1 : -1) * 0.0005 * k;
    const half = (profile: number[], dy: number) => {
      const shell = spunAt(nth(c, i + 1), profile, y + dy * k, n);
      shell.position.x = x;
      g.add(shell);
    };
    half([0.006 * k, 0.0021 * k, 0.0062 * k, 0.0014 * k, 0.0045 * k, 0, 0, 0], 0.0002);
    half([0, 0.0022 * k, 0.0045 * k, 0.0018 * k, 0.0062 * k, 0.0004 * k, 0.006 * k, 0], 0.0038);
    const cream = spunAt(c.mats.wallAlt, [0.0056 * k, 0.0018 * k, 0.0056 * k, 0], y + 0.0021 * k, n);
    cream.position.x = x;
    g.add(cream);
  }
});

const cookieJar = make((g, k, p, c) => {
  const n = radialOf(c, 16);
  g.add(
    spun(
      c.mats.wallAlt,
      [0.0056 * k, 0.0128 * k, 0.0074 * k, 0.0105 * k, 0.0078 * k, 0.005 * k, 0.006 * k, 0, 0, 0],
      n,
    ),
  );
  g.add(
    spunAt(
      flavour(p, c),
      [0, 0.0032 * k, 0.0046 * k, 0.0024 * k, 0.0064 * k, 0.0004 * k, 0.006 * k, -0.0004 * k, 0, -0.0004 * k],
      0.0128 * k,
      n,
    ),
  );
  g.add(ell(c.mats.trim, 0.0017 * k, 0.0017 * k, 0.0017 * k, 0, 0.0174 * k, 0, 1));
  const cookie = cyl(
    c.mats.wood,
    { radiusTop: 0.0038 * k, height: 0.0012 * k, radial: 12, bevel: 0 },
    0,
    0.0062 * k,
    0.0077 * k,
  );
  cookie.rotation.x = Math.PI / 2;
  g.add(cookie);
  for (const [x, y] of [
    [-0.0014, 0.0072],
    [0.0015, 0.0066],
    [0.0001, 0.0048],
  ] as const)
    g.add(ell(c.ink, 0.0006 * k, 0.0006 * k, 0.0004 * k, x * k, y * k, 0.0084 * k, 0));
});

const block = make((g, k, p, c) => {
  const s = 0.0128 * k;
  const mat = flavour(p, c);
  g.add(box(mat, s, s, s, 0, s / 2, 0, 0.002 * k));
  const shape = p.shape === 'heart' ? heart(s * 0.3, 14) : star(s * 0.34);
  for (const z of [-1, 1]) g.add(slab(c.mats.wallAlt, shape, s * 0.1, 0, s * 0.5, z * s * 0.51));
  for (const x of [-1, 1]) {
    const m = slab(c.mats.wallAlt, shape, s * 0.1, x * s * 0.51, s * 0.5, 0);
    m.rotation.y = Math.PI / 2;
    g.add(m);
  }
});

const ball = make((g, k, p, c) => {
  const r = 0.0082 * k;
  g.add(ell(flavour(p, c), r, r, r, 0, r, 0, 2));
  const band = ring(c.mats.wallAlt, r * 0.985, r * 0.17, { y: r, flat: true, radial: 5, segs: 20 });
  band.rotation.z = 0.45;
  g.add(band);
  g.add(ell(c.mats.trim, r * 0.3, r * 0.3, r * 0.16, r * 0.25, r * 1.45, r * 0.82, 1));
});

const teddy = make((g, k, p, c) => {
  const fur = p.flavour === 'cream' ? c.mats.wood : flavour(p, c);
  const soft = c.mats.wallAlt;
  const e = (m: typeof fur, rx: number, ry: number, rz: number, x: number, y: number, z: number, d = 1) =>
    g.add(ell(m, rx * k, ry * k, rz * k, x * k, y * k, z * k, d));
  e(fur, 0.0052, 0.0058, 0.0046, 0, 0.0058, 0, 2);
  e(soft, 0.0034, 0.004, 0.0016, 0, 0.0056, 0.0037);
  e(fur, 0.0046, 0.0042, 0.004, 0, 0.0142, 0.0002, 2);
  e(soft, 0.002, 0.0016, 0.0014, 0, 0.0131, 0.0036);
  e(c.ink, 0.0007, 0.0005, 0.0004, 0, 0.0136, 0.005, 0);
  for (const s of [-1, 1]) {
    e(fur, 0.0017, 0.0017, 0.001, s * 0.0036, 0.0175, 0);
    e(c.ink, 0.0006, 0.0007, 0.0004, s * 0.0017, 0.015, 0.0037, 0);
    e(fur, 0.0016, 0.003, 0.0016, s * 0.0053, 0.0082, 0.0012);
    e(fur, 0.0019, 0.0019, 0.0034, s * 0.0034, 0.0019, 0.0034);
    e(soft, 0.0012, 0.0012, 0.0006, s * 0.0034, 0.0019, 0.0066, 0);
  }
  if (p.bow) {
    for (const s of [-1, 1]) e(c.mats.trim, 0.0017, 0.0012, 0.0007, s * 0.0016, 0.0104, 0.0043, 0);
    e(c.mats.trim, 0.0008, 0.0008, 0.0007, 0, 0.0104, 0.0049, 0);
  }
});

const spinningTop = make((g, k, p, c) => {
  const n = radialOf(c, 16);
  const t = moving(new Group(), { axis: 'y', speed: 3 });
  const mat = flavour(p, c);
  t.add(
    spun(
      mat,
      [
        0,
        0.0128 * k,
        0.0045 * k,
        0.0122 * k,
        0.0082 * k,
        0.0094 * k,
        0.0078 * k,
        0.0082 * k,
        0.0012 * k,
        0.0006 * k,
        0,
        0,
      ],
      n,
    ),
  );
  t.add(ring(c.mats.wallAlt, 0.0078 * k, 0.0011 * k, { y: 0.009 * k, flat: true, radial: 5, segs: n }));
  t.add(stick(c.mats.trim, 0.0012 * k, 0.0062 * k, 0, 0.012 * k, 0, 6));
  t.add(ell(c.mats.trim, 0.0019 * k, 0.0019 * k, 0.0019 * k, 0, 0.0185 * k, 0, 1));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    t.add(
      ell(
        c.mats.wallAlt,
        0.0013 * k,
        0.0007 * k,
        0.0013 * k,
        Math.sin(a) * 0.0055 * k,
        0.0117 * k,
        Math.cos(a) * 0.0055 * k,
        0,
      ),
    );
  }
  g.add(t);
});

const rubberDuck = make((g, k, p, c) => {
  const mat = p.flavour === 'cream' ? c.mats.trim : flavour(p, c);
  g.add(ell(mat, 0.0058 * k, 0.0044 * k, 0.0074 * k, 0, 0.0043 * k, 0, 2));
  g.add(ell(mat, 0.0042 * k, 0.004 * k, 0.004 * k, 0, 0.0112 * k, 0.0034 * k, 2));
  g.add(ell(mat, 0.0022 * k, 0.0026 * k, 0.0026 * k, 0, 0.0076 * k, -0.0064 * k, 1));
  g.add(ell(c.mats.wood, 0.0021 * k, 0.0009 * k, 0.0024 * k, 0, 0.0102 * k, 0.0078 * k, 1));
  for (const s of [-1, 1]) {
    g.add(ell(c.ink, 0.0007 * k, 0.0009 * k, 0.0005 * k, s * 0.0018 * k, 0.0125 * k, 0.0067 * k, 0));
    g.add(ell(mat, 0.0014 * k, 0.0024 * k, 0.0042 * k, s * 0.0055 * k, 0.0052 * k, -0.0006 * k, 1));
  }
});

const snowGlobe = make((g, k, p, c) => {
  const n = radialOf(c, 16);
  g.add(
    cyl(
      flavour(p, c),
      { radiusTop: 0.0066 * k, radiusBottom: 0.0078 * k, height: 0.0052 * k, radial: n, bevel: 0.0008 * k },
      0,
      0.0026 * k,
      0,
    ),
  );
  g.add(ell(c.mats.wallAlt, 0.0062 * k, 0.0022 * k, 0.0062 * k, 0, 0.0056 * k, 0, 1));
  // A tiny house or tree inside.
  if (p.inside === 'tree') {
    const t = cyl(
      c.mats.foliage,
      { radiusTop: 0, radiusBottom: 0.0028 * k, height: 0.0068 * k, radial: 7 },
      0,
      0.0104 * k,
      0,
    );
    g.add(t);
  } else {
    g.add(box(c.mats.wall, 0.0046 * k, 0.0034 * k, 0.0038 * k, 0, 0.0089 * k, 0, 0));
    const roof = pyramid(c.mats.roof, 0.0056 * k, 0.0048 * k, 0.003 * k);
    roof.position.y = 0.0106 * k;
    g.add(roof);
  }
  for (let i = 0; i < 7; i++) {
    const a = i * 2.39996;
    g.add(
      ell(
        c.mats.wallAlt,
        0.0005 * k,
        0.0005 * k,
        0.0005 * k,
        Math.sin(a) * 0.0045 * k,
        (0.0095 + i * 0.001) * k,
        Math.cos(a) * 0.0045 * k,
        0,
      ),
    );
  }
  g.add(ell(c.clearGlass ?? c.glass, 0.0074 * k, 0.0074 * k, 0.0074 * k, 0, 0.0116 * k, 0, 2));
});

const rockingHorse = make((g, k, p, c) => {
  const body = flavour(p, c);
  const e = (m: typeof body, rx: number, ry: number, rz: number, x: number, y: number, z: number, d = 1) => {
    const o = ell(m, rx * k, ry * k, rz * k, x * k, y * k, z * k, d);
    g.add(o);
    return o;
  };
  for (const s of [-1, 1]) {
    const pts: number[] = [];
    for (let i = 0; i <= 8; i++) {
      const u = i / 4 - 1;
      pts.push(s * 0.0125 * k, (0.0026 + 0.011 * u * u) * k, u * 0.034 * k);
    }
    g.add(rod(c.mats.wood, pts, 0.0024 * k, 14, 6));
    for (const z of [-1, 1])
      g.add(
        rod(
          body,
          [s * 0.0125 * k, 0.005 * k, z * 0.0165 * k, s * 0.0085 * k, 0.03 * k, z * 0.0115 * k],
          0.0034 * k,
          3,
          7,
        ),
      );
  }
  for (const z of [-1, 1])
    g.add(
      rod(
        c.mats.wood,
        [-0.0125 * k, 0.005 * k, z * 0.0165 * k, 0.0125 * k, 0.005 * k, z * 0.0165 * k],
        0.002 * k,
        2,
        5,
      ),
    );
  e(body, 0.0112, 0.0108, 0.0192, 0, 0.0345, 0, 2);
  e(c.mats.trim, 0.0116, 0.0052, 0.0082, 0, 0.0415, -0.001);
  e(body, 0.0068, 0.0145, 0.0072, 0, 0.0485, 0.0165).rotation.x = 0.45;
  e(body, 0.0062, 0.0064, 0.0102, 0, 0.0605, 0.0232);
  e(c.mats.wallAlt, 0.0046, 0.0044, 0.0042, 0, 0.0585, 0.0315);
  for (let i = 0; i < 5; i++)
    e(c.mats.wallAlt, 0.0032, 0.0046, 0.0046, 0, 0.0665 - i * 0.0062, 0.0145 - i * 0.0026);
  e(c.mats.wallAlt, 0.0038, 0.0105, 0.0044, 0, 0.0325, -0.0205).rotation.x = -0.3;
  for (const s of [-1, 1]) {
    e(c.ink, 0.0011, 0.0014, 0.0012, s * 0.0056, 0.0622, 0.0255, 0);
    e(body, 0.0018, 0.0042, 0.002, s * 0.0034, 0.0682, 0.0182);
  }
  g.add(
    rod(c.mats.roof, [-0.0105 * k, 0.056 * k, 0.021 * k, 0.0105 * k, 0.056 * k, 0.021 * k], 0.0018 * k, 2, 6),
  );
});

const toyTrain = make((g, k, p, c) => {
  const wagons = p.wagons as number;
  const gap = 0.036 * k;
  const total = wagons * gap;
  const at = (i: number) => total / 2 - i * gap;
  const wheel = (z: number, x: number, r: number) => {
    const w = cyl(c.mats.trim, { radiusTop: r, height: 0.004 * k, radial: 12, bevel: 0.0008 * k }, x, r, z);
    w.rotation.z = Math.PI / 2;
    g.add(w);
  };
  const z0 = at(0);
  g.add(box(c.mats.roof, 0.02 * k, 0.009 * k, 0.031 * k, 0, 0.0105 * k, z0, 0.002 * k));
  const boiler = cyl(
    c.mats.metal,
    { radiusTop: 0.0085 * k, height: 0.02 * k, radial: 14, bevel: 0.002 * k },
    0,
    0.0215 * k,
    z0 + 0.004 * k,
  );
  boiler.rotation.x = Math.PI / 2;
  g.add(boiler);
  g.add(box(c.mats.roof, 0.019 * k, 0.022 * k, 0.0125 * k, 0, 0.0245 * k, z0 - 0.0095 * k, 0.002 * k));
  g.add(box(c.mats.trim, 0.0225 * k, 0.004 * k, 0.0165 * k, 0, 0.037 * k, z0 - 0.0095 * k, 0.0018 * k));
  g.add(
    cyl(
      c.mats.trim,
      { radiusTop: 0.0048 * k, radiusBottom: 0.003 * k, height: 0.012 * k, radial: 10, bevel: 0.0008 * k },
      0,
      0.0345 * k,
      z0 + 0.0095 * k,
    ),
  );
  smile(c, g, 0.0075 * k, 0.0215 * k, z0 + 0.0142 * k);
  mark(g, 'steam', [new Vector3(0, 0.042 * k, z0 + 0.0095 * k)]);
  for (const z of [-0.009, 0.009]) for (const x of [-1, 1]) wheel(z0 + z * k, x * 0.0108 * k, 0.0056 * k);
  for (let i = 1; i <= wagons; i++) {
    const z = at(i);
    g.add(box(nth(c, i), 0.021 * k, 0.0115 * k, 0.027 * k, 0, 0.0125 * k, z, 0.002 * k));
    for (const q of [-0.008, 0.008]) for (const x of [-1, 1]) wheel(z + q * k, x * 0.0108 * k, 0.0046 * k);
    g.add(
      rod(c.mats.wood, [0, 0.0085 * k, z + 0.013 * k, 0, 0.0085 * k, z + gap - 0.013 * k], 0.0015 * k, 2, 5),
    );
    for (let j = 0; j < 3; j++)
      g.add(
        ell(
          nth(c, i + j + 1),
          0.0062 * k,
          0.0062 * k,
          0.0062 * k,
          (j - 1) * 0.0055 * k,
          0.0205 * k,
          z + ((j % 2) * 0.011 - 0.005) * k,
          1,
        ),
      );
  }
});

const carousel = make((g, k, p, c) => {
  const n = radialOf(c, 24);
  const r = 0.066 * k;
  g.add(
    cyl(
      c.mats.stone,
      { radiusTop: r, radiusBottom: r * 1.04, height: 0.01 * k, radial: n, bevel: 0.002 * k },
      0,
      0.005 * k,
      0,
    ),
  );
  const t = moving(new Group(), { axis: 'y', speed: 0.5 });
  t.add(
    cyl(
      c.mats.wall,
      { radiusTop: 0.014 * k, height: 0.084 * k, radial: 12, bevel: 0.002 * k },
      0,
      0.05 * k,
      0,
    ),
  );
  const horses = p.horses as number;
  for (let i = 0; i < horses; i++) {
    const a = (i / horses) * Math.PI * 2;
    const h = new Group();
    h.position.set(Math.sin(a) * r * 0.72, (0.032 + (i % 2) * 0.01) * k, Math.cos(a) * r * 0.72);
    h.rotation.y = a + Math.PI / 2;
    h.add(ell(nth(c, i), 0.005 * k, 0.0056 * k, 0.0108 * k, 0, 0, 0, 1));
    const neck = ell(nth(c, i), 0.0034 * k, 0.0078 * k, 0.004 * k, 0, 0.0078 * k, 0.0088 * k, 1);
    neck.rotation.x = 0.5;
    h.add(neck);
    h.add(ell(nth(c, i), 0.0032 * k, 0.0034 * k, 0.0058 * k, 0, 0.0138 * k, 0.0132 * k, 1));
    h.add(ell(c.mats.wallAlt, 0.0054 * k, 0.003 * k, 0.005 * k, 0, 0.004 * k, -0.0008 * k, 0));
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        h.add(stick(nth(c, i), 0.0015 * k, 0.0125 * k, x * 0.0028 * k, -0.0145 * k, z * 0.0068 * k, 5));
    t.add(h);
    t.add(
      stick(c.mats.trim, 0.0014 * k, 0.082 * k, Math.sin(a) * r * 0.72, 0.01 * k, Math.cos(a) * r * 0.72, 6),
    );
  }
  // The canopy: a cone in slices of two colours, with a scalloped hem.
  const slices = 12;
  t.add(
    spunAt(
      c.mats.roof,
      [0, 0.036 * k, r * 0.55, 0.016 * k, r * 1.06, 0, r * 1.04, -0.003 * k, 0, -0.003 * k],
      0.092 * k,
      n,
    ),
  );
  for (let i = 0; i < slices; i++) {
    const a = (i / slices) * Math.PI * 2;
    t.add(
      ell(
        i % 2 ? c.mats.wallAlt : c.mats.trim,
        0.0095 * k,
        0.0085 * k,
        0.004 * k,
        Math.sin(a) * r * 1.0,
        0.088 * k,
        Math.cos(a) * r * 1.0,
        1,
      ),
    );
    const last = t.children[t.children.length - 1]!;
    last.rotation.y = a;
  }
  t.add(ell(c.mats.trim, 0.0075 * k, 0.0075 * k, 0.0075 * k, 0, 0.13 * k, 0, 1));
  g.add(t);
  mark(g, 'light', circle(0.03 * k, 0.086 * k, 4));
});

const pinwheel = make((g, k, p, c) => {
  const h = 0.07 * k;
  g.add(ell(c.mats.stone, 0.0085 * k, 0.0042 * k, 0.0085 * k, 0, 0.0022 * k, 0, 1));
  g.add(stick(c.mats.wallAlt, 0.0023 * k, h, 0, 0, 0, 7));
  const w = moving(new Group(), { axis: 'z', speed: 1.1 });
  w.position.set(0, h, 0.0058 * k);
  const n = p.blades as number;
  for (let i = 0; i < n; i++) {
    const b = new Group();
    b.rotation.z = (i / n) * Math.PI * 2;
    const leaf = slab(
      nth(c, i),
      [0, 0, 0.0125 * k, 0.0065 * k, 0.0085 * k, 0.0215 * k, 0, 0.0235 * k],
      0.0026 * k,
    );
    leaf.rotation.y = 0.3;
    b.add(leaf);
    w.add(b);
  }
  w.add(ell(c.mats.trim, 0.0036 * k, 0.0036 * k, 0.0032 * k, 0, 0, 0.0016 * k, 1));
  g.add(w);
});

const balloonDog = make((g, k, p, c) => {
  const m = flavour(p, c);
  const e = (rx: number, ry: number, rz: number, x: number, y: number, z: number, d = 2) =>
    g.add(ell(m, rx * k, ry * k, rz * k, x * k, y * k, z * k, d));
  e(0.0072, 0.0072, 0.0165, 0, 0.034, 0);
  for (const z of [-1, 1])
    for (const x of [-1, 1]) e(0.0054, 0.0142, 0.0054, x * 0.0056, 0.0142, z * 0.0155, 1);
  e(0.0058, 0.0115, 0.0058, 0, 0.0465, 0.019, 1);
  e(0.0062, 0.0062, 0.0112, 0, 0.0585, 0.0285);
  for (const x of [-1, 1]) e(0.0042, 0.0115, 0.0042, x * 0.0056, 0.0685, 0.0188, 1);
  e(0.0042, 0.0135, 0.0042, 0, 0.0485, -0.0205, 1);
  e(0.0018, 0.0018, 0.0022, 0, 0.0585, 0.0402, 0);
  e(0.0016, 0.002, 0.0016, 0, 0.0632, -0.0205, 0);
});

const toyDrum = make((g, k, p, c) => {
  const n = radialOf(c, 18);
  const r = 0.025 * k;
  const h = 0.03 * k;
  g.add(cyl(flavour(p, c), { radiusTop: r, height: h, radial: n, bevel: 0.001 * k }, 0, h / 2, 0));
  for (const y of [0.0025 * k, h - 0.0025 * k])
    g.add(ring(c.mats.trim, r, 0.0025 * k, { y, flat: true, radial: 6, segs: n }));
  g.add(
    cyl(
      c.mats.wallAlt,
      { radiusTop: r * 0.95, height: 0.002 * k, radial: n, bevel: 0.0004 * k },
      0,
      h + 0.0005 * k,
      0,
    ),
  );
  const zig = 8;
  const pts: number[] = [];
  for (let i = 0; i <= zig * 2; i++) {
    const a = (i / (zig * 2)) * Math.PI * 2;
    pts.push(Math.sin(a) * r * 1.02, i % 2 ? h * 0.12 : h * 0.88, Math.cos(a) * r * 1.02);
  }
  g.add(rod(c.mats.wallAlt, pts, 0.0011 * k, 64, 4));
  for (const s of [-1, 1]) {
    const o = new Group();
    o.position.set(s * 0.004 * k, h + 0.0045 * k, 0);
    o.rotation.y = s * 0.55;
    o.add(rod(c.mats.wood, [0, 0, -0.017 * k, 0, 0.0022 * k, 0.012 * k], 0.0013 * k, 2, 5));
    o.add(ell(c.mats.roof, 0.0026 * k, 0.0026 * k, 0.0026 * k, 0, 0, -0.0175 * k, 1));
    g.add(o);
  }
});

const toadstoolTable = make((g, k, p, c) => {
  const n = radialOf(c, 20);
  g.add(
    spun(
      c.mats.wallAlt,
      [0.007 * k, 0.0175 * k, 0.0072 * k, 0.01 * k, 0.0115 * k, 0.001 * k, 0.011 * k, 0, 0, 0],
      radialOf(c, 12),
    ),
  );
  g.add(
    spunAt(
      flavour(p, c),
      [
        0,
        TABLE_TOP * k,
        TABLE_R * k,
        TABLE_TOP * k,
        (TABLE_R + 0.0022) * k,
        (TABLE_TOP - 0.0022) * k,
        (TABLE_R - 0.002) * k,
        (TABLE_TOP - 0.0055) * k,
        0.006 * k,
        (TABLE_TOP - 0.0075) * k,
      ],
      0,
      n,
    ),
  );
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    g.add(
      ell(
        c.mats.wallAlt,
        0.0024 * k,
        0.002 * k,
        0.0012 * k,
        Math.sin(a) * (TABLE_R + 0.0014) * k,
        (TABLE_TOP - 0.003) * k,
        Math.cos(a) * (TABLE_R + 0.0014) * k,
        0,
      ),
    );
    g.children[g.children.length - 1]!.rotation.y = a;
  }
});

const picnic = make((g, k, p, c) => {
  const s = PICNIC * k;
  g.add(box(flavour(p, c), s * 2, 0.0042 * k, s * 2, 0, 0.0021 * k, 0, 0));
  // Checks: every other square a little higher, in cream.
  const q = (s * 2) / 5;
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 5; j++)
      if ((i + j) % 2)
        g.add(box(c.mats.wallAlt, q, 0.0046 * k, q, (i - 2) * q, 0.0023 * k, (j - 2) * q, 0, ['ny']));
});

const presents = make((g, k, p, c) => {
  const n = p.count as number;
  for (let i = 0; i < n; i++) {
    const s = (0.02 - i * 0.0038) * k;
    const a = i * 2.3;
    const o = new Group();
    o.position.set(i ? Math.sin(a) * 0.019 * k : 0, 0, i ? Math.cos(a) * 0.019 * k : -0.004 * k);
    o.rotation.y = i * 0.6;
    o.add(box(i ? nth(c, i) : flavour(p, c), s, s * 0.8, s, 0, s * 0.4, 0, 0.0014 * k));
    const band = i % 2 ? c.mats.trim : c.mats.wallAlt;
    o.add(box(band, s * 1.03, s * 0.82, s * 0.2, 0, s * 0.41, 0, 0));
    o.add(box(band, s * 0.2, s * 0.82, s * 1.03, 0, s * 0.41, 0, 0));
    for (const x of [-1, 1]) {
      const loop = ell(band, s * 0.2, s * 0.11, s * 0.08, x * s * 0.17, s * 0.92, 0, 1);
      loop.rotation.z = x * 0.5;
      o.add(loop);
    }
    g.add(o);
  }
});

const cloud = make((g, k, p, c) => {
  const m = c.mats.wallAlt;
  const y = 0.016;
  for (const [x, dy, z, r] of [
    [0, 0.004, 0, 0.0195],
    [-0.0205, -0.002, 0.001, 0.0135],
    [0.021, -0.001, -0.001, 0.0145],
    [0.0085, 0.013, -0.002, 0.0135],
    [-0.0095, 0.01, 0.002, 0.0125],
  ] as const)
    g.add(ell(m, r * k, r * 0.86 * k, r * 0.9 * k, x * k, (y + dy) * k, z * k, 2));
  if (p.face) smile(c, g, 0.0135 * k, (y + 0.004) * k, 0.0172 * k);
});

/** Every builder by family id. */
export const BUILDERS: Record<string, FamilyBuilder> = {
  'cake-house': cakeHouse,
  'ice-cream-tower': iceCreamTower,
  'gingerbread-house': gingerbreadHouse,
  'mushroom-house': mushroomHouse,
  'toy-castle': toyCastle,
  'block-tower': blockTower,
  'candy-cane': candyCane,
  lollipop,
  donut: donutArch,
  gumdrop,
  'milk-carton': milkCarton,
  crayon,
  rainbow,
  'heart-tree': heartTree,
  'star-lamp': starLamp,
  cupcake,
  macarons,
  'cookie-jar': cookieJar,
  block,
  ball,
  teddy,
  'spinning-top': spinningTop,
  'rubber-duck': rubberDuck,
  'snow-globe': snowGlobe,
  'rocking-horse': rockingHorse,
  'toy-train': toyTrain,
  carousel,
  pinwheel,
  'balloon-dog': balloonDog,
  'toy-drum': toyDrum,
  'toadstool-table': toadstoolTable,
  'picnic-blanket': picnic,
  presents,
  cloud,
};
