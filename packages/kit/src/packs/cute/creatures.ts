/**
 * Eight small friends: bunny, bear cub, piglet, lamb, hedgehog, turtle, duckling and penguin. They
 * are puppets like the kit's own creatures (every moving part hangs from a `limb:` pivot, see
 * families/creatures.ts) with the proportions of a baby animal: a big head, short legs, eyes
 * low and wide apart, rosy cheeks. The first six walk on four legs, the last two on two.
 */
import { CylinderGeometry, Group, Mesh, type Material, type Object3D } from 'three';
import type { FamilyBuilder, FamilyContext } from '../../families/parts';
import { ell, limb } from '../../families/creatures';
import { boxUV } from '../../shapes/index';
import { cyl } from '../../families/parts';

interface Coat {
  fur: Material;
  belly: Material;
  accent: Material;
}
const coat = (c: FamilyContext): Coat =>
  c.skin ?? { fur: c.mats.wallAlt, belly: c.mats.stone, accent: c.mats.roof };

/** The root of a creature: hip height and stride tell the living pass how it sits and walks. */
function friend(kind: string, k: number, hip: number, stride: number): Group {
  const g = new Group();
  g.userData.creature = { kind, size: k, hip, stride };
  return g;
}

/** Eyes with a glint, and cheeks. */
function face(head: Object3D, c: FamilyContext, s: Coat, k: number, w: number, y: number, z: number): void {
  for (const x of [-1, 1]) {
    head.add(ell(c.ink, 0.00085 * k, 0.00105 * k, 0.0006 * k, x * w * k, y * k, z * k, 0));
    head.add(
      ell(
        s.accent,
        0.001 * k,
        0.0006 * k,
        0.0005 * k,
        x * w * 1.5 * k,
        (y - 0.0016) * k,
        (z - 0.0007) * k,
        0,
      ),
    );
  }
}

function legs(g: Group, m: Material, k: number, hip: number, x: number, z: number, r: number): void {
  for (const [name, sx, sz] of [
    ['legFL', 1, 1],
    ['legFR', -1, 1],
    ['legBL', 1, -1],
    ['legBR', -1, -1],
  ] as const) {
    const p = limb(name, sx * x * k, hip * k, sz * z * k);
    p.add(
      cyl(
        m,
        { radiusTop: r * k, radiusBottom: r * 1.12 * k, height: hip * k, radial: 7 },
        0,
        (-hip / 2) * k,
        0,
      ),
    );
    g.add(p);
  }
}

const cone = (m: Material, r: number, h: number, sides: number): Mesh => {
  const geo = new CylinderGeometry(0, r, h, sides, 1);
  geo.translate(0, h / 2, 0);
  return new Mesh(boxUV(geo, 0.2), m);
};

const bunny: FamilyBuilder = (p, c) => {
  const k = p.size as number;
  const s = coat(c);
  const g = friend('bunny', k, 0.0042, 0.012);
  g.add(ell(s.fur, 0.0046 * k, 0.0046 * k, 0.0058 * k, 0, 0.0068 * k, -0.0006 * k, 2));
  g.add(ell(s.belly, 0.0034 * k, 0.0036 * k, 0.003 * k, 0, 0.0062 * k, 0.0032 * k, 1));
  legs(g, s.fur, k, 0.0042, 0.0025, 0.0032, 0.0014);
  const tail = limb('tail', 0, 0.0072 * k, -0.006 * k);
  tail.add(ell(s.belly, 0.0019 * k, 0.0019 * k, 0.0019 * k, 0, 0, 0, 1));
  g.add(tail);
  const head = limb('head', 0, 0.0128 * k, 0.0028 * k);
  head.add(ell(s.fur, 0.0047 * k, 0.0043 * k, 0.0043 * k, 0, 0, 0, 2));
  head.add(ell(s.belly, 0.002 * k, 0.0014 * k, 0.0012 * k, 0, -0.0013 * k, 0.0036 * k, 1));
  head.add(ell(s.accent, 0.0006 * k, 0.0005 * k, 0.0004 * k, 0, -0.0006 * k, 0.0047 * k, 0));
  face(head, c, s, k, 0.0021, 0.0004, 0.0037);
  for (const x of [-1, 1]) {
    const ear = limb(x > 0 ? 'earL' : 'earR', x * 0.0018 * k, 0.0032 * k, -0.0006 * k);
    ear.rotation.z = -x * (p.ears === 'floppy' ? 1.0 : 0.16);
    ear.add(ell(s.fur, 0.0013 * k, 0.005 * k, 0.0009 * k, 0, 0.0044 * k, 0, 1));
    ear.add(ell(s.accent, 0.0007 * k, 0.0034 * k, 0.0004 * k, 0, 0.0043 * k, 0.0008 * k, 0));
    head.add(ear);
  }
  g.add(head);
  return g;
};

