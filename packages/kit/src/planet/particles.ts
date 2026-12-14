/**
 * Particles (K7): steam, sparks, leaves, letters, notes, sparkles, radio rings, rain and
 * fireworks. They are not simulated step by step: every particle's place is a function of
 * time (its emitter's clock minus its own birth time), so a still planet, a jump on the time
 * slider and a recording all show the same thing, and nothing piles up while a tab sleeps.
 *
 * All particles of a planet share two instanced meshes (small octahedra stretched per kind,
 * and thin rings), so they cost two draw calls however many emitters there are. A particle
 * that is not alive is folded to a point.
 */
import {
  Color,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  OctahedronGeometry,
  Quaternion,
  TorusGeometry,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import { Group } from 'three';
import { hash32 } from '../core/rng';

export type ParticleKind =
  | 'steam'
  | 'smoke'
  | 'sparkle'
  | 'leaf'
  | 'spark'
  | 'letter'
  | 'note'
  | 'ring'
  | 'rain'
  | 'firework'
  | 'puff';

/**
 * Which clock drives an emitter: the planet clock (stands still on a still planet), the poke
 * show, or real time (secrets and their hints, which also play on a still planet).
 */
export type ParticleClock = 'planet' | 'show' | 'real';

export interface Emitter {
  kind: ParticleKind;
  /** Planet-space origin and the outward direction there (unit). */
  at: Vector3;
  up: Vector3;
  clock: ParticleClock;
  /** Emitter time (on its clock) when it starts, and how long it emits (Infinity: always). */
  start: number;
  duration: number;
  /** Particles alive at most at once. */
  count: number;
  /** Size multiplier (1 = made for a house-sized source). */
  size?: number;
  colors?: readonly string[];
  /** Seed: different emitters of the same kind look different. */
  seed: number;
  /** For an endless emitter: one short burst every `period` seconds instead of a stream. */
  period?: number;
}

/** Life of one particle, seconds. */
const LIFE: Record<ParticleKind, number> = {
  steam: 2.2,
  smoke: 3,
  sparkle: 1.3,
  leaf: 2.6,
  spark: 0.9,
  letter: 2.6,
  note: 2,
  ring: 1.6,
  rain: 0.7,
  firework: 1.7,
  puff: 1.2,
};

const COLORS: Record<ParticleKind, readonly string[]> = {
  steam: ['#f4f1ea', '#e6e2da'],
  smoke: ['#7a7672', '#8c8782'],
  sparkle: ['#fff3c4', '#ffe08a', '#ffffff'],
  leaf: ['#6aa84f', '#8bc34a', '#4e8a3a'],
  spark: ['#ffb347', '#ff8a2a', '#ffe08a'],
  letter: ['#f7f2e6', '#efe6d0'],
  note: ['#2b2420', '#3a2f28'],
  ring: ['#9fe6ff', '#c7f1ff'],
  rain: ['#a9c4e0', '#c3d6ea'],
  firework: ['#ff6b6b', '#ffd166', '#06d6a0', '#4cc9f0', '#f72585'],
  puff: ['#ffffff', '#f2efe8'],
};

/** Stretch of the octahedron per kind (x, y, z), planet units at size 1. */
const SHAPE: Record<ParticleKind, [number, number, number]> = {
  steam: [0.006, 0.006, 0.006],
  smoke: [0.007, 0.007, 0.007],
  sparkle: [0.0026, 0.0026, 0.0026],
  leaf: [0.004, 0.0008, 0.0026],
  spark: [0.0012, 0.0012, 0.0012],
  letter: [0.0048, 0.0006, 0.0034],
  note: [0.0022, 0.0028, 0.0022],
  ring: [1, 1, 1],
  rain: [0.0009, 0.02, 0.0009],
  firework: [0.011, 0.011, 0.011],
  puff: [0.009, 0.009, 0.009],
};

/** A seeded random number in [0, 1) for particle `j` of an emitter, channel `k`. */
const rnd = (seed: number, j: number, k: number) => (hash32(`${seed}:${j}:${k}`) % 100000) / 100000;

export interface Particles {
  object: Object3D;
  /** Places every particle for the three clocks (a clock < 0 means not running). */
  update(planet: number, show: number, real: number): void;
  /** Adds emitters later (a secret opening); returns false when the pool is full. */
  add(e: Emitter): boolean;
  dispose(): void;
  /** Particles in the pool. */
  readonly capacity: number;
}

/** Most particles one planet has (each is an 8-triangle octahedron). */
export const MAX_PARTICLES = 640;
const MAX_RINGS = 24;

/** The clock an emitter runs on, picked from the three the planet passes in. */
const clockOf = (c: ParticleClock, planet: number, show: number, real: number) =>
  c === 'planet' ? planet : c === 'show' ? show : real;

export function makeParticles(emitters: readonly Emitter[], capacity = MAX_PARTICLES): Particles {
  const group = new Group();
  group.name = 'particles';
  const dot = new MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
  dot.name = 'particles';
  const ringMat = new MeshBasicMaterial({
    color: '#ffffff',
    toneMapped: false,
    transparent: true,
    opacity: 0.7,
  });
  ringMat.name = 'particle-rings';
  const dots = new InstancedMesh(new OctahedronGeometry(1, 0), dot, capacity);
  // Rings only exist where a radio planet broadcasts (they cost a draw call of their own).
  const ringCap = emitters.some((e) => e.kind === 'ring') ? MAX_RINGS : 1;
  const rings = new InstancedMesh(new TorusGeometry(1, 0.035, 4, 24), ringMat, ringCap);
  for (const m of ringCap > 1 ? [dots, rings] : [dots]) {
    m.frustumCulled = false;
    m.userData.noExport = true;
    m.castShadow = false;
    group.add(m);
  }
  dots.name = 'particles';
  rings.name = 'particle-rings';
  const list: { e: Emitter; from: number }[] = [];
  const ringList: { e: Emitter; from: number }[] = [];
  let used = 0;
  let ringsUsed = 0;
  const color = new Color();
  const add = (e: Emitter) => {
    const ring = e.kind === 'ring';
    const n = Math.max(1, Math.round(e.count));
    if (ring ? ringsUsed + n > ringCap || ringCap === 1 : used + n > capacity) return false;
    const pal = e.colors?.length ? e.colors : COLORS[e.kind];
    for (let j = 0; j < n; j++) {
      color.set(pal[Math.floor(rnd(e.seed, j, 9) * pal.length)]!);
      (ring ? rings : dots).setColorAt((ring ? ringsUsed : used) + j, color);
    }
    if (ring) {
      ringList.push({ e: { ...e, count: n }, from: ringsUsed });
      ringsUsed += n;
      if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
    } else {
      list.push({ e: { ...e, count: n }, from: used });
      used += n;
      if (dots.instanceColor) dots.instanceColor.needsUpdate = true;
    }
    return true;
  };
  for (const e of emitters) add(e);

  const zero = new Matrix4().makeScale(0, 0, 0);
  const m = new Matrix4();
  const q = new Quaternion();
  const q2 = new Quaternion();
  const p = new Vector3();
  const s = new Vector3();
  const t1 = new Vector3();
  const t2 = new Vector3();
  const Y = new Vector3(0, 1, 0);

  /** Two tangents at `up`. */
  const tangents = (up: Vector3) => {
    t1.set(0, 1, 0).cross(up);
    if (t1.lengthSq() < 1e-6) t1.set(1, 0, 0).cross(up);
    t1.normalize();
    t2.crossVectors(up, t1).normalize();
  };

  const place = (e: Emitter, j: number, age: number, life: number): boolean => {
    const u = age / life;
    if (u < 0 || u > 1) return false;
    const k = e.size ?? 1;
    const r = (c: number) => rnd(e.seed, j, c);
    tangents(e.up);
    const a = r(1) * Math.PI * 2;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const [sx, sy, sz] = SHAPE[e.kind];
    let grow = 1;
    let rise = 0;
    let out = 0;
    let spin = 0;
    switch (e.kind) {
      case 'steam':
      case 'smoke':
      case 'puff':
        rise = (e.kind === 'puff' ? 0.03 : 0.07) * u * k;
        out = (0.004 + 0.012 * u) * r(2) * k;
        grow = (0.4 + 1.4 * u) * (1 - u * u);
        break;
      case 'sparkle':
        rise = (r(2) * 0.06 + 0.01) * k;
        out = r(3) * 0.035 * k;
        grow = Math.sin(Math.PI * u) * (0.6 + 0.4 * Math.sin(age * 20 + j));
        break;
      case 'leaf':
        rise = (0.05 * Math.sin(Math.PI * u) + 0.01) * k;
        out = (0.01 + 0.03 * u) * k;
        spin = age * 3 + j;
        grow = Math.min(1, (1 - u) * 4);
        break;
      case 'spark': {
        const v = 0.05 + 0.05 * r(2);
        rise = (v * age - 0.12 * age * age) * k;
        out = 0.03 * age * (0.5 + r(3)) * k;
        spin = age * 10;
        grow = 1 - u;
        break;
      }
      case 'letter':
        rise = 0.08 * u * k;
        out = (0.006 + 0.01 * Math.sin(age * 2.5 + j)) * k;
        spin = age * 2 + j;
        grow = Math.min(1, (1 - u) * 5, u * 8);
        break;
      case 'note':
        rise = 0.06 * u * k;
        out = (0.008 + 0.006 * Math.sin(age * 4 + j)) * k;
        grow = Math.min(1, (1 - u) * 4, u * 8);
        break;
      case 'rain':
        // Falls from 0.28 above the ground, then is reborn; streaks point along the normal.
        rise = 0.28 * (1 - u);
        out = 0;
        break;
      case 'firework': {
        // A burst high above the ground; particles fly out from its centre and sag.
        rise = 0.38 * k - 0.05 * age * age;
        const b = r(4) * Math.PI;
        const v = 0.09 * k * (0.7 + 0.3 * r(5));
        const ox = Math.sin(b) * Math.cos(a) * v * age;
        const oy = Math.cos(b) * v * age;
        const oz = Math.sin(b) * Math.sin(a) * v * age;
        p.copy(e.at)
          .addScaledVector(e.up, rise + oy)
          .addScaledVector(t1, ox)
          .addScaledVector(t2, oz);
        grow = 1 - u * u;
        s.set(sx * k * grow, sy * k * grow, sz * k * grow);
        q.identity();
        m.compose(p, q, s);
        return true;
      }
      default:
        break;
    }
    if (e.kind === 'rain') {
      // Rain drops are spread over the whole planet: `at` is ignored, each drop has its own spot.
      const yy = r(5) * 2 - 1;
      const th = r(6) * Math.PI * 2;
      const rr = Math.sqrt(1 - yy * yy);
      t1.set(rr * Math.cos(th), yy, rr * Math.sin(th));
      p.copy(t1).multiplyScalar(e.at.length() + rise);
      q.setFromUnitVectors(Y, t1);
      s.set(sx, sy, sz);
      m.compose(p, q, s);
      return true;
    }
    p.copy(e.at)
      .addScaledVector(e.up, rise)
      .addScaledVector(t1, dx * out)
      .addScaledVector(t2, dz * out);
    q.setFromUnitVectors(Y, e.up);
    if (spin)
      q.multiply(q2.setFromAxisAngle(Y, spin)).multiply(q2.setFromAxisAngle(t1.set(1, 0, 0), spin * 0.7));
    s.set(sx * k * grow, sy * k * grow, sz * k * grow);
    m.compose(p, q, s);
    return true;
  };

  const placeRing = (e: Emitter, age: number, life: number): boolean => {
    const u = age / life;
    if (u < 0 || u > 1) return false;
    const k = e.size ?? 1;
    const rad = (0.008 + 0.07 * u) * k;
    p.copy(e.at).addScaledVector(e.up, 0.004 * k);
    // Torus lies in its xy plane: turn its axis (z) to the outward direction.
    q.setFromUnitVectors(new Vector3(0, 0, 1), e.up);
    s.set(rad, rad, rad * (1 - u));
    m.compose(p, q, s);
    return true;
  };

  /** Age of particle `j` of `n` at emitter time `t`, or -1 when it is not alive. */
  const ageOf = (e: Emitter, j: number, n: number, t: number, life: number) => {
    if (t < 0) return -1;
    const rel = t - e.start;
    if (rel < 0) return -1;
    if (e.duration === Infinity && e.period) {
      const age = (rel % e.period) - (j / n) * 0.5;
      return age >= 0 && age <= life ? age : -1;
    }
    if (e.duration === Infinity) {
      // Steady stream: n particles share one life, evenly spaced (rain offsets by its seed).
      const phase = e.kind === 'rain' ? rnd(e.seed, j, 7) : j / n;
      return ((((rel / life + phase) % 1) + 1) % 1) * life;
    }
    // A burst over `duration`: particle j is born at j/n of it.
    const born = (j / n) * Math.max(0.0001, e.duration - life * 0.5);
    const age = rel - born;
    return age >= 0 && age <= life ? age : -1;
  };

  return {
    object: group,
    capacity,
    add,
    update(planet, show, real) {
      for (const { e, from } of list) {
        const t = clockOf(e.clock, planet, show, real);
        const life = LIFE[e.kind];
        for (let j = 0; j < e.count; j++) {
          // Fireworks: each cycle of 2.6 s bursts at a new spot near the emitter.
          let em = e;
          if (e.kind === 'firework' && t >= 0) {
            const cycle = Math.floor((t - e.start + (j % 3) * 0.9) / 2.6);
            const seed = e.seed + cycle * 7919 + (j % 3) * 104729;
            tangents(e.up);
            const ox = (rnd(seed, 0, 1) - 0.5) * 0.9;
            const oz = (rnd(seed, 0, 2) - 0.5) * 0.9;
            const at = e.at
              .clone()
              .addScaledVector(t1, ox)
              .addScaledVector(t2, oz)
              .normalize()
              .multiplyScalar(e.at.length());
            em = { ...e, at, up: at.clone().normalize(), start: e.start + cycle * 2.6 - (j % 3) * 0.9, seed };
            const age = t - em.start;
            if (!place(em, j, age, life)) dots.setMatrixAt(from + j, zero);
            else dots.setMatrixAt(from + j, m);
            continue;
          }
          const age = ageOf(em, j, e.count, t, life);
          if (age < 0 || !place(em, j, age, life)) dots.setMatrixAt(from + j, zero);
          else dots.setMatrixAt(from + j, m);
        }
      }
      for (let i = used; i < capacity; i++) dots.setMatrixAt(i, zero);
      dots.instanceMatrix.needsUpdate = true;
      for (const { e, from } of ringList) {
        const t = clockOf(e.clock, planet, show, real);
        const life = LIFE.ring;
        for (let j = 0; j < e.count; j++) {
          const age = ageOf(e, j, e.count, t, life);
          if (age < 0 || !placeRing(e, age, life)) rings.setMatrixAt(from + j, zero);
          else rings.setMatrixAt(from + j, m);
        }
      }
      for (let i = ringsUsed; i < ringCap; i++) rings.setMatrixAt(i, zero);
      rings.instanceMatrix.needsUpdate = true;
      dots.count = Math.max(1, used);
      rings.count = Math.max(1, ringsUsed);
      dots.visible = used > 0;
      rings.visible = ringsUsed > 0;
    },
    dispose() {
      dots.geometry.dispose();
      rings.geometry.dispose();
      for (const x of [dot, ringMat] as Material[]) x.dispose();
    },
  };
}

/** The particles an action's finale throws up at its target (K7). */
export const ACTION_PARTICLES: Record<string, ParticleKind> = {
  brews: 'steam',
  broadcasts: 'ring',
  watches: 'sparkle',
  grows: 'leaf',
  mends: 'spark',
  carries: 'letter',
  plays: 'note',
  writes: 'letter',
};
