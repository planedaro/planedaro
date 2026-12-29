/**
 * Draws the ground of a planet with a form or terrain (0.4), and the sea round it.
 *
 * The mesh follows `mixer/surface.ts`, the one description of the ground everything stands on, but
 * a planet has a fixed triangle budget, so it spends triangles where the land needs them: the
 * surface is sampled on a fine grid on the six faces of a cube, and a face is split again and again
 * only where a flat triangle would stray from the land (a right-triangulated irregular network,
 * "RTIN"). Cliffs, coasts, roads and the pads under houses come out sharp; a plain costs little.
 * Neighbouring faces split their shared edge the same way, so there are no cracks.
 *
 * Colours come from the land itself: beaches at the sea, grass, sand or ice by climate, bare rock on
 * steep slopes, snow on the peaks. They are vertex colours over a pale painted material, so the
 * style's own stone, paper or knit still shows, and a GLB carries them as they are.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  FrontSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  Vector3,
  type Material,
} from 'three';
import type { PlanetRecipe } from '../core/recipe';
import { makeNoise3, fbm } from '../core/noise';
import { subSeed } from '../core/rng';
import type { Vec3 } from '../core/sphere';
import { TERRAIN_RELIEF, type Surface } from '../mixer/surface';

/** The ground as drawn: the land, the sea (when there is one) and where the drawn surface lies. */
export interface Ground {
  /** The land's mesh. */
  land: Mesh;
  /** The sea's mesh, or null. */
  sea: Mesh | null;
  /** The lava lakes of open volcanoes, or null. */
  lava: Mesh | null;
  triangles: number;
  /** Distance from the centre to the drawn land in direction `v` (what a road must lie on). */
  drawn(v: Vec3): number;
}

/** Options of `buildGround()`. */
export interface GroundOptions {
  /** Most triangles land and sea may take together. */
  triangles: number;
  /** Samples along a cube face, a power of two (default 128). */
  grid?: number;
  /** Flat facets, for folded-paper and cut-crystal worlds. */
  flat?: boolean;
}

/** Main and accent colour the hull is painted with under vertex colours: a pale, neutral stone. */
export const LAND_PAINT = { main: '#d9d6d0', accent: '#c6c1b8' } as const;

const FACES: readonly ((x: number, y: number, n: number) => [number, number, number])[] = [
  // Lattice points of the cube 0..n in each axis; x × y points outwards on every face.
  (x, y, n) => [n, y, n - x],
  (x, y) => [0, y, x],
  (x, y, n) => [x, n, n - y],
  (x, y) => [x, 0, y],
  (x, y, n) => [x, y, n],
  (x, y, n) => [n - x, y, 0],
];

/** The cube face a direction points at and the grid position on it (0..n). */
function onFace(v: Vec3, n: number): [number, number, number] {
  const ax = Math.abs(v[0]);
  const ay = Math.abs(v[1]);
  const az = Math.abs(v[2]);
  const g = (s: number) => ((Math.atan(s) * 4) / Math.PI + 1) * (n / 2);
  if (ax >= ay && ax >= az)
    return v[0] > 0 ? [0, g(-v[2] / ax), g(v[1] / ax)] : [1, g(v[2] / ax), g(v[1] / ax)];
  if (ay >= az) return v[1] > 0 ? [2, g(v[0] / ay), g(-v[2] / ay)] : [3, g(v[0] / ay), g(v[2] / ay)];
  return v[2] > 0 ? [4, g(v[0] / az), g(v[1] / az)] : [5, g(-v[0] / az), g(v[1] / az)];
}

/** Every sample of the surface once, shared by the faces that meet at an edge. */
class Lattice {
  readonly n: number;
  /** Sample number of a face's grid point: `ids[face][y * (n + 1) + x]`. */
  readonly ids: Int32Array[] = [];
  readonly dir: Float64Array;
  readonly pos: Float64Array;
  readonly height: Float64Array;
  readonly normal: Float64Array;
  readonly count: number;

