/**
 * The planet's air (K7): a soft rim glow and floating clouds, from the recipe's `atmosphere`
 * (topics have set it since K6d; it was not drawn until now). The glow is two slightly larger
 * spheres drawn from the inside (their back faces), added on top of the background: only the
 * rim around the planet shows, the planet itself hides the rest. Clouds are lumpy puffs merged
 * into one mesh that drifts slowly with the planet clock.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  Color,
  DataTexture,
  PlaneGeometry,
  Quaternion,
  RGBAFormat,
  SRGBColorSpace,
  type Camera,
  type Texture,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Atmosphere } from '../core/recipe';
import { makeRng, subSeed } from '../core/rng';

export interface Air {
  object: Group;
  /** Triangles it draws. */
  triangles: number;
  update(clock: number, camera?: Camera): void;
  dispose(): void;
}

/** Cloud puffs at full cover. */
export const MAX_CLOUDS = 16;

/**
 * Builds the air for a planet of radius `R`; `tint` colours the glow (the recipe's own tint,
 * else the palette's accent). Returns null when the atmosphere has neither glow nor clouds.
 */
export function makeAir(
  a: Atmosphere,
  R: number,
  tint: string,
  seed: number,
  maxTriangles: number,
): Air | null {
  if (a.glow <= 0 && a.clouds <= 0) return null;
  const group = new Group();
  group.name = 'air';
  const mats: (MeshBasicMaterial | MeshStandardMaterial)[] = [];
  const geos: BufferGeometry[] = [];
  const textures: Texture[] = [];
  let triangles = 0;
  let halo: Mesh | null = null;
  if (a.glow > 0) {
    // A square facing the camera through the planet's centre, painted with a soft ring that
    // peaks at the planet's edge: the planet hides the middle, the rim glows and fades out.
    const N = 128;
    const H = 1.3;
    const data = new Uint8Array(N * N * 4);
    const col = new Color(a.tint ?? tint);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const rho = Math.hypot((x + 0.5) / N - 0.5, (y + 0.5) / N - 0.5) * 2 * H;
        const d = rho - 1;
        const v = d < -0.02 ? 0 : d < 0 ? (d + 0.02) / 0.02 : Math.exp(-d * 18);
        const i = (y * N + x) * 4;
        data[i] = Math.round(col.r * 255);
        data[i + 1] = Math.round(col.g * 255);
        data[i + 2] = Math.round(col.b * 255);
        data[i + 3] = Math.round(Math.min(1, v) * 255);
      }
    const tex = new DataTexture(data, N, N, RGBAFormat);
    tex.colorSpace = SRGBColorSpace;
    tex.needsUpdate = true;
    textures.push(tex);
    const m = new MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: Math.min(1, a.glow * 1.5),
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    m.name = 'air-glow';
    const g = new PlaneGeometry(2 * H * R, 2 * H * R);
    halo = new Mesh(g, m);
    halo.name = 'air-glow';
    halo.userData.noExport = true;
    halo.renderOrder = -1;
    group.add(halo);
    mats.push(m);
    geos.push(g);
    triangles += 2;
  }
  const clouds = new Group();
  clouds.name = 'clouds';
  if (a.clouds > 0) {
    const rng = makeRng(subSeed(seed, 'clouds'));
    const n = Math.round(a.clouds * MAX_CLOUDS);
    const parts: BufferGeometry[] = [];
    let tris = 0;
    for (let i = 0; i < n; i++) {
      // Clouds keep to the upper and middle sky of the planet, where the camera looks.
      const y = rng.float(-0.35, 0.9);
      const t = rng.float(0, Math.PI * 2);
      const r = Math.sqrt(1 - y * y);
      const up = new Vector3(r * Math.sin(t), y, r * Math.cos(t));
      const side = new Vector3(0, 1, 0).cross(up).normalize();
      if (side.lengthSq() < 0.5) side.set(1, 0, 0);
      const fwd = new Vector3().crossVectors(side, up);
      const h = R + rng.float(0.13, 0.2);
      const puffs = rng.range(4, 7);
      for (let k = 0; k < puffs; k++) {
        const s = rng.float(0.026, 0.05) * (k === 0 ? 1.35 : 1);
        const raw = new IcosahedronGeometry(1, 1);
        raw.deleteAttribute('normal');
        raw.deleteAttribute('uv');
        const g = mergeVertices(raw);
        raw.dispose();
        g.scale(s, s * 0.62, s);
        // Puffs gather in a loose clump, a little lower at the edges.
        const along = (k - (puffs - 1) / 2) * 0.034 + rng.float(-0.01, 0.01);
        const across = rng.float(-0.022, 0.022);
        const c = up
          .clone()
          .multiplyScalar(h - Math.abs(along) * 0.25)
          .addScaledVector(side, along)
          .addScaledVector(fwd, across);
        // Flatten along the planet's normal: turn the puff so its short axis points outwards.
        g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), up));
        g.translate(c.x, c.y, c.z);
        const add = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
        if (triangles + tris + add > maxTriangles) {
          g.dispose();
          continue;
        }
        tris += add;
        parts.push(g);
      }
    }
    if (parts.length) {
      const merged = mergeGeometries(parts);
      for (const p of parts) p.dispose();
      merged.computeVertexNormals();
      // A little colour variation: lighter tops.
      const pos = merged.getAttribute('position');
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const v = 0.86 + 0.14 * Math.min(1, Math.max(0, (pos.getY(i) / R + 1) / 2));
        col.set([v, v, v * 1.02], i * 3);
      }
      merged.setAttribute('color', new BufferAttribute(col, 3));
      const m = new MeshStandardMaterial({
        color: '#ffffff',
        roughness: 1,
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      });
      m.name = 'clouds';
      const mesh = new Mesh(merged, m);
      mesh.name = 'clouds';
      mesh.userData.noExport = true;
      clouds.add(mesh);
      mats.push(m);
      geos.push(merged);
      triangles += tris;
    }
  }
  group.add(clouds);
  return {
    object: group,
    triangles,
    update(clock, camera) {
      // One slow turn every ~10 minutes of planet clock.
      clouds.rotation.y = clock * 0.01;
      if (halo && camera) {
        // Face the camera: undo the planet's own turn, then copy the camera's.
        group.updateWorldMatrix(true, false);
        const inv = new Quaternion();
        group.getWorldQuaternion(inv).invert();
        halo.quaternion.copy(inv.multiply(camera.quaternion));
      }
    },
    dispose() {
      for (const t of textures) t.dispose();
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
