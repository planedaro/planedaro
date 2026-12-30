/**
 * The planet of the day (0.4). The promises: a date gives one planet, everywhere and whatever packs
 * are loaded; days differ from each other; only real days count.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { catalogNumber, resetPacks, resetRegistry, STYLES, TOPICS, validatePlanet } from '../src/core/index';
import { availableTopics, dailyPlanet, dayKey, isDay, shiftDay } from '../src/mixer/index';

afterEach(() => {
  resetPacks();
  resetRegistry();
});

const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => shiftDay(from, i));

describe('dailyPlanet', () => {
  it('is a valid recipe, born that day, with a name', () => {
    for (const day of days('2027-01-01', 40)) {
      const r = dailyPlanet(day);
      const v = validatePlanet(r);
      expect(v.warnings, day).toEqual([]);
      expect(v.recipe).toEqual(r);
      expect(r.born).toBe(`${day}T00:00`);
      expect(r.name.length).toBeGreaterThan(3);
      expect(r.nodes.length).toBeGreaterThan(3);
    }
  });

  it('the same day gives the same planet; a year of days gives a year of planets', () => {
    expect(dailyPlanet('2026-12-30')).toEqual(dailyPlanet('2026-12-30'));
    const year = days('2026-01-01', 365).map((d) => dailyPlanet(d));
    expect(new Set(year.map((r) => catalogNumber(r))).size).toBe(365);
    // Nothing the kit can mix is left out over a year.
    expect(new Set(year.map((r) => r.mix.topic)).size).toBe(
      TOPICS.filter((t) => availableTopics().includes(t)).length,
    );
  });

  it('a loaded pack does not change it', async () => {
    const list = days('2026-12-01', 60);
    const before = list.map((d) => dailyPlanet(d));
    const n = availableTopics().length;
    const { registerPack } = await import('../src/planet/index');
    const { CUTE_PACK } = await import('../src/packs/cute/index');
    registerPack(CUTE_PACK);
    expect(availableTopics().length).toBeGreaterThan(n);
    const after = list.map((d) => dailyPlanet(d));
    expect(after).toEqual(before);
    for (const r of after) {
      expect(TOPICS as readonly string[]).toContain(r.mix.topic);
      expect(STYLES as readonly string[]).toContain(r.mix.style);
      expect(r.packs).toBeUndefined();
    }
  });
});

describe('days', () => {
  it('knows real days from impossible ones', () => {
    for (const d of ['2026-12-31', '2028-02-29', '2000-02-29', '1998-11-25']) expect(isDay(d), d).toBe(true);
    for (const d of [
      '2027-02-29',
      '1900-02-29',
      '2026-13-01',
      '2026-00-10',
      '2026-04-31',
      '2026-1-1',
      '',
      'today',
    ])
      expect(isDay(d), d).toBe(false);
    // Against the calendar of the JavaScript engine, every month's last day and the one after.
    for (let m = 1; m <= 12; m++) {
      const last = new Date(Date.UTC(2027, m, 0)).getUTCDate();
      const mm = String(m).padStart(2, '0');
      expect(isDay(`2027-${mm}-${last}`)).toBe(true);
      expect(isDay(`2027-${mm}-${last + 1}`)).toBe(false);
    }
    expect(() => dailyPlanet('2027-02-29')).toThrow(RangeError);
    expect(() => shiftDay('nope', 1)).toThrow(RangeError);
  });

  it('dayKey is the visitor’s own calendar day; shiftDay crosses months and years', () => {
    expect(dayKey(new Date(2026, 11, 30, 23, 59))).toBe('2026-12-30');
    expect(dayKey(new Date(2027, 0, 1, 0, 0))).toBe('2027-01-01');
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDay('2028-03-01', -1)).toBe('2028-02-29');
    expect(shiftDay('2027-03-28', 1)).toBe('2027-03-29');
  });
});
