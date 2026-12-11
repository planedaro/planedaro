import type { InstancedMesh, Mesh, Object3D } from 'three';

/** Triangles a scene draws in its main pass (instances counted). */
export function triangles(root: Object3D): number {
  let t = 0;
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const g = m.geometry;
    const n = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    t += n * ((o as InstancedMesh).isInstancedMesh ? (o as InstancedMesh).count : 1);
  });
  return t;
}

/** Objects the renderer draws in the main pass (a material array draws once per group). */
export function drawables(root: Object3D): number {
  let n = 0;
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    n += Array.isArray(m.material) ? Math.max(1, m.geometry.groups.length) : 1;
  });
  return n;
}
