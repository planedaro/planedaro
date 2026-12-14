/**
 * Parameter schemas of the object families, without geometry. The mixer uses them to roll
 * seeded parameters and to know how much ground an object needs; the three.js builders in
 * `families/` read the same schema, so a value can never be out of range when it is built.
 *
 * Values are rounded to the validator's grid (0.001), so a mixed recipe passes
 * `validatePlanet()` unchanged.
 */

import { dcos, dhypot, dsin } from '../core/dmath';
import type { ParamValue } from '../core/recipe';
import type { Rng } from '../core/rng';

/** One parameter of a family: an integer, a number, a choice or a flag, with its range. */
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

/** Everything the mixer and editor know about a family: parameters, footprint, height, slots it offers and fits into, and its triangle cost. */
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
   * Reach of its foot: the part that rests on the ground or on furniture, turned any way. At
   * most the footprint, which is the default. In a slot the foot must stay on the furniture
   * (`SlotSpec.seat`); a pot's plant may lean out over the edge, its pot may not. Fitted to the
   * built objects and tested as an upper bound, like `cost`.
   */
  base?: (p: Params) => number;
  /**
   * Half the width of its foot across its body (its own x; the body runs along z), for long
   * things such as a cat: turned along a narrow seat (a sill) it may fit where its round
   * `base` does not (`SlotSpec.seatSide`). At most `base`. Fitted and tested as an upper bound.
   */
  baseAcross?: (p: Params) => number;
  /**
   * Height of its top above its foot, unscaled. Where a slot has a ceiling or a rail
   * (`SlotSpec.maxHeight`, `SlotSpec.rail`) an object without a height never fits there.
   * Fitted and tested as an upper bound.
   */
  height?: (p: Params) => number;
  /**
   * A connector (pipes): built in planet space between the two nodes in `node.link` instead of
   * standing at one point. Its path follows its ends when they move.
   */
  span?: boolean;
  /**
   * For connectors: half the width they keep clear on the ground (a pipe's radius, half a
   * bridge deck). Objects standing closer to the line than this block it.
   */
  spanWidth?: (p: Params) => number;
  /** Places on the object where other objects can sit (see `SlotSpec`). */
  slots?: (p: Params) => SlotSpec[];
  /** Small enough to sit in a slot. Only these may be put into slots. */
  small?: boolean;
  /**
   * A living creature (K7): how it moves. Walkers go from place to place on the ground, fliers
   * from perch to perch, swimmers leap out of the sea. Creatures are posed every frame; in a
   * slot they stay where they are and only breathe, look around and sleep.
   */
  creature?: 'walk' | 'fly' | 'swim';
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
  /**
   * How far the surface reaches from the seat point, the least in any direction (the front
   * edge of a sill, the side of a crate lid): an object's foot (`FamilySpec.base`) must stay
   * inside it. Default: `maxFootprint`.
   */
  seat?: number;
  /**
   * For a long, narrow seat (a sill): the room along it (the slot's x) from the seat point;
   * `seat` is then the room across it (the slot's z, front and back). A long foot
   * (`FamilySpec.baseAcross`) turned along the seat may fit where its round foot does not.
   */
  seatSide?: number;
  /** Room above the seat, up to the board above (a shelf). */
  maxHeight?: number;
  /**
   * A low wall round the seat (a chair's back and arms): anything taller than `height` above
   * the seat keeps its whole reach within `reach`.
   */
  rail?: { height: number; reach: number };
}

/**
 * Whether an object of family `spec` with read parameters `p`, scaled by `scale`, fits `slot`:
 * its reach, its foot, its height and the rail. `swing` is how far its motion carries it off its
 * spot (the 'orbit' motion). `rot` is its turn in the slot (in turns, as `PlanetNode.rot`):
 * a long foot turned along a narrow seat may fit there (`SlotSpec.seatSide`); 'best' asks
 * whether some turn fits, and without `rot` only a foot that fits turned any way does. One rule
 * for the mixer, the editor and the validator, so they never disagree about what fits.
 */
export function fitsSlot(
  spec: FamilySpec,
  p: Params,
  scale: number,
  slot: SlotSpec,
  swing = 0,
  rot?: number | 'best',
): boolean {
  const reach = (spec.footprint(p) + swing) * scale;
  if (reach > slot.maxFootprint) return false;
  const foot = ((spec.base ? spec.base(p) : spec.footprint(p)) + swing) * scale;
  if (foot > (slot.seat ?? slot.maxFootprint) && !turnedFits(spec, p, scale, slot, swing, rot)) return false;
  if (slot.maxHeight === undefined && !slot.rail) return true;
  const h = spec.height ? spec.height(p) * scale : Infinity;
  if (slot.maxHeight !== undefined && h > slot.maxHeight) return false;
  return !slot.rail || h <= slot.rail.height || reach <= slot.rail.reach;
}

/**
 * The foot of a long thing (`baseAcross`) as a box, half `baseAcross` wide and half `base`
 * long, turned by `rot` on a narrow seat: inside the room across (`seat`) and along
 * (`seatSide`). Never for a thing that moves round its spot.
 */
