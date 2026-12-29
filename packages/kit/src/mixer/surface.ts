/**
 * The ground of a planet (0.4): one description of the surface that everything standing, walking
 * or running on it asks, instead of assuming a ball of radius `HULL_RADIUS`.
 *
 * Recipe positions stay directions from the centre (longitude and latitude), so an old recipe, a
 * share link and the editor's rules mean the same as before. What a direction *lands on* is worked
 * out here, in three steps:
 *
 *  1. The form (`PlanetRecipe.form`): a smooth body, a ball by default, or a flattened, egg-like,
 *     boxy or lumpy one. No form dips below the ball, so two objects that do not touch on the ball
 *     do not touch on any form, and every placement rule holds unchanged.
 *  2. The terrain (`PlanetRecipe.terrain`): heights above the form from seeded noise. Near the
 *     town the land calms down, so mountains rise around it, not through it.
 *  3. The things on it: every object gets a level pad, roads are graded into the slope and
 *     rivers cut a bed that only ever runs downhill.
 *
 * Exact maths only and no three.js, so the mixer, the editor and the viewer agree in every browser.
 * A planet without form and terrain gets `ROUND_SURFACE`: the plain ball, with no work done.
 */
import { CELL_COUNT, cellCenter } from '../core/cells';
import { makeNoise3, fbm, ridged, type Noise3 } from '../core/noise';
import { FORMS, accessoryPlaces } from '../core/catalog';
import { dcos, dsin } from '../core/dmath';
import type { Accessory, PlanetForm, PlanetNode, PlanetPath, PlanetRecipe, Terrain } from '../core/recipe';
import { makeRng, subSeed } from '../core/rng';
import { offset, toVec, type Vec3 } from '../core/sphere';
import { familySpec, readParams } from './families';
import { WATER_KINDS, densify, resolvePath } from './paths';
import { HULL_RADIUS, grid } from './units';

/** The ground of one planet. All directions are unit vectors, all lengths planet units. */
export interface Surface {
  /** True for the plain ball without terrain. */
  readonly round: boolean;
  /** True when the planet has terrain (heights that differ from place to place). */
  readonly rough: boolean;
  /** Distance from the centre to the smooth form under direction `v`, without terrain. */
  form(v: Vec3): number;
  /** Which way is up at `v`: the direction objects stand in (square to the smooth form). */
  up(v: Vec3): Vec3;
  /** Height of the ground above the form at `v`, pads, roads and river beds included. */
  height(v: Vec3): number;
  /** Distance from the centre to the ground at `v`. */
  radius(v: Vec3): number;
  /** Distance from the centre to what one sees from above at `v`: the ground, or the sea over it. */
  top(v: Vec3): number;
  /** The point `lift` above the ground at `v` (along `up`). */
  point(v: Vec3, lift?: number): Vec3;
  /** Height of the sea above the form, or null without a sea. */
  readonly sea: number | null;
  /** Lowest height an object stands at (dry ground just above the sea; 0 without one). */
  readonly shore: number;
  /** Craters of volcanoes, open and glowing: where, how wide (radians) and how high their lava lies. */
  readonly craters: readonly Crater[];
  /** True where the sea covers the ground. */
  wet(v: Vec3): boolean;
  /** Smallest and largest distance from the centre to the ground (the sea counts as ground). */
  readonly min: number;
  readonly max: number;
  /**
   * How exactly a drawing of the ground must follow it at `v`: 1 in open country, more on pads,
   * roads and river beds, where something lies on the ground.
   */
  detail(v: Vec3): number;
  /** Where a ray (origin and unit direction, planet space) first meets the ground or the sea, or null. */
  hit(origin: Vec3, dir: Vec3): Vec3 | null;
}

/** The open crater of a volcano. */
export interface Crater {
  v: Vec3;
  /** Radius of the lava lake (radians, nearly). */
  r: number;
  /** Height of the lava above the form. */
  h: number;
}

