/**
 * K13 content packs: registering, loading on demand, the `packs` field of a recipe.
 *
 * The promises: a pack is in completely or not at all; a planet that uses none has exactly the
 * recipe it had before packs existed; a code that names a pack loads it first, and still opens
 * when the pack cannot be had.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Mesh, MeshStandardMaterial } from 'three';
import {
  availablePacks,
  catalogNumber,
  compareVersions,
  decodeGalaxy,
  decodePlanet,
  encodeGalaxy,
  encodePlanet,
  isKnown,
  loadPacks,
  loadedPacks,
  ownerOf,
  readPackRefs,
  readPlanet,
  resetPacks,
  resetRegistry,
  toPlanetJson,
  validateGalaxy,
  validatePlanet,
  type PlanetRecipe,
} from '../src/core/index';
import { createEditor } from '../src/edit/index';
import { box } from '../src/families/index';
import { en, tr } from '../src/locales/index';
import { STEAM_COPPER, examplePlanet, familySpec, mixPlanet, topicRule } from '../src/mixer/index';
import { showActions } from '../src/mixer/show';
import {
  buildPlanet,
  offerPack,
  registerPack,
  type MaterialSource,
  type PlanetPack,
} from '../src/planet/index';
import { Group } from 'three';

const materials: MaterialSource = async () => new MeshStandardMaterial();
const base = examplePlanet();

/** A small but complete pack: two families, a style and a topic about them. */
const kites = (over: Partial<PlanetPack> = {}): PlanetPack => ({
  id: 'kites',
  version: '1.2.0',
  families: [
    {
      spec: {
        id: 'kite-stand',
        params: [{ key: 'size', kind: 'float', min: 0.02, max: 0.03 }],
        footprint: (p) => (p.size as number) * 0.8,
        height: (p) => p.size as number,
        cost: () => 200,
      },
      build: (p, c) => {
        const g = new Group();
        const s = p.size as number;
        g.add(box(c.mats.wood, s, s, s, 0, s / 2, 0));
        return g;
      },
      actions: ['shake'],
    },
    {
      spec: {
        id: 'spool',
        small: true,
        params: [{ key: 'size', kind: 'float', min: 0.006, max: 0.009 }],
        footprint: (p) => (p.size as number) * 0.75,
        height: (p) => p.size as number,
        cost: () => 60,
      },
      build: (p, c) => {
        const g = new Group();
        const s = p.size as number;
        g.add(box(c.mats.trim, s, s, s, 0, s / 2, 0));
        return g;
      },
      main: 'trim',
    },
  ],
  styles: [{ ...STEAM_COPPER, id: 'kite-paper' }],
  topics: [
    {
      id: 'kite-hill',
      hero: { family: 'kite-stand' },
      groups: [
        { family: 'house', count: [3, 4], zone: 'front' },
        { family: 'kite-stand', count: [4, 6], zone: 'any' },
        { family: 'desk', count: [2, 2], zone: 'near', fill: { sets: [[{ family: 'spool' }]] } },
      ],
      pipes: [0, 0],
    },
  ],
  names: {
    en: {
      families: { 'kite-stand': 'Kite stand', spool: 'Spool', house: 'Shed' },
      topics: { 'kite-hill': 'Kite hill' },
    },
    tr: {
      families: { 'kite-stand': 'Uçurtma sehpası', spool: 'Makara' },
      topics: { 'kite-hill': 'Uçurtma tepesi' },
    },
  },
  ...over,
});

const mixKites = (seed = 3): PlanetRecipe =>
  mixPlanet({ seed, mix: { ...base.mix, topic: 'kite-hill', style: 'kite-paper' }, palette: base.palette })
    .recipe;

/** A page that never heard of the pack. */
const forget = () => {
  resetRegistry();
  resetPacks();
};
afterEach(forget);

