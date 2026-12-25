/**
 * @planedaro/kit/packs/cute — the cute and toy pack (K17): sweets to live in, toys, small friends and
 * faces for the whole planet, with four styles (pastel clay, plush, candy, toy blocks) and three
 * topics. Load it when a planet asks for it:
 *
 *   offerPack('cute', () => import('@planedaro/kit/packs/cute'));
 *
 * `@planedaro/kit/element` already does this for `<planedaro-planet>` and `<planedaro-galaxy>`.
 */
import type { MaterialRole } from '../../mixer/styles';
import type { PackFamily, PlanetPack } from '../../planet/packs';
import { BUILDERS } from './builders';
import { COATS, CREATURES } from './creatures';
import { FACES } from './faces';
import { NAMES } from './names';
import { FLAVOUR_ROLE } from './parts';
import { SPECS } from './specs';
import { CANDY, CLAY_PASTEL, PLUSH, TOY_BLOCK } from './styles';
import { CANDY_LAND, CUDDLE_MEADOW, TOY_ROOM } from './topics';

/** Families whose own colour changes something else than their flavoured part. */
const MAIN: Record<string, MaterialRole> = {
  'gingerbread-house': 'wood',
  'toy-castle': 'wallAlt',
  'star-lamp': 'wallAlt',
  cloud: 'wallAlt',
  carousel: 'roof',
};

const ACTIONS: Record<string, readonly string[]> = {
  'cake-house': ['puff'],
  'gingerbread-house': ['puff'],
  'ice-cream-tower': ['shake'],
  'mushroom-house': ['puff'],
  'toy-castle': ['chime'],
  carousel: ['chime'],
  'toy-train': ['puff'],
  'toy-drum': ['chime'],
  'star-lamp': ['blink'],
  'heart-tree': ['shake'],
  pinwheel: ['shake'],
  'balloon-dog': ['shake'],
};

const family = (spec: (typeof SPECS)[number]): PackFamily => {
  const { id } = spec;
  const coats = (COATS as Record<string, PackFamily['coats']>)[id];
  return {
    spec,
    build: (BUILDERS[id] ?? CREATURES[id])!,
    main: MAIN[id] ?? FLAVOUR_ROLE,
    ...(id === 'snow-globe' ? { clearGlass: true } : {}),
    ...(coats ? { coats } : {}),
    ...(ACTIONS[id] ? { actions: ACTIONS[id] } : {}),
  };
};

/** The cute and toy pack: 34 objects, 8 friends, 4 faces, 4 styles and 3 topics. */
export const CUTE_PACK: PlanetPack = {
  id: 'cute',
  version: '1.0.0',
  families: SPECS.map(family),
  styles: [CLAY_PASTEL, PLUSH, CANDY, TOY_BLOCK],
  topics: [CANDY_LAND, TOY_ROOM, CUDDLE_MEADOW],
  accessories: FACES,
  bodyMaterials: ['sugar-gloss', 'toy-plastic'],
  names: NAMES,
};

export default CUTE_PACK;
