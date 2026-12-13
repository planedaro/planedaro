/**
 * The poke show ("Canlandır"): what each object can do when the planet is poked, and the
 * default show the mixer writes into a recipe. Pure data; the planet builder plays it.
 */
import { LIMITS, type PlanetNode, type ShowCue } from '../core/recipe';
import { makeRng, subSeed } from '../core/rng';
import { familySpec } from './families';

/** Actions every object can do: hop, turn once, light up, wobble. */
export const COMMON_ACTIONS = ['jump', 'spin', 'flash', 'wobble'] as const;

/** Extra actions per family. */
const FAMILY_ACTIONS: Record<string, readonly string[]> = {
  house: ['puff'],
  clock: ['chime'],
  lantern: ['blink'],
  tree: ['shake'],
  tower: ['beacon'],
  // K6c families reuse the same poses (no new motion code).
  bush: ['shake'],
  flower: ['shake'],
  flag: ['shake'],
  balloon: ['shake'],
  windmill: ['shake'],
  lamp: ['blink'],
  pole: ['blink'],
  greenhouse: ['blink'],
  antenna: ['beacon'],
  telescope: ['beacon'],
  teapot: ['puff'],
  forge: ['puff'],
  boat: ['puff'],
  tent: ['puff'],
  wagon: ['puff'],
  gramophone: ['chime'],
  mailbox: ['chime'],
  birdhouse: ['chime'],
  sign: ['chime'],
  rock: ['shake'],
  shelf: ['shake'],
  desk: ['puff'],
  chair: ['puff'],
  stairs: ['puff'],
  book: ['chime'],
  mug: ['chime'],
};

/** Actions an object of `family` can do in the show. Connectors (pipe, fence, bridge) do not move. */
export function showActions(family: string | undefined): readonly string[] {
  if (!family || familySpec(family)?.span) return [];
  return [...COMMON_ACTIONS, ...(FAMILY_ACTIONS[family] ?? [])];
}

/** How long each action lasts, in seconds (the show is at most `LIMITS.showSeconds`). */
export const ACTION_SECONDS = 1.2;

/**
 * A short default show: the hero chimes first, then houses puff one after another, lanterns
 * blink in a wave and a few trees shake. At most 12 cues, all within 6 seconds.
 */
export function defaultShow(nodes: readonly PlanetNode[], seed: number): ShowCue[] {
  const rng = makeRng(subSeed(seed, 'show'));
  const cues: ShowCue[] = [];
  const roots = nodes.filter((n) => n.at && !n.link);
  const hero = roots.find((n) => n.family === 'clock');
  if (hero) cues.push({ t: 0, node: hero.id, do: 'chime' });
  const pick = (family: string, max: number) => roots.filter((n) => n.family === family).slice(0, max);
  pick('house', 4).forEach((n, i) => cues.push({ t: 0.6 + i * 0.35, node: n.id, do: 'puff' }));
  pick('lantern', 4).forEach((n, i) => cues.push({ t: 2.2 + i * 0.2, node: n.id, do: 'blink' }));
  pick('tree', 3).forEach((n, i) =>
    cues.push({ t: 3.4 + i * 0.3 + rng.float(0, 0.1), node: n.id, do: 'shake' }),
  );
  return cues
    .slice(0, Math.min(12, LIMITS.showCues))
    .map((c) => ({ ...c, t: Math.round(c.t * 20) / 20 + 0 }))
    .sort((a, b) => a.t - b.t);
}
