/**
 * Topic rules: what a planet about something is made of. A rule names a hero object, groups
 * of objects with counts and where they go, what fills the slots of furniture, and which
 * connectors (pipes, fences, bridges) tie objects together.
 *
 * K3 shipped `clockwork`; K6d adds the other 15 topics of the catalogue. `clockwork` is left
 * exactly as it was, so every clockwork planet mixes the same as before.
 */
import type { Params } from './families';

/**
 * Where a group is placed:
 *  - `front`: the town around the hero, on the side the viewer sees first,
 *  - `back`: a smaller settlement on the far side, so turning the planet finds something,
 *  - `near`: next to an object already placed (lanterns by doors, chairs at desks),
 *  - `any`: anywhere outside the polar caps,
 *  - `plaza` (K6d): close around the hero, for what the topic is about,
 *  - `hamlet` (K6d): one of two or three small neighbourhoods around the hero.
 */
export type Zone = 'front' | 'back' | 'near' | 'any' | 'plaza' | 'hamlet';

/** One kind of thing that can go into a slot. */
export interface FillItem {
  family: string;
  fixed?: Params;
  /** At most this many on one piece of furniture (a table holds one teapot). */
  max?: number;
}

/**
 * What goes into the slots of an object. Each slot takes one *set*, an arrangement that belongs
 * together (a reading desk: books, a lamp, a cup), laid out in order from one end and repeated
 * when the slot is longer. Every slot gets at least one item (a bare desk or shelf looks
 * unfinished) and fills up to a share of its capacity.
 */
export interface FillRule {
  sets: FillItem[][];
  /** Share of each slot's capacity to fill, rolled per slot (default 0.6..1). */
  share?: [number, number];
}

/**
 * The mood of a topic: the palettes and times of day "mix again" picks from for it, and the
 * planet's air (rim glow and cloud cover, kept in the recipe's `atmosphere`).
 */
export interface Atmosphere {
  palettes: { main: `#${string}`; accent: `#${string}` }[];
  moods: string[];
  glow: number;
  clouds: number;
}

/** One group a topic places: which family, how many, and where. */
export interface GroupRule {
  family: string;
  count: [number, number];
  zone: Zone;
  /** Parameter values fixed for this group (others are rolled). */
  fixed?: Params;
  /** Random scale range (default 1..1). */
  scale?: [number, number];
  /** For `near`: the families to stand next to (default: houses and towers). */
  near?: string[];
  /** For `near`: turn to face the object it stands next to (chairs at a desk, an audience). */
  face?: boolean;
  /** What goes into this object's slots. */
  fill?: FillRule;
}

/** Connectors between placed objects, laid only where the path is clear. */
export interface ConnectorRule {
  family: 'pipe' | 'fence' | 'bridge';
  /** Families at either end. */
  between: string[];
  count: [number, number];
}

/** The default poke show of a topic: the hero's action, then waves over groups. */
export interface ShowRule {
  hero: string;
  waves: { family: string; do: string; max: number }[];
}

/** A topic: its landmark, groups, fill sets, atmosphere and show. */
export interface TopicRule {
  id: string;
  /** The landmark at the centre of the front town. */
  hero: { family: string; fixed?: Params; fill?: FillRule; scale?: number };
  groups: GroupRule[];
  /** Number of pipes between buildings (only placed where a clear path exists). */
  pipes: [number, number];
  /** Other connectors (K6d). */
  connectors?: ConnectorRule[];
  /** Default show (K6d); without it the clockwork show is used. */
  show?: ShowRule;
  /** Palettes, times of day and air (K6d); without it the general dice are used. */
  atmosphere?: Atmosphere;
}

/** The "clockwork" topic: landmark, groups, fill sets and atmosphere. */
export const CLOCKWORK: TopicRule = {
  id: 'clockwork',
  hero: { family: 'clock', fixed: { kind: 'tower' } },
  groups: [
    { family: 'house', count: [5, 7], zone: 'front' },
    { family: 'tower', count: [2, 2], zone: 'front' },
    { family: 'house', count: [2, 3], zone: 'back' },
    { family: 'tower', count: [1, 1], zone: 'back' },
    { family: 'clock', count: [1, 2], zone: 'any', fixed: { kind: 'post' } },
    { family: 'lantern', count: [6, 9], zone: 'near' },
    { family: 'tree', count: [4, 6], zone: 'front', scale: [0.9, 1.15] },
    { family: 'tree', count: [6, 9], zone: 'any', scale: [0.9, 1.15] },
  ],
  pipes: [3, 5],
};

