/**
 * Picking: which object is under a ray.
 *
 * The static objects are baked into a few planet-wide meshes, so a plain raycast tests every
 * triangle of the planet on every tap (tens of thousands). Here each baked mesh is split once, at
 * build time, into one group of triangles per object with a bounding sphere around it. A tap
 * first asks "which spheres does the ray cross?" (a few hundred cheap checks) and only tests the
 * triangles of those objects. Moving parts are checked the same way, in their pose of the moment.
 * The planet itself hides what is behind it: hits farther than the point where the ray enters the
 * hull do not count.
 */
import {
  BackSide,
  DoubleSide,
  Matrix4,
  Ray,
  Sphere,
  Vector3,
  type BatchedMesh,
  type BufferAttribute,
  type InterleavedBufferAttribute,
  type Material,
  type Mesh,
  type Raycaster,
} from 'three';

import type { Surface } from '../mixer/surface';

/** One object's triangles inside one baked mesh. */
interface Group {
  node: number;
  /** First vertex of every triangle of the object (the mesh is not indexed). */
  tris: Uint32Array;
  /** Around the object's resting vertices, in the mesh's own space. */
  sphere: Sphere;
}

export interface PickHit {
  node: number;
  point: Vector3;
  distance: number;
}

/** One moving part: an instance of a BatchedMesh, owned by a node. */
export interface MovingPart {
  batch: BatchedMesh;
  id: number;
  node: number;
}

export interface Picker {
  pick(raycaster: Raycaster, hidden: ReadonlySet<number>): PickHit | null;
}

/**
 * @param baked meshes whose non-indexed geometry carries a per-vertex `tag` (the owning node)
 * @param parts moving parts, one BatchedMesh instance each (their poses are read at each pick)
 * @param hull the planet; nothing behind it can be picked
 * @param land the ground of a planet that is not a smooth ball: hills hide what is behind them
 */
export function makePicker(
  baked: readonly Mesh[],
  parts: readonly MovingPart[],
  hull: Mesh | null,
  land?: Pick<Surface, 'hit'>,
): Picker {
  const meshes = baked.map((mesh) => ({ mesh, groups: groupsOf(mesh) }));
  // Bounds are computed now, not lazily on the first tap.
  const moving = parts.map((p) => {
    const geometry = p.batch.getGeometryIdAt(p.id);
    const range = p.batch.getGeometryRangeAt(geometry);
    return {
      ...p,
      start: range.vertexStart,
      count: range.vertexCount,
      sphere: p.batch.getBoundingSphereAt(geometry, new Sphere()) ?? new Sphere(),
    };
  });
  hull?.geometry.computeBoundingSphere();

  const matrix = new Matrix4();
  const inverse = new Matrix4();
  const local = new Ray();
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const at = new Vector3();
  const world = new Vector3();
  const hullSphere = new Sphere();
  const placed = new Sphere();

  return {
    pick(raycaster, hidden) {
      const ray = raycaster.ray;
      let far = raycaster.far;
      if (hull && land) {
        local.copy(ray).applyMatrix4(inverse.copy(hull.matrixWorld).invert());
        const o = local.origin;
        const d = local.direction;
        const hit = land.hit([o.x, o.y, o.z], [d.x, d.y, d.z]);
        // A little further than the ground itself: feet stand in it.
        if (hit)
          far = Math.min(
            far,
            at
              .set(...hit)
              .applyMatrix4(hull.matrixWorld)
              .distanceTo(ray.origin) + 0.012,
          );
      } else if (hull?.geometry.boundingSphere) {
        hullSphere.copy(hull.geometry.boundingSphere).applyMatrix4(hull.matrixWorld);
        if (ray.intersectSphere(hullSphere, at)) far = Math.min(far, at.distanceTo(ray.origin));
      }
      let best: PickHit | null = null;

      /** Tests `count` vertices from `first` (whole triangles) of `pos`, placed by `matrix`. */
      const triangles = (
        node: number,
        pos: BufferAttribute | InterleavedBufferAttribute,
        side: number,
        list: Uint32Array | null,
        first: number,
        count: number,
      ) => {
        const n = list ? list.length : count / 3;
        for (let k = 0; k < n; k++) {
          const v = list ? list[k]! : first + k * 3;
          a.fromBufferAttribute(pos, v);
          b.fromBufferAttribute(pos, v + 1);
          c.fromBufferAttribute(pos, v + 2);
          const hit =
            side === BackSide
              ? local.intersectTriangle(c, b, a, true, at)
              : local.intersectTriangle(a, b, c, side !== DoubleSide, at);
          if (!hit) continue;
          world.copy(at).applyMatrix4(matrix);
          const distance = world.distanceTo(ray.origin);
          if (distance < raycaster.near || distance > far) continue;
          if (best && distance >= best.distance) continue;
          best = { node, point: world.clone(), distance };
        }
      };

      for (const { mesh, groups } of meshes) {
        const pos = mesh.geometry.getAttribute('position');
        const side = (mesh.material as Material).side;
        matrix.copy(mesh.matrixWorld);
        inverse.copy(matrix).invert();
        local.copy(ray).applyMatrix4(inverse);
        for (const g of groups) {
          if (hidden.has(g.node) || !local.intersectsSphere(g.sphere)) continue;
          triangles(g.node, pos, side, g.tris, 0, 0);
        }
      }

      for (const p of moving) {
        if (hidden.has(p.node) || !p.batch.getVisibleAt(p.id)) continue;
        p.batch.getMatrixAt(p.id, matrix).premultiply(p.batch.matrixWorld);
        // Cheap test first, in world space; the ray is moved into the part only on a near miss.
        if (!ray.intersectsSphere(placed.copy(p.sphere).applyMatrix4(matrix))) continue;
        inverse.copy(matrix).invert();
        local.copy(ray).applyMatrix4(inverse);
        const pos = p.batch.geometry.getAttribute('position');
        triangles(p.node, pos, p.batch.material.side, null, p.start, p.count);
      }
      return best;
    },
  };
}
/** Splits a baked mesh into one triangle group per owning node (untagged triangles are left out). */
function groupsOf(mesh: Mesh): Group[] {
  const g = mesh.geometry;
  const tag = g.getAttribute('tag');
  const pos = g.getAttribute('position');
  if (!tag || g.index) return [];
  const byNode = new Map<number, number[]>();
  for (let v = 0; v + 2 < tag.count; v += 3) {
    const node = tag.getX(v) | 0;
    if (node < 0) continue;
    const list = byNode.get(node) ?? [];
    list.push(v);
    byNode.set(node, list);
  }
  const p = new Vector3();
  const out: Group[] = [];
  for (const [node, list] of byNode) {
    const tris = Uint32Array.from(list);
    const points: Vector3[] = [];
    for (const v of tris) for (let j = 0; j < 3; j++) points.push(p.fromBufferAttribute(pos, v + j).clone());
    out.push({ node, tris, sphere: new Sphere().setFromPoints(points) });
  }
  return out;
}
