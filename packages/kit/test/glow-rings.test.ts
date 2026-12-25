/**
 * K14b light and rings: the glow colour, polar lights and the hand-picked ring styles.
 *
 * The promises checked here: a planet without polar lights has no `aurora` field and the same share
 * code as before; the mixer only ever picks the four old ring styles, so old seeds keep the planets
 * they always made; the validator keeps a known style and drops an unknown one; the editor's `air`
 * and `ring` steps change one thing each and undo in one step; every ring style builds (lit ones
 * glow, decorated ones carry their beads); the ticker spells the planet's name with Turkish letters;
 * polar lights are built over both poles, animate the planet and never go into a GLB.
 */
import { describe, expect, it } from 'vitest';
import { Mesh, MeshStandardMaterial, PerspectiveCamera, type DataTexture, type Object3D } from 'three';
import { MIXED_RING_STYLES, RING_STYLES, validatePlanet, type PlanetRecipe } from '../src/core/index';
import { decodePlanet, encodePlanet } from '../src/core/codec';
import { examplePlanet, mixPlanet } from '../src/mixer/index';
import { createEditor } from '../src/edit/index';
import { toGlb } from '../src/export/index';
import { en, tr } from '../src/locales/index';
import {
  DECORATED_RING_STYLES,
  HAND_RING_STYLES,
  buildPlanet,
  ringLook,
  tickerText,
  type MaterialSource,
} from '../src/planet/index';

const materials: MaterialSource = async () => new MeshStandardMaterial();
const base = examplePlanet();

/** The example planet with one ring of this style. */
const ringed = (style: string, extra: Partial<PlanetRecipe> = {}): PlanetRecipe =>
  validatePlanet({
    ...base,
    ...extra,
    rings: [{ inner: 1.5, outer: 2.1, tilt: 0.03, style, color: '#d08040' }],
  }).recipe;

const named = (o: Object3D, name: string): Object3D[] => {
  const out: Object3D[] = [];
  o.traverse((c) => {
    if (c.name === name) out.push(c);
  });
  return out;
};

describe('ring styles in the catalog', () => {
  it('keeps the four old styles first and adds eight hand-picked ones, named in both languages', () => {
    expect(RING_STYLES.slice(0, 4)).toEqual(['flat', 'lined', 'grainy', 'dust']);
    expect(MIXED_RING_STYLES).toEqual(['flat', 'lined', 'grainy', 'dust']);
    expect([...HAND_RING_STYLES].sort()).toEqual(RING_STYLES.slice(4).sort());
    for (const s of DECORATED_RING_STYLES) expect(HAND_RING_STYLES).toContain(s);
    for (const s of RING_STYLES) {
      expect(tr.names.ringStyles[s], s).toBeTruthy();
      expect(en.names.ringStyles[s], s).toBeTruthy();
    }
  });

  it('the mixer never picks a hand-picked style', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const r = mixPlanet({ seed, mix: base.mix, palette: base.palette, rings: 3 }).recipe;
      expect(r.rings).toHaveLength(3);
      for (const ring of r.rings) expect(MIXED_RING_STYLES, `seed ${seed}`).toContain(ring.style);
    }
  });

  it('the validator keeps a known style, swaps an unknown one and survives a share code', async () => {
    const r = ringed('ticker');
    expect(r.rings[0]!.style).toBe('ticker');
    const back = await decodePlanet((await encodePlanet(r)).code);
    expect(back?.recipe.rings[0]!.style).toBe('ticker');
    const bad = validatePlanet({
      ...base,
      rings: [{ inner: 1.5, outer: 2.1, tilt: 0, style: 'neon', color: null }],
    });
    expect(RING_STYLES).toContain(bad.recipe.rings[0]!.style);
    expect(bad.recipe.rings[0]!.style).not.toBe('neon');
    expect(bad.warnings.length).toBeGreaterThan(0);
  });
});

describe('polar lights in the recipe', () => {
  it('a planet without polar lights has no field and the same share code', async () => {
    const r = validatePlanet(base).recipe;
    expect('aurora' in r.atmosphere).toBe(false);
    const zero = validatePlanet({ ...base, atmosphere: { ...base.atmosphere, aurora: 0 } }).recipe;
    expect('aurora' in zero.atmosphere).toBe(false);
    expect((await encodePlanet(zero)).code).toBe((await encodePlanet(r)).code);
  });

  it('keeps a strength in 0..1 and survives a share code', async () => {
    const r = validatePlanet({ ...base, atmosphere: { ...base.atmosphere, aurora: 0.6 } }).recipe;
    expect(r.atmosphere.aurora).toBe(0.6);
    expect(
      validatePlanet({ ...base, atmosphere: { ...base.atmosphere, aurora: 7 } }).recipe.atmosphere.aurora,
    ).toBe(1);
    const back = await decodePlanet((await encodePlanet(r)).code);
    expect(back?.recipe.atmosphere.aurora).toBe(0.6);
  });
});

