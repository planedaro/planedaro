/**
 * GLB writer: a planet (or any three.js object made of standard materials) as one binary glTF
 * 2.0 file, textures inside, with a slow spin animation.
 *
 * Why our own writer instead of three's GLTFExporter (K0 finding, K8 decision):
 *  - GLTFExporter does not know BatchedMesh, which holds most of our objects;
 *  - it turns textures into PNG with the browser's canvas, so it cannot run in Node and the
 *    bytes differ between browsers.
 * This writer bakes every BatchedMesh and InstancedMesh into plain triangles, encodes textures
 * with our own PNG encoder (fflate) and snaps numbers to a fine grid, so the same planet gives
 * the same file in Node and in the browser (see test/glb.test.ts).
 *
 * What is left out on purpose (objects marked `userData.noExport`, plus outline shells): the
 * halo and cloud shaders, particles, light halos and the ink outline of some styles. They are
 * live effects that a glTF file cannot express; the model looks very close to the live planet
 * but not identical.
 */
import {
  BackSide,
  Color,
  DoubleSide,
  Matrix3,
  Matrix4,
  Quaternion,
  Vector3,
  type BatchedMesh,
  type BufferAttribute,
  type BufferGeometry,
  type InstancedMesh,
  type Material,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  type Texture,
} from 'three';
import { GLB_EXTRAS_KEY } from '../core/file';
import { encodePng, shrink } from './png-encode';

/** Options of `toGlb()`: the share code to store, a name, texture size limits. */
export interface GlbOptions {
  /** Share code stored in `asset.extras.planedaro`, so `readPlanet()` can open the file again. */
  code?: string;
  /** Name of the model's root node. */
  name?: string;
  /** Seconds for one full turn of the spin animation (default 60; 0 = no animation). */
  spinSeconds?: number;
  /** Largest texture side in the file (default 1024). Larger maps are halved until they fit. */
  maxTexture?: number;
}

/** What `toGlb()` wrote: bytes, triangles, meshes, materials and textures. */
export interface GlbStats {
  bytes: number;
  triangles: number;
  vertices: number;
  materials: number;
  textures: number;
  /** Meshes left out (noExport, invisible, outline shells, unsupported materials). */
  skipped: number;
}

// Snap grids: tiny last-digit differences between maths libraries vanish, so the file is stable.
const P = 2 ** 20;
const N = 2 ** 15;
const snap = (x: number, g: number) => {
  const r = Math.round(x * g) / g;
  return Object.is(r, -0) ? 0 : r;
};

interface Part {
  geo: BufferGeometry;
  matrix: Matrix4;
  color: Color | null;
}

interface Group {
  material: MeshStandardMaterial;
  parts: Part[];
  /** The spinning node (a moon's orbit) these parts belong to, or null for the planet itself. */
  owner: Object3D | null;
}

/** The nearest ancestor below `root` that asks to be its own animated node (`userData.glbSpin`). */
function spinOwner(o: Object3D, root: Object3D): Object3D | null {
  for (let p: Object3D | null = o; p && p !== root; p = p.parent) if (p.userData.glbSpin) return p;
  return null;
}

function excluded(o: Object3D, root: Object3D): boolean {
  for (let p: Object3D | null = o; p; p = p.parent) {
    if (!p.visible || p.userData.noExport) return true;
    if (p === root) break;
  }
  return false;
}

function exportable(m: Material | Material[] | undefined): m is MeshStandardMaterial {
  if (!m || Array.isArray(m)) return false;
  const s = m as MeshStandardMaterial;
  return (
    (s.isMeshStandardMaterial ||
      (s as unknown as { isMeshBasicMaterial?: boolean }).isMeshBasicMaterial === true) &&
    s.side !== BackSide
  );
}

