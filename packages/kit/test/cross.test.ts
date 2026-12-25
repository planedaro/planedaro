/**
 * K16 crossing: a child of two planets. The promises: same parents and seed, same child; every
 * card comes from a parent unless mutation makes it new; locks hold; the child is a valid recipe
 * whose parents are named; `parents` does not change the catalogue number and is left out of
 * every planet that was not crossed (old recipes and share codes stay the same).
 */
import { describe, expect, it } from 'vitest';
import { catalogNumber, validatePlanet, type PlanetRecipe } from '../src/core/index';
import { encodePlanet } from '../src/core/codec';
import { CROSS_CARDS, crossPlanets, examplePlanet, mixPlanet } from '../src/mixer/index';
import { birthCardSvg } from '../src/card/index';
import { en, tr } from '../src/locales/index';

const a = examplePlanet();
const b = mixPlanet({
  seed: 77,
  name: 'Kandil',
  mix: {
    topic: 'lighthouse',
    style: 'origami',
    dweller: 'bird',
    action: 'watches',
    mood: 'golden-dusk',
    climate: 'forest',
    secret: 'comet',
    tempo: 0.9,
  },
  palette: { main: '#2a4d8f', accent: '#f2c14e', extra: ['#88c0d0'] },
  rings: 2,
  moons: 1,
}).recipe;

describe('crossPlanets', () => {
  it('the parents really differ (else the test proves little)', () => {
    const differ = CROSS_CARDS.filter((c) => a.mix[c] !== b.mix[c]);
    expect(differ.length).toBeGreaterThanOrEqual(5);
  });

  it('same parents and seed give the same child; another seed another child', () => {
    const x = crossPlanets(a, b, { seed: 11 });
    const y = crossPlanets(a, b, { seed: 11 });
    expect(JSON.stringify(x.recipe)).toBe(JSON.stringify(y.recipe));
    const others = [12, 13, 14, 15].map((s) => JSON.stringify(crossPlanets(a, b, { seed: s }).recipe.mix));
    expect(new Set(others).size).toBeGreaterThan(1);
  });

  it('without mutation every card is one of the parents', () => {
    for (let s = 1; s <= 40; s++) {
      const c = crossPlanets(a, b, { seed: s });
      for (const card of CROSS_CARDS) {
        expect([a.mix[card], b.mix[card]]).toContain(c.recipe.mix[card]);
        expect(c.from[card]).not.toBe('new');
      }
      expect(c.recipe.mix.tempo).toBeGreaterThanOrEqual(Math.min(a.mix.tempo, b.mix.tempo));
      expect(c.recipe.mix.tempo).toBeLessThanOrEqual(Math.max(a.mix.tempo, b.mix.tempo));
    }
  });

  it('over many seeds both parents give cards', () => {
    const sides = new Set<string>();
    for (let s = 1; s <= 20; s++)
      for (const v of Object.values(crossPlanets(a, b, { seed: s }).from)) sides.add(v);
    expect(sides).toEqual(new Set(['a', 'b']));
  });

  it('locks hold, whatever the seed and mutation', () => {
    for (let s = 1; s <= 30; s++) {
      const c = crossPlanets(a, b, { seed: s, mutation: 1, locks: { style: 'b', topic: 'a' } });
      expect(c.recipe.mix.style).toBe(b.mix.style);
      expect(c.recipe.mix.topic).toBe(a.mix.topic);
      expect(c.from.style).toBe('b');
      expect(c.from.topic).toBe('a');
    }
  });

  it('a lock does not change the other cards (same seed)', () => {
    const free = crossPlanets(a, b, { seed: 5 });
    const locked = crossPlanets(a, b, { seed: 5, locks: { secret: 'a' } });
    for (const card of CROSS_CARDS) if (card !== 'secret') expect(locked.from[card]).toBe(free.from[card]);
  });

  it('with mutation some cards are new (neither parent had them)', () => {
    let fresh = 0;
    for (let s = 1; s <= 30; s++) {
      const c = crossPlanets(a, b, { seed: s, mutation: 1 });
      for (const card of CROSS_CARDS)
        if (c.from[card] === 'new') {
          fresh++;
          expect([a.mix[card], b.mix[card]]).not.toContain(c.recipe.mix[card]);
        }
    }
    expect(fresh).toBeGreaterThan(30);
  });

  it('the child is a clean, valid recipe with named parents and blended colours', () => {
    const c = crossPlanets(a, b, { seed: 3 }).recipe;
    const v = validatePlanet(c);
    expect(v.warnings).toEqual([]);
    expect(v.recipe.parents).toEqual(['Buhar Dairesi', 'Kandil']);
    expect(c.palette.main).not.toBe(a.palette.main);
    expect(c.palette.main).not.toBe(b.palette.main);
    expect(c.nodes.length).toBeGreaterThan(5);
    const unnamed = crossPlanets({ ...a, name: '' }, b, { seed: 3 }).recipe;
    expect(unnamed.parents).toEqual(['?', 'Kandil']);
  });

  it('rings and moons come from one parent', () => {
    const counts = new Set<string>();
    for (let s = 1; s <= 20; s++) {
      const c = crossPlanets(a, b, { seed: s }).recipe;
      expect([a.rings.length, b.rings.length]).toContain(c.rings.length);
      expect([a.moons.length, b.moons.length]).toContain(c.moons.length);
      counts.add(`${c.rings.length}/${c.moons.length}`);
    }
    expect(counts.size).toBeGreaterThan(1);
  });

  it('a parent with an event passes it on', () => {
    const c = crossPlanets({ ...a, event: 'sprout' }, b, { seed: 9 }).recipe;
    expect(c.event).toBe('sprout');
    expect('event' in crossPlanets(a, b, { seed: 9 }).recipe).toBe(false);
  });
});

describe('parents in the recipe', () => {
  it('left out of planets that were not crossed; same share code as before', async () => {
    const r = validatePlanet(a).recipe;
    expect('parents' in r).toBe(false);
    const nulled = validatePlanet({ ...a, parents: null });
    expect('parents' in nulled.recipe).toBe(false);
    expect((await encodePlanet(nulled.recipe)).code).toBe((await encodePlanet(r)).code);
  });

  it('bad parents are dropped with a warning; names are cleaned', () => {
    const bad = validatePlanet({ ...a, parents: ['only one'] });
    expect('parents' in bad.recipe).toBe(false);
    expect(bad.warnings.join(' ')).toContain('parents');
    const ok = validatePlanet({ ...a, parents: ['  Şebnem\u200b ', 'Kandil'] });
    expect(ok.recipe.parents).toEqual(['Şebnem', 'Kandil']);
  });

  it('does not change the catalogue number', () => {
    const born: PlanetRecipe = { ...a, born: '2026-12-24T18:00' };
    expect(catalogNumber({ ...born, parents: ['A', 'B'] })).toBe(catalogNumber(born));
  });

  it('the birth card names the parents (and does not without them)', () => {
    const c = crossPlanets(a, b, { seed: 3 }).recipe;
    expect(birthCardSvg(c, { locale: tr })).toContain('Ebeveynler: Buhar Dairesi × Kandil');
    expect(birthCardSvg(c, { locale: en })).toContain('Parents: Buhar Dairesi × Kandil');
    expect(birthCardSvg(a, { locale: en })).not.toContain('Parents');
  });
});
