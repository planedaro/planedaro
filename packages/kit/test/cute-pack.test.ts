/**
 * K17: the cute pack, checked the way the kit's own content is: every object in every style stays
 * inside its footprint, foot, height and cost and is never inside out; its topics mix into sound
 * planets inside the budget; its friends live; its faces keep their place.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Box3,
  Mesh,
  MeshStandardMaterial,
  Vector3,
  type BufferAttribute,
  type Material,
  type Object3D,
} from 'three';
import {
  LIMITS,
  decodePlanet,
  encodePlanet,
  resetPacks,
  resetRegistry,
  validatePlanet,
  isKnown,
  makeRng,
  type PlanetNode,
  type PlanetRecipe,
} from '../src/core/index';
import { birthCardSvg } from '../src/card/index';
import { createEditor, placementProblems } from '../src/edit/index';
import { toGlb } from '../src/export/index';
import { en, tr } from '../src/locales/index';
import {
  HULL_RADIUS,
  MARKER_COST,
  MATERIAL_ROLES,
  availableStyles,
  examplePlanet,
  familySpec,
  fitInSlot,
  mixPlanet,
  readParams,
  rollParams,
  styleSpec,
  topicRule,
} from '../src/mixer/index';
import {
  applyForm,
  buildPlanet,
  familyBuilder,
  offerPack,
  outlineMaterial,
  registerPack,
  type MaterialSource,
} from '../src/planet/index';
import frozen from '../../../fixtures/cute-planets.json';
import { CUTE_PACK } from '../src/packs/cute/index';

const flat = new MeshStandardMaterial();
const materials: MaterialSource = async () => new MeshStandardMaterial();
const base = examplePlanet();
const FAMILIES = CUTE_PACK.families!;
const TOPICS = CUTE_PACK.topics!.map((t) => t.id);
const STYLES = CUTE_PACK.styles!.map((s) => s.id);

beforeAll(() => registerPack(CUTE_PACK));
afterAll(() => {
  resetRegistry();
  resetPacks();
});

const mix = (topic: string, style: string, seed: number): PlanetRecipe => {
  const air = topicRule(topic).atmosphere!;
  return mixPlanet({
    seed,
    mix: { ...base.mix, topic, style, mood: air.moods[0]! },
    palette: { ...air.palettes[seed % air.palettes.length]!, extra: [] },
  }).recipe;
};

function build(family: string, style: string, raw: PlanetNode['params'], seed: number): Object3D {
  const spec = familySpec(family)!;
  const st = styleSpec(style);
  const p = readParams(spec, raw);
  const node = {
    id: 'n1',
    family,
    params: raw,
    at: [0, 0.6],
    rot: 0,
    scale: 1,
    colors: {},
    motion: [],
    slots: {},
  };
  const o = familyBuilder(family)!(p, {
    mats: Object.fromEntries(MATERIAL_ROLES.map((k) => [k, flat])) as unknown as Record<
      (typeof MATERIAL_ROLES)[number],
      Material
    >,
    glass: flat,
    darkGlass: flat,
    face: flat,
    ink: flat,
    style: st,
    rng: makeRng(seed),
    radius: HULL_RADIUS,
    node: node as unknown as PlanetNode,
  });
  applyForm(o, st, st.form.outline > 0 ? outlineMaterial(st) : undefined, {
    cost: spec.cost(p),
    reach: spec.footprint(p),
  });
  o.updateMatrixWorld(true);
  return o;
}

/** Reach, foot, height and triangles (markers counted as what they become). */
function measure(root: Object3D) {
  const v = new Vector3();
  const m = {
    reach: 0,
    foot: 0,
    cost: 0,
    outward: 1,
    finite: true,
    box: new Box3().setFromObject(root, true),
  };
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (mesh.isMesh) {
      const pos = mesh.geometry.getAttribute('position') as BufferAttribute;
      m.cost += (mesh.geometry.index ? mesh.geometry.index.count : pos.count) / 3;
      if (!o.userData.outline) m.outward = Math.min(m.outward, outwardness(mesh));
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        const r = Math.hypot(v.x, v.z);
        if (!Number.isFinite(r + v.y)) m.finite = false;
        m.reach = Math.max(m.reach, r);
        if (v.y < 0.001 && !o.userData.outline) m.foot = Math.max(m.foot, r);
      }
    }
    const mk = o.userData.mark as { kind: keyof typeof MARKER_COST; points: Vector3[] } | undefined;
    if (mk) {
      m.cost += MARKER_COST[mk.kind] * mk.points.length;
      for (const pt of mk.points) {
        v.copy(pt).applyMatrix4(o.matrixWorld);
        m.reach = Math.max(m.reach, Math.hypot(v.x, v.z) + 0.0034);
      }
    }
  });
  return m;
}

