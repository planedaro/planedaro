/**
 * The planet of the day (0.4): a planet that comes from a calendar date. Everyone who asks for the
 * same date gets the same planet, name and catalogue number included, with no server behind it.
 *
 * It depends on the date and the kit's version only: a content pack loaded on the page does not
 * change it (topics and styles come from the kit's own catalogue). A new version of the kit may mix
 * planets differently, so to keep a day's planet for good, keep its recipe or share code.
 */
import { STYLES, TOPICS } from '../core/catalog';
import { suggestName } from '../core/name';
import { hash32, makeRng, mix32, subSeed } from '../core/rng';
import type { PlanetRecipe } from '../core/recipe';
import { examplePlanet, mixPlanet, rollCards } from './mix';
import { availableStyles } from './styles';
import { rollLand } from './surface';
import { availableTopics } from './topics';

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (n: number, width: number) => String(n).padStart(width, '0');

/** A date as "YYYY-MM-DD", by the visitor's own calendar (the day their clock shows). */
export function dayKey(d: Date): string {
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1, 2)}-${pad(d.getDate(), 2)}`;
}

/** Whether a text is a real calendar day, "YYYY-MM-DD" ("2027-02-29" is not). */
export function isDay(day: string): boolean {
  const m = DAY.exec(day);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const long =
    mo === 2 ? (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28) : 30 + ((mo + (mo >> 3)) & 1);
  return mo >= 1 && mo <= 12 && d >= 1 && d <= long;
}

/** The day `by` days after (or before) another, "YYYY-MM-DD"; daylight saving never skips one. */
export function shiftDay(day: string, by: number): string {
  const m = DAY.exec(day);
  if (!m || !isDay(day)) throw new RangeError(`planedaro: "${day}" is not a day (YYYY-MM-DD)`);
  const d = new Date(0);
  d.setUTCFullYear(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Math.trunc(by));
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1, 2)}-${pad(d.getUTCDate(), 2)}`;
}

/** The seed a day's planet grows from. */
export function dailySeed(day: string): number {
  return mix32(hash32(`planedaro-day:${day}`));
}

/**
 * The planet of a day ("YYYY-MM-DD", see `dayKey()`), born at midnight of that day. Throws a
 * RangeError for a text that is not a real day.
 */
export function dailyPlanet(day: string): PlanetRecipe {
  if (!isDay(day)) throw new RangeError(`planedaro: "${day}" is not a day (YYYY-MM-DD)`);
  const seed = dailySeed(day);
  const rng = makeRng(subSeed(seed, 'daily'));
  // The kit's own topics and styles only, whatever packs this page has loaded.
  const own = (built: readonly string[], all: readonly string[]) => all.filter((id) => built.includes(id));
  const start = examplePlanet();
  const topic = rng.pick(own(availableTopics(), TOPICS));
  const style = rng.pick(own(availableStyles(), STYLES));
  const cards = rollCards(
    { mix: { ...start.mix, topic, style }, palette: start.palette },
    new Set(['topic', 'style']),
    seed,
  );
  const rings = rng.next();
  const moons = rng.next();
  const { recipe } = mixPlanet({
    seed,
    mix: cards.mix,
    palette: cards.palette,
    name: suggestName(seed),
    rings: rings < 0.6 ? 0 : rings < 0.9 ? 1 : 2,
    moons: moons < 0.5 ? 0 : moons < 0.85 ? 1 : 2,
    ...rollLand(seed, cards.mix.climate),
  });
  return { ...recipe, born: `${day}T00:00` };
}
