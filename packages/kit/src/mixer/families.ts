/**
 * Parameter schemas of the object families, without geometry. The mixer uses them to roll
 * seeded parameters and to know how much ground an object needs; the three.js builders in
 * `families/` read the same schema, so a value can never be out of range when it is built.
 *
 * Values are rounded to the validator's grid (0.001), so a mixed recipe passes
 * `validatePlanet()` unchanged.
 */

import { dhypot } from '../core/dmath';
import type { ParamValue } from '../core/recipe';
import type { Rng } from '../core/rng';

export type ParamSpec =
  | { key: string; kind: 'int'; min: number; max: number }
  | { key: string; kind: 'float'; min: number; max: number }
  | { key: string; kind: 'choice'; options: readonly string[] }
  | { key: string; kind: 'bool'; p: number };

/**
 * Triangles one marker turns into when the planet is built: a rivet is a 20-face icosahedron, a
 * light a bulb and its halo, a steam vent four puffs. Family costs below include their markers.
 */
export const MARKER_COST = { rivet: 20, light: 162, steam: 320 } as const;

export interface FamilySpec {
  id: string;
  params: readonly ParamSpec[];
  /**
   * Radius of the ground the object covers, in planet units (hull radius 0.95): every part,
   * eaves and arms included, stays inside it (tested), so objects placed apart never touch.
   */
  footprint(p: Params): number;
  /**
   * Upper bound of the triangles the object costs once built, including its rivets, lights and
   * steam. The mixer adds these up to keep a planet inside its triangle budget; a test checks
   * that real objects never cost more than this.
   */
  cost(p: Params): number;
  /**
   * A connector (pipes): built in planet space between the two nodes in `node.link` instead of
   * standing at one point. Its path follows its ends when they move.
   */
  span?: boolean;
  /** Places on the object where other objects can sit (see `SlotSpec`). */
  slots?: (p: Params) => SlotSpec[];
  /** Small enough to sit in a slot. Only these may be put into slots. */
  small?: boolean;
}

/**
 * A place on an object where small objects sit: a roof ridge, a sill, the top of a crate.
 * Positions are in the object's local space before scaling (y up, front +z).
 */
export interface SlotSpec {
  name: string;
  /** Where the first object sits, and the step to the next one (a row along a sill). */
  at: [number, number, number];
  step?: [number, number, number];
  /** Turn around y (radians) of the objects in this slot, so they face out. */
  turn?: number;
  /** How many objects fit. */
  capacity: number;
  /** Largest footprint (radius, before scaling) an object may have to fit. */
  maxFootprint: number;
}

/** Typed parameter values after reading. */
export type Params = Record<string, number | string | boolean>;

const q = (x: number) => Math.round(x * 1000) / 1000 + 0;

/** Seeded parameters for a family, optionally with some values fixed. */
export function rollParams(spec: FamilySpec, rng: Rng, fixed: Params = {}): Record<string, ParamValue> {
  const out: Record<string, ParamValue> = {};
  for (const p of spec.params) {
    // Draw every value even when fixed, so fixing one never shifts the others.
    let v: ParamValue;
    if (p.kind === 'int') v = rng.range(p.min, p.max);
    else if (p.kind === 'float') v = q(rng.float(p.min, p.max));
    else if (p.kind === 'choice') v = rng.pick(p.options);
    else v = rng.chance(p.p);
    out[p.key] = fixed[p.key] ?? v;
  }
  return out;
}

/** Reads untrusted parameters: every key present, every value in range. */
export function readParams(spec: FamilySpec, raw: Record<string, ParamValue>): Params {
  const out: Params = {};
  for (const p of spec.params) {
    const v = raw[p.key];
    if (p.kind === 'int') {
      const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : p.min;
      out[p.key] = Math.min(p.max, Math.max(p.min, n));
    } else if (p.kind === 'float') {
      const n = typeof v === 'number' && Number.isFinite(v) ? v : (p.min + p.max) / 2;
      out[p.key] = Math.min(p.max, Math.max(p.min, n));
    } else if (p.kind === 'choice') {
      out[p.key] = typeof v === 'string' && p.options.includes(v) ? v : p.options[0]!;
    } else out[p.key] = typeof v === 'boolean' ? v : false;
  }
  return out;
}

