import type { EditResult } from '@planedaro/kit/edit';

/** Spots tried before giving up; the last ones lie about a quarter turn away, at the edge of the view. */
export const SPOTS = 400;

/** The refusals that are about the spot: something stands there, is linked across it, or crowds it. */
const TAKEN: ReadonlySet<string | undefined> = new Set(['overlap', 'cell-full', 'pipe-blocked']);

/**
 * Places something at `at`, or at the nearest free spot around it: a spiral outwards, so the
 * first spot that works is close to the one asked for. Only a taken spot moves on; any other
 * refusal (too many objects, for example) comes back at once.
 */
export function placeNear(
  at: readonly [number, number],
  place: (at: [number, number]) => EditResult,
): EditResult {
  let r = place([at[0], at[1]]);
  for (let k = 1; k <= SPOTS && !r.ok && TAKEN.has(r.reason); k++) {
    const ang = k * 2.399963;
    const d = 0.012 * Math.sqrt(k);
    const lat = Math.min(0.98, Math.max(0.02, at[1] + d * Math.sin(ang)));
    r = place([(at[0] + d * Math.cos(ang) + 1) % 1, lat]);
  }
  return r;
}
