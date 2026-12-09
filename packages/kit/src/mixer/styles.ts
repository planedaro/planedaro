/**
 * Styles: the visual language a planet is built in. A style is data only. Object families
 * never know which style they wear; they ask the style for a material role ("wall", "trim"),
 * a bevel size, a detail density and a light colour.
 *
 * K3 ships one style, `steam-copper`. The other ids in `STYLES` stay listed (recipes may name
 * them) but are not available yet: the mixer falls back to an available style and says so.
 * Rules for each style are described in English in docs/styles/<id>.md.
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
export type MaterialRole = (typeof MATERIAL_ROLES)[number];

export interface RoleSpec {
  /** Painter id (see BODY_MATERIALS / registerPainter). */
  material: string;
  /** The role's own colour. */
  color: Hex;
  /** How far the colour moves towards the palette colour named in `from`, 0..1. */
  follow: number;
  from: 'main' | 'accent';
}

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
}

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
};

const SPECS = new Map<string, StyleSpec>([[STEAM_COPPER.id, STEAM_COPPER]]);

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
