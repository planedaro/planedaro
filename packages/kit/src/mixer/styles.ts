/**
 * Styles: the visual language a planet is built in. A style is data only. Object families
 * never know which style they wear; they ask the style for a material role ("wall", "trim"),
 * a bevel size, a detail density and a light colour.
 *
 * Colour and material are not enough to tell eight styles apart, so a style also carries a
 * shape language (`form`): edges, window and roof shapes, what rivets and floor bands become,
 * tree crowns, ink outlines. Families read these knobs; they still never name a style.
 *
 * K6b builds all eight styles of the catalogue. Rules for each style are described in English
 * in docs/styles/<id>.md.
 */
import type { Hex } from '../core/recipe';

/** The material roles every family can ask for. */
export const MATERIAL_ROLES = [
  'wall',
  'wallAlt',
  'roof',
  'metal',
  'trim',
  'wood',
  'foliage',
  'stone',
] as const;
/** A material role in a style (hull, wall, roof, metal, wood, glass, …). */
export type MaterialRole = (typeof MATERIAL_ROLES)[number];

/** How a style paints one role: painter id, colours and wear. */
export interface RoleSpec {
  /** Painter id (see BODY_MATERIALS / registerPainter). */
  material: string;
  /** The role's own colour. */
  color: Hex;
  /** How far the colour moves towards the palette colour named in `from`, 0..1. */
  follow: number;
  from: 'main' | 'accent';
}

/** Roof shapes a style can turn a house roof into. */
export type RoofKind = 'gable' | 'hip' | 'dome' | 'stepped' | 'spire' | 'barrel' | 'facet-dome';
/** Tower tops a style can turn a tower's `top` parameter into. */
export type TopKind = 'tank' | 'dome' | 'lookout' | 'spire' | 'stepped';

/**
 * The shape language of a style. Families read these knobs; every value keeps an object inside
 * the footprint and triangle cost its family promises (tested for every style).
 */
export interface FormSpec {
  /** 'flat' turns every part into flat facets (folded paper, cut crystal). */
  shading: 'smooth' | 'flat';
  /** Sides of round parts (towers, domes, drums, pots); 0 keeps each family's own count. */
  radial: number;
  /** Window openings. */
  window: 'square' | 'arch' | 'round' | 'tall' | 'slit';
  /** What a recipe's roof value becomes (the recipe keeps its value). */
  roofs: Record<'gable' | 'hip' | 'dome', RoofKind>;
  /** What a recipe's tower top becomes. */
  tops: Record<'tank' | 'dome' | 'lookout', TopKind>;
  /** What rivet markers become: rivets, wool knots (rivet-sized, in the trim material), or nothing. */
  studs: 'rivet' | 'knot' | 'none';
  /** Floor bands on walls and towers: trim bands, or none. */
  bands: 'band' | 'none';
  /** Tree crowns: lumpy leaves, folded facets, crystal shards, wool pompoms, clipped topiary. */
  crown: 'lump' | 'facet' | 'shard' | 'pompom' | 'topiary';
  /** Extra ornament on house fronts. */
  ornament: 'none' | 'fins';
  /** Ink outline thickness in planet units (0 = none) and its colour. */
  outline: number;
  outlineColor: Hex;
  /** Glow of lit windows by day and by night (night = the night-lamp mood). */
  glass: { day: number; night: number };
}

/** The hull: how round it is drawn (a faceted ball for paper and crystal worlds). */
export interface HullForm {
  /** Segments around (16..128); the triangle budget reserves 128. */
  segments: number;
  shading: 'smooth' | 'flat';
}