/** Collects every drawable part under `root`, grouped by material, in a stable order. */
function collect(root: Object3D): { groups: Group[]; skipped: number } {
  const groups = new Map<Object3D | null, Map<Material, Group>>();
  let skipped = 0;
  const rootInv = new Matrix4().copy(root.matrixWorld).invert();
  let owner: Object3D | null = null;
  const add = (mat: MeshStandardMaterial, part: Part) => {
    let byMat = groups.get(owner);
    if (!byMat) groups.set(owner, (byMat = new Map()));
    let g = byMat.get(mat);
    if (!g) byMat.set(mat, (g = { material: mat, parts: [], owner }));
    g.parts.push(part);
  };
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    if (excluded(o, root) || !exportable(mesh.material)) {
      skipped++;
      return;
    }
    const mat = mesh.material;
    owner = spinOwner(o, root);
    const inv = owner ? new Matrix4().copy(owner.matrixWorld).invert() : rootInv;
    const local = new Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const batched = o as unknown as BatchedMesh;
    const inst = o as InstancedMesh;
    if (batched.isBatchedMesh) {
      const m = new Matrix4();
      const max = batched.maxInstanceCount;
      for (let i = 0; i < max; i++) {
        let gid: number;
        try {
          gid = batched.getGeometryIdAt(i);
          if (!batched.getVisibleAt(i)) continue;
        } catch {
          continue;
        }
        batched.getMatrixAt(i, m);
        const range = batched.getGeometryRangeAt(gid);
        if (!range) continue;
        const geo = sliceBatch(
          batched.geometry,
          range.vertexStart,
          range.vertexCount,
          range.indexStart,
          range.indexCount,
        );
        let color: Color | null = null;
        try {
          const c = new Color();
          batched.getColorAt(i, c);
          color = c;
        } catch {
          color = null;
        }
        add(mat, { geo, matrix: new Matrix4().multiplyMatrices(local, m), color });
      }
    } else if (inst.isInstancedMesh) {
      const m = new Matrix4();
      for (let i = 0; i < inst.count; i++) {
        inst.getMatrixAt(i, m);
        let color: Color | null = null;
        if (inst.instanceColor) {
          color = new Color();
          inst.getColorAt(i, color);
        }
        add(mat, { geo: inst.geometry, matrix: new Matrix4().multiplyMatrices(local, m), color });
      }
    } else {
      add(mat, { geo: mesh.geometry, matrix: local, color: null });
    }
  });
  const out: Group[] = [];
  for (const byMat of groups.values()) out.push(...byMat.values());
  return { groups: out, skipped };
}

interface SliceData {
  attributes: Record<string, { array: ArrayLike<number>; itemSize: number; count: number; offset: number }>;
  index: null | { array: ArrayLike<number>; start: number; count: number; base: number };
}

/** A view of one geometry inside a BatchedMesh's shared buffers (no copy). */
function sliceBatch(
  src: BufferGeometry,
  vStart: number,
  vCount: number,
  iStart: number,
  iCount: number,
): BufferGeometry {
  const out: SliceData = { attributes: {}, index: null };
  for (const [name, a] of Object.entries(src.attributes)) {
    const attr = a as BufferAttribute;
    out.attributes[name] = { array: attr.array, itemSize: attr.itemSize, count: vCount, offset: vStart };
  }
  if (src.index && iCount > 0)
    out.index = { array: src.index.array, start: iStart, count: iCount, base: vStart };
  return { partSlice: out } as unknown as BufferGeometry;
}

interface Reader {
  count: number;
  get(name: string, i: number, k: number): number | undefined;
  has(name: string): boolean;
  /** Triangle vertex indices (local to this part). */
  indices(): number[];
}

