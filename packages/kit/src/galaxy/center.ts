/**
 * The galaxy centre, built from three modules (K9; plan, section 9): a core, a crown around it
 * and something in its surroundings. 8 cores × 6 crowns × 6 surrounds × two free colours.
 *
 *   core      sun, binary, pulsar, black-hole, nebula-heart, crystal, clockwork-sun, lantern-star
 *   crown     none, flare, beams, halo-ring, plasma, petals
 *   surround  none, dust-belt, comet-shower, trinkets, asteroids, aurora
 *
 * Every module moves a little on its own (idle) and has a show for a tap (`poke`, 3 s). Time is a
 * function, not a running sum: `update(t, show)` poses everything for that moment, so a seek
 * looks the same as playing there. Randomness comes from the galaxy seed only.
 *
 * Sizes: the core is about 1 unit across in radius; the surroundings stay inside 3 units, where
 * the first orbit starts (`GALAXY_LIMITS.rMin`).
 *
 * Draw calls: the centre draws next to 100 planets in the overview (budget ≤ 50 calls for all of
 * it), so a module never draws its repeated pieces one by one. Pieces that move together are one
 * merged geometry (`merged()`); pieces that move on their own are instances (`glowBatch()` for
 * glows, `InstancedMesh` for meshes). Every centre stays at or under `CENTER_MAX_DRAWS` calls.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  SphereGeometry,
  Sprite,
  TorusGeometry,
  BoxGeometry,
  Vector3,
  type Material,
} from 'three';
import { makeRng, subSeed, type Rng } from '../core/rng';
import { fbm, makeNoise3 } from '../core/noise';
import type { GalaxyCenter } from '../core/galaxy';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { glowMaterial, glowSprite, streakTexture } from './glow';
import { glowBatch, spriteCloud } from './sprites';

/** Length of the centre's poke show, in seconds. */
export const CENTER_SHOW_SECONDS = 3;

/** Most draw calls one centre (core + crown + surround) may make; tested for every combination. */
export const CENTER_MAX_DRAWS = 12;

/** One module of a galaxy centre: its object and a per-frame update. */
export interface CenterPart {
  object: Object3D;
  /** `t` = galaxy clock (s); `show` = 0..1 strength of the poke show right now. */
  update(t: number, show: number, showT: number): void;
}

/** A built galaxy centre: object, light, update and dispose. */
export interface Center {
  object: Group;
  /** The light the planets get from the centre (add it to the galaxy scene with the object). */
  light: { color: Color; intensity: number };
  update(t: number): void;
  /** Starts the show; returns its length (s). Runs on its own clock (`tick`). */
  poke(): number;
  /** Real-time step of the show clock (seconds). Returns true while the show runs. */
  tick(dt: number): boolean;
  readonly showing: boolean;
  triangles: number;
  dispose(): void;
}

/** 0 → 1 → 0 over the show (smooth). */
const bump = (u: number) => (u <= 0 || u >= 1 ? 0 : Math.sin(u * Math.PI) ** 2);

/**
 * Pieces that always move together, as one geometry: each piece is baked in place by its own
 * transform (what its `Object3D` would have been). The pieces must share one material.
 */
function merged(pieces: { geometry: BufferGeometry; at: Object3D }[]): BufferGeometry {
  const parts = pieces.map(({ geometry, at }) => {
    at.updateMatrix();
    return geometry.clone().applyMatrix4(at.matrix);
  });
  const g = mergeGeometries(parts);
  if (!g) throw new Error('centre: pieces with different attributes cannot be merged');
  for (const p of parts) p.dispose();
  for (const { geometry } of pieces) geometry.dispose();
  return g;
}

/** An `Object3D` used only to describe a transform (position, rotation, scale) for `merged()`. */
function place(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): Object3D {
  const o = new Object3D();
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  return o;
}

/** An instanced mesh of `count` pieces that move on their own (one draw call). */
function instanced(geometry: BufferGeometry, material: Material, count: number): InstancedMesh {
  const m = new InstancedMesh(geometry, material, count);
  // Its bounds would be computed once from the first pose; the pieces move, so never cull by them.
  m.frustumCulled = false;
  return m;
}

