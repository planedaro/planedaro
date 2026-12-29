/**
 * Where the dwellers go (K7). A route is worked out from the recipe when a planet is built,
 * never stored: the same recipe always gives the same walks, in every browser (exact maths
 * only, see core/dmath), and an old recipe needs nothing new.
 *
 * Walkers (cat, dog, fox, robot, snail) loop: home, a few spots in front of nearby objects
 * (the topic's hero first when it is close), a rest at each (sit, look, idle), and home again
 * to sleep. Between spots they take the shortest way round everything that stands on the
 * ground: an A* search over a visibility graph. The graph's corners are points on a ring
 * around every obstacle; two corners are joined when the great-circle arc between them passes
 * no obstacle, which `arcDistance` checks exactly (nothing can slip between samples).
 *
 * Why not the surface cells of K4? A cell is about 0.065 rad across and houses stand
 * ~0.006 apart: a whole street fits in one cell, so a walk over cells would go through walls.
 *
 * Fliers (owl, birds) hop from perch to perch (roof tops, given by the builder, since only it
 * knows how tall things are) on arcs. All times are seconds of the planet clock.
 */
import { dsin } from '../core/dmath';
import { makeRng, subSeed } from '../core/rng';
import { angle, arcDistance, offset, slerp, toLonLat, toVec, type Vec3 } from '../core/sphere';
import type { PlanetNode } from '../core/recipe';
import { familySpec, readParams } from './families';
import { HULL_RADIUS } from './units';
import { connectorEnds } from './mix';
import type { Surface } from './surface';
import { CELL_COUNT, cellCenter } from '../core/cells';

/** Something a walker must go round: a circle on the sphere, angular radius `r` (radians). */
export interface Obstacle {
  v: Vec3;
  r: number;
  /** The node it comes from (connectors give many circles with one id). */
  id: string;
}

/** What a creature does while it rests. */
export type RestGait = 'sit' | 'sleep' | 'look' | 'idle' | 'perch';
/** How a creature moves: walk or fly. */
export type MoveGait = 'walk' | 'fly';

/** One part of a creature's route: a move along a path or a rest. */
export type RouteLeg =
  | {
      kind: 'move';
      gait: MoveGait;
      path: Vec3[];
      lengths: number[];
      total: number;
      seconds: number;
      from: number;
      to: number;
    }
  | { kind: 'rest'; gait: RestGait; at: Vec3; look: Vec3; seconds: number; height: number };

/** A creature's whole looping route. */
export interface Route {
  legs: RouteLeg[];
  /** Seconds of one whole loop; the route repeats seamlessly. */
  period: number;
}

/** Where a creature is on its route at a moment, and what it is doing. */
export interface RouteState {
  /** Where the creature stands (unit vector). */
  at: Vec3;
  /** A point it faces (unit vector); never equal to `at`. */
  look: Vec3;
  gait: RestGait | MoveGait;
  /** Height above the ground (planet units): perches and flight. */
  height: number;
  /** Distance walked or flown in this leg (planet units): drives the step cycle. */
  travelled: number;
  /** Seconds into the current leg, and the leg's length. */
  legT: number;
  legSeconds: number;
}

/** Walking speed per family, planet units per second (a cat crosses a street in ~2 s). */
export const WALK_SPEED: Record<string, number> = {
  cat: 0.024,
  dog: 0.03,
  fox: 0.028,
  robot: 0.016,
  snail: 0.003,
};
/** How far from home a walker wanders (radians). */
export const ROAM: Record<string, number> = { cat: 0.3, dog: 0.34, fox: 0.36, robot: 0.24, snail: 0.06 };
/** Flying speed of birds and owls, in planet radii per second. */
export const FLY_SPEED = 0.09;

const R = HULL_RADIUS;
const LAT_MIN = 0.1;
const LAT_MAX = 0.93;
/** Corners on the ring around each obstacle. */
const RING = 10;

/**
 * The obstacles of a planet for a walker of body radius `body` (planet units): every object on
 * the ground (but `skip`, the creatures themselves) and every connector, grown by the body and
 * a small gap so the walker's side never touches a wall.
 */
