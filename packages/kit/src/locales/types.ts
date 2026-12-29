import type { Trait } from '../core/catalog';

/**
 * Everything user-facing that the kit writes: names of cards and ids, birth-card labels,
 * constellation names, mottos and the one-line description. Add a language by providing
 * another object of this shape (see tr.ts and en.ts) and passing it to the functions.
 */
export interface Locale {
  code: string;
  /** Display names for catalogue ids, grouped by list. Missing ids fall back to the id itself. */
  names: {
    topics: Record<string, string>;
    styles: Record<string, string>;
    dwellers: Record<string, string>;
    actions: Record<string, string>;
    moods: Record<string, string>;
    climates: Record<string, string>;
    secrets: Record<string, string>;
    sizes: Record<string, string>;
    bodyMaterials: Record<string, string>;
    families: Record<string, string>;
    conversions: Record<string, string>;
    motions: Record<string, string>;
    /** K12c: road, trail, river. */
    pathKinds: Record<string, string>;
    /** K15: events (see `EVENTS`). */
    events: Record<string, string>;
    /** K14: accessory names (see `ACCESSORIES`). */
    accessories: Record<string, string>;
    /** 0.4: body forms (see `FORMS`; the plain ball is `round`). */
    forms: Record<string, string>;
    /** 0.4: kinds of land (see `TERRAINS`; no terrain is `smooth`). */
    terrains: Record<string, string>;
    /** K14b: ring style names (see `RING_STYLES`). */
    ringStyles: Record<string, string>;
  };
  traits: Record<Trait, string>;
  /** Index 0 = Aries … 11 = Pisces. */
  zodiac: readonly string[];
  months: readonly string[];
  /** Constellation name parts; the name is built from one adjective and one noun. */
  constellationAdjectives: readonly string[];
  constellationNouns: readonly string[];
  /** Builds a constellation name from its parts (word order differs per language). */
  constellationName: (adjective: string, noun: string) => string;
  /** Two mottos per trait. */
  mottos: Record<Trait, readonly [string, string]>;
  /** Card labels. */
  labels: {
    birthCard: string;
    born: string;
    sign: string;
    constellation: string;
    diameter: string;
    day: string;
    year: string;
    moons: string;
    rings: string;
    temperature: string;
    temperament: string;
    motto: string;
    maker: string;
    /** K16: label before a crossed planet's parents. */
    parents: string;
    /** 0.4: label before the planet's land and form. */
    land: string;
    /** K14: label before what the planet wears. */
    wears: string;
    derivedFrom: string;
    none: string;
    /** Shown instead of the catalogue number before birth (K8). */
    notBorn: string;
    /** Name shown for a planet without a name (K8). */
    unnamed: string;
  };
  /** Text equivalent of the card's constellation drawing, e.g. "Little Lantern constellation, seven stars." (K8) */
  constellationAlt: (name: string, stars: number) => string;
  units: { km: string; hours: string; days: string; celsius: string };
  /** One-sentence description used for alt text and aria labels. */
  describe: (d: {
    name: string;
    size: string;
    climate: string;
    style: string;
    topic: string;
    dweller: string | null;
    action: string;
    moons: number;
    rings: number;
    objects: number;
  }) => string;
  /** Formats a birth time "YYYY-MM-DDTHH:mm" for the card. */
  formatBorn: (born: string) => string;
  /** K9: galaxy card labels, centre module names and the galaxy's one-sentence description. */
  galaxy: {
    card: string;
    planets: string;
    farthest: string;
    longestYear: string;
    core: string;
    crown: string;
    surround: string;
    dust: string;
    unnamed: string;
    /** Orbit radius unit (galaxy units) and the year unit (minutes for one turn). */
    units: { orbit: string; minutes: string };
    cores: Record<string, string>;
    crowns: Record<string, string>;
    surrounds: Record<string, string>;
    dustShapes: Record<string, string>;
    describe: (d: {
      name: string;
      planets: number;
      core: string;
      dust: string;
      names: readonly string[];
    }) => string;
  };
}