  constructor(s: Surface, n: number) {
    this.n = n;
    const w = n + 1;
    const total = 6 * n * n + 2;
    const at = new Map<number, number>();
    this.dir = new Float64Array(total * 3);
    this.pos = new Float64Array(total * 3);
    this.height = new Float64Array(total);
    this.normal = new Float64Array(total * 3);
    // Equal angles instead of equal steps, so cells near a cube's corner are not much smaller.
    const warp = Float64Array.from({ length: w }, (_, i) => Math.tan(((i / n) * 2 - 1) * (Math.PI / 4)));
    let count = 0;
    for (const face of FACES) {
      const ids = new Int32Array(w * w);
      for (let y = 0; y < w; y++)
        for (let x = 0; x < w; x++) {
          const [X, Y, Z] = face(x, y, n);
          const edge = x === 0 || y === 0 || x === n || y === n;
          const key = edge ? (Z * w + Y) * w + X : -1;
          let id = edge ? at.get(key) : undefined;
          if (id === undefined) {
            id = count++;
            if (edge) at.set(key, id);
            const a = warp[X]!;
            const b = warp[Y]!;
            const c = warp[Z]!;
            const l = Math.sqrt(a * a + b * b + c * c);
            const v: Vec3 = [a / l, b / l, c / l];
            const h = s.height(v);
            const r = s.form(v) + h;
            this.height[id] = h;
            this.dir.set(v, id * 3);
            this.pos.set([v[0] * r, v[1] * r, v[2] * r], id * 3);
          }
          ids[y * w + x] = id;
        }
      this.ids.push(ids);
    }
    this.count = count;
    this.#normals();
  }

  /** Smooth normals from every cell of the fine grid, however few triangles are drawn. */
  #normals() {
    const { n, pos: p, normal: o } = this;
    const w = n + 1;
    for (const ids of this.ids)
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const a = ids[y * w + x]! * 3;
          const b = ids[y * w + x + 1]! * 3;
          const c = ids[(y + 1) * w + x + 1]! * 3;
          const d = ids[(y + 1) * w + x]! * 3;
          // The cross product of the diagonals: the cell's normal times twice its area.
          const ux = p[c]! - p[a]!;
          const uy = p[c + 1]! - p[a + 1]!;
          const uz = p[c + 2]! - p[a + 2]!;
          const vx = p[d]! - p[b]!;
          const vy = p[d + 1]! - p[b + 1]!;
          const vz = p[d + 2]! - p[b + 2]!;
          const nx = uy * vz - uz * vy;
          const ny = uz * vx - ux * vz;
          const nz = ux * vy - uy * vx;
          for (const i of [a, b, c, d]) {
            o[i]! += nx;
            o[i + 1]! += ny;
            o[i + 2]! += nz;
          }
        }
    for (let i = 0; i < this.count * 3; i += 3) {
      const l = Math.hypot(o[i]!, o[i + 1]!, o[i + 2]!) || 1;
      o[i]! /= l;
      o[i + 1]! /= l;
      o[i + 2]! /= l;
    }
  }

  /** The sample nearest to a direction. */
  near(x: number, y: number, z: number): number {
    const [f, a, b] = onFace([x, y, z], this.n);
    return this.ids[f]![Math.round(b) * (this.n + 1) + Math.round(a)]!;
  }
}