describe('registering a pack', () => {
  it('makes its things known, buildable, named and owned', () => {
    registerPack(kites());
    expect(loadedPacks()).toEqual([{ id: 'kites', version: '1.2.0' }]);
    expect(isKnown('families', 'kite-stand')).toBe(true);
    expect(ownerOf('families', 'kite-stand')).toBe('kites');
    expect(ownerOf('families', 'house')).toBeUndefined();
    expect(topicRule('kite-hill').id).toBe('kite-hill');
    expect(showActions('kite-stand')).toContain('shake');
    expect(en.names.families['kite-stand']).toBe('Kite stand');
    expect(tr.names.families['spool']).toBe('Makara');
  });

  it('cannot rename or replace what the kit has', () => {
    const house = familySpec('house');
    registerPack(kites());
    expect(en.names.families['house']).toBe('House');
    expect(familySpec('house')).toBe(house);
  });

  it.each([
    [
      'a taken family id',
      () => kites({ families: [{ ...kites().families![0]!, spec: familySpec('house')! }] }),
      /taken/,
    ],
    ['the same id twice', () => kites({ families: [...kites().families!, kites().families![0]!] }), /taken/],
    ['a bad pack id', () => kites({ id: 'My Pack' }), /pack id/],
    ['a bad version', () => kites({ version: 'newest' }), /version/],
    ['a missing need', () => kites({ needs: ['wind'] }), /needs pack "wind"/],
    [
      'a topic with an unknown family',
      () => kites({ topics: [{ id: 'kite-hill', hero: { family: 'dragon' }, groups: [], pipes: [0, 0] }] }),
      /unknown family "dragon"/,
    ],
  ])('refuses %s and changes nothing', (_what, make, why) => {
    expect(() => registerPack(make())).toThrow(why);
    expect(loadedPacks()).toEqual([]);
    for (const id of ['kite-stand', 'spool']) expect(isKnown('families', id)).toBe(false);
    expect(isKnown('topics', 'kite-hill')).toBe(false);
    expect(isKnown('styles', 'kite-paper')).toBe(false);
  });

  it('refuses the same pack twice', () => {
    registerPack(kites());
    expect(() => registerPack(kites())).toThrow(/already loaded/);
  });
});

describe('the packs field of a recipe', () => {
  it('is not there for a planet of built-in things, loaded pack or not', async () => {
    const before = await encodePlanet(validatePlanet(base).recipe);
    registerPack(kites());
    const r = validatePlanet(base).recipe;
    expect('packs' in r).toBe(false);
    expect('packs' in mixPlanet({ seed: 5, mix: base.mix, palette: base.palette }).recipe).toBe(false);
    expect(await encodePlanet(r)).toEqual(before);
  });

  it('names the pack a mixed planet uses, and the recipe passes the validator unchanged', async () => {
    registerPack(kites());
    const r = mixKites();
    expect(r.packs).toEqual([{ id: 'kites', version: '1.2.0' }]);
    expect(r.nodes.some((n) => n.family === 'kite-stand')).toBe(true);
    expect(r.nodes.some((n) => n.family === 'spool')).toBe(true);
    const v = validatePlanet(r);
    expect(v.warnings).toEqual([]);
    expect(v.recipe).toEqual(r);
    expect(Object.keys(v.recipe)).toEqual(Object.keys(r));
    const p = await buildPlanet(r, { materials });
    expect(p.stats.skipped).toBe(0);
    let meshes = 0;
    p.object.traverse((o) => {
      if ((o as Mesh).isMesh) meshes++;
    });
    expect(meshes).toBeGreaterThan(0);
    p.dispose();
  });

  it('cannot be made up: it says what is used, whatever the input says', () => {
    registerPack(kites());
    const r = validatePlanet({ ...base, packs: [{ id: 'kites', version: '1.0.0' }] }).recipe;
    expect('packs' in r).toBe(false);
  });

  it('comes and goes with hand editing', () => {
    registerPack(kites());
    const e = createEditor(base);
    let r = e.apply({ op: 'add', family: 'spool', at: [0.5, 0.06], seed: 1 });
    for (let k = 1; k < 40 && !r.ok; k++)
      r = e.apply({ op: 'add', family: 'spool', at: [(k * 0.097) % 1, 0.06 + (k % 9) * 0.1], seed: 1 });
    expect(r.ok).toBe(true);
    expect(e.recipe.packs).toEqual([{ id: 'kites', version: '1.2.0' }]);
    e.apply({ op: 'remove', id: r.id! });
    expect('packs' in e.recipe).toBe(false);
  });

  it('does not change the catalogue number', () => {
    registerPack(kites());
    const r = mixKites();
    expect(catalogNumber({ ...r, packs: [{ id: 'kites', version: '9.0.0' }] })).toBe(catalogNumber(r));
  });

  it('reads untrusted entries safely', () => {
    expect(readPackRefs('x')).toEqual([]);
    expect(
      readPackRefs([
        null,
        7,
        { id: '__proto__', version: '1.0.0' },
        { id: 'https://evil.example/x.js', version: '1.0.0' },
        { id: 'a', version: 'x' },
        { id: 'a', version: '1.0.0' },
        { id: 'a', version: '2.0.0' },
      ]),
    ).toEqual([{ id: 'a', version: '1.0.0' }]);
    expect(
      readPackRefs(Array.from({ length: 99 }, (_, i) => ({ id: `p${i}`, version: '1.0.0' }))),
    ).toHaveLength(12);
  });

  it('compares versions by number', () => {
    expect(compareVersions('1.10.0', '1.9.9')).toBe(1);
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
    expect(compareVersions('0.9.0', '1.0.0')).toBe(-1);
  });
});

