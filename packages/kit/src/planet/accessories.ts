/**
 * Accessories (K14): things the whole planet wears. They do not stand in a surface cell; each is
 * built around the planet itself, in the planet's own frame (north pole +y, front +z):
 *
 *  - on the head (north pole): top hat, beanie, crown, party hat, wizard hat, flower crown,
 *    antennae;
 *  - over the ears (the sides, ±x) with a band over the top: headphones, earmuffs;
 *  - at the neck (below the equator): scarf, bow tie;
 *  - on the face (front, a little above the equator): glasses.
 *
 * An accessory rests on the hull, as a hat rests on a head. What stands where it rests is under
 * it: the planet builder leaves those objects out (`accessoryCovers`), so no tower pokes through
 * a brim and no house through a scarf. The recipe keeps them; take the hat off and they are back.
 *
 * Every accessory is drawn from the style: its parts use the style's roles (trim, metal, wood,
 * foliage) and a matte or glossy paint in the accessory's colour, the style's form pass adds
 * outlines and flat facets, and lit points (the crown's jewels, the antennae's tips, the wizard
 * hat's stars, the headphones' lights) join the planet's night lights.
 */
import {
  BufferGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Matrix4,
  Mesh,
  Object3D,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Material,
} from 'three';
import { ACCESSORY_PLACES, type AccessoryPlace } from '../core/catalog';
import type { Accessory } from '../core/recipe';
import { lathe, tube } from '../shapes/primitives';
import { boxUV } from '../shapes/uv';
import { mark } from '../families/parts';
import type { MaterialRole } from '../mixer/styles';

/** The usual colour of each accessory (when the recipe leaves `color` null). */
export const ACCESSORY_COLORS: Record<string, string> = {
  headphones: '#2b2f3a',
  earmuffs: '#e9e2d6',
  'top-hat': '#26232b',
  beanie: '#c0463c',
  crown: '#e3b53c',
  'party-hat': '#ef6f9f',
  'wizard-hat': '#3d3f8f',
  'flower-crown': '#f4f0e6',
  antennae: '#6ad19b',
  scarf: '#d2793a',
  'bow-tie': '#b8263a',
  glasses: '#2a2420',
};

/** Latitude of the neck (scarf, bow tie) and of the eyes (glasses), in radians. */
const NECK_LAT = -0.3;
const EYE_LAT = 0.16;
/** The sides where the ears are: a little above the equator. */
const EAR_UP = 0.25;

/** What the accessory builder gets from the planet builder. */
export interface AccessoryContext {
  /** Hull radius. */
  R: number;
  /** The style's painted roles (trim, metal, wood, foliage, …). */
  mats: Record<MaterialRole, Material>;
  /** A paint in one colour, as the style paints a figurine (matte or glossy). */
  paint(color: string): Material;
  /** See-through glass (the lenses). */
  glass: Material;
}

/** One accessory as built: its object, triangles and how far it reaches from the centre. */
export interface BuiltAccessory {
  kind: string;
  object: Object3D;
  triangles: number;
  /** Farthest point from the planet's centre. */
  reach: number;
}

/** The unit direction at latitude `lat` (radians) on the front (+z) meridian. */
function front(lat: number): Vector3 {
  return new Vector3(0, Math.sin(lat), Math.cos(lat));
}

/** Angle (radians) between the unit vector `u` and the north pole. */
const polar = (u: Vector3) => Math.acos(Math.max(-1, Math.min(1, u.y)));

/**
 * Whether an object standing at unit direction `u` would be under the accessory (inside a
 * hat, under a brim, an ear cup, the band of headphones, a scarf, behind the glasses). The
 * planet builder leaves such objects out.
 */
