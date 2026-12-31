/**
 * The lines of a family tree (0.4): one thin arc from each parent to its child, in the parent's
 * colour at one end and the child's at the other, with a soft pulse that runs from parent to child
 * along the galaxy clock. All arcs are one mesh, one draw call.
 *
 * An arc is a flat ribbon turned to the camera and about two pixels wide at any distance: a plain
 * GPU line is always one pixel, which all but disappears on a dense screen.
 */
import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  type Camera,
  Vector3,
} from 'three';
import type { FamilyLink } from '../core/family';

/** Pieces of one arc. */
const PIECES = 20;
/** Half the width of an arc per unit of distance from the camera. */
const HALF_WIDTH = 0.0011;
/** How far an arc rises over the orbits, as a share of its length. */
const RISE = 0.22;

/** The drawn lines of a family tree. */
export interface FamilyLines {
  object: Mesh;
  /**
   * Follows the planets. `focused` (-1: none) brightens the lines of that planet's own family, its
   * ancestors and descendants, and dims the others.
   */
  update(at: (planet: number) => Vector3, camera: Camera, clock: number, focused: number): void;
  dispose(): void;
}

/** A planet with all its ancestors and all its descendants (not its partners or cousins). */
export function bloodline(links: readonly FamilyLink[], planet: number): Set<number> {
  const out = new Set([planet]);
  const walk = (from: 'child' | 'parent', to: 'child' | 'parent') => {
    const todo = [planet];
    const seen = new Set(todo);
    while (todo.length) {
      const i = todo.pop()!;
      for (const l of links)
        if (l[from] === i && !seen.has(l[to])) {
          seen.add(l[to]);
          out.add(l[to]);
          todo.push(l[to]);
        }
    }
  };
  walk('child', 'parent');
  walk('parent', 'child');
  return out;
}

/** Makes the lines for `links`; `colors` holds one colour per planet. */
export function makeFamilyLines(links: readonly FamilyLink[], colors: readonly Color[]): FamilyLines {
  const perArc = (PIECES + 1) * 2;
  const pos = new Float32BufferAttribute(new Float32Array(links.length * perArc * 3), 3);
  const col = new Float32BufferAttribute(new Float32Array(links.length * perArc * 3), 3);
  pos.setUsage(DynamicDrawUsage);
  col.setUsage(DynamicDrawUsage);
  const index: number[] = [];
  links.forEach((_, k) => {
    for (let s = 0; s < PIECES; s++) {
      const a = k * perArc + s * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', pos);
  geometry.setAttribute('color', col);
  geometry.setIndex(index);
  const material = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });
  const object = new Mesh(geometry, material);
  object.name = 'family-lines';
  object.frustumCulled = false;
  const p = new Vector3();
  const mid = new Vector3();
  const along = new Vector3();
  const side = new Vector3();
  const c = new Color();
  let family: Set<number> | null = null;
  let familyOf = -1;
  return {
    object,
    update(at, camera, clock, focused) {
      if (focused !== familyOf) {
        familyOf = focused;
        family = focused >= 0 ? bloodline(links, focused) : null;
      }
      links.forEach((l, k) => {
        const a = at(l.parent);
        const b = at(l.child);
        mid.addVectors(a, b).multiplyScalar(0.5);
        mid.y += a.distanceTo(b) * RISE;
        const lit = !family ? 0.6 : family.has(l.parent) && family.has(l.child) ? 1 : 0.14;
        // Every arc has its own moment, so the pulses do not march in step.
        const pulse = (clock * 0.14 + k * 0.381966) % 1;
        for (let s = 0; s <= PIECES; s++) {
          const t = s / PIECES;
          const u = 1 - t;
          // A quadratic arc through the raised middle, and its direction.
          p.set(0, 0, 0)
            .addScaledVector(a, u * u)
            .addScaledVector(mid, 2 * u * t)
            .addScaledVector(b, t * t);
          along
            .set(0, 0, 0)
            .addScaledVector(a, -u)
            .addScaledVector(mid, u - t)
            .addScaledVector(b, t);
          side.subVectors(camera.position, p);
          const w = side.length() * HALF_WIDTH;
          side.cross(along).normalize().multiplyScalar(w);
          const i = (k * (PIECES + 1) + s) * 2;
          pos.setXYZ(i, p.x + side.x, p.y + side.y, p.z + side.z);
          pos.setXYZ(i + 1, p.x - side.x, p.y - side.y, p.z - side.z);
          const near = Math.max(0, 1 - Math.abs(t - pulse) * 7);
          c.copy(colors[l.parent]!)
            .lerp(colors[l.child]!, t)
            .multiplyScalar(lit * (1 + near * 1.4));
          col.setXYZ(i, c.r, c.g, c.b);
          col.setXYZ(i + 1, c.r, c.g, c.b);
        }
      });
      pos.needsUpdate = true;
      col.needsUpdate = true;
    },
    dispose() {
      object.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
