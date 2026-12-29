/**
 * Paths on the surface (K12c): roads, trails and rivers, three.js-free and with exact maths, so
 * the mixer, the editor and the viewer agree on where a path runs in every browser.
 *
 * - `tidyStroke` turns a hand-drawn line (many shaky points under a finger) into a short, smooth
 *   path: it drops jitter, keeps only the points that shape the line, rounds the corners and
 *   spaces the points evenly. The same steps can later clean drawings for K5 (hand drawing).
 * - `resolvePath` gives the points a path really runs through: a tied end starts at the edge of
 *   its object, wherever the object stands now.
 * - `pathCrossings` finds where a road or trail crosses a river (the viewer puts a bridge there).
 * - `pathBlockers` lists the objects a path runs over (the editor warns, the mixer avoids them).
 */
import { AT_STEP, HULL_RADIUS, grid } from './units';
import { familySpec, readParams } from './families';
import { LIMITS, type PlanetNode, type PlanetPath } from '../core/recipe';
import { angle, arcDistance, slerp, toLonLat, toVec, type Vec3 } from '../core/sphere';
import { dhypot } from '../core/dmath';
import type { Surface } from './surface';

/** Longest piece of a path between two drawn points (radians); the viewer cuts longer ones. */
export const PATH_STEP = 0.015;
/** Triangles of one piece of a path: the ribbon and its edge band, two triangles each. */
export const PATH_PIECE_TRIANGLES = 4;
/** Triangles of the small bridge where a road or trail crosses a river. */
export const BRIDGE_TRIANGLES = 72;
/** Triangles of the pond at a river's open end. */
export const POND_TRIANGLES = 48;
/** Distance between two road lamps along a road (radians). */
export const LAMP_EVERY = 0.15;
/** The most road lamps on one planet. */
export const MAX_LAMPS = 20;
/** Triangles of one lamp post (a box). */
export const LAMP_TRIANGLES = 12;

/** Kinds that water flows in (a road or trail crossing one gets a bridge). */
export const WATER_KINDS: readonly string[] = ['river'];

const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3): Vec3 => {
  const l = dhypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Footprint radius of a standing node (planet units), 0 for anything else. */
function footprint(n: PlanetNode): number {
  const spec = n.family ? familySpec(n.family) : undefined;
  return spec ? spec.footprint(readParams(spec, n.params)) * n.scale : 0;
}

/** Total length of a line of unit vectors (radians). */
export function lineLength(pts: readonly Vec3[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += angle(pts[i - 1]!, pts[i]!);
  return len;
}

/** Cuts every piece longer than `step` radians into equal shorter ones (great-circle arcs). */
export function densify(pts: readonly Vec3[], step = PATH_STEP): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    if (i > 0) {
      const a = pts[i - 1]!;
      const k = Math.ceil(angle(a, p) / step);
      for (let j = 1; j < k; j++) out.push(slerp(a, p, j / k));
    }
    out.push(p);
  }
  return out;
}

