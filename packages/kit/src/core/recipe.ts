/**
 * Planet recipe, schema v2: a small JSON document that fully describes a planet.
 *
 * - `mix` holds the mixer cards. "Mix again" rebuilds generated parts from them.
 * - `nodes` is the scene tree: objects from families or from the user's sketches, placed on
 *   the surface (`at`) or in another node's slot (`slots`).
 * - `sketches` keeps raw strokes. Geometry is rebuilt on load, so recipes stay small and
 *   the same recipe always gives the same result.
 *
 * A recipe is untrusted input. Always run it through `validatePlanet()` before use.
 */
import type { PackRef } from './packs';

/** The version of the recipe format this kit writes; older recipes are upgraded when read. */
export const RECIPE_VERSION = 2;

/** A colour as "#rrggbb". */
export type Hex = `#${string}`;

/** The mixer cards a planet was made from: topic, style, dweller, action, mood, climate, secret and tempo. */
export interface MixCards {
  topic: string;
  style: string;
  dweller: string;
  action: string;
  mood: string;
  climate: string;
  secret: string;
  /** Speed and busyness of motion, 0..1. */
  tempo: number;
}

/** A planet's colours: main, accent and up to a few extra. */
export interface Palette {
  main: Hex;
  accent: Hex;
  /** Up to 4 extra colours. */
  extra: Hex[];
}

/** The planet's hull: material, size and wear. */
export interface Body {
  material: string;
  size: string;
  /** Wear, grime and patina, 0..1. */
  wear: number;
}

/** Glow, clouds and tint around the hull. */
export interface Atmosphere {
  /** Rim glow strength, 0..1 (0 = none). */
  glow: number;
  /** Cloud cover, 0..1. */
  clouds: number;
  /** Optional tint; null follows the palette. */
  tint: Hex | null;
  /**
   * K14b: polar lights (an aurora) over both poles, strength 0..1. Left out when there are none,
   * so every older atmosphere is written exactly as before.
   */
  aurora?: number;
}

/** One ring around the planet: inner and outer radius, tilt, style and colour. */
export interface Ring {
  /** Inner and outer radius in planet radii. */
  inner: number;
  outer: number;
  /** Tilt in turns, -0.25..0.25. */
  tilt: number;
  style: string;
  color: Hex | null;
}

/** One moon: kind, size, distance, speed and colour. */
export interface Moon {
  kind: string;
  /** Radius relative to the planet, 0.05..0.4. */
  size: number;
  /** Orbit radius in planet radii. */
  dist: number;
  /** Orbits per minute, -4..4 (negative = retrograde). */
  speed: number;
}

/** K14: one accessory the planet wears (see `ACCESSORIES`). */
export interface Accessory {
  /** Which accessory, e.g. "top-hat". A planet wears each kind at most once. */
  kind: string;
  /** Its main colour; null follows the palette's accent. */
  color: Hex | null;
  /** A jaunty tilt to the side, in turns, -0.08..0.08. */
  tilt: number;
}

/** 0.4: the shape of the planet's body when it is not a plain ball. */
export interface PlanetForm {
  /** Which form, e.g. "egg" (see `FORMS`). */
  kind: string;
  /** How far from the ball it goes, 0..1. */
  amount: number;
}

/** 0.4: real land on the planet: heights the town, the roads and the rivers follow. */
export interface Terrain {
  /** Which land, e.g. "mountains" (see `TERRAINS`). */
  kind: string;
  /** How high it rises, 0..1. */
  height: number;
  /** Share of the surface under the sea, 0 (no sea) .. 0.8. */
  sea: number;
}

/** A primitive parameter value. Families validate their own parameters later. */
export type ParamValue = number | string | boolean;