export function accessoryCovers(a: Accessory, u: Vector3): boolean {
  // Into the accessory's own frame (it is tilted about z).
  const v = u
    .clone()
    .normalize()
    .applyAxisAngle(new Vector3(0, 0, 1), -a.tilt * Math.PI * 2);
  const ear = (side: number) => v.angleTo(new Vector3(side, EAR_UP, 0).normalize()) < 0.27;
  const band = () => Math.abs(v.z) < 0.07 && v.y > 0;
  switch (a.kind) {
    case 'top-hat':
      return polar(v) < Math.asin(0.44 * 1.02) + 0.03;
    case 'beanie':
      return polar(v) < 0.7;
    case 'crown':
      return Math.abs(polar(v) - Math.asin(0.3)) < 0.07;
    case 'party-hat':
      return polar(v) < Math.asin(0.22) + 0.04;
    case 'wizard-hat':
      return polar(v) < Math.asin(0.46 * 1.02) + 0.03;
    case 'flower-crown':
      return Math.abs(polar(v) - 0.42) < 0.09;
    case 'antennae':
      return [-1, 1].some((s) => v.angleTo(new Vector3(s * 0.22, 1, 0).normalize()) < 0.06);
    case 'headphones':
    case 'earmuffs':
      return ear(-1) || ear(1) || band();
    case 'scarf':
      return Math.abs(Math.asin(Math.max(-1, Math.min(1, v.y))) - NECK_LAT) < 0.12;
    case 'bow-tie':
      return v.angleTo(front(NECK_LAT - 0.02)) < 0.16;
    case 'glasses':
      return v.angleTo(front(EYE_LAT)) < 0.42;
    default:
      return extras.get(a.kind)?.covers?.(v) ?? false;
  }
}

/** Builds one accessory, or null for a kind this version cannot draw. */
export function buildAccessory(a: Accessory, ctx: AccessoryContext): BuiltAccessory | null {
  const extra = extras.get(a.kind);
  const make: Builder | undefined = BUILDERS[a.kind] ?? extra?.build;
  if (!make) return null;
  // A hair above the hull.
  const rr = ctx.R + 0.004;
  const color = a.color ?? ACCESSORY_COLORS[a.kind] ?? '#888888';
  const g = new Group();
  g.name = `accessory:${a.kind}`;
  make(g, { ...ctx, rr, color, main: ctx.paint(color) });
  // A jaunty tilt to the side (about the axis from the centre towards the viewer).
  g.rotation.z = a.tilt * Math.PI * 2;
  g.updateMatrixWorld(true);
  let triangles = 0;
  let reach = 0;
  const v = new Vector3();
  g.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const geo = m.geometry;
    triangles += (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3;
    const p = geo.getAttribute('position');
    for (let i = 0; i < p.count; i++)
      reach = Math.max(reach, v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).length());
  });
  return { kind: a.kind, object: g, triangles, reach };
}

/** What a builder of an accessory gets: the context, its colour and where it rests. */
export interface AccessoryKit extends AccessoryContext {
  /** Radius of the sphere the accessory rests on (hull plus what stands there). */
  rr: number;
  /** The accessory's colour (`main` is a paint in it). */
  color: string;
  main: Material;
}

/** Adds the parts of an accessory to `g`, in the planet's own frame (pole +y, front +z). */
export type AccessoryBuilder = (g: Group, k: AccessoryKit) => void;
type Builder = AccessoryBuilder;

/** An accessory from outside the kit's own list (a content pack). */
export interface AccessorySpec {
  id: string;
  places: readonly AccessoryPlace[];
  /** Its usual colour. */
  color: string;
  build: AccessoryBuilder;
  /**
   * Whether an object at unit direction `v` (the accessory's own frame) is under it; the planet
   * builder leaves those out. Default: nothing is.
   */
  covers?(v: Vector3): boolean;
}

const extras = new Map<string, AccessorySpec>();

/** Adds an accessory's places, colour and builder (`registerPack()` does it for a pack). */
export function registerAccessory(spec: AccessorySpec): void {
  ACCESSORY_PLACES[spec.id] = spec.places;
  ACCESSORY_COLORS[spec.id] = spec.color;
  extras.set(spec.id, spec);
}

/** A mesh with box UVs (painted roles tile across it like every other object). */
function piece(g: Object3D, geo: BufferGeometry, mat: Material): Mesh {
  const m = new Mesh(boxUV(geo, 0.25), mat);
  g.add(m);
  return m;
}

/** Height on the north pole's axis where a circle of radius `r` meets the sphere of radius `rr`. */
function capY(rr: number, r: number): number {
  return Math.sqrt(Math.max(0, rr * rr - r * r));
}

/**
 * A brim as a profile for `spin`: from radius `r0` to `r1` it lies on the head (the sphere of
 * radius `rr`), `thick` thick, its edge turned up by `curl` (down when negative).
 */