/** How far a flat triangle would stray where each sample splits an edge, its finer splits included. */
function splitErrors(l: Lattice, s: Surface): Float64Array {
  const { n, pos: p, dir: d } = l;
  const w = n + 1;
  const err = new Float64Array(l.count);
  const local = (m: number, a: number, b: number) => {
    const i = m * 3;
    const j = a * 3;
    const k = b * 3;
    const off =
      (p[i]! - (p[j]! + p[k]!) / 2) * d[i]! +
      (p[i + 1]! - (p[j + 1]! + p[k + 1]!) / 2) * d[i + 1]! +
      (p[i + 2]! - (p[j + 2]! + p[k + 2]!) / 2) * d[i + 2]!;
    return Math.abs(off);
  };
  const weight = new Float64Array(l.count);
  for (let i = 0; i < l.count; i++) weight[i] = s.detail([d[i * 3]!, d[i * 3 + 1]!, d[i * 3 + 2]!]);
  // From the finest squares up. Samples are shared between faces, so both sides of a cube edge see
  // the larger need and split alike.
  for (let q = 2; q <= n; q *= 2) {
    const h = q / 2;
    // Middles of the squares' sides: their finer splits are the centres of the squares half as big.
    for (const ids of l.ids)
      for (let y = 0; y <= n; y += h)
        for (let x = (y / h) % 2 === 0 ? h : 0; x <= n; x += q) {
          const m = ids[y * w + x]!;
          const across = (y / h) % 2 === 0;
          const e = across
            ? local(m, ids[y * w + x - h]!, ids[y * w + x + h]!)
            : local(m, ids[(y - h) * w + x]!, ids[(y + h) * w + x]!);
          let need = e * weight[m]!;
          if (h > 1) {
            const k = h / 2;
            for (const [i, j] of [
              [x - k, y - k],
              [x + k, y - k],
              [x - k, y + k],
              [x + k, y + k],
            ] as const)
              if (i >= 0 && j >= 0 && i <= n && j <= n) need = Math.max(need, err[ids[j * w + i]!]!);
          }
          if (need > err[m]!) err[m] = need;
        }
    // Centres of the squares: their finer splits are the middles of the square's sides.
    for (const ids of l.ids)
      for (let y = h; y < n; y += q)
        for (let x = h; x < n; x += q) {
          const m = ids[y * w + x]!;
          const slash = diagonal((x - h) / q, (y - h) / q);
          const e = slash
            ? local(m, ids[(y - h) * w + x - h]!, ids[(y + h) * w + x + h]!)
            : local(m, ids[(y - h) * w + x + h]!, ids[(y + h) * w + x - h]!);
          err[m] = Math.max(
            e * weight[m]!,
            err[ids[y * w + x - h]!]!,
            err[ids[y * w + x + h]!]!,
            err[ids[(y - h) * w + x]!]!,
            err[ids[(y + h) * w + x]!]!,
          );
        }
  }
  return err;
}

/** Which diagonal a square of the grid is cut along: true from its low corner to its high one. */
const diagonal = (i: number, j: number) => (i + j) % 2 === 0;

/** The split threshold that keeps the drawing within `most` triangles. */
function threshold(l: Lattice, err: Float64Array, most: number): number {
  // Every split sample adds two triangles (one on each side of the edge it splits).
  const splits = Math.max(0, Math.floor((most - 12) / 2));
  const sorted = Float64Array.from(err).sort();
  const k = l.count - splits;
  // Below a tenth of a pixel nobody sees a difference.
  return Math.max(0.00005, k <= 0 ? 0 : sorted[k - 1]!);
}

type P2 = readonly [number, number];

/** Collects vertices of the drawn land; one sample gives several where the texture wraps. */
class Vertices {
  readonly pos: number[] = [];
  readonly nrm: number[] = [];
  readonly uv: number[] = [];
  readonly src: number[] = [];
  readonly #at = new Map<number, number>();
  constructor(readonly l: Lattice) {}
  add(id: number, u: number, turn: number, own: boolean): number {
    const key = id * 2 + turn;
    const known = own ? undefined : this.#at.get(key);
    if (known !== undefined) return known;
    const i = this.src.length;
    if (!own) this.#at.set(key, i);
    const { pos, normal, dir } = this.l;
    this.pos.push(pos[id * 3]!, pos[id * 3 + 1]!, pos[id * 3 + 2]!);
    this.nrm.push(normal[id * 3]!, normal[id * 3 + 1]!, normal[id * 3 + 2]!);
    this.uv.push(u + turn, 1 - Math.acos(Math.max(-1, Math.min(1, dir[id * 3 + 1]!))) / Math.PI);
    this.src.push(id);
    return i;
  }
}

