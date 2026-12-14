import { describe, expect, it } from 'vitest';
import {
  CATALOG_PATTERN,
  catalogNumber,
  constellation,
  defaultPlanet,
  derive,
  physical,
  temperament,
  validatePlanet,
  zodiacIndex,
} from '../src/core/index';
import { en, tr } from '../src/locales/index';
import { rich } from './fixtures';

const r = validatePlanet(rich).recipe;

describe('catalogue number', () => {
  it('has the documented format and passes the validator pattern', () => {
    const c = catalogNumber(r);
    expect(c).toMatch(CATALOG_PATTERN);
    expect(c.startsWith('PL · ')).toBe(true);
  });

  it('is stable (golden value)', () => {
    expect(catalogNumber(r)).toMatchSnapshot();
  });

  it('ignores name, maker, parent and extension data', () => {
    const renamed = { ...r, name: 'Other', by: 'Someone', from: null, extra: { x: 1 } };
    expect(catalogNumber(renamed)).toBe(catalogNumber(r));
  });

  it('changes with the planet or its birth time', () => {
    expect(catalogNumber({ ...r, born: '2026-12-09T08:31' })).not.toBe(catalogNumber(r));
    expect(catalogNumber({ ...r, body: { ...r.body, wear: 0.56 } })).not.toBe(catalogNumber(r));
  });

  it('does not depend on key order', () => {
    const reordered = Object.fromEntries(Object.entries(r).reverse()) as typeof r;
    expect(catalogNumber(reordered)).toBe(catalogNumber(r));
  });

  it('uses a configurable prefix, falling back to PL', () => {
    expect(catalogNumber(r, { catalogPrefix: 'LG' }).startsWith('LG · ')).toBe(true);
    expect(catalogNumber(r, { catalogPrefix: 'bad!' }).startsWith('PL · ')).toBe(true);
  });

  it('rarely collides', () => {
    const seen = new Set<string>();
    for (let s = 0; s < 5000; s++) seen.add(catalogNumber(defaultPlanet(s)));
    expect(seen.size).toBe(5000);
  });
});

describe('constellation', () => {
  it('has 5–8 well-spaced stars joined into one tree, with one lead star', () => {
    for (let seed = 0; seed < 300; seed++) {
      const c = constellation(seed);
      expect(c.stars.length).toBeGreaterThanOrEqual(5);
      expect(c.stars.length).toBeLessThanOrEqual(8);
      for (let i = 0; i < c.stars.length; i++)
        for (let j = i + 1; j < c.stars.length; j++)
          expect(
            Math.hypot(c.stars[i]!.x - c.stars[j]!.x, c.stars[i]!.y - c.stars[j]!.y),
          ).toBeGreaterThanOrEqual(170);
      expect(c.edges.length).toBeGreaterThanOrEqual(c.stars.length - 1);
      expect(c.edges.length).toBeLessThanOrEqual(c.stars.length);
      // connected
      const reach = new Set([0]);
      for (let k = 0; k < c.stars.length; k++)
        for (const [a, b] of c.edges)
          if (reach.has(a) || reach.has(b)) {
            reach.add(a);
            reach.add(b);
          }
      expect(reach.size).toBe(c.stars.length);
      expect(c.stars.filter((s) => s.mag === 1)).toHaveLength(1);
      expect(c.stars[c.lead]!.mag).toBe(1);
    }
  });

  it('is the same for the same seed', () => {
    expect(constellation(42)).toEqual(constellation(42));
    expect(constellation(42)).not.toEqual(constellation(43));
  });
});

describe('zodiac', () => {
  it.each([
    [3, 21, 0],
    [4, 19, 0],
    [4, 20, 1],
    [6, 21, 3],
    [11, 22, 8],
    [11, 25, 8],
    [12, 21, 8],
    [12, 22, 9],
    [1, 1, 9],
    [1, 19, 9],
    [1, 20, 10],
    [2, 19, 11],
    [3, 20, 11],
  ])('%i/%i → %i', (m, d, sign) => {
    expect(zodiacIndex(m, d)).toBe(sign);
  });
});

describe('physical and temperament', () => {
  it('gives plausible numbers', () => {
    for (let s = 0; s < 200; s++) {
      const p = physical({ ...r, seed: s });
      expect(p.diameterKm).toBeGreaterThan(1000);
      expect(p.dayHours).toBeGreaterThanOrEqual(5);
      expect(p.yearDays).toBeLessThanOrEqual(920);
    }
    expect(physical({ ...r, mix: { ...r.mix, climate: 'lava' } }).temperatureC).toBeGreaterThan(400);
    expect(physical({ ...r, mix: { ...r.mix, climate: 'ice' } }).temperatureC).toBeLessThan(-40);
  });

  it('picks three different traits that follow the cards', () => {
    const t = temperament(r);
    expect(new Set(t).size).toBe(3);
    expect(t).toContain('warm'); // tea house + brews
  });
});

describe('derive', () => {
  it('builds full birth facts in both languages', () => {
    for (const loc of [tr, en]) {
      const f = derive(r, loc);
      expect(f.zodiac?.index).toBe(8); // 9 December → Sagittarius
      expect(f.zodiac?.name).toBe(loc.zodiac[8]);
      expect(f.constellation.name.length).toBeGreaterThan(2);
      expect(f.temperament.names).toHaveLength(3);
      expect(f.motto.length).toBeGreaterThan(5);
      expect(f.description).toContain('Çaydanlık Adası');
    }
  });

  it('has no zodiac before birth', () => {
    expect(derive(defaultPlanet(1), en).zodiac).toBeNull();
  });
});