export function routeObstacles(
  nodes: readonly PlanetNode[],
  body: number,
  skip: ReadonlySet<string>,
): Obstacle[] {
  const out: Obstacle[] = [];
  const grow = (body + 0.002) / R;
  for (const n of nodes) {
    if (skip.has(n.id) || !n.family) continue;
    const spec = familySpec(n.family);
    if (!spec || spec.creature) continue;
    const p = readParams(spec, n.params);
    if (n.at && !n.link) {
      out.push({ id: n.id, v: toVec(n.at[0], n.at[1]), r: (spec.footprint(p) * n.scale) / R + grow });
    } else if (n.link && spec.span) {
      const ends = connectorEnds(nodes, n.link);
      if (!ends) continue;
      // A connector is a band: overlapping circles one radius apart cover a band of half
      // width r·cos(30°), so each circle is made 1/0.866 bigger than the band needs.
      const half = (spec.spanWidth ? spec.spanWidth(p) : 0.006) / 2 / R + grow;
      const r = half / 0.866;
      const len = angle(ends.s, ends.e);
      const steps = Math.max(1, Math.ceil(len / r));
      for (let i = 0; i <= steps; i++) out.push({ id: n.id, v: slerp(ends.s, ends.e, i / steps), r });
    }
  }
  return out;
}

const free = (v: Vec3, obs: readonly Obstacle[]) => {
  const lat = toLonLat(v)[1];
  if (lat < LAT_MIN || lat > LAT_MAX) return false;
  for (const o of obs) if (angle(v, o.v) < o.r) return false;
  return true;
};

const clear = (a: Vec3, b: Vec3, obs: readonly Obstacle[]) => {
  const w = angle(a, b);
  for (const o of obs) {
    // Far circles cannot touch the arc (a cheap test before the exact one).
    if (angle(a, o.v) > w + o.r && angle(b, o.v) > w + o.r) continue;
    if (arcDistance(o.v, a, b) < o.r) return false;
  }
  return true;
};

/** What a straight walk from `a` to `b` costs on uneven land: at least its angle, `Infinity` through water or up a cliff. */
export type LandCost = (a: Vec3, b: Vec3) => number;

/**
 * The cost of going straight over a planet's ground. A climb costs more the steeper it is, so the
 * cheapest way up a slope is along it in bends; `steepest` (height over distance) is as steep as
 * it may get. Undefined on the plain ball, where every way costs its length.
 */
export function landCost(s: Surface, steepest: number): LandCost | undefined {
  if (!s.rough) return undefined;
  return (a, b) => {
    const way = angle(a, b);
    const steps = Math.max(1, Math.ceil(way / 0.02));
    const run = (way / steps) * R;
    let cost = 0;
    let last = s.height(a);
    for (let i = 1; i <= steps; i++) {
      const v = slerp(a, b, i / steps);
      const h = s.height(v);
      if (s.sea !== null && h < s.sea + 0.001) return Infinity;
      const grade = Math.abs(h - last) / (run || 1);
      if (grade > steepest) return Infinity;
      const g = grade / 0.14;
      cost += (way / steps) * (1 + g * g);
      last = h;
    }
    return cost;
  };
}

/**
 * The shortest clear way from `a` to `b` round the obstacles (A* on a visibility graph), or
 * null when there is none. Only obstacles within `region` radians of `a` or `b` add corners. With
 * `land` the way is the cheapest instead of the shortest (see `landCost`).
 */
export function findPath(
  a: Vec3,
  b: Vec3,
  obs: readonly Obstacle[],
  region = 0.6,
  land?: LandCost,
): Vec3[] | null {
  if (clear(a, b, obs) && (!land || land(a, b) < angle(a, b) * 1.12)) return [a, b];
  const near = obs.filter((o) => angle(o.v, a) < region || angle(o.v, b) < region);
  const pts: Vec3[] = [a, b];
  for (const o of near)
    for (let k = 0; k < RING; k++) {
      // A little outside the circle, so a corner never counts as inside its own obstacle.
      const c = offset(o.v, o.r * 1.09 + 0.0004, ((k + 0.5) / RING) * Math.PI * 2);
      if (free(c, obs)) pts.push(c);
    }
  // On uneven land a way may also bend in open country: the surface cells between the two ends.
  if (land) {
    const reach = angle(a, b) * 0.6 + 0.16;
    const mid = slerp(a, b, 0.5);
    for (let c = 0; c < CELL_COUNT; c++) {
      const v = cellCenter(c);
      if (angle(v, mid) < reach && free(v, obs)) pts.push(v);
    }
  }
  const n = pts.length;
  const g: number[] = Array.from({ length: n }, () => Infinity);
  const from: number[] = Array.from({ length: n }, () => -1);
  const done: boolean[] = Array.from({ length: n }, () => false);
  g[0] = 0;
  // Plain A* with a linear scan for the open node (graphs are a few hundred corners).
  for (;;) {
    let cur = -1;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      if (done[i] || g[i] === Infinity) continue;
      const f = g[i]! + angle(pts[i]!, b);
      if (f < best - 1e-15) {
        best = f;
        cur = i;
      }
    }
    if (cur < 0) return null;
    if (cur === 1) break;
    done[cur] = true;
    for (let j = 0; j < n; j++) {
      if (done[j] || j === cur) continue;
      const way = angle(pts[cur]!, pts[j]!);
      if (land && way > 0.3) continue;
      let d = g[cur]! + way;
      if (d >= g[j]!) continue;
      if (land) {
        d = g[cur]! + land(pts[cur]!, pts[j]!);
        if (d >= g[j]!) continue;
      }
      if (!clear(pts[cur]!, pts[j]!, obs)) continue;
      g[j] = d;
      from[j] = cur;
    }
  }
  const path: Vec3[] = [];
  for (let i = 1; i >= 0; i = from[i]!) path.push(pts[i]!);
  path.reverse();
  // Bends that hardly save a climb only make a road wriggle: take them out.
  for (let i = 1; land && i + 1 < path.length;) {
    const p = path[i - 1]!;
    const q = path[i + 1]!;
    if (clear(p, q, obs) && land(p, q) < 1.05 * (land(p, path[i]!) + land(path[i]!, q))) path.splice(i, 1);
    else i++;
  }
  return path;
}

