/**
 * Derived facts: everything on the birth card that is computed from the recipe instead of
 * being chosen. The same recipe always gives the same facts, on every device.
 *
 * Only the catalogue number depends on the birth time; the constellation, the physical
 * numbers and the temperament depend on the seed and the mixer cards alone, so they can be
 * shown live while the planet is still being built.
 */

import { dhypot } from './dmath';
import { TRAITS, TRAIT_WEIGHTS, type Trait } from './catalog';
import type { PlanetRecipe } from './recipe';
import { hash32, makeRng, mix32, subSeed } from './rng';
import type { Locale } from '../locales/types';

/** Crockford base32 without I, L, O, U: readable, no look-alike letters. */
export const CATALOG_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Options of `derive()`. */
export interface DeriveConfig {
  /** One to four capital letters in front of the catalogue number. Default "PL". */
  catalogPrefix?: string;
}

/** One star of a planet's constellation, on a 0..1000 grid, with its brightness. */
export interface Star {
  /** Position on a 0..1000 grid (y grows downwards, like SVG). */
  x: number;
  y: number;
  /** Brightness class, 1 (brightest) .. 3. */
  mag: 1 | 2 | 3;
}

/** A planet's own constellation: stars and the lines between them. */
export interface Constellation {
  stars: Star[];
  /** Lines between stars, as index pairs. */
  edges: [number, number][];
  /** Index of the brightest star. */
  lead: number;
  /** Indices into the locale's constellationAdjectives / constellationNouns. */
  adjective: number;
  noun: number;
}

/** Made-up physical facts of a planet for its birth card: diameter, day, year, temperature. */
export interface Physical {
  diameterKm: number;
  dayHours: number;
  yearDays: number;
  temperatureC: number;
}

/** Everything `derive()` works out for the birth card: catalogue number, constellation, sign, temperament, motto, physical facts and a one-line description. */
export interface BirthFacts {
  catalog: string;
  constellation: Constellation & { name: string };
  /** Zodiac index (0 = Aries) and name, or null before birth. */
  zodiac: { index: number; name: string } | null;
  physical: Physical;
  temperament: { traits: Trait[]; names: string[] };
  motto: string;
  description: string;
}

/** Stable JSON with sorted keys, so field order never changes the result. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * Catalogue number such as "PL · 7K3M-QX9A". It covers the planet itself and its birth
 * time, but not its name, maker, parents, packs or extension data: renaming a planet keeps its number.
 */
export function catalogNumber(r: PlanetRecipe, config: DeriveConfig = {}): string {
  const prefix = /^[A-Z]{1,4}$/.test(config.catalogPrefix ?? '') ? (config.catalogPrefix as string) : 'PL';
  const { name: _n, by: _b, from: _f, parents: _p, parentIds: _i, packs: _k, extra: _e, born, ...body } = r;
  const text = `${canonical(body)}|${born ?? ''}`;
  let a = hash32(text);
  let b = mix32(hash32(`planedaro:${text}`) ^ a);
  let out = '';
  for (let i = 0; i < 8; i++) {
    const src = i < 4 ? a : b;
    out += CATALOG_ALPHABET[src & 31];
    if (i < 4) a = Math.floor(a / 32);
    else b = Math.floor(b / 32);
    if (i === 3) out += '-';
  }
  return `${prefix} · ${out}`;
}

/** A small seeded constellation: 5 to 8 stars joined by a tree, sometimes with one loop. */
export function constellation(seed: number, words = 24): Constellation {
  const rng = makeRng(subSeed(seed, 'constellation'));
  const want = rng.range(5, 8);
  const stars: Star[] = [];
  const minDist = 170;
  for (let tries = 0; stars.length < want && tries < 400; tries++) {
    const x = rng.range(90, 910);
    const y = rng.range(90, 910);
    if (stars.every((s) => dhypot(s.x - x, s.y - y) >= minDist)) stars.push({ x, y, mag: 3 });
  }
  // Prim's minimum spanning tree: short, natural-looking lines.
  const dist = (i: number, j: number): number =>
    dhypot((stars[i] as Star).x - (stars[j] as Star).x, (stars[i] as Star).y - (stars[j] as Star).y);
  const inTree = [0];
  const edges: [number, number][] = [];
  while (inTree.length < stars.length) {
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (const i of inTree) {
      for (let j = 0; j < stars.length; j++) {
        if (inTree.includes(j)) continue;
        const d = dist(i, j);
        if (d < bestD) [bestD, best] = [d, [i, j]];
      }
    }
    if (!best) break;
    edges.push(best);
    inTree.push(best[1]);
  }
  // Optional extra line that closes a small loop.
  if (stars.length >= 5 && rng.chance(0.4)) {
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (let i = 0; i < stars.length; i++) {
      for (let j = i + 1; j < stars.length; j++) {
        if (edges.some(([a, b]) => (a === i && b === j) || (a === j && b === i))) continue;
        const d = dist(i, j);
        if (d < bestD) [bestD, best] = [d, [i, j]];
      }
    }
    if (best && bestD < 520) edges.push(best);
  }
  // The lead star is the one with the most lines (ties: the seed decides).
  const degree = stars.map((_, i) => edges.filter(([a, b]) => a === i || b === i).length);
  const order = rng.shuffle(stars.map((_, i) => i)).sort((i, j) => (degree[j] ?? 0) - (degree[i] ?? 0));
  const lead = order[0] ?? 0;
  order.forEach((i, rank) => {
    const s = stars[i] as Star;
    s.mag = rank === 0 ? 1 : rank <= 2 ? 2 : 3;
  });
  return { stars, edges, lead, adjective: rng.range(0, words - 1), noun: rng.range(0, words - 1) };
}

