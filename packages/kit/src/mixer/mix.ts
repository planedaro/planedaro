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
 *  - dweller (K7): creatures placed on the ground or in slots (`placeDwellers` below),
 *  - action, secret (K7): kept in the recipe; the planet builder plays them (finale, secret).
 */

import { packsIn } from '../core/packs';
import { dsin, dcos } from '../core/dmath';
import {
  ACTIONS,
  CLIMATES,
  DWELLERS,
  MOODS,
  MOON_KINDS,
  ORBIT_MOTION,
  MIXED_RING_STYLES,
  SECRETS,
} from '../core/catalog';
import {
  defaultPlanet,
  type MixCards,
  type Palette,
  type ParamValue,
  type PlanetForm,
  type PlanetNode,
  type PlanetRecipe,
  type Terrain,
} from '../core/recipe';
import { makeRng, subSeed, type Rng } from '../core/rng';
import { cleanName } from '../core/validate';
import { LIMITS, type Moon, type PlanetPath, type Ring } from '../core/recipe';
import { AT_STEP, GAP, HULL_RADIUS, grid } from './units';
import { mixWays, type Ways } from './ways';
import { landMaterial, makeSurface, type Surface } from './surface';
import { pathTriangles, resolvePath } from './paths';
import { cellAt } from '../core/cells';
import { angle, arcDistance, offset, rotTowards, toLonLat, toVec, towards, type Vec3 } from './geo';
import {
  PIPE,
  PIPE_MAX,
  PIPE_MIN,
  familySpec,
  fitsSlot,
  readParams,
  rollParams,
  type FamilySpec,
  type Params,
  type SlotSpec,
} from './families';
import { availableStyles, styleSpec } from './styles';
import {
  availableTopics,
  topicRule,
  type FillItem,
  type FillRule,
  type GroupRule,
  type Zone,
} from './topics';
import { defaultShow, topicShow } from './show';
import { DWELLER_COUNT, actionFor, dwellerFor, secretFor } from './dwellers';

// The basic units live in units.ts (K12c), so modules that mix.ts imports can use them while
// this file loads; they are exported from here as before.
export { AT_STEP, GAP, HULL_RADIUS, grid } from './units';

/**
 * Triangle budget of one planet seen up close (plan, section 10). The mixer adds up each
 * object's `cost` and leaves out objects that would go over it, so no card combination can
 * produce a planet that is too heavy.
 */
export const TRIANGLE_BUDGET = 150_000;
/** What the hull itself costs (a 128 × 64 sphere), reserved before any object. */
export const HULL_COST = 128 * 64 * 2;

/** Input of `mixPlanet()`: seed, cards, palette, name, maker, nodes to keep, rings and moons. */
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
  /**
   * K9: how many rings (0..3) and moons (0..4) to give the planet. Left out = none, so every
   * planet mixed without rings and moons comes out exactly the same. Their look, size and orbits come from the
   * seed; their triangles are reserved before any object is placed.
   */
  rings?: number;
  moons?: number;
  /**
   * K12c: roads and rivers the mixer lays by itself (see `mixWays`). Left out = "none", so every
   * planet mixed without it comes out exactly as before.
   */
  ways?: Ways;
  /**
   * K12c: paths to keep ("mix again" after drawing by hand): every path marked `kept` stays as
   * it is (an end tied to an object that is not kept comes loose). New objects keep off them.
   */
  paths?: readonly PlanetPath[];
  /** 0.4: the body's form and the land (see `rollLand`). Left out = a smooth ball, exactly as before. */
  form?: PlanetForm;
  terrain?: Terrain;
}

/** Result of `mixPlanet()`: the recipe and notes about fallbacks and left-out objects. */
export interface MixResult {
  recipe: PlanetRecipe;
  /** Notes about fallbacks (a card value that is not built yet) and skipped objects. */
  notes: string[];
}

/** Moods the viewer can light in this version. */
export const AVAILABLE_MOODS = [
  'calm-morning',
  'busy-noon',
  'golden-dusk',
  'night-lamp',
  'rainy',
  'festive',
] as const;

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

