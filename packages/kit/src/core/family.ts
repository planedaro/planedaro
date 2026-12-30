/**
 * Family trees (0.4): which planets of a galaxy were crossed from which, and a galaxy laid out by
 * generation. Three.js-free and exact, like the rest of the recipes.
 *
 * A crossed planet carries its parents' names and, since 0.4, their catalogue numbers (see
 * `PlanetRecipe.parentIds`). The numbers find a parent for certain; for a planet crossed before
 * them a name is enough when exactly one other planet has it.
 */
import { catalogNumber } from './derive';
import { mixGalaxy, validateGalaxy, type GalaxyRecipe, type MixGalaxyInput } from './galaxy';
import type { PlanetRecipe } from './recipe';

/** One line of a family tree: places of the child and the parent in the list of planets. */
export interface FamilyLink {
  child: number;
  parent: number;
}

/**
 * A planet's catalogue number as its children keep it (without the prefix, which a site may
 * choose), or an empty text before its birth: until then the number still changes.
 */
export function parentId(r: PlanetRecipe): string {
  return r.born ? catalogNumber(r).split(' · ')[1]! : '';
}

/**
 * Who comes from whom among these planets: up to two links per crossed planet, for the parents
 * that are in the list. Never a planet with itself, never a circle.
 */
export function familyLinks(planets: readonly PlanetRecipe[]): FamilyLink[] {
  const byId = new Map<string, number>();
  const byName = new Map<string, number[]>();
  // Only a galaxy with crossed planets pays for the catalogue numbers.
  if (!planets.some((p) => p.parents)) return [];
  planets.forEach((p, i) => {
    const id = parentId(p);
    if (id && !byId.has(id)) byId.set(id, i);
    if (p.name) byName.set(p.name, [...(byName.get(p.name) ?? []), i]);
  });
  const parentsOf = new Map<number, number[]>();
  /** Whether `who` descends from `from` by the links so far. */
  const descends = (who: number, from: number): boolean =>
    who === from || (parentsOf.get(who) ?? []).some((p) => descends(p, from));
  const links: FamilyLink[] = [];
  planets.forEach((p, child) => {
    p.parents?.forEach((name, k) => {
      const id = p.parentIds?.[k];
      const named = (byName.get(name) ?? []).filter((i) => i !== child);
      const parent = id ? byId.get(id) : named.length === 1 ? named[0] : undefined;
      if (parent === undefined || descends(parent, child)) return;
      const have = parentsOf.get(child) ?? [];
      if (have.includes(parent)) return;
      parentsOf.set(child, [...have, parent]);
      links.push({ child, parent });
    });
  });
  return links;
}

/** Room between neighbours on a family tree's ring, in galaxy units (a planet is 0.8 across). */
const ROOM = 1.7;
/** Distance between two generations. */
const STEP = 3.4;
/** Where the first generation circles. */
const FIRST = 5;
/** A tree is laid out as if at least this many planets shared a ring: partners stay close. */
const LEAST = 7;

/**
 * A galaxy laid out as a family tree: each generation on a ring of its own (the oldest closest to
 * the centre), children outside and between their parents, planets without family on the last ring.
 * All rings turn at the same speed, so the tree keeps its shape while it circles. Centre and dust
 * come from the seed as in `mixGalaxy()`.
 */
export function mixFamily(input: Omit<MixGalaxyInput, 'speed'>): GalaxyRecipe {
  const g = mixGalaxy({ ...input, speed: 'free' });
  const n = g.orbits.length;
  const links = familyLinks(g.orbits.map((o) => o.planet));
  const parents: number[][] = Array.from({ length: n }, () => []);
  const children: number[][] = Array.from({ length: n }, () => []);
  for (const l of links) {
    parents[l.child]!.push(l.parent);
    children[l.parent]!.push(l.child);
  }

  // Generations: one more than the older parent's. A partner from outside stands beside the other.
  const gen = Array.from({ length: n }, (): number => -1);
  const generation = (i: number): number => {
    if (gen[i]! < 0) gen[i] = parents[i]!.length ? 1 + Math.max(...parents[i]!.map(generation)) : 0;
    return gen[i]!;
  };
  for (let i = 0; i < n; i++) generation(i);
  for (let i = 0; i < n; i++)
    if (!parents[i]!.length && children[i]!.length)
      gen[i] = Math.min(...children[i]!.map((c) => gen[c]!)) - 1;
  const last = Math.max(0, ...gen);

  // Families: planets joined by any line are laid out together, side by side with the others.
  const family = Array.from({ length: n }, (): number => -1);
  const families: number[][] = [];
  for (let i = 0; i < n; i++) {
    if (family[i]! >= 0 || (!parents[i]!.length && !children[i]!.length)) continue;
    const group: number[] = [];
    const todo = [i];
    family[i] = families.length;
    while (todo.length) {
      const k = todo.pop()!;
      group.push(k);
      for (const o of [...parents[k]!, ...children[k]!])
        if (family[o]! < 0) {
          family[o] = families.length;
          todo.push(o);
        }
    }
    families.push(group.sort((a, b) => a - b));
  }
  const loners = g.orbits.map((_, i) => i).filter((i) => family[i]! < 0);

  /** Place along the ring, in neighbours' widths. */
  const x = Array.from({ length: n }, (): number => 0);
  const mean = (list: readonly number[]) => list.reduce((s, i) => s + x[i]!, 0) / list.length;
  /** Keeps a ring's order but gives every planet its room, without moving the group as a whole. */
  const spread = (row: number[]): void => {
    row.sort((a, b) => x[a]! - x[b]! || a - b);
    const want = mean(row);
    row.forEach((i, k) => {
      if (k) x[i] = Math.max(x[i]!, x[row[k - 1]!]! + 1);
    });
    const off = mean(row) - want;
    for (const i of row) x[i] = x[i]! - off;
  };
  let width = 0;
  for (const group of families) {
    const rows: number[][] = [];
    for (const i of group) (rows[gen[i]!] ??= []).push(i);
    const used = rows.filter((r) => r?.length);
    for (const row of used) row.forEach((i, k) => (x[i] = k));
    // Children between their parents, parents above their children, a few times over.
    for (let pass = 0; pass < 6; pass++) {
      for (const row of used) {
        for (const i of row) if (parents[i]!.length) x[i] = mean(parents[i]!);
        spread(row);
      }
      if (pass === 5) break;
      for (const row of [...used].reverse()) {
        for (const i of row) if (children[i]!.length) x[i] = mean(children[i]!);
        spread(row);
      }
    }
    const least = Math.min(...group.map((i) => x[i]!));
    const most = Math.max(...group.map((i) => x[i]!));
    for (const i of group) x[i] = x[i]! - least + width;
    width += most - least + 1.5;
  }
  const around = Math.max(LEAST, width, loners.length);
  const first = Math.max(FIRST, (around * ROOM) / (Math.PI * 2));
  const rings = last + (families.length && loners.length ? 1 : 0);
  // Very old families still fit inside the galaxy's farthest orbit.
  const step = Math.min(STEP, (88 - first) / Math.max(1, rings));
  const orbits = g.orbits.map((o, i) => {
    const alone = family[i]! < 0;
    const turn = alone ? loners.indexOf(i) / loners.length : x[i]! / around;
    return {
      ...o,
      r: first + (alone ? rings : gen[i]!) * step,
      phase: turn - Math.floor(turn),
      tilt: 0,
      dir: 1 as const,
      speed: 0.12,
    };
  });
  return validateGalaxy({ ...g, family: true, orbits }).galaxy;
}
