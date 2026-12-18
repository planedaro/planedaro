/**
 * `near` objects get a second try after every group is placed (mix.ts). Theatre lanterns stand by
 * the tent and by houses, and the houses come after them in the topic's list: before the second
 * try, lanterns found no free ground on most theatre planets (43 of the 60 seeds below).
 * Planets where everything fitted the first time are unchanged; living.test.ts checks that on
 * the 48 frozen fixture planets.
 */
import { describe, expect, it } from 'vitest';
import { validatePlanet } from '../src/core/index';
import { availableStyles, examplePlanet, mixPlanet } from '../src/mixer/index';

const base = examplePlanet();
const STYLES = availableStyles();

describe('near objects: a second try once the town is built', () => {
  it('places every theatre lantern', () => {
    const missed: string[] = [];
    for (let seed = 1; seed <= 60; seed++) {
      const { recipe, notes } = mixPlanet({
        seed,
        mix: { ...base.mix, topic: 'theatre', style: STYLES[seed % STYLES.length]! },
        palette: base.palette,
      });
      for (const n of notes) if (/× lantern found no free ground/.test(n)) missed.push(`seed ${seed}: ${n}`);
      expect(validatePlanet(recipe).warnings, `seed ${seed}`).toEqual([]);
    }
    expect(missed).toEqual([]);
  });

  it('keeps the second try deterministic', () => {
    const cards = { seed: 6844, mix: { ...base.mix, topic: 'theatre' }, palette: base.palette };
    expect(mixPlanet(cards).recipe).toEqual(mixPlanet(cards).recipe);
  });
});