function reader(geo: BufferGeometry): Reader {
  const slice = (geo as unknown as { partSlice?: SliceData }).partSlice;
  if (slice) {
    const pos = slice.attributes.position;
    const count = pos ? pos.count : 0;
    return {
      count,
      has: (n) => n in slice.attributes,
      get: (n, i, k) => {
        const a = slice.attributes[n];
        return a ? a.array[(a.offset + i) * a.itemSize + k] : undefined;
      },
      indices: () => {
        const ix = slice.index;
        if (!ix) return Array.from({ length: count }, (_, i) => i);
        const out: number[] = [];
        for (let i = 0; i < ix.count; i++) out.push((ix.array[ix.start + i] as number) - ix.base);
        return out;
      },
    };
  }
  const pos = geo.getAttribute('position') as BufferAttribute | undefined;
  const count = pos ? pos.count : 0;
  return {
    count,
    has: (n) => geo.getAttribute(n) !== undefined,
    get: (n, i, k) => {
      const a = geo.getAttribute(n) as BufferAttribute | undefined;
      if (!a) return undefined;
      return k === 0 ? a.getX(i) : k === 1 ? a.getY(i) : k === 2 ? a.getZ(i) : a.getW(i);
    },
    indices: () => {
      if (!geo.index) return Array.from({ length: count }, (_, i) => i);
      return Array.from(geo.index.array as ArrayLike<number>);
    },
  };
}

interface Built {
  pos: Float32Array;
  nrm: Float32Array;
  uv: Float32Array | null;
  col: Float32Array | null;
  idx: Uint32Array;
  min: number[];
  max: number[];
}

/** Bakes the parts of one material into one primitive. */
function bakeGroup(g: Group): Built | null {
  const rd = g.parts.map((p) => reader(p.geo));
  const hasUv = rd.some((r) => r.has('uv'));
  const hasCol = g.parts.some((p, i) => p.color !== null || rd[i]!.has('color'));
  let verts = 0;
  let tris = 0;
  const idxLists = rd.map((r) => r.indices());
  rd.forEach((r, i) => {
    verts += r.count;
    tris += Math.floor(idxLists[i]!.length / 3);
  });
  if (verts === 0 || tris === 0) return null;
  const pos = new Float32Array(verts * 3);
  const nrm = new Float32Array(verts * 3);
  const uv = hasUv ? new Float32Array(verts * 2) : null;
  const col = hasCol ? new Float32Array(verts * 4) : null;
  const idx = new Uint32Array(tris * 3);
  const map = g.material.map;
  const rep = map ? [map.repeat.x, map.repeat.y, map.offset.x, map.offset.y] : [1, 1, 0, 0];
  const v = new Vector3();
  const nm = new Matrix3();
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let vo = 0;
  let io = 0;
  g.parts.forEach((p, pi) => {
    const r = rd[pi]!;
    nm.getNormalMatrix(p.matrix);
    // A mirrored transform flips the winding: swap two corners so faces still point out.
    const flip = p.matrix.determinant() < 0;
    for (let i = 0; i < r.count; i++) {
      v.set(
        r.get('position', i, 0) ?? 0,
        r.get('position', i, 1) ?? 0,
        r.get('position', i, 2) ?? 0,
      ).applyMatrix4(p.matrix);
      const o3 = (vo + i) * 3;
      pos[o3] = snap(v.x, P);
      pos[o3 + 1] = snap(v.y, P);
      pos[o3 + 2] = snap(v.z, P);
      for (let k = 0; k < 3; k++) {
        const val = pos[o3 + k] as number;
        if (val < (min[k] as number)) min[k] = val;
        if (val > (max[k] as number)) max[k] = val;
      }
      if (r.has('normal')) {
        v.set(
          r.get('normal', i, 0) ?? 0,
          r.get('normal', i, 1) ?? 0,
          r.get('normal', i, 2) ?? 1,
        ).applyMatrix3(nm);
        if (v.lengthSq() > 0) v.normalize();
        else v.set(0, 1, 0);
      } else v.set(0, 1, 0);
      nrm[o3] = snap(v.x, N);
      nrm[o3 + 1] = snap(v.y, N);
      nrm[o3 + 2] = snap(v.z, N);
      if (uv) {
        uv[(vo + i) * 2] = snap((r.get('uv', i, 0) ?? 0) * (rep[0] as number) + (rep[2] as number), P);
        uv[(vo + i) * 2 + 1] = snap((r.get('uv', i, 1) ?? 0) * (rep[1] as number) + (rep[3] as number), P);
      }
      if (col) {
        const base = p.color;
        const has = r.has('color');
        const o4 = (vo + i) * 4;
        col[o4] = snap((base?.r ?? 1) * (has ? (r.get('color', i, 0) ?? 1) : 1), N);
        col[o4 + 1] = snap((base?.g ?? 1) * (has ? (r.get('color', i, 1) ?? 1) : 1), N);
        col[o4 + 2] = snap((base?.b ?? 1) * (has ? (r.get('color', i, 2) ?? 1) : 1), N);
        col[o4 + 3] = 1;
      }
    }
    const list = idxLists[pi]!;
    for (let t = 0; t + 2 < list.length; t += 3) {
      idx[io++] = vo + (list[t] as number);
      idx[io++] = vo + (list[flip ? t + 2 : t + 1] as number);
      idx[io++] = vo + (list[flip ? t + 1 : t + 2] as number);
    }
    vo += r.count;
  });
  return weld({ pos, nrm, uv, col, idx, min, max });
}