/** Builds the ground (and sea) of a planet whose surface is not the plain ball. */
export function buildGround(
  recipe: PlanetRecipe,
  s: Surface,
  material: Material,
  opts: GroundOptions,
): Ground {
  const n = opts.grid ?? 128;
  const w = n + 1;
  const l = new Lattice(s, n);
  const sea = s.sea === null ? null : seaMesh(recipe, s, l, opts.flat === true);
  const seaTriangles = sea ? sea.geometry.index!.count / 3 : 0;
  const err = splitErrors(l, s);
  const limit = threshold(
    l,
    err,
    Math.max(1500, opts.triangles - seaTriangles - s.craters.length * LAKE_SIDES * 3),
  );

  // --- the land's triangles
  const verts = new Vertices(l);
  const index: number[] = [];
  const longitude = (id: number) => {
    let u = Math.atan2(l.dir[id * 3 + 2]!, -l.dir[id * 3]!) / (Math.PI * 2);
    if (u < 0) u += 1;
    return u;
  };
  const isPole = (id: number) => Math.abs(l.dir[id * 3 + 1]!) > 1 - 1e-12;
  const triangle = (ids: readonly [number, number, number]) => {
    const u = ids.map(longitude);
    const real = u.filter((_, i) => !isPole(ids[i]!));
    const wraps = Math.max(...real) - Math.min(...real) > 0.5;
    const turn = u.map((x) => (wraps && x < 0.5 ? 1 : 0));
    const mean = real.reduce((t, x) => t + x + (wraps && x < 0.5 ? 1 : 0), 0) / real.length;
    ids.forEach((id, i) =>
      index.push(isPole(id) ? verts.add(id, mean, 0, true) : verts.add(id, u[i]!, turn[i]!, false)),
    );
  };
  const split = (ids: Int32Array, a: P2, b: P2, c: P2) => {
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    if (Number.isInteger(mx) && Number.isInteger(my) && err[ids[my * w + mx]!]! > limit) {
      const m: P2 = [mx, my];
      split(ids, c, a, m);
      split(ids, b, c, m);
    } else triangle([ids[a[1] * w + a[0]]!, ids[b[1] * w + b[0]]!, ids[c[1] * w + c[0]]!]);
  };
  for (const ids of l.ids) {
    split(ids, [n, n], [0, 0], [n, 0]);
    split(ids, [0, 0], [n, n], [0, n]);
  }

  const lake = s.craters.length ? lavaMesh(s) : null;
  const paint = landColors(recipe, s, l);
  const color = new Float32Array(verts.src.length * 3);
  verts.src.forEach((id, i) => color.set(paint(id), i * 3));
  let geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(verts.pos), 3));
  geo.setAttribute('normal', new BufferAttribute(new Float32Array(verts.nrm), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(verts.uv), 2));
  geo.setAttribute('color', new BufferAttribute(color, 3));
  geo.setIndex(index);
  if (opts.flat) {
    const facets = geo.toNonIndexed();
    geo.dispose();
    geo = facets;
    geo.computeVertexNormals();
    // One colour a facet, as a sheet of paper or a cut face has.
    const c = geo.getAttribute('color').array as Float32Array;
    for (let i = 0; i < c.length; i += 9)
      for (let k = 0; k < 3; k++) {
        const x = (c[i + k]! + c[i + 3 + k]! + c[i + 6 + k]!) / 3;
        c[i + k] = c[i + 3 + k] = c[i + 6 + k] = x;
      }
  }
  geo.computeBoundingSphere();
  if (material instanceof MeshStandardMaterial) material.vertexColors = true;
  const land = new Mesh(geo, material);
  land.name = 'hull';

  const at = (ids: Int32Array, p: P2) => ids[p[1] * w + p[0]]! * 3;
  return {
    land,
    sea,
    lava: lake,
    triangles: index.length / 3 + seaTriangles + (lake ? lake.geometry.index!.count / 3 : 0),
    drawn(v) {
      const [f, x, y] = onFace(v, n);
      const ids = l.ids[f]!;
      let [a, b, c]: [P2, P2, P2] =
        x >= y
          ? [
              [n, n],
              [0, 0],
              [n, 0],
            ]
          : [
              [0, 0],
              [n, n],
              [0, n],
            ];
      for (;;) {
        const m: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (!Number.isInteger(m[0]) || !Number.isInteger(m[1]) || err[ids[m[1] * w + m[0]]!]! <= limit) break;
        // Which side of the cut from the corner to the middle?
        const side = (px: number, py: number) => (m[0] - c[0]) * (py - c[1]) - (m[1] - c[1]) * (px - c[0]);
        if (side(x, y) * side(a[0], a[1]) >= 0) [a, b, c] = [c, a, m];
        else [a, b, c] = [b, c, m];
      }
      const p = l.pos;
      const i = at(ids, a);
      const j = at(ids, b);
      const k = at(ids, c);
      const ux = p[j]! - p[i]!;
      const uy = p[j + 1]! - p[i + 1]!;
      const uz = p[j + 2]! - p[i + 2]!;
      const vx = p[k]! - p[i]!;
      const vy = p[k + 1]! - p[i + 1]!;
      const vz = p[k + 2]! - p[i + 2]!;
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const t = (nx * p[i]! + ny * p[i + 1]! + nz * p[i + 2]!) / (nx * v[0] + ny * v[1] + nz * v[2]);
      return Number.isFinite(t) ? t : s.radius(v);
    },
  };
}

