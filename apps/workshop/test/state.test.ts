import { describe, expect, it } from 'vitest';
import { decodePlanet, encodePlanet, readPlanet, toPlanetJson, validatePlanet } from '@planedaro/kit/core';
import { CARDS, examplePlanet } from '@planedaro/kit/mixer';
import {
  MAX_MOONS,
  MAX_RINGS,
  SHELF_MAX,
  addToShelf,
  born,
  make,
  mixAgain,
  readShelf,
  removeFromShelf,
  rollOne,
  sampleState,
  setCard,
  shapeKey,
  shareLink,
  stateOf,
  toggleLock,
  writeShelf,
  type KeyValueStore,
} from '../src/state';

const memory = (init: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } => {
  const data = { ...init };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
};

describe('workshop state', () => {
  it('the sample state makes the kit sample planet', () => {
    const { recipe } = make(sampleState());
    expect(recipe).toEqual(examplePlanet());
  });

  it('every mixed recipe passes the validator unchanged', () => {
    let s = sampleState();
    for (let i = 1; i <= 25; i++) {
      s = mixAgain(s, i * 7919);
      const { recipe } = make(s);
      expect(validatePlanet(recipe).recipe).toEqual(recipe);
    }
  });

  it('the same state gives the same recipe', () => {
    const s = mixAgain(sampleState(), 424242);
    expect(make(s).recipe).toEqual(make({ ...s, locks: new Set() }).recipe);
  });

  it('locked cards keep their value when mixing again', () => {
    let s = sampleState();
    for (const c of ['topic', 'style', 'palette'] as const) s = toggleLock(s, c);
    for (let i = 1; i <= 20; i++) {
      const next = mixAgain(s, i * 104729);
      expect(next.cards.mix.topic).toBe(s.cards.mix.topic);
      expect(next.cards.mix.style).toBe(s.cards.mix.style);
      expect(next.cards.palette).toEqual(s.cards.palette);
    }
  });

  it('mixing again changes the seed and keeps rings and moons in range', () => {
    const seen = new Set<string>();
    for (let i = 1; i <= 60; i++) {
      const s = mixAgain(sampleState(), i * 2654435761);
      expect(s.rings).toBeGreaterThanOrEqual(0);
      expect(s.rings).toBeLessThanOrEqual(MAX_RINGS);
      expect(s.moons).toBeGreaterThanOrEqual(0);
      expect(s.moons).toBeLessThanOrEqual(MAX_MOONS);
      seen.add(`${s.rings}/${s.moons}`);
    }
    // Most planets have none, but some get rings and moons.
    expect(seen.size).toBeGreaterThan(2);
  });

  it('rolling one card changes only that card and keeps the seed', () => {
    const s = sampleState();
    for (const card of CARDS) {
      if (card === 'palette' || card === 'tempo') continue;
      for (let i = 1; i <= 8; i++) {
        const next = rollOne(s, card, i * 31337);
        expect(next.seed).toBe(s.seed);
        for (const other of CARDS) {
          if (other === card || other === 'palette' || other === 'tempo') continue;
          expect(next.cards.mix[other]).toBe(s.cards.mix[other]);
        }
      }
    }
  });

  it('a set card is used by the mixer', () => {
    const s = setCard(sampleState(), 'mood', 'night-lamp');
    expect(make(s).recipe.mix.mood).toBe('night-lamp');
  });

  it('rings and moons outside the range are clamped', () => {
    const { state, recipe } = make({ ...sampleState(), rings: 99, moons: -4 });
    expect(state.rings).toBe(MAX_RINGS);
    expect(state.moons).toBe(0);
    expect(recipe.rings.length).toBe(MAX_RINGS);
  });

  it('a planet read back into state mixes to the same recipe', () => {
    const s = mixAgain(sampleState(), 99991);
    const { recipe } = make({ ...s, rings: 2, moons: 1 });
    expect(make(stateOf(recipe)).recipe).toEqual(recipe);
  });

  it('birth happens once', () => {
    const r = make(sampleState()).recipe;
    const a = born(r, new Date(2026, 11, 13, 9, 41));
    const b = born(a, new Date(2027, 0, 1, 0, 0));
    expect(a.born).toBe('2026-12-13T09:41');
    expect(b.born).toBe('2026-12-13T09:41');
  });

  it('a share link opens the same planet', async () => {
    const r = born(make(sampleState()).recipe, new Date(2026, 11, 13, 9, 41));
    const link = await shareLink(r, 'https://example.org/atolye/#old');
    expect(link.startsWith('https://example.org/atolye/#p2.')).toBe(true);
    const back = await decodePlanet(link.split('#')[1]);
    expect(back?.recipe).toEqual(r);
  });

  it('a planet read back from a code or a file has the same shape key (no needless rebuild)', async () => {
    for (const seed of EXAMPLE_ROLLS) {
      const r = born(
        make({ ...mixAgain(sampleState(), seed), rings: 1, moons: 2 }).recipe,
        new Date(2026, 11, 13),
      );
      const fromCode = (await decodePlanet((await encodePlanet(r)).code))!.recipe;
      const fromJson = (await readPlanet(toPlanetJson(r)))!.recipe;
      expect(shapeKey(fromCode)).toBe(shapeKey(r));
      expect(shapeKey(fromJson)).toBe(shapeKey(r));
    }
  });

  it('the shape key ignores name, birth and maker but sees every shape change', () => {
    const r = make(sampleState()).recipe;
    expect(shapeKey({ ...r, name: 'Other', born: '2027-01-01T00:00', by: 'someone' })).toBe(shapeKey(r));
    expect(shapeKey({ ...r, seed: r.seed + 1 })).not.toBe(shapeKey(r));
    expect(shapeKey({ ...r, nodes: r.nodes.slice(1) })).not.toBe(shapeKey(r));
    const n0 = r.nodes[0]!;
    expect(
      shapeKey({ ...r, nodes: [{ ...n0, params: { ...n0.params, size: 9 } }, ...r.nodes.slice(1)] }),
    ).not.toBe(shapeKey(r));
  });
});

