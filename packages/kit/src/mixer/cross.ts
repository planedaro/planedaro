/**
 * Crossing two planets (K16): a child planet that carries something of both parents.
 *
 * The child is made at the level of cards and rules, never by melting two meshes together
 * (that always shows a seam): every mixer card comes from one parent or the other, the colours
 * are a blend of both palettes, rings, moons, the event and the accessories come from one of them, and the child's
 * town grows from its own topic rule. A seed decides which parent gives what, so the same parents
 * and seed always give the same child. Locked cards come from the parent the lock names;
 * `mutation` lets a few cards pick something new that neither parent had.
 *
 * Exact maths only (no Math.sin and friends), like the rest of the mixer.
 */
import { ACTIONS, CLIMATES, DWELLERS, MOODS, SECRETS } from '../core/catalog';
import type { Hex, MixCards, Palette, PlanetRecipe } from '../core/recipe';
import { parentId } from '../core/family';
import { makeRng, subSeed } from '../core/rng';
import { cleanName, validatePlanet } from '../core/validate';
import { mixPlanet, type MixResult } from './mix';
import { availableStyles } from './styles';
import { availableTopics } from './topics';

/** The cards a child takes from one parent or the other (tempo is blended, not picked). */
export const CROSS_CARDS = ['topic', 'style', 'dweller', 'action', 'mood', 'climate', 'secret'] as const;
/** One of the cards in `CROSS_CARDS`. */
export type CrossCard = (typeof CROSS_CARDS)[number];

/**
 * 0.4: what else a child inherits, beside its cards: the colours (a blend of both unless locked),
 * the form and land, the rings and moons, the accessories and the event.
 */
export const CROSS_PARTS = ['palette', 'land', 'sky', 'wear', 'event'] as const;
/** One of the parts in `CROSS_PARTS`. */
export type CrossPart = (typeof CROSS_PARTS)[number];

/** Options of `crossPlanets()`. */
export interface CrossOptions {
  /** Decides which parent gives what (and the child's own layout). */
  seed: number;
  /**
   * Cards and parts that must come from a given parent, e.g. `{ style: 'a', palette: 'b' }`. A
   * lock changes only what it names: the rest of the child stays the one the seed gives.
   */
  locks?: Partial<Record<CrossCard | CrossPart, 'a' | 'b'>>;
  /**
   * 0..1 (default 0): how much is new. At 0 every card is one of the parents'; at 1 about half of
   * the unlocked cards pick something neither parent had, and the colours drift further.
   */
  mutation?: number;
  /** Name of the child (default none: the user names it). */
  name?: string;
}

/** What `crossPlanets()` made: the child, and which parent (or `new`) gave each card. */
export interface CrossResult extends MixResult {
  from: Record<CrossCard, 'a' | 'b' | 'new'>;
}

/** The ids a card can take that the mixer can build. */
function choices(card: CrossCard): readonly string[] {
  switch (card) {
    case 'topic':
      return availableTopics();
    case 'style':
      return availableStyles();
    case 'dweller':
      return DWELLERS;
    case 'action':
      return ACTIONS;
    case 'mood':
      return MOODS;
    case 'climate':
      return CLIMATES;
    case 'secret':
      return SECRETS;
  }
}

const hexToRgb = (h: Hex): [number, number, number] => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];
const rgbToHex = (c: readonly number[]): Hex =>
  `#${c
    .map((x) =>
      Math.max(0, Math.min(255, Math.round(x)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}` as Hex;
/** Straight blend of two colours, `t` = 0 (a) … 1 (b). */
function blend(a: Hex, b: Hex, t: number): Hex {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex(x.map((v, i) => v + (y[i]! - v) * t));
}

/**
 * Makes a child of planets `a` and `b`. Both are validated first (they may come from a shelf or a
 * link); the child is a mixed recipe with `parents` set to the parents' names (or "?" when one
 * has none).
 */