function moveLeg(gait: MoveGait, path: Vec3[], speed: number, from: number, to: number): RouteLeg {
  const lengths = [0];
  for (let i = 1; i < path.length; i++) lengths.push(lengths[i - 1]! + angle(path[i - 1]!, path[i]!) * R);
  const total = lengths[lengths.length - 1]!;
  return { kind: 'move', gait, path, lengths, total, seconds: Math.max(0.5, total / speed), from, to };
}

/** Input of the route planner: family, home, roaming radius, seed and obstacles. */
export interface WalkInput {
  family: string;
  home: Vec3;
  /** Where the creature faces at home (a point). */
  homeLook: Vec3;
  obstacles: readonly Obstacle[];
  /** Objects to visit (their centres); `prefer` ids go first when in reach. */
  spots: readonly { id: string; v: Vec3 }[];
  prefer?: readonly string[];
  seed: number;
  /** 0.4: uneven land to walk on (see `landCost`). */
  land?: LandCost;
}

/**
 * A walker's loop. When nothing can be reached (a crowded street) the route is one long rest
 * at home, so a creature never walks through anything.
 */
export function walkRoute(w: WalkInput): Route {
  const rng = makeRng(subSeed(w.seed, `route:${w.family}`));
  const speed = WALK_SPEED[w.family] ?? 0.02;
  const roam = ROAM[w.family] ?? 0.25;
  const legs: RouteLeg[] = [];
  const near = w.spots.filter((s) => angle(s.v, w.home) < roam && angle(s.v, w.home) > 1e-6);
  const pref = near.filter((s) => w.prefer?.includes(s.id));
  const rest = rng.shuffle(near.filter((s) => !w.prefer?.includes(s.id)));
  const want = Math.min(3, near.length);
  const order = [...pref, ...rest];
  const stops: { at: Vec3; look: Vec3 }[] = [];
  for (const s of order) {
    if (stops.length >= want) break;
    // Stand in front of it, on the side towards home, just outside its (grown) circle.
    let sr = 0;
    for (const o of w.obstacles) if (o.id === s.id) sr = Math.max(sr, o.r);
    const toHome = headingTo(s.v, w.home);
    for (let k = 0; k < 6; k++) {
      const h = rng.float(-1.2, 1.2);
      const at = offset(s.v, sr * 1.03 + 0.001, toHome + h);
      if (free(at, w.obstacles)) {
        stops.push({ at, look: s.v });
        break;
      }
    }
  }
  let cur = w.home;
  let curLook = w.homeLook;
  const add = (gait: RestGait, seconds: number, at: Vec3, look: Vec3) =>
    legs.push({ kind: 'rest', gait, at, look, seconds, height: 0 });
  add('idle', rng.float(1.5, 3), cur, curLook);
  for (const s of stops) {
    const path = findPath(cur, s.at, w.obstacles, 0.6, w.land);
    if (!path) continue;
    legs.push(moveLeg('walk', path, speed, legs.length, legs.length + 1));
    cur = s.at;
    curLook = s.look;
    add(rng.pick(['sit', 'look', 'idle'] as const), rng.float(2.5, 5.5), cur, curLook);
  }
  if (cur !== w.home) {
    const back = findPath(cur, w.home, w.obstacles, 0.6, w.land);
    if (back) {
      legs.push(moveLeg('walk', back, speed, legs.length, legs.length + 1));
      cur = w.home;
    } else {
      // Should not happen (the way out is the way back); retrace the stops instead.
      legs.splice(1);
      cur = w.home;
    }
  }
  add(w.family === 'robot' ? 'idle' : 'sleep', rng.float(5, 8), w.home, w.homeLook);
  return finish(legs);
}

