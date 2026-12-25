/**
 * K14 accessories: the recipe field, the editor's steps and what a built planet wears.
 *
 * The promises checked here: a planet without accessories is exactly what it was before (recipe,
 * share code); the validator keeps known accessories, each once, never two in one place, at most
 * `LIMITS.accessories`; every accessory builds in every style within a small triangle budget, rests
 * on the hull instead of sinking into it, and hides what stands under it; lit parts join the
 * night lights; the birth card names what the planet wears; a crossed child dresses like a parent.
 */
import { describe, expect, it } from 'vitest';
import { Box3, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import {
  ACCESSORIES,
  ACCESSORY_PLACES,
  LIMITS,
  STYLES,
  accessoryPlaces,
  validatePlanet,
  type PlanetRecipe,
} from '../src/core/index';
import { encodePlanet } from '../src/core/codec';
import { crossPlanets, examplePlanet, mixPlanet } from '../src/mixer/index';
import { createEditor } from '../src/edit/index';
import { birthCardSvg } from '../src/card/index';
import { toGlb } from '../src/export/index';
import { en, tr } from '../src/locales/index';
import {
  ACCESSORY_COLORS,
  accessoryCovers,
  buildPlanet,
  type BuiltPlanet,
  type MaterialSource,
} from '../src/planet/index';

const materials: MaterialSource = async () => new MeshStandardMaterial();
const base = examplePlanet();
const wear = (r: PlanetRecipe, kinds: string[]): PlanetRecipe =>
  validatePlanet({ ...r, accessories: kinds.map((kind) => ({ kind, color: null, tilt: 0 })) }).recipe;

/**
 * Every vertex of the planet's accessories, in planet space. They are baked with the town's
 * static meshes; their triangles are the ones that belong to no node (tag -1).
 */
function accessoryVertices(p: BuiltPlanet): Vector3[] {
  const out: Vector3[] = [];
  const site = p.object.getObjectByName('site')!;
  site.updateWorldMatrix(true, true);
  site.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const pos = m.geometry.getAttribute('position');
    const tag = m.geometry.getAttribute('tag');
    if (!tag) return;
    for (let i = 0; i < pos.count; i++)
      if (tag.getX(i) === -1) out.push(new Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
  });
  return out;
}

