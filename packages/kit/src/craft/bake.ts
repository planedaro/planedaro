/**
 * The baker: merges static meshes that share a material into one mesh, so a planet with
 * hundreds of parts costs a handful of draw calls. Moving parts and instanced repeats are
 * left alone (mark moving parts with `userData.moving = true`).
 */
import { BufferAttribute, BufferGeometry, Matrix4, Mesh, Object3D, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** What `bake()` did: draw calls before and after. */
export interface BakeStats {
  before: number;
  after: number;
}

/** Attributes every geometry in a merge must share. */
function normalise(g: BufferGeometry, names: string[]): BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g.clone();
  for (const name of Object.keys(out.attributes)) if (!names.includes(name)) out.deleteAttribute(name);
  out.clearGroups();
  return out;
}

/** Options of `bake()`. */
export interface BakeOptions {
  /**
   * A number to remember per mesh (e.g. which object it belongs to). It is written into a
   * `tag` vertex attribute, so after merging a hit triangle still tells where it came from.
   */
  tag?: (mesh: Mesh) => number;
}

/** Merges the meshes under `root` that share a material into one mesh each, so a planet draws in a few calls. */
export function bake(root: Object3D, opts: BakeOptions = {}): BakeStats {
  root.updateMatrixWorld(true);
  const inv = new Matrix4().copy(root.matrixWorld).invert();
  const byMat = new Map<Material, { geos: BufferGeometry[]; meshes: Mesh[] }>();
  let before = 0;
  root.traverse((o) => {
    if (!(o instanceof Mesh) || (o as { isInstancedMesh?: boolean }).isInstancedMesh) return;
    before++;
    if (o.userData.moving || Array.isArray(o.material) || isUnderMoving(o, root)) return;
    const mat = o.material as Material;
    const g = o.geometry.clone().applyMatrix4(new Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (opts.tag) {
      const n = g.getAttribute('position').count;
      g.setAttribute('tag', new BufferAttribute(new Float32Array(n).fill(opts.tag(o)), 1));
    }
    const entry = byMat.get(mat) ?? { geos: [], meshes: [] };
    entry.geos.push(g);
    entry.meshes.push(o);
    byMat.set(mat, entry);
  });
  let merged = 0;
  for (const [mat, { geos, meshes }] of byMat) {
    // A lone mesh is merged too when tagging, so every static triangle carries its tag.
    if (meshes.length < 2 && !opts.tag) continue;
    const names = ['position', 'normal', 'uv', 'color', 'tag'].filter((n) =>
      geos.every((g) => g.getAttribute(n)),
    );
    const geo = mergeGeometries(
      geos.map((g) => normalise(g, names)),
      false,
    );
    if (!geo) continue;
    for (const m of meshes) m.removeFromParent();
    const mesh = new Mesh(geo, mat);
    mesh.name = 'baked';
    root.add(mesh);
    merged += meshes.length - 1;
  }
  return { before, after: before - merged };
}

function isUnderMoving(o: Object3D, root: Object3D): boolean {
  for (let p = o.parent; p && p !== root; p = p.parent) if (p.userData.moving) return true;
  return false;
}