/**
 * Merges vertices that are identical after snapping (position, normal, uv, colour) and drops
 * the colour stream when every vertex is white. Keeps the first-seen order, so it is stable.
 */
function weld(b: Built): Built {
  const n = b.pos.length / 3;
  let col = b.col;
  if (col && col.every((x) => x === 1)) col = null;
  const keyOf = new Map<string, number>();
  const remap = new Uint32Array(n);
  const keep: number[] = [];
  const parts: number[] = [];
  for (let i = 0; i < n; i++) {
    parts.length = 0;
    for (let k = 0; k < 3; k++) parts.push(b.pos[i * 3 + k]!, b.nrm[i * 3 + k]!);
    if (b.uv) parts.push(b.uv[i * 2]!, b.uv[i * 2 + 1]!);
    if (col) parts.push(col[i * 4]!, col[i * 4 + 1]!, col[i * 4 + 2]!);
    const key = parts.join(',');
    let j = keyOf.get(key);
    if (j === undefined) {
      j = keep.length;
      keyOf.set(key, j);
      keep.push(i);
    }
    remap[i] = j;
  }
  const m = keep.length;
  const pos = new Float32Array(m * 3);
  const nrm = new Float32Array(m * 3);
  const uv = b.uv ? new Float32Array(m * 2) : null;
  const c = col ? new Float32Array(m * 4) : null;
  keep.forEach((src, dst) => {
    pos.set(b.pos.subarray(src * 3, src * 3 + 3), dst * 3);
    nrm.set(b.nrm.subarray(src * 3, src * 3 + 3), dst * 3);
    if (uv && b.uv) uv.set(b.uv.subarray(src * 2, src * 2 + 2), dst * 2);
    if (c && col) c.set(col.subarray(src * 4, src * 4 + 4), dst * 4);
  });
  const idx = b.idx.map((i) => remap[i]!);
  return { pos, nrm, uv, col: c, idx, min: b.min, max: b.max };
}

/** Linear 0..1 colour components rounded to 4 decimals (glTF factors are linear). */
const lin = (c: Color) => [snap(c.r, 10000), snap(c.g, 10000), snap(c.b, 10000)];

class BinWriter {
  chunks: Uint8Array[] = [];
  length = 0;
  views: { buffer: 0; byteOffset: number; byteLength: number; target?: number }[] = [];
  view(bytes: Uint8Array, target?: number): number {
    const pad = (4 - (this.length % 4)) % 4;
    if (pad) {
      this.chunks.push(new Uint8Array(pad));
      this.length += pad;
    }
    this.views.push({
      buffer: 0,
      byteOffset: this.length,
      byteLength: bytes.length,
      ...(target ? { target } : {}),
    });
    this.chunks.push(bytes);
    this.length += bytes.length;
    return this.views.length - 1;
  }
  bytes(): Uint8Array {
    const pad = (4 - (this.length % 4)) % 4;
    const out = new Uint8Array(this.length + pad);
    let o = 0;
    for (const c of this.chunks) {
      out.set(c, o);
      o += c.length;
    }
    return out;
  }
}

