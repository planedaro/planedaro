/**
 * Rings and moons (K9). The recipe has carried them since K1 (`rings`, `moons`), but nothing drew
 * them; now they are built and move on the planet clock.
 *
 *  - A ring is a flat band around the planet (inner..outer radius, a small tilt) with a striped
 *    texture painted in JS from the seed: `flat` soft bands, `lined` many crisp lines, `grainy`
 *    speckled, `dust` a faint glittering haze. Its colour is the ring's own or the palette accent.
 *  - A moon is a small lumpy ball (rock, ice, lava, crystal) on a tilted circular orbit; `speed`
 *    is orbits per minute (negative = the other way).
 *
 * Everything is deterministic (seeded noise, no Math.random) and cheap: a ring is 256 triangles,
 * a moon 320. The GLB writer exports each moon as its own node with an orbit animation
 * (`userData.glbSpin`), so the moons keep turning in any glTF viewer.
 */
import {
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  DataTexture,
  DoubleSide,
  IcosahedronGeometry,
  LinearFilter,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  type Material,
} from 'three';
import { makeRng, subSeed } from '../core/rng';
import { fbm, makeNoise3 } from '../core/noise';
import type { Moon, Palette, Ring } from '../core/recipe';
import { ringDecor, ringLook, type RingDecor } from './ring-styles';

export const RING_SEGMENTS = 128;
/** Triangles of one ring and one moon (the mixer reserves them in the planet's budget). */
export const RING_COST = RING_SEGMENTS * 2;
export const MOON_COST = 320;

export interface Orbiters {
  object: Group;
  triangles: number;
  /** True when something moves with the clock (any moon). */
  animated: boolean;
  /** Poses the moons for the planet clock (seconds). */
  update(clock: number): void;
  dispose(): void;
}

/** Glb export hint: this node turns about `axis` once every `seconds` (sign = direction). */
export interface GlbSpin {
  axis: [number, number, number];
  seconds: number;
}

const MOON_LOOK: Record<
  string,
  { color: string; rough: number; metal: number; glow?: string; facets?: boolean }
> = {
  rock: { color: '#8d8478', rough: 0.95, metal: 0 },
  ice: { color: '#d4e6f2', rough: 0.35, metal: 0 },
  lava: { color: '#3a2a26', rough: 0.8, metal: 0, glow: '#ff6a2a' },
  crystal: { color: '#b9a4ff', rough: 0.2, metal: 0.35, facets: true },
};

const lift = (x: number) => x + (1 - x) * 0.3;