// --- cores -------------------------------------------------------------------------------------

function sunBall(radius: number, color: Color, accent: Color, seed: number, detail = 4): Mesh {
  const g = new IcosahedronGeometry(radius, detail);
  const noise = makeNoise3(seed);
  const p = g.getAttribute('position') as BufferAttribute;
  const col = new Float32Array(p.count * 3);
  const v = new Vector3();
  const c = new Color();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const n = fbm(noise, v.x * 2.5, v.y * 2.5, v.z * 2.5, 4) * 0.5 + 0.5;
    c.copy(color).lerp(accent, Math.max(0, Math.min(1, n * 1.2 - 0.25)));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new BufferAttribute(col, 3));
  const m = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  return new Mesh(g, m);
}

function halo(color: Color, size: number, opacity = 0.9): Sprite {
  const s = new Sprite(glowSprite(color, opacity));
  s.scale.setScalar(size);
  return s;
}

type Maker = (c: { color: Color; accent: Color; rng: Rng; seed: number }) => CenterPart;

const CORES: Record<string, Maker> = {
  sun({ color, accent, seed }) {
    const g = new Group();
    const ball = sunBall(0.85, color, accent, seed);
    const glow = halo(color, 4.2, 0.85);
    g.add(ball, glow);
    return {
      object: g,
      update(t, show) {
        ball.rotation.y = t * 0.05;
        const s = 1 + 0.03 * Math.sin(t * 1.3) + 0.25 * show;
        glow.scale.setScalar(4.2 * s);
        ball.scale.setScalar(1 + 0.08 * show);
      },
    };
  },
  binary({ color, accent, seed }) {
    const g = new Group();
    const a = sunBall(0.55, color, accent, seed);
    const b = sunBall(0.38, accent, color, seed + 1);
    const ga = halo(color, 2.8, 0.8);
    const gb = halo(accent, 2.1, 0.8);
    a.add(ga);
    b.add(gb);
    g.add(a, b);
    return {
      object: g,
      update(t, show) {
        const w = t * 0.6 + show * 6;
        const d = 0.85 - 0.25 * show;
        a.position.set(Math.cos(w) * d * 0.6, 0, Math.sin(w) * d * 0.6);
        b.position.set(-Math.cos(w) * d, 0, -Math.sin(w) * d);
      },
    };
  },
  pulsar({ color, accent }) {
    const g = new Group();
    const ball = new Mesh(
      new SphereGeometry(0.4, 24, 16),
      new MeshBasicMaterial({ color: '#ffffff', toneMapped: false }),
    );
    const glow = halo(color, 2.6, 1);
    const beamMat = glowMaterial(accent, 0.75, streakTexture());
    beamMat.side = DoubleSide;
    // Four beam planes that always turn together: one merged geometry, one draw call.
    const pieces: { geometry: BufferGeometry; at: Object3D }[] = [];
    for (const dir of [1, -1]) {
      for (let k = 0; k < 2; k++) {
        const at = place(0, dir * 3, 0, 0, (k * Math.PI) / 2, dir > 0 ? Math.PI / 2 : -Math.PI / 2);
        pieces.push({ geometry: new PlaneGeometry(6, 0.7), at });
      }
    }
    const beams = new Mesh(merged(pieces), beamMat);
    beams.rotation.z = 0.35;
    g.add(ball, glow, beams);
    return {
      object: g,
      update(t, show) {
        beams.rotation.y = t * (2.4 + show * 10);
        const pulse = 0.5 + 0.5 * Math.sin(t * 8);
        glow.scale.setScalar(2.2 + pulse * 0.6 + show * 1.5);
        beamMat.opacity = 0.55 + 0.25 * pulse + 0.2 * show;
      },
    };
  },
  'black-hole'({ color, accent }) {
    const g = new Group();
    const hole = new Mesh(new SphereGeometry(0.55, 32, 16), new MeshBasicMaterial({ color: '#000000' }));
    // Accretion disc: hot near the hole, cool at the edge (vertex colours, additive).
    const disc = new RingGeometry(0.75, 2.4, 96, 4);
    const p = disc.getAttribute('position') as BufferAttribute;
    const cols = new Float32Array(p.count * 3);
    const c = new Color();
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getX(i), p.getY(i));
      const u = (r - 0.75) / 1.65;
      c.copy(accent)
        .lerp(color, u)
        .multiplyScalar(Math.pow(1 - u, 1.4) * 1.6);
      cols.set([c.r, c.g, c.b], i * 3);
    }
    disc.setAttribute('color', new BufferAttribute(cols, 3));
    const discMat = new MeshBasicMaterial({
      vertexColors: true,
      side: DoubleSide,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const discMesh = new Mesh(disc, discMat);
    discMesh.rotation.x = -Math.PI / 2 + 0.25;
    const photon = new Mesh(new TorusGeometry(0.62, 0.025, 8, 96), glowMaterial(color, 0.9));
    photon.rotation.x = Math.PI / 2;
    const glow = halo(accent, 3.4, 0.45);
    g.add(glow, hole, discMesh, photon);
    return {
      object: g,
      update(t, show) {
        discMesh.rotation.z = -t * 0.5 - show * 4;
        const s = 1 + 0.35 * show;
        discMesh.scale.setScalar(s);
        photon.scale.setScalar(1 + 0.15 * Math.sin(t * 2) * 0.1 + 0.2 * show);
      },
    };
  },
  'nebula-heart'({ color, accent, rng }) {
    const g = new Group();
    // 36 puffs in one draw call (they were 36 sprites, 36 calls).
    const batch = glowBatch(36, 0.35);
    const puffs: { base: Vector3; size: number; ph: number }[] = [];
    for (let i = 0; i < 36; i++) {
      batch.setColor(i, i % 3 === 0 ? accent : color);
      const base = new Vector3(rng.float(-1, 1), rng.float(-0.5, 0.5), rng.float(-1, 1)).multiplyScalar(1.1);
      const size = rng.float(0.8, 2.2);
      puffs.push({ base, size, ph: rng.float(0, 6.28) });
    }
    g.add(batch.object);
    const core = halo(new Color('#ffffff'), 1.4, 1);
    g.add(core);
    const at = new Vector3();
    return {
      object: g,
      update(t, show) {
        puffs.forEach((p, i) => {
          const breathe = 1 + 0.12 * Math.sin(t * 0.7 + p.ph) + 0.5 * show;
          at.copy(p.base).multiplyScalar(1 + 0.4 * show);
          batch.set(i, at.x, at.y, at.z, p.size * breathe);
        });
        batch.commit();
        core.scale.setScalar(1.4 + 0.2 * Math.sin(t * 2) + show);
      },
    };
  },
  crystal({ color, accent }) {
    const g = new Group();
    const mat = new MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.9,
      metalness: 0.2,
      roughness: 0.15,
      flatShading: true,
    });
    const gem = new Mesh(new OctahedronGeometry(0.8, 0), mat);
    gem.scale.y = 1.5;
    const inner = new Mesh(new IcosahedronGeometry(0.42, 0), glowMaterial(accent, 0.9));
    const glow = halo(color, 3.2, 0.6);
    g.add(glow, gem, inner);
    return {
      object: g,
      update(t, show) {
        gem.rotation.y = t * 0.3 + show * 3;
        inner.rotation.set(t * 0.5, -t * 0.7, 0);
        mat.emissiveIntensity = 0.8 + 0.3 * Math.sin(t * 1.7) + show;
        g.position.y = 0.08 * Math.sin(t * 0.8) + 0.3 * show;
      },
    };
  },
  'clockwork-sun'({ color, accent, seed }) {
    const g = new Group();
    const ball = sunBall(0.62, color, accent, seed, 3);
    const brass = new MeshStandardMaterial({
      color: '#c9a04a',
      metalness: 0.85,
      roughness: 0.35,
      emissive: accent,
      emissiveIntensity: 0.15,
    });
    // The rim and its 24 teeth turn together: one merged geometry (it was 25 draw calls).
    const pieces: { geometry: BufferGeometry; at: Object3D }[] = [
      { geometry: new TorusGeometry(1.05, 0.07, 8, 64), at: place(0, 0, 0) },
    ];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      pieces.push({
        geometry: new BoxGeometry(0.16, 0.14, 0.12),
        at: place(Math.cos(a) * 1.16, Math.sin(a) * 1.16, 0, 0, 0, a),
      });
    }
    const gear = new Mesh(merged(pieces), brass);
    const hand = (len: number) => {
      const h = new Mesh(new BoxGeometry(0.06, len, 0.04), brass);
      h.geometry.translate(0, len / 2, 0);
      return h;
    };
    const hour = hand(0.55);
    const minute = hand(0.8);
    const face = new Group();
    face.add(hour, minute);
    face.position.z = 0.66;
    const tilt = new Group();
    tilt.add(gear, face);
    tilt.rotation.x = -0.5;
    g.add(halo(color, 3.6, 0.7), ball, tilt);
    return {
      object: g,
      update(t, show) {
        gear.rotation.z = -t * 0.2 - show * 2;
        minute.rotation.z = -t * 0.5 - show * 12;
        hour.rotation.z = -t * 0.04 - show;
        ball.rotation.y = t * 0.05;
      },
    };
  },
  'lantern-star'({ color, accent }) {
    const g = new Group();
    const frame = new MeshStandardMaterial({ color: '#3a3028', metalness: 0.6, roughness: 0.5 });
    const core = halo(color, 2.4, 1);
    const light = new Mesh(
      new IcosahedronGeometry(0.42, 2),
      new MeshBasicMaterial({ color: '#fff4d6', toneMapped: false }),
    );
    // Bars, cap, base and top ring never move apart: one merged geometry (it was 9 draw calls).
    const pieces: { geometry: BufferGeometry; at: Object3D }[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      pieces.push({
        geometry: new CylinderGeometry(0.035, 0.035, 1.5, 6),
        at: place(Math.cos(a) * 0.7, 0, Math.sin(a) * 0.7),
      });
    }
    pieces.push(
      { geometry: new ConeGeometry(0.85, 0.45, 6), at: place(0, 0.95, 0) },
      { geometry: new CylinderGeometry(0.8, 0.6, 0.18, 6), at: place(0, -0.82, 0) },
      { geometry: new TorusGeometry(0.14, 0.03, 6, 16), at: place(0, 1.28, 0) },
    );
    const cage = new Mesh(merged(pieces), frame);
    const glass = new Mesh(new CylinderGeometry(0.68, 0.68, 1.4, 6, 1, true), glowMaterial(accent, 0.18));
    g.add(core, light, glass, cage);
    return {
      object: g,
      update(t, show) {
        const flicker = 0.85 + 0.1 * Math.sin(t * 7.3) + 0.05 * Math.sin(t * 13.1);
        core.scale.setScalar(2.4 * flicker + show * 2);
        g.rotation.y = Math.sin(t * 0.3) * 0.2 + show * Math.PI * 2 * Math.min(1, show);
        g.position.y = 0.05 * Math.sin(t * 0.9);
      },
    };
  },
};

