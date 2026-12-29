/**
 * 0.4: form and land. A planet without them is exactly what it was; one with them always builds the
 * same way: the town stands on dry ground, rivers run downhill, and every way of making a recipe
 * (mixer, editor, crossing, share code) knows the two new fields.
 */
import { describe, expect, it } from 'vitest';
import {
  FORMS,
  LIMITS,
  TERRAINS,
  decodePlanet,
  encodePlanet,
  toVec,
  validatePlanet,
  type PlanetRecipe,
} from '../src/core/index';
import { birthCardSvg } from '../src/card/index';
import { tr } from '../src/locales/index';
import { createEditor } from '../src/edit/index';
import {
  HULL_RADIUS,
  ROUND_SURFACE,
  TERRAIN_RELIEF,
  crossPlanets,
  examplePlanet,
  makeSurface,
  mixPlanet,
  rollLand,
  type Surface,
} from '../src/mixer/index';

type Dir = [number, number, number];
const base = examplePlanet();
const CLIMATES = ['stone', 'forest', 'ocean', 'ice', 'desert', 'lava'];

/** `n` directions spread evenly over the sphere. */
function around(n: number): Dir[] {
  return Array.from({ length: n }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - y * y);
    return [r * Math.cos(i * 2.399963), y, r * Math.sin(i * 2.399963)];
  });
}

const landed = (i: number, kind: string, form?: string): PlanetRecipe =>
  mixPlanet({
    seed: 500 + i,
    mix: { ...base.mix, climate: CLIMATES[i % CLIMATES.length]! },
    palette: base.palette,
    ways: 'both',
    terrain: { kind, height: 0.85, sea: 0.35 },
    ...(form ? { form: { kind: form, amount: 1 } } : {}),
  }).recipe;

describe('the ground', () => {
  it('a planet without form and land stands on the same plain ball as before', () => {
    const s = makeSurface(base);
    expect(s).toBe(ROUND_SURFACE);
    for (const v of around(200)) {
      expect(s.radius(v)).toBe(HULL_RADIUS);
      expect(s.up(v)).toEqual(v);
    }
  });

  it.each([...FORMS])('the form "%s" never dips under the ball and its up points outward', (kind) => {
    for (const amount of [0.3, 1]) {
      const s = makeSurface({ ...base, form: { kind, amount } });
      for (const v of around(1500)) {
        expect(s.form(v)).toBeGreaterThanOrEqual(HULL_RADIUS - 1e-9);
        const u = s.up(v);
        expect(Math.hypot(...u)).toBeCloseTo(1, 9);
        expect(u[0] * v[0] + u[1] * v[1] + u[2] * v[2]).toBeGreaterThan(0.5);
      }
    }
  });

  it.each([...TERRAINS])('the land "%s" is the same every time and stays within its height', (kind) => {
    const r = { ...base, nodes: [], paths: [], terrain: { kind, height: 1, sea: 0.4 } };
    const a = makeSurface(r);
    const b = makeSurface(structuredClone(r));
    let high = -Infinity;
    let low = Infinity;
    for (const v of around(3000)) {
      const h = a.height(v);
      expect(b.height(v)).toBe(h);
      high = Math.max(high, h);
      low = Math.min(low, h);
    }
    expect(high).toBeLessThan(TERRAIN_RELIEF * 1.5);
    // It is a land, not a ball with a rough skin.
    expect(high - low).toBeGreaterThan(0.03);
  });

  it('the sea covers about the share of the planet that was asked for', () => {
    for (const kind of ['hills', 'mountains', 'canyons'])
      for (const sea of [0.2, 0.5, 0.75]) {
        const s = makeSurface({ ...base, nodes: [], paths: [], terrain: { kind, height: 0.8, sea } });
        const dirs = around(4000);
        const wet = dirs.filter((v) => s.wet(v)).length / dirs.length;
        expect(Math.abs(wet - sea), `${kind} ${sea}: ${wet}`).toBeLessThan(0.06);
      }
  });

  it('a ray from outside meets the ground where it is seen', () => {
    const s = makeSurface(landed(3, 'mountains', 'cube'));
    for (const v of around(300)) {
      const from: Dir = [v[0] * 5, v[1] * 5, v[2] * 5];
      const p = s.hit(from, [-v[0], -v[1], -v[2]])!;
      expect(Math.abs(Math.hypot(...p) - s.top(v))).toBeLessThan(0.004);
    }
    expect(s.hit([0, 5, 0], [0, 1, 0])).toBeNull();
  });
});

/** Objects that belong in or on water. */
const SWIMS = /fish|boat|buoy|pier|raft|duck|ship|crane|dock|wave|lighthouse/;

