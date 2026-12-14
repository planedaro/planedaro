/**
 * K7 dwellers: cat, dog, fox, robot, snail, owl, a flock of birds, a school of fish, and the
 * fish bowl. They are small figurines, posed like puppets: every part that moves (a leg, the
 * head, the tail, a wing) hangs from its own pivot, named `limb:<name>`, and the living pass
 * (`planet/living.ts`) turns those pivots every frame. No skeleton, no skinning: a rigid
 * puppet costs nothing extra to draw and still reads as alive at this size.
 *
 * Every creature stands on y = 0 and faces +z. Shapes are stretched in the geometry itself, never
 * by a mesh scale, so the batched renderer gets clean normals. Local space: y up, front +z.
 */
import {
  BufferGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  Object3D,
  type Material,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, tube } from '../shapes/index';
import { box, cyl, moving, spun, type FamilyBuilder, type FamilyContext } from './parts';

/** The roles a creature is painted with. */
interface Skin {
  fur: Material;
  belly: Material;
  accent: Material;
}

function skinOf(c: FamilyContext): Skin {
  return c.skin ?? { fur: c.mats.wallAlt, belly: c.mats.stone, accent: c.mats.trim };
}

/** A smooth ellipsoid with radii (rx, ry, rz) centred at (x, y, z). */
export function ell(
  mat: Material,
  rx: number,
  ry: number,
  rz: number,
  x = 0,
  y = 0,
  z = 0,
  detail = 1,
): Mesh {
  const raw = new IcosahedronGeometry(1, detail);
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const g = mergeVertices(raw);
  raw.dispose();
  g.scale(rx, ry, rz);
  g.computeVertexNormals();
  const m = new Mesh(boxUV(g, 0.15), mat);
  m.position.set(x, y, z);
  return m;
}

/** A small cone pointing along +y (ears, beaks, snouts), base centred at (x, y, z). */
function cone(mat: Material, r: number, h: number, sides = 4): Mesh {
  const g: BufferGeometry = new CylinderGeometry(0, r, h, sides, 1);
  g.translate(0, h / 2, 0);
  return new Mesh(boxUV(g, 0.25), mat);
}

/** An empty pivot for a moving part, named so the living pass can find it. */
export function limb(name: string, x: number, y: number, z: number): Group {
  const g = new Group();
  g.name = `limb:${name}`;
  g.position.set(x, y, z);
  moving(g);
  return g;
}

/** Marks the root of a creature (the living pass looks for it). */
function creatureRoot(kind: string, size: number, extra: Record<string, unknown> = {}): Group {
  const g = new Group();
  g.userData.creature = { kind, size, ...extra };
  return g;
}

/** A pair of round dark eyes on a head, `r` each, `gap` apart, looking down +z. */
function eyes(head: Object3D, ink: Material, r: number, gap: number, y: number, z: number): void {
  for (const s of [-1, 1]) head.add(ell(ink, r, r * 1.15, r * 0.7, (s * gap) / 2, y, z, 0));
}

/** A straight leg hanging from its pivot: `len` long, a paw at the bottom. */
function leg(pivot: Group, fur: Material, paw: Material, r: number, len: number): void {
  pivot.add(cyl(fur, { radiusTop: r, radiusBottom: r * 0.85, height: len, radial: 6 }, 0, -len / 2, 0));
  pivot.add(ell(paw, r * 1.2, r * 0.7, r * 1.45, 0, -len + r * 0.5, r * 0.35, 0));
}

/** Four legs at the corners of a body: front pair at +z. */
function fourLegs(
  g: Group,
  s: Skin,
  hipY: number,
  x: number,
  zFront: number,
  zBack: number,
  r: number,
): void {
  for (const [name, lx, lz] of [
    ['legFL', x, zFront],
    ['legFR', -x, zFront],
    ['legBL', x, zBack],
    ['legBR', -x, zBack],
  ] as const) {
    const p = limb(name, lx, hipY, lz);
    leg(p, s.fur, s.belly, r, hipY);
    g.add(p);
  }
}