// --- K6d: the other 15 topics ------------------------------------------------------------------
// Composition: the hero stands at the front centre (big), the things the topic is about stand
// on a plaza around it (small), houses gather in two or three neighbourhoods around it
// (medium), connectors tie them together. Furniture is always filled with sets that belong
// together; chairs stand at desks and face them.

const cup: FillItem = { family: 'mug', fixed: { kind: 'cup' } };
const mug: FillItem = { family: 'mug', fixed: { kind: 'mug' } };
const teapot: FillItem = { family: 'teapot', max: 1 };
const book: FillItem = { family: 'book' };
const candle: FillItem = { family: 'lamp', fixed: { kind: 'candle' }, max: 1 };
const deskLamp: FillItem = { family: 'lamp', fixed: { kind: 'desk' }, max: 1 };
const oilLamp: FillItem = { family: 'lamp', fixed: { kind: 'oil' }, max: 1 };
const flower: FillItem = { family: 'flower', max: 1 };
const pot: FillItem = { family: 'pot' };

/** A table set for tea: the teapot in the middle of cups. Tables are set in full. */
const TEA_TABLE: FillRule = {
  sets: [
    [cup, teapot, cup],
    [teapot, cup, cup],
    [mug, teapot, mug],
  ],
  share: [1, 1],
};
/** A reading desk: books, a lamp, a cup. */
const READING_DESK: FillRule = {
  sets: [
    [book, candle, cup],
    [deskLamp, book, book],
    [book, cup, candle],
  ],
  share: [1, 1],
};
/** A work desk (code, radio): a desk lamp, a mug, a book. */
const WORK_DESK: FillRule = {
  sets: [
    [deskLamp, mug, book],
    [book, deskLamp, mug],
  ],
  share: [1, 1],
};
/** A workbench (smithy): an oil lamp, a mug, a book of notes. */
// A smith's bench: hammer and tongs (one of each per bench), a saw, a lamp to work by.
const hammer: FillItem = { family: 'tools', fixed: { kind: 'hammer' }, max: 1 };
const tongs: FillItem = { family: 'tools', fixed: { kind: 'tongs' }, max: 1 };
const saw: FillItem = { family: 'tools', fixed: { kind: 'saw' }, max: 1 };
const WORKBENCH: FillRule = {
  sets: [
    [hammer, tongs, oilLamp],
    [tongs, hammer, saw],
    [saw, hammer, mug],
  ],
  share: [1, 1],
};
/** A café table (bakery, garden): cups and a flower, sometimes a teapot. */
const CAFE_TABLE: FillRule = {
  sets: [
    [cup, flower, cup],
    [mug, teapot, flower],
  ],
  share: [1, 1],
};
/** Shelves of books, now and then a candle. */
const BOOKSHELF: FillRule = {
  sets: [
    [book, book, book, candle],
    [book, book, candle, book],
    [book, book, book, book],
  ],
  share: [0.6, 1],
};
/** Window boxes: pots and flowers on house sills. */
const SILL_PLANTS: FillRule = {
  sets: [
    [pot, { family: 'flower' }],
    [{ family: 'flower' }, pot],
  ],
  share: [0.5, 1],
};
/** Crates stacked two high, or a pot on the lid. */
// A pot on a crate lid. Not a second crate: a crate turned on the lid sticks out at the corners.
const CRATE_TOP: FillRule = { sets: [[pot]], share: [1, 1] };

