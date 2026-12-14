/**
 * The galaxy's dust (K9) and the far star field behind it.
 *
 *   spiral     2–4 logarithmic arms with a soft bulge; arms trail the orbit direction
 *   elliptic   a smooth flattened cloud, densest in the middle
 *   irregular  clumps placed by noise, no clear shape
 *   none       no dust (the star field stays)
 *
 * Positions come from the galaxy seed, so a galaxy looks the same on every visit. The dust only
 * decorates: it is not part of the recipe maths, so ordinary `Math` is fine here.
 */
import { Color, Group, type Object3D } from 'three';
import { makeRng, subSeed } from '../core/rng';
import { makeNoise3 } from '../core/noise';
import type { GalaxyRecipe } from '../core/galaxy';
import { spriteCloud, type SpriteCloud } from './sprites';

/** Built galaxy dust: object, update and dispose. */
export interface Dust {
  object: Group;
  /** Turns the dust slowly with the galaxy clock (seconds). */
  update(t: number): void;
  /** 0..1 strength of the dust (the view thins it out close up). Stars are not changed. */
  setOpacity(o: number): void;
  /** The far star field: not inside `object`; the view keeps it centred on the camera. */
  stars: Object3D;
  /** Dots drawn (dust + stars), for budgets and tests. */
  readonly dots: number;
  dispose(): void;
}

/** Options of `makeDust()`. */
export interface DustOptions {
  /** Dots of dust (default 5200; the view uses fewer on small screens). */
  count?: number;
  /** Background stars (default 1600). */
  stars?: number;
}

/** Outer radius of the dust for a galaxy: a little past the farthest orbit. */
export function dustRadius(g: Pick<GalaxyRecipe, 'orbits'>): number {
  let far = 0;
  for (const o of g.orbits) far = Math.max(far, o.r);
  return Math.max(14, far * 1.15 + 4);
}

const gauss = (next: () => number) => {
  // Box–Muller from the seeded generator (two uniforms → one normal sample).
  const u = Math.max(1e-9, next());
  const v = next();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};

