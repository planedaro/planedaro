/**
 * @planedaro/kit/galaxy — the galaxy view (K9): centre, dust, stars and planets on orbits with
 * four levels of detail. Recipes, codes and orbit maths are in `@planedaro/kit/core`
 * (`mixGalaxy`, `encodeGalaxy`, `orbitPosition`, …) so a server can read a galaxy without three.js.
 */
export { createGalaxyView, GALAXY_PLANET_SIZE, GALAXY_DETAIL, MID_CACHE } from './view';
export type { GalaxyView, GalaxyViewOptions, GalaxyViewStats } from './view';
export { makeCenter, CENTER_SHOW_SECONDS, type Center, type CenterPart } from './center';
export { makeDust, dustRadius, type Dust, type DustOptions } from './dust';
export { spriteCloud, type SpriteCloud, type SpriteCloudOptions } from './sprites';
export {
  assignLods,
  lodForSize,
  screenDiameter,
  LruCache,
  LOD_UP,
  LOD_HYSTERESIS,
  LOD_ORDER,
  NEAR_LIMIT,
  BUILT_CACHE,
  type Lod,
  type LodInput,
} from './lod';
export { glowTexture, streakTexture, glowSprite, glowMaterial } from './glow';
