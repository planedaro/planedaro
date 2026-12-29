/**
 * Catalogue of ids used in recipes.
 *
 * RULE: new ids are only ever appended to the end of a list, and existing ids are never
 * renamed or reordered. Recipes and share codes from older versions depend on them.
 *
 * Each list can be extended at runtime with `register()` (see registry.ts), for example by
 * a site that adds its own families. Built-in ids always come first.
 */

/** Personality traits a planet can have. Derived from the mixer cards (see TRAIT_WEIGHTS). */
export const TRAITS = [
  'curious',
  'calm',
  'playful',
  'brave',
  'gentle',
  'stubborn',
  'dreamy',
  'diligent',
  'warm',
  'mysterious',
  'witty',
  'patient',
  'bold',
  'shy',
  'generous',
  'restless',
  'wise',
  'cheerful',
  'proud',
  'loyal',
  'inventive',
  'quiet',
  'festive',
  'wild',
] as const;
/** One of the temperament traits in `TRAITS`. */
export type Trait = (typeof TRAITS)[number];

/** Mixer card: what the planet is about. */
export const TOPICS = [
  'tea-house',
  'music',
  'lighthouse',
  'books',
  'code',
  'garden',
  'post',
  'observatory',
  'smithy',
  'station',
  'bakery',
  'radio',
  'theatre',
  'harbor',
  'clockwork',
  'school',
] as const;

/** Mixer card: the visual language (shapes, materials, detail density, motion style). */
export const STYLES = [
  'steam-copper',
  'ink',
  'origami',
  'art-deco',
  'crystal',
  'stone-clay',
  'neon-night',
  'knit',
] as const;

/** Mixer card: who lives there. */
export const DWELLERS = [
  'nobody',
  'cat',
  'robot',
  'bird',
  'fox',
  'fish',
  'owl',
  'snail',
  // K7 (appended)
  'dog',
] as const;

/** Mixer card: what the planet does (drives the poke show). */
export const ACTIONS = [
  'brews',
  'broadcasts',
  'watches',
  'grows',
  'mends',
  'carries',
  'plays',
  'writes',
] as const;

/** Mixer card: time of day and mood (light, colour temperature). */
export const MOODS = ['calm-morning', 'busy-noon', 'golden-dusk', 'night-lamp', 'rainy', 'festive'] as const;

/** Mixer card: what the ground is like. */
export const CLIMATES = ['stone', 'ocean', 'ice', 'desert', 'forest', 'gas', 'lava', 'crystal'] as const;

/** Mixer card: a hidden surprise that appears once when poked. */
export const SECRETS = [
  'none',
  'comet',
  'bottle-message',
  'tiny-ufo',
  'shooting-star',
  'fireflies',
  'secret-door',
  'whale-cloud',
] as const;

/** Planet sizes: dwarf, mid and giant. */
export const SIZES = ['dwarf', 'mid', 'giant'] as const;

/** Materials painted by the material painters: hulls first, then object surfaces. */
export const BODY_MATERIALS = [
  'rock',
  'stone-plates',
  'copper-plates',
  'paper',
  'ice-glass',
  'sand',
  'moss',
  'lava-crust',
  'crystal',
  'knit',
  'ink-paper',
  'gas-bands',
  // object surfaces (K2)
  'wood',
  'brick',
  'roof-tiles',
  'plaster',
  'brass',
  'canvas-cloth',
  // K6b (appended)
  'ink-hatch',
  'folded-paper',
  'marble',
  'lacquer',
  'gold-leaf',
  'frosted-glass',
  'terracotta',
  'glaze',
  'adobe',
  'felt',
  'wet-asphalt',
  'neon-tube',
] as const;

/** Object families: each one is a generator with its own parameters and slots. */
export const FAMILIES = [
  'house',
  'tower',
  'bridge',
  'fence',
  'pole',
  'tent',
  'greenhouse',
  'windmill',
  'tree',
  'bush',
  'flower',
  'rock',
  'desk',
  'chair',
  'shelf',
  'lamp',
  'book',
  'mug',
  'teapot',
  'pot',
  'sign',
  'flag',
  'antenna',
  'pipe',
  'stairs',
  'wagon',
  'balloon',
  'birdhouse',
  'lantern',
  'clock',
  'crate',
  // K6c hero families (appended)
  'telescope',
  'boat',
  'forge',
  'gramophone',
  'mailbox',
  // K6d (appended)
  'tools',
  // K7: the dwellers (living creatures) and a fish bowl (appended)
  'cat',
  'dog',
  'robot',
  'bird',
  'fox',
  'fish',
  'owl',
  'snail',
  'bowl',
] as const;

