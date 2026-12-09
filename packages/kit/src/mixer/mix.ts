/**
 * The mixer: cards in, a complete recipe out. Pure data, no three.js, so it runs anywhere
 * (and is easy to test). The same cards and seed always give the same recipe.
 *
 * What each card does in this version:
 *  - topic, style: choose the topic rule and style (only available ones; others fall back),
 *  - palette: main and accent colours, followed by every material role,
 *  - climate: the hull material, through the style,
 *  - mood: light and night, applied by the viewer (see `moodLight` in the planet entry),
 *  - tempo: motion speed, applied by the viewer,
 *  - dweller, action, secret: kept in the recipe, not built yet.
 */

import { dsin, dcos } from '../core/dmath';
import { CLIMATES, MOODS } from '../core/catalog';
import {
  defaultPlanet,
  type MixCards,
  type Palette,
  type PlanetNode,
  type PlanetRecipe,
} from '../core/recipe';
import { makeRng, subSeed, type Rng } from '../core/rng';
import { cleanName, quant } from '../core/validate';
import { angle, arcDistance, offset, toLonLat, toVec, towards, type Vec3 } from './geo';
import { PIPE, PIPE_MAX, PIPE_MIN, familySpec, readParams, rollParams, type Params } from './families';
import { availableStyles, styleSpec } from './styles';
import { availableTopics, topicRule, type Zone } from './topics';
import { defaultShow } from './show';

/** Hull radius in planet units. Every size in the kit is relative to it. */
export const HULL_RADIUS = 0.95;

/**
 * Triangle budget of one planet seen up close (plan, section 10). The mixer adds up each
 * object's `cost` and leaves out objects that would go over it, so no card combination can
 * produce a planet that is too heavy.
 */
export const TRIANGLE_BUDGET = 150_000;
/** What the hull itself costs (a 128 × 64 sphere), reserved before any object. */
export const HULL_COST = 128 * 64 * 2;

export interface MixInput {
  seed: number;
  mix: MixCards;
  palette: Palette;
  name?: string;
  by?: string;
  /**
   * Nodes to keep as they are ("mix again" after editing by hand): every node marked `kept`
   * in this list stays, with whatever sits in its slots and the kept connectors between kept
   * nodes. New objects are placed around them and get ids that do not clash.
   */
  keep?: readonly PlanetNode[];
}

export interface MixResult {
  recipe: PlanetRecipe;
  /** Notes about fallbacks (a card value that is not built yet) and skipped objects. */
  notes: string[];
}

/** Same rounding as the validator, so a mixed recipe passes validation unchanged. */
export const grid = (x: number, step: number) => Math.round(quant(x, step) * 1e6) / 1e6 + 0;
/** Grid of recipe positions (same as the validator's). */
export const AT_STEP = 0.0005;

/** Moods the viewer can light in this version. */
export const AVAILABLE_MOODS = ['calm-morning', 'busy-noon', 'golden-dusk', 'night-lamp'] as const;

/** Hand-picked main + accent pairs for the palette dice. */
export const PALETTES: readonly Pick<Palette, 'main' | 'accent'>[] = [
  { main: '#b5673a', accent: '#c9a24e' },
  { main: '#5f8f7e', accent: '#d4a64a' },
  { main: '#6b6f78', accent: '#c98b3a' },
  { main: '#8a5a2b', accent: '#e0b25c' },
  { main: '#b97a6a', accent: '#f0d29a' },
  { main: '#3b4a6b', accent: '#e8c27a' },
  { main: '#6d7a3f', accent: '#d9a441' },
  { main: '#7a3b32', accent: '#d8b46a' },
];

interface Placed {
  id: string;
  family: string;
  v: Vec3;
  /** Footprint radius in planet units. */
  r: number;
  pipes: number;
}