/** A style: materials per role, shape language and craft rules. */
export interface StyleSpec {
  id: string;
  roles: Record<MaterialRole, RoleSpec>;
  /** Hull painter per climate card. */
  hulls: Record<string, string>;
  /**
   * How many times the hull texture repeats around the planet. Hull painters paint one wrap;
   * repeating keeps plates, stones and tiles at the same scale as the objects standing on them.
   */
  hullRepeat: number;
  /** Rounded edge radius for boxes and rims, in planet units. */
  bevel: number;
  /** Distance between rivets along seams and bands. */
  rivetSpacing: number;
  /** 0 = plain, 1 = busy: more bands, rivets, window bars and pipe supports. */
  detail: number;
  /** Warm light colour of bulbs, lit windows and lanterns. */
  light: Hex;
  /** Share of windows that are lit at night, 0..1. */
  litWindows: number;
  /** Motion character: gear turns per second and steam puffs per second at tempo 0.5. */
  motion: { gear: number; steam: number };
  form: FormSpec;
  hull: HullForm;
  /** Painter of creatures' coats (default: cloth; the kit's own styles have theirs). */
  figurine?: string;
}

/** The shape language of steam-copper: what every family built before styles had a form. */
const CLASSIC_FORM: FormSpec = {
  shading: 'smooth',
  radial: 0,
  window: 'square',
  roofs: { gable: 'gable', hip: 'hip', dome: 'dome' },
  tops: { tank: 'tank', dome: 'dome', lookout: 'lookout' },
  studs: 'rivet',
  bands: 'band',
  crown: 'lump',
  ornament: 'none',
  outline: 0,
  outlineColor: '#000000',
  glass: { day: 0.08, night: 2.6 },
};
const ROUND_HULL: HullForm = { segments: 128, shading: 'smooth' };

/** The "steam-copper" style: riveted copper, brass and warm windows. */
export const STEAM_COPPER: StyleSpec = {
  id: 'steam-copper',
  roles: {
    wall: { material: 'brick', color: '#8f4a34', follow: 0.2, from: 'main' },
    wallAlt: { material: 'plaster', color: '#ddd2bd', follow: 0.12, from: 'accent' },
    roof: { material: 'roof-tiles', color: '#9b4b33', follow: 0.3, from: 'main' },
    metal: { material: 'copper-plates', color: '#b5673a', follow: 0.6, from: 'main' },
    trim: { material: 'brass', color: '#c9a24e', follow: 0.7, from: 'accent' },
    wood: { material: 'wood', color: '#6e4a2e', follow: 0.1, from: 'main' },
    foliage: { material: 'moss', color: '#5b7a39', follow: 0.12, from: 'main' },
    stone: { material: 'stone-plates', color: '#8a8378', follow: 0.1, from: 'main' },
  },
  // steam-copper plates its rocky worlds in copper; other grounds keep their own nature.
  hulls: {
    stone: 'copper-plates',
    ocean: 'ice-glass',
    ice: 'ice-glass',
    desert: 'sand',
    forest: 'moss',
    gas: 'gas-bands',
    lava: 'lava-crust',
    crystal: 'crystal',
  },
  hullRepeat: 3,
  bevel: 0.006,
  rivetSpacing: 0.018,
  detail: 0.75,
  light: '#ffbf6b',
  litWindows: 0.6,
  motion: { gear: 0.12, steam: 1.1 },
  form: CLASSIC_FORM,
  hull: ROUND_HULL,
};

const role = (material: string, color: Hex, follow: number, from: 'main' | 'accent' = 'main'): RoleSpec => ({
  material,
  color,
  follow,
  from,
});

/**
 * Ink: a pen drawing come to life. Cream paper, black ink outlines, hatching in the textures,
 * very few colours with one accent (trim follows the accent strongly). Plain, sharp boxes and
 * no rivets: the outline does the work, and the shells it needs fit the same triangle budget.
 */