describe('the mixer on real land', () => {
  const all = TERRAINS.flatMap((kind, i) =>
    [undefined, ...FORMS].map((form, j) => ({ kind, form, i: i * 5 + j })),
  );

  it('the same input gives the same recipe, and it is valid and survives the share code', async () => {
    for (const { kind, form, i } of all) {
      const r = landed(i, kind, form);
      expect(landed(i, kind, form)).toEqual(r);
      expect(validatePlanet(r).recipe).toEqual(r);
      const back = await decodePlanet((await encodePlanet(r)).code);
      expect(back?.recipe.terrain).toEqual(r.terrain);
      expect(back?.recipe.form).toEqual(r.form);
    }
  });

  it('nothing that does not swim stands in the sea', () => {
    let dry = 0;
    for (const { kind, form, i } of all) {
      const r = landed(i, kind, form);
      const s = makeSurface(r);
      for (const n of r.nodes) {
        if (!n.at || SWIMS.test(n.family ?? '')) continue;
        expect(s.wet(toVec(n.at[0], n.at[1])), `${kind} ${form} ${n.family} ${n.id}`).toBe(false);
        dry++;
      }
    }
    expect(dry).toBeGreaterThan(500);
  });

  it('rivers run downhill and roads keep out of the sea', () => {
    let rivers = 0;
    let roads = 0;
    for (const { kind, form, i } of all) {
      const r = landed(i, kind, form);
      const s: Surface = makeSurface(r);
      for (const p of r.paths ?? []) {
        const pts = p.pts.map(([lon, lat]) => toVec(lon, lat));
        if (p.kind === 'river') {
          rivers++;
          const first = s.height(pts[0]!);
          const last = s.height(pts.at(-1)!);
          expect(last, `${kind} ${form} ${p.id}`).toBeLessThan(first);
        } else {
          roads++;
          for (const v of pts) expect(s.wet(v), `${kind} ${form} ${p.id}`).toBe(false);
        }
      }
    }
    expect(rivers).toBeGreaterThan(10);
    expect(roads).toBeGreaterThan(20);
  });

  it('rollLand() gives every climate a valid land, the same for the same seed', () => {
    const kinds = new Set<string>();
    const forms = new Set<string>();
    for (const climate of [...CLIMATES, 'copper'])
      for (let seed = 0; seed < 60; seed++) {
        const a = rollLand(seed, climate);
        expect(rollLand(seed, climate)).toEqual(a);
        expect(TERRAINS).toContain(a.terrain.kind);
        expect(a.terrain.height).toBeGreaterThan(0);
        expect(a.terrain.sea).toBeLessThanOrEqual(LIMITS.seaMax);
        kinds.add(a.terrain.kind);
        forms.add(a.form?.kind ?? 'round');
      }
    expect(kinds.size).toBe(TERRAINS.length);
    expect(forms.size).toBe(FORMS.length + 1);
  });

  it('a crossed planet takes its form and its land from one of its parents', () => {
    const a = landed(1, 'mountains', 'egg');
    const b = landed(2, 'canyons');
    const lands = new Set<string>();
    const forms = new Set<string>();
    for (let seed = 1; seed <= 24; seed++) {
      const { recipe } = crossPlanets(a, b, { seed });
      lands.add(recipe.terrain?.kind ?? 'smooth');
      forms.add(recipe.form?.kind ?? 'round');
    }
    expect([...lands].sort()).toEqual(['canyons', 'mountains']);
    expect([...forms].sort()).toEqual(['egg', 'round']);
  });
});

describe('the editor on real land', () => {
  it('sets, changes and clears form and land, and undo walks back', () => {
    const e = createEditor(structuredClone(base));
    const before = structuredClone(e.recipe);
    expect(e.apply({ op: 'form', kind: 'cube', amount: 0.5 }).ok).toBe(true);
    expect(e.recipe.form).toEqual({ kind: 'cube', amount: 0.5 });
    expect(e.apply({ op: 'terrain', kind: 'hills', height: 0.6, sea: 0.2 }).ok).toBe(true);
    expect(e.apply({ op: 'terrain', kind: 'terraces' }).ok).toBe(true);
    expect(e.recipe.terrain).toEqual({ kind: 'terraces', height: 0.6, sea: 0.2 });
    expect(e.apply({ op: 'terrain', kind: null }).ok).toBe(true);
    expect('terrain' in e.recipe).toBe(false);
    expect(e.apply({ op: 'form', kind: null }).ok).toBe(true);
    while (e.canUndo) e.undo();
    expect(e.recipe).toEqual(before);
  });

  it('refuses a form or a land it does not know', () => {
    const e = createEditor(structuredClone(base));
    expect(e.apply({ op: 'form', kind: 'banana' }).ok).toBe(false);
    expect(e.apply({ op: 'terrain', kind: 'swamp' }).ok).toBe(false);
    expect(e.recipe).toEqual(base);
  });

  it('the validator drops what it does not know and keeps numbers in range', () => {
    const odd = validatePlanet({
      ...base,
      form: { kind: 'egg', amount: 7 },
      terrain: { kind: 'hills', height: -1, sea: 3 },
    }).recipe;
    expect(odd.form).toEqual({ kind: 'egg', amount: 1 });
    expect(odd.terrain).toEqual({ kind: 'hills', height: 0.05, sea: LIMITS.seaMax });
    const bad = validatePlanet({ ...base, form: 'egg', terrain: { kind: 5 } }).recipe;
    expect('form' in bad || 'terrain' in bad).toBe(false);
  });
});

describe('the birth card', () => {
  it('names the land and the form, and only when there is one', () => {
    const r = landed(1, 'mountains', 'egg');
    expect(birthCardSvg(r, { locale: tr })).toContain('Arazi: Dağlar, Yumurta');
    expect(birthCardSvg(base, { locale: tr })).not.toContain('Arazi:');
  });
});