const asBytes = (a: Float32Array | Uint32Array | Uint16Array) =>
  new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

/**
 * Writes `root` (for example `built.object` of a planet) as a GLB file. Synchronous; a full
 * planet with 1024 px textures takes about a second on a laptop (see the export guide in apps/docs).
 */
export function toGlb(root: Object3D, opts: GlbOptions = {}): { bytes: Uint8Array; stats: GlbStats } {
  root.updateMatrixWorld(true);
  const { groups, skipped } = collect(root);
  const bin = new BinWriter();
  const maxTex = Math.max(16, Math.min(4096, Math.round(opts.maxTexture ?? 1024)));
  const accessors: Record<string, unknown>[] = [];
  const images: Record<string, unknown>[] = [];
  const textures: Record<string, unknown>[] = [];
  const materials: Record<string, unknown>[] = [];
  const primitivesOf = new Map<Object3D | null, Record<string, unknown>[]>();
  const texIndex = new Map<Texture, number>();
  let triangles = 0;
  let vertices = 0;
  const extensionsUsed = new Set<string>();

  const texture = (t: Texture | null | undefined, alpha: boolean): number | undefined => {
    if (!t) return undefined;
    const known = texIndex.get(t);
    if (known !== undefined) return known;
    const img = t.image as { data?: ArrayLike<number>; width?: number; height?: number } | undefined;
    if (!img?.data || !img.width || !img.height) return undefined;
    const data =
      img.data instanceof Uint8Array || img.data instanceof Uint8ClampedArray
        ? img.data
        : Uint8Array.from(img.data);
    const s = shrink(data, img.width, img.height, maxTex);
    const png = encodePng(s.data, s.width, s.height, alpha);
    images.push({ bufferView: bin.view(png), mimeType: 'image/png' });
    textures.push({ sampler: 0, source: images.length - 1 });
    texIndex.set(t, textures.length - 1);
    return textures.length - 1;
  };

  for (const g of groups) {
    const b = bakeGroup(g);
    if (!b) continue;
    const vcount = b.pos.length / 3;
    vertices += vcount;
    triangles += b.idx.length / 3;
    const acc = (
      view: number,
      type: string,
      count: number,
      componentType: number,
      extra: Record<string, unknown> = {},
    ) => {
      accessors.push({ bufferView: view, componentType, count, type, ...extra });
      return accessors.length - 1;
    };
    const attributes: Record<string, number> = {
      POSITION: acc(bin.view(asBytes(b.pos), 34962), 'VEC3', vcount, 5126, { min: b.min, max: b.max }),
      NORMAL: acc(bin.view(asBytes(b.nrm), 34962), 'VEC3', vcount, 5126),
    };
    const mt = g.material;
    const textured = [mt.map, mt.normalMap, mt.roughnessMap, mt.metalnessMap, mt.emissiveMap].some(
      (t) => t?.image,
    );
    if (!textured) b.uv = null;
    if (b.uv) attributes.TEXCOORD_0 = acc(bin.view(asBytes(b.uv), 34962), 'VEC2', vcount, 5126);
    if (b.col) {
      // Linear colour as normalized 16-bit numbers: a quarter of the size of floats, no visible loss.
      const c16 = Uint16Array.from(b.col, (x) => Math.round(Math.min(1, Math.max(0, x)) * 65535));
      attributes.COLOR_0 = acc(bin.view(asBytes(c16), 34962), 'VEC4', vcount, 5123, { normalized: true });
    }
    const small = vcount <= 65535;
    const ix = small ? Uint16Array.from(b.idx) : b.idx;
    const indices = acc(bin.view(asBytes(ix), 34963), 'SCALAR', b.idx.length, small ? 5123 : 5125);

    const m = g.material;
    const std = m.isMeshStandardMaterial;
    const pbr: Record<string, unknown> = {
      baseColorFactor: [...lin(m.color), snap(m.opacity ?? 1, 10000)],
      metallicFactor: std ? snap(m.metalness, 10000) : 0,
      roughnessFactor: std ? snap(m.roughness, 10000) : 1,
    };
    const base = b.uv ? texture(m.map, m.transparent) : undefined;
    if (base !== undefined) pbr.baseColorTexture = { index: base };
    const mr = std && b.uv ? texture(m.roughnessMap ?? m.metalnessMap, false) : undefined;
    if (mr !== undefined) pbr.metallicRoughnessTexture = { index: mr };
    const mat: Record<string, unknown> = {
      name: m.name || `material-${materials.length}`,
      pbrMetallicRoughness: pbr,
    };
    const nt = std && b.uv ? texture(m.normalMap, false) : undefined;
    if (nt !== undefined) mat.normalTexture = { index: nt, scale: snap(m.normalScale.x, 10000) };
    if (std) {
      const e = m.emissive.clone().multiplyScalar(1);
      const strength = m.emissiveIntensity ?? 1;
      if (e.r + e.g + e.b > 0 && strength > 0) {
        mat.emissiveFactor = lin(e);
        if (strength !== 1) {
          mat.extensions = { KHR_materials_emissive_strength: { emissiveStrength: snap(strength, 10000) } };
          extensionsUsed.add('KHR_materials_emissive_strength');
        }
        const et = b.uv ? texture(m.emissiveMap, false) : undefined;
        if (et !== undefined) mat.emissiveTexture = { index: et };
      }
    } else {
      mat.extensions = { KHR_materials_unlit: {} };
      extensionsUsed.add('KHR_materials_unlit');
    }
    if (m.transparent) mat.alphaMode = 'BLEND';
    if (m.side === DoubleSide) mat.doubleSided = true;
    materials.push(mat);
    let list = primitivesOf.get(g.owner);
    if (!list) primitivesOf.set(g.owner, (list = []));
    list.push({ attributes, indices, material: materials.length - 1, mode: 4 });
  }

  const name = (opts.name ?? root.name) || 'planet';
  const primitives = primitivesOf.get(null) ?? [];
  const meshes: Record<string, unknown>[] = [];
  const nodes: Record<string, unknown>[] = [{ name }];
  if (primitives.length) {
    meshes.push({ name, primitives });
    nodes[0]!.mesh = 0;
  }
  // Each spinning part (a moon on its orbit) is two nodes under the planet: a fixed pivot that
  // holds the orbit's tilt and place, and a turning node that holds the mesh.
  const spinners: { node: number; axis: Vector3; phase: number; seconds: number }[] = [];
  const children: number[] = [];
  const rootInv = new Matrix4().copy(root.matrixWorld).invert();
  for (const [owner, prims] of primitivesOf) {
    if (!owner || !prims.length) continue;
    const spin = owner.userData.glbSpin as { axis: [number, number, number]; seconds: number };
    const phase = typeof owner.userData.glbPhase === 'number' ? owner.userData.glbPhase : 0;
    const parentM = new Matrix4().multiplyMatrices(
      rootInv,
      owner.parent ? owner.parent.matrixWorld : root.matrixWorld,
    );
    // The owner's own offset (without its turning) sits on the pivot too.
    const ownM = new Matrix4().compose(owner.position, new Quaternion(), owner.scale);
    parentM.multiply(ownM);
    const pivot = {
      name: `${owner.name || 'part'}-pivot`,
      matrix: parentM.elements.map((x) => snap(x, 1e6)),
      children: [nodes.length + 1],
    };
    if (parentM.equals(new Matrix4())) delete (pivot as { matrix?: number[] }).matrix;
    meshes.push({ name: owner.name || 'part', primitives: prims });
    const axis = new Vector3(...spin.axis).normalize();
    const q0 = new Quaternion().setFromAxisAngle(axis, phase);
    children.push(nodes.length);
    nodes.push(pivot);
    spinners.push({ node: nodes.length, axis, phase, seconds: spin.seconds });
    nodes.push({
      name: owner.name || 'part',
      mesh: meshes.length - 1,
      rotation: [q0.x, q0.y, q0.z, q0.w].map((x) => snap(x, 1e6)),
    });
  }
  if (children.length) nodes[0]!.children = children;
  const json: Record<string, unknown> = {
    asset: {
      version: '2.0',
      generator: 'Planedaro kit',
      ...(opts.code ? { extras: { [GLB_EXTRAS_KEY]: opts.code } } : {}),
    },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes,
  };
  if (meshes.length) json.meshes = meshes;
  if (materials.length) json.materials = materials;
  if (textures.length) {
    json.textures = textures;
    json.images = images;
    json.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
  }

  // Turns in four quarter steps (glTF interpolates rotations along the short arc, so a quarter
  // turn between keys is exact): the planet's slow spin and each moon's orbit.
  const samplers: Record<string, unknown>[] = [];
  const channels: Record<string, unknown>[] = [];
  const turn = (node: number, axis: Vector3, phase: number, seconds: number) => {
    const T = Math.max(1, Math.min(3600, Math.abs(seconds)));
    const dir = seconds < 0 ? -1 : 1;
    const times = new Float32Array([0, T / 4, T / 2, (3 * T) / 4, T].map((t) => snap(t, 1000)));
    const quats = new Float32Array(20);
    const q = new Quaternion();
    for (let k = 0; k < 5; k++) {
      q.setFromAxisAngle(axis, phase + dir * k * (Math.PI / 2));
      quats.set(
        [q.x, q.y, q.z, q.w].map((x) => snap(x, 1e6)),
        k * 4,
      );
    }
    accessors.push({
      bufferView: bin.view(asBytes(times)),
      componentType: 5126,
      count: 5,
      type: 'SCALAR',
      min: [0],
      max: [times[4]],
    });
    const input = accessors.length - 1;
    accessors.push({ bufferView: bin.view(asBytes(quats)), componentType: 5126, count: 5, type: 'VEC4' });
    samplers.push({ input, output: accessors.length - 1, interpolation: 'LINEAR' });
    channels.push({ sampler: samplers.length - 1, target: { node, path: 'rotation' } });
  };
  const spin = opts.spinSeconds ?? 60;
  if (spin > 0 && (primitives.length || spinners.length)) turn(0, new Vector3(0, 1, 0), 0, spin);
  for (const s of spinners) turn(s.node, s.axis, s.phase, s.seconds);
  if (channels.length) json.animations = [{ name: 'spin', samplers, channels }];
  // glTF forbids empty arrays and empty buffers: a model with nothing in it has no BIN chunk.
  const binBytes = bin.bytes();
  if (accessors.length) json.accessors = accessors;
  if (bin.views.length) json.bufferViews = bin.views;
  if (binBytes.length) json.buffers = [{ byteLength: binBytes.length }];
  if (extensionsUsed.size) json.extensionsUsed = [...extensionsUsed].sort();

  const jsonBytes0 = new TextEncoder().encode(JSON.stringify(json));
  const jpad = (4 - (jsonBytes0.length % 4)) % 4;
  const jsonBytes = new Uint8Array(jsonBytes0.length + jpad).fill(0x20);
  jsonBytes.set(jsonBytes0);
  const total = 12 + 8 + jsonBytes.length + (binBytes.length ? 8 + binBytes.length : 0);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonBytes.length, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytes, 20);
  if (binBytes.length) {
    const bo = 20 + jsonBytes.length;
    dv.setUint32(bo, binBytes.length, true);
    dv.setUint32(bo + 4, 0x004e4942, true);
    out.set(binBytes, bo + 8);
  }
  return {
    bytes: out,
    stats: {
      bytes: total,
      triangles,
      vertices,
      materials: materials.length,
      textures: textures.length,
      skipped,
    },
  };
}
