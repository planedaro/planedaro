/**
 * The workshop's state and everything it does that needs no browser: mixing, rolling cards,
 * reading a planet back into cards, the shelf. Kept apart from the element so it can be tested
 * in Node (test/state.test.ts).
 */
import {
  birth,
  encodePlanet,
  FORMS,
  LIMITS,
  TERRAINS,
  type PlanetForm,
  type PlanetNode,
  type PlanetPath,
  type PlanetRecipe,
  type Terrain,
} from '@planedaro/kit/core';
import {
  CARDS,
  EXAMPLE_SEED,
  examplePlanet,
  mixPlanet,
  rollCards,
  rollLand,
  WATER_KINDS,
  WAYS,
  type CardName,
  type Cards,
  type Ways,
} from '@planedaro/kit/mixer';

/** Most rings and moons the workshop offers (the mixer's own limits). */
export const MAX_RINGS = 3;
export const MAX_MOONS = 4;

export interface WorkshopState {
  seed: number;
  cards: Cards;
  name: string;
  locks: ReadonlySet<CardName>;
  rings: number;
  moons: number;
  /** K12c: roads and rivers the mixer lays by itself (left out: none). Mix leaves it as it is. */
  ways?: Ways;
  /** 0.4: the body's form (left out: the round ball). */
  form?: PlanetForm;
  /** 0.4: the land (left out: smooth ground). */
  terrain?: Terrain;
  /** 0.4: true when Mix leaves form and land as they are. */
  landLocked?: boolean;
}

/** What the workshop shows: the state and the recipe made from it. */
export interface Made {
  state: WorkshopState;
  recipe: PlanetRecipe;
  /** The mixer's notes: cards not built yet, objects left out to stay within the budget. */
  notes: string[];
}

const clampUnit = (v: number, max = 1) => Math.max(0, Math.min(max, Math.round((v || 0) * 100) / 100));

/** What a land starts with when the user picks it from the list. */
export const NEW_FORM = 0.7;
export const NEW_LAND = { height: 0.7, sea: 0.3 };

const clampInt = (v: number, max: number) => Math.max(0, Math.min(max, Math.round(v || 0)));

/**
 * Mixes the state into a recipe. Same state, same recipe, in every browser. `keep` (K12b): the
 * nodes of the planet on show; the ones edited by hand (marked `kept`) stay where they are and
 * the new town grows around them. Without hand edits it changes nothing. `keepPaths` (K12c): the
 * paths on show; the ones drawn by hand stay.
 */
export function make(
  state: WorkshopState,
  keep: readonly PlanetNode[] = [],
  keepPaths: readonly PlanetPath[] = [],
): Made {
  const s: WorkshopState = {
    ...state,
    rings: clampInt(state.rings, MAX_RINGS),
    moons: clampInt(state.moons, MAX_MOONS),
  };
  if (state.ways !== undefined)
    s.ways = (WAYS as readonly string[]).includes(state.ways) ? state.ways : 'none';
  if (state.form)
    if ((FORMS as readonly string[]).includes(state.form.kind))
      s.form = { kind: state.form.kind, amount: clampUnit(state.form.amount) };
    else delete s.form;
  if (state.terrain)
    if ((TERRAINS as readonly string[]).includes(state.terrain.kind))
      s.terrain = {
        kind: state.terrain.kind,
        height: Math.max(0.05, clampUnit(state.terrain.height)),
        sea: clampUnit(state.terrain.sea, LIMITS.seaMax),
      };
    else delete s.terrain;
  const { recipe, notes } = mixPlanet({
    seed: s.seed >>> 0,
    mix: s.cards.mix,
    palette: s.cards.palette,
    name: s.name,
    rings: s.rings,
    moons: s.moons,
    keep,
    ways: s.ways ?? 'none',
    paths: keepPaths,
    ...(s.form ? { form: s.form } : {}),
    ...(s.terrain ? { terrain: s.terrain } : {}),
  });
  return { state: s, recipe, notes };
}

/** The sample planet "Buhar Dairesi" as a workshop state. */
export function sampleState(): WorkshopState {
  const r = examplePlanet();
  return {
    seed: EXAMPLE_SEED,
    cards: { mix: { ...r.mix }, palette: { ...r.palette, extra: [...r.palette.extra] } },
    name: r.name,
    locks: new Set(),
    rings: 0,
    moons: 0,
  };
}

/**
 * "Mix": a new seed, every card that is not locked rolled from it. Rings and moons are cards
 * of their own here (the kit's `rollCards` leaves them to the caller), rolled the same way. So are
 * the form and the land (0.4), which suit the climate; about one planet in seven stays a smooth ball.
 */
export function mixAgain(state: WorkshopState, seed: number): WorkshopState {
  const cards = rollCards(state.cards, state.locks, seed);
  // Rings and moons are rare on purpose: most planets get none.
  const r = ((seed >>> 0) % 997) / 997;
  const m = ((seed >>> 0) % 991) / 991;
  const { form, terrain, ...rest } = state;
  const smooth = ((seed >>> 0) % 983) / 983 < 0.15;
  const land = state.landLocked
    ? { ...(form ? { form } : {}), ...(terrain ? { terrain } : {}) }
    : smooth
      ? {}
      : rollLand(seed, cards.mix.climate);
  return {
    ...rest,
    ...land,
    seed: seed >>> 0,
    cards,
    rings: r < 0.7 ? 0 : r < 0.92 ? 1 : 2,
    moons: m < 0.55 ? 0 : m < 0.85 ? 1 : m < 0.97 ? 2 : 3,
  };
}

