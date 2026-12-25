/**
 * Four styles. Every family of the kit wears them too. Clay and plush use the kit's own painters in
 * sweet colours; candy and toy blocks have a painter each (`sugar-gloss`, `toy-plastic`), which are
 * body materials as well:
 *
 *  - clay-pastel: hand-rolled modelling clay, matte and round;
 *  - plush: sewn felt, soft edges, button knots;
 *  - candy: shiny glazed sugar with gummy leaves;
 *  - toy-block: glossy plastic in clear primary colours, with studs.
 */
import type { Hex } from '../../core/recipe';
import type { FormSpec, RoleSpec, StyleSpec } from '../../mixer/styles';

const role = (material: string, color: Hex, follow: number, from: 'main' | 'accent' = 'main'): RoleSpec => ({
  material,
  color,
  follow,
  from,
});

const FORM: FormSpec = {
  shading: 'smooth',
  radial: 0,
  window: 'round',
  roofs: { gable: 'gable', hip: 'hip', dome: 'dome' },
  tops: { tank: 'tank', dome: 'dome', lookout: 'lookout' },
  studs: 'none',
  bands: 'band',
  crown: 'pompom',
  ornament: 'none',
  outline: 0,
  outlineColor: '#000000',
  glass: { day: 0.25, night: 2.6 },
};
const ROUND = { segments: 128, shading: 'smooth' as const };

export const CLAY_PASTEL: StyleSpec = {
  id: 'clay-pastel',
  roles: {
    wall: role('plaster', '#f7d9c4', 0.12),
    wallAlt: role('plaster', '#fbf3e6', 0.04),
    roof: role('plaster', '#f08f8f', 0.35),
    metal: role('plaster', '#8fc1e3', 0.12),
    trim: role('plaster', '#f7cf6b', 0.3, 'accent'),
    wood: role('plaster', '#c08a63', 0.05),
    foliage: role('plaster', '#93cfa0', 0.06),
    stone: role('plaster', '#c3b1e1', 0.08),
  },
  hulls: {
    stone: 'plaster',
    ocean: 'glaze',
    ice: 'glaze',
    desert: 'sand',
    forest: 'plaster',
    gas: 'gas-bands',
    lava: 'terracotta',
    crystal: 'frosted-glass',
  },
  hullRepeat: 2,
  bevel: 0.011,
  rivetSpacing: 0.026,
  detail: 0.35,
  light: '#ffdf9a',
  litWindows: 0.7,
  motion: { gear: 0.09, steam: 0.9 },
  form: { ...FORM, roofs: { gable: 'barrel', hip: 'hip', dome: 'dome' }, bands: 'none' },
  hull: ROUND,
  figurine: 'plaster',
};

export const PLUSH: StyleSpec = {
  id: 'plush',
  roles: {
    wall: role('felt', '#f3c9d3', 0.2),
    wallAlt: role('felt', '#fff6ea', 0.04),
    roof: role('felt', '#e87f9a', 0.35),
    metal: role('felt', '#86b6dd', 0.12),
    trim: role('felt', '#f6c560', 0.35, 'accent'),
    wood: role('felt', '#b98261', 0.06),
    foliage: role('felt', '#8dc596', 0.08),
    stone: role('felt', '#b9a6dc', 0.1),
  },
  hulls: {
    stone: 'felt',
    ocean: 'felt',
    ice: 'felt',
    desert: 'felt',
    forest: 'felt',
    gas: 'knit',
    lava: 'felt',
    crystal: 'felt',
  },
  hullRepeat: 3,
  bevel: 0.013,
  rivetSpacing: 0.028,
  detail: 0.45,
  light: '#ffd99a',
  litWindows: 0.65,
  motion: { gear: 0.07, steam: 0.7 },
  form: { ...FORM, studs: 'knot' },
  hull: ROUND,
  figurine: 'felt',
};

export const CANDY: StyleSpec = {
  id: 'candy',
  roles: {
    wall: role('sugar-gloss', '#ffc2d6', 0.15),
    wallAlt: role('sugar-gloss', '#fff7ee', 0.03),
    roof: role('sugar-gloss', '#ff5f86', 0.3),
    metal: role('sugar-gloss', '#5fc7ea', 0.1),
    trim: role('sugar-gloss', '#ffd447', 0.25, 'accent'),
    wood: role('sugar-gloss', '#a8643c', 0.04),
    foliage: role('frosted-glass', '#5fd6a0', 0.08),
    stone: role('sugar-gloss', '#b48cf0', 0.1),
  },
  hulls: {
    stone: 'gas-bands',
    ocean: 'sugar-gloss',
    ice: 'frosted-glass',
    desert: 'sand',
    forest: 'sugar-gloss',
    gas: 'gas-bands',
    lava: 'sugar-gloss',
    crystal: 'crystal',
  },
  hullRepeat: 1,
  bevel: 0.009,
  rivetSpacing: 0.024,
  detail: 0.5,
  light: '#fff0b8',
  litWindows: 0.75,
  motion: { gear: 0.12, steam: 1 },
  form: {
    ...FORM,
    tops: { tank: 'dome', dome: 'dome', lookout: 'lookout' },
    roofs: { gable: 'gable', hip: 'dome', dome: 'dome' },
  },
  hull: ROUND,
  figurine: 'sugar-gloss',
};

export const TOY_BLOCK: StyleSpec = {
  id: 'toy-block',
  roles: {
    wall: role('toy-plastic', '#f4f1ea', 0.05),
    wallAlt: role('toy-plastic', '#ffffff', 0),
    roof: role('toy-plastic', '#e23d3d', 0.15),
    metal: role('toy-plastic', '#2f7fd6', 0.06),
    trim: role('toy-plastic', '#ffc928', 0.15, 'accent'),
    wood: role('toy-plastic', '#e58a2e', 0.04),
    foliage: role('toy-plastic', '#3fae58', 0.05),
    stone: role('toy-plastic', '#8b62c9', 0.05),
  },
  hulls: {
    stone: 'toy-plastic',
    ocean: 'toy-plastic',
    ice: 'toy-plastic',
    desert: 'toy-plastic',
    forest: 'toy-plastic',
    gas: 'gas-bands',
    lava: 'toy-plastic',
    crystal: 'frosted-glass',
  },
  hullRepeat: 2,
  bevel: 0.004,
  rivetSpacing: 0.02,
  detail: 0.7,
  light: '#fff2c4',
  litWindows: 0.7,
  motion: { gear: 0.14, steam: 1 },
  form: {
    ...FORM,
    window: 'square',
    roofs: { gable: 'stepped', hip: 'stepped', dome: 'dome' },
    tops: { tank: 'stepped', dome: 'dome', lookout: 'lookout' },
    studs: 'rivet',
    crown: 'topiary',
  },
  hull: ROUND,
  figurine: 'toy-plastic',
};
