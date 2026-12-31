/**
 * 0.4 crossing locks: "the style from its mother". The promises: a locked part is exactly the
 * parent's; a lock changes nothing but what it names; a child remembers which planets its parents
 * were, not only their names, and older recipes stay as they were.
 */
import { describe, expect, it } from 'vitest';
import {
  birth,
  catalogNumber,
  decodePlanet,
  encodePlanet,
  parentId,
  validatePlanet,
  type PlanetRecipe,
} from '../src/core/index';
import { CROSS_CARDS, crossPlanets, dailyPlanet, examplePlanet } from '../src/mixer/index';

const day = new Date(2026, 11, 30, 9, 15);
const a: PlanetRecipe = birth(
  {
    ...examplePlanet(),
    event: 'shatter',
    accessories: [{ kind: 'top-hat', color: '#202020', tilt: 0 }],
  } as PlanetRecipe,
  day,
);
const b: PlanetRecipe = {
  ...dailyPlanet('2026-12-30'),
  terrain: { kind: 'mountains', height: 0.8, sea: 0.2 },
  form: { kind: 'egg', amount: 0.7 },
};
const SEEDS = Array.from({ length: 24 }, (_, i) => i * 7919 + 3);

describe('crossing locks', () => {
  it('the parents differ in every locked part (else the test proves little)', () => {
    const [x, y] = [validatePlanet(a).recipe, validatePlanet(b).recipe];
    expect(x.palette).not.toEqual(y.palette);
    expect(x.accessories).toHaveLength(1);
    expect(y.accessories).toBeUndefined();
    expect([x.event, y.event]).toEqual(['shatter', undefined]);
    expect([x.terrain, x.form]).toEqual([undefined, undefined]);
  });

  it('locked colours, land, accessories and event are exactly the parent’s, whatever the seed', () => {
    for (const seed of SEEDS)
      for (const side of ['a', 'b'] as const) {
        const from = side === 'a' ? a : b;
        const { recipe } = crossPlanets(a, b, {
          seed,
          mutation: 0.8,
          locks: { palette: side, land: side, wear: side, event: side },
        });
        expect(recipe.palette).toEqual(from.palette);
        expect(recipe.terrain).toEqual(from.terrain);
        expect(recipe.form).toEqual(from.form);
        expect(recipe.accessories).toEqual(from.accessories);
        expect(recipe.event).toBe(from.event);
      }
  });

  it('rings and moons follow the locked parent together', () => {
    const ringed = { ...b, rings: [...b.rings], moons: [...b.moons] };
    ringed.rings = [{ inner: 1.4, outer: 1.7, tilt: 0.1, style: 'flat', color: '#ffffff' }] as never;
    const rings = validatePlanet(ringed).recipe.rings.length;
    expect(rings).toBe(1);
    for (const seed of SEEDS) {
      expect(crossPlanets(a, ringed, { seed, locks: { sky: 'b' } }).recipe.rings).toHaveLength(rings);
      expect(crossPlanets(a, ringed, { seed, locks: { sky: 'a' } }).recipe.rings).toHaveLength(0);
    }
  });

  it('a lock on one card leaves every other card and the colours alone', () => {
    for (const seed of SEEDS) {
      const free = crossPlanets(a, b, { seed, mutation: 0.4 }).recipe;
      for (const side of ['a', 'b'] as const) {
        const held = crossPlanets(a, b, { seed, mutation: 0.4, locks: { style: side } }).recipe;
        expect(held.mix.style).toBe((side === 'a' ? a : b).mix.style);
        for (const card of CROSS_CARDS)
          if (card !== 'style') expect(held.mix[card], card).toBe(free.mix[card]);
        expect(held.palette).toEqual(free.palette);
        expect(held.event).toBe(free.event);
        expect(held.accessories).toEqual(free.accessories);
      }
    }
  });

  it('the child keeps its parents’ catalogue numbers, through a share code too', async () => {
    const { recipe } = crossPlanets(a, b, { seed: 5 });
    expect(recipe.parentIds).toEqual([parentId(a), parentId(b)]);
    expect(catalogNumber(a)).toBe(`PL · ${recipe.parentIds![0]}`);
    const back = await decodePlanet((await encodePlanet(recipe)).code);
    expect(back!.recipe.parentIds).toEqual(recipe.parentIds);
    expect(back!.warnings).toEqual([]);
    // Like the names, the numbers are not part of the child's own number.
    const { parentIds: _i, parents: _p, ...alone } = recipe;
    expect(catalogNumber(recipe)).toBe(catalogNumber(alone));
  });

  it('a parent not born yet has no number; with two of them the field is left out', () => {
    const early = { ...a, born: null };
    expect(crossPlanets(early, b, { seed: 5 }).recipe.parentIds).toEqual(['', parentId(b)]);
    expect('parentIds' in crossPlanets(early, { ...b, born: null }, { seed: 5 }).recipe).toBe(false);
  });

  it('broken numbers are dropped with a warning, the names stay', () => {
    const { recipe } = crossPlanets(a, b, { seed: 5 });
    for (const bad of [['x', 'y'], [parentId(a)], ['', ''], 7, [parentId(a), parentId(b), ''], [null, {}]]) {
      const v = validatePlanet({ ...recipe, parentIds: bad });
      expect(v.recipe.parentIds, JSON.stringify(bad)).toBeUndefined();
      expect(v.recipe.parents).toEqual(recipe.parents);
      expect(v.warnings.join()).toContain('parentIds');
    }
    const orphan = validatePlanet({ ...recipe, parents: undefined });
    expect(orphan.recipe.parentIds).toBeUndefined();
  });
});