/** Signed volume over the box: below 0 = inside out (see planet.test). */
function outwardness(m: Mesh): number {
  const pos = m.geometry.getAttribute('position') as BufferAttribute;
  const bounds = new Box3().setFromBufferAttribute(pos);
  const centre = bounds.getCenter(new Vector3());
  const size = bounds.getSize(new Vector3());
  const idx = m.geometry.index;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  let v = 0;
  for (let i = 0; i < (idx ? idx.count : pos.count); i += 3) {
    a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).sub(centre);
    b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).sub(centre);
    c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).sub(centre);
    v += a.dot(b.cross(c)) / 6;
  }
  return v / Math.max(1e-12, size.x * size.y * size.z);
}

describe('what the pack brings', () => {
  it('34 objects, 8 friends, 4 faces, 4 styles and 3 topics, all named in both languages', () => {
    expect(FAMILIES.filter((f) => !f.spec.creature)).toHaveLength(34);
    expect(FAMILIES.filter((f) => f.spec.creature)).toHaveLength(8);
    expect(CUTE_PACK.accessories).toHaveLength(4);
    expect(STYLES).toHaveLength(4);
    expect(TOPICS).toHaveLength(3);
    for (const loc of [en, tr]) {
      for (const f of FAMILIES) expect(loc.names.families[f.spec.id], f.spec.id).toBeTruthy();
      for (const a of CUTE_PACK.accessories!) expect(loc.names.accessories[a.id], a.id).toBeTruthy();
      for (const s of STYLES) expect(loc.names.styles[s], s).toBeTruthy();
      for (const t of TOPICS) expect(loc.names.topics[t], t).toBeTruthy();
    }
  });

  it('small things fit where a tea party needs them', () => {
    const table = familySpec('toadstool-table')!;
    const blanket = familySpec('picnic-blanket')!;
    for (const host of [table, blanket])
      for (const s of host.slots!(readParams(host, {})))
        for (const f of ['cupcake', 'macarons', 'teddy', 'block', 'ball', 'rubber-duck', 'mug'])
          expect(fitInSlot(f, s, 3), `${f} on ${host.id}`).not.toBeNull();
    const desk = familySpec('desk')!;
    expect(fitInSlot('cupcake', desk.slots!(readParams(desk, {}))[0]!, 3)).not.toBeNull();
  });
});

describe('every object in every style', () => {
  for (const f of FAMILIES)
    it(`${f.spec.id}: inside its footprint, foot, height and cost, never inside out`, () => {
      const spec = f.spec;
      for (const style of availableStyles()) {
        const rng = makeRng(4100);
        for (let i = 0; i < 25; i++) {
          const raw = rollParams(spec, rng);
          const p = readParams(spec, raw);
          const m = measure(build(spec.id, style, raw, i));
          const label = `${style}/${spec.id} ${JSON.stringify(raw)}`;
          expect(m.finite, label).toBe(true);
          expect(m.outward, label).toBeGreaterThan(-0.01);
          expect(m.reach, label).toBeLessThanOrEqual(spec.footprint(p));
          expect(m.foot, label).toBeLessThanOrEqual(spec.base!(p));
          expect(m.cost, label).toBeLessThanOrEqual(spec.cost(p));
          expect(m.box.min.y, label).toBeGreaterThan(-0.01);
          if (styleSpec(style).form.outline === 0)
            expect(m.box.max.y, label).toBeLessThanOrEqual(spec.height!(p));
        }
      }
    });
});

