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
    derivedFrom: string;
    none: string;
  };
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
}
