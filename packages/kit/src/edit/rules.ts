/**
 * Placement rules shared by the editor (and testable on their own): footprints, collisions,
 * cell capacity, slot fit, connector paths and the triangle budget. Pure data, exact maths.
 */
import { cellAt, cellOf, cellRings, ringsFor } from '../core/cells';
import { LIMITS, type PlanetNode, type PlanetPath } from '../core/recipe';
import { pathTriangles } from '../mixer/paths';
import { ORBIT_MOTION } from '../core/catalog';
import { angle, toVec, type Vec3 } from '../core/sphere';
import {
  availableFamilies,
  familySpec,
  fitsSlot,
  readParams,
  type FamilySpec,
  type SlotSpec,
} from '../mixer/families';
import { familiesForSlot } from '../mixer/slot-table';
import { GAP, HULL_COST, HULL_RADIUS, TRIANGLE_BUDGET, connectorEnds, pipeBlockedBy } from '../mixer/mix';

/** Footprint radius of a node at its scale (planet units); 0 for connectors and unknown families. */
export function footprintOf(n: PlanetNode): number {
  const spec = n.family ? familySpec(n.family) : undefined;
  if (!spec || spec.span) return 0;
  const swing = n.motion.includes('orbit') ? ORBIT_MOTION.radius : 0;
  return (spec.footprint(readParams(spec, n.params)) + swing) * n.scale;
}

/**
 * Whether node `n` fits `slot` at its scale and motion: a small object whose reach, foot, height
 * and rail all fit (`fitsSlot`). The editor and the validator both ask this.
 */
export function fitsSlotNode(n: PlanetNode, slot: SlotSpec): boolean {
  const spec = n.family ? familySpec(n.family) : undefined;
  if (!spec?.small) return false;
  const swing = n.motion.includes('orbit') ? ORBIT_MOTION.radius : 0;
  return fitsSlot(spec, readParams(spec, n.params), n.scale, slot, swing, n.rot);
}

/** Upper bound of the triangles a node costs (see `FamilySpec.cost`). */
export function costOf(n: PlanetNode): number {
  const spec = n.family ? familySpec(n.family) : undefined;
  return spec ? spec.cost(readParams(spec, n.params)) : 0;
}

/** Triangle bound of a whole node list, hull included. */
export function totalCost(nodes: readonly PlanetNode[]): number {
  let t = HULL_COST;
  for (const n of nodes) t += costOf(n);
  return t;
}

/** True when the nodes (and the paths, K12c) stay within the planet's triangle budget. */
export const withinBudget = (nodes: readonly PlanetNode[], paths: readonly PlanetPath[] = []) =>
  totalCost(nodes) + (paths.length ? pathTriangles(nodes, paths) : 0) <= TRIANGLE_BUDGET;

/** Slot specs of a node (empty when its family has none). */
export function slotsOf(n: PlanetNode): SlotSpec[] {
  const spec = n.family ? familySpec(n.family) : undefined;
  return spec?.slots ? spec.slots(readParams(spec, n.params)) : [];
}

/**
 * K13: families that would fit on this object now: small ones that go into a slot with room left.
 * Empty for an object without slots, a full one, or one that already stands at the top of a stack.
 */
export function familiesOn(nodes: readonly PlanetNode[], id: string): string[] {
  const n = nodes.find((x) => x.id === id);
  if (!n || depthOf(nodes, id) + 1 > LIMITS.stackDepth) return [];
  const out = new Set<string>();
  for (const s of slotsOf(n))
    if ((n.slots[s.name] ?? []).length < s.capacity) for (const f of familiesForSlot(s)) out.add(f);
  return availableFamilies().filter((f) => out.has(f));
}

/** Family spec of a node, or undefined for a sketch or an unknown family. */
export function specOf(n: PlanetNode): FamilySpec | undefined {
  return n.family ? familySpec(n.family) : undefined;
}

/** Roots standing on the surface (not in a slot, not a connector). */
export const isStanding = (n: PlanetNode) => n.at !== undefined && !n.link;

/**
 * Surface objects whose footprint would overlap a footprint of radius `r` at `v` (planet
 * units, `GAP` of clear ground included). Looks only at the cells around `v`.
 */
export function overlaps(
  nodes: readonly PlanetNode[],
  v: Vec3,
  r: number,
  ignore: ReadonlySet<string> = new Set(),
): PlanetNode[] {
  let rMax = 0;
  const standing = nodes.filter((n) => isStanding(n) && !ignore.has(n.id));
  for (const n of standing) rMax = Math.max(rMax, footprintOf(n));
  const near = new Set(cellRings(cellOf(v), ringsFor((r + rMax + GAP) / HULL_RADIUS)));
  const out: PlanetNode[] = [];
  for (const n of standing) {
    if (!near.has(cellAt(n.at!))) continue;
    if (angle(v, toVec(n.at![0], n.at![1])) * HULL_RADIUS < r + footprintOf(n) + GAP) out.push(n);
  }
  return out;
}

/** Objects already standing in the cell of `at` (ignoring the ids given). */
export function cellCount(
  nodes: readonly PlanetNode[],
  at: readonly [number, number],
  ignore: ReadonlySet<string> = new Set(),
): number {
  const c = cellAt(at);
  let k = 0;
  for (const n of nodes) if (isStanding(n) && !ignore.has(n.id) && cellAt(n.at!) === c) k++;
  return k;
}

