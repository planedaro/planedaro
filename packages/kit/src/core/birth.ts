/**
 * Birth: the moment a planet gets its birth time and, with it, a fixed catalogue number.
 *
 * Editing a planet later is not a new birth (the time and number stay), so `birth()` never
 * touches a planet that is already born.
 */
import type { PlanetRecipe } from './recipe';

const pad = (n: number) => (n < 10 ? `0${n}` : String(n));

/** Local time as "YYYY-MM-DDTHH:mm" (the format `born` uses; no time zone is stored). */
export function localStamp(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Returns the recipe born at `now` (default: this moment, local time). A planet that is already
 * born is returned unchanged. The input is never modified.
 */
export function birth(r: PlanetRecipe, now: Date = new Date()): PlanetRecipe {
  if (r.born) return r;
  return { ...r, born: localStamp(now) };
}