/**
 * Families that are living creatures (K7): built like every family, but posed every frame
 * (they walk, fly, swim or breathe) instead of standing still. A recipe may hold at most
 * `LIMITS.creatures` of them.
 */
export const CREATURE_FAMILIES = ['cat', 'dog', 'robot', 'bird', 'fox', 'fish', 'owl', 'snail'] as const;

const creatures = new Set<string>(CREATURE_FAMILIES);

/** Whether a family is a living creature (the validator limits how many a planet has). */
export function isCreatureFamily(id: string): boolean {
  return creatures.has(id);
}

/** Tells the validator that a pack's family is a living creature (`registerPack()` does it). */
export function registerCreatureFamily(id: string): void {
  creatures.add(id);
}

/** How a sketch becomes a 3D object. */
export const CONVERSIONS = ['extrude', 'lathe', 'inflate', 'paper'] as const;

/** Behaviours that can be attached to a node. */
export const MOTIONS = [
  'spin',
  'sway',
  'bob',
  'blink',
  'orbit',
  'flap',
  'steam',
  'smoke',
  'sparkle',
  'wave',
  'swing',
  'pulse',
] as const;

/**
 * K9: the 'orbit' motion circles an object around its own spot: radius in the object's own units
 * (it grows with the node's scale) and seconds for one round. Its footprint grows by the radius,
 * so an orbiting object never swings into a neighbour.
 */
export const ORBIT_MOTION = { radius: 0.012, seconds: 7 } as const;

/** Looks a planet ring can have. */
export const RING_STYLES = [
  'flat',
  'lined',
  'grainy',
  'dust',
  // K14b: chosen by hand (the mixer keeps to the first four, so old seeds keep their rings).
  'bulbs',
  'notes',
  'ticker',
  'paper',
  'yarn',
  'ice',
  'crystal',
  'flowers',
] as const;
/** The ring styles the mixer picks from: the four it has always had (see `RING_STYLES`). */
export const MIXED_RING_STYLES = RING_STYLES.slice(0, 4);
/** Kinds of moon: rock, ice, lava and crystal. */
export const MOON_KINDS = ['rock', 'ice', 'lava', 'crystal'] as const;
/** Mirror symmetry of a sketch: none, across x or across y. */
export const SYMMETRY = ['none', 'x', 'y'] as const;
/** Kinds of path on the surface (K12c): a road, a trail (footpath) and a river. */
export const PATH_KINDS = ['road', 'trail', 'river'] as const;

/**
 * K15: events, shows the whole planet plays when it is poked, before the show's cues: break
 * into pieces and come back together, turn to sparkling dust and gather again, grow from a
 * seed, shake in a quake; K15b: be pulled into a black hole and thrown back, stand under an
 * eclipse, a meteor shower or fireworks, live a day in seconds, pop out of a card. A recipe has at
 * most one (`PlanetRecipe.event`).
 */
export const EVENTS = [
  'shatter',
  'atomize',
  'sprout',
  'quake',
  'black-hole',
  'eclipse',
  'meteors',
  'day-night',
  'fireworks',
  'card-out',
] as const;

/**
 * 0.4: body forms besides the plain ball (`PlanetRecipe.form`): a wide cushion, an egg, a box with
 * round edges and a lumpy potato. Append only (a share code stores the id).
 */
export const FORMS = ['flat', 'egg', 'cube', 'lumpy'] as const;

/**
 * 0.4: kinds of land (`PlanetRecipe.terrain`): soft hills, mountain ranges, plateaus cut by gorges,
 * stepped terraces, craters and one great volcano. Append only.
 */
export const TERRAINS = ['hills', 'mountains', 'canyons', 'terraces', 'craters', 'volcano'] as const;

/**
 * K14: accessories the whole planet wears (`PlanetRecipe.accessories`), not standing in a
 * surface cell: headphones over the top, a hat on the north pole, a scarf round the equator.
 * Append only (a share code stores the id).
 */
