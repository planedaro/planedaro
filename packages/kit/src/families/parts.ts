/**
 * What every family builder gets, and small helpers they share. A builder never picks a
 * material or colour itself: it asks the context for a role ("wall", "trim") from the style.
 *
 * Markers: rivets, lights and steam vents are not built per object. A builder leaves a marker
 * (an empty Object3D with points) and the planet builder gathers all markers into one
 * instanced mesh per kind after placing everything. That keeps a whole town at a few draw calls.
 */
import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  LatheGeometry,
  Mesh,
  Matrix4,
  Object3D,
  Quaternion,
  Vector2,
  Vector3,
  type Material,
} from 'three';
import type { Rng } from '../core/rng';
import type { MaterialRole, StyleSpec } from '../mixer/styles';
import type { Params } from '../mixer/families';
import type { PlanetNode } from '../core/recipe';
import type { Surface } from '../mixer/surface';
import { placeOnSurface } from '../craft/place';
import { boxUV, cylinderUV, roundedBox, roundedCylinder, type CylinderOptions } from '../shapes/index';

/** What a family builder gets: materials per role, the seeded RNG, the style and helpers. */
export interface FamilyContext {
  /** One material per role, painted in the planet's colours. */
  mats: Record<MaterialRole, Material>;
  /** Lit window glass (glows at night) and unlit glass. */
  glass: Material;
  darkGlass: Material;
  /** Clock faces (softly lit at night) and the dark ink of hands and ticks. */
  face: Material;
  ink: Material;
  style: StyleSpec;
  /** Seeded per node, so one object never changes another. */
  rng: Rng;
  /** Hull radius. */
  radius: number;
  /** 0.4: the ground of a planet that is not a smooth ball; connectors follow it (see `overGround`). */
  ground?: Pick<Surface, 'radius' | 'up' | 'point'>;
  /** The node being built. */
  node: PlanetNode;
  /** For connectors: where the two ends meet the ground, as unit vectors (see `connectorEnds`). */
  ends?: [Vector3, Vector3];
  /**
   * For creatures (K7): their coat (fur, feathers, shell), the lighter belly and a small accent
   * (nose, beak, eyes of an owl), painted in the style's figurine material. Without it (tests,
   * a site's own context) creatures fall back to the wallAlt, stone and trim roles.
   */
  skin?: { fur: Material; belly: Material; accent: Material };
  /** See-through glass (a fish bowl). Without it the bowl uses the unlit glass. */
  clearGlass?: Material;
}

/** Builds one object from read parameters. Standing families build in local space (y up, front +z). */
export type FamilyBuilder = (p: Params, ctx: FamilyContext) => Object3D;

/** Kinds of marker a builder can leave for the craft pass: rivet, light or steam. */
export type MarkKind = 'rivet' | 'light' | 'steam';

/** Leaves a marker for rivets, lights or steam vents at local points of `parent`. */
export function mark(parent: Object3D, kind: MarkKind, points: Vector3[]): void {
  if (!points.length) return;
  const m = new Object3D();
  m.name = `mark:${kind}`;
  m.userData.mark = { kind, points };
  parent.add(m);
}

/** The point `h` above the ground in unit direction `v` (a new vector). */
export function overGround(c: FamilyContext, v: Vector3, h: number): Vector3 {
  if (!c.ground) return v.clone().multiplyScalar(c.radius + h);
  return new Vector3(...c.ground.point([v.x, v.y, v.z], h));
}

/** Stands a part of a connector on the ground in unit direction `v`, turned by `rot` turns. */
export function standAt(c: FamilyContext, o: Object3D, v: Vector3, h = 0, rot = 0): Object3D {
  let lon = Math.atan2(v.x, v.z) / (Math.PI * 2);
  if (lon < 0) lon += 1;
  placeOnSurface(o, lon, Math.asin(Math.max(-1, Math.min(1, v.y))) / Math.PI + 0.5, c.radius, rot, h);
  if (c.ground) {
    o.position.copy(overGround(c, v, h));
    const lean = new Quaternion().setFromUnitVectors(v, new Vector3(...c.ground.up([v.x, v.y, v.z])));
    o.quaternion.premultiply(lean);
  }
  return o;
}

/** Marks a part that moves (never baked). `spin` turns it around a local axis. */
export function moving(o: Object3D, spin?: { axis: 'x' | 'y' | 'z'; speed: number }): Object3D {
  o.userData.moving = true;
  if (spin) o.userData.spin = spin;
  return o;
}

/** A face of a box: +x, -x, +y, -y, +z, -z (the order of BoxGeometry's groups). */
export type BoxFace = 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz';
const BOX_FACES: readonly BoxFace[] = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];

/**
 * A rounded box with box UVs, centred at (x, y, z). Tiny parts get fewer segments. `hidden`
 * names faces that sit against or inside another part (the back of a window frame against the
 * wall): they are left out, since nobody can see them. Only plain boxes can leave faces out,
 * so a box with hidden faces has no bevel.
 */
export function box(
  mat: Material,
  w: number,
  h: number,
  d: number,
  x = 0,
  y = 0,
  z = 0,
  radius = 0.003,
  hidden: readonly BoxFace[] = [],
): Mesh {
  // With the whole planet in view one planet unit is about 500 px, so a bevel under 0.002
  // (or on a part thinner than 0.005) is under a pixel: those parts are plain boxes and
  // spend their triangles elsewhere. Small parts get one bevel segment.
  const t = Math.min(w, h, d);
  let geo: BufferGeometry;
  if (t < 0.005 || radius < 0.002 || hidden.length) {
    geo = new BoxGeometry(w, h, d);
    if (hidden.length) {
      const index = geo.index!;
      const keep: number[] = [];
      geo.groups.forEach((grp, i) => {
        if (hidden.includes(BOX_FACES[i]!)) return;
        for (let k = grp.start; k < grp.start + grp.count; k++) keep.push(index.getX(k));
      });
      geo.setIndex(keep);
      geo.clearGroups();
    }
  } else geo = roundedBox(w, h, d, radius, t < 0.015 ? 1 : 2);
  const m = new Mesh(boxUV(geo, 0.25), mat);
  m.position.set(x, y, z);
  return m;
}