const chairsAt = (count: [number, number], near = ['desk']): GroupRule => ({
  family: 'chair',
  count,
  zone: 'near',
  near,
  face: true,
});
const houses = (front: [number, number], back: [number, number], fill?: FillRule): GroupRule[] => [
  { family: 'house', count: front, zone: 'hamlet', scale: [0.9, 1], ...(fill ? { fill } : {}) },
  { family: 'house', count: back, zone: 'back', scale: [0.9, 1] },
];
const trees = (front: [number, number], any: [number, number]): GroupRule[] => [
  { family: 'tree', count: front, zone: 'hamlet', scale: [0.9, 1.15] },
  { family: 'tree', count: any, zone: 'any', scale: [0.9, 1.15] },
];

/** The "tea-house" topic: landmark, groups, fill sets and atmosphere. */
export const TEA_HOUSE: TopicRule = {
  id: 'tea-house',
  // A one-floor pavilion with a dome roof, flowers on its sills.
  hero: { family: 'house', fixed: { floors: 1, roof: 'dome', width: 0.22 }, fill: SILL_PLANTS, scale: 1.15 },
  groups: [
    { family: 'desk', count: [3, 4], zone: 'plaza', fixed: { kind: 'table' }, fill: TEA_TABLE },
    chairsAt([5, 7]),
    ...houses([3, 4], [2, 3], SILL_PLANTS),
    { family: 'lantern', count: [4, 6], zone: 'near' },
    { family: 'bush', count: [3, 5], zone: 'any' },
    ...trees([3, 5], [5, 7]),
  ],
  pipes: [0, 0],
  connectors: [{ family: 'fence', between: ['house'], count: [1, 2] }],
  show: {
    hero: 'puff',
    waves: [
      { family: 'teapot', do: 'puff', max: 4 },
      { family: 'lantern', do: 'blink', max: 4 },
      { family: 'tree', do: 'shake', max: 3 },
    ],
  },
  atmosphere: {
    palettes: [
      { main: '#b97a6a', accent: '#f0d29a' },
      { main: '#7a3b32', accent: '#d8b46a' },
      { main: '#6d7a3f', accent: '#e8c27a' },
    ],
    moods: ['golden-dusk', 'calm-morning'],
    glow: 0.4,
    clouds: 0.1,
  },
};

/** The "music" topic: landmark, groups, fill sets and atmosphere. */
export const MUSIC: TopicRule = {
  id: 'music',
  hero: { family: 'gramophone', fixed: { size: 1.4 }, scale: 1.3 },
  groups: [
    // An audience on chairs, turned to the gramophone.
    chairsAt([4, 6], ['gramophone']),
    { family: 'tent', count: [2, 2], zone: 'plaza', fixed: { kind: 'stall' } },
    { family: 'flag', count: [2, 4], zone: 'plaza' },
    ...houses([3, 4], [2, 3]),
    { family: 'lantern', count: [4, 6], zone: 'near', near: ['tent', 'house'] },
    { family: 'balloon', count: [2, 3], zone: 'any' },
    ...trees([2, 4], [5, 7]),
  ],
  pipes: [0, 0],
  show: {
    hero: 'chime',
    waves: [
      { family: 'flag', do: 'shake', max: 4 },
      { family: 'balloon', do: 'jump', max: 3 },
      { family: 'lantern', do: 'blink', max: 4 },
    ],
  },
  atmosphere: {
    palettes: [
      { main: '#3b4a6b', accent: '#e8c27a' },
      { main: '#7a3b32', accent: '#f0d29a' },
    ],
    moods: ['night-lamp', 'golden-dusk'],
    glow: 0.5,
    clouds: 0,
  },
};