// ------------------------------------------------------------------------------------ colours

/** The land's colours by climate (blended with the planet's own main colour). */
interface LandPalette {
  /** Beside the sea. */
  shore: string;
  /** Low and middle ground; patches of the two mix. */
  low: string;
  mid: string;
  /** High ground, steep slopes and the highest peaks (null: nothing lies on them). */
  high: string;
  cliff: string;
  peak: string | null;
  /** Share of the relief where the peaks' colour starts. */
  snow: number;
  /** How much of the planet's main colour goes into the ground. */
  own: number;
  /** Layers in the rock, as canyons show them. */
  strata?: readonly string[];
  /** Shallow and deep water. */
  water: readonly [string, string];
}

const LANDS: Record<string, LandPalette> = {
  stone: {
    shore: '#d8c49a',
    low: '#a39a7c',
    mid: '#8c8a83',
    high: '#77736e',
    cliff: '#6b6560',
    peak: '#f4f5f4',
    snow: 0.58,
    own: 0.4,
    water: ['#5fb3b5', '#1d5578'],
  },
  ocean: {
    shore: '#ecd9a6',
    low: '#8fb866',
    mid: '#5f9450',
    high: '#87806c',
    cliff: '#7a705f',
    peak: '#f3f5f2',
    snow: 0.52,
    own: 0.16,
    water: ['#58c4c4', '#125a8e'],
  },
  ice: {
    shore: '#c3dbe6',
    low: '#e6eff4',
    mid: '#d3e4ee',
    high: '#f2f7fa',
    cliff: '#7fa6c0',
    peak: '#ffffff',
    snow: 0.5,
    own: 0.1,
    water: ['#9fdbe6', '#2a6a92'],
  },
  desert: {
    shore: '#ecd6a4',
    low: '#e2b878',
    mid: '#d39c5c',
    high: '#c07f4a',
    cliff: '#a8653c',
    peak: null,
    snow: 1,
    own: 0.16,
    strata: ['#c98350', '#e3b076', '#b4683f', '#dc9c62'],
    water: ['#6cc7ae', '#1f7a7c'],
  },
  forest: {
    shore: '#cdbb87',
    low: '#7ea552',
    mid: '#4c7f43',
    high: '#6d7a5a',
    cliff: '#6e675a',
    peak: '#eef2ec',
    snow: 0.52,
    own: 0.16,
    water: ['#63b5a4', '#1f5f70'],
  },
  gas: {
    shore: '#f0ddc8',
    low: '#e8c9ae',
    mid: '#d3a7a2',
    high: '#f3e3cf',
    cliff: '#b98fa0',
    peak: null,
    snow: 1,
    own: 0.45,
    water: ['#b5cfe8', '#6c86b8'],
  },
  lava: {
    shore: '#7a3420',
    low: '#4c4240',
    mid: '#3b3433',
    high: '#5b4a44',
    cliff: '#2c2627',
    peak: '#b5502c',
    snow: 0.8,
    own: 0.12,
    water: ['#ffb14a', '#e2481a'],
  },
  crystal: {
    shore: '#d7cdf2',
    low: '#a99bdc',
    mid: '#8a86d2',
    high: '#c6b8f0',
    cliff: '#6f66b8',
    peak: '#fbf4ff',
    snow: 0.62,
    own: 0.4,
    water: ['#a8e6ee', '#4b6fc2'],
  },
};

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Shallow and deep water of a planet with real land, by climate (rivers take the shallow one). */
export const landWater = (recipe: PlanetRecipe) => paletteOf(recipe).water;