/** A rounded cylinder centred at (x, y, z). `wrap` uses cylindrical UVs (plates wrap around). */
export function cyl(mat: Material, o: CylinderOptions, x = 0, y = 0, z = 0, wrap = false): Mesh {
  // Same rule as boxes: rods thinner than 0.004 (posts, finials, stems) have no visible bevel.
  const thin = Math.max(o.radiusTop, o.radiusBottom ?? o.radiusTop) < 0.004;
  const g = thin
    ? new CylinderGeometry(o.radiusTop, o.radiusBottom ?? o.radiusTop, o.height, o.radial ?? 8, 1, o.openTop)
    : roundedCylinder({ bevel: 0.002, ...o });
  const m = new Mesh(wrap ? cylinderUV(g, 0.12) : boxUV(g, 0.25), mat);
  m.position.set(x, y, z);
  return m;
}

/**
 * A lathe from a profile [r0, y0, r1, y1, …] given top to bottom. LatheGeometry faces outwards
 * only for a profile that runs bottom to top, so the points are turned around here.
 */
export function spun(mat: Material, profile: number[], segments = 32, wrap = false): Mesh {
  const pts: Vector2[] = [];
  for (let i = 0; i + 1 < profile.length; i += 2)
    pts.push(new Vector2(Math.max(0, profile[i]!), profile[i + 1]));
  pts.reverse();
  const g = new LatheGeometry(pts, segments);
  g.computeVertexNormals();
  return new Mesh(wrap ? cylinderUV(g, 0.12) : boxUV(g, 0.25), mat);
}

/** A hemisphere-like dome of radius `r` sitting on y = 0. */
export function dome(mat: Material, r: number, steps = 8, segments = 32, wrap = true): Mesh {
  const prof: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (Math.PI / 2) * (1 - i / steps);
    prof.push(Math.cos(a) * r, Math.sin(a) * r);
  }
  return spun(mat, prof, segments, wrap);
}

/**
 * A four-sided pyramid roof w × d at the base and `h` high, base on y = 0, with flat faces
 * (shading stays crisp along the hips).
 */
export function pyramid(mat: Material, w: number, d: number, h: number): Mesh {
  // Bottom to top, so the faces point outwards (the base closes it underneath).
  const g = new LatheGeometry([new Vector2(0, 0), new Vector2(Math.SQRT1_2, 0), new Vector2(0, 1)], 4);
  g.rotateY(Math.PI / 4);
  g.scale(w, h, d);
  const flat: BufferGeometry = g.toNonIndexed();
  g.dispose();
  flat.computeVertexNormals();
  return new Mesh(boxUV(flat, 0.25), mat);
}

/** `count` points on a horizontal circle of radius `r` at height `y`. */
export function circle(r: number, y: number, count: number): Vector3[] {
  const out: Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    out.push(new Vector3(Math.sin(a) * r, y, Math.cos(a) * r));
  }
  return out;
}

/** Sides of a round part: the style's own count when it has one (faceted styles), else `own`. */
export function radialOf(c: FamilyContext, own: number): number {
  return c.style.form.radial || own;
}

/** Rivet spacing for the style: busier styles put rivets closer together. */
export function rivetStep(style: StyleSpec): number {
  return style.rivetSpacing * (1.6 - style.detail);
}

/** A gear outline with `teeth` teeth, outer radius `ro`. */
export function gearOutline(teeth: number, ro: number): number[] {
  const ri = ro * 0.8;
  const out: number[] = [];
  const steps = teeth * 4;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const r = i % 4 === 1 || i % 4 === 2 ? ro : ri;
    out.push(Math.cos(a) * r, Math.sin(a) * r);
  }
  return out;
}

/**
 * Removes the triangles that lie flat on the ground facing down (normal y < -0.9, centre below
 * `y` in the object's own space). They are never seen, since the planet is under them, but
 * still cost the GPU. Lesson learned: count hidden triangles and drop them where it is safe.
 */
export function dropGroundFaces(root: Object3D, y = 0.004): void {
  root.updateMatrixWorld(true);
  const toRoot = new Matrix4().copy(root.matrixWorld).invert();
  const m = new Matrix4();
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const n = new Vector3();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const geo = mesh.geometry;
    const pos = geo.getAttribute('position');
    const idx = geo.index;
    const count = idx ? idx.count : pos.count;
    m.multiplyMatrices(toRoot, mesh.matrixWorld);
    const keep: number[] = [];
    let dropped = 0;
    for (let i = 0; i < count; i += 3) {
      const [i0, i1, i2] = idx ? [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)] : [i, i + 1, i + 2];
      a.fromBufferAttribute(pos, i0).applyMatrix4(m);
      b.fromBufferAttribute(pos, i1).applyMatrix4(m);
      c.fromBufferAttribute(pos, i2).applyMatrix4(m);
      n.subVectors(b, a).cross(c.clone().sub(a));
      const len = n.length();
      if (len > 1e-12 && n.y / len < -0.9 && (a.y + b.y + c.y) / 3 < y) dropped++;
      else keep.push(i0, i1, i2);
    }
    if (!dropped) return;
    geo.setIndex(keep);
    geo.clearGroups();
  });
}
