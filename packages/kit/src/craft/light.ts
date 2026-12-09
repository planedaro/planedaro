/**
 * Warm interior light and night glow. Every planet has at least one warm light and lights that
 * come on at night; these helpers make that cheap: glowing bulbs are instanced, halos are
 * camera-facing quads updated in one pass, and night is a single number.
 */
import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  DoubleSide,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  Vector3,
  type Camera,
  type ColorRepresentation,
  type Material,
} from 'three';

let haloTex: CanvasTexture | null = null;

/** A soft round glow texture (shared). */
export function haloTexture(): CanvasTexture {
  if (haloTex) return haloTex;
  const size = 64;
  const c =
    typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(size, size)
      : document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  haloTex = new CanvasTexture(c as HTMLCanvasElement);
  return haloTex;
}

/** Marks a material as a night light: `setNight` scales its glow. */
export function glowMaterial(color: ColorRepresentation, day = 0.15, night = 2.2): MeshStandardMaterial {
  const m = new MeshStandardMaterial({
    color: new Color(color).multiplyScalar(0.6),
    emissive: color,
    roughness: 0.4,
  });
  m.emissiveIntensity = day;
  m.userData.nightGlow = { day, night };
  return m;
}

export interface Bulbs {
  object: Object3D;
  /** Turns the halos to face the camera; call once per frame (cheap). */
  update(camera: Camera): void;
}

/** Glowing bulbs with soft halos at the given local positions. */
export function bulbs(points: Vector3[], color: ColorRepresentation, size = 0.008, haloSize = 0.06): Bulbs {
  const root = new Object3D();
  const bulbMat = glowMaterial(color, 0.6, 3);
  const bulb = new InstancedMesh(new SphereGeometry(size, 10, 8), bulbMat, Math.max(1, points.length));
  const haloMat = new MeshBasicMaterial({
    color,
    map: haloTexture(),
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    opacity: 0.25,
  });
  haloMat.userData.nightOpacity = { day: 0.12, night: 0.6 };
  const halo = new InstancedMesh(new PlaneGeometry(haloSize, haloSize), haloMat, Math.max(1, points.length));
  halo.userData.noExport = true;
  halo.renderOrder = 2;
  const m = new Matrix4();
  points.forEach((p, i) => {
    bulb.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z));
    halo.setMatrixAt(i, m);
  });
  bulb.count = halo.count = points.length;
  root.add(bulb, halo);
  const q = new Quaternion();
  const parentQ = new Quaternion();
  const one = new Vector3(1, 1, 1);
  return {
    object: root,
    update(camera) {
      // Halo quads face the camera: undo the parent's world rotation, then apply the camera's.
      root.getWorldQuaternion(parentQ).invert();
      q.copy(parentQ).multiply(camera.quaternion);
      points.forEach((p, i) => halo.setMatrixAt(i, m.compose(p, q, one)));
      halo.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Day (0) to night (1): scales every night light and halo under `root`. */
export function setNight(root: Object3D, t: number): void {
  const k = Math.min(1, Math.max(0, t));
  root.traverse((o) => {
    const mats = (o as { material?: Material | Material[] }).material;
    if (!mats) return;
    for (const m of Array.isArray(mats) ? mats : [mats]) {
      const g = m.userData.nightGlow as { day: number; night: number } | undefined;
      if (g && m instanceof MeshStandardMaterial) m.emissiveIntensity = g.day + (g.night - g.day) * k;
      const op = m.userData.nightOpacity as { day: number; night: number } | undefined;
      if (op) m.opacity = op.day + (op.night - op.day) * k;
    }
  });
}
