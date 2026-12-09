/**
 * @planedaro/kit/core
 *
 * Recipes, validation, share codes, seeded randomness and derived facts.
 * This entry never imports three.js, so it also runs in Node (for example in a
 * GitHub Action that validates community recipes).
 *
 * Status: skeleton (milestone K0). The recipe schema lands in K1.
 */

/** Library version, kept in sync with package.json by the release script. */
export const VERSION = '0.0.0';

/** Current recipe schema version. Bumped only with a migration in place. */
export const RECIPE_VERSION = 2;
