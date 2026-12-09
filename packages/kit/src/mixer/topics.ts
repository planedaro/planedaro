/**
 * Topic rules: what a planet about something is made of. A rule names a hero object, groups
 * of objects with counts and where they go, and how many pipes connect buildings.
 *
 * K3 ships one topic, `clockwork`. Other topic ids stay listed but are not available yet.
 */
import type { Params } from './families';

/**
 * Where a group is placed:
 *  - `front`: the town around the hero, on the side the viewer sees first,
 *  - `back`: a smaller settlement on the far side, so turning the planet finds something,
 *  - `near`: next to a building already placed (lanterns by doors),
 *  - `any`: anywhere outside the polar caps.
 */
export type Zone = 'front' | 'back' | 'near' | 'any';

export interface GroupRule {
  family: string;
  count: [number, number];
  zone: Zone;
  /** Parameter values fixed for this group (others are rolled). */
  fixed?: Params;
  /** Random scale range (default 1..1). */
  scale?: [number, number];
}

export interface TopicRule {
  id: string;
  /** The landmark at the centre of the front town. */
  hero: { family: string; fixed?: Params };
  groups: GroupRule[];
  /** Number of pipes between buildings (only placed where a clear path exists). */
  pipes: [number, number];
}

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

const RULES = new Map<string, TopicRule>([[CLOCKWORK.id, CLOCKWORK]]);

/** Topics the mixer can build in this version. */
export function availableTopics(): string[] {
  return [...RULES.keys()];
}

/** The rule for a topic, or the first available one when the topic is not built yet. */
export function topicRule(id: string): TopicRule {
  return RULES.get(id) ?? CLOCKWORK;
}

export function registerTopic(rule: TopicRule): void {
  RULES.set(rule.id, rule);
}