// --- crowns ------------------------------------------------------------------------------------

const CROWNS: Record<string, Maker> = {
  none: () => ({ object: new Group(), update() {} }),
  flare({ color, accent, rng }) {
    const g = new Group();
    // 14 flames in one draw call (they were 14 sprites).
    const batch = glowBatch(14, 0.7);
    const flames: { a: number; ph: number }[] = [];
    for (let i = 0; i < 14; i++) {
      batch.setColor(i, i % 2 ? color : accent);
      const a = (i / 14) * Math.PI * 2;
      flames.push({ a, ph: rng.float(0, 6.28) });
    }
    g.add(batch.object);
    return {
      object: g,
      update(t, show) {
        flames.forEach((f, i) => {
          const r = 1.05 + 0.12 * Math.sin(t * 2.1 + f.ph) + 0.6 * show;
          batch.set(
            i,
            Math.cos(f.a + t * 0.1) * r,
            Math.sin(f.a + t * 0.1) * r * 0.9,
            0,
            0.6 + 0.25 * Math.sin(t * 3 + f.ph) + 0.6 * show,
          );
        });
        batch.commit();
        g.quaternion.identity();
      },
    };
  },
  beams({ color }) {
    const g = new Group();
    const mat = glowMaterial(color, 0.45, streakTexture());
    mat.side = DoubleSide;
    const n = 8;
    // Eight beams that turn together: one merged geometry, one draw call.
    const pieces: { geometry: BufferGeometry; at: Object3D }[] = [];
    for (let i = 0; i < n; i++) {
      pieces.push({
        geometry: new PlaneGeometry(3.4, 0.5).translate(1.7 + 0.7, 0, 0),
        at: place(0, 0, 0, 0, (i / n) * Math.PI * 2, 0),
      });
    }
    g.add(new Mesh(merged(pieces), mat));
    return {
      object: g,
      update(t, show) {
        g.rotation.y = t * 0.15 + show * 3;
        g.scale.setScalar(1 + 0.4 * show);
        mat.opacity = 0.35 + 0.1 * Math.sin(t * 1.5) + 0.4 * show;
      },
    };
  },
  'halo-ring'({ color, accent }) {
    const g = new Group();
    const a = new Mesh(new TorusGeometry(1.5, 0.05, 8, 96), glowMaterial(color, 0.85));
    const b = new Mesh(new TorusGeometry(1.75, 0.025, 8, 96), glowMaterial(accent, 0.6));
    a.rotation.x = Math.PI / 2 - 0.3;
    b.rotation.x = Math.PI / 2 + 0.25;
    g.add(a, b);
    return {
      object: g,
      update(t, show) {
        a.rotation.z = t * 0.2;
        b.rotation.z = -t * 0.15;
        g.scale.setScalar(1 + 0.25 * show);
        g.rotation.y = show * Math.PI;
      },
    };
  },
  plasma({ color, seed }) {
    const geo = new IcosahedronGeometry(1.25, 3);
    const p = geo.getAttribute('position') as BufferAttribute;
    const rest = Float32Array.from(p.array as Float32Array);
    const noise = makeNoise3(seed);
    const mat = glowMaterial(color, 0.22);
    mat.side = DoubleSide;
    const mesh = new Mesh(geo, mat);
    // Two noise values and a phase per vertex, computed once: each frame only blends them with a
    // sine (≈ 0.02 ms for all vertices; evaluating fbm per vertex per frame cost ≈ 0.8 ms).
    const n0 = new Float32Array(p.count);
    const n1 = new Float32Array(p.count);
    const ph = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const x = rest[i * 3]!;
      const y = rest[i * 3 + 1]!;
      const z = rest[i * 3 + 2]!;
      n0[i] = fbm(noise, x * 1.4, y * 1.4, z * 1.4, 2);
      n1[i] = fbm(noise, x * 1.4 + 17.3, y * 1.4 - 4.1, z * 1.4 + 9.7, 2);
      ph[i] = fbm(noise, x * 0.7 - 3.3, y * 0.7, z * 0.7 + 5.5, 1) * Math.PI * 2;
    }
    return {
      object: mesh,
      update(t, show) {
        const a = t * 0.35;
        for (let i = 0; i < p.count; i++) {
          const n = n0[i]! * Math.cos(a + ph[i]!) + n1[i]! * Math.sin(a * 0.8 + ph[i]!);
          const k = 1 + n * 0.18 + 0.25 * show;
          p.setXYZ(i, rest[i * 3]! * k, rest[i * 3 + 1]! * k, rest[i * 3 + 2]! * k);
        }
        p.needsUpdate = true;
        mat.opacity = 0.18 + 0.08 * Math.sin(t) + 0.2 * show;
      },
    };
  },
  petals({ color, accent }) {
    const g = new Group();
    const n = 8;
    // Eight petals in one draw call: instances of one petal, coloured per instance (white material
    // × instance colour = the petal's colour, as eight materials drew it before).
    const mesh = instanced(new CircleishPetal(), glowMaterial('#ffffff', 0.5), n);
    for (let i = 0; i < n; i++) mesh.setColorAt(i, i % 2 ? color : accent);
    g.add(mesh);
    const holder = new Matrix4();
    const tilt = new Matrix4();
    const m = new Matrix4();
    return {
      object: g,
      update(t, show) {
        const open = 0.5 + 0.08 * Math.sin(t * 0.6) + 0.45 * show;
        tilt.makeRotationZ(-open);
        for (let i = 0; i < n; i++) {
          holder.makeRotationY((i / n) * Math.PI * 2);
          mesh.setMatrixAt(i, m.multiplyMatrices(holder, tilt));
        }
        mesh.instanceMatrix.needsUpdate = true;
      },
    };
  },
};