/** The "lighthouse" topic: landmark, groups, fill sets and atmosphere. */
export const LIGHTHOUSE: TopicRule = {
  id: 'lighthouse',
  hero: { family: 'tower', fixed: { top: 'lookout', height: 0.34, shape: 'round' }, scale: 1.15 },
  groups: [
    { family: 'boat', count: [1, 2], zone: 'plaza', fixed: { kind: 'rowboat' } },
    { family: 'rock', count: [4, 6], zone: 'plaza' },
    ...houses([3, 4], [1, 2]),
    { family: 'boat', count: [0, 1], zone: 'any', fixed: { kind: 'sailboat' } },
    { family: 'rock', count: [5, 8], zone: 'any' },
    { family: 'flag', count: [1, 2], zone: 'hamlet' },
    { family: 'lantern', count: [3, 5], zone: 'near' },
    { family: 'bush', count: [3, 5], zone: 'any' },
  ],
  pipes: [0, 0],
  connectors: [{ family: 'fence', between: ['house', 'tower'], count: [1, 3] }],
  show: {
    hero: 'beacon',
    waves: [
      { family: 'boat', do: 'wobble', max: 3 },
      { family: 'lantern', do: 'blink', max: 4 },
      { family: 'flag', do: 'shake', max: 2 },
    ],
  },
  atmosphere: {
    palettes: [
      { main: '#5f8f7e', accent: '#d4a64a' },
      { main: '#6b6f78', accent: '#c98b3a' },
    ],
    moods: ['night-lamp', 'calm-morning'],
    glow: 0.45,
    clouds: 0.5,
  },
};

/** The "books" topic: landmark, groups, fill sets and atmosphere. */
export const BOOKS: TopicRule = {
  id: 'books',
  // The library tower.
  hero: { family: 'tower', fixed: { top: 'dome', height: 0.32, shape: 'octagon' }, scale: 1.15 },
  groups: [
    { family: 'shelf', count: [3, 4], zone: 'plaza', fill: BOOKSHELF },
    { family: 'desk', count: [2, 3], zone: 'plaza', fixed: { kind: 'desk' }, fill: READING_DESK },
    chairsAt([2, 4]),
    ...houses([3, 4], [2, 3]),
    { family: 'lantern', count: [4, 6], zone: 'near' },
    ...trees([3, 4], [5, 7]),
  ],
  pipes: [0, 0],
  show: {
    hero: 'beacon',
    waves: [
      { family: 'book', do: 'chime', max: 4 },
      { family: 'shelf', do: 'shake', max: 3 },
      { family: 'lantern', do: 'blink', max: 3 },
    ],
  },
  atmosphere: {
    palettes: [
      { main: '#8a5a2b', accent: '#e0b25c' },
      { main: '#7a3b32', accent: '#d8b46a' },
    ],
    moods: ['night-lamp', 'golden-dusk'],
    glow: 0.35,
    clouds: 0,
  },
};

/** The "code" topic: landmark, groups, fill sets and atmosphere. */
export const CODE: TopicRule = {
  id: 'code',
  hero: { family: 'antenna', fixed: { kind: 'both', height: 0.24 }, scale: 1.2 },
  groups: [
    { family: 'desk', count: [3, 4], zone: 'plaza', fixed: { kind: 'workbench' }, fill: WORK_DESK },
    chairsAt([3, 4]),
    { family: 'pole', count: [3, 5], zone: 'front', fixed: { kind: 'telegraph' } },
    { family: 'sign', count: [1, 2], zone: 'plaza', fixed: { light: true } },
    ...houses([3, 4], [2, 3]),
    { family: 'lantern', count: [3, 5], zone: 'near' },
    ...trees([2, 3], [4, 6]),
  ],
  pipes: [0, 0],
  // Wires strung between the telegraph poles and the antenna.
  connectors: [{ family: 'fence', between: ['pole', 'antenna'], count: [2, 4] }],
  show: {
    hero: 'beacon',
    waves: [
      { family: 'pole', do: 'blink', max: 4 },
      { family: 'lamp', do: 'blink', max: 4 },
      { family: 'sign', do: 'chime', max: 2 },
    ],
  },
  atmosphere: {
    palettes: [
      { main: '#3b4a6b', accent: '#e8c27a' },
      { main: '#6b6f78', accent: '#c98b3a' },
    ],
    moods: ['night-lamp', 'busy-noon'],
    glow: 0.55,
    clouds: 0,
  },
};