const paletteOf = (recipe: PlanetRecipe) => LANDS[recipe.mix.climate] ?? LANDS.stone!;

/** Vertex colour (linear) of every sample: what grows, lies or shows there. */
function landColors(recipe: PlanetRecipe, s: Surface, l: Lattice): (id: number) => [number, number, number] {
  const pal = paletteOf(recipe);
  const main = new Color(recipe.palette.main);
  const own = (hex: string, k: number) => new Color(hex).lerp(main, k);
  const low = own(pal.low, pal.own);
  const mid = own(pal.mid, pal.own);
  const high = own(pal.high, pal.own * 0.6);
  const cliff = own(pal.cliff, pal.own * 0.5);
  const shore = own(pal.shore, pal.own * 0.25);
  const peak = pal.peak === null ? null : own(pal.peak, 0.03);
  const strata = pal.strata?.map((x) => own(x, pal.own));
  const bed = shore.clone().multiplyScalar(0.7);
  const patch = makeNoise3(subSeed(recipe.seed, 'land:patch'));
  // The painted material under the vertex colours is not quite white.
  const base = new Color(LAND_PAINT.main);
  const sea = s.sea ?? 0;
  let top = sea + 0.02;
  for (let i = 0; i < l.count; i++) if (l.height[i]! > top) top = l.height[i]!;
  // Low hills never reach the snow, however high they are among their neighbours.
  const relief = Math.max(top - sea, TERRAIN_RELIEF * 0.45);
  const slag = new Color('#3a3130');
  const ember = new Color('#ff6a26');
  const c = new Color();
  return (id) => {
    const x = l.dir[id * 3]!;
    const y = l.dir[id * 3 + 1]!;
    const z = l.dir[id * 3 + 2]!;
    const h = l.height[id]!;
    const e = (h - sea) / relief;
    const grain = fbm(patch, x * 3.1, y * 3.1, z * 3.1, 3);
    const fine = patch(x * 13, y * 13, z * 13);
    const up = s.up([x, y, z]);
    const flat = l.normal[id * 3]! * up[0] + l.normal[id * 3 + 1]! * up[1] + l.normal[id * 3 + 2]! * up[2];
    if (s.rough) {
      c.copy(low).lerp(mid, smooth(-0.35, 0.45, grain + e * 0.6));
      c.lerp(high, smooth(0.32, 0.62, e + grain * 0.1));
      // Bare rock where it is too steep for anything to hold; layered where the land is cut.
      const steep = smooth(0.1, 0.34, 1 - flat + fine * 0.015);
      if (strata) {
        const f = ((h * 62 + grain * 0.7) % strata.length) + strata.length;
        const i = Math.floor(f) % strata.length;
        c.lerp(strata[i]!, Math.max(steep, 0.35 * smooth(0.02, 0.08, 1 - flat)));
      } else c.lerp(cliff, steep);
      if (peak) {
        // Snow lies on the flatter parts of the peaks and creeps lower near the poles.
        const line = pal.snow - 0.22 * smooth(0.55, 0.95, Math.abs(y));
        c.lerp(peak, smooth(line - 0.06, line + 0.08, e + grain * 0.1) * (1 - 0.3 * steep));
      }
      if (s.sea !== null) {
        c.lerp(shore, 1 - smooth(0.006, 0.018, h - sea + grain * 0.006 + (1 - flat) * 0.05));
        c.lerp(bed, smooth(0, 0.05, sea - h));
      }
      for (const k of s.craters) {
        // The rock inside a crater glows from below and darkens to burnt slag round the rim.
        const d = Math.hypot(x - k.v[0], y - k.v[1], z - k.v[2]) / k.r;
        if (d < 3.4) c.lerp(slag, 0.8 * (1 - smooth(1.4, 3.4, d)));
        if (d < 1.7) c.lerp(ember, 0.85 * (1 - smooth(0.9, 1.7, d)));
      }
      // Hollows see less of the sky.
      const step = 0.05;
      let round = 0;
      for (const [dx, dy, dz] of AROUND)
        round += l.height[l.near(x + dx * step, y + dy * step, z + dz * step)]!;
      c.multiplyScalar(1 - 0.45 * smooth(0.002, 0.05, round / AROUND.length - h));
    } else c.copy(main).lerp(low, 0.25 + 0.2 * grain);
    c.multiplyScalar(1 + fine * 0.05);
    return [clamp01(c.r / base.r), clamp01(c.g / base.g), clamp01(c.b / base.b)];
  };
}