/** Rolls one card only, keeping the seed (so the planet's layout stays where it was). */
export function rollOne(state: WorkshopState, card: CardName, seed: number): WorkshopState {
  const others = new Set<CardName>(CARDS.filter((c) => c !== card));
  return { ...state, cards: rollCards(state.cards, others, seed) };
}

/** 0.4: rolls only the form and the land, for the climate on show. */
export function rollLandOnly(state: WorkshopState, seed: number): WorkshopState {
  const { form: _f, terrain: _t, ...rest } = state;
  return { ...rest, ...rollLand(seed, state.cards.mix.climate) };
}

/** 0.4: another form; null is the round ball. The amount stays when there was one. */
export function setForm(state: WorkshopState, kind: string | null): WorkshopState {
  const { form, ...rest } = state;
  return kind === null ? rest : { ...rest, form: { kind, amount: form?.amount ?? NEW_FORM } };
}

/** 0.4: another land; null is smooth ground. Height and sea stay when there was one. */
export function setLand(state: WorkshopState, kind: string | null): WorkshopState {
  const { terrain, ...rest } = state;
  return kind === null ? rest : { ...rest, terrain: { ...NEW_LAND, ...terrain, kind } };
}

/** Sets one card to a value the user picked. */
export function setCard(
  state: WorkshopState,
  card: Exclude<CardName, 'palette' | 'tempo'>,
  value: string,
): WorkshopState {
  return { ...state, cards: { ...state.cards, mix: { ...state.cards.mix, [card]: value } } };
}

export function toggleLock(state: WorkshopState, card: CardName): WorkshopState {
  const locks = new Set(state.locks);
  if (locks.has(card)) locks.delete(card);
  else locks.add(card);
  return { ...state, locks };
}

/**
 * A planet opened from a code or a file, as workshop state. The recipe itself is shown as it
 * is (it may hold objects placed by hand, which mixing again would not keep); the state lets
 * the cards show its values and mixes from there when a card changes.
 */
export function stateOf(r: PlanetRecipe): WorkshopState {
  return {
    seed: r.seed >>> 0,
    cards: { mix: { ...r.mix }, palette: { ...r.palette, extra: [...r.palette.extra] } },
    name: r.name,
    locks: new Set(),
    rings: clampInt(r.rings.length, MAX_RINGS),
    moons: clampInt(r.moons.length, MAX_MOONS),
    ...waysOf(r),
    ...(r.form ? { form: { ...r.form } } : {}),
    ...(r.terrain ? { terrain: { ...r.terrain } } : {}),
  };
}

/**
 * K12c: which roads and rivers the mixer laid on a planet, read from its paths (the ones not drawn
 * by hand), so mixing it again lays them again. Nothing when it has none.
 */
function waysOf(r: PlanetRecipe): { ways?: Ways } {
  const auto = (r.paths ?? []).filter((p) => !p.kept);
  const water = auto.some((p) => WATER_KINDS.includes(p.kind));
  const roads = auto.some((p) => !WATER_KINDS.includes(p.kind));
  if (!water && !roads) return {};
  return { ways: water && roads ? 'both' : water ? 'rivers' : 'roads' };
}

/** Gives the planet its birth time once (sharing, saving or putting it on the shelf). */
export function born(r: PlanetRecipe, now = new Date()): PlanetRecipe {
  return birth(r, now);
}

/** A share link: the page address with the planet code after `#`. */
export async function shareLink(r: PlanetRecipe, base: string): Promise<string> {
  const { code } = await encodePlanet(r);
  return `${base.replace(/#.*$/, '')}#${code}`;
}

// --- the shelf: planets kept in this browser (localStorage), never sent anywhere ---

export const SHELF_MAX = 24;

export interface ShelfItem {
  name: string;
  code: string;
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Reads the shelf. Anything broken or foreign in storage reads as an empty shelf. */
export function readShelf(store: KeyValueStore | null, key: string): ShelfItem[] {
  if (!store) return [];
  try {
    const raw: unknown = JSON.parse(store.getItem(key) ?? '[]');
    if (!Array.isArray(raw)) return [];
    const out: ShelfItem[] = [];
    for (const it of raw) {
      if (out.length >= SHELF_MAX) break;
      if (!it || typeof it !== 'object') continue;
      const { name, code } = it as Record<string, unknown>;
      if (typeof code !== 'string' || !code.startsWith('p2.') || code.length > 200_000) continue;
      out.push({ name: typeof name === 'string' ? name.slice(0, 80) : '', code });
    }
    return out;
  } catch {
    return [];
  }
}

/** Writes the shelf; false when the browser refuses (private mode, storage full). */
export function writeShelf(store: KeyValueStore | null, key: string, items: readonly ShelfItem[]): boolean {
  if (!store) return false;
  try {
    store.setItem(key, JSON.stringify(items.slice(0, SHELF_MAX)));
    return true;
  } catch {
    return false;
  }
}

/** Adds a planet; the same code twice is kept once. Returns null when the shelf is full. */
export function addToShelf(items: readonly ShelfItem[], item: ShelfItem): ShelfItem[] | null {
  if (items.some((it) => it.code === item.code)) return [...items];
  if (items.length >= SHELF_MAX) return null;
  return [...items, item];
}

export function removeFromShelf(items: readonly ShelfItem[], index: number): ShelfItem[] {
  return items.filter((_, i) => i !== index);
}

/**
 * Recipe without the parts that do not change the 3D planet (name, birth, maker), with object
 * keys sorted: a planet read back from a file or a code holds the same values with its keys in
 * another order, and it must not count as a new shape (that rebuilt the whole planet for nothing).
 */
export function shapeKey(r: PlanetRecipe): string {
  const { name: _n, born: _b, by: _by, ...rest } = r;
  return JSON.stringify(rest, (_k, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}