describe('loading a pack when a planet needs it', () => {
  const codes = async () => {
    registerPack(kites());
    const r = mixKites();
    const out = { r, code: (await encodePlanet(r)).code, json: toPlanetJson(r) };
    forget();
    return out;
  };

  it('a share code and a file load the pack they name, once', async () => {
    const { r, code, json } = await codes();
    const load = vi.fn(async () => ({ default: kites() }));
    offerPack('kites', load);
    expect(availablePacks()).toEqual(['kites']);
    expect(load).not.toHaveBeenCalled();
    const [a, b] = await Promise.all([decodePlanet(code), readPlanet(json)]);
    expect(load).toHaveBeenCalledTimes(1);
    for (const v of [a!, b!]) {
      expect(v.warnings).toEqual([]);
      expect(v.recipe).toEqual(r);
    }
  });

  it('a planet without packs loads nothing', async () => {
    const load = vi.fn(async () => kites());
    offerPack('kites', load);
    await decodePlanet((await encodePlanet(base)).code);
    expect(load).not.toHaveBeenCalled();
  });

  it('a galaxy loads the packs of its planets', async () => {
    registerPack(kites());
    const g = validateGalaxy({
      kind: 'galaxy',
      seed: 1,
      orbits: [
        { r: 4, planet: base },
        { r: 6, planet: mixKites() },
      ],
    }).galaxy;
    const code = await encodeGalaxy(g);
    forget();
    offerPack('kites', async () => ({ pack: kites() }));
    const back = (await decodeGalaxy(code))!;
    expect(back.warnings).toEqual([]);
    expect(back.galaxy.orbits[1]!.planet).toEqual(g.orbits[1]!.planet);
  });

  it('opens without a pack nobody offers: the rest stays, a warning says what is missing', async () => {
    const { r, code } = await codes();
    const v = (await decodePlanet(code))!;
    expect(v.warnings.some((w) => w.includes('pack "kites" is not loaded'))).toBe(true);
    expect('packs' in v.recipe).toBe(false);
    const houses = (x: PlanetRecipe) => x.nodes.filter((n) => n.family === 'house').length;
    expect(houses(v.recipe)).toBe(houses(r));
    const p = await buildPlanet(v.recipe, { materials });
    expect(p.stats.built).toBe(v.recipe.nodes.length);
    p.dispose();
  });

  it('a failed download is tried again the next time', async () => {
    const { code } = await codes();
    let online = false;
    offerPack('kites', async () => {
      if (!online) throw new Error('offline');
      return kites();
    });
    expect((await decodePlanet(code))!.recipe.packs).toBeUndefined();
    online = true;
    expect((await decodePlanet(code))!.recipe.packs).toEqual([{ id: 'kites', version: '1.2.0' }]);
  });

  it('loads what a pack needs first, and says what is missing', async () => {
    const wind: PlanetPack = { id: 'wind', version: '1.0.0' };
    offerPack('kites', async () => kites({ needs: ['wind'] }));
    expect(await loadPacks(['kites', 'nothing'])).toEqual(['kites', 'nothing']);
    offerPack('wind', async () => wind);
    expect(await loadPacks(['kites'])).toEqual([]);
    expect(loadedPacks().map((p) => p.id)).toEqual(['wind', 'kites']);
  });

  it('a pack that comes under another name is refused', async () => {
    offerPack('kites', async () => kites({ id: 'other' }));
    expect(await loadPacks(['kites'])).toEqual(['kites']);
    expect(loadedPacks()).toEqual([]);
  });

  it('two packs that need each other do not hang', async () => {
    offerPack('a', async () => ({ id: 'a', version: '1.0.0', needs: ['b'] }));
    offerPack('b', async () => ({ id: 'b', version: '1.0.0', needs: ['a'] }));
    expect(await loadPacks(['a'])).toEqual(['a']);
  }, 3000);

  it('says so when the planet was made with a newer pack', async () => {
    const { code } = await codes();
    offerPack('kites', async () => kites({ version: '1.1.0' }));
    const v = (await decodePlanet(code))!;
    expect(v.warnings).toEqual(['made with pack "kites" 1.2.0, this page has 1.1.0']);
  });
});
