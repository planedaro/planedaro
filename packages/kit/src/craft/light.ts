/**
 * Warm interior light and night glow. Every planet has at least one warm light and lights that
 * come on at night; these helpers make that cheap: glowing bulbs are instanced, halos are
 * camera-facing quads updated in one pass, and night is a single number.
 */
import {
  AdditiveBlending,
  Color,
  DataTexture,
  DoubleSide,
  InstancedMesh,
  LinearFilter,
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

let haloTex: DataTexture | null = null;

/**
 * A soft round glow texture (shared). Computed directly instead of drawn on a canvas, so it
 * also works where there is no canvas (Node tests, workers without OffscreenCanvas).
 * Same falloff as a radial gradient with stops 1 → 0.55 (25 %) → 0.12 (60 %) → 0.
 */
export function haloTexture(): DataTexture {
  if (haloTex) return haloTex;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const stops: [number, number][] = [
    [0, 1],
    [0.25, 0.55],
    [0.6, 0.12],
    [1, 0],
  ];
  const alphaAt = (t: number) => {
    for (let i = 1; i < stops.length; i++) {
      const [t1, a1] = stops[i]!;
      const [t0, a0] = stops[i - 1]!;
      if (t <= t1) return a0 + ((a1 - a0) * (t - t0)) / (t1 - t0);
    }
    return 0;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const t = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(alphaAt(t) * 255);
    }
  }
  haloTex = new DataTexture(data, size, size);
  haloTex.magFilter = LinearFilter;
  haloTex.minFilter = LinearFilter;
  haloTex.needsUpdate = true;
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

/** Lit bulbs made by `bulbs()`: their object and a per-frame update that turns the halos to the camera. */
export interface Bulbs {
  object: Object3D;
  /** Turns the halos to face the camera; call once per frame (cheap). */
  update(camera: Camera): void;
  /**
   * Re-reads the points (after moving them in place) and hides the bulbs whose index is in
   * `hidden`. Halos follow on the next `update`.
   */
  refresh(hidden?: ReadonlySet<number>): void;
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
  const none = new Vector3(0, 0, 0);
  let off: ReadonlySet<number> = new Set();
  return {
    object: root,
    update(camera) {
      // Halo quads face the camera: undo the parent's world rotation, then apply the camera's.
      root.getWorldQuaternion(parentQ).invert();
      q.copy(parentQ).multiply(camera.quaternion);
      points.forEach((p, i) => halo.setMatrixAt(i, m.compose(p, q, off.has(i) ? none : one)));
      halo.instanceMatrix.needsUpdate = true;
    },
    refresh(hidden = new Set()) {
      off = hidden;
      const still = new Quaternion();
      points.forEach((p, i) => bulb.setMatrixAt(i, m.compose(p, still, hidden.has(i) ? none : one)));
      bulb.instanceMatrix.needsUpdate = true;
      bulb.computeBoundingSphere();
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