function turnedFits(
  spec: FamilySpec,
  p: Params,
  scale: number,
  slot: SlotSpec,
  swing: number,
  rot: number | 'best' | undefined,
): boolean {
  if (rot === undefined || swing > 0 || !spec.base || !spec.baseAcross) return false;
  if (slot.seat === undefined || slot.seatSide === undefined) return false;
  const a = rot === 'best' ? Math.PI / 2 : rot * Math.PI * 2;
  const c = Math.abs(dcos(a));
  const s = Math.abs(dsin(a));
  const long = spec.base(p) * scale;
  const wide = spec.baseAcross(p) * scale;
  return long * c + wide * s <= slot.seat && long * s + wide * c <= slot.seatSide;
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

/** The "house" family: parameters, slots it offers and fits into, and its triangle cost. */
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
/** Height of one house floor, in planet units. */
export const HOUSE_FLOOR = 0.072;
/** Height of a house plinth, in planet units. */
export const HOUSE_PLINTH = 0.016;
/**
 * Window sills that are slots (K6d): deep enough for a pot. A thing on a sill keeps its whole
 * reach in front of the window (frames and bars stand up to 0.0075 out of the wall) and a pot's
 * foot stays on the stone. Narrower than a plain sill, so the corner one stays inside the
 * house footprint (tested), which is unchanged: old recipes keep their spacing.
 */
export const SILL_DEPTH = 0.032;
/** Width of a window sill seat, in planet units. */
export const SILL_WIDTH = 0.036;
const SILL_ITEM = 0.016;
const SILL_OUT = 0.0075 + SILL_ITEM;
/**
 * Stone in front of a sill slot's seat (the sill runs from 0.001 behind the wall face to
 * SILL_DEPTH out), less a hair: a foot reaching further would stand on air.
 */
const SILL_FRONT = SILL_DEPTH - 0.001 - SILL_OUT - 0.0002;

/**
 * Window sills of a house as slots: the top floor at the front (only with 2 or more floors:
 * the ground floor at the front has the door) and the ground floor at the back. Same window
 * layout as the builder.
 */
/** Height of a window sill's top on floor `f` (same layout as the house builder). */
const sillTop = (f: number) => HOUSE_PLINTH + f * HOUSE_FLOOR + HOUSE_FLOOR * 0.5 - 0.023;

function houseSlots(p: Params): SlotSpec[] {
  const w = n(p, 'width');
  const d = n(p, 'depth');
  const floors = n(p, 'floors');
  const count = Math.max(1, Math.floor((w - 0.03) / 0.052));
  const first = -w / 2 + (0.5 * w) / count;
  const out: SlotSpec[] = [];
  const maxFootprint = SILL_ITEM;
  const seat = SILL_FRONT;
  // Each window has its own sill, SILL_WIDTH long, the seat point at its middle.
  const seatSide = SILL_WIDTH / 2 - 0.0002;
  if (floors >= 2)
    out.push({
      name: 'sill-front',
      at: [first, sillTop(floors - 1), d / 2 + SILL_OUT],
      step: [w / count, 0, 0],
      capacity: count,
      maxFootprint,
      seat,
      seatSide,
    });
  out.push({
    name: 'sill-back',
    at: [-first, sillTop(0), -(d / 2 + SILL_OUT)],
    step: [-w / count, 0, 0],
    turn: Math.PI,
    capacity: count,
    maxFootprint,
    seat,
    seatSide,
  });
  return out;
}

/** The "tower" family: parameters, slots it offers and fits into, and its triangle cost. */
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

/** The "pipe" family: parameters, slots it offers and fits into, and its triangle cost. */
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
  spanWidth: (p) => n(p, 'radius'),
};

/** Pipes are laid only between ends this far apart (planet units); longer ones are not built. */
export const PIPE_MIN = 0.03;
/** Longest pipe, in planet units. */
export const PIPE_MAX = 0.3;

/** The "clock" family: parameters, slots it offers and fits into, and its triangle cost. */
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

/** The "lantern" family: parameters, slots it offers and fits into, and its triangle cost. */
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

/** The "tree" family: parameters, slots it offers and fits into, and its triangle cost. */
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
/**
 * Feet and heights of small things, per kind, per unit of size (fitted to the built objects with
 * a 3 % margin; test/slot-fit.test.ts checks them as upper bounds).
 */
const LAMP_BASE: Record<string, number> = { desk: 0.00639, candle: 0.00515, oil: 0.00464 };
const LAMP_HEIGHT: Record<string, number> = { desk: 0.0202, candle: 0.02143, oil: 0.02266 };
const FLOWER_HEIGHT: Record<string, number> = { daisy: 0.01996, tulip: 0.02494, sunflower: 0.02477 };

const crateReach = (s: number) => Math.max(0.7072 * (s + 0.002), dhypot(s / 2.6, (s + 0.002) / 2) + 0.0035);

/** The "crate" family: parameters, slots it offers and fits into, and its triangle cost. */
export const CRATE: FamilySpec = {
  id: 'crate',
  small: true,
  params: [
    { key: 'size', kind: 'float', min: 0.022, max: 0.032 },
    { key: 'tall', kind: 'float', min: 0.8, max: 1.15 },
    { key: 'banded', kind: 'bool', p: 0.6 },
  ],
  footprint: (p) => crateReach(n(p, 'size')),
  // Half the diagonal of the box, or of the bands round it.
  base: (p) => n(p, 'size') * 0.7072 + (p.banded ? 0.0015 : 0.0001),
  height: (p) => n(p, 'size') * n(p, 'tall') + 0.0002,
  cost: (p) => (p.banded ? 520 : 200),
  // The lid: one object of up to the crate's own size, so crates stack.
  slots: (p) => [
    {
      name: 'top',
      at: [0, n(p, 'size') * n(p, 'tall'), 0],
      capacity: 1,
      maxFootprint: crateReach(n(p, 'size')),
      // The lid is a square: a foot stays within its inner circle, whichever way it turns
      // (a second crate of the same size, turned, would stick out at the corners).
      seat: n(p, 'size') / 2 - 0.0002,
    },
  ],
};

