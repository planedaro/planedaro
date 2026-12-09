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
  /** Built in planet space between two surface points (pipes) instead of standing at one. */
  span?: boolean;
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
};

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
    { key: 'toLon', kind: 'float', min: 0, max: 1 },
    { key: 'toLat', kind: 'float', min: 0, max: 1 },
    { key: 'radius', kind: 'float', min: 0.007, max: 0.013 },
    { key: 'lift', kind: 'float', min: 0.025, max: 0.05 },
    { key: 'valve', kind: 'bool', p: 0.6 },
    { key: 'gauge', kind: 'bool', p: 0.5 },
  ],
  footprint: () => 0,
  // The longest pipe the mixer lays (0.3 planet units) with valve, gauge and supports.
  cost: () => 5400,
};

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

const SPECS = new Map<string, FamilySpec>([HOUSE, TOWER, PIPE, CLOCK, LANTERN, TREE].map((s) => [s.id, s]));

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