function brim(rr: number, r0: number, r1: number, thick: number, curl: number): number[] {
  const n = 8;
  const under: number[] = [];
  const over: number[] = [];
  for (let i = 0; i <= n; i++) {
    const r = r0 + ((r1 - r0) * i) / n;
    const lift = curl * Math.pow(i / n, 3);
    under.push(r, capY(rr, r) + lift);
    over.push(r, capY(rr + thick, r) + lift);
  }
  // Out along the underside, round the edge, back along the top.
  const back: number[] = [];
  for (let i = over.length - 2; i >= 0; i -= 2) back.push(over[i]!, over[i + 1]!);
  return [...under, r1 * 1.01, (under[under.length - 1]! + back[1]!) / 2, ...back];
}

/** A profile [r0, y0, …] bottom to top, spun round the y axis. */
function spin(profile: number[], segments = 32): BufferGeometry {
  return lathe(profile, { segments });
}

/** A ring lying on the head: torus round the y axis at height y. */
function headRing(r: number, tubeR: number, y: number, radial = 8, segs = 48): BufferGeometry {
  const t = new TorusGeometry(r, tubeR, radial, segs);
  t.rotateX(Math.PI / 2);
  t.translate(0, y, 0);
  return t;
}

/** Points on the sphere of radius `rr` from polar angle a0 to a1 in the x–y plane (the head band). */
function bandPoints(rr: number, a0: number, a1: number, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push(Math.sin(a) * rr, Math.cos(a) * rr, 0);
  }
  return out;
}