/** Builds the galaxy's dust as sprite clouds shaped by the recipe (spiral, elliptic, irregular). */
export function makeDust(g: GalaxyRecipe, opts: DustOptions = {}): Dust {
  const root = new Group();
  root.name = 'galaxy-dust';
  const clouds: SpriteCloud[] = [];
  const R = dustRadius(g);
  const tint = new Color(g.dust.tint);
  const warm = new Color(g.center.color);
  const white = new Color('#ffffff');
  const c = new Color();
  const shape = g.dust.shape;

  if (shape !== 'none') {
    const rng = makeRng(subSeed(g.seed, 'dust'));
    const next = () => rng.next();
    const n = Math.max(0, Math.min(20000, Math.floor(opts.count ?? 5200)));
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const arms = 2 + (subSeed(g.seed, 'arms') % 3);
    const pitch = 0.22 + rng.float(0, 0.12);
    const dir = g.orbits[0]?.dir ?? 1;
    const noise = makeNoise3(subSeed(g.seed, 'dust-noise'));
    const clumps = Array.from(
      { length: 9 },
      () => [rng.float(-0.8, 0.8) * R, rng.float(-0.8, 0.8) * R, rng.float(0.08, 0.22) * R] as const,
    );
    let i = 0;
    let guard = 0;
    while (i < n && guard++ < n * 8) {
      let x = 0;
      let y = 0;
      let z = 0;
      let heat = 0;
      if (shape === 'spiral') {
        if (next() < 0.18) {
          // Bulge: a round glow around the centre.
          const r = Math.abs(gauss(next)) * R * 0.12 + 2.6;
          const a = next() * Math.PI * 2;
          x = Math.cos(a) * r;
          z = Math.sin(a) * r;
          y = gauss(next) * 0.6;
          heat = 1 - r / (R * 0.4);
        } else {
          const t = Math.pow(next(), 0.8);
          const r = 3 + t * (R - 3);
          const arm = Math.floor(next() * arms);
          // Logarithmic spiral: angle grows with log(r); arms trail the orbits.
          const a =
            (arm / arms) * Math.PI * 2 - (dir * Math.log(r / 3)) / pitch + gauss(next) * (0.18 + 0.25 * t);
          const spread = gauss(next) * (0.5 + r * 0.06);
          x = Math.cos(a) * r + spread * Math.cos(a + Math.PI / 2);
          z = Math.sin(a) * r + spread * Math.sin(a + Math.PI / 2);
          y = gauss(next) * (0.25 + 0.35 * (1 - t));
          heat = 1 - t;
        }
      } else if (shape === 'elliptic') {
        const r = Math.abs(gauss(next)) * R * 0.42 + 2.8;
        if (r > R) continue;
        const a = next() * Math.PI * 2;
        x = Math.cos(a) * r * 1.0;
        z = Math.sin(a) * r * 0.72;
        y = gauss(next) * (0.4 + (R - r) * 0.04);
        heat = 1 - r / R;
      } else {
        // Irregular: clumps, kept or dropped by noise so edges fray.
        const k = clumps[Math.floor(next() * clumps.length)]!;
        x = k[0] + gauss(next) * k[2];
        z = k[1] + gauss(next) * k[2];
        y = gauss(next) * 0.7;
        const d = Math.hypot(x, z);
        if (d < 2.8 || d > R) continue;
        if (noise(x * 0.12, y * 0.12, z * 0.12) < -0.15) continue;
        heat = 1 - d / R;
      }
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      // Hot (inner) dust leans to the centre's colour and white, outer dust to the tint.
      c.copy(tint)
        .lerp(warm, Math.max(0, heat) * 0.55)
        .lerp(white, Math.max(0, heat - 0.6) * 0.8);
      const fade = (0.35 + 0.65 * next()) * 0.6;
      col[i * 3] = c.r * fade;
      col[i * 3 + 1] = c.g * fade;
      col[i * 3 + 2] = c.b * fade;
      i++;
    }
    const cloud = spriteCloud(pos.subarray(0, i * 3), col.subarray(0, i * 3), {
      size: R * 0.02,
      opacity: 0.55,
    });
    cloud.object.name = `dust:${shape}`;
    clouds.push(cloud);
    root.add(cloud.object);
  }

  // Far stars on a big shell: they do not turn with the galaxy (they are much farther away).
  const starRng = makeRng(subSeed(g.seed, 'stars'));
  const sn = Math.max(0, Math.min(8000, Math.floor(opts.stars ?? 1600)));
  const sp = new Float32Array(sn * 3);
  const sc = new Float32Array(sn * 3);
  const shell = Math.max(260, R * 4);
  for (let i = 0; i < sn; i++) {
    const u = starRng.float(-1, 1);
    const a = starRng.float(0, Math.PI * 2);
    const s = Math.sqrt(1 - u * u);
    sp.set([Math.cos(a) * s * shell, u * shell, Math.sin(a) * s * shell], i * 3);
    c.setHSL(starRng.pick([0.08, 0.12, 0.6, 0.62, 0.0]), 0.5, 0.75 + starRng.float(0, 0.25));
    const b = 0.25 + Math.pow(starRng.next(), 3) * 0.75;
    sc.set([c.r * b, c.g * b, c.b * b], i * 3);
  }
  const stars = spriteCloud(sp, sc, { size: shell * 0.006, opacity: 0.9 });
  stars.object.name = 'stars';
  clouds.push(stars);
  const turning = clouds[0] && clouds[0] !== stars ? clouds[0].object : null;

  return {
    object: root,
    get dots() {
      return clouds.reduce((s, k) => s + k.count, 0);
    },
    update(t) {
      if (turning) turning.rotation.y = -t * 0.004 * (g.orbits[0]?.dir ?? 1);
    },
    stars: stars.object,
    setOpacity(o) {
      if (turning) clouds[0]!.setOpacity(0.55 * Math.max(0, Math.min(1, o)));
    },
    dispose() {
      for (const k of clouds) k.dispose();
      root.removeFromParent();
    },
  };
}
