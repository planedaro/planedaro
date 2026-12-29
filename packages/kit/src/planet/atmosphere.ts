/**
 * The planet's air (K7): a soft rim glow and floating clouds, from the recipe's `atmosphere`
 * (topics have set it since K6d; it was not drawn until now). The glow is two slightly larger
 * spheres drawn from the inside (their back faces), added on top of the background: only the
 * rim around the planet shows, the planet itself hides the rest. Clouds are lumpy puffs merged
 * into one mesh that drifts slowly with the planet clock.
 */
import {
  AdditiveBlending,
  DoubleSide,
  LinearFilter,
  RepeatWrapping,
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
  BufferGeometry,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Atmosphere } from '../core/recipe';
import { makeRng, subSeed } from '../core/rng';
import { ROUND_SURFACE, type Surface } from '../mixer/surface';
import { makeRim, type Rim } from './rim';

export interface Air {
  object: Group;
  /** Triangles it draws. */
  triangles: number;
  update(clock: number, camera?: Camera): void;
  dispose(): void;
}

/** Columns round a polar-light curtain and rows up it. */
const AURORA_COLS = 96;
const AURORA_ROWS = 6;

/** Cloud puffs at full cover. */
export const MAX_CLOUDS = 16;

/**
 * Builds the air for a planet of radius `R`; `tint` colours the glow (the recipe's own tint,
 * else the palette's accent). Returns null when the atmosphere has neither glow, clouds nor
 * polar lights (K14b: `aurora`, curtains of green and violet light over both poles).
 */
export function makeAir(
  a: Atmosphere,
  R: number,
  tint: string,
  seed: number,
  maxTriangles: number,
  surface: Surface = ROUND_SURFACE,
): Air | null {
  const aurora = a.aurora ?? 0;
  if (a.glow <= 0 && a.clouds <= 0 && aurora <= 0) return null;
  const group = new Group();
  group.name = 'air';
  const mats: (MeshBasicMaterial | MeshStandardMaterial)[] = [];
  const geos: BufferGeometry[] = [];
  const textures: Texture[] = [];
  let triangles = 0;
  let halo: Mesh | null = null;
  let rim: Rim | null = null;
  if (a.glow > 0 && !surface.round) {
    // 0.4: a glow that follows the outline of the body, mountains included.
    rim = makeRim(surface, new Color(a.tint ?? tint), Math.min(1, a.glow * 1.5));
    group.add(rim.object);
    mats.push(rim.material);
    geos.push(rim.object.geometry);
    triangles += rim.triangles;
  } else if (a.glow > 0) {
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
    // Smooth between texels: without this the glow shows as little squares up close.
    tex.magFilter = LinearFilter;
    tex.minFilter = LinearFilter;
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
      const h = cloudBase(surface, y) + rng.float(0.13, 0.2);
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
  // --- K14b: polar lights. A ring of soft curtains over each pole, waving slowly.
  let curtains: { mesh: Mesh; rest: Float32Array }[] = [];
  if (aurora > 0) {
    const tex = auroraTexture();
    textures.push(tex);
    const m = new MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      vertexColors: true,
      opacity: 0.2 + 0.3 * aurora,
    });
    m.name = 'aurora';
    m.userData.nightOpacity = { day: 0.15 + 0.25 * aurora, night: 0.3 + 0.45 * aurora };
    mats.push(m);
    for (const pole of [1, -1]) {
      const g = auroraGeometry(R, pole);
      if (!surface.round) {
        // The curtains stand on the body's own crown, however tall or wide it is.
        const k = Math.max(surface.form([0, pole, 0]), cloudBase(surface, 0.85 * pole)) / R;
        g.scale(k, k, k);
      }
      const mesh = new Mesh(g, m);
      mesh.name = 'aurora';
      // Light, not a thing: no shadow, not in a picture of the model.
      mesh.userData.noExport = true;
      mesh.userData.castShadow = false;
      mesh.renderOrder = 3;
      group.add(mesh);
      geos.push(g);
      curtains.push({ mesh, rest: (g.getAttribute('position').array as Float32Array).slice() });
      triangles += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    }
  }
  return {
    object: group,
    triangles,
    update(clock, camera) {
      // One slow turn every ~10 minutes of planet clock.
      clouds.rotation.y = clock * 0.01;
      // The curtains ripple: each column sways round the pole, the slower the higher.
      for (const c of curtains) {
        c.mesh.rotation.y = clock * 0.02;
        const pos = c.mesh.geometry.getAttribute('position') as BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const x = c.rest[i * 3]!;
          const y = c.rest[i * 3 + 1]!;
          const z = c.rest[i * 3 + 2]!;
          const ang = Math.atan2(z, x);
          const w = 1 + 0.05 * Math.sin(ang * 5 + clock * 0.7) + 0.03 * Math.sin(ang * 11 - clock * 1.1);
          pos.setXYZ(i, x * w, y, z * w);
        }
        pos.needsUpdate = true;
        if (camera) softenEdges(c.mesh, camera);
      }
      if (rim && camera) rim.update(camera);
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

/**
 * How high above the centre the clouds start at height `y` on the unit ball: they drift round the
 * axis, so they keep above the widest part of the body on their way. Peaks may reach into them.
 */
function cloudBase(s: Surface, y: number): number {
  if (s.round) return s.min;
  const r = Math.sqrt(Math.max(0, 1 - y * y));
  let base = 0;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    base = Math.max(base, s.form([r * Math.sin(a), y, r * Math.cos(a)]));
  }
  return base + (s.sea ?? 0) + (s.max - base) * 0.25;
}