// The front town sits near the top of the planet, so a viewer slightly above the equator sees
// its buildings from the side (a town at the centre of the view would be seen from straight above).
const FRONT: Vec3 = toVec(0, 0.78);
const BACK: Vec3 = toVec(0.5, 0.45);
/** Clear ground left between two objects' footprints, in planet units. */
export const GAP = 0.006;

export function mixPlanet(input: MixInput): MixResult {
  const notes: string[] = [];
  const seed = input.seed >>> 0;
  const base = defaultPlanet(seed);
  const mix: MixCards = { ...input.mix };
  if (!availableTopics().includes(mix.topic))
    notes.push(`topic "${mix.topic}" is not built yet; using "${topicRule(mix.topic).id}"`);
  if (!availableStyles().includes(mix.style))
    notes.push(`style "${mix.style}" is not built yet; using "${styleSpec(mix.style).id}"`);
  const rule = topicRule(mix.topic);
  const style = styleSpec(mix.style);
  const R = HULL_RADIUS;

  const nodes: PlanetNode[] = [];
  const placed: Placed[] = [];
  let spent = HULL_COST;
  let overBudget = 0;
  const affordable = (cost: number) => {
    if (spent + cost <= TRIANGLE_BUDGET) return true;
    overBudget++;
    return false;
  };
  let next = 1;
  const newId = () => `n${next++}`;

  // Kept nodes go in first, so everything new is placed around them.
  const keptNodes = keptSubset(input.keep ?? []);
  for (const k of keptNodes) {
    const num = /^n(\d+)$/.exec(k.id);
    if (num) next = Math.max(next, Number(num[1]) + 1);
  }
  for (const k of keptNodes) {
    nodes.push(structuredClone(k));
    const spec = k.family ? familySpec(k.family) : undefined;
    if (spec && k.at && !k.link) {
      const r = spec.footprint(readParams(spec, k.params)) * k.scale;
      placed.push({ id: k.id, family: k.family!, v: toVec(k.at[0], k.at[1]), r, pipes: 0 });
    }
    if (spec) spent += spec.cost(readParams(spec, k.params));
  }
  for (const k of keptNodes) {
    if (!k.link) continue;
    for (const end of k.link) {
      const o = placed.find((x) => x.id === end);
      if (o) o.pipes++;
    }
  }

  const fits = (v: Vec3, r: number) => {
    const [, lat] = toLonLat(v);
    if (lat < 0.1 || lat > 0.93) return false;
    for (const o of placed) if (angle(v, o.v) * R < r + o.r + GAP) return false;
    return true;
  };

  const spot = (zone: Zone, r: number, rng: Rng): Vec3 | null => {
    for (let tries = 0; tries < 80; tries++) {
      let v: Vec3;
      if (zone === 'front') v = offset(FRONT, 0.56 * Math.sqrt(rng.next()), rng.float(0, Math.PI * 2));
      else if (zone === 'back') v = offset(BACK, 0.6 * Math.sqrt(rng.next()), rng.float(0, Math.PI * 2));
      else if (zone === 'near') {
        const anchors = placed.filter((o) => o.family === 'house' || o.family === 'tower');
        if (!anchors.length) return null;
        const a = rng.pick(anchors);
        v = offset(a.v, (a.r + r + GAP * 1.5) / R, rng.float(0, Math.PI * 2));
      } else {
        // Uniform on the sphere.
        const y = rng.float(-1, 1);
        const t = rng.float(0, Math.PI * 2);
        const s = Math.sqrt(1 - y * y);
        v = [s * dsin(t), y, s * dcos(t)];
      }
      // Check the position the recipe will store (rounded to its grid), not the raw one:
      // rounding can move an object by up to ~0.0003 and make two neighbours touch.
      const [lon, lat] = toLonLat(v);
      const stored = toVec(grid(lon, AT_STEP), grid(lat, AT_STEP));
      if (fits(stored, r)) return stored;
    }
    return null;
  };

  const add = (
    family: string,
    v: Vec3,
    params: Params,
    rng: Rng,
    zone: Zone,
    scale: number,
    fixedRot?: number,
  ) => {
    const spec = familySpec(family)!;
    const p = readParams(spec, params);
    const r = spec.footprint(p) * scale;
    const [lon, lat] = toLonLat(v);
    // Front town faces the viewer (rot 0 = towards the equator on the front side).
    const rolled = zone === 'front' ? (rng.float(-0.04, 0.04) + 1) % 1 : rng.next();
    const rot = fixedRot ?? rolled;
    const node: PlanetNode = {
      id: newId(),
      family,
      params: { ...params },
      at: [grid(lon, AT_STEP), grid(lat, AT_STEP)],
      rot: grid(rot, 0.01),
      scale,
      colors: {},
      motion: [],
      slots: {},
    };
    if (family === 'house' && (p.chimneys as number) > 0) node.motion.push('steam');
    if (family === 'clock') node.motion.push('spin');
    nodes.push(node);
    placed.push({ id: node.id, family, v: toVec(node.at![0], node.at![1]), r, pipes: 0 });
    spent += spec.cost(p);
  };

  // Hero first, exactly at the front centre.
  {
    const rng = makeRng(subSeed(seed, 'hero'));
    const spec = familySpec(rule.hero.family);
    // The hero faces the viewer squarely.
    if (spec) {
      const params = rollParams(spec, rng, rule.hero.fixed);
      const r = spec.footprint(readParams(spec, params));
      // With kept objects around the front centre, the hero looks for the nearest free spot.
      const v = fits(FRONT, r) ? FRONT : spot('front', r, rng);
      if (v) add(spec.id, v, params, rng, 'front', 1, 0);
      else notes.push('the hero found no free ground');
    }
  }

  // Pipes are placed last but tie the town together, so their share of the budget is kept aside
  // up front; whatever they do not use is handed back before they are laid.
  const pipeRng = makeRng(subSeed(seed, 'pipes'));
  const pipeWant = pipeRng.range(rule.pipes[0], rule.pipes[1]);
  const pipeReserve = pipeWant * PIPE.cost(readParams(PIPE, {}));
  spent += pipeReserve;

  rule.groups.forEach((g, gi) => {
    const spec = familySpec(g.family);
    if (!spec) {
      notes.push(`family "${g.family}" is not built yet; skipped`);
      return;
    }
    const rng = makeRng(subSeed(seed, `group:${gi}:${g.family}`));
    const count = rng.range(g.count[0], g.count[1]);
    let skipped = 0;
    for (let i = 0; i < count; i++) {
      const params = rollParams(spec, rng, g.fixed);
      if (!affordable(spec.cost(readParams(spec, params)))) continue;
      // Roll the real scale before looking for ground, so the spot is checked at the size it is built.
      const scale = g.scale ? grid(rng.float(g.scale[0], g.scale[1]), 0.01) : 1;
      const v = spot(g.zone, spec.footprint(readParams(spec, params)) * scale, rng);
      if (!v) {
        skipped++;
        continue;
      }
      add(g.family, v, params, rng, g.zone, scale);
    }
    if (skipped) notes.push(`${skipped} × ${g.family} found no free ground`);
  });

  // Pipes between nearby buildings, only where the path is clear.
  {
    const rng = pipeRng;
    const want = pipeWant;
    spent -= pipeReserve;
    const buildings = placed.filter((o) => o.family === 'house' || o.family === 'tower');
    const pairs: { a: Placed; b: Placed; s: Vec3; e: Vec3; len: number }[] = [];
    for (let i = 0; i < buildings.length; i++) {
      for (let j = i + 1; j < buildings.length; j++) {
        const a = buildings[i]!;
        const b = buildings[j]!;
        const s = towards(a.v, b.v, (a.r * 0.8) / R);
        const e = towards(b.v, a.v, (b.r * 0.8) / R);
        const len = angle(s, e) * R;
        if (len < PIPE_MIN || len > PIPE_MAX) continue;
        pairs.push({ a, b, s, e, len });
      }
    }
    const linked = new Set(
      keptNodes.filter((k) => k.link).map((k) => [...k.link!].sort((x, y) => (x < y ? -1 : 1)).join('|')),
    );
    for (let i = pairs.length - 1; i >= 0; i--) {
      const key = [pairs[i]!.a.id, pairs[i]!.b.id].sort((x, y) => (x < y ? -1 : 1)).join('|');
      if (linked.has(key)) pairs.splice(i, 1);
    }
    pairs.sort((x, y) => x.len - y.len || (x.a.id < y.a.id ? -1 : 1));
    const order = rng.shuffle(pairs.slice(0, 12));
    let made = 0;
    for (const pr of order) {
      if (made >= want) break;
      if (pr.a.pipes >= 2 || pr.b.pipes >= 2) continue;
      const params = rollParams(PIPE, rng);
      if (!affordable(PIPE.cost(readParams(PIPE, params)))) break;
      const radius = params.radius as number;
      if (placed.some((o) => o !== pr.a && o !== pr.b && pipeBlockedBy(pr.s, pr.e, radius, o.v, o.r)))
        continue;
      nodes.push({
        id: newId(),
        family: 'pipe',
        params,
        link: [pr.a.id, pr.b.id],
        rot: 0,
        scale: 1,
        colors: {},
        motion: [],
        slots: {},
      });
      pr.a.pipes++;
      pr.b.pipes++;
      spent += PIPE.cost(readParams(PIPE, params));
      made++;
    }
  }

  if (overBudget) notes.push(`${overBudget} object(s) left out to stay within ${TRIANGLE_BUDGET} triangles`);

  const bodyRng = makeRng(subSeed(seed, 'body'));
  const recipe: PlanetRecipe = {
    ...base,
    name: cleanName(input.name ?? ''),
    by: cleanName(input.by ?? '', 32),
    mix: { ...mix, tempo: grid(Math.min(1, Math.max(0, mix.tempo)), 0.01) },
    palette: {
      main: input.palette.main,
      accent: input.palette.accent,
      extra: input.palette.extra.slice(0, 4),
    },
    body: {
      material: style.hulls[mix.climate] ?? 'rock',
      size: 'mid',
      wear: grid(bodyRng.float(0.3, 0.55), 0.01),
    },
    nodes,
    show: defaultShow(nodes, seed),
  };
  return { recipe, notes };
}