const bear: FamilyBuilder = (p, c) => {
  const k = p.size as number;
  const s = coat(c);
  const g = friend('bear', k, 0.0048, 0.012);
  g.add(ell(s.fur, 0.0058 * k, 0.0054 * k, 0.007 * k, 0, 0.0086 * k, -0.0006 * k, 2));
  legs(g, s.fur, k, 0.0052, 0.0033, 0.0042, 0.0019);
  const tail = limb('tail', 0, 0.01 * k, -0.0072 * k);
  tail.add(ell(s.fur, 0.0014 * k, 0.0014 * k, 0.0014 * k, 0, 0, 0, 0));
  g.add(tail);
  const head = limb('head', 0, 0.0142 * k, 0.0048 * k);
  head.add(ell(s.fur, 0.0055 * k, 0.005 * k, 0.0048 * k, 0, 0, 0, 2));
  head.add(ell(s.belly, 0.0026 * k, 0.0019 * k, 0.0018 * k, 0, -0.0014 * k, 0.0041 * k, 1));
  head.add(ell(c.ink, 0.0009 * k, 0.0006 * k, 0.0005 * k, 0, -0.0005 * k, 0.0057 * k, 0));
  face(head, c, s, k, 0.0024, 0.0008, 0.0041);
  for (const x of [-1, 1]) {
    head.add(ell(s.fur, 0.0019 * k, 0.0019 * k, 0.0011 * k, x * 0.0041 * k, 0.004 * k, 0, 1));
    head.add(ell(s.belly, 0.0011 * k, 0.0011 * k, 0.0005 * k, x * 0.0041 * k, 0.004 * k, 0.0009 * k, 0));
  }
  g.add(head);
  return g;
};

const piglet: FamilyBuilder = (p, c) => {
  const k = p.size as number;
  const s = coat(c);
  const g = friend('piglet', k, 0.0036, 0.009);
  g.add(ell(s.fur, 0.0052 * k, 0.005 * k, 0.0072 * k, 0, 0.0074 * k, 0, 2));
  legs(g, s.accent, k, 0.0042, 0.0029, 0.004, 0.0014);
  const tail = limb('tail', 0, 0.0088 * k, -0.007 * k);
  for (let i = 0; i < 4; i++)
    tail.add(
      ell(
        s.accent,
        0.0006 * k,
        0.0006 * k,
        0.0006 * k,
        Math.sin(i * 1.7) * 0.0007 * k,
        i * 0.0006 * k,
        -i * 0.0004 * k,
        0,
      ),
    );
  g.add(tail);
  const head = limb('head', 0, 0.01 * k, 0.0062 * k);
  head.add(ell(s.fur, 0.0047 * k, 0.0043 * k, 0.0041 * k, 0, 0, 0, 2));
  const snout = cyl(
    s.accent,
    { radiusTop: 0.0018 * k, height: 0.0018 * k, radial: 12, bevel: 0.0003 * k },
    0,
    -0.0008 * k,
    0.0043 * k,
  );
  snout.rotation.x = Math.PI / 2;
  head.add(snout);
  for (const x of [-1, 1]) {
    head.add(ell(c.ink, 0.0003 * k, 0.0005 * k, 0.0002 * k, x * 0.0006 * k, -0.0008 * k, 0.0052 * k, 0));
    const ear = limb(x > 0 ? 'earL' : 'earR', x * 0.0028 * k, 0.0031 * k, 0.0006 * k);
    const flap = cone(s.accent, 0.0015 * k, 0.0028 * k, 3);
    flap.rotation.z = -x * 0.4;
    flap.rotation.x = 0.5;
    ear.add(flap);
    head.add(ear);
  }
  face(head, c, s, k, 0.0023, 0.0009, 0.0034);
  g.add(head);
  return g;
};