export const ACCESSORIES = [
  'headphones',
  'earmuffs',
  'top-hat',
  'beanie',
  'crown',
  'party-hat',
  'wizard-hat',
  'flower-crown',
  'antennae',
  'scarf',
  'bow-tie',
  'glasses',
] as const;

/** Where an accessory sits on the planet. Two that share a place cannot be worn together. */
export type AccessoryPlace = 'head' | 'ears' | 'neck' | 'face' | 'features';

/** The places each accessory takes (headphones take the ears and, with their band, the head). */
export const ACCESSORY_PLACES: Record<string, readonly AccessoryPlace[]> = {
  headphones: ['ears', 'head'],
  earmuffs: ['ears', 'head'],
  'top-hat': ['head'],
  beanie: ['head'],
  crown: ['head'],
  'party-hat': ['head'],
  'wizard-hat': ['head'],
  'flower-crown': ['head'],
  antennae: ['head'],
  scarf: ['neck'],
  'bow-tie': ['neck'],
  glasses: ['face'],
};

/** The places an accessory takes; one added through the registry without a place takes none. */
export function accessoryPlaces(kind: string): readonly AccessoryPlace[] {
  return Object.hasOwn(ACCESSORY_PLACES, kind) ? ACCESSORY_PLACES[kind]! : [];
}

/**
 * How strongly each card points to each trait. Used by `temperament()`.
 * Missing entries count as 0. Values are small integers so ties are common and the seed decides.
 */
export const TRAIT_WEIGHTS: Record<string, Partial<Record<Trait, number>>> = {
  // topics
  'tea-house': { warm: 3, generous: 2, calm: 1 },
  music: { playful: 3, festive: 2, dreamy: 1 },
  lighthouse: { loyal: 3, patient: 2, brave: 1 },
  books: { wise: 3, quiet: 2, curious: 1 },
  code: { inventive: 3, diligent: 2, witty: 1 },
  garden: { gentle: 3, patient: 2, warm: 1 },
  post: { loyal: 2, diligent: 2, generous: 1 },
  observatory: { curious: 3, dreamy: 2, quiet: 1 },
  smithy: { stubborn: 2, diligent: 3, bold: 1 },
  station: { restless: 3, curious: 1, loyal: 1 },
  bakery: { warm: 3, cheerful: 2, generous: 1 },
  radio: { witty: 2, cheerful: 2, restless: 1 },
  theatre: { proud: 2, playful: 2, bold: 2 },
  harbor: { brave: 2, restless: 2, generous: 1 },
  clockwork: { patient: 2, inventive: 2, stubborn: 1 },
  school: { wise: 2, curious: 2, cheerful: 1 },
  // styles
  'steam-copper': { diligent: 2, inventive: 1 },
  ink: { witty: 2, quiet: 1 },
  origami: { gentle: 2, playful: 1 },
  'art-deco': { proud: 2, bold: 1 },
  crystal: { mysterious: 2, dreamy: 1 },
  'stone-clay': { patient: 2, stubborn: 1 },
  'neon-night': { wild: 2, festive: 1 },
  knit: { warm: 2, gentle: 1 },
  // dwellers
  nobody: { quiet: 2, mysterious: 1 },
  cat: { curious: 2, proud: 1 },
  robot: { diligent: 2, loyal: 1 },
  bird: { cheerful: 2, restless: 1 },
  fox: { witty: 2, bold: 1 },
  fish: { calm: 2, dreamy: 1 },
  owl: { wise: 2, quiet: 1 },
  snail: { patient: 3, shy: 1 },
  dog: { loyal: 2, cheerful: 1 },
  // actions
  brews: { warm: 2, generous: 1 },
  broadcasts: { bold: 2, cheerful: 1 },
  watches: { patient: 2, curious: 1 },
  grows: { gentle: 2, patient: 1 },
  mends: { diligent: 2, loyal: 1 },
  carries: { generous: 2, restless: 1 },
  plays: { playful: 2, festive: 1 },
  writes: { dreamy: 2, wise: 1 },
  // moods
  'calm-morning': { calm: 2 },
  'busy-noon': { restless: 2 },
  'golden-dusk': { dreamy: 2 },
  'night-lamp': { quiet: 1, mysterious: 1 },
  rainy: { shy: 1, calm: 1 },
  festive: { festive: 2 },
};