/** Builds one cat from its checked params and colours (a family builder). */
export const buildCat: FamilyBuilder = (p, c) => {
  const k = p.size as number;
  const s = skinOf(c);
  const g = creatureRoot('cat', k);
  g.add(ell(s.fur, 0.0042 * k, 0.0041 * k, 0.0086 * k, 0, 0.0104 * k, 0, 2));
  g.add(ell(s.belly, 0.0034 * k, 0.0028 * k, 0.0066 * k, 0, 0.0086 * k, 0.0005 * k, 1));
  fourLegs(g, s, 0.0088 * k, 0.0025 * k, 0.0054 * k, -0.0054 * k, 0.00125 * k);

  const head = limb('head', 0, 0.0148 * k, 0.0084 * k);
  head.add(ell(s.fur, 0.0041 * k, 0.0037 * k, 0.0036 * k, 0, 0, 0, 2));
  head.add(ell(s.belly, 0.0021 * k, 0.0015 * k, 0.0014 * k, 0, -0.0012 * k, 0.0029 * k, 1));
  for (const x of [-1, 1]) {
    const ear = cone(s.fur, 0.0017 * k, 0.0034 * k, 3);
    ear.position.set(x * 0.0023 * k, 0.0026 * k, -0.0004 * k);
    ear.rotation.z = -x * 0.25;
    head.add(ear);
  }
  eyes(head, c.ink, 0.00062 * k, 0.0033 * k, 0.0006 * k, 0.0031 * k);
  head.add(ell(s.accent, 0.0005 * k, 0.00038 * k, 0.0004 * k, 0, -0.0005 * k, 0.0043 * k, 0));
  g.add(head);

  const tail = limb('tail', 0, 0.0116 * k, -0.0082 * k);
  const pts =
    p.tail === 'curl'
      ? [0, 0, 0, 0, 0.003, -0.003, 0, 0.0075, -0.0035, 0, 0.0098, -0.0012, 0, 0.0088, 0.0008]
      : [0, 0, 0, 0, 0.0035, -0.0028, 0, 0.0082, -0.0032, 0, 0.0118, -0.0018];
  tail.add(
    new Mesh(
      tube(
        pts.map((v) => v * k),
        { radius: 0.00105 * k, radialSegments: 6, segments: 10 },
      ),
      s.fur,
    ),
  );
  g.add(tail);
  return g;
};

/** Builds one dog from its checked params and colours (a family builder). */
export const buildDog: FamilyBuilder = (p, c) => {
  const k = p.size as number;
  const s = skinOf(c);
  const g = creatureRoot('dog', k);
  g.add(ell(s.fur, 0.0052 * k, 0.005 * k, 0.0098 * k, 0, 0.0132 * k, 0, 2));
  g.add(ell(s.belly, 0.0042 * k, 0.0034 * k, 0.0072 * k, 0, 0.0112 * k, 0.0012 * k, 1));
  fourLegs(g, s, 0.0112 * k, 0.003 * k, 0.0062 * k, -0.0062 * k, 0.0016 * k);

  const head = limb('head', 0, 0.0186 * k, 0.0098 * k);
  head.add(ell(s.fur, 0.0047 * k, 0.0043 * k, 0.0044 * k, 0, 0, 0, 2));
  // Snout and nose.
  head.add(ell(s.belly, 0.0026 * k, 0.0022 * k, 0.0032 * k, 0, -0.0014 * k, 0.0042 * k, 1));
  head.add(ell(c.ink, 0.001 * k, 0.0008 * k, 0.0007 * k, 0, -0.0004 * k, 0.0072 * k, 0));
  for (const x of [-1, 1]) {
    if (p.ears === 'pointed') {
      const ear = cone(s.fur, 0.0019 * k, 0.0042 * k, 3);
      ear.position.set(x * 0.0026 * k, 0.003 * k, -0.0006 * k);
      ear.rotation.z = -x * 0.2;
      head.add(ear);
    } else {
      const ear = limb(x < 0 ? 'earR' : 'earL', x * 0.0042 * k, 0.0022 * k, -0.0004 * k);
      ear.add(ell(s.accent, 0.0011 * k, 0.0034 * k, 0.0021 * k, x * 0.0005 * k, -0.0028 * k, 0, 1));
      head.add(ear);
    }
  }
  eyes(head, c.ink, 0.00072 * k, 0.0036 * k, 0.0011 * k, 0.0038 * k);
  g.add(head);

  const tail = limb('tail', 0, 0.0152 * k, -0.0094 * k);
  tail.add(
    new Mesh(
      tube([0, 0, 0, 0, 0.0035 * k, -0.0025 * k, 0, 0.0068 * k, -0.0028 * k], {
        radius: 0.0013 * k,
        radialSegments: 6,
        segments: 6,
      }),
      s.fur,
    ),
  );
  g.add(tail);
  return g;
};