/** A few seeds to mix with (fixed, so the test is the same every run). */
const EXAMPLE_ROLLS = [99991, 12345, 424242];

describe('shelf', () => {
  it('reads nothing from empty, broken or foreign storage', () => {
    expect(readShelf(null, 'k')).toEqual([]);
    expect(readShelf(memory(), 'k')).toEqual([]);
    expect(readShelf(memory({ k: '{not json' }), 'k')).toEqual([]);
    expect(readShelf(memory({ k: '{"a":1}' }), 'k')).toEqual([]);
    const mixed = JSON.stringify([
      { name: 'ok', code: 'p2.abc' },
      { name: 'not a planet', code: 'g1.abc' },
      { name: 5, code: 'p2.def' },
      null,
      'p2.ghi',
    ]);
    expect(readShelf(memory({ k: mixed }), 'k')).toEqual([
      { name: 'ok', code: 'p2.abc' },
      { name: '', code: 'p2.def' },
    ]);
  });

  it('keeps at most SHELF_MAX planets and each code once', () => {
    let items = [{ name: 'a', code: 'p2.a' }];
    expect(addToShelf(items, { name: 'a again', code: 'p2.a' })).toEqual(items);
    for (let i = 1; i < SHELF_MAX; i++) items = addToShelf(items, { name: `n${i}`, code: `p2.${i}` })!;
    expect(items.length).toBe(SHELF_MAX);
    expect(addToShelf(items, { name: 'one more', code: 'p2.more' })).toBeNull();
    expect(removeFromShelf(items, 0).length).toBe(SHELF_MAX - 1);
  });

  it('writes and reads back; a refusing store reports false', () => {
    const store = memory();
    const items = [{ name: 'x', code: 'p2.x' }];
    expect(writeShelf(store, 'k', items)).toBe(true);
    expect(readShelf(store, 'k')).toEqual(items);
    const full: KeyValueStore = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(writeShelf(full, 'k', items)).toBe(false);
  });
});