/**
 * A curtain seen edge-on would end in a hard line, so each column dims as it turns side-on to the
 * camera. The light is added to the picture: a darker vertex colour is a fainter light.
 */
function softenEdges(mesh: Mesh, camera: Camera): void {
  mesh.updateWorldMatrix(true, false);
  const eye = mesh.worldToLocal(new Vector3().setFromMatrixPosition(camera.matrixWorld));
  const pos = mesh.geometry.getAttribute('position') as BufferAttribute;
  const color = mesh.geometry.getAttribute('color') as BufferAttribute;
  const step = AURORA_ROWS + 1;
  const last = AURORA_COLS * step;
  const at = new Vector3();
  const along = new Vector3();
  const up = new Vector3();
  const other = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    at.fromBufferAttribute(pos, i);
    // Which way the curtain runs here, from the columns on both sides (the first is also the last).
    along.fromBufferAttribute(pos, i >= last ? i - last + step : i + step);
    along.sub(other.fromBufferAttribute(pos, i < step ? i + last - step : i - step));
    // And which way it rises, from its foot to its top.
    const foot = i - (i % step);
    up.fromBufferAttribute(pos, foot + AURORA_ROWS).sub(other.fromBufferAttribute(pos, foot));
    // How squarely it faces the camera: 0 edge-on, 1 face-on.
    const facing = Math.abs(along.cross(up).normalize().dot(at.subVectors(eye, at).normalize()));
    const t = Math.min(1, facing / 0.7);
    const k = t * t * (3 - 2 * t);
    color.setXYZ(i, k, k, k);
  }
  color.needsUpdate = true;
}

/** Polar-light colours up a curtain: green at the foot, violet at the top, fading out. */
function auroraTexture(): DataTexture {
  const w = 64;
  const h = 64;
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const t = y / (h - 1);
    // Green → teal → violet; bright near the foot, fading to nothing at the top and the very foot.
    const r = 0.15 + 0.55 * Math.max(0, t - 0.45) * 1.8;
    const g = 0.95 * (1 - t) + 0.25 * t;
    const b = 0.45 + 0.5 * t;
    const a = Math.min(1, t / 0.25) * Math.pow(1 - t, 1.6);
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      // Vertical streaks: the curtain is brighter in folds and thin between them.
      const streak =
        0.35 +
        0.65 * Math.pow(Math.abs(Math.sin((x / w) * Math.PI * 7 + Math.sin((x / w) * Math.PI * 3) * 1.5)), 2);
      d[o] = Math.round(Math.min(1, r) * 255);
      d[o + 1] = Math.round(Math.min(1, g) * 255);
      d[o + 2] = Math.round(Math.min(1, b) * 255);
      d[o + 3] = Math.round(a * streak * 255);
    }
  }
  const tex = new DataTexture(d, w, h);
  tex.wrapS = RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = SRGBColorSpace;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** A wavy ring of curtain round one pole (pole = 1 north, -1 south), standing out from the planet. */
function auroraGeometry(R: number, pole: number): BufferGeometry {
  const cols = AURORA_COLS;
  const rows = AURORA_ROWS;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const polar = 0.5; // radians from the pole where the curtain stands
  for (let i = 0; i <= cols; i++) {
    const a = (i / cols) * Math.PI * 2;
    // The foot wanders a little towards and away from the pole.
    const p = polar + 0.08 * Math.sin(a * 3) + 0.05 * Math.sin(a * 7 + 1);
    for (let j = 0; j <= rows; j++) {
      const t = j / rows;
      const r = R * (1.12 + 0.38 * t);
      const ring = Math.sin(p) * r;
      pos.push(Math.cos(a) * ring, pole * Math.cos(p) * r, Math.sin(a) * ring);
      uv.push(i / cols, t);
    }
  }
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const a = i * (rows + 1) + j;
      const b = a + rows + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('color', new BufferAttribute(new Float32Array(pos.length).fill(1), 3));
  g.setIndex(idx);
  return g;
}