/**
 * The kept part of a node list: roots marked `kept` with everything in their slots, and kept
 * connectors whose two ends are kept. Input order is preserved.
 */
export function keptSubset(nodes: readonly PlanetNode[]): PlanetNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const take = new Set<string>();
  const childIds = new Set<string>();
  for (const n of nodes)
    for (const k of Object.keys(n.slots)) for (const c of n.slots[k] ?? []) childIds.add(c);
  const addTree = (id: string) => {
    if (take.has(id)) return;
    const n = byId.get(id);
    if (!n) return;
    take.add(id);
    for (const k of Object.keys(n.slots)) for (const c of n.slots[k] ?? []) addTree(c);
  };
  for (const n of nodes) if (n.kept && !n.link && !childIds.has(n.id)) addTree(n.id);
  for (const n of nodes) if (n.kept && n.link && take.has(n.link[0]) && take.has(n.link[1])) take.add(n.id);
  return nodes.filter((n) => take.has(n.id));
}

/** Clear ground a pipe keeps from the objects it passes (planet units). */
export const PIPE_CLEARANCE = 0.004;

/** Whether an object at `v` with footprint `r` stands in the way of a pipe from `s` to `e`. */
export function pipeBlockedBy(s: Vec3, e: Vec3, radius: number, v: Vec3, r: number): boolean {
  return arcDistance(v, s, e) * HULL_RADIUS < r + radius + PIPE_CLEARANCE;
}

