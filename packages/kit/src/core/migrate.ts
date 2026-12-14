/**
 * Schema migrations. Each step upgrades a raw recipe object by one version.
 * Older share links keep working because every recipe passes through here before validation.
 *
 * v2 is the first public schema; there is nothing to migrate yet. When v3 arrives, add a
 * `2: (r) => ...` step that returns a v3-shaped object, and bump RECIPE_VERSION.
 */
import { RECIPE_VERSION } from './recipe';

type Raw = Record<string, unknown>;
type Step = (r: Raw) => Raw;

const STEPS: Record<number, Step> = {};

/** Upgrades a raw recipe from an older recipe version to the current one, reporting each change through `warn`. */
export function migrate(raw: Raw, warn: (w: string) => void): Raw {
  let r = raw;
  let v = typeof r.v === 'number' && Number.isInteger(r.v) ? r.v : RECIPE_VERSION;
  if (v > RECIPE_VERSION) {
    warn(`recipe is from a newer version (v${v}); unknown fields are kept in extra`);
    return r;
  }
  while (v < RECIPE_VERSION) {
    const step = STEPS[v];
    if (!step) {
      warn(`no migration from v${v}; reading as v${RECIPE_VERSION}`);
      break;
    }
    r = step(r);
    v++;
  }
  return r;
}