/** The "pot" family: parameters, slots it offers and fits into, and its triangle cost. */
export const POT: FamilySpec = {
  id: 'pot',
  small: true,
  params: [
    { key: 'size', kind: 'float', min: 0.009, max: 0.014 },
    { key: 'plant', kind: 'choice', options: ['round', 'tall', 'flower'] },
  ],
  // The plant is wider than the pot: its lumps reach about 1.3 times the pot radius.
  footprint: (p) => n(p, 'size') * 1.42 + 0.002,
  base: (p) => n(p, 'size') * 0.721,
  height: (p) => n(p, 'size') * (p.plant === 'tall' ? 4.48 : 3.07),
  cost: (p) => (p.plant === 'flower' ? 620 : 560),
};

// --- K6c: 28 more families --------------------------------------------------------------------
// Footprints are worked out from each builder's own measures; costs are upper bounds fitted on
// random sets in every style (seed 99, ink outlines included) and checked on fresh sets by the
// tests, like the K3 families.

/** Connector: a fence of pickets, rails or wire between two objects. */
export const FENCE: FamilySpec = {
  id: 'fence',
  span: true,
  params: [
    { key: 'kind', kind: 'choice', options: ['picket', 'rail', 'wire'] },
    { key: 'height', kind: 'float', min: 0.018, max: 0.03 },
  ],
  footprint: () => 0,
  cost: (p) => FIT.fence[p.kind as string]!,
  spanWidth: () => 0.003,
};

/** Connector: an arched footbridge between two objects. */
export const BRIDGE: FamilySpec = {
  id: 'bridge',
  span: true,
  params: [
    { key: 'width', kind: 'float', min: 0.016, max: 0.026 },
    { key: 'arch', kind: 'float', min: 0.012, max: 0.035 },
    { key: 'rail', kind: 'choice', options: ['posts', 'solid'] },
  ],
  footprint: () => 0,
  cost: (p) => FIT.bridge[p.rail as string]!,
  spanWidth: (p) => n(p, 'width') / 2,
};

/** The "pole" family: parameters, slots it offers and fits into, and its triangle cost. */
export const POLE: FamilySpec = {
  id: 'pole',
  params: [
    { key: 'kind', kind: 'choice', options: ['telegraph', 'weather', 'banner'] },
    { key: 'height', kind: 'float', min: 0.12, max: 0.2 },
  ],
  footprint: (p) => FOOT.pole[p.kind as string]!,
  cost: (p) => FIT.pole[p.kind as string]!,
};

/** The "tent" family: parameters, slots it offers and fits into, and its triangle cost. */
export const TENT: FamilySpec = {
  id: 'tent',
  params: [
    { key: 'kind', kind: 'choice', options: ['peak', 'dome', 'stall'] },
    { key: 'size', kind: 'float', min: 0.04, max: 0.065 },
    { key: 'flag', kind: 'bool', p: 0.5 },
  ],
  footprint: (p) => n(p, 'size') * FOOT.tent[p.kind as string]! + 0.002,
  cost: (p) => FIT.tent[p.kind as string]! + (p.flag ? 70 : 0),
};

/** The "greenhouse" family: parameters, slots it offers and fits into, and its triangle cost. */
export const GREENHOUSE: FamilySpec = {
  id: 'greenhouse',
  params: [
    { key: 'width', kind: 'float', min: 0.08, max: 0.13 },
    { key: 'length', kind: 'float', min: 0.1, max: 0.16 },
    { key: 'roof', kind: 'choice', options: ['gable', 'arch'] },
  ],
  footprint: (p) => dhypot(n(p, 'width') + 0.003, n(p, 'length') + 0.008) / 2 + 0.002,
  cost: (p) => FIT.greenhouse[p.roof as string]!,
};

/** The "windmill" family: parameters, slots it offers and fits into, and its triangle cost. */
export const WINDMILL: FamilySpec = {
  id: 'windmill',
  params: [
    { key: 'height', kind: 'float', min: 0.12, max: 0.2 },
    { key: 'sail', kind: 'float', min: 0.05, max: 0.08 },
    { key: 'sails', kind: 'int', min: 4, max: 6 },
    { key: 'body', kind: 'choice', options: ['stone', 'wood'] },
  ],
  footprint: (p) => Math.max(0.034, dhypot(n(p, 'sail') + 0.003, 0.034)) + 0.002,
  cost: (p) => FIT.windmill[p.body as string]! + FIT.windmillSail * n(p, 'sails'),
};

/** The "bush" family: parameters, slots it offers and fits into, and its triangle cost. */
export const BUSH: FamilySpec = {
  id: 'bush',
  params: [
    { key: 'size', kind: 'float', min: 0.03, max: 0.055 },
    { key: 'shape', kind: 'choice', options: ['round', 'wide', 'hedge'] },
    { key: 'berries', kind: 'bool', p: 0.35 },
  ],
  footprint: (p) => n(p, 'size') * FOOT.bush[p.shape as string]! + 0.003,
  cost: (p) => FIT.bush[p.shape as string]! + (p.berries ? 110 : 0),
};

/** The "flower" family: parameters, slots it offers and fits into, and its triangle cost. */
export const FLOWER: FamilySpec = {
  id: 'flower',
  small: true,
  params: [
    { key: 'size', kind: 'float', min: 0.8, max: 1.15 },
    { key: 'kind', kind: 'choice', options: ['daisy', 'tulip', 'sunflower'] },
    { key: 'stems', kind: 'int', min: 1, max: 3 },
  ],
  footprint: (p) => n(p, 'size') * FOOT.flower[p.kind as string]! * (n(p, 'stems') > 1 ? 1 : 0.6) + 0.001,
  // One stem stands on a pin of a foot; a bunch on a wider one.
  base: (p) => n(p, 'size') * (n(p, 'stems') > 1 ? 0.00526 : 0.00093),
  height: (p) => n(p, 'size') * FLOWER_HEIGHT[p.kind as string]!,
  cost: (p) => FIT.flower[p.kind as string]! * n(p, 'stems'),
};