const BUILDERS: Record<string, Builder> = {
  'top-hat'(g, k) {
    const b = k.R * 0.44;
    const c = k.R * 0.27;
    // The crown stands where it meets the head; the brim follows the head's curve.
    const yc = capY(k.rr, c);
    const h = k.R * 0.5;
    piece(g, spin(brim(k.rr, c * 0.96, b, k.R * 0.03, k.R * 0.03)), k.main);
    piece(
      g,
      spin([
        c,
        yc - k.R * 0.005,
        c * 0.99,
        yc + h * 0.85,
        c * 1.04,
        yc + h,
        c * 0.6,
        yc + h + 0.001,
        0,
        yc + h + 0.002,
      ]),
      k.main,
    );
    piece(g, spin([c * 1.015, yc + k.R * 0.01, c * 1.015, yc + k.R * 0.1]), k.mats.trim);
  },
  beanie(g, k) {
    // A knitted cap hugging the head down to the cuff, a folded cuff, a pompom on top.
    const prof: number[] = [];
    const top = 0.64;
    for (let i = 0; i <= 10; i++) {
      const a = top * (1 - i / 10);
      // Snug at the cuff, rising into a soft dome towards the top.
      const rise = (1 - a / top) ** 2;
      const rr = k.rr * 1.02 + k.R * (0.03 * Math.sin((i / 10) * Math.PI) + 0.16 * rise);
      prof.push(Math.sin(a) * rr, Math.cos(a) * rr);
    }
    const cap = spin(prof, 36);
    // Knit ribs: the cap breathes in and out round the head.
    const p = cap.getAttribute('position');
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const rib = 1 + 0.012 * Math.cos(Math.atan2(v.z, v.x) * 18);
      p.setXYZ(i, v.x * rib, v.y, v.z * rib);
    }
    cap.computeVertexNormals();
    piece(g, cap, k.main);
    const ca = top - 0.06;
    piece(g, headRing(Math.sin(ca) * k.rr * 1.03, k.R * 0.045, Math.cos(ca) * k.rr * 1.03, 8, 48), k.main);
    const pom = new IcosahedronGeometry(k.R * 0.1, 1);
    pom.translate(0, k.rr * 1.02 + k.R * 0.24, 0);
    piece(g, pom, k.mats.wallAlt);
  },
  crown(g, k) {
    const r = k.R * 0.3;
    const y0 = capY(k.rr, r);
    const h = k.R * 0.2;
    const points = 7;
    const band = new CylinderGeometry(r * 1.05, r, h, points * 6, 3, true);
    band.translate(0, y0 + h / 2, 0);
    // The top edge rises into points.
    const p = band.getAttribute('position');
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const t = (v.y - y0) / h;
      if (t > 0.6) {
        const ang = Math.atan2(v.z, v.x);
        const spike = Math.pow(Math.abs(Math.cos((ang * points) / 2)), 3);
        p.setY(i, v.y + (spike * h * 0.9 * (t - 0.6)) / 0.4);
      }
    }
    band.computeVertexNormals();
    piece(g, band, k.main);
    for (let i = 0; i < points; i++) {
      const ang = (i / points) * Math.PI * 2;
      const tip = new Vector3(Math.cos(ang) * r * 1.05, y0 + h * 1.9, Math.sin(ang) * r * 1.05);
      const ball = new SphereGeometry(k.R * 0.022, 8, 6);
      ball.translate(tip.x, tip.y, tip.z);
      piece(g, ball, k.main);
    }
    // Jewels round the band, lit at night.
    const jewels: Vector3[] = [];
    for (let i = 0; i < points; i++) {
      const ang = ((i + 0.5) / points) * Math.PI * 2;
      jewels.push(new Vector3(Math.cos(ang) * r * 1.07, y0 + h * 0.45, Math.sin(ang) * r * 1.07));
    }
    const holder = new Object3D();
    g.add(holder);
    mark(holder, 'light', jewels);
  },
  'party-hat'(g, k) {
    const r = k.R * 0.22;
    const y0 = capY(k.rr, r);
    const h = k.R * 0.58;
    const cone = new CylinderGeometry(0.002, r, h, 28, 6, true);
    cone.translate(0, y0 + h / 2, 0);
    piece(g, cone, k.main);
    // Stripes: two thin rings in the trim.
    for (const t of [0.25, 0.55])
      piece(g, headRing(r * (1 - t) + 0.002, k.R * 0.012, y0 + h * t, 6, 28), k.mats.wallAlt);
    const pom = new IcosahedronGeometry(k.R * 0.06, 1);
    pom.translate(0, y0 + h + k.R * 0.03, 0);
    piece(g, pom, k.mats.wallAlt);
  },
  'wizard-hat'(g, k) {
    const b = k.R * 0.46;
    const c = k.R * 0.3;
    const y0 = capY(k.rr, c);
    const h = k.R * 0.78;
    piece(g, spin(brim(k.rr, c * 0.96, b, k.R * 0.025, -k.R * 0.015)), k.main);
    const cone = new CylinderGeometry(0.002, c, h, 28, 10);
    cone.translate(0, h / 2, 0);
    // The tip bends over to one side.
    const p = cone.getAttribute('position');
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const t = v.y / h;
      p.setXYZ(i, v.x + Math.pow(t, 2.4) * k.R * 0.32, v.y * (1 - 0.12 * t * t) + y0, v.z);
    }
    cone.computeVertexNormals();
    piece(g, cone, k.main);
    piece(g, headRing(c * 1.0, k.R * 0.02, y0 + k.R * 0.05, 6, 36), k.mats.trim);
    // Little stars on the cone, lit at night.
    const stars: Vector3[] = [];
    for (let i = 0; i < 4; i++) {
      const t = 0.18 + i * 0.16;
      const ang = 0.6 + i * 1.7;
      const rad = c * (1 - t) + 0.003;
      stars.push(
        new Vector3(
          Math.cos(ang) * rad + Math.pow(t, 2.4) * k.R * 0.32,
          y0 + t * h * (1 - 0.12 * t * t),
          Math.sin(ang) * rad,
        ),
      );
    }
    const holder = new Object3D();
    g.add(holder);
    mark(holder, 'light', stars);
  },
  'flower-crown'(g, k) {
    const a = 0.42;
    const r = Math.sin(a) * k.rr * 1.02;
    const y = Math.cos(a) * k.rr * 1.02;
    piece(g, headRing(r, k.R * 0.028, y, 6, 48), k.mats.foliage);
    const n = 9;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2;
      const at = new Vector3(Math.cos(ang) * r, y + k.R * 0.02, Math.sin(ang) * r);
      // Five petals round a heart.
      for (let j = 0; j < 5; j++) {
        const pa = (j / 5) * Math.PI * 2;
        const petal = new SphereGeometry(k.R * 0.046, 6, 4);
        petal.scale(1, 0.45, 1);
        petal.translate(at.x + Math.cos(pa) * k.R * 0.05, at.y, at.z + Math.sin(pa) * k.R * 0.05);
        piece(g, petal, k.main);
      }
      const heart = new SphereGeometry(k.R * 0.03, 6, 4);
      heart.translate(at.x, at.y + k.R * 0.01, at.z);
      piece(g, heart, k.mats.roof);
    }
  },
  antennae(g, k) {
    const tips: Vector3[] = [];
    for (const side of [-1, 1]) {
      const base = new Vector3(side * 0.22, 1, 0).normalize().multiplyScalar(k.rr - k.R * 0.02);
      const out = new Vector3(side * 0.5, 1, 0.05).normalize();
      const mid = base
        .clone()
        .addScaledVector(out, k.R * 0.22)
        .add(new Vector3(0, k.R * 0.04, 0));
      const tip = base
        .clone()
        .addScaledVector(out, k.R * 0.42)
        .add(new Vector3(side * k.R * 0.05, 0, 0));
      piece(
        g,
        tube([base.x, base.y, base.z, mid.x, mid.y, mid.z, tip.x, tip.y, tip.z], {
          radius: k.R * 0.014,
          radialSegments: 6,
          segments: 10,
        }),
        k.mats.metal,
      );
      const ball = new IcosahedronGeometry(k.R * 0.055, 1);
      ball.translate(tip.x, tip.y, tip.z);
      piece(g, ball, k.main);
      tips.push(tip.clone().add(new Vector3(0, k.R * 0.06, 0)));
    }
    const holder = new Object3D();
    g.add(holder);
    mark(holder, 'light', tips);
  },
  headphones(g, k) {
    const cup = (side: number) => {
      const at = new Vector3(side, EAR_UP, 0).normalize().multiplyScalar(k.rr);
      const turn = new Matrix4().makeRotationZ((side * Math.PI) / 2 - side * Math.atan2(EAR_UP, 1));
      const shell = new CylinderGeometry(k.R * 0.2, k.R * 0.22, k.R * 0.13, 28, 1);
      shell.applyMatrix4(turn);
      shell.translate(at.x + side * k.R * 0.115, at.y, at.z);
      piece(g, shell, k.main);
      const pad = new TorusGeometry(k.R * 0.17, k.R * 0.045, 8, 28);
      pad.rotateY(Math.PI / 2);
      pad.applyMatrix4(new Matrix4().makeRotationZ(-side * Math.atan2(EAR_UP, 1)));
      // The cushion rests on the hull (its inner side just touches it).
      pad.translate(at.x + side * k.R * 0.045, at.y, at.z);
      piece(g, pad, k.mats.wallAlt);
      const led = new Object3D();
      g.add(led);
      mark(led, 'light', [new Vector3(at.x + side * k.R * 0.19, at.y + k.R * 0.06, at.z + k.R * 0.12)]);
    };
    cup(-1);
    cup(1);
    const ar = k.rr + k.R * 0.06;
    const lim = Math.PI / 2 - Math.atan2(EAR_UP, 1) - 0.12;
    piece(
      g,
      tube(bandPoints(ar, -lim, lim, 16), { radius: k.R * 0.035, radialSegments: 8, segments: 40 }),
      k.main,
    );
    piece(
      g,
      tube(bandPoints(ar + k.R * 0.035, -0.5, 0.5, 8), {
        radius: k.R * 0.022,
        radialSegments: 8,
        segments: 20,
      }),
      k.mats.wallAlt,
    );
  },
  earmuffs(g, k) {
    const ar = k.rr + k.R * 0.02;
    const lim = Math.PI / 2 - Math.atan2(EAR_UP, 1) - 0.15;
    piece(
      g,
      tube(bandPoints(ar, -lim, lim, 16), { radius: k.R * 0.02, radialSegments: 6, segments: 36 }),
      k.mats.metal,
    );
    for (const side of [-1, 1]) {
      const at = new Vector3(side, EAR_UP, 0).normalize().multiplyScalar(k.rr + k.R * 0.08);
      const puff = new IcosahedronGeometry(k.R * 0.17, 2);
      const p = puff.getAttribute('position');
      const v = new Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const fluff = 1 + 0.08 * Math.sin(v.x * 90) * Math.cos(v.y * 80 + v.z * 70);
        p.setXYZ(i, v.x * fluff * 0.7, v.y * fluff, v.z * fluff);
      }
      puff.computeVertexNormals();
      puff.translate(at.x, at.y, at.z);
      piece(g, puff, k.main);
    }
  },
  scarf(g, k) {
    // Round the neck: below the equator, a wavy knitted roll and two tails at the front.
    const lat = NECK_LAT;
    const y = Math.sin(lat) * k.rr;
    // The roll rests on the hull: its inner side just touches it.
    const r = Math.cos(lat) * k.rr + k.R * 0.075;
    const roll = new TorusGeometry(r, k.R * 0.075, 10, 72);
    roll.rotateX(Math.PI / 2);
    const p = roll.getAttribute('position');
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const ang = Math.atan2(v.z, v.x);
      p.setY(i, v.y * (1 + 0.15 * Math.sin(ang * 22)) + Math.sin(ang * 2) * k.R * 0.02);
    }
    roll.computeVertexNormals();
    roll.translate(0, y, 0);
    piece(g, roll, k.main);
    // A knot at the front and two tails lying on the planet below it.
    const knotAt = front(lat).multiplyScalar(k.rr + k.R * 0.13);
    const knot = new IcosahedronGeometry(k.R * 0.085, 1);
    knot.scale(1.15, 0.9, 0.8);
    knot.translate(knotAt.x, knotAt.y, knotAt.z);
    piece(g, knot, k.main);
    for (const [dx, len] of [
      [-0.05, 0.42],
      [0.07, 0.34],
    ] as const) {
      const pts: number[] = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6;
        const la = lat - 0.06 - t * len;
        const lo = dx + t * dx * 0.8;
        const rad = k.rr + k.R * 0.055;
        pts.push(Math.cos(la) * Math.sin(lo) * rad, Math.sin(la) * rad, Math.cos(la) * Math.cos(lo) * rad);
      }
      const tail = tube(pts, { radius: k.R * 0.05, radialSegments: 8, segments: 12 });
      piece(g, tail, k.main);
    }
  },
  'bow-tie'(g, k) {
    const dir = front(NECK_LAT - 0.02);
    const at = dir.clone().multiplyScalar(k.rr + k.R * 0.04);
    const holder = new Group();
    holder.position.copy(at);
    holder.lookAt(at.clone().multiplyScalar(2));
    g.add(holder);
    for (const side of [-1, 1]) {
      const wing = new CylinderGeometry(k.R * 0.03, k.R * 0.14, k.R * 0.22, 4, 1);
      wing.rotateZ((-side * Math.PI) / 2);
      wing.scale(1, 1, 0.35);
      wing.translate(side * k.R * 0.12, 0, 0);
      piece(holder, wing, k.main);
    }
    const knot = new SphereGeometry(k.R * 0.055, 10, 8);
    knot.scale(1, 1.1, 0.7);
    piece(holder, knot, k.main);
  },
  glasses(g, k) {
    const dir = front(EYE_LAT);
    const at = dir.clone().multiplyScalar(k.rr + k.R * 0.05);
    const holder = new Group();
    holder.position.copy(at);
    holder.lookAt(at.clone().multiplyScalar(2));
    g.add(holder);
    const lens = k.R * 0.16;
    const gap = k.R * 0.2;
    for (const side of [-1, 1]) {
      const rim = new TorusGeometry(lens, k.R * 0.018, 6, 32);
      rim.translate(side * gap, 0, 0);
      piece(holder, rim, k.main);
      const glass = new CylinderGeometry(lens, lens, 0.002, 28);
      glass.rotateX(Math.PI / 2);
      glass.translate(side * gap, 0, 0);
      piece(holder, glass, k.glass);
    }
    piece(
      holder,
      tube([-gap + lens, 0.01, 0, 0, k.R * 0.04, 0.01, gap - lens, 0.01, 0], {
        radius: k.R * 0.014,
        radialSegments: 6,
        segments: 8,
      }),
      k.main,
    );
    // The arms run back round the head towards the ears, just above the hull.
    holder.updateMatrix();
    for (const side of [-1, 1]) {
      const hinge = new Vector3(side * (gap + lens), 0, 0).applyMatrix4(holder.matrix);
      const rad = Math.max(hinge.length(), k.rr + k.R * 0.03);
      const pts: number[] = [];
      for (let i = 0; i <= 8; i++) {
        const p = hinge.clone().applyAxisAngle(new Vector3(0, 1, 0), side * (i / 8) * 1.1);
        p.setLength(rad);
        pts.push(p.x, p.y, p.z);
      }
      piece(g, tube(pts, { radius: k.R * 0.012, radialSegments: 5, segments: 14 }), k.main);
    }
  },
};