/** Builds one fox from its checked params and colours (a family builder). */
export const buildFox: FamilyBuilder = (p, c) => {
  const k = p.size as number;
  const s = skinOf(c);
  const g = creatureRoot('fox', k);
  g.add(ell(s.fur, 0.004 * k, 0.0039 * k, 0.0088 * k, 0, 0.0108 * k, 0, 2));
  g.add(ell(s.belly, 0.0031 * k, 0.0026 * k, 0.0062 * k, 0, 0.0092 * k, 0.0016 * k, 1));
  // Dark socks.
  fourLegs(
    g,
    { ...s, fur: s.accent, belly: s.accent },
    0.0092 * k,
    0.0024 * k,
    0.0056 * k,
    -0.0056 * k,
    0.0012 * k,
  );

  const head = limb('head', 0, 0.0152 * k, 0.0088 * k);
  head.add(ell(s.fur, 0.0039 * k, 0.0035 * k, 0.0036 * k, 0, 0, 0, 2));
  const snout = cone(s.belly, 0.0021 * k, 0.0062 * k, 6);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, -0.001 * k, 0.0022 * k);
  head.add(snout);
  head.add(ell(c.ink, 0.0007 * k, 0.0006 * k, 0.0006 * k, 0, -0.001 * k, 0.0084 * k, 0));
  for (const x of [-1, 1]) {
    const ear = cone(s.fur, 0.0021 * k, 0.0052 * k, 3);
    ear.position.set(x * 0.0022 * k, 0.0024 * k, -0.0006 * k);
    ear.rotation.z = -x * 0.22;
    head.add(ear);
  }
  eyes(head, c.ink, 0.0006 * k, 0.0032 * k, 0.0009 * k, 0.003 * k);
  g.add(head);

  // A big bushy tail with a white tip.
  const tail = limb('tail', 0, 0.0108 * k, -0.0082 * k);
  const brush = ell(s.fur, 0.0026 * k, 0.0026 * k, 0.0068 * k, 0, 0.0016 * k, -0.0056 * k, 1);
  brush.rotation.x = -0.45;
  tail.add(brush);
  tail.add(ell(s.belly, 0.0018 * k, 0.0018 * k, 0.0022 * k, 0, 0.0044 * k, -0.0112 * k, 1));
  g.add(tail);
  return g;
};