/** The "garden" topic: landmark, groups, fill sets and atmosphere. */
export const GARDEN: TopicRule = {
  id: 'garden',
  hero: { family: 'greenhouse', fixed: { roof: 'arch', length: 0.16 }, scale: 1.15 },
  groups: [
    { family: 'flower', count: [8, 12], zone: 'plaza' },
    { family: 'bush', count: [4, 6], zone: 'plaza' },
    { family: 'desk', count: [1, 1], zone: 'plaza', fixed: { kind: 'table' }, fill: CAFE_TABLE },
    chairsAt([1, 2]),
    { family: 'birdhouse', count: [1, 2], zone: 'hamlet' },
    { family: 'windmill', count: [1, 1], zone: 'front' },
    ...houses([2, 3], [1, 2], SILL_PLANTS),
    { family: 'flower', count: [6, 9], zone: 'any' },
    ...trees([3, 5], [5, 8]),
  ],
  pipes: [0, 0],
  connectors: [{ family: 'fence', between: ['greenhouse', 'house', 'birdhouse'], count: [1, 3] }],
  show: {
    hero: 'blink',
    waves: [
      { family: 'flower', do: 'shake', max: 5 },
      { family: 'windmill', do: 'shake', max: 1 },
      { family: 'birdhouse', do: 'chime', max: 2 },
    ],
  },
  atmosphere: {
    palettes: [
      { main: '#6d7a3f', accent: '#d9a441' },
      { main: '#5f8f7e', accent: '#f0d29a' },
    ],
    moods: ['calm-morning', 'busy-noon'],
    glow: 0.3,
    clouds: 0.2,
  },
};

/** The "post" topic: landmark, groups, fill sets and atmosphere. */
export const POST: TopicRule = {
  id: 'post',
  // The post office: a two-floor house with mailboxes at its door.
  hero: { family: 'house', fixed: { floors: 2, roof: 'gable', width: 0.22 }, scale: 1.15 },
  groups: [
    { family: 'mailbox', count: [2, 3], zone: 'plaza' },
    { family: 'wagon', count: [1, 2], zone: 'plaza', fixed: { kind: 'cart' } },
    { family: 'pole', count: [3, 4], zone: 'front', fixed: { kind: 'telegraph' } },
    { family: 'sign', count: [1, 2], zone: 'hamlet' },
    ...houses([3, 4], [2, 3]),
    { family: 'balloon', count: [2, 3], zone: 'any' },
    { family: 'lantern', count: [3, 5], zone: 'near' },
    ...trees([2, 3], [5, 7]),
  ],
  pipes: [0, 0],
  connectors: [{ family: 'fence', between: ['pole'], count: [1, 3] }],
  show: {
    hero: 'puff',
    waves: [
      { family: 'mailbox', do: 'chime', max: 3 },
      { family: 'balloon', do: 'jump', max: 3 },
      { family: 'wagon', do: 'puff', max: 2 },
    ],
  },
  atmosphere: {
    palettes: [
      { main: '#7a3b32', accent: '#d8b46a' },
      { main: '#3b4a6b', accent: '#e8c27a' },
    ],
    moods: ['busy-noon', 'calm-morning'],
    glow: 0.3,
    clouds: 0.3,
  },
};

/** The "observatory" topic: landmark, groups, fill sets and atmosphere. */
export const OBSERVATORY: TopicRule = {
  id: 'observatory',
  hero: { family: 'telescope', fixed: { size: 1.3 }, scale: 1.3 },
  groups: [
    // A low dome beside the telescope: the hero stays the biggest thing on the square.
    { family: 'tower', count: [1, 1], zone: 'plaza', fixed: { top: 'dome', height: 0.2, radius: 0.04 } },
    { family: 'antenna', count: [1, 2], zone: 'plaza', fixed: { kind: 'dish' } },
    { family: 'stairs', count: [1, 1], zone: 'plaza', fixed: { kind: 'spiral' } },
    // A desk with star charts (books) and a candle.
    { family: 'desk', count: [1, 2], zone: 'plaza', fixed: { kind: 'desk' }, fill: READING_DESK },
    chairsAt([1, 2]),
    ...houses([2, 3], [1, 2]),
    { family: 'rock', count: [5, 8], zone: 'any' },
    { family: 'lantern', count: [2, 4], zone: 'near' },
    ...trees([1, 2], [3, 5]),
  ],
  pipes: [0, 0],
  show: {
    hero: 'beacon',
    waves: [
      { family: 'antenna', do: 'beacon', max: 2 },
      { family: 'lantern', do: 'blink', max: 3 },
      { family: 'rock', do: 'shake', max: 2 },
    ],
  },
  atmosphere: {
    palettes: [
      { main: '#3b4a6b', accent: '#e8c27a' },
      { main: '#6b6f78', accent: '#c9a24e' },
    ],
    moods: ['night-lamp'],
    glow: 0.6,
    clouds: 0,
  },
};

