import { isDeepStrictEqual } from 'node:util';
import { MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import {
  LIMITS,
  PATH_WIDTH,
  decodePlanet,
  defaultPlanet,
  encodePlanet,
  validatePlanet,
  type PlanetPath,
  type PlanetRecipe,
} from '../src/core/index';
import { createEditor, placementProblems } from '../src/edit/index';
import {
  HULL_RADIUS,
  TRIANGLE_BUDGET,
  WAYS,
  angle,
  examplePlanet,
  mixPlanet,
  pathBlockers,
  pathCrossings,
  pathTriangles,
  resolvePath,
  rollCards,
  tidyStroke,
  toVec,
  type Cards,
} from '../src/mixer/index';
import { buildPlanet, type MaterialSource } from '../src/planet/index';
import { buildPaths } from '../src/planet/paths';
import { birthCardSvg } from '../src/card/index';
import { en } from '../src/locales/index';
import pathFixtures from '../../../fixtures/path-planets.json';

// K12c: roads, trails and rivers. Kept out of recipes that have none (old codes stay the same),
// checked by the validator, laid by the mixer ("Roads and water"), drawn by hand in the editor,
// built as ribbons on the hull and drawn on the birth card.

const pathPlanets = pathFixtures.planets as unknown as PlanetRecipe[];
const plain: MaterialSource = async () => new MeshStandardMaterial();

/** A short road along the equator, from lon a to lon b. */
const road = (id: string, a: number, b: number, extra: Partial<PlanetPath> = {}): PlanetPath => ({
  id,
  kind: 'road',
  pts: Array.from({ length: 5 }, (_, i) => [a + ((b - a) * i) / 4, 0.5] as [number, number]),
  width: PATH_WIDTH.road!,
  color: null,
  ...extra,
});

describe('recipe paths: validator', () => {
  it('leaves a recipe without paths exactly as before (no "paths" key)', () => {
    const r = validatePlanet(defaultPlanet(4)).recipe;
    expect('paths' in r).toBe(false);
    expect(validatePlanet({ ...defaultPlanet(4), paths: [] }).recipe).toEqual(r);
  });

  it('keeps a sound path, wraps its longitude, snaps it to the grid and fills the width in', () => {
    const v = validatePlanet({
      ...defaultPlanet(4),
      paths: [
        {
          id: 'w1',
          kind: 'river',
          pts: [
            [1.0103, 0.40012],
            [0.05, 0.42],
            [0.1, 0.45],
          ],
          color: '#3366aa',
        },
      ],
    });
    expect(v.warnings).toEqual([]);
    expect(v.recipe.paths).toEqual([
      {
        id: 'w1',
        kind: 'river',
        pts: [
          [0.0105, 0.4],
          [0.05, 0.42],
          [0.1, 0.45],
        ],
        width: PATH_WIDTH.river,
        color: '#3366aa',
      },
    ]);
  });

  it('drops what cannot be a path and says why', () => {
    const v = validatePlanet({
      ...defaultPlanet(4),
      paths: [
        {
          id: 'w1',
          kind: 'motorway',
          pts: [
            [0.1, 0.5],
            [0.2, 0.5],
          ],
        },
        { id: 'w2', kind: 'road', pts: [[0.1, 0.5]] },
        {
          id: 'x9',
          kind: 'road',
          pts: [
            [0.1, 0.5],
            [0.2, 0.5],
          ],
        },
        {
          id: 'w4',
          kind: 'road',
          pts: [
            [0.1, 0.5],
            [0.1, 0.5],
          ],
        },
        'w5',
      ],
    });
    expect(v.recipe.paths).toBeUndefined();
    expect(v.warnings.length).toBeGreaterThanOrEqual(5);
  });

  it('holds the limits: paths, points per path, points in all, width', () => {
    const many = Array.from({ length: LIMITS.paths + 3 }, (_, i) =>
      road(`w${i + 1}`, 0.01 * i, 0.01 * i + 0.004),
    );
    const v = validatePlanet({ ...defaultPlanet(4), paths: many });
    expect(v.recipe.paths).toHaveLength(LIMITS.paths);
    expect(v.warnings.some((w) => w.includes('path'))).toBe(true);

    const long = {
      id: 'w1',
      kind: 'road',
      pts: Array.from({ length: LIMITS.pointsPerPath + 10 }, (_, i) => [i * 0.002, 0.5]),
      width: 1,
    };
    const l = validatePlanet({ ...defaultPlanet(4), paths: [long] }).recipe.paths![0]!;
    expect(l.pts.length).toBeLessThanOrEqual(LIMITS.pointsPerPath);
    expect(l.width).toBe(LIMITS.pathWidthMax);
    const total = validatePlanet({
      ...defaultPlanet(4),
      paths: Array.from({ length: LIMITS.paths }, (_, k) => ({
        id: `w${k + 1}`,
        kind: 'trail',
        pts: Array.from({ length: LIMITS.pointsPerPath }, (_, i) => [
          i * 0.0015,
          (k + 1) / (LIMITS.paths + 2),
        ]),
      })),
    }).recipe.paths!;
    expect(total.reduce((t, p) => t + p.pts.length, 0)).toBeLessThanOrEqual(LIMITS.pathPoints);
  });

  it('ties ends only to objects standing on the surface; others are untied with a warning', () => {
    const r = examplePlanet();
    const standing = r.nodes.find((n) => n.at && !n.link)!;
    const v = validatePlanet({ ...r, paths: [road('w1', 0.1, 0.2, { ends: [standing.id, 'n999'] })] });
    expect(v.recipe.paths![0]!.ends).toEqual([standing.id, null]);
    expect(v.warnings.some((w) => w.includes('n999'))).toBe(true);
    const none = validatePlanet({ ...r, paths: [road('w1', 0.1, 0.2, { ends: ['n999', null] })] });
    expect('ends' in none.recipe.paths![0]!).toBe(false);
  });

  it('puts paths before extra, so a validated recipe validates to itself', () => {
    const r = mixPlanet({ seed: 41, ...cards(3), ways: 'both' }).recipe;
    const keys = Object.keys(r);
    if (keys.includes('extra')) expect(keys.indexOf('paths')).toBeLessThan(keys.indexOf('extra'));
    expect(isDeepStrictEqual(validatePlanet(r).recipe, r)).toBe(true);
  });
});

describe('recipe paths: share codes', () => {
  it('round-trip exactly, and a planet without paths gives the same code as before paths existed', async () => {
    const r = pathPlanets[0]!;
    const v = validatePlanet(r).recipe;
    const { code } = await encodePlanet(v);
    expect((await decodePlanet(code))?.recipe).toEqual(v);
    const { paths: _gone, ...without } = v;
    const plainCode = (await encodePlanet(without)).code;
    expect((await decodePlanet(plainCode))?.recipe).toEqual(without);
    expect(plainCode.length).toBeLessThan(code.length);
  });
});

describe('tidyStroke', () => {
  it('turns a shaky line into an even one with far fewer points', () => {
    const raw = Array.from(
      { length: 80 },
      (_, i) => [0.2 + i * 0.002, 0.5 + (i % 2 ? 0.0015 : -0.0015)] as [number, number],
    );
    const pts = tidyStroke(raw);
    expect(pts.length).toBeGreaterThanOrEqual(2);
    expect(pts.length).toBeLessThan(raw.length / 2);
    const v = pts.map(([a, b]) => toVec(a, b));
    for (let i = 1; i < v.length - 1; i++) {
      const step = angle(v[i - 1]!, v[i]!);
      expect(step).toBeGreaterThan(0.02);
      expect(step).toBeLessThan(0.04);
      // no zigzag left (it swung 0.0015 each way): every point sits on the equator within the grid
      expect(pts[i]![1]).toBeGreaterThanOrEqual(0.499);
      expect(pts[i]![1]).toBeLessThanOrEqual(0.501);
    }
  });

  it('gives nothing for a tap or a tiny scribble', () => {
    expect(tidyStroke([[0.3, 0.5]])).toEqual([]);
    expect(
      tidyStroke([
        [0.3, 0.5],
        [0.301, 0.5],
        [0.3, 0.501],
      ]),
    ).toEqual([]);
  });

  it('is the same for the same input (exact maths)', () => {
    const raw = Array.from({ length: 40 }, (_, i) => [0.6 + i * 0.003, 0.3 + i * 0.002] as [number, number]);
    expect(tidyStroke(raw)).toEqual(tidyStroke(raw.map((p) => [...p] as [number, number])));
  });
});

function cards(i: number): Cards {
  const base = examplePlanet();
  return rollCards({ mix: base.mix, palette: base.palette }, new Set(), i * 2654435761);
}

describe('mixer: roads and water', () => {
  it('lays nothing by default, so every old mix is the same recipe', () => {
    for (let i = 0; i < 20; i++) {
      const c = cards(i);
      const a = mixPlanet({ seed: i * 977, ...c }).recipe;
      const b = mixPlanet({ seed: i * 977, ...c, ways: 'none' }).recipe;
      expect(b).toEqual(a);
      expect('paths' in a).toBe(false);
    }
  });

  it('is the same for the same seed and cards', () => {
    for (const ways of WAYS) {
      const a = mixPlanet({ seed: 2026, ...cards(5), ways }).recipe;
      const b = mixPlanet({ seed: 2026, ...cards(5), ways }).recipe;
      expect(b).toEqual(a);
    }
  });

  it('keeps every rule: valid, inside the budget, nothing standing on a path, roads go round objects', () => {
    let rivers = 0;
    let roads = 0;
    for (let i = 0; i < 60; i++) {
      const ways = WAYS[1 + (i % 3)]!;
      const r = mixPlanet({ seed: (i * 40503) >>> 0, ...cards(i), ways }).recipe;
      const v = validatePlanet(r);
      expect(v.warnings).toEqual([]);
      expect(isDeepStrictEqual(v.recipe, r)).toBe(true);
      expect(placementProblems(r.nodes)).toEqual([]);
      const ps = r.paths ?? [];
      for (const p of ps) {
        expect(p.kept).toBeUndefined();
        if (ways === 'rivers') expect(p.kind).toBe('river');
        if (ways === 'roads') expect(p.kind).not.toBe('river');
        if (p.kind === 'river') rivers++;
        else roads++;
        const ignore = new Set<string>();
        for (const e of p.ends ?? []) if (e) ignore.add(e);
        expect(pathBlockers(r.nodes, resolvePath(r.nodes, p), p.width, ignore), `${i} ${p.id}`).toEqual([]);
      }
      expect(pathTriangles(r.nodes, ps)).toBeLessThan(TRIANGLE_BUDGET);
    }
    expect(rivers).toBeGreaterThan(20);
    expect(roads).toBeGreaterThan(20);
  });

  it('"mix again" keeps hand-drawn paths and lays new ones beside them', () => {
    const c = cards(7);
    const first = mixPlanet({ seed: 8, ...c, ways: 'none' }).recipe;
    const drawn = road('w1', 0.1, 0.25, { kept: true });
    const again = mixPlanet({ seed: 9, ...c, ways: 'both', paths: [drawn] }).recipe;
    expect(again.paths![0]).toEqual(drawn);
    expect(new Set(again.paths!.map((p) => p.id)).size).toBe(again.paths!.length);
    // nothing new stands on the kept road
    const line = resolvePath(again.nodes, drawn);
    expect(pathBlockers(again.nodes, line, drawn.width, new Set())).toEqual([]);
    expect(first.nodes.length).toBeGreaterThan(0);
  });
});

describe('editor: path operations', () => {
  it('adds, changes, erases into pieces and removes a path; undo walks back exactly', () => {
    const e = createEditor(defaultPlanet(7));
    const states = [structuredClone(e.recipe)];
    const add = e.apply({ op: 'path-add', kind: 'road', pts: road('x', 0.1, 0.4).pts });
    expect(add.ok).toBe(true);
    expect(add.id).toBe('w1');
    expect(e.recipe.paths![0]!.kept).toBe(true);
    states.push(structuredClone(e.recipe));
    expect(e.apply({ op: 'path-set', id: 'w1', kind: 'trail', width: 0.03 }).ok).toBe(true);
    expect(e.recipe.paths![0]).toMatchObject({ kind: 'trail', width: 0.03 });
    states.push(structuredClone(e.recipe));
    // the eraser in the middle: two pieces, the first keeps the id
    expect(e.apply({ op: 'path-erase', at: [0.25, 0.5], radius: 0.03 }).ok).toBe(true);
    expect(e.recipe.paths!.map((p) => p.id)).toEqual(['w1', 'w2']);
    states.push(structuredClone(e.recipe));
    expect(e.apply({ op: 'path-remove', id: 'w2' }).ok).toBe(true);
    expect(e.recipe.paths!.map((p) => p.id)).toEqual(['w1']);
    for (let i = states.length - 1; i >= 0; i--) {
      e.undo();
      expect(e.recipe).toEqual(states[i]);
      if (i === 0) break;
    }
    expect(validatePlanet(e.recipe).warnings).toEqual([]);
  });

  it('refuses a path that is too short or of an unknown kind', () => {
    const e = createEditor(defaultPlanet(7));
    expect(e.apply({ op: 'path-add', kind: 'road', pts: [[0.1, 0.5]] }).reason).toBe('too-short');
    expect(e.apply({ op: 'path-add', kind: 'canal', pts: road('x', 0.1, 0.2).pts }).ok).toBe(false);
  });

  it('unties an end when its object goes, and notes an object standing on a new path', () => {
    const e = createEditor(defaultPlanet(7));
    const house = e.apply({ op: 'add', family: 'house', at: [0.3, 0.5] });
    expect(house.ok).toBe(true);
    const p = e.apply({
      op: 'path-add',
      kind: 'road',
      pts: road('x', 0.32, 0.5).pts,
      ends: [house.id!, null],
    });
    expect(p.ok).toBe(true);
    expect(e.recipe.paths![0]!.ends).toEqual([house.id, null]);
    expect(e.apply({ op: 'remove', id: house.id! }).ok).toBe(true);
    expect(e.recipe.paths![0]!.ends).toBeUndefined();
    expect(validatePlanet(e.recipe).warnings).toEqual([]);

    const over = e.apply({ op: 'add', family: 'house', at: [0.4, 0.5] });
    expect(over.ok).toBe(true);
    expect(over.notes.some((n) => n.includes('stands on path w1'))).toBe(true);
  });
});

describe('built paths', () => {
  it('builds every fixture planet with its ribbons inside the budget, bridges at crossings', async () => {
    for (const raw of pathPlanets) {
      const r = validatePlanet(raw).recipe;
      expect(r.paths?.length).toBeGreaterThan(0);
      const p = await buildPlanet(r, { materials: plain });
      expect(p.stats.triangles).toBeLessThanOrEqual(TRIANGLE_BUDGET);
      const g = p.object.getObjectByName('paths');
      expect(g).toBeDefined();
      p.dispose();
      const only = buildPaths(r, { hullSegments: 64, flat: false })!;
      expect(only.triangles).toBeGreaterThan(0);
      // the estimate the mixer and editor use is never below what is built
      expect(only.triangles).toBeLessThanOrEqual(pathTriangles(r.nodes, r.paths!));
      expect(only.flowing).toBe(r.paths!.some((x) => x.kind === 'river'));
      only.dispose();
    }
    expect(pathPlanets.some((r) => pathCrossings(r.nodes, r.paths!).length)).toBe(true);
  });

  it('a planet without paths builds no paths group', async () => {
    const r = examplePlanet();
    expect(buildPaths(r, { hullSegments: 64, flat: false })).toBeNull();
    const p = await buildPlanet(r, { materials: plain });
    expect(p.object.getObjectByName('paths')).toBeUndefined();
    p.dispose();
  });

  it('ribbons lie on the hull: every vertex is just above its surface', () => {
    const r = validatePlanet(pathPlanets[1]!).recipe;
    const only = buildPaths(r, { hullSegments: 64, flat: false })!;
    let low = Infinity;
    only.object.traverse((o) => {
      const pos = (
        o as {
          geometry?: {
            attributes?: {
              position?: {
                count: number;
                getX(i: number): number;
                getY(i: number): number;
                getZ(i: number): number;
              };
            };
          };
        }
      ).geometry?.attributes?.position;
      if (!pos) return;
      for (let i = 0; i < pos.count; i++)
        low = Math.min(low, Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i)));
    });
    // the hull's facets sit at most a little inside the sphere of radius HULL_RADIUS
    expect(low).toBeGreaterThan(HULL_RADIUS * 0.99);
    only.dispose();
  });
});

describe('birth card', () => {
  it('draws the paths on the front of the planet, and nothing for a planet without', () => {
    const r = validatePlanet(pathPlanets[0]!).recipe;
    const svg = birthCardSvg({ ...r, born: '2026-12-08T14:32', by: 'Zero' }, { locale: en });
    const { paths: _gone, ...without } = r;
    const bare = birthCardSvg(
      { ...(without as PlanetRecipe), born: '2026-12-08T14:32', by: 'Zero' },
      { locale: en },
    );
    expect(svg.length).toBeGreaterThan(bare.length);
    const colours = ['#4b4741', '#9a7651', '#3c7fae'];
    expect(colours.some((c) => svg.includes(`stroke="${c}"`))).toBe(true);
    expect(colours.some((c) => bare.includes(`stroke="${c}"`))).toBe(false);
  });
});