/** Dry land that is not too steep to build on (the pad under an object levels the rest). */
function goodGround(s: Surface, v: Vec3): boolean {
  if (s.wet(v)) return false;
  const h = s.height(v);
  for (let k = 0; k < 4; k++)
    if (Math.abs(s.height(offset(v, 0.05, (k * Math.PI) / 2)) - h) > 0.03) return false;
  return true;
}

/** Cards → a valid recipe. Same input, same recipe, in every browser; it never goes over the triangle budget. */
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

  // 0.4: the bare land, to choose good ground on it (null on a smooth ball).
  const land = input.terrain
    ? makeSurface({ seed, nodes: [], form: input.form, terrain: input.terrain })
    : null;
  const nodes: PlanetNode[] = [];
  const placed: Placed[] = [];
  let spent = HULL_COST;
  let overBudget = 0;
  const orbit = mixOrbiters(seed, input.rings ?? 0, input.moons ?? 0, input.palette);
  spent += orbit.cost;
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

  // Kept paths (K12c): their ends stay tied only to kept objects; new objects keep off them.
  const keptIds = new Set(keptNodes.filter((k) => k.at && !k.link).map((k) => k.id));
  const keptPaths: PlanetPath[] = (input.paths ?? [])
    .filter((p) => p.kept)
    .slice(0, LIMITS.paths)
    .map((p) => {
      const c = structuredClone(p);
      if (c.ends) {
        const ends = c.ends.map((e) => (e && keptIds.has(e) ? e : null)) as [string | null, string | null];
        if (ends[0] || ends[1]) c.ends = ends;
        else delete c.ends;
      }
      return c;
    });
  const keptLines = keptPaths.map((p) => ({ line: resolvePath(keptNodes, p), half: p.width / 2 }));
  const onKeptPath = (v: Vec3, r: number) =>
    keptLines.some(({ line, half }) => {
      for (let i = 1; i < line.length; i++)
        if (arcDistance(v, line[i - 1]!, line[i]!) * R < r + half + GAP) return true;
      return false;
    });

  // Objects standing in each surface cell (the editor allows at most LIMITS.cellCap).
  const cellCount = new Map<number, number>();
  const countCell = (v: Vec3) => {
    const c = cellAt(toLonLat(v));
    cellCount.set(c, (cellCount.get(c) ?? 0) + 1);
  };
  for (const o of placed) countCell(o.v);
  const fits = (v: Vec3, r: number) => {
    const [, lat] = toLonLat(v);
    if (lat < 0.1 || lat > 0.93) return false;
    for (const o of placed) if (angle(v, o.v) * R < r + o.r + GAP) return false;
    // Small things (chairs, flowers) stand close together; keep the editor's cell rule too.
    if ((cellCount.get(cellAt(toLonLat(v))) ?? 0) >= LIMITS.cellCap) return false;
    if (keptLines.length && onKeptPath(v, r)) return false;
    return true;
  };

  // Composition (K6d): the hero stands at the front centre; a plaza around it holds what the
  // topic is about, and two or three small neighbourhoods ring it at a distance.
  let heroV: Vec3 = FRONT;
  let heroR = 0;
  let heroId: string | null = null;
  let hamletList: Vec3[] | null = null;
  const hamlets = (): Vec3[] => {
    if (hamletList) return hamletList;
    // Left, right and behind the hero (heading 0 points over the pole, away from the viewer):
    // the plaza keeps the side towards the viewer.
    const hr = makeRng(subSeed(seed, 'hamlets'));
    hamletList = [Math.PI * 0.55, -Math.PI * 0.55, 0].map((h) =>
      offset(heroV, hr.float(0.32, 0.4), h + hr.float(-0.25, 0.25)),
    );
    return hamletList;
  };

  /** The object a `near` spot was found next to (for groups that face it). */
  let nearAnchor: Placed | null = null;
  const spot = (zone: Zone, r: number, rng: Rng, near?: readonly string[], water = false): Vec3 | null => {
    nearAnchor = null;
    for (let tries = 0; tries < 80; tries++) {
      let v: Vec3;
      if (zone === 'front') v = offset(FRONT, 0.56 * Math.sqrt(rng.next()), rng.float(0, Math.PI * 2));
      else if (zone === 'plaza')
        // Close around the hero: tables, an audience, the things the topic is about.
        // Mostly on the viewer's side of the hero (heading π is towards the equator), so the
        // small things stand in front of the big ones.
        v = offset(heroV, heroR / R + rng.float(0.02, 0.2), Math.PI + rng.float(-1.4, 1.4));
      else if (zone === 'hamlet') {
        // One of the small neighbourhoods around the hero.
        const c = rng.pick(hamlets());
        v = offset(c, 0.2 * Math.sqrt(rng.next()), rng.float(0, Math.PI * 2));
      } else if (zone === 'back') v = offset(BACK, 0.6 * Math.sqrt(rng.next()), rng.float(0, Math.PI * 2));
      else if (zone === 'near') {
        const anchors = near
          ? placed.filter((o) => near.includes(o.family))
          : placed.filter((o) => o.family === 'house' || o.family === 'tower');
        if (!anchors.length) return null;
        const a = rng.pick(anchors);
        nearAnchor = a;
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
      if (!fits(stored, r)) continue;
      // Real land: the town makes its own shelf, but what stands out in the country looks for
      // dry, fairly level ground, and fish for water. The last tries take any free spot.
      if (land && tries < 60) {
        if (water && land.sea !== null) {
          if (!land.wet(stored)) continue;
        } else if (zone !== 'front' && zone !== 'plaza' && !goodGround(land, stored)) continue;
      }
      return stored;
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
    withMotion(node, p);
    nodes.push(node);
    placed.push({ id: node.id, family, v: toVec(node.at![0], node.at![1]), r, pipes: 0 });
    countCell(placed[placed.length - 1]!.v);
    spent += spec.cost(p);
    return node;
  };

  // Moving nodes are limited per planet (validator); new families only move while there is room.
  const movingCount = () => nodes.filter((n) => n.motion.length).length;
  const withMotion = (node: PlanetNode, p: Params) => {
    const m = autoMotion(node.family!, p);
    if (m && !node.motion.length && movingCount() < LIMITS.movingNodes - SHOW_ROOM) node.motion.push(m);
  };

  /**
   * Plans what goes into the slots of an object (`fill`): params and cost of every child,
   * before the object is placed, so it is only placed when it and its filling fit the budget.
   */
  const planFill = (spec: FamilySpec, params: Params, fill: FillRule | undefined, rng: Rng) => {
    const out: { slot: string; family: string; params: Record<string, ParamValue>; rot: number }[] = [];
    let cost = 0;
    if (!fill || !spec.slots) return { out, cost };
    // `max` counts per piece of furniture ("one teapot per table"), keyed by item.
    const used = new Map<FillItem, number>();
    for (const slot of spec.slots(readParams(spec, params))) {
      const share = fill.share ?? [0.6, 1];
      const want = Math.max(
        1,
        Math.min(slot.capacity, Math.ceil(slot.capacity * rng.float(share[0], share[1]) - 1e-9)),
      );
      const set = rng.pick(fill.sets);
      // Lay the set out in order from one end, repeating it on a longer slot; an item that is
      // used up (max) or does not fit after a few rolls is passed over.
      let placedHere = 0;
      for (let k = 0; placedHere < want && k < want + set.length; k++) {
        const it = set[k % set.length]!;
        if ((used.get(it) ?? 0) >= (it.max ?? Infinity)) continue;
        const cs = familySpec(it.family);
        if (!cs?.small) continue;
        for (let t = 0; t < 8; t++) {
          const cp = rollParams(cs, rng, it.fixed);
          const rp = readParams(cs, cp);
          if (!fitsSlot(cs, rp, 1, slot)) continue;
          out.push({ slot: slot.name, family: it.family, params: cp, rot: grid(rng.next(), 0.01) });
          used.set(it, (used.get(it) ?? 0) + 1);
          cost += cs.cost(rp);
          placedHere++;
          break;
        }
      }
    }
    return { out, cost };
  };

  /** Puts planned children into the slots of `parent`. */
  const fillSlots = (parent: PlanetNode, planned: ReturnType<typeof planFill>['out']) => {
    for (const c of planned) {
      const cs = familySpec(c.family)!;
      const child: PlanetNode = {
        id: newId(),
        family: c.family,
        params: { ...c.params },
        rot: c.rot,
        scale: 1,
        colors: {},
        motion: [],
        slots: {},
      };
      withMotion(child, readParams(cs, c.params));
      nodes.push(child);
      (parent.slots[c.slot] ??= []).push(child.id);
      spent += cs.cost(readParams(cs, c.params));
    }
  };

  // Hero first, exactly at the front centre.
  {
    const rng = makeRng(subSeed(seed, 'hero'));
    const spec = familySpec(rule.hero.family);
    // The hero faces the viewer squarely.
    if (spec) {
      const params = rollParams(spec, rng, rule.hero.fixed);
      const scale = rule.hero.scale ?? 1;
      const r = spec.footprint(readParams(spec, params)) * scale;
      // With kept objects around the front centre, the hero looks for the nearest free spot.
      const v = fits(FRONT, r) ? FRONT : spot('front', r, rng);
      if (v) {
        heroV = v;
        heroR = r;
        const hero = add(spec.id, v, params, rng, 'front', scale, 0);
        heroId = hero.id;
        if (rule.hero.fill) {
          const plan = planFill(spec, params, rule.hero.fill, makeRng(subSeed(seed, 'hero:fill')));
          fillSlots(hero, plan.out);
        }
      } else notes.push('the hero found no free ground');
    }
  }

  // Pipes are placed last but tie the town together, so their share of the budget is kept aside
  // up front; whatever they do not use is handed back before they are laid.
  const pipeRng = makeRng(subSeed(seed, 'pipes'));
  const pipeWant = pipeRng.range(rule.pipes[0], rule.pipes[1]);
  const pipeReserve = pipeWant * PIPE.cost(readParams(PIPE, {}));
  spent += pipeReserve;

  // Dwellers (K7) are placed last, so they find the town built, but their share of the budget
  // is kept aside now. Planets with nobody living on them skip all of this (and stay exactly as
  // they were before K7).
  const life = planDwellers(mix.dweller, mix.climate, seed);
  spent += life.cost;

  // A `near` object that found no room next to what was already placed gets one more chance
  // after every group is down: its anchors may come later in the list (theatre lanterns stand
  // by the tent and by houses, which are placed after them). The second try has its own random
  // stream, so a planet where everything fitted the first time comes out exactly as before.
  const retries: {
    g: GroupRule;
    gi: number;
    i: number;
    spec: FamilySpec;
    params: Params;
    plan: ReturnType<typeof planFill>;
    scale: number;
  }[] = [];
  const skippedBy = new Map<string, number>();

  rule.groups.forEach((g: GroupRule, gi) => {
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
      // The filling is planned with its own random stream, so a fill rule never shifts placement.
      const plan = g.fill
        ? planFill(spec, params, g.fill, makeRng(subSeed(seed, `fill:${gi}:${i}`)))
        : { out: [], cost: 0 };
      if (!affordable(spec.cost(readParams(spec, params)) + plan.cost)) continue;
      // Roll the real scale before looking for ground, so the spot is checked at the size it is built.
      const scale = g.scale ? grid(rng.float(g.scale[0], g.scale[1]), 0.01) : 1;
      const v = spot(g.zone, spec.footprint(readParams(spec, params)) * scale, rng, g.near);
      if (!v) {
        if (g.zone === 'near') retries.push({ g, gi, i, spec, params, plan, scale });
        else skipped++;
        continue;
      }
      const anchor: Placed | null = nearAnchor;
      const facing = g.face && anchor ? grid(rotTowards(v, anchor.v), 0.01) % 1 : undefined;
      const node = add(g.family, v, params, rng, g.zone, scale, facing);
      if (plan.out.length) fillSlots(node, plan.out);
    }
    if (skipped) skippedBy.set(`${gi}`, skipped);
  });

  for (const { g, gi, i, spec, params, plan, scale } of retries) {
    const rng = makeRng(subSeed(seed, `near-again:${gi}:${i}`));
    const v = affordable(spec.cost(readParams(spec, params)) + plan.cost)
      ? spot(g.zone, spec.footprint(readParams(spec, params)) * scale, rng, g.near)
      : null;
    if (!v) {
      skippedBy.set(`${gi}`, (skippedBy.get(`${gi}`) ?? 0) + 1);
      continue;
    }
    // Set by spot(); a plain read would be narrowed to its initial null here.
    const anchor = nearAnchor as Placed | null;
    const facing = g.face && anchor ? grid(rotTowards(v, anchor.v), 0.01) % 1 : undefined;
    const node = add(g.family, v, params, rng, g.zone, scale, facing);
    if (plan.out.length) fillSlots(node, plan.out);
  }
  rule.groups.forEach((g, gi) => {
    const n = skippedBy.get(`${gi}`);
    if (n) notes.push(`${n} × ${g.family} found no free ground`);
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

  // Other connectors (K6d): fences and bridges between the families a topic names. Their
  // share of the budget is kept aside the same way as the pipes'.
  (rule.connectors ?? []).forEach((c, ci) => {
    const spec = familySpec(c.family);
    if (!spec?.span) return;
    const rng = makeRng(subSeed(seed, `connector:${ci}:${c.family}`));
    const want = rng.range(c.count[0], c.count[1]);
    const ends = placed.filter((o) => c.between.includes(o.family));
    const pairs: { a: Placed; b: Placed; s: Vec3; e: Vec3; len: number }[] = [];
    for (let i = 0; i < ends.length; i++)
      for (let j = i + 1; j < ends.length; j++) {
        const a = ends[i]!;
        const b = ends[j]!;
        const s = towards(a.v, b.v, (a.r * 0.8) / R);
        const e = towards(b.v, a.v, (b.r * 0.8) / R);
        const len = angle(s, e) * R;
        if (len < PIPE_MIN || len > PIPE_MAX) continue;
        pairs.push({ a, b, s, e, len });
      }
    pairs.sort((x, y) => x.len - y.len || (x.a.id < y.a.id ? -1 : 1));
    const order = rng.shuffle(pairs.slice(0, 12));
    let made = 0;
    for (const pr of order) {
      if (made >= want) break;
      // At most two connectors at one end (as with pipes; the editor allows four).
      if (pr.a.pipes >= 2 || pr.b.pipes >= 2) continue;
      const params = rollParams(spec, rng);
      const p = readParams(spec, params);
      if (!affordable(spec.cost(p))) break;
      const width = spec.spanWidth ? spec.spanWidth(p) : 0;
      if (placed.some((o) => o !== pr.a && o !== pr.b && pipeBlockedBy(pr.s, pr.e, width, o.v, o.r)))
        continue;
      // Two connectors never share the same pair of ends.
      const key = [pr.a.id, pr.b.id].sort().join('|');
      if (nodes.some((n) => n.link && [...n.link].sort().join('|') === key)) continue;
      nodes.push({
        id: newId(),
        family: c.family,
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
      spent += spec.cost(p);
      made++;
    }
  });

  // Dwellers: in a free slot (a sill, a desk) when they fit and like it, else on the ground near
  // the houses, never on a connector.
  if (life.plan.length) {
    spent -= life.cost;
    const rng = makeRng(subSeed(seed, 'dwellers:place'));
    const onConnector = (v: Vec3, r: number) =>
      nodes.some((n) => {
        if (!n.link) return false;
        const cs = familySpec(n.family ?? '');
        const ends = connectorEnds(nodes, n.link);
        if (!cs || !ends) return false;
        const w = cs.spanWidth ? cs.spanWidth(readParams(cs, n.params)) : 0.006;
        return arcDistance(v, ends.s, ends.e) * R < r + w / 2 + GAP;
      });
    let lost = 0;
    for (const d of life.plan) {
      const spec = familySpec(d.family)!;
      const p = readParams(spec, d.params);
      if (!affordable(spec.cost(p))) {
        lost++;
        continue;
      }
      const r = spec.footprint(p);
      if (spec.small && rng.next() < d.slotShare) {
        const swing = d.motion === 'orbit' ? ORBIT_MOTION.radius : 0;
        const host = freeSlot(nodes, spec, p, swing, rng);
        if (host) {
          // A long creature that fits the seat only turned along it (a cat on a sill) keeps a
          // turn that fits: the nearer of the two along the seat.
          let rot = grid(rng.next(), 0.01);
          if (!fitsSlot(spec, p, 1, host.spec, swing, rot)) rot = rot < 0.5 ? 0.25 : 0.75;
          const child: PlanetNode = {
            id: newId(),
            family: d.family,
            params: { ...d.params },
            rot,
            scale: 1,
            colors: {},
            motion: d.motion ? [d.motion] : [],
            slots: {},
          };
          nodes.push(child);
          (host.node.slots[host.slot] ??= []).push(child.id);
          spent += spec.cost(p);
          continue;
        }
      }
      let v: Vec3 | null = null;
      for (let t = 0; t < 6 && !v; t++) {
        const swims = spec.creature === 'swim' && land !== null && land.sea !== null;
        const c = spot(swims ? 'any' : d.zone, r, rng, undefined, swims);
        if (c && !onConnector(c, r)) v = c;
      }
      if (!v) {
        lost++;
        continue;
      }
      const node = add(d.family, v, d.params, rng, 'any', 1);
      if (d.motion && !node.motion.includes(d.motion)) node.motion.push(d.motion);
    }
    if (lost) notes.push(`${lost} dweller(s) found no room`);
  }

  // Roads and rivers (K12c) last: they find the town built and run round it.
  const paths = [
    ...keptPaths,
    ...mixWays({
      seed,
      ways: input.ways ?? 'none',
      nodes,
      paths: keptPaths,
      hero: heroId,
      surface:
        input.form || input.terrain
          ? makeSurface({ seed, nodes, form: input.form, terrain: input.terrain })
          : undefined,
    }),
  ];
  while (paths.length > keptPaths.length && spent + pathTriangles(nodes, paths) > TRIANGLE_BUDGET) {
    paths.pop();
    overBudget++;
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
      material: (input.terrain ? landMaterial(style.hulls, mix.climate) : style.hulls[mix.climate]) ?? 'rock',
      size: 'mid',
      wear: grid(bodyRng.float(0.3, 0.55), 0.01),
    },
    atmosphere: rule.atmosphere
      ? { glow: rule.atmosphere.glow, clouds: rule.atmosphere.clouds, tint: null }
      : base.atmosphere,
    rings: orbit.rings,
    moons: orbit.moons,
    nodes,
    show: rule.show ? topicShow(nodes, seed, rule.show) : defaultShow(nodes, seed),
  };
  const packs = packsIn(recipe);
  const { form, terrain } = input;
  if (paths.length || packs.length || form || terrain) {
    // Same key order as the validator's (paths, land and packs before extra), so it passes unchanged.
    const { extra, ...rest } = recipe;
    return {
      recipe: {
        ...rest,
        ...(paths.length ? { paths } : {}),
        ...(form ? { form: { ...form } } : {}),
        ...(terrain ? { terrain: { ...terrain } } : {}),
        ...(packs.length ? { packs } : {}),
        extra,
      },
      notes,
    };
  }
  return { recipe, notes };
}

/** Orbit speed factor ~ (1.6 / d)^1.5 (Kepler's third law), with exact operations only. */
function kepler(d: number): number {
  const k = Math.sqrt(1.6 / d);
  return k * k * k;
}

/** Triangles of one ring and one moon (same numbers as planet/orbiters.ts, checked by a test). */
export const RING_TRIANGLES = 256;
/** Triangles one moon costs. */
export const MOON_TRIANGLES = 320;

/**
 * K9: rings and moons from the seed. Each draws from its own sub-seed, so asking for one more
 * moon never changes the rings, and nothing else in the recipe moves.
 */
export function mixOrbiters(
  seed: number,
  ringCount: number,
  moonCount: number,
  palette: Palette,
): { rings: Ring[]; moons: Moon[]; cost: number } {
  const nr = Math.max(0, Math.min(LIMITS.rings, Math.round(ringCount) || 0));
  const nm = Math.max(0, Math.min(LIMITS.moons, Math.round(moonCount) || 0));
  const rings: Ring[] = [];
  const rr = makeRng(subSeed(seed, 'rings'));
  // Rings sit outside the tallest objects (1.35 R and up) and nest without touching.
  let inner = grid(rr.float(1.35, 1.5), 0.01);
  const colors = [palette.accent, ...palette.extra, palette.main];
  for (let i = 0; i < nr; i++) {
    const width = grid(rr.float(0.12, 0.42), 0.01);
    const outer = Math.min(3.6, grid(inner + width, 0.01));
    if (outer - inner < 0.05) break;
    rings.push({
      inner,
      outer,
      tilt: i === 0 ? grid(rr.float(-0.06, 0.06), 0.01) : rings[0]!.tilt,
      style: rr.pick(MIXED_RING_STYLES),
      color: rr.chance(0.6) ? null : rr.pick(colors),
    });
    inner = Math.min(3.5, grid(outer + rr.float(0.04, 0.14), 0.01));
  }
  const moons: Moon[] = [];
  const mr = makeRng(subSeed(seed, 'moons'));
  // Nearest orbit beyond the rings; each next moon further out, slower (Kepler-ish).
  let dist = Math.max(1.6, (rings.at(-1)?.outer ?? 1.3) + 0.25);
  for (let i = 0; i < nm; i++) {
    const d = Math.min(6, grid(dist + mr.float(0, 0.35), 0.01));
    moons.push({
      kind: mr.pick(MOON_KINDS),
      size: grid(mr.float(0.06, 0.16), 0.01),
      dist: d,
      speed: grid((mr.chance(0.12) ? -1 : 1) * mr.float(0.6, 1.6) * kepler(d), 0.01),
    });
    dist = d + 0.45;
  }
  return { rings, moons, cost: rings.length * RING_TRIANGLES + moons.length * MOON_TRIANGLES };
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

/** Moving nodes left free for the poke show (its cues count against `LIMITS.movingNodes`). */
const SHOW_ROOM = 12;

/**
 * Motion a K6d topic gives an object of a K6c family (windmill sails turn, a gramophone record
 * spins, a teapot steams). Clockwork's own houses and clocks keep their K3 rule.
 */
function autoMotion(family: string, p: Params): string | null {
  if (family === 'windmill' || family === 'gramophone') return 'spin';
  if (family === 'pole' && p.kind === 'weather') return 'spin';
  if ((family === 'teapot' || family === 'mug') && p.steam) return 'steam';
  if (family === 'forge') return 'steam';
  if (family === 'boat' && p.kind === 'steamer') return 'steam';
  if (family === 'wagon' && p.kind === 'rail') return 'steam';
  return null;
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

interface DwellerPlan {
  family: string;
  params: Record<string, ParamValue>;
  zone: Zone;
  /** Chance it sits in a free slot (sill, desk) when it is small enough. */
  slotShare: number;
  motion?: string;
}

/**
 * What lives on a planet: which families, how many, with what parameters, and their cost (to
 * keep aside in the budget). Its own random stream, so it never changes anything else.
 */
export function planDwellers(
  dweller: string,
  climate: string,
  seed: number,
): { plan: DwellerPlan[]; cost: number } {
  const plan: DwellerPlan[] = [];
  if (!dweller || dweller === 'nobody' || !(DWELLERS as readonly string[]).includes(dweller))
    return { plan, cost: 0 };
  const rng = makeRng(subSeed(seed, `dwellers:${dweller}`));
  // Fish live in the sea on ocean planets, in bowls everywhere else.
  const family = dweller === 'fish' && climate !== 'ocean' ? 'bowl' : dweller;
  const spec = familySpec(family);
  if (!spec) return { plan, cost: 0 };
  const [lo, hi] = DWELLER_COUNT[family] ?? [1, 1];
  const count = rng.range(lo, hi);
  let cost = 0;
  for (let i = 0; i < count; i++) {
    const params = rollParams(spec, rng);
    cost += spec.cost(readParams(spec, params));
    plan.push({
      family,
      params,
      zone: family === 'fish' ? 'any' : 'near',
      slotShare: family === 'bowl' ? 1 : family === 'cat' ? 0.5 : family === 'snail' ? 0.4 : 0,
      motion: family === 'bowl' ? 'spin' : undefined,
    });
  }
  return { plan, cost };
}

/** A slot with room for one object of family `spec` (parameters `p`), on any built node (or null). */
function freeSlot(
  nodes: PlanetNode[],
  spec: FamilySpec,
  p: Params,
  swing: number,
  rng: Rng,
): { node: PlanetNode; slot: string; spec: SlotSpec } | null {
  const open: { node: PlanetNode; slot: string; spec: SlotSpec }[] = [];
  for (const n of nodes) {
    const host = n.family ? familySpec(n.family) : undefined;
    if (!host?.slots || (!n.at && !Object.values(n.slots).length && n.link)) continue;
    for (const s of host.slots(readParams(host, n.params))) {
      if (!fitsSlot(spec, p, 1, s, swing, 'best')) continue;
      if ((n.slots[s.name]?.length ?? 0) >= s.capacity) continue;
      open.push({ node: n, slot: s.name, spec: s });
    }
  }
  return open.length ? rng.pick(open) : null;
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
/** Name of one mixer card. */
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
    case 'dweller':
      return DWELLERS;
    case 'action':
      return ACTIONS;
    case 'secret':
      return SECRETS;
    default:
      return [];
  }
}

/** The card values the mixer reads: the mix cards and the palette. */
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
  // Draw for every card, locked or not, so locking one never changes what the others get.
  const draws = new Map<CardName, number>(CARDS.map((card) => [card, rng.next()]));
  for (const card of CARDS) {
    const r = draws.get(card)!;
    if (locks.has(card)) continue;
    if (card === 'tempo') mix.tempo = grid(0.25 + r * 0.6, 0.01);
    else if (card === 'topic' || card === 'style' || card === 'climate') {
      const choices = cardChoices(card);
      if (choices.length) mix[card] = choices[Math.floor(r * choices.length)]!;
    }
  }
  // Palette and time of day follow the topic (K6d): a topic with an atmosphere rolls from its
  // own palettes and moods, other topics from the general ones. Same draws as before.
  const air = topicRule(mix.topic).id === mix.topic ? topicRule(mix.topic).atmosphere : undefined;
  if (!locks.has('palette')) {
    const list = air?.palettes ?? PALETTES;
    const pick = list[Math.floor(draws.get('palette')! * list.length)]!;
    palette = { main: pick.main, accent: pick.accent, extra: [] };
  }
  if (!locks.has('mood')) {
    const built = cardChoices('mood');
    const own = (air?.moods ?? []).filter((m) => built.includes(m));
    const list = own.length ? own : built;
    if (list.length) mix.mood = list[Math.floor(draws.get('mood')! * list.length)]!;
  }
  // The living cards (K7) lean towards the topic (see dwellers.ts); same draws as every card.
  const topic = topicRule(mix.topic).id;
  if (!locks.has('dweller')) mix.dweller = dwellerFor(topic, draws.get('dweller')!);
  if (!locks.has('action')) mix.action = actionFor(topic, draws.get('action')!);
  if (!locks.has('secret')) mix.secret = secretFor(draws.get('secret')!);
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
