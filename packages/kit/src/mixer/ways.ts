/**
 * Roads and rivers the mixer lays by itself (K12c), when the "roads and water" choice asks for
 * them. Everything here is exact maths on the seed, so a seed gives the same paths everywhere,
 * and the paths are written into the recipe as points: a later, better version of this file
 * never changes a planet that was already made.
 *
 * Rivers: the planet is a smooth ball, so a hidden height map is made from the seed (noise on
 * the 1,442 surface cells, a little higher where rocks stand). A river starts on high ground
 * and steps to the lowest free neighbouring cell until it reaches a hollow (it ends in a pond)
 * or another river (it joins it). The heights are never drawn: they only give a river a
 * believable, winding course instead of a random zigzag.
 *
 * Roads: the buildings are joined by their shortest network (a minimum spanning tree), each link
 * routed round everything that stands in its way (the visibility graph and A* that creatures
 * walk with, see route.ts). A road never runs through a house.
 */
import { CELL_COUNT, cellCenter, cellNeighbors } from '../core/cells';
import { fbm, makeNoise3 } from '../core/noise';
import { LIMITS, type PlanetNode, type PlanetPath } from '../core/recipe';
import { makeRng, subSeed } from '../core/rng';
import { angle, arcDistance, toLonLat, toVec, towards, type Vec3 } from '../core/sphere';
import { PATH_WIDTH } from '../core/validate';
import { familySpec, readParams } from './families';
import { GAP, HULL_RADIUS } from './units';
import { pathBlockers, shapeLine } from './paths';
import { findPath, landCost, routeObstacles, type Obstacle } from './route';
import type { Surface } from './surface';

/** What the mixer lays by itself: nothing (the default), rivers, roads, or both. */
export const WAYS = ['none', 'rivers', 'roads', 'both'] as const;
/** One of `WAYS`. */
export type Ways = (typeof WAYS)[number];

/** Families a road leads to (with the planet's hero, whatever it is). */
export const ROAD_FAMILIES: readonly string[] = [
  'house',
  'tower',
  'clock',
  'windmill',
  'greenhouse',
  'tent',
  'forge',
];
/** Families that raise the hidden ground around them (rivers spring near them). */
const HIGH_FAMILIES: readonly string[] = ['rock'];

/** Longest link a road makes between two buildings (radians). */
const ROAD_REACH = 0.85;
/** Most roads one planet gets from the mixer. */
const MAX_ROADS = 6;
const LAT_MIN = 0.12;
const LAT_MAX = 0.9;

/** Input of `mixWays()`. */
export interface WaysInput {
  seed: number;
  ways: Ways;
  /** Every node of the mixed planet. */
  nodes: readonly PlanetNode[];
  /** Paths already on the planet (kept by hand); new ones join them and get fresh ids. */
  paths: readonly PlanetPath[];
  /** The hero's id: roads start there. */
  hero: string | null;
  /** 0.4: the planet's ground, when it is not a smooth ball: rivers run down it, roads climb it in bends. */
  surface?: Surface;
}

/**
 * The hidden height of every surface cell for a seed, in about [-1, 1.4] (exact maths).
 * Exposed for tests and for tools that want to show it.
 */
export function hiddenHeights(seed: number, nodes: readonly PlanetNode[] = []): Float64Array {
  const noise = makeNoise3(subSeed(seed, 'ways:height'));
  const h = new Float64Array(CELL_COUNT);
  const highs = nodes
    .filter((n) => n.at && !n.link && n.family && HIGH_FAMILIES.includes(n.family))
    .map((n) => toVec(n.at![0], n.at![1]));
  for (let c = 0; c < CELL_COUNT; c++) {
    const v = cellCenter(c);
    let x = fbm(noise, v[0] * 0.6, v[1] * 0.6, v[2] * 0.6, 2);
    for (const r of highs) {
      const d = angle(v, r);
      if (d < 0.25) x += 0.4 * (1 - d / 0.25);
    }
    h[c] = x;
  }
  return h;
}

/** Whether a line keeps clear of every obstacle (exact arcs). */
function lineClear(line: readonly Vec3[], obs: readonly Obstacle[]): boolean {
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const w = angle(a, b);
    for (const o of obs) {
      if (angle(a, o.v) > w + o.r && angle(b, o.v) > w + o.r) continue;
      if (arcDistance(o.v, a, b) < o.r) return false;
    }
  }
  return true;
}

const vecs = (pts: readonly [number, number][]) => pts.map(([lon, lat]) => toVec(lon, lat));

/**
 * Where water runs from every free cell of real land: the next cell on its way to the sea, or, on
 * a planet without one, to the lowest free cell (-1 for a cell with no way out). The land is
 * flooded from the outlet upwards, lowest cells first, so a river in a closed hollow still finds
 * the lowest way out (its bed is then cut through the rim, see `makeSurface`).
 */