describe('light and rings in the editor', () => {
  it('sets the glow colour, strength and polar lights, each undone in one step', () => {
    const ed = createEditor(validatePlanet(base).recipe);
    expect(ed.apply({ op: 'air', tint: '#ff00aa' }).ok).toBe(true);
    expect(ed.apply({ op: 'air', glow: 3 }).ok).toBe(true);
    expect(ed.apply({ op: 'air', aurora: 0.5 }).ok).toBe(true);
    expect(ed.recipe.atmosphere).toMatchObject({ tint: '#ff00aa', glow: 1, aurora: 0.5 });
    expect(ed.apply({ op: 'air', aurora: 0 }).ok).toBe(true);
    expect('aurora' in ed.recipe.atmosphere).toBe(false);
    expect(ed.apply({ op: 'air', tint: null }).ok).toBe(true);
    expect(ed.recipe.atmosphere.tint).toBeNull();
    ed.undo();
    expect(ed.recipe.atmosphere.tint).toBe('#ff00aa');
    ed.undo();
    expect(ed.recipe.atmosphere.aurora).toBe(0.5);
    ed.undo();
    ed.undo();
    ed.undo();
    expect(ed.recipe.atmosphere).toEqual(validatePlanet(base).recipe.atmosphere);
  });

  it('sets one ring style and colour, and refuses an unknown style or ring', () => {
    const ed = createEditor(ringed('flat'));
    expect(ed.apply({ op: 'ring', index: 0, style: 'flowers' }).ok).toBe(true);
    expect(ed.apply({ op: 'ring', index: 0, color: '#112233' }).ok).toBe(true);
    expect(ed.recipe.rings[0]).toMatchObject({ style: 'flowers', color: '#112233' });
    expect(ed.apply({ op: 'ring', index: 0, style: 'neon' }).ok).toBe(false);
    expect(ed.apply({ op: 'ring', index: 4, style: 'ice' }).ok).toBe(false);
    ed.undo();
    expect(ed.recipe.rings[0]!.color).toBe('#d08040');
  });
});

describe('a planet with hand-picked rings and polar lights', () => {
  it('builds every ring style; lit styles glow and decorated ones carry their beads', async () => {
    for (const style of RING_STYLES) {
      const p = await buildPlanet(ringed(style), { materials });
      const orbiters = p.object.getObjectByName('orbiters');
      expect(orbiters, style).toBeTruthy();
      let meshes = 0;
      orbiters!.traverse((o) => {
        if ((o as Mesh).isMesh) meshes++;
      });
      expect(meshes, style).toBeGreaterThan(0);
      const look = ringLook(style, '#d08040', 1, 'Test');
      expect(look === null, style).toBe(!HAND_RING_STYLES.includes(style));
      p.dispose();
    }
    expect(ringLook('bulbs', '#d08040', 1, '')!.emissive).toBeGreaterThan(0);
    expect(ringLook('ticker', '#d08040', 1, '')!.scroll).toBeTruthy();
  });

  it('an old ring style gets no new texture and no beads', async () => {
    for (const style of MIXED_RING_STYLES) {
      expect(ringLook(style, '#d08040', 1, ''), style).toBeNull();
      const p = await buildPlanet(ringed(style), { materials });
      let beads = 0;
      p.object.getObjectByName('orbiters')!.traverse((o) => {
        if ((o as { isInstancedMesh?: boolean }).isInstancedMesh) beads++;
      });
      expect(beads, style).toBe(0);
      p.dispose();
    }
  });

  it('the ticker spells the name in capitals, Turkish letters too', () => {
    expect(tickerText('şeker ığdır')).toBe('ŞEKER IĞDIR');
    expect(tickerText('İzmir çöl')).toBe('İZMİR ÇÖL');
    expect(tickerText('ü ğ')).toBe('Ü Ğ');
    expect(tickerText('  ')).toBe('PLANEDARO');
    expect(tickerText('a☃b')).toBe('A?B');
    // A letter with a separate mark and a family emoji are one cell each.
    expect(tickerText('s\u0327u 👨‍👩‍👧')).toBe('ŞU ?');
  });

  it('the ticker stands upright and reads left to right in front of the planet', () => {
    const { image } = ringLook('ticker', '#ffffff', 1, 'L')!.texture as DataTexture;
    const lit = (x: number, y: number) => image.data![(y * image.width + x) * 4]! > 128;
    // From the front, down is outwards (x grows) and right is where the angle shrinks (y falls).
    // An L: only the stem in its top row, the whole foot in its bottom row.
    const rows = [...Array(image.width).keys()].map((x) =>
      [0, 1, 2, 3, 4].map((c) => (lit(x, image.height - 1 - c) ? '#' : '.')).join(''),
    );
    const drawn = rows.filter((r) => r !== '.....');
    expect(drawn[0]).toBe('#....');
    expect(drawn.at(-1)).toBe('#####');
  });

  it('polar lights are built over both poles, animate the planet and stay out of a GLB', async () => {
    const plain = await buildPlanet(base, { materials });
    expect(named(plain.object, 'aurora')).toHaveLength(0);
    const r = validatePlanet({ ...base, atmosphere: { ...base.atmosphere, aurora: 0.8 } }).recipe;
    const p = await buildPlanet(r, { materials });
    const curtains = named(p.object, 'aurora').filter((o) => (o as Mesh).isMesh);
    expect(curtains.length).toBeGreaterThanOrEqual(2);
    for (const c of curtains) expect(c.userData.noExport).toBe(true);
    expect(p.animated).toBe(true);
    // Side-on to the camera a curtain dims to nothing instead of ending in a hard line.
    const camera = new PerspectiveCamera();
    camera.position.set(0, 2, 8);
    camera.updateMatrixWorld(true);
    p.update(0, camera, false);
    for (const c of curtains) {
      const light = Array.from((c as Mesh).geometry.getAttribute('color').array);
      expect(Math.min(...light)).toBeLessThan(0.05);
      expect(Math.max(...light)).toBeGreaterThan(0.95);
    }
    const json = (bytes: Uint8Array) =>
      new TextDecoder().decode(
        bytes.subarray(20, 20 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true)),
      );
    expect(json(toGlb(p.object).bytes)).not.toContain('aurora');
    plain.dispose();
    p.dispose();
  });
});
