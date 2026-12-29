/**
 * 0.4: the drawn ground. The land is one closed skin (no cracks between coarse and fine parts or
 * at the seams), it keeps to its triangles, it lies where the recipe's ground is, and a whole
 * planet on it stays within the budget, stands on the ground and leaves as a valid GLB.
 */
import { describe, expect, it } from 'vitest';
import {
  BufferGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { FORMS, TERRAINS, toVec, type PlanetRecipe } from '../src/core/index';
import { TRIANGLE_BUDGET, examplePlanet, makeSurface, mixPlanet } from '../src/mixer/index';
import { buildPlanet, type MaterialSource } from '../src/planet/index';
import { buildGround } from '../src/planet/ground';
import { fitAccessory, sinkOn } from '../src/planet/stand';
import { toGlb } from '../src/export/index';
// @ts-expect-error the validator ships no types
import * as validator from 'gltf-validator';

const plain: MaterialSource = async () => new MeshStandardMaterial();
const base = examplePlanet();
const planet = (kind: string, form?: string, climate = 'stone', seed = 900): PlanetRecipe =>
  mixPlanet({
    seed,
    mix: { ...base.mix, climate },
    palette: base.palette,
    ways: 'both',
    terrain: { kind, height: 0.9, sea: 0.35 },
    ...(form ? { form: { kind: form, amount: 1 } } : {}),
  }).recipe;

/** Edges of a mesh (points welded by place) that do not belong to exactly two triangles. */
function openEdges(g: BufferGeometry): { open: number; euler: number } {
  const pos = g.getAttribute('position');
  const ids = new Map<string, number>();
  const id = Array.from({ length: pos.count }, (_, i) => {
    const k = [pos.getX(i), pos.getY(i), pos.getZ(i)].map((x) => Math.round(x * 1e5)).join();
    if (!ids.has(k)) ids.set(k, ids.size);
    return ids.get(k)!;
  });
  const index = g.index!;
  const edges = new Map<string, number>();
  let faces = 0;
  for (let i = 0; i < index.count; i += 3) {
    const t = [0, 1, 2].map((k) => id[index.getX(i + k)]!);
    if (new Set(t).size < 3) continue;
    faces++;
    for (let k = 0; k < 3; k++) {
      const a = t[k]!;
      const b = t[(k + 1) % 3]!;
      const e = a < b ? `${a}/${b}` : `${b}/${a}`;
      edges.set(e, (edges.get(e) ?? 0) + 1);
    }
  }
  const open = [...edges.values()].filter((n) => n !== 2).length;
  return { open, euler: ids.size - edges.size + faces };
}

describe('the drawn land', () => {
  it.each([...TERRAINS])('"%s" is one closed skin within its triangles, on every form', (kind) => {
    for (const form of [undefined, ...FORMS]) {
      const r = planet(kind, form);
      const s = makeSurface(r);
      for (const [grid, triangles] of [
        [128, 30000],
        [32, 5000],
      ] as const) {
        const g = buildGround(r, s, new MeshBasicMaterial(), { triangles, grid });
        expect(g.triangles, `${form} ${grid}`).toBeLessThanOrEqual(triangles);
        expect(openEdges(g.land.geometry), `${form} ${grid}`).toEqual({ open: 0, euler: 2 });
      }
    }
  });

  it('lies where the ground is, most exactly under the town', () => {
    const r = planet('mountains');
    const s = makeSurface(r);
    const g = buildGround(r, s, new MeshBasicMaterial(), { triangles: 40000 });
    const under = r.nodes.filter((n) => n.at).map((n) => toVec(n.at![0], n.at![1]));
    for (const v of under) expect(Math.abs(g.drawn(v) - s.radius(v))).toBeLessThan(0.006);
  });
});

describe('whole planets on real land', () => {
  it('every land and form builds within the budget with nothing left out', async () => {
    let i = 0;
    for (const kind of TERRAINS)
      for (const form of [undefined, ...FORMS]) {
        const r = planet(kind, form, ['stone', 'forest', 'ocean', 'ice', 'lava'][i % 5], 900 + i++);
        const p = await buildPlanet(r, { materials: plain });
        expect(p.stats.triangles, `${kind} ${form}`).toBeLessThanOrEqual(TRIANGLE_BUDGET);
        expect(p.stats.skipped, `${kind} ${form}`).toBe(0);
        p.dispose();
      }
  });

  it('an object sinks just enough to touch the ground all round, never into it', () => {
    const s = makeSurface(planet('hills', 'lumpy'));
    for (const n of planet('hills', 'lumpy').nodes.filter((x) => x.at)) {
      const sink = sinkOn(s, toVec(n.at![0], n.at![1]), 0.05);
      // 0: it stands on the ground; negative: how far down it goes.
      expect(sink).toBeLessThanOrEqual(0);
      expect(sink).toBeGreaterThanOrEqual(-0.03);
    }
  });

  it('leaves as a GLB the official validator accepts', async () => {
    for (const r of [planet('volcano', 'egg', 'forest'), planet('hills', undefined, 'ocean')]) {
      const p = await buildPlanet(r, { materials: plain });
      const { bytes } = toGlb(p.object, { code: 'p2.test' });
      const report = await validator.validateBytes(bytes);
      expect(report.issues.messages.filter((m: { severity: number }) => m.severity === 0)).toEqual([]);
      p.dispose();
    }
  });

  it('what a planet wears follows its body', () => {
    const s = makeSurface({ ...base, form: { kind: 'cube', amount: 1 } });
    const band = new Group();
    band.add(new Mesh(new SphereGeometry(1.02, 24, 12), new MeshBasicMaterial()));
    const grown = fitAccessory(band, 'scarf', s);
    expect(grown).toBeGreaterThan(1);
    const pos = (band.children[0] as Mesh).geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const p = new Vector3().fromBufferAttribute(pos, i);
      const over = p.length() - s.form(p.clone().normalize().toArray());
      expect(over).toBeGreaterThan(-0.02);
      expect(over).toBeLessThan(0.16);
    }
    // On the ball nothing changes at all.
    expect(fitAccessory(new Group(), 'scarf', makeSurface(base))).toBe(1);
  });
});
