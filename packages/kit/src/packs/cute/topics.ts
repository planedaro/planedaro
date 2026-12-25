/** Three topics: a land of sweets, a toy room, and a meadow full of small friends. */
import type { FillRule, GroupRule, TopicRule } from '../../mixer/topics';

/** A tea party: sweets round a jar. */
const TREATS: FillRule = {
  sets: [
    [{ family: 'cupcake' }, { family: 'macarons' }, { family: 'cupcake' }],
    [{ family: 'macarons' }, { family: 'cookie-jar', max: 1 }, { family: 'cupcake' }],
    [{ family: 'mug' }, { family: 'teapot', max: 1 }, { family: 'cupcake' }],
  ],
  share: [1, 1],
};
/** Toys left out to play. */
const TOYS: FillRule = {
  sets: [
    [{ family: 'teddy' }, { family: 'block' }, { family: 'ball' }],
    [{ family: 'block' }, { family: 'spinning-top' }, { family: 'rubber-duck' }],
    [{ family: 'snow-globe', max: 1 }, { family: 'teddy' }, { family: 'block' }],
  ],
  share: [0.7, 1],
};
/** Friends that wander about, up to `max` of each (a planet has at most `LIMITS.creatures`). */
const friends = (max: number, ...families: string[]): GroupRule[] =>
  families.map((family) => ({ family, count: [1, max], zone: 'plaza' }));

export const CANDY_LAND: TopicRule = {
  id: 'candy-land',
  hero: { family: 'cake-house', fixed: { tiers: 3 }, scale: 1.3 },
  groups: [
    { family: 'toadstool-table', count: [2, 3], zone: 'plaza', fill: TREATS },
    { family: 'candy-cane', count: [3, 4], zone: 'plaza' },
    { family: 'donut', count: [1, 2], zone: 'plaza' },
    { family: 'gingerbread-house', count: [3, 4], zone: 'hamlet' },
    { family: 'ice-cream-tower', count: [2, 2], zone: 'hamlet' },
    { family: 'gingerbread-house', count: [1, 2], zone: 'back' },
    { family: 'ice-cream-tower', count: [1, 1], zone: 'back' },
    { family: 'milk-carton', count: [1, 2], zone: 'any' },
    { family: 'rainbow', count: [1, 1], zone: 'any' },
    ...friends(2, 'bunny', 'piglet'),
    { family: 'star-lamp', count: [4, 6], zone: 'near', near: ['gingerbread-house', 'ice-cream-tower'] },
    { family: 'lollipop', count: [6, 9], zone: 'any', scale: [0.9, 1.15] },
    { family: 'gumdrop', count: [8, 11], zone: 'any', scale: [0.8, 1.1] },
  ],
  pipes: [0, 0],
  show: {
    hero: 'puff',
    waves: [
      { family: 'lollipop', do: 'spin', max: 5 },
      { family: 'gumdrop', do: 'jump', max: 6 },
      { family: 'star-lamp', do: 'blink', max: 4 },
    ],
  },
  atmosphere: {
    palettes: [
      { main: '#ff8fb0', accent: '#ffd76a' },
      { main: '#8fd8e8', accent: '#ff9ec0' },
      { main: '#c9a2f0', accent: '#fff0a8' },
    ],
    moods: ['calm-morning', 'busy-noon', 'festive'],
    glow: 0.45,
    clouds: 0.15,
  },
};

export const TOY_ROOM: TopicRule = {
  id: 'toy-room',
  hero: { family: 'carousel', fixed: { horses: 6 }, scale: 1.35 },
  groups: [
    { family: 'toy-train', count: [1, 2], zone: 'plaza' },
    { family: 'rocking-horse', count: [1, 2], zone: 'plaza' },
    { family: 'toy-drum', count: [1, 2], zone: 'plaza' },
    { family: 'picnic-blanket', count: [2, 3], zone: 'plaza', fill: TOYS },
    { family: 'toy-castle', count: [1, 2], zone: 'hamlet' },
    { family: 'block-tower', count: [4, 5], zone: 'hamlet' },
    { family: 'block-tower', count: [2, 3], zone: 'back' },
    { family: 'toy-castle', count: [1, 1], zone: 'back' },
    { family: 'balloon-dog', count: [2, 3], zone: 'any' },
    { family: 'presents', count: [3, 4], zone: 'any' },
    { family: 'crayon', count: [6, 9], zone: 'any', scale: [0.85, 1.1] },
    { family: 'pinwheel', count: [4, 6], zone: 'any' },
    { family: 'star-lamp', count: [3, 4], zone: 'near', near: ['block-tower', 'toy-castle'] },
  ],
  pipes: [0, 0],
  show: {
    hero: 'chime',
    waves: [
      { family: 'block-tower', do: 'wobble', max: 4 },
      { family: 'balloon-dog', do: 'jump', max: 3 },
      { family: 'crayon', do: 'spin', max: 5 },
    ],
  },
  atmosphere: {
    palettes: [
      { main: '#5aa7e6', accent: '#ffcf3f' },
      { main: '#f2695c', accent: '#ffe07a' },
      { main: '#6cc48a', accent: '#ffd25a' },
    ],
    moods: ['busy-noon', 'festive', 'calm-morning'],
    glow: 0.4,
    clouds: 0.05,
  },
};

export const CUDDLE_MEADOW: TopicRule = {
  id: 'cuddle-meadow',
  hero: { family: 'mushroom-house', fixed: { flavour: 'berry' }, scale: 1.5 },
  groups: [
    { family: 'picnic-blanket', count: [2, 3], zone: 'plaza', fill: TREATS },
    ...friends(2, 'bunny', 'duckling'),
    ...friends(1, 'bear', 'lamb', 'hedgehog', 'turtle', 'penguin'),
    { family: 'mushroom-house', count: [4, 5], zone: 'hamlet', scale: [0.9, 1.1] },
    { family: 'mushroom-house', count: [2, 3], zone: 'back' },
    { family: 'rainbow', count: [1, 2], zone: 'any' },
    { family: 'cloud', count: [2, 4], zone: 'any' },
    { family: 'heart-tree', count: [8, 12], zone: 'any', scale: [0.9, 1.15] },
    { family: 'bush', count: [3, 5], zone: 'any' },
    { family: 'star-lamp', count: [3, 5], zone: 'near', near: ['mushroom-house'] },
  ],
  pipes: [0, 0],
  show: {
    hero: 'wobble',
    waves: [
      { family: 'heart-tree', do: 'shake', max: 6 },
      { family: 'cloud', do: 'jump', max: 3 },
      { family: 'star-lamp', do: 'blink', max: 4 },
    ],
  },
  atmosphere: {
    palettes: [
      { main: '#a8d8a0', accent: '#ffb7c8' },
      { main: '#f5b6c8', accent: '#fff0b0' },
      { main: '#a9cdf0', accent: '#ffd9a0' },
    ],
    moods: ['calm-morning', 'golden-dusk'],
    glow: 0.4,
    clouds: 0.25,
  },
};