function drainage(h: Float64Array, free: Uint8Array, sea: (c: number) => boolean): Int32Array {
  const down = new Int32Array(CELL_COUNT).fill(-1);
  const seen = new Uint8Array(CELL_COUNT);
  const open: { c: number; level: number }[] = [];
  let lowest = -1;
  for (let c = 0; c < CELL_COUNT; c++) {
    if (!free[c]) continue;
    if (lowest < 0 || h[c]! < h[lowest]!) lowest = c;
    if (sea(c)) open.push({ c, level: h[c]! });
  }
  if (!open.length && lowest >= 0) open.push({ c: lowest, level: h[lowest]! });
  for (const o of open) seen[o.c] = 1;
  while (open.length) {
    let k = 0;
    for (let i = 1; i < open.length; i++) {
      const a = open[i]!;
      const b = open[k]!;
      if (a.level < b.level || (a.level === b.level && a.c < b.c)) k = i;
    }
    const cur = open[k]!;
    open[k] = open[open.length - 1]!;
    open.pop();
    for (const nb of cellNeighbors(cur.c)) {
      if (seen[nb] || !free[nb]) continue;
      seen[nb] = 1;
      down[nb] = cur.c;
      open.push({ c: nb, level: Math.max(cur.level, h[nb]!) });
    }
  }
  return down;
}