/** A petal: a flat leaf shape from the centre outwards (2 × 0.7), 32 triangles. */
class CircleishPetal extends BufferGeometry {
  constructor() {
    super();
    const pos: number[] = [0, 0, 0];
    const n = 16;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const x = 0.9 + u * 1.6;
      const w = Math.sin(u * Math.PI) * 0.38;
      pos.push(x, 0, w, x, 0, -w);
    }
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = 1 + i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    idx.push(0, 1, 2);
    this.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    this.setIndex(idx);
    this.computeVertexNormals();
  }
}

// --- surrounds ---------------------------------------------------------------------------------

const SURROUNDS: Record<string, Maker> = {
  none: () => ({ object: new Group(), update() {} }),
  'dust-belt'({ color, accent, rng }) {
    const n = 2400;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const c = new Color();
    for (let i = 0; i < n; i++) {
      const a = rng.float(0, Math.PI * 2);
      const r = 2.1 + Math.pow(rng.next(), 0.7) * 0.8;
      pos.set([Math.cos(a) * r, rng.float(-0.06, 0.06), Math.sin(a) * r], i * 3);
      c.copy(color).lerp(accent, rng.next());
      col.set([c.r, c.g, c.b], i * 3);
    }
    // Sprite dots, not Points: WebGPU draws points 1 px wide (see sprites.ts).
    const cloud = spriteCloud(pos, col, { size: 0.05 });
    return {
      object: cloud.object,
      update(t, show) {
        cloud.object.rotation.y = t * 0.05 + show * 1.5;
        cloud.setSize(0.05 + 0.04 * show);
      },
    };
  },
  'comet-shower'({ color, rng }) {
    const g = new Group();
    const tailMat = glowMaterial(color, 0.7, streakTexture());
    tailMat.side = DoubleSide;
    // Six comets in two draw calls: the tails are instances of one plane, the heads one glow batch
    // (they were six meshes and six sprites).
    const tails = instanced(new PlaneGeometry(0.9, 0.12).translate(0.45, 0, 0), tailMat, 6);
    const heads = glowBatch(6, 1);
    const white = new Color('#ffffff');
    const comets: { holder: Matrix4; a: number; e: number; r: number; speed: number }[] = [];
    for (let i = 0; i < 6; i++) {
      heads.setColor(i, white);
      comets.push({
        holder: new Matrix4().makeRotationX(rng.float(-0.6, 0.6)),
        a: rng.float(0, 6.28),
        e: rng.float(0.3, 0.6),
        r: rng.float(2, 2.8),
        speed: rng.float(0.3, 0.6),
      });
    }
    g.add(tails, heads.object);
    const own = new Matrix4();
    const m = new Matrix4();
    const at = new Vector3();
    return {
      object: g,
      update(t, show) {
        comets.forEach((c, i) => {
          const a = c.a + t * c.speed * (1 + 3 * show);
          const r = c.r * (1 - c.e * Math.cos(a)) * 0.75;
          // The tail points away from the centre (turned by -a about its own up axis).
          own.makeRotationY(-a).setPosition(Math.cos(a) * r, 0, Math.sin(a) * r);
          tails.setMatrixAt(i, m.multiplyMatrices(c.holder, own));
          at.set(Math.cos(a) * r, 0, Math.sin(a) * r).applyMatrix4(c.holder);
          heads.set(i, at.x, at.y, at.z, 0.35);
        });
        tails.instanceMatrix.needsUpdate = true;
        heads.commit();
      },
    };
  },
  trinkets({ color, accent, rng }) {
    const g = new Group();
    const mats = [
      new MeshStandardMaterial({ color, metalness: 0.6, roughness: 0.3 }),
      new MeshStandardMaterial({ color: accent, metalness: 0.2, roughness: 0.6 }),
    ];
    const shapes = [
      new TorusGeometry(0.1, 0.035, 8, 20),
      new BoxGeometry(0.15, 0.15, 0.15),
      new ConeGeometry(0.09, 0.2, 8),
      new OctahedronGeometry(0.11),
    ];
    // Item i has shape i % 4 and material i % 2, so there are four kinds (shape, material): one
    // instanced mesh per kind, four draw calls for the 14 items (they were 14).
    const kinds = shapes.map((shape, k) => {
      const count = Math.ceil((14 - k) / shapes.length);
      return instanced(shape, mats[k % 2]!, count);
    });
    const items: { kind: number; slot: number; a: number; r: number; y: number; spin: number }[] = [];
    for (let i = 0; i < 14; i++) {
      items.push({
        kind: i % shapes.length,
        slot: Math.floor(i / shapes.length),
        a: (i / 14) * Math.PI * 2,
        r: rng.float(2.1, 2.7),
        y: rng.float(-0.25, 0.25),
        spin: rng.float(0.5, 1.5),
      });
    }
    g.add(...kinds);
    const o = new Object3D();
    return {
      object: g,
      update(t, show) {
        for (const it of items) {
          const a = it.a + t * 0.12;
          o.position.set(
            Math.cos(a) * it.r,
            it.y + Math.sin(t + it.a) * 0.05 + show * Math.sin(it.a * 3) * 0.4,
            Math.sin(a) * it.r,
          );
          o.rotation.set(t * it.spin, t * it.spin * 0.7, 0);
          o.updateMatrix();
          kinds[it.kind]!.setMatrixAt(it.slot, o.matrix);
        }
        for (const k of kinds) k.instanceMatrix.needsUpdate = true;
      },
    };
  },
  asteroids({ rng, seed }) {
    const n = 140;
    const geo = new IcosahedronGeometry(0.06, 0);
    const noise = makeNoise3(seed);
    const p = geo.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const v = new Vector3().fromBufferAttribute(p, i);
      v.multiplyScalar(1 + fbm(noise, v.x * 20, v.y * 20, v.z * 20, 2) * 0.5);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const mesh = new InstancedMesh(geo, new MeshStandardMaterial({ color: '#8a7f74', roughness: 0.95 }), n);
    const rocks = Array.from({ length: n }, () => ({
      a: rng.float(0, 6.28),
      r: rng.float(2.05, 2.85),
      y: rng.float(-0.08, 0.08),
      s: rng.float(0.5, 1.6),
      spin: rng.float(-1, 1),
    }));
    const m = new Matrix4();
    const q = new Quaternion();
    const v = new Vector3();
    const sc = new Vector3();
    const ax = new Vector3(0.3, 1, 0.2).normalize();
    return {
      object: mesh,
      update(t, show) {
        rocks.forEach((r, i) => {
          const a = r.a + t * 0.06 * (2.4 / r.r);
          v.set(Math.cos(a) * r.r, r.y + show * Math.sin(a * 5) * 0.2, Math.sin(a) * r.r);
          q.setFromAxisAngle(ax, t * r.spin);
          sc.setScalar(r.s);
          mesh.setMatrixAt(i, m.compose(v, q, sc));
        });
        mesh.instanceMatrix.needsUpdate = true;
      },
    };
  },
  aurora({ color, accent }) {
    const g = new Group();
    const curtains: { mesh: Mesh; rest: Float32Array; angle: Float32Array; ph: number }[] = [];
    for (let k = 0; k < 3; k++) {
      const geo = new CylinderGeometry(2.3 + k * 0.2, 2.3 + k * 0.2, 0.9, 96, 6, true);
      const p = geo.getAttribute('position') as BufferAttribute;
      const col = new Float32Array(p.count * 3);
      const c = new Color();
      for (let i = 0; i < p.count; i++) {
        const u = (p.getY(i) + 0.45) / 0.9;
        c.copy(k % 2 ? accent : color).multiplyScalar(Math.pow(1 - u, 1.2) * Math.min(1, u * 4));
        col.set([c.r, c.g, c.b], i * 3);
      }
      geo.setAttribute('color', new BufferAttribute(col, 3));
      const mat = new MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
        opacity: 0.6,
      });
      const mesh = new Mesh(geo, mat);
      mesh.position.y = 0.2 + k * 0.08;
      const rest = Float32Array.from(p.array as Float32Array);
      const angle = new Float32Array(p.count);
      for (let i = 0; i < p.count; i++) angle[i] = Math.atan2(rest[i * 3 + 2]!, rest[i * 3]!) * 5;
      curtains.push({ mesh, rest, angle, ph: k * 1.7 });
      g.add(mesh);
    }
    return {
      object: g,
      update(t, show) {
        for (const c of curtains) {
          const p = c.mesh.geometry.getAttribute('position') as BufferAttribute;
          for (let i = 0; i < p.count; i++) {
            const x = c.rest[i * 3]!;
            const z = c.rest[i * 3 + 2]!;
            const w = 1 + 0.06 * Math.sin(c.angle[i]! + t * 0.8 + c.ph) + 0.15 * show;
            p.setXYZ(i, x * w, c.rest[i * 3 + 1]! * (1 + 0.5 * show), z * w);
          }
          p.needsUpdate = true;
        }
      },
    };
  },
};