const lamb: FamilyBuilder = (p, c) => {
  const k = p.size as number;
  const s = coat(c);
  const g = friend('lamb', k, 0.005, 0.011);
  // A woolly cloud: a round body with curls all over.
  g.add(ell(s.fur, 0.0052 * k, 0.005 * k, 0.0066 * k, 0, 0.0094 * k, 0, 2));
  for (let i = 0; i < 16; i++) {
    const a = i * 2.39996;
    const v = 1 - ((i + 0.5) / 16) * 1.5;
    const q = Math.sqrt(1 - v * v);
    g.add(
      ell(
        s.fur,
        0.0019 * k,
        0.0019 * k,
        0.0019 * k,
        Math.sin(a) * q * 0.0046 * k,
        (0.0094 + v * 0.0044) * k,
        Math.cos(a) * q * 0.0058 * k,
        0,
      ),
    );
  }
  legs(g, s.belly, k, 0.0056, 0.0026, 0.0038, 0.0011);
  const tail = limb('tail', 0, 0.0104 * k, -0.0068 * k);
  tail.add(ell(s.fur, 0.0016 * k, 0.0018 * k, 0.0014 * k, 0, 0, 0, 0));
  g.add(tail);
  const head = limb('head', 0, 0.0138 * k, 0.0064 * k);
  head.add(ell(s.belly, 0.0036 * k, 0.0037 * k, 0.0038 * k, 0, 0, 0, 2));
  for (const [x, y, z] of [
    [0, 0.0034, 0],
    [-0.002, 0.0028, 0.0006],
    [0.002, 0.0028, 0.0006],
    [0, 0.0028, -0.002],
  ] as const)
    head.add(ell(s.fur, 0.0018 * k, 0.0016 * k, 0.0018 * k, x * k, y * k, z * k, 0));
  head.add(ell(s.accent, 0.0006 * k, 0.0004 * k, 0.0004 * k, 0, -0.0008 * k, 0.0038 * k, 0));
  for (const x of [-1, 1]) {
    const ear = limb(x > 0 ? 'earL' : 'earR', x * 0.0034 * k, 0.0012 * k, -0.0004 * k);
    ear.rotation.z = -x * 0.3;
    ear.add(ell(s.belly, 0.002 * k, 0.0008 * k, 0.0011 * k, x * 0.0014 * k, 0, 0, 0));
    head.add(ear);
  }
  face(head, c, s, k, 0.0017, 0.0007, 0.0033);
  g.add(head);
  return g;
};

const hedgehog: FamilyBuilder = (p, c) => {
  const k = p.size as number;
  const s = coat(c);
  const g = friend('hedgehog', k, 0.0018, 0.007);
  g.add(ell(s.belly, 0.0044 * k, 0.0036 * k, 0.0062 * k, 0, 0.0046 * k, 0.0006 * k, 2));
  g.add(ell(s.fur, 0.0052 * k, 0.0048 * k, 0.0058 * k, 0, 0.006 * k, -0.0012 * k, 2));
  // Soft spines, all leaning back.
  for (let i = 0; i < 26; i++) {
    const a = i * 2.39996;
    const v = 0.98 - ((i + 0.5) / 26) * 0.95;
    const q = Math.sqrt(1 - v * v);
    const [x, y, z] = [Math.sin(a) * q, v, Math.cos(a) * q];
    if (z > 0.72) continue;
    const spine = cone(s.fur, 0.0013 * k, 0.0034 * k, 4);
    spine.position.set(x * 0.0046 * k, (0.006 + y * 0.0042) * k, (-0.0012 + z * 0.0052) * k);
    spine.quaternion.setFromUnitVectors(
      spine.up.clone(),
      spine.position
        .clone()
        .set(x, y, z - 0.55)
        .normalize(),
    );
    g.add(spine);
  }
  legs(g, s.belly, k, 0.0026, 0.0026, 0.0032, 0.0011);
  const head = limb('head', 0, 0.005 * k, 0.0056 * k);
  head.add(ell(s.belly, 0.0033 * k, 0.003 * k, 0.0032 * k, 0, 0, 0, 2));
  const nose = cone(s.belly, 0.0018 * k, 0.0034 * k, 8);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, -0.0006 * k, 0.0022 * k);
  head.add(nose);
  head.add(ell(c.ink, 0.0008 * k, 0.0007 * k, 0.0007 * k, 0, -0.0005 * k, 0.0056 * k, 0));
  for (const x of [-1, 1])
    head.add(ell(s.accent, 0.0011 * k, 0.0011 * k, 0.0006 * k, x * 0.0024 * k, 0.0025 * k, 0.0004 * k, 0));
  face(head, c, s, k, 0.0017, 0.0008, 0.0026);
  g.add(head);
  return g;
};