export const INK: StyleSpec = {
  id: 'ink',
  roles: {
    wall: role('ink-paper', '#efe6d2', 0.08),
    wallAlt: role('ink-hatch', '#e6dcc6', 0.1),
    roof: role('ink-hatch', '#c9bfa9', 0.15),
    metal: role('ink-hatch', '#d6ccb6', 0.1),
    trim: role('ink-paper', '#2a2622', 0.55, 'accent'),
    wood: role('ink-hatch', '#bfb29a', 0.08),
    foliage: role('ink-hatch', '#b8c2a0', 0.2),
    stone: role('ink-paper', '#d9cfba', 0.05),
  },
  hulls: {
    stone: 'ink-hatch',
    ocean: 'ink-paper',
    ice: 'ink-paper',
    desert: 'ink-hatch',
    forest: 'ink-hatch',
    gas: 'ink-paper',
    lava: 'ink-hatch',
    crystal: 'ink-paper',
  },
  hullRepeat: 2,
  bevel: 0,
  rivetSpacing: 0.02,
  detail: 0.3,
  light: '#ffd27a',
  litWindows: 0.5,
  motion: { gear: 0.1, steam: 0.9 },
  form: {
    ...CLASSIC_FORM,
    radial: 12,
    studs: 'none',
    outline: 0.0035,
    outlineColor: '#1b1712',
  },
  hull: ROUND_HULL,
};

/**
 * Origami: folded paper. Flat facets everywhere (the hull too), crisp creases, no bevels, no
 * rivets; paper cones instead of domes, folded crowns on trees.
 */
export const ORIGAMI: StyleSpec = {
  id: 'origami',
  roles: {
    wall: role('folded-paper', '#efe9dc', 0.18),
    wallAlt: role('folded-paper', '#dfe7ea', 0.3, 'accent'),
    roof: role('folded-paper', '#c0533e', 0.55),
    metal: role('folded-paper', '#5d7c8f', 0.45),
    trim: role('folded-paper', '#e0b34a', 0.6, 'accent'),
    wood: role('folded-paper', '#a77d52', 0.2),
    foliage: role('folded-paper', '#5f8f55', 0.15),
    stone: role('folded-paper', '#cfc6b4', 0.1),
  },
  hulls: {
    stone: 'folded-paper',
    ocean: 'folded-paper',
    ice: 'folded-paper',
    desert: 'folded-paper',
    forest: 'folded-paper',
    gas: 'folded-paper',
    lava: 'folded-paper',
    crystal: 'folded-paper',
  },
  hullRepeat: 1,
  bevel: 0,
  rivetSpacing: 0.02,
  detail: 0.3,
  light: '#ffe0a3',
  litWindows: 0.5,
  motion: { gear: 0.1, steam: 0.8 },
  form: {
    ...CLASSIC_FORM,
    shading: 'flat',
    radial: 8,
    roofs: { gable: 'gable', hip: 'hip', dome: 'spire' },
    tops: { tank: 'spire', dome: 'spire', lookout: 'lookout' },
    studs: 'none',
    bands: 'none',
    crown: 'facet',
  },
  hull: { segments: 20, shading: 'flat' },
};

/**
 * Art deco: stepped silhouettes, marble and black lacquer, gold leaf trim, vertical fins on
 * house fronts, spires, tall windows, clipped topiary.
 */
export const ART_DECO: StyleSpec = {
  id: 'art-deco',
  roles: {
    wall: role('marble', '#e9e3d6', 0.1),
    wallAlt: role('lacquer', '#1f2a33', 0.35),
    roof: role('lacquer', '#1b2228', 0.3),
    metal: role('gold-leaf', '#c9a04a', 0.35, 'accent'),
    trim: role('gold-leaf', '#d4af5a', 0.4, 'accent'),
    wood: role('lacquer', '#3a2a22', 0.2),
    foliage: role('moss', '#3f6a4a', 0.1),
    stone: role('marble', '#cfc7b8', 0.05),
  },
  hulls: {
    stone: 'marble',
    ocean: 'ice-glass',
    ice: 'marble',
    desert: 'sand',
    forest: 'moss',
    gas: 'gas-bands',
    lava: 'lava-crust',
    crystal: 'crystal',
  },
  hullRepeat: 2,
  bevel: 0.002,
  rivetSpacing: 0.02,
  detail: 0.55,
  light: '#ffe6b8',
  litWindows: 0.7,
  motion: { gear: 0.14, steam: 0.9 },
  form: {
    ...CLASSIC_FORM,
    window: 'tall',
    roofs: { gable: 'stepped', hip: 'stepped', dome: 'dome' },
    tops: { tank: 'stepped', dome: 'spire', lookout: 'stepped' },
    studs: 'none',
    crown: 'topiary',
    ornament: 'fins',
  },
  hull: ROUND_HULL,
};

