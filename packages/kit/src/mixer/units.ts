/**
 * The mixer's basic units: hull radius, clear gap and the recipe grid. Kept apart from mix.ts so
 * the modules mix.ts imports (paths, ways, route) can read them while mix.ts itself loads; mix.ts
 * exports them as before.
 */
import { quant } from '../core/validate';

/** Hull radius in planet units. Every size in the kit is relative to it. */
export const HULL_RADIUS = 0.95;

/** Same rounding as the validator, so a mixed recipe passes validation unchanged. */
export const grid = (x: number, step: number) => Math.round(quant(x, step) * 1e6) / 1e6 + 0;
/** Grid of recipe positions (same as the validator's). */
export const AT_STEP = 0.0005;

/** Clear ground left between two objects' footprints, in planet units. */
export const GAP = 0.006;