/** Highest a form may bulge over the ball (its largest radius over the smallest). */
export const FORM_BULGE = 1.36;
/** Height of the tallest terrain above the form at `height: 1` (planet units). */
export const TERRAIN_RELIEF = 0.3;
/** Ground kept clear above the sea under an object (planet units). */
export const SHORE = 0.007;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: Vec3) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
const unit = (a: Vec3): Vec3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Straight-line distance of two unit vectors: a hair below the angle, without a trig call. */
const chord = (a: Vec3, b: Vec3) => {
  const x = a[0] - b[0];
  const y = a[1] - b[1];
  const z = a[2] - b[2];
  return Math.sqrt(x * x + y * y + z * z);
};

// ---------------------------------------------------------------------------------- the form

/** Radius of a form over the ball's (1 .. `FORM_BULGE`) in direction `v`. */
export function formRadius(form: PlanetForm | undefined, seed: number): (v: Vec3) => number {
  const k = form ? clamp(form.amount, 0, 1) : 0;
  if (!form || k <= 0) return () => 1;
  const ellipsoid = (v: Vec3, a: number, b: number) =>
    1 / Math.sqrt((v[0] * v[0] + v[2] * v[2]) / (a * a) + (v[1] * v[1]) / (b * b));
  switch (form.kind) {
    case 'flat':
      // A cushion: wide round the waist, low at the poles.
      return (v) => ellipsoid(v, 1 + 0.34 * k, 1);
    case 'egg':
      // Tall, with a slimmer top half and a fuller bottom half (they meet smoothly at the waist).
      return (v) => ellipsoid(v, 1, v[1] > 0 ? 1 + 0.34 * k : 1 + 0.1 * k);
    case 'cube':
      // A box with generously round edges: the 8-norm ball, eased in from the round one.
      return (v) => {
        const q = (x: number) => {
          const s = x * x;
          const f = s * s;
          return f * f;
        };
        const r8 = 1 / Math.sqrt(Math.sqrt(Math.sqrt(q(v[0]) + q(v[1]) + q(v[2]))));
        return 1 + (r8 - 1) * 0.7 * k;
      };
    case 'lumpy': {
      // A potato: a few broad bumps from low noise.
      const noise = makeNoise3(subSeed(seed, 'form'));
      return (v) => {
        const n = fbm(noise, v[0] * 0.95 + 7, v[1] * 0.95, v[2] * 0.95, 2);
        return 1 + 0.34 * k * smooth(-0.75, 0.75, n);
      };
    }
    default:
      return () => 1;
  }
}

// ------------------------------------------------------------------------------- the terrain

/** Stairs with soft treads: `x` in 0..1 climbs in `steps` cliffs. */
const stairs = (x: number, steps: number, edge: number) => {
  const s = clamp(x, 0, 1) * steps;
  const i = Math.floor(s);
  return (i + smooth(1 - edge, 1, s - i)) / steps;
};

/** Raw terrain of a kind: heights 0..1 over the whole planet, before the town calms it. */
function rawTerrain(kind: string, seed: number): RawTerrain {
  const cones: Cone[] = [];
  return { at: rawHeights(kind, seed, cones), cones };
}

interface Cone {
  v: Vec3;
  r: number;
  h: number;
}
interface RawTerrain {
  at: (v: Vec3) => number;
  /** Volcanoes, filled in for that kind of land. */
  cones: readonly Cone[];
}