/** The "smithy" topic: landmark, groups, fill sets and atmosphere. */
export const SMITHY: TopicRule = {
  id: 'smithy',
  hero: { family: 'forge', fixed: { bellows: true, width: 0.09 }, scale: 1.3 },
  groups: [
    { family: 'crate', count: [3, 5], zone: 'plaza', fill: CRATE_TOP },
    { family: 'desk', count: [1, 1], zone: 'plaza', fixed: { kind: 'workbench' }, fill: WORKBENCH },
    { family: 'wagon', count: [1, 2], zone: 'plaza', fixed: { kind: 'cart' } },
    { family: 'house', count: [3, 4], zone: 'hamlet', fixed: { chimneys: 2 }, scale: [0.9, 1] },
    { family: 'house', count: [2, 3], zone: 'back', scale: [0.9, 1] },
    { family: 'lantern', count: [3, 5], zone: 'near' },
    { family: 'rock', count: [3, 5], zone: 'any' },
    ...trees([1, 3], [4, 6]),
  ],
  pipes: [1, 3],
  show: {
    hero: 'puff',
    waves: [
      { family: 'house', do: 'puff', max: 3 },
      { family: 'crate', do: 'jump', max: 3 },
      { family: 'lantern', do: 'blink', max: 3 },
    ],
  },
  atmosphere: {
    palettes: [
      { main: '#6b6f78', accent: '#c98b3a' },
      { main: '#8a5a2b', accent: '#e0b25c' },
    ],
    moods: ['golden-dusk', 'busy-noon'],
    glow: 0.4,
    clouds: 0.3,
  },
};

/** The "station" topic: landmark, groups, fill sets and atmosphere. */
export const STATION: TopicRule = {
  id: 'station',
  // The station building, with a station clock on a post nearby.
  hero: { family: 'house', fixed: { floors: 2, roof: 'hip', width: 0.22, depth: 0.17 }, scale: 1.15 },
  groups: [
    { family: 'wagon', count: [3, 5], zone: 'plaza', fixed: { kind: 'rail' } },
    { family: 'clock', count: [1, 2], zone: 'plaza', fixed: { kind: 'post' } },
    { family: 'sign', count: [1, 2], zone: 'hamlet', fixed: { kind: 'arrows' } },
    ...houses([3, 4], [2, 3]),
    { family: 'lantern', count: [4, 6], zone: 'near' },
    ...trees([2, 3], [5, 7]),
  ],
  pipes: [0, 0],
  connectors: [{ family: 'bridge', between: ['house'], count: [1, 2] }],
  show: {
    hero: 'puff',
    waves: [
      { family: 'wagon', do: 'puff', max: 4 },
      { family: 'clock', do: 'chime', max: 2 },
      { family: 'lantern', do: 'blink', max: 4 },
    ],
  },
  atmosphere: {
    palettes: [
      { main: '#b5673a', accent: '#c9a24e' },
      { main: '#6b6f78', accent: '#c98b3a' },
    ],
    moods: ['busy-noon', 'golden-dusk'],
    glow: 0.35,
    clouds: 0.3,
  },
};