/** The "rock" family: parameters, slots it offers and fits into, and its triangle cost. */
export const ROCK: FamilySpec = {
  id: 'rock',
  params: [
    { key: 'size', kind: 'float', min: 0.02, max: 0.05 },
    { key: 'flat', kind: 'float', min: 0.5, max: 1 },
    { key: 'count', kind: 'int', min: 1, max: 3 },
    { key: 'moss', kind: 'bool', p: 0.4 },
  ],
  footprint: (p) => n(p, 'size') * (n(p, 'count') > 1 ? FOOT.rockGroup : FOOT.rock) + 0.002,
  cost: (p) => FIT.rock * n(p, 'count') + (p.moss ? FIT.moss : 0),
};

// Furniture measures shared with the builders (families/furniture.ts), so slots line up.
/** Height of a desk top, in planet units. */
export const DESK_HEIGHT = 0.034;
/** Length of the workbench top the vice takes, from the left end. */
export const WORKBENCH_VICE = 0.017;
/** Height of a chair seat, in planet units. */
export const CHAIR_SEAT = 0.02;
/** Height between shelf boards, in planet units. */
export const SHELF_LEVEL = 0.034;
/** Thickness of a shelf board, in planet units. */
export const SHELF_BOARD = 0.0028;
/** Depth of a shelf board, in planet units. */
export const SHELF_DEPTH = 0.022;
/** Largest small object a desk top or a shelf board holds (radius, before scaling). */
const DESK_ITEM = 0.0155;
const SHELF_ITEM = 0.0105;

/** The "desk" family: parameters, slots it offers and fits into, and its triangle cost. */
export const DESK: FamilySpec = {
  id: 'desk',
  params: [
    { key: 'width', kind: 'float', min: 0.06, max: 0.1 },
    { key: 'depth', kind: 'float', min: 0.035, max: 0.05 },
    { key: 'kind', kind: 'choice', options: ['table', 'desk', 'workbench'] },
  ],
  footprint: (p) => dhypot(n(p, 'width'), n(p, 'depth') + 0.002) / 2 + 0.002,
  cost: (p) => FIT.desk[p.kind as string]!,
  // The top: a row of small objects (books, a mug, a lamp).
  // A workbench keeps its left end free for the vice (families/furniture.ts, K6d fix: a tool
  // in the first place cut into it).
  slots: (p) => {
    const full = n(p, 'width');
    const vice = p.kind === 'workbench' ? WORKBENCH_VICE : 0;
    const w = full - vice;
    const cap = Math.max(1, Math.floor(w / 0.031));
    return [
      {
        name: 'top',
        at: [-full / 2 + vice + w / (2 * cap), DESK_HEIGHT, 0],
        step: [w / cap, 0, 0],
        capacity: cap,
        maxFootprint: DESK_ITEM,
        // To the front and back edges, and to the ends for the outer places.
        seat: Math.min(n(p, 'depth') / 2, w / (2 * cap)) - 0.0002,
      },
    ];
  },
};

/** The "chair" family: parameters, slots it offers and fits into, and its triangle cost. */
export const CHAIR: FamilySpec = {
  id: 'chair',
  params: [
    { key: 'kind', kind: 'choice', options: ['plain', 'arm', 'stool'] },
    { key: 'size', kind: 'float', min: 0.9, max: 1.15 },
  ],
  footprint: (p) => n(p, 'size') * (p.kind === 'stool' ? 0.0145 : 0.0158) + 0.002,
  cost: (p) => FIT.chair[p.kind as string]!,
  slots: (p) => {
    const k = n(p, 'size');
    return [
      {
        name: 'seat',
        at: [0, (CHAIR_SEAT + (p.kind === 'stool' ? 0 : 0.0022)) * k, 0.0005 * k],
        capacity: 1,
        maxFootprint: 0.0105 * k,
        // A stool's round top (radius 0.0121, the seat point 0.0005 forward); a chair's
        // cushion (a square of half side 0.0095).
        seat: (p.kind === 'stool' ? 0.0116 : 0.0094) * k - 0.0002,
        // A chair's back rail starts 0.0083 above the cushion, 0.0093 behind the seat point;
        // the arms are as high and 0.0086 to the side.
        ...(p.kind === 'stool'
          ? {}
          : {
              rail: { height: 0.0083 * k - 0.0002, reach: (p.kind === 'arm' ? 0.0086 : 0.0093) * k - 0.0002 },
            }),
      },
    ];
  },
};

/** The "shelf" family: parameters, slots it offers and fits into, and its triangle cost. */
export const SHELF: FamilySpec = {
  id: 'shelf',
  params: [
    { key: 'width', kind: 'float', min: 0.05, max: 0.09 },
    { key: 'levels', kind: 'int', min: 2, max: 4 },
    { key: 'back', kind: 'bool', p: 0.6 },
  ],
  footprint: (p) => dhypot(n(p, 'width') + 0.002, SHELF_DEPTH + 0.002) / 2 + 0.002,
  cost: (p) => FIT.shelf + FIT.shelfLevel * n(p, 'levels') + (p.back ? 20 : 0),
  // Every board is a slot: books, mugs and lamps stand on each level.
  slots: (p) => {
    const w = n(p, 'width');
    const cap = Math.max(1, Math.floor((w - 0.006) / 0.022));
    const inner = w - 0.0064;
    const out: SlotSpec[] = [];
    for (let i = 0; i < n(p, 'levels'); i++)
      out.push({
        name: `level-${i + 1}`,
        at: [-inner / 2 + inner / (2 * cap), i * SHELF_LEVEL + SHELF_BOARD, 0.001],
        step: [inner / cap, 0, 0],
        capacity: cap,
        maxFootprint: SHELF_ITEM,
        // The board is SHELF_DEPTH - 0.001 deep and the seat point 0.001 forward of its middle.
        seat: (SHELF_DEPTH - 0.001) / 2 - 0.001 - 0.0002,
        maxHeight: SHELF_LEVEL - SHELF_BOARD,
      });
    return out;
  },
};