const AROUND: readonly Vec3[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

/** The sea: a smooth sheet at sea level where the land lies under it, paler over the shallows. */
function seaMesh(recipe: PlanetRecipe, s: Surface, l: Lattice, flat: boolean): Mesh {
  // A coarse drawing (a planet in the middle distance) gets a coarse sea too.
  const step = l.n >= 128 ? l.n / 32 : Math.max(1, l.n / 16);
  const w = l.n + 1;
  const level = s.sea!;
  const [pale, deep] = paletteOf(recipe).water.map((x) => new Color(x));
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const at = new Map<number, number>();
  // Where the shallows end: a share of the deepest water, so every sea has both.
  let floor = level;
  for (let i = 0; i < l.count; i++) floor = Math.min(floor, l.height[i]!);
  const shelf = Math.max(0.008, Math.min(0.06, (level - floor) * 0.85));
  // The sheet's points lie far apart: each looks at the sea bed all round it, so the colours pass
  // softly from shallow to deep.
  const deepness = (id: number) => {
    let sum = 0;
    let weight = 0;
    const x = l.dir[id * 3]!;
    const y = l.dir[id * 3 + 1]!;
    const z = l.dir[id * 3 + 2]!;
    for (const k of [0.045, 0.09, 0.14])
      for (const [dx, dy, dz] of AROUND) {
        // A mountain by the shore must not make the water next to it look like land.
        const h = l.height[l.near(x + dx * k, y + dy * k, z + dz * k)]!;
        sum += Math.min(h, level + shelf / 2);
        weight++;
      }
    return (sum / weight) * 0.7 + l.height[id]! * 0.3;
  };
  const c = new Color();
  const vertex = (id: number) => {
    let i = at.get(id);
    if (i !== undefined) return i;
    i = at.size;
    at.set(id, i);
    const v: Vec3 = [l.dir[id * 3]!, l.dir[id * 3 + 1]!, l.dir[id * 3 + 2]!];
    const r = s.form(v) + level;
    pos.push(v[0] * r, v[1] * r, v[2] * r);
    nrm.push(...s.up(v));
    const depth = Math.max(0, level - deepness(id));
    c.copy(pale!).lerp(deep!, smooth(-0.15, 1, depth / shelf));
    col.push(c.r, c.g, c.b, 0.6 + 0.36 * smooth(0, 0.45, depth / shelf));
    return i;
  };
  for (const ids of l.ids)
    for (let y = 0; y < l.n; y += step)
      for (let x = 0; x < l.n; x += step) {
        let low = Infinity;
        for (let j = 0; j <= step; j++)
          for (let i = 0; i <= step; i++) low = Math.min(low, l.height[ids[(y + j) * w + x + i]!]!);
        if (low > level) continue;
        const a = vertex(ids[y * w + x]!);
        const b = vertex(ids[y * w + x + step]!);
        const d = vertex(ids[(y + step) * w + x]!);
        const e = vertex(ids[(y + step) * w + x + step]!);
        index.push(a, b, e, a, e, d);
      }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 4));
  g.setIndex(index);
  g.computeBoundingSphere();
  const hot = recipe.mix.climate === 'lava';
  const m = new MeshStandardMaterial({
    vertexColors: true,
    transparent: !hot,
    roughness: hot ? 0.65 : 0.16,
    metalness: 0,
    side: FrontSide,
    flatShading: flat,
  });
  if (hot) {
    m.emissive = new Color('#ff5a1c');
    m.emissiveIntensity = 0.75;
  }
  m.name = 'sea';
  const mesh = new Mesh(g, m);
  mesh.name = 'sea';
  mesh.userData.castShadow = false;
  // Before the glows and clouds, which are see-through too.
  mesh.renderOrder = -0.5;
  return mesh;
}

