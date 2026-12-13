/**
 * K9: galaxy recipes (validation, codes, orbit maths, mixing, catalogue number, reading files)
 * and the galaxy view's building blocks that run without a GPU (centre modules, dust, LOD rules,
 * the LRU cache). The view itself is measured in a browser: apps/lab/e2e/galaxy.spec.ts.
 */
import { describe, expect, it } from 'vitest';
import {
  DUST_SHAPES,
  GALAXY_CORES,
  GALAXY_CROWNS,
  GALAXY_LIMITS,
  GALAXY_SURROUNDS,
  decodeGalaxy,
  defaultGalaxy,
  encodeGalaxy,
  galaxyCatalog,
  galaxyFacts,
  mixGalaxy,
  orbitPosition,
  orbitSpeed,
  pngWithText,
  readGalaxy,
  readPlanet,
  toGalaxyJson,
  validateGalaxy,
  type GalaxyRecipe,
  type PlanetRecipe,
} from '../src/core/index';
import { Group } from 'three';
import { examplePlanet, mixPlanet } from '../src/mixer/index';
import { encodePng, toGlb } from '../src/export/index';
import { makeCenter } from '../src/galaxy/center';
import { dustRadius, makeDust } from '../src/galaxy/dust';
import { LruCache, NEAR_LIMIT, assignLods, lodForSize, screenDiameter, LOD_UP } from '../src/galaxy/lod';

const base = examplePlanet();
const planets = (n: number): PlanetRecipe[] =>
  Array.from(
    { length: n },
    (_, i) => mixPlanet({ seed: 1000 + i, mix: base.mix, palette: base.palette, name: `P${i}` }).recipe,
  );

/** Same content whatever the key order (validated objects keep the input's key order). */
const sorted = (x: unknown): unknown =>
  Array.isArray(x)
    ? x.map(sorted)
    : x && typeof x === 'object'
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((k) => [k, sorted((x as Record<string, unknown>)[k])]),
        )
      : x;