const n = (p: Params, k: string) => p[k] as number;

/** Local position of the `i`-th object in a slot. */
export function slotPosition(slot: SlotSpec, i: number): [number, number, number] {
  const st = slot.step ?? [0, 0, 0];
  return [slot.at[0] + st[0] * i, slot.at[1] + st[1] * i, slot.at[2] + st[2] * i];
}

export const HOUSE: FamilySpec = {
  id: 'house',
  params: [
    { key: 'floors', kind: 'int', min: 1, max: 3 },
    { key: 'width', kind: 'float', min: 0.14, max: 0.22 },
    { key: 'depth', kind: 'float', min: 0.12, max: 0.17 },
    { key: 'roof', kind: 'choice', options: ['gable', 'hip', 'dome'] },
    { key: 'chimneys', kind: 'int', min: 0, max: 2 },
    { key: 'wall', kind: 'choice', options: ['brick', 'plaster'] },
  ],
  footprint: (p) => dhypot(n(p, 'width'), n(p, 'depth')) / 2 + 0.018,
  cost: (p) =>
    1560 +
    900 * n(p, 'floors') +
    450 * n(p, 'chimneys') +
    (p.roof === 'dome' ? 1230 : p.roof === 'gable' ? 260 : 0),
  slots: houseSlots,
};

// House measures shared with the builder (families/house.ts).
export const HOUSE_FLOOR = 0.072;
export const HOUSE_PLINTH = 0.016;

/**
 * Window sills of a house as slots: the top floor at the front (only with 2 or more floors:
 * the ground floor at the front has the door) and the ground floor at the back. Same window
 * layout as the builder.
 */
function houseSlots(p: Params): SlotSpec[] {
  const w = n(p, 'width');
  const d = n(p, 'depth');
  const floors = n(p, 'floors');
  const count = Math.max(1, Math.floor((w - 0.03) / 0.052));
  const first = -w / 2 + (0.5 * w) / count;
  const sillTop = (f: number) => HOUSE_PLINTH + f * HOUSE_FLOOR + HOUSE_FLOOR * 0.5 - 0.023;
  const out: SlotSpec[] = [];
  const maxFootprint = 0.022;
  if (floors >= 2)
    out.push({
      name: 'sill-front',
      at: [first, sillTop(floors - 1), d / 2 + 0.008],
      step: [w / count, 0, 0],
      capacity: count,
      maxFootprint,
    });
  out.push({
    name: 'sill-back',
    at: [-first, sillTop(0), -(d / 2 + 0.008)],
    step: [-w / count, 0, 0],
    turn: Math.PI,
    capacity: count,
    maxFootprint,
  });
  return out;
}

export const TOWER: FamilySpec = {
  id: 'tower',
  params: [
    { key: 'shape', kind: 'choice', options: ['round', 'octagon'] },
    { key: 'height', kind: 'float', min: 0.2, max: 0.34 },
    { key: 'radius', kind: 'float', min: 0.04, max: 0.06 },
    { key: 'top', kind: 'choice', options: ['tank', 'dome', 'lookout'] },
    { key: 'bands', kind: 'int', min: 2, max: 4 },
  ],
  footprint: (p) => n(p, 'radius') * (p.top === 'dome' ? 1.3 : 1.6) + 0.01,
  cost: (p) =>
    1400 +
    750 * n(p, 'bands') +
    (p.shape === 'round' ? 2780 : 0) +
    (p.top === 'tank' ? 1850 : p.top === 'lookout' ? 650 : 0),
};

export const PIPE: FamilySpec = {
  id: 'pipe',
  span: true,
  params: [
    { key: 'radius', kind: 'float', min: 0.007, max: 0.013 },
    { key: 'lift', kind: 'float', min: 0.025, max: 0.05 },
    { key: 'valve', kind: 'bool', p: 0.6 },
    { key: 'gauge', kind: 'bool', p: 0.5 },
  ],
  footprint: () => 0,
  // The longest pipe allowed (`PIPE_MAX` planet units) with valve, gauge and supports.
  cost: () => 5400,
};

/** Pipes are laid only between ends this far apart (planet units); longer ones are not built. */
export const PIPE_MIN = 0.03;
export const PIPE_MAX = 0.3;