const turtle: FamilyBuilder = (p, c) => {
  const k = p.size as number;
  const s = coat(c);
  const g = friend('turtle', k, 0.002, 0.005);
  g.add(ell(s.belly, 0.0052 * k, 0.0016 * k, 0.0062 * k, 0, 0.0034 * k, 0, 1));
  g.add(ell(s.fur, 0.0058 * k, 0.0052 * k, 0.0066 * k, 0, 0.0042 * k, 0, 2));
  // Plates on the shell.
  for (let i = 0; i < 7; i++) {
    const a = (i / 6) * Math.PI * 2;
    const [x, y, z] = i === 6 ? [0, 1, 0] : [Math.sin(a) * 0.72, 0.68, Math.cos(a) * 0.72];
    const plate = ell(
      s.accent,
      0.0018 * k,
      0.0005 * k,
      0.0018 * k,
      x * 0.0057 * k,
      (0.0042 + y * 0.0051) * k,
      z * 0.0065 * k,
      0,
    );
    plate.quaternion.setFromUnitVectors(plate.up.clone(), plate.position.clone().set(x, y, z).normalize());
    g.add(plate);
  }
  legs(g, s.belly, k, 0.0032, 0.0038, 0.0044, 0.0014);
  const tail = limb('tail', 0, 0.0034 * k, -0.006 * k);
  tail.add(ell(s.belly, 0.0008 * k, 0.0008 * k, 0.0016 * k, 0, 0, -0.0008 * k, 0));
  g.add(tail);
  const head = limb('head', 0, 0.0066 * k, 0.0078 * k);
  head.add(ell(s.belly, 0.0014 * k, 0.0026 * k, 0.0016 * k, 0, -0.002 * k, -0.0012 * k, 1));
  head.add(ell(s.belly, 0.0033 * k, 0.003 * k, 0.0032 * k, 0, 0.0008 * k, 0.0004 * k, 2));
  face(head, c, { ...s, accent: s.fur }, k, 0.0017, 0.0014, 0.0029);
  g.add(head);
  return g;
};