/**
 * Crystal: cut, faceted shapes with a cold inner light. Hexagonal prisms, spires, shard
 * crowns, frosted glass that glows a little even by day.
 */
export const CRYSTAL: StyleSpec = {
  id: 'crystal',
  roles: {
    wall: role('frosted-glass', '#cfe3ec', 0.25),
    wallAlt: role('crystal', '#a9c9e8', 0.3, 'accent'),
    roof: role('crystal', '#7a8fd0', 0.45),
    metal: role('crystal', '#8fb4d8', 0.4),
    trim: role('frosted-glass', '#e8f2ff', 0.2, 'accent'),
    wood: role('frosted-glass', '#9fb0c4', 0.2),
    foliage: role('crystal', '#7fd0c0', 0.25),
    stone: role('frosted-glass', '#b8c4d2', 0.1),
  },
  hulls: {
    stone: 'crystal',
    ocean: 'ice-glass',
    ice: 'ice-glass',
    desert: 'frosted-glass',
    forest: 'crystal',
    gas: 'gas-bands',
    lava: 'lava-crust',
    crystal: 'crystal',
  },
  hullRepeat: 2,
  bevel: 0,
  rivetSpacing: 0.02,
  detail: 0.35,
  light: '#9fe6ff',
  litWindows: 0.8,
  motion: { gear: 0.1, steam: 0.7 },
  form: {
    ...CLASSIC_FORM,
    shading: 'flat',
    radial: 6,
    window: 'slit',
    roofs: { gable: 'spire', hip: 'spire', dome: 'facet-dome' },
    tops: { tank: 'spire', dome: 'spire', lookout: 'spire' },
    studs: 'none',
    bands: 'none',
    crown: 'shard',
    glass: { day: 0.6, night: 2.8 },
  },
  hull: { segments: 40, shading: 'flat' },
};

/**
 * Stone and clay: hand-shaped adobe and fired terracotta with glazed roofs. Soft, generous
 * edges and arched windows, but measured proportions (not toy-like): no rivets, no bands.
 */
export const STONE_CLAY: StyleSpec = {
  id: 'stone-clay',
  roles: {
    wall: role('adobe', '#d8b48c', 0.15),
    wallAlt: role('terracotta', '#c2714f', 0.2),
    roof: role('glaze', '#3f7d86', 0.4, 'accent'),
    metal: role('glaze', '#b0643c', 0.3),
    trim: role('terracotta', '#a85a3c', 0.3, 'accent'),
    wood: role('wood', '#7a5236', 0.1),
    foliage: role('moss', '#6b8a3e', 0.12),
    stone: role('adobe', '#bfa88a', 0.08),
  },
  hulls: {
    stone: 'adobe',
    ocean: 'ice-glass',
    ice: 'ice-glass',
    desert: 'sand',
    forest: 'moss',
    gas: 'gas-bands',
    lava: 'lava-crust',
    crystal: 'crystal',
  },
  hullRepeat: 2,
  bevel: 0.009,
  rivetSpacing: 0.02,
  detail: 0.45,
  light: '#ffc47a',
  litWindows: 0.6,
  motion: { gear: 0.1, steam: 1 },
  form: {
    ...CLASSIC_FORM,
    window: 'arch',
    roofs: { gable: 'barrel', hip: 'hip', dome: 'dome' },
    studs: 'none',
    bands: 'none',
  },
  hull: ROUND_HULL,
};