/**
 * Where a connector meets its two ends: a little inside each end's footprint, on the line
 * between them. Null when an end is missing or the ends are closer than `PIPE_MIN` or further
 * than `PIPE_MAX` apart (such a pipe is not built; its triangle bound assumes `PIPE_MAX`).
 */
export function connectorEnds(
  nodes: readonly PlanetNode[],
  link: readonly [string, string],
): { s: Vec3; e: Vec3; len: number } | null {
  const end = (id: string) => {
    const n = nodes.find((x) => x.id === id);
    const spec = n?.family ? familySpec(n.family) : undefined;
    if (!n || !n.at || !spec || spec.span) return null;
    return { v: toVec(n.at[0], n.at[1]), r: spec.footprint(readParams(spec, n.params)) * n.scale };
  };
  const a = end(link[0]);
  const b = end(link[1]);
  if (!a || !b) return null;
  const R = HULL_RADIUS;
  const s = towards(a.v, b.v, (a.r * 0.8) / R);
  const e = towards(b.v, a.v, (b.r * 0.8) / R);
  const len = angle(s, e) * R;
  if (len < PIPE_MIN || len > PIPE_MAX) return null;
  return { s, e, len };
}

/** Card names, in the order the mixer shows them. */
export const CARDS = [
  'topic',
  'style',
  'palette',
  'climate',
  'mood',
  'tempo',
  'dweller',
  'action',
  'secret',
] as const;
export type CardName = (typeof CARDS)[number];