/** Two legs, two wings: a duckling or a penguin. */
function bird(
  kind: string,
  p: { size?: unknown },
  c: FamilyContext,
  o: {
    body: [number, number, number];
    y: number;
    head: number;
    headY: number;
    tuft: boolean;
    wing: number;
    apron: boolean;
  },
): Group {
  const k = p.size as number;
  const s = coat(c);
  const hip = 0.0026;
  const g = friend(kind, k, hip * 0.8, 0.006);
  const [bx, by, bz] = o.body;
  g.add(ell(s.fur, bx * k, by * k, bz * k, 0, o.y * k, 0, 2));
  if (o.apron)
    g.add(ell(s.belly, bx * 0.8 * k, by * 0.84 * k, bz * 0.5 * k, 0, (o.y - 0.0004) * k, bz * 0.62 * k, 1));
  g.add(ell(s.fur, 0.0016 * k, 0.0014 * k, 0.0022 * k, 0, (o.y + 0.0006) * k, -bz * 1.02 * k, 0));
  for (const x of [-1, 1]) {
    const leg = limb(x > 0 ? 'legL' : 'legR', x * bx * 0.45 * k, hip * k, 0);
    leg.add(cyl(s.accent, { radiusTop: 0.0006 * k, height: hip * k, radial: 5 }, 0, (-hip / 2) * k, 0));
    leg.add(ell(s.accent, 0.0014 * k, 0.0005 * k, 0.002 * k, 0, -(hip - 0.0005) * k, 0.0011 * k, 0));
    g.add(leg);
    const wing = limb(x > 0 ? 'armL' : 'armR', x * bx * 0.92 * k, (o.y + by * 0.45) * k, 0);
    wing.rotation.z = x * 0.22;
    wing.add(ell(s.fur, 0.0009 * k, o.wing * k, 0.0021 * k, x * 0.0002 * k, -o.wing * 0.9 * k, 0, 1));
    g.add(wing);
  }
  const head = limb('head', 0, o.headY * k, 0.0006 * k);
  const r = o.head;
  head.add(ell(s.fur, r * k, r * 0.94 * k, r * 0.96 * k, 0, 0, 0, 2));
  if (o.apron)
    head.add(ell(s.belly, r * 0.78 * k, r * 0.66 * k, r * 0.4 * k, 0, -r * 0.1 * k, r * 0.66 * k, 1));
  head.add(ell(s.accent, 0.0013 * k, 0.0006 * k, 0.0014 * k, 0, -r * 0.18 * k, r * 1.02 * k, 1));
  face(head, c, s, k, r * 0.44, r * 0.12, r * (o.apron ? 0.99 : 0.84));
  if (o.tuft)
    for (const x of [-1, 0, 1]) {
      const t = cone(s.fur, 0.0005 * k, 0.0022 * k, 4);
      t.position.set(x * 0.0005 * k, r * 0.86 * k, 0);
      t.rotation.z = -x * 0.5;
      head.add(t);
    }
  g.add(head);
  return g;
}

const duckling: FamilyBuilder = (p, c) =>
  bird('duckling', p, c, {
    body: [0.0044, 0.004, 0.0052],
    y: 0.0058,
    head: 0.0041,
    headY: 0.0124,
    tuft: true,
    wing: 0.0024,
    apron: false,
  });
const penguin: FamilyBuilder = (p, c) =>
  bird('penguin', p, c, {
    body: [0.0047, 0.0062, 0.0043],
    y: 0.0078,
    head: 0.0043,
    headY: 0.0158,
    tuft: false,
    wing: 0.0036,
    apron: true,
  });

/** Builders of the pack's creatures by family id. */
export const CREATURES: Record<string, FamilyBuilder> = {
  bunny,
  bear,
  piglet,
  lamb,
  hedgehog,
  turtle,
  duckling,
  penguin,
};

/** Coat colours (see `PackFamily.coats`). */
export const COATS = {
  bunny: {
    white: { fur: '#f4ede6', belly: '#fffaf4', accent: '#f0a3b1' },
    brown: { fur: '#b98a62', belly: '#f0e0cb', accent: '#eaa0a0' },
    grey: { fur: '#a9adb8', belly: '#eeeff2', accent: '#eda7b4' },
  },
  bear: {
    honey: { fur: '#c98f4e', belly: '#f3e0c0', accent: '#ec9a86' },
    cocoa: { fur: '#7a5238', belly: '#e3c9a6', accent: '#d98a7c' },
    white: { fur: '#f2eee6', belly: '#fffaf2', accent: '#f0a8a8' },
  },
  piglet: { '': { fur: '#f3b4bd', belly: '#fbd9dc', accent: '#e88a9b' } },
  lamb: {
    cream: { fur: '#f7f1e4', belly: '#8a6f5e', accent: '#eda4a4' },
    black: { fur: '#4a4450', belly: '#e9d9c6', accent: '#eda4a4' },
  },
  hedgehog: { '': { fur: '#8a6a50', belly: '#f0dcc0', accent: '#e79a86' } },
  turtle: {
    green: { fur: '#6fae6a', belly: '#d8e6a0', accent: '#4c8a57' },
    blue: { fur: '#6b9fc8', belly: '#cfe6d8', accent: '#45739c' },
  },
  duckling: { '': { fur: '#f8d458', belly: '#fdeeb0', accent: '#f09236' } },
  penguin: {
    navy: { fur: '#3a4a68', belly: '#fbf6ec', accent: '#f0a042' },
    sky: { fur: '#7fb2d6', belly: '#fbf6ec', accent: '#f0a042' },
  },
};