/** Builds one robot from its checked params and colours (a family builder). */
export const buildRobot: FamilyBuilder = (p, c) => {
  const k = p.size as number;
  const { metal, trim } = c.mats;
  const g = creatureRoot('robot', k);
  const bodyY = 0.0136 * k;
  g.add(box(metal, 0.0082 * k, 0.0092 * k, 0.0062 * k, 0, bodyY, 0, 0.0016 * k));
  // A little panel with a lit dial on the chest.
  g.add(box(trim, 0.0044 * k, 0.0032 * k, 0.0008 * k, 0, bodyY + 0.0008 * k, 0.0032 * k, 0));
  // Lit dial and antenna tip: small glowing glass, not lamp markers (a lamp's halo is as big
  // as the whole robot).
  g.add(ell(c.glass, 0.0009 * k, 0.0009 * k, 0.0005 * k, 0, bodyY + 0.0008 * k, 0.0037 * k, 0));
  for (const [name, x] of [
    ['legL', 0.0022 * k],
    ['legR', -0.0022 * k],
  ] as const) {
    const pv = limb(name, x, 0.0092 * k, 0);
    pv.add(cyl(trim, { radiusTop: 0.0011 * k, height: 0.0082 * k, radial: 6 }, 0, -0.0042 * k, 0));
    pv.add(box(metal, 0.0032 * k, 0.0016 * k, 0.0046 * k, 0, -0.0084 * k, 0.0008 * k, 0));
    g.add(pv);
  }
  for (const [name, x] of [
    ['armL', 0.0052 * k],
    ['armR', -0.0052 * k],
  ] as const) {
    const pv = limb(name, x, bodyY + 0.0032 * k, 0);
    pv.add(cyl(trim, { radiusTop: 0.0008 * k, height: 0.0068 * k, radial: 6 }, 0, -0.0034 * k, 0));
    pv.add(ell(metal, 0.0013 * k, 0.0013 * k, 0.0013 * k, 0, -0.0072 * k, 0, 0));
    g.add(pv);
  }
  const head = limb('head', 0, bodyY + 0.0046 * k, 0);
  if (p.head === 'dome') {
    const d = spun(
      metal,
      [0.0001, 0.0062 * k, 0.0026 * k, 0.0054 * k, 0.0038 * k, 0.003 * k, 0.0038 * k, 0],
      12,
    );
    head.add(d);
    const visor = box(c.darkGlass, 0.0056 * k, 0.0016 * k, 0.001 * k, 0, 0.003 * k, 0.0033 * k, 0);
    head.add(visor);
  } else {
    head.add(box(metal, 0.0064 * k, 0.0052 * k, 0.0054 * k, 0, 0.0032 * k, 0, 0.0012 * k));
    for (const x of [-1, 1]) {
      const eye = cyl(
        c.glass,
        { radiusTop: 0.0009 * k, height: 0.0008 * k, radial: 8 },
        x * 0.0016 * k,
        0.0036 * k,
        0.0028 * k,
      );
      eye.rotation.x = Math.PI / 2;
      head.add(eye);
    }
  }
  head.add(cyl(trim, { radiusTop: 0.0003 * k, height: 0.0034 * k, radial: 4 }, 0, 0.0074 * k, 0));
  head.add(ell(c.glass, 0.0008 * k, 0.0008 * k, 0.0008 * k, 0, 0.0094 * k, 0, 0));
  g.add(head);
  return g;
};

/** Builds one snail from its checked params and colours (a family builder). */
export const buildSnail: FamilyBuilder = (p, c) => {
  const k = p.size as number;
  const s = skinOf(c);
  const g = creatureRoot('snail', k);
  // A soft foot that is a little longer than the shell, its underside on the ground (not
  // pressed into it: in a slot it would cut into the furniture).
  g.add(ell(s.belly, 0.0019 * k, 0.0014 * k, 0.0068 * k, 0, 0.0014 * k, 0.0008 * k, 1));
  // The shell: a ball with a spiral ridge (two rings), leaning back.
  const shell = limb('shell', 0, 0.0052 * k, -0.0012 * k);
  shell.add(ell(s.fur, 0.0026 * k, 0.0039 * k, 0.0039 * k, 0, 0, 0, 2));
  for (const [r, x] of [
    [0.0028, 0.0021],
    [0.0016, 0.0026],
  ] as const) {
    const ring = spun(s.accent, [r * k, 0.0004 * k, (r + 0.0006) * k, 0, r * k, -0.0004 * k], 14);
    ring.rotation.z = Math.PI / 2;
    ring.position.x = x * k;
    shell.add(ring);
    const ring2 = ring.clone();
    ring2.position.x = -x * k;
    shell.add(ring2);
  }
  g.add(shell);
  const head = limb('head', 0, 0.0018 * k, 0.0062 * k);
  head.add(ell(s.belly, 0.0015 * k, 0.0015 * k, 0.0016 * k, 0, 0.0008 * k, 0, 1));
  for (const x of [-1, 1]) {
    const stalk = limb(x < 0 ? 'stalkR' : 'stalkL', x * 0.0008 * k, 0.0018 * k, 0.0003 * k);
    stalk.rotation.z = -x * 0.3;
    stalk.add(cyl(s.belly, { radiusTop: 0.0003 * k, height: 0.0032 * k, radial: 4 }, 0, 0.0016 * k, 0));
    stalk.add(ell(c.ink, 0.0005 * k, 0.0005 * k, 0.0005 * k, 0, 0.0033 * k, 0, 0));
    head.add(stalk);
  }
  g.add(head);
  return g;
};

