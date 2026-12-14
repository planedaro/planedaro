/**
 * Boolean operations (carve a door into a wall, cut a window, join parts) with manifold-3d,
 * a robust WASM geometry kernel. Loaded lazily: the WASM is only downloaded the first time
 * a carve runs.
 */
import { BufferAttribute, BufferGeometry } from 'three';
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV } from './uv';
import type { ManifoldToplevel } from 'manifold-3d';

let wasm: Promise<ManifoldToplevel> | null = null;

/** Loads manifold-3d once. Pass `locateFile` if your bundler moves the .wasm file. */
export function loadManifold(locateFile?: () => string): Promise<ManifoldToplevel> {
  wasm ??= import('manifold-3d').then(async (mod) => {
    const top = await mod.default(locateFile ? { locateFile } : undefined);
    top.setup();
    return top;
  });
  return wasm;
}

/** Positions only, with shared vertices welded: what a manifold solid needs. */
function solid(g: BufferGeometry): { vert: Float32Array; tri: Uint32Array } {
  const plain = new BufferGeometry();
  plain.setAttribute('position', g.getAttribute('position'));
  if (g.index) plain.setIndex(g.index);
  const welded = mergeVertices(plain, 1e-5);
  const pos = welded.getAttribute('position') as BufferAttribute;
  const idx = welded.index!;
  return {
    vert: Float32Array.from(pos.array as ArrayLike<number>),
    tri: Uint32Array.from(idx.array as ArrayLike<number>),
  };
}

/** How `carve()` combines two shapes: subtract, add or intersect. */
export type CarveOp = 'subtract' | 'add' | 'intersect';

/**
 * Applies a boolean operation. Inputs must be closed solids (all kit primitives are).
 * Normals are smooth across gentle curves and sharp where the angle is over 30° (cut faces
 * read as cut). UVs are box-projected with `uvScale` units per texture repeat.
 */
export async function carve(
  base: BufferGeometry,
  tool: BufferGeometry,
  op: CarveOp = 'subtract',
  uvScale = 0.25,
): Promise<BufferGeometry> {
  const m = await loadManifold();
  const toManifold = (g: BufferGeometry) => {
    const { vert, tri } = solid(g);
    const mesh = new m.Mesh({ numProp: 3, vertProperties: vert, triVerts: tri });
    mesh.merge();
    return new m.Manifold(mesh);
  };
  const a = toManifold(base);
  const b = toManifold(tool);
  const r = op === 'subtract' ? a.subtract(b) : op === 'add' ? a.add(b) : a.intersect(b);
  const out = r.getMesh();
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(out.vertProperties), 3));
  g.setIndex(new BufferAttribute(new Uint32Array(out.triVerts), 1));
  for (const x of [a, b, r]) x.delete();
  const creased = mergeVertices(toCreasedNormals(g, Math.PI / 6), 1e-5);
  boxUV(creased, uvScale);
  return creased;
}