// First day of each sign, starting with Capricorn's second half in January.
const SIGN_STARTS: readonly [month: number, day: number, sign: number][] = [
  [1, 20, 10],
  [2, 19, 11],
  [3, 21, 0],
  [4, 20, 1],
  [5, 21, 2],
  [6, 21, 3],
  [7, 23, 4],
  [8, 23, 5],
  [9, 23, 6],
  [10, 23, 7],
  [11, 22, 8],
  [12, 22, 9],
];

/** Western (tropical) zodiac sign for a month (1..12) and day: 0 = Aries … 11 = Pisces. */
export function zodiacIndex(month: number, day: number): number {
  let sign = 9; // Capricorn until 19 January
  for (const [m, d, s] of SIGN_STARTS) if (month > m || (month === m && day >= d)) sign = s;
  return sign;
}

const CLIMATE_TEMP: Record<string, number> = {
  stone: 8,
  ocean: 17,
  ice: -62,
  desert: 44,
  forest: 21,
  gas: -125,
  lava: 470,
  crystal: -24,
};
const MOOD_TEMP: Record<string, number> = {
  'calm-morning': -2,
  'busy-noon': 4,
  'golden-dusk': 2,
  'night-lamp': -6,
  rainy: -4,
  festive: 1,
};
const SIZE_KM: Record<string, [number, number]> = {
  dwarf: [1800, 5800],
  mid: [6000, 16000],
  giant: [42000, 142000],
};

/** Diameter, day, year and temperature: playful but plausible numbers from the seed. */
export function physical(r: PlanetRecipe): Physical {
  const rng = makeRng(subSeed(r.seed, 'physical'));
  const [lo, hi] = SIZE_KM[r.body.size] ?? [6000, 16000];
  const gasBoost = r.mix.climate === 'gas' ? 1.6 : 1;
  const diameterKm = Math.round((rng.float(lo, hi) * gasBoost) / 10) * 10;
  const dayHours = Math.round(rng.float(5, 62) * 10) / 10;
  const yearDays = rng.range(80, 920);
  const temperatureC = Math.round(
    (CLIMATE_TEMP[r.mix.climate] ?? 10) + (MOOD_TEMP[r.mix.mood] ?? 0) + rng.float(-8, 8),
  );
  return { diameterKm, dayHours, yearDays, temperatureC };
}

/** Top three traits from the mixer cards; ties are broken by the seed. */
export function temperament(r: PlanetRecipe): Trait[] {
  const score = new Map<Trait, number>(TRAITS.map((t) => [t, 0]));
  for (const card of [r.mix.topic, r.mix.style, r.mix.dweller, r.mix.action, r.mix.mood]) {
    const w = TRAIT_WEIGHTS[card];
    if (!w) continue;
    for (const [t, n] of Object.entries(w) as [Trait, number][]) score.set(t, (score.get(t) ?? 0) + n);
  }
  const rng = makeRng(subSeed(r.seed, 'temperament'));
  return rng
    .shuffle(TRAITS)
    .sort((a, b) => (score.get(b) ?? 0) - (score.get(a) ?? 0))
    .slice(0, 3);
}

const nameOf = (table: Record<string, string>, id: string): string => table[id] ?? id;

/** All birth-card facts for a recipe, in one language. */
export function derive(r: PlanetRecipe, locale: Locale, config: DeriveConfig = {}): BirthFacts {
  const words = Math.min(locale.constellationAdjectives.length, locale.constellationNouns.length) || 1;
  const c = constellation(r.seed, words);
  const adjective = locale.constellationAdjectives[c.adjective] ?? '';
  const noun = locale.constellationNouns[c.noun] ?? '';
  let zodiac: BirthFacts['zodiac'] = null;
  if (r.born) {
    const index = zodiacIndex(Number(r.born.slice(5, 7)), Number(r.born.slice(8, 10)));
    zodiac = { index, name: locale.zodiac[index] ?? '' };
  }
  const traits = temperament(r);
  const lead = traits[0] ?? 'calm';
  const motto = locale.mottos[lead][r.seed & 1] ?? locale.mottos[lead][0];
  const n = locale.names;
  const description = locale.describe({
    name: r.name,
    size: nameOf(n.sizes, r.body.size),
    climate: nameOf(n.climates, r.mix.climate),
    style: nameOf(n.styles, r.mix.style),
    topic: nameOf(n.topics, r.mix.topic),
    dweller: r.mix.dweller === 'nobody' ? null : nameOf(n.dwellers, r.mix.dweller),
    action: nameOf(n.actions, r.mix.action),
    moons: r.moons.length,
    rings: r.rings.length,
    objects: r.nodes.length,
  });
  return {
    catalog: catalogNumber(r, config),
    constellation: { ...c, name: locale.constellationName(adjective, noun) },
    zodiac,
    physical: physical(r),
    temperament: { traits, names: traits.map((t) => locale.traits[t]) },
    motto,
    description,
  };
}
