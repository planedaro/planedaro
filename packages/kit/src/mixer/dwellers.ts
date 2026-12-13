/**
 * The living cards (K7): which dwellers and actions each topic likes, and how many of a
 * dweller live on one planet. The dice lean towards what fits the topic (an owl among books,
 * a robot in the code town) but any card can still come up, and about one planet in seven has
 * nobody living on it.
 */
import { ACTIONS, DWELLERS, SECRETS } from '../core/catalog';

export interface TopicLife {
  dwellers: readonly string[];
  actions: readonly string[];
}

export const TOPIC_LIFE: Record<string, TopicLife> = {
  clockwork: { dwellers: ['cat', 'robot', 'owl', 'bird'], actions: ['mends', 'watches'] },
  'tea-house': { dwellers: ['cat', 'bird', 'snail'], actions: ['brews'] },
  music: { dwellers: ['bird', 'cat', 'dog'], actions: ['plays'] },
  lighthouse: { dwellers: ['bird', 'fish', 'cat'], actions: ['watches', 'broadcasts'] },
  books: { dwellers: ['owl', 'cat', 'snail'], actions: ['writes'] },
  code: { dwellers: ['robot', 'cat', 'owl'], actions: ['writes', 'broadcasts'] },
  garden: { dwellers: ['snail', 'bird', 'fox', 'cat'], actions: ['grows'] },
  post: { dwellers: ['dog', 'bird', 'cat'], actions: ['carries', 'writes'] },
  observatory: { dwellers: ['owl', 'robot', 'cat'], actions: ['watches'] },
  smithy: { dwellers: ['dog', 'robot', 'cat'], actions: ['mends'] },
  station: { dwellers: ['dog', 'cat', 'bird'], actions: ['carries'] },
  bakery: { dwellers: ['cat', 'dog', 'bird'], actions: ['brews'] },
  radio: { dwellers: ['robot', 'bird', 'owl'], actions: ['broadcasts'] },
  theatre: { dwellers: ['cat', 'fox', 'owl'], actions: ['plays'] },
  harbor: { dwellers: ['fish', 'bird', 'cat', 'dog'], actions: ['carries'] },
  school: { dwellers: ['dog', 'bird', 'owl'], actions: ['writes', 'plays'] },
};

/** Share of planets with nobody living on them. */
export const NOBODY_SHARE = 0.15;
/** Share of planets without a secret. */
export const NO_SECRET_SHARE = 0.3;

/** A dweller from one draw r in [0, 1): nobody, the topic's favourites, or any. */
export function dwellerFor(topic: string, r: number): string {
  if (r < NOBODY_SHARE) return 'nobody';
  const own = TOPIC_LIFE[topic]?.dwellers ?? [];
  const any = DWELLERS.filter((d) => d !== 'nobody');
  if (own.length && r < 0.75)
    return own[Math.floor(((r - NOBODY_SHARE) / (0.75 - NOBODY_SHARE)) * own.length)]!;
  const u = own.length ? (r - 0.75) / 0.25 : (r - NOBODY_SHARE) / (1 - NOBODY_SHARE);
  return any[Math.min(any.length - 1, Math.floor(u * any.length))]!;
}

/** An action from one draw: the topic's own (70%) or any. */
export function actionFor(topic: string, r: number): string {
  const own = TOPIC_LIFE[topic]?.actions ?? [];
  if (own.length && r < 0.7) return own[Math.floor((r / 0.7) * own.length)]!;
  const u = own.length ? (r - 0.7) / 0.3 : r;
  return ACTIONS[Math.min(ACTIONS.length - 1, Math.floor(u * ACTIONS.length))]!;
}

/** A secret from one draw: none (30%) or any other. */
export function secretFor(r: number): string {
  if (r < NO_SECRET_SHARE) return 'none';
  const any = SECRETS.filter((s) => s !== 'none');
  return any[
    Math.min(any.length - 1, Math.floor(((r - NO_SECRET_SHARE) / (1 - NO_SECRET_SHARE)) * any.length))
  ]!;
}

/** How many of a dweller live on one planet: [min, max] (birds and fish come as one group). */
export const DWELLER_COUNT: Record<string, [number, number]> = {
  cat: [1, 2],
  dog: [1, 2],
  fox: [1, 1],
  robot: [1, 2],
  owl: [1, 2],
  snail: [1, 3],
  bird: [1, 1],
  fish: [1, 1],
  bowl: [1, 2],
};