export function crossPlanets(aIn: PlanetRecipe, bIn: PlanetRecipe, opts: CrossOptions): CrossResult {
  const a = validatePlanet(aIn).recipe;
  const b = validatePlanet(bIn).recipe;
  const seed = opts.seed >>> 0;
  const rng = makeRng(subSeed(seed, 'cross'));
  const mutation = Math.max(0, Math.min(1, Number.isFinite(opts.mutation) ? (opts.mutation as number) : 0));
  const mix: MixCards = { ...a.mix };
  const from = {} as Record<CrossCard, 'a' | 'b' | 'new'>;
  for (const card of CROSS_CARDS) {
    const lock = opts.locks?.[card];
    // Every draw is made for every card, locked or not, so a lock never shifts the other cards.
    const drawn = rng.chance(0.5) ? 'a' : 'b';
    const side: 'a' | 'b' = lock ?? drawn;
    const fresh = rng.chance(mutation * 0.5);
    const pickNew = rng.next();
    const parents = [a.mix[card], b.mix[card]];
    const others = choices(card).filter((x) => !parents.includes(x));
    if (!lock && fresh && others.length) {
      mix[card] = others[Math.floor(pickNew * others.length) % others.length]!;
      from[card] = 'new';
    } else {
      mix[card] = (side === 'a' ? a : b).mix[card];
      from[card] = side;
    }
  }
  const locks = opts.locks ?? {};
  /** The parent a part comes from: the locked one, else the one the seed picked. */
  const parentOf = (part: CrossPart, first: boolean) => ((locks[part] ? locks[part] === 'a' : first) ? a : b);
  // Tempo: somewhere between the two.
  mix.tempo = Math.round((a.mix.tempo + (b.mix.tempo - a.mix.tempo) * rng.float(0.25, 0.75)) * 100) / 100;

  // Colours: main and accent blended (each with its own mix), extras from both parents.
  const drift = mutation * 0.25;
  const t1 = rng.float(0.3, 0.7);
  const t2 = rng.float(0.3, 0.7);
  const palette: Palette = {
    main: blend(a.palette.main, b.palette.main, t1),
    accent: blend(a.palette.accent, b.palette.accent, t2),
    extra: [...a.palette.extra.slice(0, 2), ...b.palette.extra.slice(0, 2)],
  };
  if (drift > 0) {
    // A little of the other colour role: the accent leans to the main and back.
    palette.main = blend(palette.main, palette.accent, rng.float(0, drift));
    palette.accent = blend(palette.accent, a.palette.main, rng.float(0, drift));
  }

  // Locked colours are the parent's own, without a blend or a drift.
  if (locks.palette) {
    const own = (locks.palette === 'a' ? a : b).palette;
    palette.main = own.main;
    palette.accent = own.accent;
    palette.extra = [...own.extra];
  }

  const ringsFrom = parentOf('sky', rng.chance(0.5));
  const moonsFrom = parentOf('sky', rng.chance(0.5));
  const eventFrom = parentOf('event', rng.chance(0.5));
  // 0.4: the body and the land each come from one parent (their own random stream, so the cards
  // above stay as they were). Two smooth, round parents have a smooth, round child.
  const lr = makeRng(subSeed(seed, 'cross:land'));
  const form = parentOf('land', lr.chance(0.5)).form;
  const terrain = parentOf('land', lr.chance(0.5)).terrain;
  const made = mixPlanet({
    seed,
    mix,
    palette,
    name: opts.name ?? '',
    rings: ringsFrom.rings.length,
    moons: moonsFrom.moons.length,
    ...(form ? { form: { ...form } } : {}),
    ...(terrain ? { terrain: { ...terrain } } : {}),
  });
  const recipe = made.recipe;
  // Unlocked, the other parent's stands in for one that has none; a lock means "exactly like this one".
  const event = eventFrom.event ?? (locks.event ? undefined : (eventFrom === a ? b : a).event);
  if (event) recipe.event = event;
  // K14: the child dresses like one parent (drawn last, so the cards above stay as they were).
  const wearFrom = parentOf('wear', rng.chance(0.5));
  const wear =
    wearFrom.accessories?.length || locks.wear ? wearFrom.accessories : (wearFrom === a ? b : a).accessories;
  if (wear?.length) recipe.accessories = wear.map((x) => ({ ...x }));
  const label = (r: PlanetRecipe) => cleanName(r.name) || '?';
  recipe.parents = [label(a), label(b)];
  const ids: [string, string] = [parentId(a), parentId(b)];
  if (ids[0] || ids[1]) recipe.parentIds = ids;
  return { ...made, recipe, from };
}