describe('accessories in the recipe', () => {
  it('lists twelve accessories, each with a place, a colour and a name in both languages', () => {
    expect(ACCESSORIES.length).toBe(12);
    for (const k of ACCESSORIES) {
      expect(accessoryPlaces(k).length, k).toBeGreaterThan(0);
      expect(ACCESSORY_PLACES[k]).toBeDefined();
      expect(ACCESSORY_COLORS[k], k).toMatch(/^#[0-9a-f]{6}$/);
      expect(tr.names.accessories[k], k).toBeTruthy();
      expect(en.names.accessories[k], k).toBeTruthy();
    }
  });

  it('a planet without accessories has no field and the same share code', async () => {
    const r = validatePlanet(base).recipe;
    expect('accessories' in r).toBe(false);
    const empty = validatePlanet({ ...base, accessories: [] });
    expect('accessories' in empty.recipe).toBe(false);
    expect(empty.warnings).toEqual([]);
    expect((await encodePlanet(empty.recipe)).code).toBe((await encodePlanet(r)).code);
  });

  it('keeps known accessories and survives a share code', async () => {
    const r = validatePlanet({
      ...base,
      accessories: [
        { kind: 'top-hat', color: '#123456', tilt: 0.05 },
        { kind: 'scarf', color: null, tilt: 0 },
      ],
    });
    expect(r.warnings).toEqual([]);
    expect(r.recipe.accessories).toEqual([
      { kind: 'top-hat', color: '#123456', tilt: 0.05 },
      { kind: 'scarf', color: null, tilt: 0 },
    ]);
    const { decodePlanet } = await import('../src/core/codec');
    const back = await decodePlanet((await encodePlanet(r.recipe)).code);
    expect(back?.recipe.accessories).toEqual(r.recipe.accessories);
  });

  it('drops unknown kinds, a second of a kind and one whose place is taken, with warnings', () => {
    const r = validatePlanet({
      ...base,
      accessories: [
        { kind: 'jetpack', color: null, tilt: 0 },
        { kind: 'beanie', color: null, tilt: 0 },
        { kind: 'beanie', color: null, tilt: 0 },
        { kind: 'headphones', color: null, tilt: 0 },
        { kind: 'glasses', color: null, tilt: 0 },
      ],
    });
    expect(r.recipe.accessories!.map((a) => a.kind)).toEqual(['beanie', 'glasses']);
    expect(r.warnings).toHaveLength(3);
  });

  it('keeps at most LIMITS.accessories and clamps the tilt', () => {
    const r = validatePlanet({
      ...base,
      accessories: [
        { kind: 'crown', color: null, tilt: 3 },
        { kind: 'scarf', color: 'nope', tilt: -3 },
        { kind: 'glasses', color: null, tilt: 0 },
      ],
    });
    expect(r.recipe.accessories).toHaveLength(3);
    expect(r.recipe.accessories![0]!.tilt).toBe(LIMITS.accessoryTilt);
    expect(r.recipe.accessories![1]!.tilt).toBe(-LIMITS.accessoryTilt);
    expect(r.recipe.accessories![1]!.color).toBeNull();
    expect(LIMITS.accessories).toBe(4);
  });
});

describe('accessories in the editor', () => {
  it('adds, replaces one in the same place, sets, removes and undoes in one step each', () => {
    const ed = createEditor(validatePlanet(base).recipe);
    expect(ed.apply({ op: 'accessory-add', kind: 'top-hat' }).ok).toBe(true);
    expect(ed.apply({ op: 'accessory-add', kind: 'scarf', color: '#aa2200' }).ok).toBe(true);
    // A crown takes the head: the top hat comes off.
    expect(ed.apply({ op: 'accessory-add', kind: 'crown' }).ok).toBe(true);
    expect(ed.recipe.accessories!.map((a) => a.kind)).toEqual(['scarf', 'crown']);
    expect(ed.apply({ op: 'accessory-set', kind: 'crown', tilt: 1, color: '#ffcc00' }).ok).toBe(true);
    expect(ed.recipe.accessories![1]).toEqual({
      kind: 'crown',
      color: '#ffcc00',
      tilt: LIMITS.accessoryTilt,
    });
    expect(ed.apply({ op: 'accessory-set', kind: 'glasses', tilt: 0 }).ok).toBe(false);
    expect(ed.apply({ op: 'accessory-add', kind: 'jetpack' }).ok).toBe(false);
    expect(ed.apply({ op: 'accessory-remove', kind: 'scarf' }).ok).toBe(true);
    expect(ed.apply({ op: 'accessory-remove', kind: 'crown' }).ok).toBe(true);
    expect('accessories' in ed.recipe).toBe(false);
    ed.undo();
    expect(ed.recipe.accessories!.map((a) => a.kind)).toEqual(['crown']);
    ed.undo();
    ed.undo();
    ed.undo();
    expect(ed.recipe.accessories!.map((a) => a.kind)).toEqual(['top-hat', 'scarf']);
  });
});

describe('a planet wearing accessories', () => {
  it('builds every accessory within a small budget, resting on the hull', async () => {
    const plain = await buildPlanet(base, { materials });
    const R = new Box3().setFromObject(plain.object.getObjectByName('hull')!).max.y;
    plain.dispose();
    for (const k of ACCESSORIES) {
      const p = await buildPlanet(wear(base, [k]), { materials });
      expect(p.accessories, k).toEqual([k]);
      const vs = accessoryVertices(p);
      expect(vs.length, k).toBeGreaterThan(0);
      // Its own triangles: a few thousand at most (a whole planet may have 150 000).
      const tris = p.stats.triangles;
      const without = (await buildPlanet(base, { materials })).stats.triangles;
      expect(tris - without, k).toBeLessThan(8000);
      // Resting on the planet, not sunk into it: nearly all of it outside the hull, all of it close.
      const outside = vs.filter((v) => v.length() >= R * 0.999).length / vs.length;
      expect(outside, k).toBeGreaterThan(0.85);
      expect(Math.max(...vs.map((v) => v.length())), k).toBeLessThan(R * 2.1);
      expect(Math.min(...vs.map((v) => v.length())), k).toBeGreaterThan(R * 0.8);
      p.dispose();
    }
  });

  it('builds in every style', async () => {
    for (const style of STYLES) {
      const r = mixPlanet({ seed: 5, mix: { ...base.mix, style }, palette: base.palette }).recipe;
      const p = await buildPlanet(wear(r, ['wizard-hat', 'scarf', 'glasses']), { materials });
      expect(p.accessories, style).toEqual(['wizard-hat', 'scarf', 'glasses']);
      p.dispose();
    }
  });

  it('hides what stands under it and shows it again without it', async () => {
    const r = structuredClone(validatePlanet(base).recipe);
    const top = r.nodes.find((n) => n.at && !n.link)!;
    top.at = [0, 1];
    const fixed = validatePlanet(r).recipe;
    const under = fixed.nodes.find((n) => n.id === top.id)!;
    expect(accessoryCovers({ kind: 'top-hat', color: null, tilt: 0 }, new Vector3(0, 1, 0))).toBe(true);
    expect(accessoryCovers({ kind: 'top-hat', color: null, tilt: 0 }, new Vector3(0, 0, 1))).toBe(false);
    expect(under.at![1]).toBeGreaterThan(0.95);
    const bare = await buildPlanet(fixed, { materials });
    const hatted = await buildPlanet(wear(fixed, ['top-hat']), { materials });
    expect(bare.stats.underAccessories).toBe(0);
    expect(hatted.stats.underAccessories).toBeGreaterThanOrEqual(1);
    expect(hatted.stats.built).toBe(bare.stats.built - hatted.stats.underAccessories);
    bare.dispose();
    hatted.dispose();
  });

  it('lit parts join the night lights', async () => {
    const bare = await buildPlanet(base, { materials });
    const crowned = await buildPlanet(wear(base, ['crown']), { materials });
    expect(crowned.stats.lights).toBeGreaterThan(bare.stats.lights);
    bare.dispose();
    crowned.dispose();
  });

  it('goes into the 3D model', async () => {
    const dressed = await buildPlanet(wear(base, ['top-hat', 'glasses']), { materials });
    const { bytes } = toGlb(dressed.object);
    // The JSON chunk names the accessories' own paint.
    const json = new TextDecoder().decode(
      bytes.subarray(20, 20 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true)),
    );
    expect(JSON.parse(json).materials.some((m: { name?: string }) => m.name === 'accessory')).toBe(true);
    dressed.dispose();
  });

  it('the birth card names what the planet wears', () => {
    const r = wear(base, ['top-hat', 'scarf']);
    expect(birthCardSvg(r, { locale: tr })).toContain('Giydikleri: Silindir şapka, Atkı');
    expect(birthCardSvg(r, { locale: en })).toContain('Wears: Top hat, Scarf');
    expect(birthCardSvg(validatePlanet(base).recipe, { locale: en })).not.toContain('Wears');
  });

  it('a crossed child dresses like one of its parents', () => {
    const a = wear(base, ['crown']);
    const b = wear(
      mixPlanet({ seed: 77, mix: { ...base.mix, topic: 'lighthouse' }, palette: base.palette }).recipe,
      ['beanie', 'glasses'],
    );
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const c = crossPlanets(a, b, { seed }).recipe;
      const kinds = c.accessories!.map((x) => x.kind).join(',');
      expect(['crown', 'beanie,glasses']).toContain(kinds);
      seen.add(kinds);
    }
    expect(seen.size).toBe(2);
  });
});