export const CLOCK: FamilySpec = {
  id: 'clock',
  params: [
    { key: 'kind', kind: 'choice', options: ['tower', 'post'] },
    { key: 'size', kind: 'float', min: 0.85, max: 1.15 },
    { key: 'face', kind: 'choice', options: ['roman', 'dots'] },
    { key: 'gear', kind: 'bool', p: 0.7 },
    { key: 'wall', kind: 'choice', options: ['brick', 'plaster'] },
  ],
  footprint: (p) => (p.kind === 'tower' ? 0.08 : 0.04) * n(p, 'size') + 0.012,
  cost: (p) => 2290 + (p.kind === 'tower' ? 1420 : 0) + (p.gear ? 660 : 0),
};

export const LANTERN: FamilySpec = {
  id: 'lantern',
  params: [
    { key: 'height', kind: 'float', min: 0.1, max: 0.16 },
    { key: 'cage', kind: 'choice', options: ['round', 'square'] },
    { key: 'arms', kind: 'int', min: 0, max: 2 },
  ],
  footprint: (p) => (p.arms === 0 ? 0.016 : 0.038),
  cost: (p) => (p.cage === 'square' ? 770 : 1140) + 370 * n(p, 'arms'),
};

export const TREE: FamilySpec = {
  id: 'tree',
  params: [
    { key: 'height', kind: 'float', min: 0.08, max: 0.15 },
    { key: 'bend', kind: 'float', min: 0, max: 1 },
    { key: 'crown', kind: 'choice', options: ['round', 'cone', 'cluster'] },
    { key: 'crownSize', kind: 'float', min: 0.8, max: 1.2 },
    { key: 'planter', kind: 'bool', p: 0.35 },
  ],
  // Crown radius, plus how far a bent trunk leans the crown out.
  footprint: (p) => 0.039 * n(p, 'crownSize') + 0.022 * n(p, 'bend') + 0.004,
  cost: (p) => (p.crown === 'cluster' ? 890 : p.crown === 'round' ? 490 : 320) + (p.planter ? 740 : 0),
};

/** Corner of the bands (half the diagonal) or a corner rivet (size 0.0034), whichever is further. */
const crateReach = (s: number) => Math.max(0.7072 * (s + 0.002), dhypot(s / 2.6, (s + 0.002) / 2) + 0.0035);

export const CRATE: FamilySpec = {
  id: 'crate',
  small: true,
  params: [
    { key: 'size', kind: 'float', min: 0.022, max: 0.032 },
    { key: 'tall', kind: 'float', min: 0.8, max: 1.15 },
    { key: 'banded', kind: 'bool', p: 0.6 },
  ],
  footprint: (p) => crateReach(n(p, 'size')),
  cost: (p) => (p.banded ? 520 : 200),
  // The lid: one object of up to the crate's own size, so crates stack.
  slots: (p) => [
    {
      name: 'top',
      at: [0, n(p, 'size') * n(p, 'tall'), 0],
      capacity: 1,
      maxFootprint: crateReach(n(p, 'size')),
    },
  ],
};

export const POT: FamilySpec = {
  id: 'pot',
  small: true,
  params: [
    { key: 'size', kind: 'float', min: 0.009, max: 0.014 },
    { key: 'plant', kind: 'choice', options: ['round', 'tall', 'flower'] },
  ],
  // The plant is wider than the pot: its lumps reach about 1.3 times the pot radius.
  footprint: (p) => n(p, 'size') * 1.42 + 0.002,
  cost: (p) => (p.plant === 'flower' ? 620 : 560),
};

const SPECS = new Map<string, FamilySpec>(
  [HOUSE, TOWER, PIPE, CLOCK, LANTERN, TREE, CRATE, POT].map((s) => [s.id, s]),
);

/** Families the mixer can build in this version. */
export function availableFamilies(): string[] {
  return [...SPECS.keys()];
}

export function familySpec(id: string): FamilySpec | undefined {
  return SPECS.get(id);
}

/** Adds or replaces a family schema (pair it with a builder and `register({ families })`). */
export function registerFamilySpec(spec: FamilySpec): void {
  SPECS.set(spec.id, spec);
}