/** Builds a centre from its recipe part. Unknown module ids fall back to the first of each list. */
export function makeCenter(center: GalaxyCenter, seed: number): Center {
  const color = new Color(center.color);
  const accent = new Color(center.accent);
  const root = new Group();
  root.name = 'galaxy-center';
  const parts: CenterPart[] = [];
  const add = (list: Record<string, Maker>, id: string, fallback: string, label: string) => {
    const make = list[id] ?? list[fallback]!;
    const part = make({
      color,
      accent,
      rng: makeRng(subSeed(seed, label)),
      seed: subSeed(seed, `${label}-noise`),
    });
    part.object.name = `${label}:${list[id] ? id : fallback}`;
    root.add(part.object);
    parts.push(part);
  };
  add(CORES, center.core, 'sun', 'core');
  add(CROWNS, center.crown, 'none', 'crown');
  add(SURROUNDS, center.surround, 'none', 'surround');
  let clock = 0;
  let showT = -1;
  let posedOnce = false;
  const pose = () => {
    const s = showT >= 0 ? bump(showT / CENTER_SHOW_SECONDS) : 0;
    for (const p of parts) p.update(clock, s, showT);
  };
  pose();
  let triangles = 0;
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const g = m.geometry;
    const n = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    triangles += n * ((o as InstancedMesh).isInstancedMesh ? (o as InstancedMesh).count : 1);
  });
  return {
    object: root,
    light: {
      color: color.clone().lerp(new Color('#ffffff'), 0.35),
      intensity: center.core === 'black-hole' ? 1.4 : 2.4,
    },
    update(t) {
      // Same moment, no show running: the pose is already right (a paused galaxy costs nothing).
      if (t === clock && showT < 0 && posedOnce) return;
      clock = t;
      posedOnce = true;
      pose();
    },
    poke() {
      showT = 0;
      return CENTER_SHOW_SECONDS;
    },
    tick(dt) {
      if (showT < 0) return false;
      showT += Math.max(0, dt);
      if (showT > CENTER_SHOW_SECONDS) showT = -1;
      pose();
      return true;
    },
    get showing() {
      return showT >= 0;
    },
    triangles,
    dispose() {
      const mats = new Set<Material>();
      root.traverse((o) => {
        const m = o as Mesh;
        if (m.geometry) m.geometry.dispose();
        // Instanced meshes also hold per-instance buffers (matrices, colours).
        if ((o as InstancedMesh).isInstancedMesh) (o as InstancedMesh).dispose();
        const mm = (o as Mesh).material as Material | Material[] | undefined;
        if (mm) for (const x of Array.isArray(mm) ? mm : [mm]) mats.add(x);
      });
      for (const m of mats) m.dispose();
      root.removeFromParent();
    },
  };
}
