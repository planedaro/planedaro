/** 0.4: form and land as workshop state: rolled by Mix, kept by the lock, read back from a planet. */
import { describe, expect, it } from 'vitest';
import { LIMITS, TERRAINS, validatePlanet } from '@planedaro/kit/core';
import { make, mixAgain, rollLandOnly, sampleState, setForm, setLand, stateOf } from '../src/state';

describe('form and land', () => {
  it('the sample planet stays a smooth ball', () => {
    const { recipe } = make(sampleState());
    expect('form' in recipe || 'terrain' in recipe).toBe(false);
  });

  it('Mix rolls a land for most planets and leaves some smooth', () => {
    const lands = new Map<string, number>();
    for (let i = 1; i <= 200; i++) {
      const kind = mixAgain(sampleState(), i * 2654435761).terrain?.kind ?? 'smooth';
      lands.set(kind, (lands.get(kind) ?? 0) + 1);
    }
    expect([...lands.keys()].sort()).toEqual([...TERRAINS, 'smooth'].sort());
    expect(lands.get('smooth')).toBeGreaterThan(10);
    expect(lands.get('smooth')).toBeLessThan(60);
  });

  it('the lock keeps form and land, also when both are plain', () => {
    const s = { ...setLand(setForm(sampleState(), 'egg'), 'canyons'), landLocked: true };
    const plain = { ...sampleState(), landLocked: true };
    for (let i = 1; i <= 20; i++) {
      const next = mixAgain(s, i * 7919);
      expect(next.form).toEqual(s.form);
      expect(next.terrain).toEqual(s.terrain);
      expect(mixAgain(plain, i * 7919).terrain).toBeUndefined();
    }
  });

  it('picking a kind keeps the sliders, and the plain choice takes the field out', () => {
    let s = setLand(sampleState(), 'hills');
    s = { ...s, terrain: { ...s.terrain!, height: 0.4, sea: 0.6 } };
    expect(setLand(s, 'mountains').terrain).toEqual({ kind: 'mountains', height: 0.4, sea: 0.6 });
    expect('terrain' in setLand(s, null)).toBe(false);
    expect('form' in setForm(setForm(s, 'cube'), null)).toBe(false);
  });

  it('a planet read back gives the same state, and mixes to the same planet', () => {
    const s = rollLandOnly(setLand(sampleState(), 'hills'), 12);
    const { recipe } = make(s);
    expect(validatePlanet(recipe).recipe).toEqual(recipe);
    const back = stateOf(recipe);
    expect(back.terrain).toEqual(recipe.terrain);
    expect(back.form).toEqual(recipe.form);
    expect(make(back).recipe).toEqual(recipe);
  });

  it('numbers out of range and unknown kinds never reach the recipe', () => {
    const odd = make({
      ...sampleState(),
      form: { kind: 'banana', amount: 1 },
      terrain: { kind: 'hills', height: 9, sea: 9 },
    });
    expect('form' in odd.recipe).toBe(false);
    expect(odd.recipe.terrain).toEqual({ kind: 'hills', height: 1, sea: LIMITS.seaMax });
  });
});