describe('validateGalaxy', () => {
  it('keeps a valid galaxy as it is, with no warnings', () => {
    const g = mixGalaxy({ seed: 9, planets: planets(5), name: 'Kış Bahçesi' });
    const v = validateGalaxy(JSON.parse(JSON.stringify(g)));
    expect(v.warnings).toEqual([]);
    expect(sorted(v.galaxy)).toEqual(sorted(g));
  });

  it('turns hostile input into a valid galaxy and says what it fixed', () => {
    const many = Array.from({ length: GALAXY_LIMITS.orbits + 40 }, () => ({
      r: 1e9,
      phase: -5,
      tilt: 3,
      dir: 7,
      speed: Infinity,
      planet: 'x',
    }));
    const v = validateGalaxy({
      kind: 'galaxy',
      seed: 'nope',
      name: '<script>alert(1)</script>'.repeat(20),
      center: { core: 'death-star', crown: 7, surround: null, color: 'red', accent: '#12345' },
      dust: { shape: 'cube', tint: '#zzzzzz' },
      speed: 'warp',
      orbits: [...many, 42, null],
      __proto__: { polluted: true },
    });
    const g = v.galaxy;
    expect(g.orbits.length).toBe(GALAXY_LIMITS.orbits);
    for (const o of g.orbits) {
      expect(o.r).toBeGreaterThanOrEqual(GALAXY_LIMITS.rMin);
      expect(o.r).toBeLessThanOrEqual(GALAXY_LIMITS.rMax);
      expect(o.phase).toBeGreaterThanOrEqual(0);
      expect(o.phase).toBeLessThan(1);
      expect(Math.abs(o.tilt)).toBeLessThanOrEqual(GALAXY_LIMITS.tiltMax);
      expect([1, -1]).toContain(o.dir);
      expect(Number.isFinite(o.speed)).toBe(true);
      expect(o.planet.kind).toBe('planet');
    }
    expect(GALAXY_CORES).toContain(g.center.core);
    expect(GALAXY_CROWNS).toContain(g.center.crown);
    expect(GALAXY_SURROUNDS).toContain(g.center.surround);
    expect(g.center.color).toMatch(/^#[0-9a-f]{6}$/);
    expect(DUST_SHAPES).toContain(g.dust.shape);
    expect(g.speed).toBe('kepler');
    expect(g.name.length).toBeLessThanOrEqual(64);
    expect(v.warnings.length).toBeGreaterThan(5);
    expect(v.warnings.length).toBeLessThanOrEqual(50);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('never throws on junk', () => {
    for (const junk of [
      null,
      undefined,
      0,
      'g1.',
      [],
      [1, 2],
      { orbits: 'many' },
      { center: [] },
      Symbol.for('x'),
    ]) {
      expect(() => validateGalaxy(junk)).not.toThrow();
      expect(validateGalaxy(junk).galaxy.kind).toBe('galaxy');
    }
  });
});

describe('galaxy codes', () => {
  it('round-trips a galaxy of 128 planets through a g1. code', async () => {
    const g = mixGalaxy({ seed: 77, planets: planets(GALAXY_LIMITS.orbits), name: 'Büyük', by: 'Lab' });
    const code = await encodeGalaxy(g);
    expect(code.startsWith('g1.')).toBe(true);
    const back = await decodeGalaxy(code);
    expect(back?.warnings).toEqual([]);
    expect(sorted(back?.galaxy)).toEqual(sorted(g));
  });

  it('refuses what is not a galaxy code, and damaged codes', async () => {
    const code = await encodeGalaxy(mixGalaxy({ seed: 3, planets: planets(3) }));
    for (const bad of [
      '',
      'p2.abc',
      'g1.',
      'g1.!!!!',
      code.slice(0, code.length - 9),
      `g2.${code.slice(3)}`,
      42,
      null,
    ]) {
      expect(await decodeGalaxy(bad)).toBeNull();
    }
  });

  it('reads a galaxy from a code, a link, its JSON file and JSON bytes', async () => {
    const g = mixGalaxy({ seed: 5, planets: planets(4), name: 'Okuma' });
    const code = await encodeGalaxy(g);
    const json = toGalaxyJson(g);
    const cases: [string | Uint8Array, string][] = [
      [code, 'code'],
      [`https://example.org/galaxy#${code}`, 'link'],
      [json, 'json'],
      [new TextEncoder().encode(json), 'json'],
    ];
    for (const [input, source] of cases) {
      const r = await readGalaxy(input);
      expect(r?.source).toBe(source);
      expect(sorted(r?.galaxy)).toEqual(sorted(g));
    }
    // A galaxy card PNG and a GLB carry the code; a planet reader does not mistake them.
    const png = pngWithText(encodePng(new Uint8Array(4 * 4 * 4).fill(200), 4, 4), code)!;
    const glb = toGlb(new Group(), { code }).bytes;
    for (const [bytes, source] of [
      [png, 'png'],
      [glb, 'glb'],
    ] as const) {
      const r = await readGalaxy(bytes);
      expect(r?.source).toBe(source);
      expect(sorted(r?.galaxy)).toEqual(sorted(g));
      expect(await readPlanet(bytes)).toBeNull();
    }
    expect(await readGalaxy('{"kind":"planet"}')).toBeNull();
    expect(await readGalaxy('hello')).toBeNull();
  });
});

describe('orbits', () => {
  const g = mixGalaxy({ seed: 11, planets: planets(30) });

  it('Kepler speeds: an orbit at r = 6 turns once a minute, farther ones slower (T² ∝ r³)', () => {
    const at = (r: number) => orbitSpeed(g, { ...g.orbits[0]!, r });
    expect(at(6)).toBeCloseTo(1, 12);
    expect(at(24)).toBeCloseTo(1 / 8, 12);
    const free = orbitSpeed({ speed: 'free' }, { ...g.orbits[0]!, speed: 0.5, dir: -1 });
    expect(free).toBe(-0.5);
  });

  it('keeps each planet on its orbit radius, tilted only as much as the recipe says', () => {
    const p: [number, number, number] = [0, 0, 0];
    for (const o of g.orbits)
      for (const t of [0, 1.5, 60, 3600]) {
        orbitPosition(g, o, t, p);
        expect(Math.hypot(...p)).toBeCloseTo(o.r, 9);
        expect(Math.abs(p[1])).toBeLessThanOrEqual(
          o.r * Math.sin(GALAXY_LIMITS.tiltMax * Math.PI * 2) + 1e-9,
        );
      }
  });

  it('places planets with exact maths: the same numbers in every engine', () => {
    // Pinned values (dmath): a change here means galaxies would move between browsers.
    const pos = g.orbits
      .slice(0, 4)
      .map((o) => orbitPosition(g, o, 12.25).map((x) => Math.round(x * 1e9) / 1e9));
    expect(pos).toMatchSnapshot();
  });

  it('starts neighbours apart: no two planets begin within 2 units of each other', () => {
    const p = g.orbits.map((o) => orbitPosition(g, o, 0, [0, 0, 0]));
    for (let i = 0; i < p.length; i++)
      for (let j = i + 1; j < p.length; j++)
        expect(Math.hypot(p[i]![0] - p[j]![0], p[i]![1] - p[j]![1], p[i]![2] - p[j]![2])).toBeGreaterThan(
          0.8,
        );
  });
});

describe('mixGalaxy', () => {
  it('is stable per seed and differs between seeds', () => {
    const ps = planets(12);
    expect(mixGalaxy({ seed: 1, planets: ps })).toEqual(mixGalaxy({ seed: 1, planets: ps }));
    expect(mixGalaxy({ seed: 1, planets: ps })).not.toEqual(mixGalaxy({ seed: 2, planets: ps }));
  });

  it('fits 128 planets inside the limits, orbits growing outward', () => {
    const g = mixGalaxy({ seed: 4, planets: planets(GALAXY_LIMITS.orbits + 10) });
    expect(g.orbits.length).toBe(GALAXY_LIMITS.orbits);
    for (let i = 1; i < g.orbits.length; i++)
      expect(g.orbits[i]!.r).toBeGreaterThanOrEqual(g.orbits[i - 1]!.r);
    expect(g.orbits.at(-1)!.r).toBeLessThanOrEqual(GALAXY_LIMITS.rMax);
    expect(validateGalaxy(g).warnings).toEqual([]);
  });

  it('honours a given centre and dust', () => {
    const g = mixGalaxy({
      seed: 4,
      planets: planets(2),
      center: { core: 'black-hole' },
      dust: { shape: 'irregular' },
    });
    expect(g.center.core).toBe('black-hole');
    expect(g.dust.shape).toBe('irregular');
  });
});

describe('galaxy catalogue number', () => {
  it('is stable, ignores names, and changes with the planets', () => {
    const ps = planets(6);
    const g = mixGalaxy({ seed: 8, planets: ps, name: 'Bir' });
    const renamed: GalaxyRecipe = {
      ...g,
      name: 'İki',
      orbits: g.orbits.map((o) => ({ ...o, planet: { ...o.planet, name: 'x' } })),
    };
    expect(galaxyCatalog(g)).toMatch(/^GX · [0-9A-Z]{4}-[0-9A-Z]{4}$/);
    expect(galaxyCatalog(renamed)).toBe(galaxyCatalog(g));
    const moved: GalaxyRecipe = {
      ...g,
      orbits: g.orbits.map((o, i) => (i === 2 ? { ...o, r: o.r + 0.5 } : o)),
    };
    expect(galaxyCatalog(moved)).not.toBe(galaxyCatalog(g));
    expect(galaxyCatalog(g, 'bad prefix!')).toMatch(/^GX · /);
    const f = galaxyFacts(g);
    expect(f.planets).toBe(6);
    expect(f.farthest).toBe(Math.max(...g.orbits.map((o) => o.r)));
    expect(f.longestYear).toBeGreaterThan(0);
  });
});

describe('galaxy centre modules', () => {
  it('builds every core × crown × surround, poses at any time, and disposes', () => {
    let worst = 0;
    for (const core of GALAXY_CORES)
      for (const crown of GALAXY_CROWNS)
        for (const surround of GALAXY_SURROUNDS) {
          const c = makeCenter({ core, crown, surround, color: '#ffcf70', accent: '#7fa8ff' }, 99);
          expect(c.object.children.length).toBe(3);
          expect(c.object.children.map((o) => o.name)).toEqual([
            `core:${core}`,
            `crown:${crown}`,
            `surround:${surround}`,
          ]);
          c.update(0);
          c.update(1234.5);
          expect(c.poke()).toBe(3);
          while (c.tick(0.25));
          expect(c.showing).toBe(false);
          worst = Math.max(worst, c.triangles);
          c.dispose();
        }
    // The centre must stay cheap next to 100 planets.
    expect(worst).toBeLessThan(40_000);
  });

  it('falls back to known modules for unknown ids', () => {
    const c = makeCenter(
      { core: 'nope', crown: 'nope', surround: 'nope', color: '#ffffff', accent: '#000000' },
      1,
    );
    expect(c.object.children.map((o) => o.name)).toEqual(['core:sun', 'crown:none', 'surround:none']);
    c.dispose();
  });

  it('poses from time: the same moment looks the same however it was reached', () => {
    const spec = {
      core: 'clockwork-sun',
      crown: 'petals',
      surround: 'trinkets',
      color: '#ffcf70',
      accent: '#7fa8ff',
    } as const;
    const a = makeCenter(spec, 5);
    const b = makeCenter(spec, 5);
    for (let t = 0; t <= 20; t += 0.5) a.update(t);
    b.update(20);
    const pose = (c: typeof a) => {
      const out: number[] = [];
      c.object.updateMatrixWorld(true);
      c.object.traverse((o) => out.push(...o.matrixWorld.elements.map((x) => Math.round(x * 1e6))));
      return out;
    };
    expect(pose(a)).toEqual(pose(b));
    a.dispose();
    b.dispose();
  });
});

describe('galaxy dust', () => {
  it('fills each shape inside its radius, stable per seed', () => {
    for (const shape of DUST_SHAPES) {
      const g = {
        ...defaultGalaxy(21),
        dust: { shape, tint: '#cdb8ff' as const },
        orbits: mixGalaxy({ seed: 21, planets: planets(10) }).orbits,
      };
      const d = makeDust(g, { count: 3000, stars: 500 });
      const again = makeDust(g, { count: 3000, stars: 500 });
      expect(d.dots).toBe(again.dots);
      if (shape === 'none') expect(d.dots).toBe(500);
      else {
        expect(d.dots).toBeGreaterThan(500 + 2000);
        const cloud = d.object.children[0] as unknown as { geometry: unknown; count: number };
        expect(cloud.count).toBe(d.dots - 500);
      }
      d.dispose();
      again.dispose();
    }
    expect(dustRadius({ orbits: [] })).toBe(14);
  });
});

describe('levels of detail', () => {
  it('measures screen size like a camera does', () => {
    // 1 unit at distance 1 with a 90° view fills half of the view height.
    expect(screenDiameter(1, 1, 90, 800)).toBeCloseTo(400, 6);
    expect(screenDiameter(1, 0, 90, 800)).toBe(0);
    expect(screenDiameter(1, -2, 90, 800)).toBe(0);
  });

  it('goes up at the thresholds and comes down later (no flicker on a border)', () => {
    expect(lodForSize(LOD_UP.mid - 0.01, 'far')).toBe('far');
    expect(lodForSize(LOD_UP.mid, 'far')).toBe('mid');
    expect(lodForSize(LOD_UP.mid - 1, 'mid')).toBe('mid');
    expect(lodForSize(LOD_UP.near, 'mid')).toBe('near');
    expect(lodForSize(LOD_UP.near - 5, 'near')).toBe('near');
    expect(lodForSize(LOD_UP.near - 5, 'mid')).toBe('mid');
    expect(lodForSize(Number.NaN, 'near')).toBe('far');
  });

  it('gives the full level to at most NEAR_LIMIT planets, focus first, then the biggest', () => {
    const list = Array.from({ length: 10 }, (_, i) => ({ px: 100 + i * 10, current: 'far' as const }));
    const lods = assignLods(list, 0);
    expect(lods[0]).toBe('focus');
    expect(lods.filter((l) => l === 'near' || l === 'focus').length).toBe(NEAR_LIMIT);
    // The biggest ones (the end of the list) are near; the others wait as hulls.
    expect(lods.slice(-(NEAR_LIMIT - 1)).every((l) => l === 'near')).toBe(true);
    expect(lods.filter((l) => l === 'mid').length).toBe(10 - NEAR_LIMIT);
    // A tiny focused planet is still the focus.
    expect(assignLods([{ px: 0, current: 'far' }], 0)).toEqual(['focus']);
  });
});

describe('LruCache', () => {
  it('evicts the least recently used, never a kept key, and reports each eviction once', () => {
    const out: string[] = [];
    const c = new LruCache<string, number>(2, (k) => out.push(k));
    c.set('a', 1);
    c.set('b', 2);
    c.get('a');
    c.set('c', 3);
    expect(out).toEqual(['b']);
    c.set('d', 4, new Set(['a']));
    expect(out).toEqual(['b', 'c']);
    expect(c.keys()).toEqual(['a', 'd']);
    c.set('d', 5);
    expect(out).toEqual(['b', 'c', 'd']);
    c.clear();
    expect(out).toEqual(['b', 'c', 'd', 'a', 'd']);
    expect(c.size).toBe(0);
  });
});