/** One object in the planet's scene tree: a family generator (or a sketch), where it stands, how it is turned and coloured, how it moves and what sits in its slots. */
export interface PlanetNode {
  /** Short id, unique within the recipe. */
  id: string;
  /** Exactly one of `family` or `sketch` is set. */
  family?: string;
  sketch?: string;
  /** For sketch nodes: how the drawing becomes 3D. */
  convert?: string;
  /** For sketch nodes: how much to tidy the drawing, 0 (raw) .. 1 (fully tidied). */
  tidy?: number;
  /** For sketch nodes: the recognised class the user confirmed, e.g. "butterfly". */
  class?: string;
  params: Record<string, ParamValue>;
  /** Surface position as [longitude, latitude] in 0..1. Absent for nodes that sit in a slot. */
  at?: [number, number];
  /** Rotation around the surface normal, in turns 0..1. */
  rot: number;
  /** Size factor, `LIMITS.scaleMin`..`LIMITS.scaleMax`. */
  scale: number;
  /** Named colour slots, e.g. { main: "#B5673A", trim: "#C9A24E" }. */
  colors: Record<string, Hex>;
  material?: string;
  motion: string[];
  /** Child nodes placed in this node's slots, e.g. { top: ["n4", "n5"] }. */
  slots: Record<string, string[]>;
  /**
   * Set when the user changed this node by hand. "Mix again" keeps such nodes exactly as they
   * are and places the new ones around them.
   */
  kept?: boolean;
  /**
   * For connectors (pipes): the ids of the two nodes this one joins. A connector has no `at`;
   * its path is worked out from its two ends, so it follows them when they move.
   */
  link?: [string, string];
}

/** A drawing kept in the recipe: strokes, colours, widths and symmetry. */
export interface Sketch {
  /** Strokes as flat [x0, y0, x1, y1, ...] integer coordinates on a 0..1000 grid. */
  strokes: number[][];
  /** Optional colour per stroke. */
  colors: (Hex | null)[];
  /** Stroke widths on the same grid, 1..60. */
  widths: number[];
  /** Mirror axis found or chosen for the drawing. */
  sym: string;
}

/** One step of the poke show: at time `t`, node `node` does `do`. */
export interface ShowCue {
  /** Seconds from the start of the poke show, 0..12. */
  t: number;
  node: string;
  /** Action name, e.g. "whistle", "loop", "flash". */
  do: string;
}

/**
 * A road, trail or river drawn on the surface (K12c). It lies flat on the hull as a thin ribbon.
 *
 * The points are stored, not a rule to make them: a path the mixer laid and a path drawn by
 * hand are kept the same way, so a later, better path finder never changes an old planet.
 */
export interface PlanetPath {
  /** Short id, unique among the paths ("w1", "w2", …). */
  id: string;
  /** "road", "trail" or "river" (see `PATH_KINDS`; plug-ins can register more). */
  kind: string;
  /** Points along the path as [longitude, latitude] in 0..1, on the recipe grid. At least two. */
  pts: [number, number][];
  /** Width in planet units, `LIMITS.pathWidthMin`..`LIMITS.pathWidthMax`. */
  width: number;
  /** Colour; null follows the kind and the palette. */
  color: Hex | null;
  /**
   * The objects the two ends are tied to (null: a loose end). A tied end starts at the edge of
   * its object, so the path follows the object when it moves.
   */
  ends?: [string | null, string | null];
  /** Set when the path was drawn or changed by hand: "Mix again" keeps it. */
  kept?: boolean;
}