/** The "bakery" topic: landmark, groups, fill sets and atmosphere. */
export const BAKERY: TopicRule = {
  id: 'bakery',
  // A big bakery with two chimneys.
  hero: { family: 'house', fixed: { floors: 2, chimneys: 2, roof: 'gable', width: 0.22 }, scale: 1.15 },
  groups: [
    { family: 'desk', count: [2, 3], zone: 'plaza', fixed: { kind: 'table' }, fill: CAFE_TABLE },
    chairsAt([3, 5]),
    { family: 'crate', count: [2, 4], zone: 'plaza', fill: CRATE_TOP },
    { family: 'wagon', count: [1, 1], zone: 'plaza', fixed: { kind: 'cart' } },
    { family: 'sign', count: [1, 2], zone: 'hamlet', fixed: { kind: 'hanging' } },
    ...houses([3, 4], [2, 3], SILL_PLANTS),
    { family: 'lantern', count: [3, 5], zone: 'near' },
    ...trees([2, 3], [5, 7]),
  ],
  pipes: [0, 0],
  show: {
    hero: 'puff',
    waves: [
      { family: 'house', do: 'puff', max: 3 },
      { family: 'mug', do: 'chime', max: 3 },
      { family: 'sign', do: 'chime', max: 2 },
    ],
  },
  atmosphere: {
    palettes: [
      { main: '#b97a6a', accent: '#f0d29a' },
      { main: '#8a5a2b', accent: '#e0b25c' },
    ],
    moods: ['calm-morning', 'busy-noon'],
    glow: 0.35,
    clouds: 0.1,
  },
};

/** The "radio" topic: landmark, groups, fill sets and atmosphere. */
export const RADIO: TopicRule = {
  id: 'radio',
  hero: { family: 'antenna', fixed: { kind: 'mast', height: 0.24 }, scale: 1.25 },
  groups: [
    { family: 'desk', count: [1, 2], zone: 'plaza', fixed: { kind: 'desk' }, fill: WORK_DESK },
    chairsAt([1, 2]),
    { family: 'sign', count: [1, 1], zone: 'plaza', fixed: { light: true } },
    { family: 'pole', count: [3, 5], zone: 'front', fixed: { kind: 'telegraph' } },
    ...houses([3, 5], [2, 3]),
    { family: 'antenna', count: [1, 1], zone: 'back', fixed: { kind: 'dish' } },
    { family: 'lantern', count: [3, 5], zone: 'near' },
    ...trees([2, 3], [5, 7]),
  ],
  pipes: [0, 0],
  connectors: [{ family: 'fence', between: ['pole', 'antenna'], count: [2, 4] }],
  show: {
    hero: 'beacon',
    waves: [
      { family: 'pole', do: 'blink', max: 4 },
      { family: 'antenna', do: 'beacon', max: 1 },
      { family: 'lantern', do: 'blink', max: 3 },
    ],
  },
  atmosphere: {
    palettes: [
      { main: '#3b4a6b', accent: '#e8c27a' },
      { main: '#7a3b32', accent: '#d8b46a' },
    ],
    moods: ['night-lamp', 'golden-dusk'],
    glow: 0.5,
    clouds: 0.2,
  },
};

/** The "theatre" topic: landmark, groups, fill sets and atmosphere. */
export const THEATRE: TopicRule = {
  id: 'theatre',
  // The stage tent, with an audience on chairs facing it.
  hero: { family: 'tent', fixed: { kind: 'peak', size: 0.065, flag: true }, scale: 1.4 },
  groups: [
    chairsAt([5, 8], ['tent']),
    { family: 'flag', count: [3, 4], zone: 'plaza' },
    { family: 'lantern', count: [4, 6], zone: 'near', near: ['tent', 'house'] },
    { family: 'sign', count: [1, 2], zone: 'plaza', fixed: { kind: 'board', light: true } },
    ...houses([3, 4], [2, 3]),
    { family: 'balloon', count: [1, 3], zone: 'any' },
    ...trees([2, 3], [5, 7]),
  ],
  pipes: [0, 0],
  show: {
    hero: 'puff',
    waves: [
      { family: 'lantern', do: 'blink', max: 5 },
      { family: 'flag', do: 'shake', max: 3 },
      { family: 'chair', do: 'jump', max: 3 },
    ],
  },
  atmosphere: {
    palettes: [
      { main: '#7a3b32', accent: '#d8b46a' },
      { main: '#3b4a6b', accent: '#f0d29a' },
    ],
    moods: ['night-lamp', 'golden-dusk'],
    glow: 0.5,
    clouds: 0,
  },
};