/** The "lamp" family: parameters, slots it offers and fits into, and its triangle cost. */
export const LAMP: FamilySpec = {
  id: 'lamp',
  small: true,
  params: [
    { key: 'kind', kind: 'choice', options: ['desk', 'candle', 'oil'] },
    { key: 'size', kind: 'float', min: 0.85, max: 1.15 },
  ],
  footprint: (p) => n(p, 'size') * FOOT.lamp[p.kind as string]! + 0.0005,
  base: (p) => n(p, 'size') * LAMP_BASE[p.kind as string]!,
  height: (p) => n(p, 'size') * LAMP_HEIGHT[p.kind as string]!,
  cost: (p) => FIT.lamp[p.kind as string]! + MARKER_COST.light,
};

/** The "book" family: parameters, slots it offers and fits into, and its triangle cost. */
export const BOOK: FamilySpec = {
  id: 'book',
  small: true,
  params: [
    { key: 'size', kind: 'float', min: 0.85, max: 1.15 },
    { key: 'stack', kind: 'int', min: 1, max: 4 },
  ],
  // Half the diagonal of the cover: books turn in place, so this is the most any corner reaches.
  footprint: (p) => n(p, 'size') * 0.00736 + 0.0003,
  height: (p) => n(p, 'size') * 0.002266 * n(p, 'stack'),
  cost: (p) => FIT.book * n(p, 'stack'),
};

/** K6d: hand tools lying on a workbench (hammer, tongs, saw). */
export const TOOLS: FamilySpec = {
  id: 'tools',
  small: true,
  params: [
    { key: 'kind', kind: 'choice', options: ['hammer', 'tongs', 'saw'] },
    { key: 'size', kind: 'float', min: 0.9, max: 1.15 },
  ],
  // Half the diagonal of the longest piece (0.022 long, 0.0085 wide): it turns in place.
  footprint: (p) => n(p, 'size') * 0.0118 + 0.0005,
  height: (p) => n(p, 'size') * 0.0035,
  cost: (p) => FIT.tools[p.kind as string]!,
};

/** The "mug" family: parameters, slots it offers and fits into, and its triangle cost. */
export const MUG: FamilySpec = {
  id: 'mug',
  small: true,
  params: [
    { key: 'size', kind: 'float', min: 0.0035, max: 0.005 },
    { key: 'kind', kind: 'choice', options: ['mug', 'cup'] },
    { key: 'steam', kind: 'bool', p: 0.5 },
  ],
  footprint: (p) => n(p, 'size') * FOOT.mug[p.kind as string]! + 0.0004,
  base: (p) => (p.kind === 'cup' ? n(p, 'size') * 0.824 + 0.00206 : n(p, 'size') * 0.66 + 0.00165),
  height: (p) => (p.kind === 'cup' ? n(p, 'size') * 0.755 + 0.00292 : n(p, 'size') * 1.305 + 0.00326),
  cost: (p) => FIT.mug[p.kind as string]! + (p.steam ? MARKER_COST.steam : 0),
};

/** The "teapot" family: parameters, slots it offers and fits into, and its triangle cost. */
export const TEAPOT: FamilySpec = {
  id: 'teapot',
  small: true,
  params: [
    { key: 'size', kind: 'float', min: 0.0055, max: 0.0078 },
    { key: 'kind', kind: 'choice', options: ['round', 'tall'] },
    { key: 'steam', kind: 'bool', p: 0.5 },
  ],
  footprint: (p) => n(p, 'size') * FOOT.teapot + 0.0005,
  base: (p) => n(p, 'size') * 0.4837 + 0.00105,
  height: (p) => (p.kind === 'tall' ? n(p, 'size') * 1.469 + 0.00296 : n(p, 'size') * 1.146 + 0.00227),
  cost: (p) => FIT.teapot + (p.steam ? MARKER_COST.steam : 0),
};

/** The "sign" family: parameters, slots it offers and fits into, and its triangle cost. */
export const SIGN: FamilySpec = {
  id: 'sign',
  params: [
    { key: 'kind', kind: 'choice', options: ['board', 'arrows', 'hanging'] },
    { key: 'height', kind: 'float', min: 0.04, max: 0.07 },
    { key: 'light', kind: 'bool', p: 0.4 },
  ],
  footprint: (p) => FOOT.sign[p.kind as string]!,
  cost: (p) => FIT.sign[p.kind as string]! + (p.light ? MARKER_COST.light : 0),
};

/** The "flag" family: parameters, slots it offers and fits into, and its triangle cost. */
export const FLAG: FamilySpec = {
  id: 'flag',
  params: [
    { key: 'height', kind: 'float', min: 0.1, max: 0.16 },
    { key: 'cloth', kind: 'float', min: 0.03, max: 0.045 },
    { key: 'kind', kind: 'choice', options: ['banner', 'pennant', 'swallowtail'] },
  ],
  footprint: (p) => n(p, 'cloth') + 0.006,
  cost: () => FIT.flag,
};