/** A 256 × 4 strip: colour bands from the inner edge (u = 0) to the outer edge (u = 1). */
function ringTexture(ring: Ring, color: string, seed: number): DataTexture {
  const w = 256;
  const h = 4;
  const rng = makeRng(seed);
  const noise = makeNoise3(seed);
  // Bytes in sRGB, as the colour is written in the recipe (the texture is tagged sRGB).
  const hex = /^#[0-9a-f]{6}$/i.test(color) ? color : '#c8b89a';
  // Lifted a little toward white (see `lift`): a ring in the planet's own dark accent would disappear.
  const base = {
    r: lift(parseInt(hex.slice(1, 3), 16) / 255),
    g: lift(parseInt(hex.slice(3, 5), 16) / 255),
    b: lift(parseInt(hex.slice(5, 7), 16) / 255),
  };
  const data = new Uint8Array(w * h * 4);
  const lines = ring.style === 'lined' ? rng.range(10, 18) : 0;
  for (let x = 0; x < w; x++) {
    const u = x / (w - 1);
    // Edges fade out; a gap or two (Cassini-like) for every style but dust.
    const edge = Math.min(1, u / 0.06, (1 - u) / 0.06);
    let a = edge;
    let shade = 1;
    const band = fbm(noise, u * 6, 0.5, 0.5, 4);
    if (ring.style === 'flat') shade = 0.82 + band * 0.35;
    else if (ring.style === 'lined') {
      const l = Math.abs(Math.sin(u * Math.PI * lines + band * 2));
      shade = 0.7 + 0.4 * (l > 0.75 ? 1 : 0.35);
    } else if (ring.style === 'grainy') shade = 0.75 + band * 0.3 + (rng.next() - 0.5) * 0.35;
    else {
      shade = 0.9 + band * 0.25;
      a *= 0.35 + band * 0.3;
    }
    if (ring.style !== 'dust') {
      const g = fbm(noise, u * 3, 4.2, 1.7, 2);
      if (g < -0.32) a *= 0.12;
    }
    for (let y = 0; y < h; y++) {
      const o = (y * w + x) * 4;
      data[o] = Math.round(Math.min(1, base.r * shade) * 255);
      data[o + 1] = Math.round(Math.min(1, base.g * shade) * 255);
      data[o + 2] = Math.round(Math.min(1, base.b * shade) * 255);
      data[o + 3] = Math.round(Math.max(0, Math.min(1, a)) * 255);
    }
  }
  const t = new DataTexture(data, w, h);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = ClampToEdgeWrapping;
  t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

/** Flat annulus in the XZ plane with u = radial (inner → outer) and v = around. */
function ringGeometry(inner: number, outer: number): BufferGeometry {
  const n = RING_SEGMENTS;
  const pos = new Float32Array((n + 1) * 2 * 3);
  const nrm = new Float32Array((n + 1) * 2 * 3);
  const uv = new Float32Array((n + 1) * 2 * 2);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    for (let k = 0; k < 2; k++) {
      const r = k === 0 ? inner : outer;
      const o = (i * 2 + k) * 3;
      pos[o] = c * r;
      pos[o + 1] = 0;
      pos[o + 2] = s * r;
      nrm[o + 1] = 1;
      uv[(i * 2 + k) * 2] = k;
      uv[(i * 2 + k) * 2 + 1] = i / n;
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nrm, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** A lumpy ball: icosahedron (detail 2 = 320 triangles) pushed in and out by seeded noise. */
function moonGeometry(radius: number, seed: number, facets: boolean): BufferGeometry {
  const g = new IcosahedronGeometry(radius, facets ? 1 : 2);
  const noise = makeNoise3(seed);
  const p = g.getAttribute('position') as BufferAttribute;
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const bump = facets
      ? 1 + fbm(noise, v.x * 2, v.y * 2, v.z * 2, 2) * 0.25
      : 1 + fbm(noise, v.x * 3, v.y * 3, v.z * 3, 4) * 0.14;
    v.multiplyScalar(radius * bump);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Builds the rings and moons of a recipe around a planet of radius `R`. Returns null when the
 * recipe has none.
 */
export function makeOrbiters(
  rings: readonly Ring[],
  moons: readonly Moon[],
  R: number,
  palette: Palette,
  seed: number,
  /** The planet's name (a ticker ring spells it). */
  name = '',
): Orbiters | null {
  if (!rings.length && !moons.length) return null;
  const group = new Group();
  group.name = 'orbiters';
  const geos: BufferGeometry[] = [];
  const mats: Material[] = [];
  const texs: DataTexture[] = [];
  let triangles = 0;
  const scrolls: { tex: DataTexture; speed: number }[] = [];
  const decors: RingDecor[] = [];

  rings.forEach((ring, i) => {
    const color = ring.color ?? palette.accent;
    // K14b: a hand-picked style paints its own band (and may carry things round it).
    const look = ringLook(ring.style, color, subSeed(seed, `ring:${i}`), name);
    const tex = look?.texture ?? ringTexture(ring, color, subSeed(seed, `ring:${i}`));
    // Rings of ice and dust catch light from every side: a faint glow of their own keeps them
    // readable on the planet's night side too.
    const mat = new MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: 0xffffff,
      emissiveIntensity: look?.emissive ?? 0.22,
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
      roughness: look?.roughness ?? 0.7,
      metalness: look?.metalness ?? 0,
    });
    mat.name = `ring-${ring.style}`;
    const geo = ringGeometry(ring.inner * R, ring.outer * R);
    const mesh = new Mesh(geo, mat);
    mesh.name = `ring:${i}`;
    // Tilt in turns: about the X axis, a little about Z so two rings never coincide.
    mesh.rotation.set(ring.tilt * Math.PI * 2, 0, i * 0.035);
    // A see-through band would cast a solid shadow: it only receives.
    mesh.userData.castShadow = false;
    mesh.renderOrder = 2;
    group.add(mesh);
    geos.push(geo);
    mats.push(mat);
    texs.push(tex);
    triangles += RING_COST;
    if (look?.scroll) scrolls.push({ tex, speed: look.scroll });
    const decor = ringDecor(
      ring.style,
      ring.inner * R,
      ring.outer * R,
      color,
      subSeed(seed, `ring-decor:${i}`),
    );
    if (decor) {
      mesh.add(decor.object);
      decors.push(decor);
      triangles += decor.triangles;
    }
  });

  const orbits: { pivot: Object3D; moon: Mesh; phase: number; speed: number }[] = [];
  moons.forEach((m, i) => {
    const rng = makeRng(subSeed(seed, `moon:${i}`));
    const look = MOON_LOOK[m.kind] ?? MOON_LOOK.rock!;
    const geo = moonGeometry(m.size * R, rng.int(), look.facets === true);
    const mat = new MeshStandardMaterial({
      color: look.color,
      roughness: look.rough,
      metalness: look.metal,
      flatShading: look.facets === true,
    });
    if (look.glow) {
      mat.emissive.set(look.glow);
      mat.emissiveIntensity = 0.8;
    }
    mat.name = `moon-${m.kind}`;
    const moon = new Mesh(geo, mat);
    moon.name = `moon-body:${i}`;
    moon.position.set(m.dist * R, 0, 0);
    const pivot = new Object3D();
    pivot.name = `moon-orbit:${i}`;
    // Tilted orbits, each its own: a few degrees up to about 25°.
    pivot.rotation.set(rng.float(-0.45, 0.45), rng.float(0, Math.PI * 2), rng.float(-0.2, 0.2), 'YXZ');
    const turn = new Object3D();
    turn.name = `moon:${i}`;
    turn.add(moon);
    pivot.add(turn);
    const speed = m.speed;
    if (speed !== 0) turn.userData.glbSpin = { axis: [0, 1, 0], seconds: 60 / speed } satisfies GlbSpin;
    group.add(pivot);
    geos.push(geo);
    mats.push(mat);
    orbits.push({ pivot: turn, moon, phase: rng.float(0, Math.PI * 2), speed });
    triangles += MOON_COST;
  });

  const update = (clock: number) => {
    for (const o of orbits) o.pivot.rotation.y = o.phase + (clock / 60) * o.speed * Math.PI * 2;
    for (const t of scrolls) t.tex.offset.y = (clock * t.speed) % 1;
    for (const d of decors) d.update(clock);
  };
  update(0);
  // The GLB starts each moon at its phase (the writer uses the node's rest rotation).
  for (const o of orbits) o.pivot.userData.glbPhase = o.phase;

  return {
    object: group,
    triangles,
    animated: orbits.some((o) => o.speed !== 0) || scrolls.length > 0 || decors.some((d) => d.animated),
    update,
    dispose() {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const t of texs) t.dispose();
      for (const d of decors) d.dispose();
      group.removeFromParent();
    },
  };
}