/** A whole planet as data. The same recipe always builds the same planet, on every device. Validate untrusted recipes with `validatePlanet()`. */
export interface PlanetRecipe {
  v: typeof RECIPE_VERSION;
  kind: 'planet';
  seed: number;
  name: string;
  by: string;
  /** Local birth time "YYYY-MM-DDTHH:mm", or null before birth. */
  born: string | null;
  /** Catalogue number of the planet this one was derived from. */
  from: string | null;
  mix: MixCards;
  palette: Palette;
  body: Body;
  atmosphere: Atmosphere;
  rings: Ring[];
  moons: Moon[];
  nodes: PlanetNode[];
  sketches: Record<string, Sketch>;
  show: ShowCue[];
  /**
   * K12c: roads, trails and rivers on the surface. Left out when there are none, so every planet
   * without paths has exactly the recipe (and share code) it had before paths existed.
   */
  paths?: PlanetPath[];
  /**
   * K15: the event the whole planet plays when poked, before the show's cues (see `EVENTS`,
   * e.g. "shatter"). Left out when there is none, so every planet without an event keeps the
   * recipe (and share code) it had before events existed.
   */
  event?: string;
  /**
   * K16: the names of the two planets this one was crossed from (the shelf's "Cross"); "?" for a
   * parent without a name. Left out for every planet that was not crossed. Like `name`, it does
   * not change the catalogue number.
   */
  parents?: [string, string];
  /**
   * 0.4: the parents' catalogue numbers without their prefix ("7K2M-QX4D"), in the order of
   * `parents`; an empty text for a parent that was not born yet (its number was not final). With
   * them a family tree finds the parents again even after they were renamed. Left out when neither
   * is known. Like `parents`, it does not change the catalogue number.
   */
  parentIds?: [string, string];
  /**
   * K14: what the whole planet wears (headphones, a hat, a scarf, …), at most
   * `LIMITS.accessories`, no two in the same place (`ACCESSORY_PLACES`). Left out when there are
   * none, so every planet without accessories keeps the recipe (and share code) it had before.
   */
  accessories?: Accessory[];
  /**
   * 0.4: the body's form. Left out for the plain ball, so every older planet keeps the recipe (and
   * share code) it had before forms existed.
   */
  form?: PlanetForm;
  /**
   * 0.4: the land. Left out for a smooth planet, so every older planet looks as it always did.
   */
  terrain?: Terrain;
  /**
   * K13: the content packs this planet takes something from, with the version it was made with
   * (see `loadPacks()`). Left out for a planet of built-in things. Like `name`, it does not change
   * the catalogue number.
   */
  packs?: PackRef[];
  /** Unknown fields from newer versions or extensions, kept as-is (size-limited). */
  extra: Record<string, unknown>;
}

/** Hard limits enforced by the validator. */
export const LIMITS = {
  nameMax: 24,
  byMax: 32,
  extraColors: 4,
  rings: 3,
  moons: 4,
  nodes: 400,
  movingNodes: 60,
  motionsPerNode: 4,
  paramsPerNode: 24,
  colorsPerNode: 4,
  slotsPerNode: 8,
  childrenPerSlot: 12,
  sketches: 12,
  strokesPerSketch: 64,
  pointsPerSketch: 2000,
  showCues: 32,
  showSeconds: 12,
  /** Size factor range of a node. */
  scaleMin: 0.5,
  scaleMax: 2,
  /** Objects standing in one surface cell (see `core/cells.ts`); slot children and connectors do not count. */
  cellCap: 3,
  /** Levels of slots: a table holding a crate holding a pot is depth 2 (the table is 0). */
  stackDepth: 4,
  /** Connectors that may end at one node. */
  linksPerNode: 4,
  /** Living creatures (K7: cats, birds, …) on one planet; each is posed every frame. */
  creatures: 12,
  /** K12c: paths (roads, trails, rivers) on one planet. */
  paths: 16,
  /** Points of one path. */
  pointsPerPath: 64,
  /** Points of all paths together. */
  pathPoints: 512,
  /** Width range of a path, in planet units. */
  pathWidthMin: 0.006,
  pathWidthMax: 0.04,
  /** K14: accessories one planet wears. */
  accessories: 4,
  /** Largest tilt of an accessory, in turns. */
  accessoryTilt: 0.08,
  /** 0.4: largest share of the surface the sea may cover. */
  seaMax: 0.8,
} as const;

/** The recipe a brand-new, unmixed planet starts from. */
export function defaultPlanet(seed = 1): PlanetRecipe {
  return {
    v: RECIPE_VERSION,
    kind: 'planet',
    seed: seed >>> 0,
    name: '',
    by: '',
    born: null,
    from: null,
    mix: {
      topic: 'tea-house',
      style: 'stone-clay',
      dweller: 'nobody',
      action: 'brews',
      mood: 'calm-morning',
      climate: 'stone',
      secret: 'none',
      tempo: 0.5,
    },
    palette: { main: '#8a6f5a', accent: '#e8c27a', extra: [] },
    body: { material: 'rock', size: 'mid', wear: 0.3 },
    atmosphere: { glow: 0.35, clouds: 0, tint: null },
    rings: [],
    moons: [],
    nodes: [],
    sketches: {},
    show: [],
    extra: {},
  };
}