/**
 * Neon night: dark matte bodies, glowing tubes along every band and roof edge, wet asphalt
 * underfoot. Its true look is at night; the tubes glow by day too.
 */
export const NEON_NIGHT: StyleSpec = {
  id: 'neon-night',
  roles: {
    wall: role('plaster', '#2b2e38', 0.15),
    wallAlt: role('brick', '#3a2f3a', 0.2),
    roof: role('wet-asphalt', '#24262e', 0.1),
    metal: role('wet-asphalt', '#30343f', 0.15),
    trim: role('neon-tube', '#ff4fb8', 0.75, 'accent'),
    wood: role('wet-asphalt', '#2c2a2a', 0.1),
    foliage: role('moss', '#2f4a3a', 0.1),
    stone: role('wet-asphalt', '#3a3d45', 0.05),
  },
  hulls: {
    stone: 'wet-asphalt',
    ocean: 'ice-glass',
    ice: 'ice-glass',
    desert: 'wet-asphalt',
    forest: 'moss',
    gas: 'gas-bands',
    lava: 'lava-crust',
    crystal: 'crystal',
  },
  hullRepeat: 3,
  bevel: 0.002,
  rivetSpacing: 0.02,
  detail: 0.5,
  light: '#7df0ff',
  litWindows: 0.75,
  motion: { gear: 0.16, steam: 1.2 },
  form: {
    ...CLASSIC_FORM,
    studs: 'none',
    glass: { day: 0.5, night: 3 },
  },
  hull: ROUND_HULL,
};

/**
 * Knit: wool and felt. Soft, padded edges, round buttonhole windows, wool knots instead of
 * rivets, pompom trees.
 */
export const KNIT: StyleSpec = {
  id: 'knit',
  roles: {
    wall: role('knit', '#c9785a', 0.35),
    wallAlt: role('felt', '#e8d7b8', 0.2),
    roof: role('knit', '#6c7fa8', 0.4, 'accent'),
    metal: role('felt', '#8a6e9a', 0.3),
    trim: role('felt', '#e2b552', 0.5, 'accent'),
    wood: role('felt', '#8a5f44', 0.15),
    foliage: role('knit', '#6f9a4f', 0.15),
    stone: role('felt', '#b9ab98', 0.1),
  },
  hulls: {
    stone: 'felt',
    ocean: 'knit',
    ice: 'felt',
    desert: 'felt',
    forest: 'knit',
    gas: 'knit',
    lava: 'felt',
    crystal: 'knit',
  },
  hullRepeat: 3,
  bevel: 0.01,
  rivetSpacing: 0.024,
  detail: 0.45,
  light: '#ffcf8a',
  litWindows: 0.6,
  motion: { gear: 0.08, steam: 0.8 },
  form: {
    ...CLASSIC_FORM,
    window: 'round',
    studs: 'knot',
    crown: 'pompom',
  },
  hull: ROUND_HULL,
};

const SPECS = new Map<string, StyleSpec>(
  [STEAM_COPPER, INK, ORIGAMI, ART_DECO, CRYSTAL, STONE_CLAY, NEON_NIGHT, KNIT].map((s) => [s.id, s]),
);

/** Styles the mixer can build in this version. */
export function availableStyles(): string[] {
  return [...SPECS.keys()];
}

/** The style spec for an id, or the first available style when the id is not built yet. */
export function styleSpec(id: string): StyleSpec {
  return SPECS.get(id) ?? STEAM_COPPER;
}

/** Adds or replaces a style (for sites and plug-ins). Register its id with `register({ styles })` too. */
export function registerStyle(spec: StyleSpec): void {
  SPECS.set(spec.id, spec);
}