/** Corners round a lava lake: three triangles each. */
const LAKE_SIDES = 24;

/** A lake of glowing lava in every open crater. */
function lavaMesh(s: Surface): Mesh {
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const sides = LAKE_SIDES;
  const hot = new Color('#ffd27a');
  const rim = new Color('#ff5a1c');
  for (const { v, r, h } of s.craters) {
    const up = new Vector3(...v);
    const a = new Vector3(0, 1, 0).cross(up).normalize();
    const b = new Vector3().crossVectors(up, a);
    const first = pos.length / 3;
    const put = (d: Vector3, c: Color) => {
      const q: Vec3 = [d.x, d.y, d.z];
      pos.push(
        ...d
          .clone()
          .multiplyScalar(s.form(q) + h)
          .toArray(),
      );
      nrm.push(...s.up(q));
      col.push(c.r, c.g, c.b);
    };
    put(up, hot);
    // The lake reaches a little into the wall, so its edge is where the rock comes out of it.
    for (const [k, c] of [
      [0.6, hot],
      [1.6, rim],
    ] as const)
      for (let i = 0; i < sides; i++) {
        const t = (i / sides) * Math.PI * 2;
        put(
          up
            .clone()
            .addScaledVector(a, Math.cos(t) * r * k)
            .addScaledVector(b, Math.sin(t) * r * k)
            .normalize(),
          c,
        );
      }
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      const p = first + 1;
      index.push(first, p + i, p + j);
      index.push(p + i, p + sides + i, p + sides + j, p + i, p + sides + j, p + j);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(index);
  const m = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.6,
    emissive: new Color('#ff5a1c'),
    emissiveIntensity: 0.9,
  });
  m.name = 'lava';
  const mesh = new Mesh(g, m);
  mesh.name = 'lava';
  mesh.userData.castShadow = false;
  return mesh;
}

/** Land and sea in one group, for a planet drawn from afar (the galaxy's middle distance). */
export function groundGroup(g: Ground): Group {
  const out = new Group();
  out.add(g.land);
  if (g.sea) out.add(g.sea);
  if (g.lava) out.add(g.lava);
  return out;
}
