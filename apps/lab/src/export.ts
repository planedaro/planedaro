import * as THREE from 'three/webgpu';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * K0 finding: GLTFExporter only understands classic materials (MeshStandardMaterial, MeshBasicMaterial)
 * and does not know BatchedMesh. Node (TSL) materials are skipped. So export goes through an adapter:
 *  - node materials → MeshStandardMaterial with the same painted maps and PBR values,
 *  - BatchedMesh → one merged mesh with vertex colours,
 *  - InstancedMesh → kept (exported with EXT_mesh_gpu_instancing),
 *  - objects marked userData.noExport (atmosphere, live-only effects) → left out.
 */

function toClassic(m: THREE.Material): THREE.MeshStandardMaterial {
  const src = m as THREE.MeshStandardMaterial;
  return new THREE.MeshStandardMaterial({
    color: src.color?.clone() ?? new THREE.Color('#ffffff'),
    map: src.map ?? null,
    roughness: src.roughness ?? 0.8,
    metalness: src.metalness ?? 0,
    emissive: src.emissive?.clone() ?? new THREE.Color('#000000'),
    vertexColors: src.vertexColors ?? false,
  });
}

function bakeBatched(b: THREE.BatchedMesh): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  const geoms = (b as unknown as { userData: { sources: THREE.BufferGeometry[] } }).userData.sources;
  const ids = (b as unknown as { userData: { instances: { instance: number; geometry: number }[] } }).userData
    .instances;
  for (const { instance, geometry } of ids) {
    b.getMatrixAt(instance, m);
    b.getColorAt(instance, c);
    const g = geoms[geometry]!.clone().applyMatrix4(m);
    const n = g.attributes.position!.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g.index ? g.toNonIndexed() : g);
  }
  const merged = mergeGeometries(parts, false);
  const mat = toClassic(b.material);
  mat.vertexColors = true;
  mat.color.set('#ffffff');
  const mesh = new THREE.Mesh(merged, mat);
  mesh.name = b.name;
  mesh.matrix.copy(b.matrixWorld);
  mesh.matrixAutoUpdate = false;
  return mesh;
}

export function exportCopy(root: THREE.Object3D): THREE.Group {
  const out = new THREE.Group();
  out.name = 'planedaro-planet';
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (o.userData.noExport) return;
    let parent = o.parent;
    while (parent) {
      if (parent.userData.noExport) return;
      parent = parent.parent;
    }
    if ((o as THREE.BatchedMesh).isBatchedMesh) {
      out.add(bakeBatched(o as THREE.BatchedMesh));
    } else if ((o as THREE.InstancedMesh).isInstancedMesh) {
      const src = o as THREE.InstancedMesh;
      const im = new THREE.InstancedMesh(src.geometry, toClassic(src.material as THREE.Material), src.count);
      im.instanceMatrix.copy(src.instanceMatrix);
      if (src.instanceColor) {
        im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(src.instanceColor.array), 3);
      }
      im.matrix.copy(src.matrixWorld);
      im.matrixAutoUpdate = false;
      out.add(im);
    } else if ((o as THREE.Mesh).isMesh) {
      const src = o as THREE.Mesh;
      const mesh = new THREE.Mesh(src.geometry, toClassic(src.material as THREE.Material));
      mesh.name = src.name;
      mesh.matrix.copy(src.matrixWorld);
      mesh.matrixAutoUpdate = false;
      out.add(mesh);
    }
  });
  return out;
}

export async function toGlb(root: THREE.Object3D): Promise<Blob> {
  const copy = exportCopy(root);
  const data = await new GLTFExporter().parseAsync(copy, { binary: true, maxTextureSize: 2048 });
  return new Blob([data as ArrayBuffer], { type: 'model/gltf-binary' });
}
