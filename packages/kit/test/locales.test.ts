import { describe, expect, it } from 'vitest';
import { TRAITS, ids, type IdListName } from '../src/core/index';
import { en, tr, type Locale } from '../src/locales/index';

const NAMED: [keyof Locale['names'], IdListName][] = [
  ['topics', 'topics'],
  ['styles', 'styles'],
  ['dwellers', 'dwellers'],
  ['actions', 'actions'],
  ['moods', 'moods'],
  ['climates', 'climates'],
  ['secrets', 'secrets'],
  ['sizes', 'sizes'],
  ['bodyMaterials', 'bodyMaterials'],
  ['families', 'families'],
  ['conversions', 'conversions'],
  ['motions', 'motions'],
];

describe.each([
  ['tr', tr],
  ['en', en],
] as const)('locale %s', (_, loc) => {
  it('names every catalogue id', () => {
    for (const [key, list] of NAMED) {
      for (const id of ids(list)) expect(loc.names[key][id], `${key}.${id}`).toBeTruthy();
    }
  });

  it('has every trait and two mottos per trait', () => {
    for (const t of TRAITS) {
      expect(loc.traits[t], t).toBeTruthy();
      expect(loc.mottos[t]).toHaveLength(2);
      expect(loc.mottos[t].every(Boolean)).toBe(true);
    }
  });

  it('has 12 signs, 12 months and 24 constellation words of each kind', () => {
    expect(loc.zodiac).toHaveLength(12);
    expect(loc.months).toHaveLength(12);
    expect(loc.constellationAdjectives).toHaveLength(24);
    expect(loc.constellationNouns).toHaveLength(24);
    expect(new Set(loc.constellationNouns).size).toBe(24);
  });

  it('describes a planet and formats a birth time', () => {
    const text = loc.describe({
      name: 'X',
      size: 'a',
      climate: 'b',
      style: 'c',
      topic: 'd',
      dweller: null,
      action: 'e',
      moons: 2,
      rings: 1,
      objects: 9,
    });
    expect(text).toContain('X');
    expect(loc.formatBorn('2026-12-09T08:30')).toMatch(/2026/);
  });

  it('has every label', () => {
    for (const [k, v] of Object.entries(loc.labels)) expect(v, k).toBeTruthy();
  });
});

it('Turkish and English have the same keys', () => {
  const keys = (o: object): string[] =>
    Object.entries(o).flatMap(([k, v]) =>
      v && typeof v === 'object' && !Array.isArray(v) ? keys(v).map((s) => `${k}.${s}`) : [k],
    );
  expect(keys(tr).sort()).toEqual(keys(en).sort());
});