/** A perch: a point on the ground and the height above it (planet units). */
export interface Perch {
  v: Vec3;
  height: number;
  look: Vec3;
}

/** A flier's loop: perch, fly, perch, … and back to the first perch. */
export function flightRoute(family: string, perches: readonly Perch[], seed: number): Route {
  const rng = makeRng(subSeed(seed, `flight:${family}`));
  const legs: RouteLeg[] = [];
  const first = perches[0]!;
  const order = [first, ...rng.shuffle(perches.slice(1)).slice(0, 3)];
  for (let i = 0; i < order.length; i++) {
    const p = order[i]!;
    legs.push({
      kind: 'rest',
      gait: 'perch',
      at: p.v,
      look: p.look,
      seconds: rng.float(3, 6),
      height: p.height,
    });
    const q = order[(i + 1) % order.length]!;
    if (q === p) continue;
    legs.push(moveLeg('fly', [p.v, q.v], FLY_SPEED, i, (i + 1) % order.length));
  }
  return finish(legs);
}

/** A route that never moves: in a slot, or nowhere to go. Cycles idle, look and sleep. */
export function stayRoute(family: string, at: Vec3, look: Vec3, seed: number): Route {
  const rng = makeRng(subSeed(seed, `stay:${family}`));
  const legs: RouteLeg[] = [];
  for (const gait of ['idle', 'look', 'sleep', 'sit'] as const)
    legs.push({ kind: 'rest', gait, at, look, seconds: rng.float(3, 7), height: 0 });
  return finish(legs);
}

function finish(legs: RouteLeg[]): Route {
  let period = 0;
  for (const l of legs) period += l.seconds;
  return { legs, period };
}

/** Heading (radians, 0 = north) from `a` towards `b`. */
export function headingTo(a: Vec3, b: Vec3): number {
  // Try headings and keep the closest: exact maths only, no atan2 of a tangent frame needed.
  let best = 0;
  let bestD = Infinity;
  for (let k = 0; k < 64; k++) {
    const h = (k / 64) * Math.PI * 2;
    const d = angle(offset(a, 1e-3, h), b);
    if (d < bestD) {
      bestD = d;
      best = h;
    }
  }
  return best;
}

/** Where a route has the creature at time `t` (seconds; any t, the route loops). */
export function routeAt(route: Route, t: number): RouteState {
  let u = route.period > 0 ? t % route.period : 0;
  if (u < 0) u += route.period;
  for (const leg of route.legs) {
    if (u > leg.seconds && leg !== route.legs[route.legs.length - 1]) {
      u -= leg.seconds;
      continue;
    }
    const k = Math.min(1, u / leg.seconds);
    if (leg.kind === 'rest')
      return {
        at: leg.at,
        look: leg.look,
        gait: leg.gait,
        height: leg.height,
        travelled: 0,
        legT: u,
        legSeconds: leg.seconds,
      };
    // Ease in and out, so a creature starts and stops gently.
    const e = k * k * (3 - 2 * k);
    const d = e * leg.total;
    let i = 1;
    while (i < leg.lengths.length - 1 && leg.lengths[i]! < d) i++;
    const a = leg.path[i - 1]!;
    const b = leg.path[i]!;
    const seg = leg.lengths[i]! - leg.lengths[i - 1]!;
    const f = seg > 0 ? (d - leg.lengths[i - 1]!) / seg : 1;
    const at = slerp(a, b, f);
    // Look a little ahead along the path (the end of the segment, or past it at the end).
    const look = angle(at, b) > 1e-5 ? b : offset(at, 1e-3, headingTo(a, b));
    let height = 0;
    if (leg.gait === 'fly') {
      const from = route.legs[leg.from];
      const to = route.legs[leg.to];
      const h0 = from?.kind === 'rest' ? from.height : 0;
      const h1 = to?.kind === 'rest' ? to.height : 0;
      const arc = 0.03 + leg.total * 0.25;
      height = h0 + (h1 - h0) * e + dsin(e * Math.PI) * arc;
    }
    return { at, look, gait: leg.gait, height, travelled: d, legT: u, legSeconds: leg.seconds };
  }
  return { at: [0, 1, 0], look: [0, 0, 1], gait: 'idle', height: 0, travelled: 0, legT: 0, legSeconds: 1 };
}

/** A circle of `count` points `r` radians around `c` (fish homes, flock spots). */
export function ringAround(c: Vec3, r: number, count: number): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i < count; i++) out.push(offset(c, r, (i / count) * Math.PI * 2));
  return out;
}