/** Ids of a node and everything in its slots, deepest last. */
export function subtree(nodes: readonly PlanetNode[], id: string): string[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const out: string[] = [];
  const walk = (x: string) => {
    const n = byId.get(x);
    if (!n || out.includes(x)) return;
    out.push(x);
    for (const k of Object.keys(n.slots)) for (const c of n.slots[k] ?? []) walk(c);
  };
  walk(id);
  return out;
}

/** The node whose slot holds `id`, with the slot name. */
export function parentOf(
  nodes: readonly PlanetNode[],
  id: string,
): { parent: PlanetNode; slot: string } | null {
  for (const n of nodes)
    for (const k of Object.keys(n.slots)) if ((n.slots[k] ?? []).includes(id)) return { parent: n, slot: k };
  return null;
}

/** Slot levels above a node (0 for a surface object). */
export function depthOf(nodes: readonly PlanetNode[], id: string): number {
  let d = 0;
  for (let p = parentOf(nodes, id); p; p = parentOf(nodes, p.parent.id)) d++;
  return d;
}

/** Levels below a node (0 when nothing sits in its slots). */
export function heightOf(nodes: readonly PlanetNode[], id: string): number {
  const n = nodes.find((x) => x.id === id);
  if (!n) return 0;
  let h = 0;
  for (const k of Object.keys(n.slots))
    for (const c of n.slots[k] ?? []) h = Math.max(h, 1 + heightOf(nodes, c));
  return h;
}

/** The surface object a node finally stands on (itself for a surface object). */
export function rootOf(nodes: readonly PlanetNode[], id: string): string {
  let cur = id;
  for (let p = parentOf(nodes, cur); p; p = parentOf(nodes, cur)) cur = p.parent.id;
  return cur;
}

/** Why a connector between two ends cannot be laid, or null when it can. */
/**
 * Half the width a connector keeps clear on the ground (a pipe's radius, half a bridge deck);
 * 0 for anything that is not a connector.
 */
export function connectorWidth(n: PlanetNode): number {
  const spec = n.family ? familySpec(n.family) : undefined;
  return spec?.span && spec.spanWidth ? spec.spanWidth(readParams(spec, n.params)) : 0;
}

/** What is wrong with a connector (pipe, fence, bridge) between two nodes, or null when it is fine. */
export function connectorProblem(
  nodes: readonly PlanetNode[],
  link: readonly [string, string],
  radius: number = connectorWidth({ family: 'pipe', params: {} } as unknown as PlanetNode),
): 'pipe-too-long' | 'pipe-blocked' | null {
  const ends = connectorEnds(nodes, link);
  if (!ends) return 'pipe-too-long';
  const { s, e } = ends;
  for (const n of nodes) {
    if (!isStanding(n) || n.id === link[0] || n.id === link[1]) continue;
    if (pipeBlockedBy(s, e, radius, toVec(n.at![0], n.at![1]), footprintOf(n))) return 'pipe-blocked';
  }
  return null;
}

/** Connectors that end at `id`. */
export const connectorsOf = (nodes: readonly PlanetNode[], id: string) =>
  nodes.filter((n) => n.link && (n.link[0] === id || n.link[1] === id));

export { LIMITS };

/** One rule a recipe breaks: an overlap, a misfit in a slot, a full cell or a bad connector. */
export interface PlacementProblem {
  kind: 'overlap' | 'slot' | 'cell-full' | 'connector';
  id: string;
  /** The other node, for `overlap`. */
  with?: string;
}

/**
 * Every placement rule the editor keeps, checked over a whole recipe. The validator cannot do
 * this (it knows no family shapes), so the builder uses it to skip slot children that do not
 * fit, and the tests use it to prove the editor never breaks a rule.
 */
export function placementProblems(nodes: readonly PlanetNode[]): PlacementProblem[] {
  const out: PlacementProblem[] = [];
  const standing = nodes.filter(isStanding);
  const cells = new Map<number, number>();
  for (let i = 0; i < standing.length; i++) {
    const a = standing[i]!;
    const c = cellAt(a.at!);
    cells.set(c, (cells.get(c) ?? 0) + 1);
    if (cells.get(c)! > LIMITS.cellCap) out.push({ kind: 'cell-full', id: a.id });
    const va = toVec(a.at![0], a.at![1]);
    for (let j = i + 1; j < standing.length; j++) {
      const b = standing[j]!;
      if (angle(va, toVec(b.at![0], b.at![1])) * HULL_RADIUS < footprintOf(a) + footprintOf(b) + GAP)
        out.push({ kind: 'overlap', id: a.id, with: b.id });
    }
  }
  for (const id of misfitSlotChildren(nodes)) out.push({ kind: 'slot', id });
  for (const n of nodes)
    if (n.link && connectorProblem(nodes, n.link, connectorWidth(n)))
      out.push({ kind: 'connector', id: n.id });
  return out;
}

/**
 * Slot children that break a slot rule: unknown slot, over capacity, not a small object, or
 * not fitting the slot (too wide, its foot off the edge, too tall: `fitsSlotNode`). Their own slot children count as misfits too (they go with them).
 */
export function misfitSlotChildren(nodes: readonly PlanetNode[]): Set<string> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const bad = new Set<string>();
  for (const n of nodes) {
    const specs = slotsOf(n);
    for (const key of Object.keys(n.slots)) {
      const s = specs.find((x) => x.name === key);
      (n.slots[key] ?? []).forEach((id, i) => {
        const child = byId.get(id);
        const fits = s !== undefined && child !== undefined && i < s.capacity && fitsSlotNode(child, s);
        if (!fits) for (const x of subtree(nodes, id)) bad.add(x);
      });
    }
  }
  return bad;
}