/** Roads and rivers for a mixed planet (see the module comment). New paths only; never more than the limits allow. */
export function mixWays(input: WaysInput): PlanetPath[] {
  const { seed, ways, nodes } = input;
  if (ways === 'none') return [];
  const out: PlanetPath[] = [];
  let next = 1;
  for (const p of input.paths) {
    const m = /^w(\d+)$/.exec(p.id);
    if (m) next = Math.max(next, Number(m[1]) + 1);
  }
  let points = input.paths.reduce((s, p) => s + p.pts.length, 0);
  const room = () => LIMITS.paths - input.paths.length - out.length;
  const add = (kind: string, pts: [number, number][], ends?: [string | null, string | null]) => {
    if (room() <= 0 || points + pts.length > LIMITS.pathPoints) return false;
    const p: PlanetPath = { id: `w${next++}`, kind, pts, width: PATH_WIDTH[kind]!, color: null };
    if (ends && (ends[0] || ends[1])) p.ends = ends;
    out.push(p);
    points += pts.length;
    return true;
  };

  if (ways === 'rivers' || ways === 'both') {
    const rng = makeRng(subSeed(seed, 'ways:rivers'));
    const width = PATH_WIDTH.river!;
    const obs = routeObstacles(nodes, width / 2 + GAP, new Set());
    // Creatures walk about: rivers keep off their starting ground too.
    for (const n of nodes) {
      const spec = n.family ? familySpec(n.family) : undefined;
      if (spec?.creature && n.at)
        obs.push({
          id: n.id,
          v: toVec(n.at[0], n.at[1]),
          r: (spec.footprint(readParams(spec, n.params)) + width) / HULL_RADIUS,
        });
    }
    const real = input.surface?.rough ? input.surface : null;
    const h = real
      ? Float64Array.from({ length: CELL_COUNT }, (_, c) => real.height(cellCenter(c)))
      : hiddenHeights(seed, nodes);
    const free = new Uint8Array(CELL_COUNT);
    for (let c = 0; c < CELL_COUNT; c++) {
      const v = cellCenter(c);
      const lat = toLonLat(v)[1];
      free[c] = lat >= LAT_MIN && lat <= LAT_MAX && obs.every((o) => angle(v, o.v) >= o.r) ? 1 : 0;
    }
    const wet = new Set<number>();
    const seaCell = (c: number) => real !== null && real.sea !== null && h[c]! < real.sea;
    const down = real ? drainage(h, free, seaCell) : null;
    // Drawn the same way for 'rivers' and 'both', so the rivers do not depend on the roads.
    const want = rng.range(1, 2);
    // High free cells, highest first; the seed picks among the top ones.
    const springs = Array.from({ length: CELL_COUNT }, (_, c) => c)
      .filter((c) => free[c] && !seaCell(c) && (!down || down[c]! >= 0))
      .sort((a, b) => h[b]! - h[a]! || a - b)
      .slice(0, 60);
    let made = 0;
    for (let tries = 0; tries < 12 && made < want && springs.length; tries++) {
      const k = rng.range(0, Math.min(springs.length, 24) - 1);
      const start = springs.splice(k, 1)[0]!;
      if (wet.has(start)) continue;
      const course = [start];
      const seen = new Set(course);
      let joined = false;
      for (let step = 0; step < 48; step++) {
        const cur = course[course.length - 1]!;
        if (down) {
          // Real land: follow the way the water drains until it meets the sea or another river.
          const next = down[cur]!;
          if (next < 0) break;
          course.push(next);
          if (wet.has(next)) {
            joined = true;
            break;
          }
          if (seaCell(next)) break;
          continue;
        }
        let low = -1;
        for (const nb of cellNeighbors(cur)) {
          if (!free[nb] || seen.has(nb)) continue;
          if (low < 0 || h[nb]! < h[low]! || (h[nb] === h[low] && nb < low)) low = nb;
        }
        if (low < 0 || h[low]! >= h[cur]!) break; // a hollow: the river ends in a pond
        course.push(low);
        seen.add(low);
        if (wet.has(low)) {
          joined = true;
          break;
        }
      }
      if (course.length < (joined ? 3 : 5)) continue;
      const line = course.map(cellCenter);
      // Round the cell-to-cell corners; less if rounding brings it too close to something.
      let pts: [number, number][] = [];
      for (const smooth of [3, 2, 1, 0]) {
        const cand = shapeLine(line, smooth, 0.03);
        if (cand.length >= 2 && lineClear(vecs(cand), obs)) {
          pts = cand;
          break;
        }
      }
      if (!pts.length || !add('river', pts)) continue;
      for (const c of course) wet.add(c);
      made++;
    }
  }

  if (ways === 'roads' || ways === 'both') {
    const rng = makeRng(subSeed(seed, 'ways:roads'));
    const homes = nodes.filter(
      (n) => n.at && !n.link && n.family && (n.id === input.hero || ROAD_FAMILIES.includes(n.family)),
    );
    const posOf = new Map(homes.map((n) => [n.id, toVec(n.at![0], n.at![1])]));
    const radiusOf = (n: PlanetNode) => {
      const spec = familySpec(n.family!)!;
      return spec.footprint(readParams(spec, n.params)) * n.scale;
    };
    // Prim's tree from the hero (or the first building), shortest links first.
    const start = homes.find((n) => n.id === input.hero) ?? homes[0];
    const links: [PlanetNode, PlanetNode][] = [];
    if (start) {
      const inTree = new Set([start.id]);
      for (;;) {
        let best: [PlanetNode, PlanetNode] | null = null;
        let bestD = Infinity;
        for (const a of homes) {
          if (!inTree.has(a.id)) continue;
          for (const b of homes) {
            if (inTree.has(b.id)) continue;
            const d = angle(posOf.get(a.id)!, posOf.get(b.id)!);
            if (d <= ROAD_REACH && d < bestD - 1e-12) {
              bestD = d;
              best = [a, b];
            }
          }
        }
        if (!best) break;
        inTree.add(best[1].id);
        links.push(best);
      }
    }
    // The longest links become trails; with many buildings only the shortest are laid.
    const order = links.slice(0, MAX_ROADS);
    const kindJitter = rng.float(0.42, 0.52);
    const land = input.surface ? landCost(input.surface, 0.6) : undefined;
    for (const [a, b] of order) {
      if (room() <= 0) break;
      const va = posOf.get(a.id)!;
      const vb = posOf.get(b.id)!;
      const d = angle(va, vb);
      const kind = d > kindJitter ? 'trail' : 'road';
      const width = PATH_WIDTH[kind]!;
      const obs = routeObstacles(nodes, width / 2 + GAP, new Set([a.id, b.id]));
      const s = towards(va, vb, (radiusOf(a) * 0.85) / HULL_RADIUS);
      const e = towards(vb, va, (radiusOf(b) * 0.85) / HULL_RADIUS);
      // Start and end just outside the two buildings, so the route is free at both ends.
      const s1 = towards(va, vb, (radiusOf(a) + width / 2 + GAP * 2) / HULL_RADIUS);
      const e1 = towards(vb, va, (radiusOf(b) + width / 2 + GAP * 2) / HULL_RADIUS);
      const route = findPath(s1, e1, obs, 0.5, land);
      if (!route) continue;
      const line = [s, ...route, e];
      let pts: [number, number][] = [];
      for (const smooth of [2, 1, 0]) {
        const cand = shapeLine(line, smooth, 0.035);
        if (cand.length < 2) continue;
        // The two ends lie inside their buildings on purpose (both are left out of `obs`).
        const run = vecs(cand);
        if (lineClear(run, obs) && !pathBlockers(nodes, run, width, new Set([a.id, b.id])).length) {
          pts = cand;
          break;
        }
      }
      if (!pts.length) continue;
      add(kind, pts, [a.id, b.id]);
    }
  }
  return out;
}
