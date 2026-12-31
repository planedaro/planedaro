/**
 * @planedaro/kit/core
 *
 * Recipes, validation, share codes, seeded randomness and derived facts.
 * This entry never imports three.js, so it also runs in Node (for example in a
 * GitHub Action that validates community recipes).
 */

/** Library version, kept in sync with package.json by the release script. */
export const VERSION = '0.3.0';

export * from './catalog';
export * from './registry';
export * from './packs';
export * from './rng';
export * from './noise';
export * from './dmath';
export * from './sphere';
export * from './cells';
export * from './recipe';
export * from './validate';
export * from './migrate';
export * from './codec';
export * from './derive';
export * from './birth';
export * from './name';
export * from './png';
export * from './file';
export * from './galaxy';
export * from './family';
