/**
 * Steam from chimneys: a few soft puffs per vent rising along the surface normal, growing
 * and fading. All vents share one instanced mesh (one draw call). The first frame is drawn
 * even while the planet stands still, so a still planet still shows its steam.
 */
import {
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three';

/** Steam puffs from vents: one instanced mesh and its per-frame update. */
export interface Steam {
  object: InstancedMesh;
  /**
   * Moves the puffs on by `dt` seconds of steam time. Vents are read again (move them in
   * place to follow a moving chimney); vents whose index is in `hidden` puff nothing.
   */
  update(dt: number, hidden?: ReadonlySet<number>): void;
}

/** Makes steam puffs that rise from the given vents, `rise` high (planet units). */
export function steamVents(vents: Vector3[], perVent = 4, size = 0.012, rate = 1, rise = 0.07): Steam {
  const mat = new MeshStandardMaterial({
    color: '#ebe6dc',
    roughness: 1,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
  });
  const count = Math.max(1, vents.length * perVent);
  const mesh = new InstancedMesh(new IcosahedronGeometry(1, 1), mat, count);
  mesh.count = vents.length * perVent;
  mesh.userData.moving = true;
  mesh.userData.noExport = true;
  mesh.castShadow = false;
  mesh.frustumCulled = false; // puffs move every frame; the planet is small enough to always draw
  const normals = vents.map((v) => v.clone().normalize());
  // A sideways drift direction per vent (perpendicular to the normal), for a gentle lean.
  const drift = normals.map((n) => new Vector3(1, 0, 0).cross(n).normalize());
  const lean = rise === 0.07 ? 0.02 : rise * 0.3;
  const m = new Matrix4();
  const q = new Quaternion();
  const p = new Vector3();
  const s = new Vector3();
  let t = 0;
  let off: ReadonlySet<number> = new Set();
  const place = () => {
    vents.forEach((v, vi) => {
      for (let i = 0; i < perVent; i++) {
        if (off.has(vi)) {
          mesh.setMatrixAt(vi * perVent + i, m.makeScale(0, 0, 0));
          continue;
        }
        const phase = (i / perVent + t * rate * 0.25) % 1;
        const k = size * (0.5 + phase * 1.6) * Math.sin(Math.PI * Math.min(1, phase * 1.15));
        p.copy(v)
          .addScaledVector(normals[vi]!, phase * rise)
          .addScaledVector(drift[vi]!, phase * phase * lean);
        mesh.setMatrixAt(vi * perVent + i, m.compose(p, q, s.setScalar(Math.max(1e-4, k))));
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  place();
  mesh.computeBoundingSphere();
  return {
    object: mesh,
    update(dt, hidden) {
      t += dt;
      if (hidden) off = hidden;
      place();
    },
  };
}