/** Builds one owl from its checked params and colours (a family builder). */
export const buildOwl: FamilyBuilder = (p, c) => {
  const k = p.size as number;
  const s = skinOf(c);
  const g = creatureRoot('owl', k);
  g.add(ell(s.fur, 0.0044 * k, 0.0058 * k, 0.0042 * k, 0, 0.0062 * k, 0, 2));
  g.add(ell(s.belly, 0.0032 * k, 0.0042 * k, 0.0018 * k, 0, 0.0056 * k, 0.0029 * k, 1));
  for (const x of [-1, 1]) {
    const foot = ell(s.accent, 0.0011 * k, 0.0005 * k, 0.0013 * k, x * 0.0016 * k, 0.0005 * k, 0.0024 * k, 0);
    g.add(foot);
    const wing = limb(x > 0 ? 'wingL' : 'wingR', x * 0.0039 * k, 0.0088 * k, -0.0004 * k);
    wing.add(ell(s.fur, 0.0012 * k, 0.0046 * k, 0.0032 * k, x * 0.0005 * k, -0.0038 * k, 0, 1));
    g.add(wing);
  }
  const head = limb('head', 0, 0.0118 * k, 0);
  head.add(ell(s.fur, 0.0042 * k, 0.0036 * k, 0.0038 * k, 0, 0, 0, 2));
  for (const x of [-1, 1]) {
    // Big round eyes in pale discs, and ear tufts.
    const disc = cyl(
      s.belly,
      { radiusTop: 0.0017 * k, height: 0.0008 * k, radial: 10 },
      x * 0.0018 * k,
      0.0002 * k,
      0.0032 * k,
    );
    disc.rotation.x = Math.PI / 2;
    head.add(disc);
    head.add(ell(c.ink, 0.0008 * k, 0.0008 * k, 0.0005 * k, x * 0.0018 * k, 0.0002 * k, 0.0037 * k, 0));
    const tuft = cone(s.fur, 0.0011 * k, 0.0026 * k, 3);
    tuft.position.set(x * 0.0026 * k, 0.0026 * k, 0);
    tuft.rotation.z = -x * 0.45;
    head.add(tuft);
  }
  const beak = cone(s.accent, 0.0007 * k, 0.0018 * k, 4);
  beak.rotation.x = Math.PI * 0.6;
  beak.position.set(0, -0.0006 * k, 0.0036 * k);
  head.add(beak);
  g.add(head);
  return g;
};

/** Spacing of the birds in a flock and of fish in a school (rest positions). */
export const FLOCK_SPACING = 0.0085;
/** How far apart the members of a flock or school sit, in planet units. */
export const SCHOOL_RADIUS = 0.013;

/** Rest position of member `i` of `count` in a flock (a loose V, leader at the front). */
export function flockOffset(i: number): [number, number] {
  if (i === 0) return [0, 0];
  const row = Math.ceil(i / 2);
  const side = i % 2 ? 1 : -1;
  return [side * row * FLOCK_SPACING * 0.8, -row * FLOCK_SPACING * 0.75];
}

