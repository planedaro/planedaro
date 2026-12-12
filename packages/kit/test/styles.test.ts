import { describe, expect, it } from 'vitest';
import {
  Box3,
  MeshStandardMaterial,
  Vector3,
  type BufferAttribute,
  type InstancedMesh,
  type Material,
  type Mesh,
  type Object3D,
} from 'three';
import { STYLES, makeRng, type PlanetNode } from '../src/core/index';
import {
  HULL_RADIUS,
  MARKER_COST,
  MATERIAL_ROLES,
  availableFamilies,
  availableStyles,
  familySpec,
  offset,
  readParams,
  rollParams,
  styleSpec,
  toLonLat,
  toVec,
} from '../src/mixer/index';
import { applyForm, familyBuilder, outlineMaterial } from '../src/planet/index';

// K6b: every style builds every family. A style's shape language (windows, roofs, crowns, ink
// outlines, flat facets) must keep the promises the mixer relies on: the footprint, the
// triangle cost and sound geometry. Objects are built the way buildPlanet builds them: the
// family, then `applyForm` with the style's outline material and the same limits.

const flat = new MeshStandardMaterial();

function triangles(root: Object3D): number {
  let t = 0;
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const g = m.geometry;
    const n = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    t += n * ((o as InstancedMesh).isInstancedMesh ? (o as InstancedMesh).count : 1);
  });
  return t;
}

function cost(root: Object3D): number {
  let t = triangles(root);
  root.traverse((o) => {
    const mk = o.userData.mark as { kind: keyof typeof MARKER_COST; points: unknown[] } | undefined;
    if (mk) t += MARKER_COST[mk.kind] * mk.points.length;
  });
  return t;
}

function reach(root: Object3D): number {
  root.updateMatrixWorld(true);
  const v = new Vector3();
  let r = 0;
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (mesh.isMesh) {
      const pos = mesh.geometry.getAttribute('position') as BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        r = Math.max(r, Math.hypot(v.x, v.z));
      }
    }
    const mk = o.userData.mark as { points: Vector3[] } | undefined;
    if (mk)
      for (const pt of mk.points) {
        v.copy(pt).applyMatrix4(o.matrixWorld);
        r = Math.max(r, Math.hypot(v.x, v.z) + 0.0034);
      }
  });
  return r;
}

/** Signed volume around the part's centre over its box: below 0 = inside out (see planet.test). */
function outwardness(m: Mesh): number {
  const g = m.geometry;
  const pos = g.getAttribute('position') as BufferAttribute;
  const box = new Box3().setFromBufferAttribute(pos);
  const centre = box.getCenter(new Vector3());
  const size = box.getSize(new Vector3());
  const idx = g.index;
  const n = idx ? idx.count : pos.count;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  let v = 0;
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).sub(centre);
    b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).sub(centre);
    c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).sub(centre);
    v += a.dot(b.cross(c)) / 6;
  }
  return v / Math.max(1e-12, size.x * size.y * size.z);
}

const node = (family: string, params: PlanetNode['params']): PlanetNode => ({
  id: 'n1',
  family,
  params,
  at: [0, 0.6],
  rot: 0,
  scale: 1,
  colors: {},
  motion: [],
  slots: {},
});

function build(family: string, style: string, raw: PlanetNode['params'], seed: number): Object3D {
  const spec = familySpec(family)!;
  const st = styleSpec(style);
  const p = readParams(spec, raw);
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
    node: node(family, raw),
  });
  applyForm(o, st, st.form.outline > 0 ? outlineMaterial(st) : undefined, {
    cost: spec.cost(p),
    reach: spec.span ? Infinity : spec.footprint(p),
  });
  return o;
}

/** Edge parameter sets (all minimums, all maximums) and random ones. */
function paramSets(family: string, random: number, seed: number): PlanetNode['params'][] {
  const spec = familySpec(family)!;
  const sets: PlanetNode['params'][] = [];
  for (const end of [0, 1]) {
    const p: PlanetNode['params'] = {};
    for (const s of spec.params) {
      if (s.kind === 'int' || s.kind === 'float') p[s.key] = end ? s.max : s.min;
      else if (s.kind === 'choice') p[s.key] = s.options[end ? s.options.length - 1 : 0]!;
      else p[s.key] = end === 1;
    }
    sets.push(p);
  }
  // Every option of every choice at least once (a style may turn each roof into its own shape).
  for (const s of spec.params)
    if (s.kind === 'choice')
      for (const opt of s.options)
        sets.push({ ...rollParams(spec, makeRng(seed + opt.length)), [s.key]: opt });
  const rng = makeRng(seed);
  for (let i = 0; i < random; i++) sets.push(rollParams(spec, rng));
  if (spec.span) {
    const [toLon, toLat] = toLonLat(offset(toVec(0, 0.6), 0.3 / HULL_RADIUS, 1));
    for (const s of sets) Object.assign(s, { toLon, toLat });
  }
  return sets;
}

describe('styles', () => {
  it('builds every style of the catalogue', () => {
    expect(availableStyles()).toEqual([...STYLES]);
    for (const id of STYLES) expect(styleSpec(id).id).toBe(id);
  });

  for (const style of STYLES)
    for (const family of availableFamilies())
      it(`${style} × ${family}: inside its footprint and cost, never inside out`, () => {
        const spec = familySpec(family)!;
        for (const [i, raw] of paramSets(family, 300, 4100).entries()) {
          const o = build(family, style, raw, i);
          const label = `${style}/${family} ${JSON.stringify(raw)}`;
          expect(cost(o), label).toBeLessThanOrEqual(spec.cost(readParams(spec, raw)));
          o.traverse((part) => {
            const m = part as Mesh;
            if (m.isMesh && !part.userData.outline)
              expect(outwardness(m), `inside-out part, ${label}`).toBeGreaterThan(-0.01);
          });
          if (!spec.span) {
            const box = new Box3().setFromObject(o, true);
            expect(box.min.y, label).toBeGreaterThan(-0.01);
            expect(box.max.y, label).toBeLessThan(0.6);
            expect(reach(o), label).toBeLessThanOrEqual(spec.footprint(readParams(spec, raw)));
          }
        }
      });
});