/** The "antenna" family: parameters, slots it offers and fits into, and its triangle cost. */
export const ANTENNA: FamilySpec = {
  id: 'antenna',
  params: [
    { key: 'kind', kind: 'choice', options: ['mast', 'dish', 'both'] },
    { key: 'height', kind: 'float', min: 0.14, max: 0.24 },
    { key: 'dish', kind: 'float', min: 0.022, max: 0.034 },
  ],
  // The dish hangs in front of the mast on 'both'.
  footprint: (p) =>
    p.kind === 'mast' ? 0.0225 : Math.max(0.0225, n(p, 'dish') + (p.kind === 'both' ? 0.0125 : 0.0045)),
  cost: (p) => FIT.antenna[p.kind as string]!,
};

/** The "stairs" family: parameters, slots it offers and fits into, and its triangle cost. */
export const STAIRS: FamilySpec = {
  id: 'stairs',
  params: [
    { key: 'kind', kind: 'choice', options: ['straight', 'spiral'] },
    { key: 'height', kind: 'float', min: 0.04, max: 0.08 },
    { key: 'rail', kind: 'bool', p: 0.6 },
  ],
  // Straight stairs: half the run of the steps plus the landing, beside half the width.
  footprint: (p) =>
    p.kind === 'spiral'
      ? 0.0245
      : dhypot(0.00425 * Math.max(4, Math.round(n(p, 'height') / 0.0075)) + 0.0135, 0.0115) + 0.001,
  cost: (p) => FIT.stairs[p.kind as string]! + (p.rail ? FIT.stairsRail[p.kind as string]! : 0),
};

/** The "wagon" family: parameters, slots it offers and fits into, and its triangle cost. */
export const WAGON: FamilySpec = {
  id: 'wagon',
  params: [
    { key: 'kind', kind: 'choice', options: ['cart', 'rail', 'caravan'] },
    { key: 'length', kind: 'float', min: 0.04, max: 0.065 },
  ],
  footprint: (p) => n(p, 'length') * FOOT.wagon[p.kind as string]! + 0.003,
  cost: (p) => FIT.wagon[p.kind as string]!,
};

/** The "balloon" family: parameters, slots it offers and fits into, and its triangle cost. */
export const BALLOON: FamilySpec = {
  id: 'balloon',
  params: [
    { key: 'size', kind: 'float', min: 0.03, max: 0.045 },
    { key: 'float', kind: 'float', min: 0.06, max: 0.11 },
  ],
  footprint: (p) => n(p, 'size') + 0.002,
  cost: () => FIT.balloon,
};

/** The "birdhouse" family: parameters, slots it offers and fits into, and its triangle cost. */
export const BIRDHOUSE: FamilySpec = {
  id: 'birdhouse',
  params: [
    { key: 'height', kind: 'float', min: 0.04, max: 0.07 },
    { key: 'roof', kind: 'choice', options: ['gable', 'round'] },
    { key: 'perch', kind: 'bool', p: 0.6 },
  ],
  footprint: () => 0.0155,
  cost: (p) => FIT.birdhouse[p.roof as string]!,
};

// Hero families (K6c): the landmarks of the observatory, harbour, smithy, music and post topics.

/** The "telescope" family: parameters, slots it offers and fits into, and its triangle cost. */
export const TELESCOPE: FamilySpec = {
  id: 'telescope',
  params: [
    { key: 'kind', kind: 'choice', options: ['refractor', 'reflector'] },
    { key: 'size', kind: 'float', min: 0.8, max: 1.3 },
    { key: 'tilt', kind: 'float', min: 0.35, max: 0.9 },
  ],
  footprint: (p) => n(p, 'size') * FOOT.telescope[p.kind as string]! + 0.003,
  cost: (p) => FIT.telescope[p.kind as string]!,
};

/** The "boat" family: parameters, slots it offers and fits into, and its triangle cost. */
export const BOAT: FamilySpec = {
  id: 'boat',
  params: [
    { key: 'kind', kind: 'choice', options: ['rowboat', 'sailboat', 'steamer'] },
    { key: 'length', kind: 'float', min: 0.06, max: 0.11 },
  ],
  footprint: (p) => n(p, 'length') * FOOT.boat[p.kind as string]! + 0.003,
  cost: (p) => FIT.boat[p.kind as string]!,
};

/** The "forge" family: parameters, slots it offers and fits into, and its triangle cost. */
export const FORGE: FamilySpec = {
  id: 'forge',
  params: [
    { key: 'width', kind: 'float', min: 0.06, max: 0.09 },
    { key: 'chimney', kind: 'float', min: 0.05, max: 0.09 },
    { key: 'bellows', kind: 'bool', p: 0.7 },
  ],
  // Hearth, anvil and barrel; the bellows stand out on the left.
  footprint: (p) => n(p, 'width') * (p.bellows ? 0.8 : 0.69) + 0.002,
  cost: (p) => FIT.forge + (p.bellows ? FIT.bellows : 0),
};

/** The "gramophone" family: parameters, slots it offers and fits into, and its triangle cost. */
export const GRAMOPHONE: FamilySpec = {
  id: 'gramophone',
  params: [
    { key: 'size', kind: 'float', min: 0.8, max: 1.4 },
    { key: 'horn', kind: 'choice', options: ['flare', 'tulip'] },
    { key: 'case', kind: 'choice', options: ['box', 'cabinet'] },
  ],
  footprint: (p) => n(p, 'size') * FOOT.gramophone + 0.003,
  cost: (p) => FIT.gramophone[p.case as string]!,
};

