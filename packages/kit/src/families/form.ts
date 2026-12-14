/**
 * The parts of a style's shape language that apply to a whole built object, not to one family:
 * rivet markers left out, flat facets, ink outlines. `buildPlanet` calls `applyForm` on every
 * object right after its family built it (before anything sits in its slots), and the tests
 * call it the same way, so the footprint and triangle cost they check are what a planet draws.
 */
import { BackSide, Box3, Mesh, MeshBasicMaterial, Vector3, type Material, type Object3D } from 'three';
import type { StyleSpec } from '../mixer/styles';
import { MARKER_COST } from '../mixer/families';

/** Parts smaller than this (largest side, planet units) get no outline: it would be a blot. */
export const OUTLINE_MIN_SIZE = 0.012;

/** The unlit material of ink outlines (the inside of a slightly larger shell). */
export function outlineMaterial(style: StyleSpec): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ color: style.form.outlineColor, side: BackSide });
  m.name = 'outline';
  return m;
}

const box = new Box3();
const centre = new Vector3();

/** Limits for outline shells of a form (style) object: the cost it may use. */
export interface FormLimits {
  /** The object's promised cost (`FamilySpec.cost`): outline shells only use what is left. */
  cost?: number;
  /** Footprint radius the object must stay inside, flat on the ground (local x, z). */
  reach?: number;
}

const tris = (m: Mesh) =>
  (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3;

/** Triangles of the meshes under `root` plus what its markers will become (as buildPlanet counts). */
function costOf(root: Object3D): number {
  let t = 0;
  root.traverse((o) => {
    if ((o as Mesh).isMesh) t += tris(o as Mesh);
    const mk = o.userData.mark as { kind: keyof typeof MARKER_COST; points: unknown[] } | undefined;
    if (mk) t += MARKER_COST[mk.kind] * mk.points.length;
  });
  return t;
}

/** How far from the y axis a mesh reaches (x, z), in the root's space. */
function meshReach(m: Mesh): number {
  const pos = m.geometry.getAttribute('position');
  const v = new Vector3();
  let r = 0;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
    r = Math.max(r, Math.sqrt(v.x * v.x + v.z * v.z));
  }
  return r;
}

/**
 * Applies the object-wide form of a style to `root` (one object, built at the origin, before
 * slot children are added). `outline` is the material for ink outlines; without it no outline
 * is made.
 *
 * Outlines are shells, so they cost triangles. They go to the largest parts first while
 * `limits.triangles` lasts (a pen drawing also outlines the big shapes and leaves small details
 * light), and a shell is drawn in at the sides where it would leave `limits.reach`.
 */
export function applyForm(
  root: Object3D,
  style: StyleSpec,
  outline?: Material,
  limits: FormLimits = {},
): void {
  const form = style.form;
  if (form.studs === 'none') {
    const drop: Object3D[] = [];
    root.traverse((o) => {
      if (o.userData.mark?.kind === 'rivet') drop.push(o);
    });
    for (const o of drop) o.removeFromParent();
  }
  const meshes: Mesh[] = [];
  root.traverse((o) => {
    if ((o as Mesh).isMesh) meshes.push(o as Mesh);
  });
  if (form.shading === 'flat')
    for (const m of meshes) {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
      g.computeVertexNormals();
      if (g !== m.geometry) m.geometry.dispose();
      m.geometry = g;
    }
  if (form.outline > 0 && outline) {
    const t = form.outline;
    let left = (limits.cost ?? Infinity) - costOf(root);
    const maxReach = limits.reach ?? Infinity;
    root.updateMatrixWorld(true);
    const sized = meshes
      .map((m) => {
        const g = m.geometry;
        g.computeBoundingBox();
        const sz = g.boundingBox!.getSize(new Vector3());
        return { m, size: sz, big: Math.max(sz.x, sz.y, sz.z) };
      })
      .filter((x) => x.big >= OUTLINE_MIN_SIZE)
      .sort((a, b) => b.big - a.big);
    for (const { m, size: sz } of sized) {
      const n = tris(m);
      if (n > left) continue;
      box.copy(m.geometry.boundingBox!);
      box.getCenter(centre);
      // A shell grown by `t` on every side, drawn from the inside: around the part it shows
      // as a dark rim of the same width however the part is turned. Flat parts (a disc, a
      // face) get no growth across their thin side.
      const s = (v: number) => (v < 1e-4 ? 1 : (v + 2 * t) / v);
      const shell = new Mesh(m.geometry, outline);
      shell.name = 'outline';
      shell.userData.outline = true;
      const place = (k: number) => {
        shell.scale.set(1 + (s(sz.x) - 1) * k, s(sz.y), 1 + (s(sz.z) - 1) * k);
        shell.position.set(
          centre.x * (1 - shell.scale.x),
          centre.y * (1 - shell.scale.y),
          centre.z * (1 - shell.scale.z),
        );
        shell.updateMatrixWorld(true);
      };
      m.add(shell);
      place(1);
      if (maxReach < Infinity) {
        const grown = meshReach(shell);
        if (grown > maxReach) {
          const own = meshReach(m);
          // Aim a hair inside the limit, so rounding never puts the rim over it.
          const aim = maxReach - 1e-6;
          place(own < aim ? (aim - own) / (grown - own) : 0);
          if (meshReach(shell) > aim) {
            shell.removeFromParent();
            continue;
          }
        }
      }
      left -= n;
    }
  }
}