/** Douglas–Peucker on the sphere: the fewest points that keep the line within `tol` radians. */
function simplify(pts: readonly Vec3[], tol: number): Vec3[] {
  if (pts.length < 3) return [...pts];
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let worst = -1;
    let at = -1;
    for (let i = s + 1; i < e; i++) {
      const d = arcDistance(pts[i]!, pts[s]!, pts[e]!);
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (at > 0 && worst > tol) {
      keep[at] = 1;
      stack.push([s, at], [at, e]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Chaikin corner cutting on the sphere (ends stay where they are). */
function chaikin(pts: readonly Vec3[], rounds: number): Vec3[] {
  let line = [...pts];
  for (let r = 0; r < rounds && line.length > 2; r++) {
    const next: Vec3[] = [line[0]!];
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i]!;
      const b = line[i + 1]!;
      if (i > 0) next.push(slerp(a, b, 0.25));
      if (i + 2 < line.length) next.push(slerp(a, b, 0.75));
    }
    next.push(line[line.length - 1]!);
    line = next;
  }
  return line;
}

/** Points every `spacing` radians along the line, its two ends included. */
function resample(pts: readonly Vec3[], spacing: number): Vec3[] {
  const total = lineLength(pts);
  if (total < 1e-9) return [pts[0]!];
  const n = Math.max(1, Math.round(total / spacing));
  const out: Vec3[] = [pts[0]!];
  let seg = 1;
  let walked = 0;
  for (let k = 1; k < n; k++) {
    const want = (total * k) / n;
    while (seg < pts.length) {
      const piece = angle(pts[seg - 1]!, pts[seg]!);
      if (walked + piece >= want) {
        out.push(slerp(pts[seg - 1]!, pts[seg]!, piece > 1e-12 ? (want - walked) / piece : 0));
        break;
      }
      walked += piece;
      seg++;
    }
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

/** Recipe position on the grid the validator stores. */
function onGrid(v: Vec3): [number, number] {
  const [lon, lat] = toLonLat(v);
  const g = grid(lon, AT_STEP);
  return [g >= 1 ? 0 : g, grid(lat, AT_STEP)];
}

/** Options of `tidyStroke()`. */
export interface TidyOptions {
  /** Points closer than this to the last kept one are jitter (radians, default 0.006). */
  jitter?: number;
  /** How far the simplified line may stray from the drawn one (radians, default 0.004). */
  tolerance?: number;
  /** Rounds of corner rounding (default 2). */
  smooth?: number;
  /** Distance between the points of the result (radians, default 0.03). */
  spacing?: number;
}

/**
 * A hand-drawn line → a tidy path: at most `LIMITS.pointsPerPath` evenly spaced points on the
 * recipe grid, or an empty list when the line is too short to be a path (a tap). Same input,
 * same output in every browser.
 */
export function tidyStroke(
  raw: readonly (readonly [number, number])[],
  opts: TidyOptions = {},
): [number, number][] {
  const jitter = opts.jitter ?? 0.006;
  const vs: Vec3[] = [];
  for (const p of raw) {
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    const v = toVec(((p[0] % 1) + 1) % 1, Math.min(1, Math.max(0, p[1])));
    const last = vs[vs.length - 1];
    if (!last || angle(last, v) >= jitter) vs.push(v);
  }
  // The last point under the finger counts, even when it is close to the one before.
  const end = raw.length ? raw[raw.length - 1]! : null;
  if (end && vs.length > 1 && Number.isFinite(end[0]) && Number.isFinite(end[1]))
    vs[vs.length - 1] = toVec(((end[0] % 1) + 1) % 1, Math.min(1, Math.max(0, end[1])));
  if (vs.length < 2 || lineLength(vs) < 0.02) return [];
  return shapeLine(simplify(vs, opts.tolerance ?? 0.004), opts.smooth ?? 2, opts.spacing ?? 0.03);
}

/**
 * A line of unit vectors → path points: corners rounded `smooth` times, points about `spacing`
 * radians apart (wider when the line would need more than `LIMITS.pointsPerPath`), on the
 * recipe grid. Empty when fewer than two points remain.
 */
export function shapeLine(line: readonly Vec3[], smooth: number, spacing: number): [number, number][] {
  if (line.length < 2) return [];
  const shaped = chaikin(line, smooth);
  const len = lineLength(shaped);
  const step = Math.max(spacing, len / (LIMITS.pointsPerPath - 1));
  const out: [number, number][] = [];
  for (const v of resample(shaped, step)) {
    const at = onGrid(v);
    const last = out[out.length - 1];
    if (!last || last[0] !== at[0] || last[1] !== at[1]) out.push(at);
  }
  return out.length >= 2 ? out.slice(0, LIMITS.pointsPerPath) : [];
}

/**
 * Where a path runs, as unit vectors: its stored points, with a tied end moved to the edge of
 * its object (the side facing the rest of the path), so the path follows a moved object. Points
 * of the path that lie under the tied object (a line drawn from its middle) are left out.
 */
export function resolvePath(nodes: readonly PlanetNode[], path: PlanetPath): Vec3[] {
  const pts = path.pts.map(([lon, lat]) => toVec(lon, lat));
  if (!path.ends || pts.length < 2) return pts;
  /** `line` starts at the tied end. */
  const tie = (id: string | null, line: Vec3[]): Vec3[] => {
    const n = id ? nodes.find((x) => x.id === id) : undefined;
    if (!n?.at || n.link) return line;
    const v = toVec(n.at[0], n.at[1]);
    // The end starts just inside the object's edge (the object covers the seam).
    const edge = (footprint(n) * 0.85) / HULL_RADIUS;
    // (a point hardly past the edge would leave a sliver of a segment: it goes too)
    const out = line.findIndex((p, i) => i > 0 && angle(v, p) > edge + 0.002);
    // Every point is under the object: nothing to cut, the end moves as near the edge as it can.
    const next = out < 0 ? 1 : out;
    const w = angle(v, line[next]!);
    return [w < 1e-9 ? v : slerp(v, line[next]!, Math.min(1, edge / w)), ...line.slice(next)];
  };
  const fromStart = tie(path.ends[0], pts);
  return tie(path.ends[1], fromStart.reverse()).reverse();
}

/** The standing objects whose ground a line of width `width` runs over (ids, in recipe order). */
export function pathBlockers(
  nodes: readonly PlanetNode[],
  pts: readonly Vec3[],
  width: number,
  ignore: ReadonlySet<string> = new Set(),
): string[] {
  const out: string[] = [];
  for (const n of nodes) {
    if (!n.at || n.link || ignore.has(n.id)) continue;
    const r = footprint(n);
    if (r <= 0) continue;
    const v = toVec(n.at[0], n.at[1]);
    for (let i = 1; i < pts.length; i++) {
      if (arcDistance(v, pts[i - 1]!, pts[i]!) * HULL_RADIUS < r + width / 2) {
        out.push(n.id);
        break;
      }
    }
  }
  return out;
}

/** Where two arcs cross (unit vector), or null. */
export function arcCrossing(a: Vec3, b: Vec3, c: Vec3, d: Vec3): Vec3 | null {
  const n1 = cross(a, b);
  const n2 = cross(c, d);
  const l = cross(n1, n2);
  const len = dhypot(l[0], l[1], l[2]);
  if (len < 1e-12) return null;
  for (const s of [1, -1]) {
    const p: Vec3 = [(l[0] / len) * s, (l[1] / len) * s, (l[2] / len) * s];
    // p is on both great circles; it must lie between the ends of both arcs.
    const within = (x: Vec3, y: Vec3) => {
      const w = angle(x, y);
      return angle(x, p) <= w + 1e-12 && angle(p, y) <= w + 1e-12;
    };
    if (within(a, b) && within(c, d)) return p;
  }
  return null;
}

/** A place where a road or trail crosses water: where, along which way the road runs, and how wide the water is. */
export interface PathCrossing {
  at: Vec3;
  /** Unit tangent along the road. */
  along: Vec3;
  road: string;
  river: string;
  /** Widths in planet units. */
  roadWidth: number;
  riverWidth: number;
}

/** Every crossing of a road or trail with a river (at most one per pair of pieces). */
export function pathCrossings(nodes: readonly PlanetNode[], paths: readonly PlanetPath[]): PathCrossing[] {
  const lines = new Map(paths.map((p) => [p.id, resolvePath(nodes, p)]));
  const out: PathCrossing[] = [];
  for (const road of paths) {
    if (WATER_KINDS.includes(road.kind)) continue;
    const rl = lines.get(road.id)!;
    for (const river of paths) {
      if (!WATER_KINDS.includes(river.kind)) continue;
      const wl = lines.get(river.id)!;
      for (let i = 1; i < rl.length; i++) {
        for (let j = 1; j < wl.length; j++) {
          const p = arcCrossing(rl[i - 1]!, rl[i]!, wl[j - 1]!, wl[j]!);
          if (!p) continue;
          // Two crossings closer than a bridge's length are one (a road along a bend).
          if (out.some((c) => c.road === road.id && angle(c.at, p) * HULL_RADIUS < river.width * 2.5))
            continue;
          const t = unit([rl[i]![0] - rl[i - 1]![0], rl[i]![1] - rl[i - 1]![1], rl[i]![2] - rl[i - 1]![2]]);
          // Tangent at p: remove the normal part.
          const k = dot(t, p);
          out.push({
            at: p,
            along: unit([t[0] - p[0] * k, t[1] - p[1] * k, t[2] - p[2] * k]),
            road: road.id,
            river: river.id,
            roadWidth: road.width,
            riverWidth: river.width,
          });
        }
      }
    }
  }
  return out;
}

/** Where a river ends in a pond: its last point, unless it is tied to an object or flows into another river (empty for roads). */
export function pondEnds(
  nodes: readonly PlanetNode[],
  paths: readonly PlanetPath[],
  path: PlanetPath,
  surface?: Surface,
): Vec3[] {
  if (!WATER_KINDS.includes(path.kind)) return [];
  const line = resolvePath(nodes, path);
  const out: Vec3[] = [];
  // Only the downstream end (the last point) gets a pond; the first is the spring.
  const v = line[line.length - 1]!;
  if (path.ends?.[1]) return out;
  if (surface?.wet(v)) return out; // flows into the sea
  for (const other of paths) {
    if (other === path || !WATER_KINDS.includes(other.kind)) continue;
    const ol = resolvePath(nodes, other);
    for (let i = 1; i < ol.length; i++)
      if (arcDistance(v, ol[i - 1]!, ol[i]!) * HULL_RADIUS < other.width) return out; // flows into another river
  }
  out.push(v);
  return out;
}

/** Triangles the viewer will draw for these paths (an upper bound; counted against the budget). */
export function pathTriangles(nodes: readonly PlanetNode[], paths: readonly PlanetPath[]): number {
  let t = 0;
  let lamps = 0;
  for (const p of paths) {
    const line = densify(resolvePath(nodes, p));
    t += (line.length - 1) * PATH_PIECE_TRIANGLES;
    t += pondEnds(nodes, paths, p).length * POND_TRIANGLES;
    // Lamps stand every LAMP_EVERY along a road, the first half a step in (one more, to be safe).
    if (p.kind === 'road') lamps += Math.floor(lineLength(line) / LAMP_EVERY + 0.5) + 1;
  }
  t += Math.min(MAX_LAMPS, lamps) * LAMP_TRIANGLES;
  return t + pathCrossings(nodes, paths).length * BRIDGE_TRIANGLES;
}