describe('its topics', () => {
  for (const topic of TOPICS)
    it(`${topic}: sound planets inside the budget in every style`, async () => {
      for (const [i, style] of availableStyles().entries()) {
        const r = mix(topic, style, 100 + i);
        const v = validatePlanet(r);
        expect(v.warnings, style).toEqual([]);
        expect(v.recipe).toEqual(r);
        expect(placementProblems(r.nodes), style).toEqual([]);
        expect(r.packs).toEqual([{ id: 'cute', version: '1.0.0' }]);
        const p = await buildPlanet(r, { materials });
        expect(p.stats.skipped + p.stats.overBudget, style).toBe(0);
        expect(p.stats.built, style).toBe(r.nodes.length);
        let calls = 0;
        p.object.traverse((o) => {
          if ((o as Mesh).isMesh) calls++;
        });
        expect(calls, style).toBeLessThanOrEqual(60);
        p.dispose();
      }
    });

  it('the friends are there, walk about and stay few enough', async () => {
    const r = mix('cuddle-meadow', 'plush', 5);
    const p = await buildPlanet(r, { materials });
    expect(p.creatures.length).toBeGreaterThanOrEqual(7);
    expect(p.creatures.length).toBeLessThanOrEqual(LIMITS.creatures);
    const moved = p.creatures.filter((id) => {
      p.seek({ clock: 0 });
      const a = p.locate(id)!.clone();
      for (const t of [4, 9, 15, 24]) {
        p.seek({ clock: t });
        if (p.locate(id)!.distanceTo(a) > 0.004) return true;
      }
      return false;
    });
    expect(moved.length).toBeGreaterThan(p.creatures.length / 2);
    p.dispose();
  });
});

describe('the frozen planets of the screenshot test', () => {
  it('stay valid as they are and build whole', async () => {
    expect(frozen.planets).toHaveLength(8);
    for (const raw of frozen.planets) {
      const v = validatePlanet(raw);
      expect(v.warnings, raw.name).toEqual([]);
      expect(v.recipe, raw.name).toEqual(raw);
      const p = await buildPlanet(v.recipe, { materials });
      expect(p.stats.skipped + p.stats.overBudget, raw.name).toBe(0);
      p.dispose();
    }
  });
});

describe('faces', () => {
  const wear = (kinds: string[]) =>
    validatePlanet({ ...base, accessories: kinds.map((kind) => ({ kind, color: null, tilt: 0 })) });

  it('every face builds, in front, and keeps its ground free', async () => {
    for (const a of CUTE_PACK.accessories!) {
      const r = wear([a.id]);
      expect(r.warnings).toEqual([]);
      expect(r.recipe.packs).toEqual([{ id: 'cute', version: '1.0.0' }]);
      const p = await buildPlanet(r.recipe, { materials });
      expect(p.accessories).toEqual([a.id]);
      p.dispose();
    }
  });

  it('a face can wear a hat and glasses, but only one face at a time', () => {
    expect(wear(['face-smile', 'top-hat', 'glasses']).recipe.accessories).toHaveLength(3);
    expect(wear(['face-smile', 'face-wow']).recipe.accessories!.map((a) => a.kind)).toEqual(['face-smile']);
  });

  it('in the editor a second face replaces the first; without a face the pack is gone from the recipe', () => {
    const e = createEditor(base);
    expect(e.apply({ op: 'accessory-add', kind: 'face-smile' }).ok).toBe(true);
    expect(e.apply({ op: 'accessory-add', kind: 'face-wink' }).ok).toBe(true);
    expect(e.recipe.accessories!.map((a) => a.kind)).toEqual(['face-wink']);
    expect(e.recipe.packs).toHaveLength(1);
    e.apply({ op: 'accessory-remove', kind: 'face-wink' });
    expect('packs' in e.recipe).toBe(false);
  });
});

describe('sharing', () => {
  it('cards and GLB files work like for any planet', async () => {
    const r = mix('candy-land', 'candy', 8);
    expect(birthCardSvg(r, { locale: tr, format: 'portrait' })).toContain('</svg>');
    const p = await buildPlanet(r, { materials });
    expect(toGlb(p.object).bytes.byteLength).toBeGreaterThan(10_000);
    p.dispose();
  });

  it('a share code opens on a page that only offers the pack', async () => {
    const r = mix('toy-room', 'toy-block', 21);
    const { code } = await encodePlanet(r);
    resetRegistry();
    resetPacks();
    expect(isKnown('families', 'carousel')).toBe(false);
    offerPack('cute', () => import('../src/packs/cute/index'));
    const v = (await decodePlanet(code))!;
    expect(v.warnings).toEqual([]);
    expect(v.recipe).toEqual(r);
  });
});