/** The "mailbox" family: parameters, slots it offers and fits into, and its triangle cost. */
export const MAILBOX: FamilySpec = {
  id: 'mailbox',
  params: [
    { key: 'kind', kind: 'choice', options: ['pillar', 'post'] },
    { key: 'size', kind: 'float', min: 0.85, max: 1.2 },
  ],
  footprint: (p) => n(p, 'size') * FOOT.mailbox[p.kind as string]! + 0.002,
  cost: (p) => FIT.mailbox[p.kind as string]!,
};

// --- K7: the dwellers ------------------------------------------------------------------------
// Creatures stand at storybook scale: a cat is about a fifth of a one-storey house, small enough
// to sleep on a window sill or a desk (its footprint fits both), large enough to read on screen.
// Footprints cover every pose a creature takes where it stands (a raised tail, a stretch, wings
// out on a perch); flight and walking move the whole creature, not its footprint.

/** Body length of a cat at size 1 (planet units); other creatures are measured against it. */
export const CAT_LENGTH = 0.018;

/** The "cat" family: parameters, slots it offers and fits into, and its triangle cost. */
export const CAT: FamilySpec = {
  id: 'cat',
  small: true,
  creature: 'walk',
  params: [
    { key: 'size', kind: 'float', min: 0.9, max: 1.05 },
    { key: 'coat', kind: 'choice', options: ['ginger', 'grey', 'black', 'cream'] },
    { key: 'tail', kind: 'choice', options: ['up', 'curl'] },
  ],
  footprint: (p) => n(p, 'size') * FOOT.cat + 0.0004,
  base: (p) => n(p, 'size') * 0.00802,
  baseAcross: (p) => n(p, 'size') * 0.0042,
  height: (p) => n(p, 'size') * 0.0246,
  cost: () => FIT.cat,
};

/** The "dog" family: parameters, slots it offers and fits into, and its triangle cost. */
export const DOG: FamilySpec = {
  id: 'dog',
  creature: 'walk',
  params: [
    { key: 'size', kind: 'float', min: 0.9, max: 1.15 },
    { key: 'coat', kind: 'choice', options: ['brown', 'cream', 'black', 'grey'] },
    { key: 'ears', kind: 'choice', options: ['floppy', 'pointed'] },
  ],
  footprint: (p) => n(p, 'size') * FOOT.dog + 0.0004,
  cost: () => FIT.dog,
};

/** The "fox" family: parameters, slots it offers and fits into, and its triangle cost. */
export const FOX: FamilySpec = {
  id: 'fox',
  creature: 'walk',
  params: [{ key: 'size', kind: 'float', min: 0.9, max: 1.1 }],
  footprint: (p) => n(p, 'size') * FOOT.fox + 0.0004,
  cost: () => FIT.fox,
};

/** The "robot" family: parameters, slots it offers and fits into, and its triangle cost. */
export const ROBOT: FamilySpec = {
  id: 'robot',
  creature: 'walk',
  params: [
    { key: 'size', kind: 'float', min: 0.9, max: 1.15 },
    { key: 'head', kind: 'choice', options: ['box', 'dome'] },
  ],
  footprint: (p) => n(p, 'size') * FOOT.robot + 0.0004,
  cost: () => FIT.robot,
};

/** The "snail" family: parameters, slots it offers and fits into, and its triangle cost. */
export const SNAIL: FamilySpec = {
  id: 'snail',
  small: true,
  creature: 'walk',
  params: [{ key: 'size', kind: 'float', min: 0.9, max: 1.1 }],
  footprint: (p) => n(p, 'size') * FOOT.snail + 0.0004,
  base: (p) => n(p, 'size') * 0.0068,
  height: (p) => n(p, 'size') * 0.0095,
  cost: () => FIT.snail,
};

/** The "owl" family: parameters, slots it offers and fits into, and its triangle cost. */
export const OWL: FamilySpec = {
  id: 'owl',
  small: true,
  creature: 'fly',
  params: [{ key: 'size', kind: 'float', min: 0.9, max: 1.1 }],
  footprint: (p) => n(p, 'size') * FOOT.owl + 0.0004,
  base: (p) => n(p, 'size') * 0.00456,
  height: (p) => n(p, 'size') * 0.0173,
  cost: () => FIT.owl,
};

/** A small flock of birds that flies from roof to roof together. */
export const BIRD: FamilySpec = {
  id: 'bird',
  creature: 'fly',
  params: [
    { key: 'count', kind: 'int', min: 3, max: 5 },
    { key: 'plumage', kind: 'choice', options: ['blue', 'red', 'yellow', 'green'] },
  ],
  footprint: () => FOOT.flock,
  cost: (p) => FIT.bird * n(p, 'count'),
};

/** A school of fish that leaps out of the sea (ocean planets). */
export const FISH: FamilySpec = {
  id: 'fish',
  creature: 'swim',
  params: [
    { key: 'count', kind: 'int', min: 3, max: 6 },
    { key: 'scale', kind: 'choice', options: ['gold', 'silver'] },
  ],
  footprint: () => FOOT.school,
  cost: (p) => FIT.fish * n(p, 'count'),
};

/** A glass fish bowl with a goldfish swimming round: where fish live on dry planets. */
export const BOWL: FamilySpec = {
  id: 'bowl',
  small: true,
  params: [{ key: 'size', kind: 'float', min: 0.9, max: 1.1 }],
  footprint: (p) => n(p, 'size') * FOOT.bowl + 0.0004,
  base: (p) => n(p, 'size') * 0.0033,
  height: (p) => n(p, 'size') * 0.0101,
  cost: () => FIT.bowl,
};