/** The "harbor" topic: landmark, groups, fill sets and atmosphere. */
export const HARBOR: TopicRule = {
  id: 'harbor',
  hero: { family: 'boat', fixed: { kind: 'steamer', length: 0.11 }, scale: 1.25 },
  groups: [
    { family: 'boat', count: [2, 3], zone: 'plaza' },
    { family: 'crate', count: [4, 6], zone: 'plaza', fill: CRATE_TOP },
    // A small light tower at the quay.
    { family: 'tower', count: [1, 1], zone: 'hamlet', fixed: { top: 'lookout' } },
    ...houses([3, 4], [1, 2]),
    { family: 'rock', count: [5, 8], zone: 'any' },
    { family: 'lantern', count: [3, 5], zone: 'near' },
    { family: 'bush', count: [2, 4], zone: 'any' },
  ],
  pipes: [0, 0],
  // A footbridge from the quay houses to the light tower.
  connectors: [{ family: 'bridge', between: ['house', 'tower'], count: [1, 2] }],
  show: {
    hero: 'puff',
    waves: [
      { family: 'boat', do: 'wobble', max: 3 },
      { family: 'tower', do: 'beacon', max: 1 },
      { family: 'crate', do: 'jump', max: 3 },
    ],
  },
  atmosphere: {
    palettes: [
      { main: '#5f8f7e', accent: '#d4a64a' },
      { main: '#3b4a6b', accent: '#e8c27a' },
    ],
    moods: ['calm-morning', 'golden-dusk'],
    glow: 0.4,
    // A misty harbour morning.
    clouds: 0.6,
  },
};

/** The "school" topic: landmark, groups, fill sets and atmosphere. */
export const SCHOOL: TopicRule = {
  id: 'school',
  hero: { family: 'house', fixed: { floors: 3, roof: 'hip', width: 0.22 }, fill: SILL_PLANTS, scale: 1.15 },
  groups: [
    // The bell tower next to the school.
    { family: 'tower', count: [1, 1], zone: 'plaza', fixed: { top: 'lookout' } },
    { family: 'desk', count: [3, 4], zone: 'plaza', fixed: { kind: 'desk' }, fill: READING_DESK },
    chairsAt([3, 4]),
    { family: 'shelf', count: [1, 2], zone: 'plaza', fill: BOOKSHELF },
    { family: 'flag', count: [1, 2], zone: 'plaza' },
    { family: 'sign', count: [1, 1], zone: 'hamlet' },
    ...houses([2, 3], [2, 3]),
    { family: 'lantern', count: [3, 5], zone: 'near' },
    ...trees([3, 5], [5, 7]),
  ],
  pipes: [0, 0],
  show: {
    hero: 'puff',
    waves: [
      { family: 'tower', do: 'beacon', max: 1 },
      { family: 'book', do: 'chime', max: 4 },
      { family: 'flag', do: 'shake', max: 2 },
    ],
  },
  atmosphere: {
    palettes: [
      { main: '#b97a6a', accent: '#f0d29a' },
      { main: '#5f8f7e', accent: '#d4a64a' },
    ],
    moods: ['calm-morning', 'busy-noon'],
    glow: 0.3,
    clouds: 0.2,
  },
};

/** Every built rule, in catalogue order. */
export const TOPIC_RULES: readonly TopicRule[] = [
  TEA_HOUSE,
  MUSIC,
  LIGHTHOUSE,
  BOOKS,
  CODE,
  GARDEN,
  POST,
  OBSERVATORY,
  SMITHY,
  STATION,
  BAKERY,
  RADIO,
  THEATRE,
  HARBOR,
  CLOCKWORK,
  SCHOOL,
];

const RULES = new Map<string, TopicRule>(TOPIC_RULES.map((r) => [r.id, r]));

/** Topics the mixer can build in this version. */
export function availableTopics(): string[] {
  return [...RULES.keys()];
}

/** The rule for a topic, or clockwork when the topic is unknown. */
export function topicRule(id: string): TopicRule {
  return RULES.get(id) ?? CLOCKWORK;
}

/** Adds a topic rule (or replaces one with the same id). */
export function registerTopic(rule: TopicRule): void {
  RULES.set(rule.id, rule);
}