function rawHeights(kind: string, seed: number, cones: Cone[]): (v: Vec3) => number {
  const a = makeNoise3(subSeed(seed, 'terrain:a'));
  const b = makeNoise3(subSeed(seed, 'terrain:b'));
  const w = makeNoise3(subSeed(seed, 'terrain:warp'));
  /** Bends the noise's domain, so ranges and coasts wind instead of lying in blobs. */
  const bend = (v: Vec3, by: number): Vec3 => [
    v[0] + by * w(v[0] * 1.7, v[1] * 1.7, v[2] * 1.7),
    v[1] + by * w(v[1] * 1.7 + 5.2, v[2] * 1.7 + 1.3, v[0] * 1.7),
    v[2] + by * w(v[2] * 1.7 + 9.1, v[0] * 1.7, v[1] * 1.7 + 3.7),
  ];
  const soft = (n: Noise3, p: Vec3, f: number, o: number) =>
    0.5 + 0.5 * clamp(1.5 * fbm(n, p[0] * f, p[1] * f, p[2] * f, o), -1, 1);
  switch (kind) {
    case 'mountains':
      return (v) => {
        const p = bend(v, 0.22);
        const land = soft(a, p, 1.15, 3);
        // Ranges rise out of the high land: broad shoulders first, a few long crests on top, and
        // small folds only near them, so a mountain reads as one mountain and not as a hedgehog.
        const range = smooth(0.42, 0.78, land);
        const r = ridged(b, p[0] * 1.2, p[1] * 1.2, p[2] * 1.2, 2);
        const crest = smooth(0.2, 1, r);
        const folds = ridged(w, p[0] * 4.1, p[1] * 4.1, p[2] * 4.1, 3);
        const mass = range * (0.34 + 0.66 * crest * (0.6 + 0.4 * crest));
        return 0.22 * land + 0.78 * mass * (0.8 + 0.2 * folds);
      };
    case 'canyons':
      return (v) => {
        const p = bend(v, 0.18);
        const land = soft(a, p, 1.2, 3);
        const table = 0.34 + 0.5 * stairs(land, 3, 0.28) + 0.04 * soft(b, v, 6, 2);
        // Two families of winding gorges, stepped like layered rock.
        const g1 = Math.abs(b(p[0] * 1.35, p[1] * 1.35, p[2] * 1.35));
        const g2 = Math.abs(b(p[0] * 2.1 + 11, p[1] * 2.1, p[2] * 2.1));
        const wall = Math.min(smooth(0.03, 0.15, g1), smooth(0.02, 0.1, g2) * 0.75 + 0.25);
        return table * (0.08 + 0.92 * lerp(wall, stairs(wall, 3, 0.4), 0.75));
      };
    case 'terraces':
      return (v) => {
        const p = bend(v, 0.16);
        const land = soft(a, p, 1.25, 3);
        return lerp(stairs(smooth(0.2, 0.86, land), 6, 0.3), land, 0.1);
      };
    case 'craters': {
      const rng = makeRng(subSeed(seed, 'terrain:craters'));
      const pits = Array.from({ length: 26 }, (_, i) => {
        const c = unit([rng.float(-1, 1), rng.float(-1, 1), rng.float(-1, 1)]);
        return { c, r: i < 5 ? rng.float(0.26, 0.42) : rng.float(0.08, 0.2) };
      });
      return (v) => {
        let h = 0.42 + 0.22 * (soft(a, v, 1.6, 4) - 0.5);
        for (const { c, r } of pits) {
          const d = chord(v, c) / r;
          if (d > 1.7) continue;
          // A bowl with a flat floor, a raised rim and a slope that runs out.
          const depth = Math.min(1, r / 0.3);
          const bowl = -0.5 * depth * (1 - smooth(0.5, 0.98, d));
          const rim = 0.42 * depth * smooth(0.7, 0.98, d) * (1 - smooth(1, 1.6, d));
          h += bowl + rim;
        }
        return clamp(h + 0.05 * (soft(b, v, 5, 3) - 0.5), 0, 1);
      };
    }
    case 'volcano': {
      // One great cone low on the front, where the visitor sees it, and smaller ones around.
      const rng = makeRng(subSeed(seed, 'terrain:cones'));
      cones.push(
        {
          v: toVec(((rng.chance(0.5) ? 1 : -1) * rng.float(0.05, 0.1) + 1) % 1, rng.float(0.43, 0.5)),
          r: 0.66,
          h: 1.3,
        },
        ...Array.from({ length: 5 }, () => ({
          v: unit([rng.float(-1, 1), rng.float(-0.9, 0.5), rng.float(-1, 1)]),
          r: rng.float(0.26, 0.42),
          h: rng.float(0.25, 0.5),
        })),
      );
      return (v) => {
        let h = 0.16 * soft(a, bend(v, 0.2), 1.6, 4);
        for (const { v: c, r, h: top } of cones) {
          const wob = 1 + 0.12 * b(v[0] * 5, v[1] * 5, v[2] * 5);
          const d = (chord(v, c) / r) * wob;
          if (d >= 1) continue;
          // Slopes steepen towards the top
          // (gullies run down them), cut off by the crater.
          const gully = 1 - 0.1 * smooth(0.12, 0.4, d) * (0.5 + 0.5 * a(v[0] * 9, v[1] * 9, v[2] * 9));
          const side = (1 - d) * (1 - d) * gully;
          const bowl = 1 - smooth(0.06, 0.15, d);
          h += top * (Math.min(side, 0.7) - 0.22 * bowl);
        }
        return clamp(h, 0, 1);
      };
    }
    default:
      // hills: long soft swells with a few folds.
      return (v) => {
        const p = bend(v, 0.12);
        const land = soft(a, p, 1.5, 4);
        return 0.62 * land * (0.7 + 0.3 * soft(b, p, 3.2, 3));
      };
  }
}