/** Reach of each family (planet units, or per unit of its size parameter), measured in every style. */
const FOOT = {
  pole: { telegraph: 0.0236, weather: 0.0215, banner: 0.0165 } as Record<string, number>,
  tent: { peak: 1.0, dome: 1.0, stall: 0.93 } as Record<string, number>,
  bush: { round: 0.585, wide: 0.72, hedge: 0.845 } as Record<string, number>,
  flower: { daisy: 0.0086, tulip: 0.0084, sunflower: 0.01 } as Record<string, number>,
  rock: 0.62,
  rockGroup: 0.905,
  lamp: { desk: 0.0118, candle: 0.0052, oil: 0.005 } as Record<string, number>,
  mug: { mug: 1.76, cup: 1.62 } as Record<string, number>,
  teapot: 1.81,
  sign: { board: 0.024, arrows: 0.0298, hanging: 0.028 } as Record<string, number>,
  wagon: { cart: 0.665, rail: 0.7, caravan: 0.615 } as Record<string, number>,
  telescope: { refractor: 0.1, reflector: 0.075 } as Record<string, number>,
  boat: { rowboat: 0.518, sailboat: 0.518, steamer: 0.518 } as Record<string, number>,
  gramophone: 0.0755,
  mailbox: { pillar: 0.0132, post: 0.0132 } as Record<string, number>,
  // K7 creatures (per unit of size)
  cat: 0.0131,
  dog: 0.0177,
  fox: 0.0217,
  robot: 0.0065,
  snail: 0.0079,
  owl: 0.0059,
  flock: 0.0246,
  school: 0.0145,
  bowl: 0.0066,
};

/** Fitted triangle bounds (see the note at the top of this section). */
const FIT = {
  fence: { picket: 1710, rail: 1400, wire: 1140 } as Record<string, number>,
  bridge: { posts: 3210, solid: 2170 } as Record<string, number>,
  pole: { telegraph: 670, weather: 720, banner: 730 } as Record<string, number>,
  tent: { peak: 340, dome: 610, stall: 280 } as Record<string, number>,
  greenhouse: { gable: 940, arch: 1940 } as Record<string, number>,
  windmill: { stone: 650, wood: 850 } as Record<string, number>,
  windmillSail: 150,
  bush: { round: 380, wide: 1120, hedge: 610 } as Record<string, number>,
  flower: { daisy: 290, tulip: 110, sunflower: 330 } as Record<string, number>,
  rock: 120,
  moss: 90,
  desk: { table: 100, desk: 170, workbench: 190 } as Record<string, number>,
  chair: { plain: 180, arm: 280, stool: 600 } as Record<string, number>,
  shelf: 80,
  shelfLevel: 20,
  lamp: { desk: 700, candle: 340, oil: 280 } as Record<string, number>,
  book: 50,
  mug: { mug: 500, cup: 800 } as Record<string, number>,
  teapot: 580,
  sign: { board: 120, arrows: 220, hanging: 170 } as Record<string, number>,
  flag: 870,
  antenna: { mast: 1120, dish: 1020, both: 1730 } as Record<string, number>,
  stairs: { straight: 470, spiral: 1330 } as Record<string, number>,
  stairsRail: { straight: 1330, spiral: 1050 } as Record<string, number>,
  wagon: { cart: 940, rail: 1260, caravan: 2490 } as Record<string, number>,
  balloon: 730,
  birdhouse: { gable: 220, round: 630 } as Record<string, number>,
  telescope: { refractor: 3620, reflector: 3040 } as Record<string, number>,
  boat: { rowboat: 520, sailboat: 500, steamer: 1500 } as Record<string, number>,
  forge: 2460,
  bellows: 100,
  gramophone: { box: 2940, cabinet: 3010 } as Record<string, number>,
  mailbox: { pillar: 1360, post: 860 } as Record<string, number>,
  tools: { hammer: 40, tongs: 90, saw: 40 } as Record<string, number>,
  // K7 creatures (bird and fish: per animal)
  cat: 915,
  dog: 1020,
  fox: 890,
  robot: 335,
  snail: 660,
  owl: 805,
  bird: 315,
  fish: 152,
  bowl: 355,
};

const SPECS = new Map<string, FamilySpec>(
  [
    HOUSE,
    TOWER,
    PIPE,
    CLOCK,
    LANTERN,
    TREE,
    CRATE,
    POT,
    // K6c
    BRIDGE,
    FENCE,
    POLE,
    TENT,
    GREENHOUSE,
    WINDMILL,
    BUSH,
    FLOWER,
    ROCK,
    DESK,
    CHAIR,
    SHELF,
    LAMP,
    BOOK,
    MUG,
    TEAPOT,
    SIGN,
    FLAG,
    ANTENNA,
    STAIRS,
    WAGON,
    BALLOON,
    BIRDHOUSE,
    TELESCOPE,
    BOAT,
    FORGE,
    GRAMOPHONE,
    MAILBOX,
    // K6d
    TOOLS,
    // K7
    CAT,
    DOG,
    ROBOT,
    BIRD,
    FOX,
    FISH,
    OWL,
    SNAIL,
    BOWL,
  ].map((s) => [s.id, s]),
);

/** Families the mixer can build in this version. */
export function availableFamilies(): string[] {
  return [...SPECS.keys()];
}

/** The spec of a family id, or undefined. */
export function familySpec(id: string): FamilySpec | undefined {
  return SPECS.get(id);
}

/** Adds or replaces a family schema (pair it with a builder and `register({ families })`). */
export function registerFamilySpec(spec: FamilySpec): void {
  SPECS.set(spec.id, spec);
}