/** Builds one bird flock from its checked params and colours (a family builder). */
export const buildBirdFlock: FamilyBuilder = (p, c) => {
  const count = p.count as number;
  const s = skinOf(c);
  const g = creatureRoot('bird', 1, { members: count });
  for (let i = 0; i < count; i++) {
    const [x, z] = flockOffset(i);
    const b = limb(`bird${i}`, x, 0, z);
    b.rotation.y = (c.rng.next() - 0.5) * 0.8;
    b.add(ell(s.fur, 0.0017, 0.0017, 0.003, 0, 0.0028, 0, 1));
    b.add(ell(s.belly, 0.0012, 0.0011, 0.002, 0, 0.0022, 0.0006, 0));
    const head = limb(`head${i}`, 0, 0.0042, 0.0024);
    head.add(ell(s.fur, 0.0013, 0.0013, 0.0013, 0, 0, 0, 1));
    const beak = cone(s.accent, 0.0004, 0.0012, 4);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, -0.0002, 0.0011);
    head.add(beak);
    eyes(head, c.ink, 0.00028, 0.0018, 0.0003, 0.0009);
    b.add(head);
    for (const x2 of [-1, 1]) {
      const w = limb(`wing${x2 > 0 ? 'L' : 'R'}${i}`, x2 * 0.0014, 0.0034, 0);
      w.add(ell(s.fur, 0.0026, 0.0004, 0.0016, x2 * 0.0022, 0, -0.0002, 0));
      b.add(w);
    }
    const tail = box(s.fur, 0.0018, 0.0004, 0.0024, 0, 0.0031, -0.0036, 0);
    tail.rotation.x = 0.25;
    b.add(tail);
    for (const x2 of [-1, 1])
      b.add(cyl(s.accent, { radiusTop: 0.00022, height: 0.0014, radial: 3 }, x2 * 0.0006, 0.0007, 0));
    g.add(b);
  }
  return g;
};

/** Builds one fish school from its checked params and colours (a family builder). */
export const buildFishSchool: FamilyBuilder = (p, c) => {
  const count = p.count as number;
  const s = skinOf(c);
  const g = creatureRoot('fish', 1, { members: count });
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const f = limb(`fish${i}`, Math.sin(a) * SCHOOL_RADIUS, 0, Math.cos(a) * SCHOOL_RADIUS);
    f.rotation.y = a + Math.PI / 2;
    f.add(ell(s.fur, 0.0011, 0.0021, 0.0036, 0, 0, 0, 1));
    f.add(ell(s.belly, 0.0008, 0.0011, 0.0026, 0, -0.0009, 0.0004, 0));
    const tail = limb(`tail${i}`, 0, 0, -0.0032);
    const fin = cone(s.accent, 0.0018, 0.0028, 3);
    fin.geometry.scale(0.3, 1, 1);
    fin.rotation.x = -Math.PI / 2;
    tail.add(fin);
    f.add(tail);
    eyes(f, c.ink, 0.00034, 0.0019, 0.0005, 0.0024);
    g.add(f);
  }
  return g;
};

/** Builds one bowl from its checked params and colours (a family builder). */
export const buildBowl: FamilyBuilder = (p, c) => {
  const k = p.size as number;
  const s = skinOf(c);
  const g = new Group();
  const glass = c.clearGlass ?? c.glass;
  // A round bowl with a narrower mouth, open at the top.
  const bowl = spun(
    glass,
    [
      0.0042 * k,
      0.0098 * k,
      0.0056 * k,
      0.0082 * k,
      0.0066 * k,
      0.0052 * k,
      0.0058 * k,
      0.0018 * k,
      0.0032 * k,
      0,
      0,
      0,
    ],
    16,
  );
  g.add(bowl);
  // The water, a little below the rim.
  const water = spun(
    glass,
    [0, 0.0076 * k, 0.0057 * k, 0.0076 * k, 0.0063 * k, 0.0052 * k, 0.0055 * k, 0.0022 * k, 0, 0.002 * k],
    14,
  );
  g.add(water);
  g.add(ell(c.mats.stone, 0.004 * k, 0.0008 * k, 0.004 * k, 0, 0.0012 * k, 0, 0));
  // The goldfish swims round on a spinning arm (only when the bowl's motion includes spin).
  const swim = moving(new Group(), { axis: 'y', speed: 1.4 });
  swim.name = 'limb:swim';
  swim.position.y = 0.0046 * k;
  const fish = new Group();
  fish.position.x = 0.0028 * k;
  fish.add(ell(s.accent, 0.0006 * k, 0.0011 * k, 0.0018 * k, 0, 0, 0, 1));
  const fin = cone(s.accent, 0.0009 * k, 0.0014 * k, 3);
  fin.geometry.scale(0.3, 1, 1);
  fin.rotation.x = -Math.PI / 2;
  fin.position.z = -0.0016 * k;
  fish.add(fin);
  swim.add(fish);
  g.add(swim);
  return g;
};