/** How tall each kind is at full height, as a share of `TERRAIN_RELIEF`. */
const RELIEF: Record<string, number> = {
  hills: 0.55,
  mountains: 1.15,
  canyons: 0.62,
  terraces: 0.66,
  craters: 0.6,
  volcano: 1.2,
};

// ----------------------------------------------------------------------- what stands on it

interface Pad {
  v: Vec3;
  /** Radius of the level ground (chord). */
  r: number;
  h: number;
}

interface Piece {
  a: Vec3;
  b: Vec3;
  ha: number;
  hb: number;
  /** Half the graded width and the width of the slope beside it (chords). */
  half: number;
  side: number;
  water: boolean;
}

/** Width of the slope from a pad down (or up) to the land around it (chord). */
const SKIRT = 0.05;
const BINS = 14;

/** A coarse cube map of short lists: the pads, buildings and path pieces near a direction. */
class Bins<T> {
  readonly #lists: T[][] = Array.from({ length: 6 * BINS * BINS }, () => []);
  static readonly centers: Vec3[] = (() => {
    const out: Vec3[] = [];
    for (let f = 0; f < 6; f++)
      for (let j = 0; j < BINS; j++)
        for (let i = 0; i < BINS; i++)
          out.push(cubeDir(f, ((i + 0.5) / BINS) * 2 - 1, ((j + 0.5) / BINS) * 2 - 1));
    return out;
  })();
  /** No point of a bin lies further from its centre (half the diagonal of the largest bin). */
  static readonly reach = 1.5 / BINS;
  add(item: T, near: (center: Vec3) => number, within: number) {
    for (let k = 0; k < this.#lists.length; k++)
      if (near(Bins.centers[k]!) < within + Bins.reach) this.#lists[k]!.push(item);
  }
  at(v: Vec3): readonly T[] {
    const [f, s, t] = cubeFace(v);
    const i = clamp(Math.floor(((s + 1) / 2) * BINS), 0, BINS - 1);
    const j = clamp(Math.floor(((t + 1) / 2) * BINS), 0, BINS - 1);
    return this.#lists[(f * BINS + j) * BINS + i]!;
  }
}

/** Unit direction of a point on a cube face (`s`, `t` in -1..1): faces +x, -x, +y, -y, +z, -z. */
export function cubeDir(face: number, s: number, t: number): Vec3 {
  switch (face) {
    case 0:
      return unit([1, t, -s]);
    case 1:
      return unit([-1, t, s]);
    case 2:
      return unit([s, 1, -t]);
    case 3:
      return unit([s, -1, t]);
    case 4:
      return unit([s, t, 1]);
    default:
      return unit([-s, t, -1]);
  }
}

/** The cube face a direction points at, and where on it. */
function cubeFace(v: Vec3): [number, number, number] {
  const x = Math.abs(v[0]);
  const y = Math.abs(v[1]);
  const z = Math.abs(v[2]);
  if (x >= y && x >= z) return v[0] > 0 ? [0, -v[2] / x, v[1] / x] : [1, v[2] / x, v[1] / x];
  if (y >= z) return v[1] > 0 ? [2, v[0] / y, -v[2] / y] : [3, v[0] / y, v[2] / y];
  return v[2] > 0 ? [4, v[0] / z, v[1] / z] : [5, -v[0] / z, v[1] / z];
}

/** Closest point of the straight piece a..b to `v`: its distance and how far along it is (0..1). */
function pieceDistance(v: Vec3, a: Vec3, b: Vec3): [number, number] {
  const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l2 = dot(d, d);
  const t =
    l2 > 0 ? clamp(((v[0] - a[0]) * d[0] + (v[1] - a[1]) * d[1] + (v[2] - a[2]) * d[2]) / l2, 0, 1) : 0;
  return [chord(v, [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t]), t];
}

// -------------------------------------------------------------------------------- surfaces

/** The plain ball every planet without form and terrain stands on. */
export const ROUND_SURFACE: Surface = {
  round: true,
  rough: false,
  form: () => HULL_RADIUS,
  up: (v) => v,
  height: () => 0,
  radius: () => HULL_RADIUS,
  top: () => HULL_RADIUS,
  point: (v, lift = 0) => {
    const r = HULL_RADIUS + lift;
    return [v[0] * r, v[1] * r, v[2] * r];
  },
  sea: null,
  shore: 0,
  craters: [],
  wet: () => false,
  min: HULL_RADIUS,
  max: HULL_RADIUS,
  detail: () => 1,
  hit(o, d) {
    const b = dot(o, d);
    const c = dot(o, o) - HULL_RADIUS * HULL_RADIUS;
    const q = b * b - c;
    if (q < 0) return null;
    const s = Math.sqrt(q);
    const t = -b - s >= 0 ? -b - s : -b + s;
    return t >= 0 ? [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t] : null;
  },
};

/** What `makeSurface()` reads of a recipe (so the mixer can ask before the recipe is finished). */
export type SurfaceInput = Pick<
  PlanetRecipe,
  'seed' | 'nodes' | 'paths' | 'form' | 'terrain' | 'accessories'
>;

/** Footprint radius of a standing node (planet units), 0 for anything else. */
function footprint(n: PlanetNode): number {
  const spec = n.family ? familySpec(n.family) : undefined;
  return spec && !spec.span ? spec.footprint(readParams(spec, n.params)) * n.scale : 0;
}

/** The ground of a (validated) recipe. */
export function makeSurface(recipe: SurfaceInput): Surface {
  const { form, terrain } = recipe;
  const shaped = form !== undefined && form.amount > 0;
  if (!shaped && !terrain) return ROUND_SURFACE;
  const R = HULL_RADIUS;
  const body = formRadius(form, recipe.seed);
  const formAt = (v: Vec3) => body(v) * R;

  const up = shaped
    ? (v: Vec3): Vec3 => {
        // Two tangents, the surface a small step along each, and the plane through them.
        const t1 = unit(Math.abs(v[1]) < 0.9 ? cross([0, 1, 0], v) : cross([1, 0, 0], v));
        const t2 = cross(v, t1);
        const e = 0.02;
        const at = (t: Vec3, k: number): Vec3 => {
          const u = unit([v[0] + t[0] * k, v[1] + t[1] * k, v[2] + t[2] * k]);
          const r = body(u);
          return [u[0] * r, u[1] * r, u[2] * r];
        };
        const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
        const n = unit(cross(sub(at(t1, e), at(t1, -e)), sub(at(t2, e), at(t2, -e))));
        return dot(n, v) >= 0 ? n : [-n[0], -n[1], -n[2]];
      }
    : (v: Vec3): Vec3 => v;

  const ground = terrain ? makeTerrain(recipe, terrain) : null;
  const height = ground ? ground.height : () => 0;
  const sea = ground ? ground.sea : null;
  const radius = (v: Vec3) => formAt(v) + height(v);

  // Bounds: sampled over the cells, with a margin for what lies between them.
  let min = Infinity;
  let max = 0;
  for (let c = 0; c < CELL_COUNT; c++) {
    const v = cellCenter(c);
    const f = formAt(v);
    const h = Math.max(height(v), sea ?? 0);
    if (f + h < min) min = f + h;
    if (f + h > max) max = f + h;
  }
  const slack = terrain ? 0.02 : 0.004;
  max += slack;
  min = Math.max(R, min - slack);

  const top = (v: Vec3) => (sea === null ? radius(v) : formAt(v) + Math.max(height(v), sea));
  return {
    round: false,
    rough: terrain !== undefined,
    form: formAt,
    up,
    height,
    radius,
    point(v, lift = 0) {
      const r = radius(v);
      if (!lift) return [v[0] * r, v[1] * r, v[2] * r];
      const n = up(v);
      return [v[0] * r + n[0] * lift, v[1] * r + n[1] * lift, v[2] * r + n[2] * lift];
    },
    top,
    sea,
    shore: ground ? ground.floor : 0,
    craters: ground ? ground.craters : [],
    wet: (v) => sea !== null && height(v) < sea,
    min,
    max,
    detail: ground ? ground.detail : () => 1,
    hit(o, d) {
      // Into the smallest ball around everything, then along the ray in short steps until it is
      // under the ground; halving finds the spot.
      const b = dot(o, d);
      const q = b * b - (dot(o, o) - max * max);
      if (q < 0) return null;
      const s = Math.sqrt(q);
      const far = -b + s;
      if (far < 0) return null;
      let t0 = Math.max(0, -b - s);
      const at = (t: number): Vec3 => [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
      const under = (t: number) => {
        const p = at(t);
        const l = len(p);
        return l < 1e-6 || l < top([p[0] / l, p[1] / l, p[2] / l]);
      };
      if (under(t0)) return at(t0);
      for (let t = t0 + 0.012; t < far + 0.012; t += 0.012) {
        if (!under(t)) {
          t0 = t;
          continue;
        }
        let t1 = t;
        for (let i = 0; i < 14; i++) {
          const m = (t0 + t1) / 2;
          if (under(m)) t1 = m;
          else t0 = m;
        }
        return at(t1);
      }
      return null;
    },
  };
}

/**
 * How much the land gives way to what the planet wears (0 untouched .. 1 flat), or null when it
 * wears nothing: round the pole for a hat, at the sides for ear cups and along their band, in a
 * belt for a scarf, on the face for glasses.
 */
function wornGround(list: readonly Accessory[]): ((v: Vec3) => number) | null {
  const parts: ((v: Vec3) => number)[] = [];
  const spot = (c: Vec3, r: number) => (v: Vec3) => 1 - smooth(r, r + 0.3, chord(v, unit(c)));
  for (const a of list) {
    const ang = -a.tilt * Math.PI * 2;
    const c = dcos(ang);
    const s = dsin(ang);
    const own = (v: Vec3): Vec3 => [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
    for (const place of accessoryPlaces(a.kind)) {
      const on: ((v: Vec3) => number)[] = [];
      if (place === 'head') on.push(spot([0, 1, 0], 0.62));
      if (place === 'ears')
        on.push(spot([1, 0.25, 0], 0.34), spot([-1, 0.25, 0], 0.34), (v) =>
          v[1] > 0 ? 1 - smooth(0.1, 0.3, Math.abs(v[2])) : 0,
        );
      if (place === 'neck') on.push((v) => 1 - smooth(0.16, 0.36, Math.abs(v[1] + 0.3)));
      if (place === 'face') on.push(spot([0, 0.16, 1], 0.5));
      for (const f of on) parts.push((v) => f(own(v)));
    }
  }
  return parts.length ? (v) => parts.reduce((m, f) => Math.max(m, f(v)), 0) : null;
}

function makeTerrain(recipe: SurfaceInput, terrain: Terrain) {
  const { seed, nodes } = recipe;
  const R = HULL_RADIUS;
  const raw = rawTerrain(terrain.kind, seed);
  const relief = TERRAIN_RELIEF * (RELIEF[terrain.kind] ?? 0.7) * clamp(terrain.height, 0, 1);

  // The sea covers the lowest `terrain.sea` of the cells (equal areas), so the slider means the
  // same on every kind of terrain.
  let level = -1;
  const share = clamp(terrain.sea, 0, 0.9);
  if (share > 0) {
    const all = new Float64Array(CELL_COUNT);
    for (let c = 0; c < CELL_COUNT; c++) all[c] = raw.at(cellCenter(c));
    all.sort();
    level = all[Math.min(CELL_COUNT - 1, Math.floor(share * CELL_COUNT))]!;
  }
  // Even flat terrain keeps its sea a little deep.
  const sea = level >= 0 ? Math.max(0.012, level * relief) : null;
  const floor = sea === null ? 0 : sea + SHORE;

  // --- the town calms the land: near buildings the ground is a low, gently rolling shelf.
  const standing = nodes.filter((n) => n.at && !n.link && n.family);
  const calm = new Bins<{ v: Vec3; r: number }>();
  const REACH = 0.24;
  for (const n of standing) {
    if (familySpec(n.family!)?.creature === 'swim') continue;
    const v = toVec(n.at![0], n.at![1]);
    // A lone small thing (a flower on a hillside) needs little room; a tower wants a shelf.
    const reach = REACH * clamp(0.45 + (footprint(n) / R) * 9, 0.45, 1);
    calm.add({ v, r: reach }, (c) => chord(c, v), reach);
  }
  const roll = makeNoise3(subSeed(seed, 'terrain:shelf'));
  const worn = wornGround(recipe.accessories ?? []);
  const land = (v: Vec3): number => {
    let h = raw.at(v) * relief;
    // What the planet wears rests on low, even ground.
    if (worn) h = lerp(h, floor, worn(v));
    let s = 0;
    for (const o of calm.at(v)) {
      const d = chord(v, o.v) / o.r;
      if (d < 1) {
        const k = 1 - d * d;
        s += k * k * k;
      }
    }
    if (s <= 0) return h;
    const t = smooth(0, 0.85, s);
    // The shelf keeps a share of the land it lies on, so a town can climb a slope.
    const swell = 0.5 + 0.5 * fbm(roll, v[0] * 2.4, v[1] * 2.4, v[2] * 2.4, 2);
    const over = Math.max(0, h - floor);
    const shelf = floor + 0.32 * Math.min(over, relief * 0.6) + 0.14 * relief * swell;
    return lerp(h, shelf, t);
  };

  // --- a level pad under every object (creatures walk about and need none)
  const pads = new Bins<Pad>();
  for (const n of standing) {
    const spec = familySpec(n.family!);
    const r = footprint(n) / R;
    if (!spec || spec.creature || r <= 0) continue;
    const v = toVec(n.at![0], n.at![1]);
    const pad: Pad = { v, r: r * 1.04 + 0.002, h: Math.max(floor, land(v)) };
    pads.add(pad, (c) => chord(c, v), pad.r + SKIRT);
  }
  const padded = (v: Vec3): number => {
    let sum = 0;
    let weight = 0;
    for (const p of pads.at(v)) {
      const e = (chord(v, p.v) - p.r) / SKIRT;
      if (e >= 1) continue;
      const t = e <= 0 ? 1 : 1 - e * e * (3 - 2 * e);
      const w = t / (1 - t + 1e-4);
      sum += w * p.h;
      weight += w;
    }
    const h = land(v);
    return weight > 0 ? (h + sum) / (1 + weight) : h;
  };

  // --- roads are graded into the slope, rivers cut a bed that never climbs
  const pieces = new Bins<Piece>();
  const paths: readonly PlanetPath[] = recipe.paths ?? [];
  for (const path of paths) {
    const water = WATER_KINDS.includes(path.kind);
    const line = densify(resolvePath(nodes, path));
    if (line.length < 2) continue;
    const half = path.width / 2 / R + (water ? 0.004 : 0.003);
    let h = line.map(padded);
    // Running averages take the bumps out of the way (the ends stay on their ground).
    for (let round = 0; round < (water ? 2 : 5); round++)
      h = h.map((x, i) => (i === 0 || i === h.length - 1 ? x : (h[i - 1]! + 2 * x + h[i + 1]!) / 4));
    if (water) {
      let low = Infinity;
      h = h.map((x) => (low = Math.min(low, x - RIVER_BED)));
    } else h = h.map((x) => Math.max(x, floor));
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      // A deep cut gets wide banks, a shallow one narrow ones.
      const cut = Math.max(Math.abs(padded(a) - h[i - 1]!), Math.abs(padded(b) - h[i]!));
      const side = clamp(0.012 + cut * 1.1, 0.012, 0.07);
      const piece: Piece = { a, b, ha: h[i - 1]!, hb: h[i]!, half, side, water };
      pieces.add(piece, (c) => pieceDistance(c, a, b)[0], half + side);
    }
  }
  /** Weight and height of the graded ground at `v`, for roads (`water` false) or river beds. */
  const graded = (v: Vec3, base: number, water: boolean): number => {
    let best = 0;
    let h = 0;
    let near = Infinity;
    for (const p of pieces.at(v)) {
      if (p.water !== water) continue;
      const [d, t] = pieceDistance(v, p.a, p.b);
      const e = (d - p.half) / p.side;
      if (e >= 1) continue;
      const k = e <= 0 ? 1 : 1 - e * e * (3 - 2 * e);
      // The nearest piece decides, so a road stays level across where two pieces meet.
      if (k > best || (k === best && d < near)) {
        best = k;
        near = d;
        h = p.ha + (p.hb - p.ha) * t;
      }
    }
    return best > 0 ? lerp(base, h, best) : base;
  };
  const height = (v: Vec3): number => {
    let h = padded(v);
    if (paths.length) {
      h = graded(v, h, false);
      h = graded(v, h, true);
    }
    return h > 0 ? h : 0;
  };
  const detail = (v: Vec3): number => {
    let k = 1;
    for (const p of pieces.at(v)) if (pieceDistance(v, p.a, p.b)[0] < p.half + 0.012) return 10;
    for (const p of pads.at(v)) if (chord(v, p.v) < p.r + 0.01) k = 5;
    return k;
  };
  // A great volcano is open unless the town has levelled it; its lava lies a little up the bowl.
  const craters: Crater[] = [];
  for (const c of raw.cones) {
    const base = height(c.v);
    const rim = Math.max(...[0, 1, 2, 3, 4, 5].map((k) => height(offset(c.v, c.r * 0.155, k))));
    const deep = rim - base;
    if (deep > 0.012 && base > (sea ?? 0)) craters.push({ v: c.v, r: c.r * 0.11, h: base + deep * 0.4 });
  }
  return { height, sea, floor, detail, craters };
}

/** How deep a river's bed lies under the land beside it (planet units). */
export const RIVER_BED = 0.005;

/** Chance that `rollLand()` gives a planet each kind of land, by climate (unnamed climates use `stone`). */
const LANDS: Record<string, readonly string[]> = {
  stone: ['mountains', 'hills', 'canyons', 'craters', 'terraces'],
  ocean: ['hills', 'mountains', 'volcano'],
  ice: ['mountains', 'craters', 'hills'],
  desert: ['canyons', 'terraces', 'hills', 'craters'],
  forest: ['hills', 'mountains', 'terraces'],
  gas: ['hills'],
  lava: ['volcano', 'mountains', 'craters'],
  crystal: ['mountains', 'terraces', 'canyons'],
};
/** The usual share of sea by climate: [least, most]. */
const SEAS: Record<string, readonly [number, number]> = {
  ocean: [0.5, 0.68],
  ice: [0.2, 0.45],
  forest: [0.2, 0.45],
  stone: [0, 0.4],
  lava: [0.15, 0.35],
};

/**
 * Rolls a land, and sometimes a form, that suits a climate: what "mix" offers for a new planet.
 * The same seed and climate always give the same answer.
 */
export function rollLand(seed: number, climate: string): { form?: PlanetForm; terrain: Terrain } {
  const rng = makeRng(subSeed(seed >>> 0, 'land'));
  const kind = rng.pick(LANDS[climate] ?? LANDS.stone!);
  const height = grid(rng.float(0.45, 0.95), 0.01);
  const [least, most] = SEAS[climate] ?? [0, 0];
  // A narrow strip of sea looks like a mistake: a little of it becomes none.
  const share = grid(rng.float(least, most), 0.01);
  const terrain: Terrain = { kind, height, sea: share < 0.12 ? 0 : share };
  const shaped = rng.chance(0.4);
  const form = rng.pick(FORMS);
  const amount = grid(rng.float(0.35, 1), 0.01);
  return shaped ? { form: { kind: form, amount }, terrain } : { terrain };
}

/**
 * Hull material of real land for a style and climate: the style's own, except where that one is
 * made to look like water or like a glowing crust, which the land's own colours and sea now show.
 */
export function landMaterial(hulls: Readonly<Record<string, string>>, climate: string): string | undefined {
  if (climate === 'ocean') return hulls.forest;
  const own = hulls[climate];
  // Riveted plates make a hull, not a mountain, and a glowing crust hides the shape of the land.
  return own === 'lava-crust' || own === 'copper-plates' ? 'rock' : own;
}