/** Values a card can roll to in this version (empty = the card is not built yet). */
export function cardChoices(card: CardName): readonly string[] {
  switch (card) {
    case 'topic':
      return availableTopics();
    case 'style':
      return availableStyles();
    case 'climate':
      return CLIMATES;
    case 'mood':
      return AVAILABLE_MOODS.filter((m) => (MOODS as readonly string[]).includes(m));
    default:
      return [];
  }
}

export interface Cards {
  mix: MixCards;
  palette: Palette;
}

/**
 * "Mix again": rolls every card that is not locked and can roll, from a seed. Cards that are
 * not built yet keep their value.
 */
export function rollCards(current: Cards, locks: ReadonlySet<CardName>, seed: number): Cards {
  const rng = makeRng(subSeed(seed, 'cards'));
  const mix: MixCards = { ...current.mix };
  let palette: Palette = { ...current.palette, extra: [...current.palette.extra] };
  for (const card of CARDS) {
    // Draw for every card, locked or not, so locking one never changes what the others get.
    const r = rng.next();
    if (locks.has(card)) continue;
    if (card === 'tempo') mix.tempo = grid(0.25 + r * 0.6, 0.01);
    else if (card === 'palette') {
      const pick = PALETTES[Math.floor(r * PALETTES.length)]!;
      palette = { main: pick.main, accent: pick.accent, extra: [] };
    } else if (card === 'topic' || card === 'style' || card === 'climate' || card === 'mood') {
      const choices = cardChoices(card);
      if (choices.length) mix[card] = choices[Math.floor(r * choices.length)]!;
    }
  }
  return { mix, palette };
}

/** Seed of the sample planet "Buhar Dairesi" (steam room). */
export const EXAMPLE_SEED = 1209;

/** The sample planet: a steam-and-copper clockwork town on a copper hull, at dusk. */
export function examplePlanet(): PlanetRecipe {
  return mixPlanet({
    seed: EXAMPLE_SEED,
    name: 'Buhar Dairesi',
    mix: {
      topic: 'clockwork',
      style: 'steam-copper',
      dweller: 'nobody',
      action: 'mends',
      mood: 'golden-dusk',
      climate: 'stone',
      secret: 'none',
      tempo: 0.5,
    },
    palette: { main: '#b5673a', accent: '#c9a24e', extra: [] },
  }).recipe;
}
