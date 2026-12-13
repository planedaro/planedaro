import { describe, expect, it } from 'vitest';
import {
  BatchedMesh,
  Box3,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Raycaster,
  Vector3,
  type Object3D,
} from 'three';
import { defaultPlanet, type PlanetRecipe } from '../src/core/index';
import { createEditor } from '../src/edit/index';
import { HULL_RADIUS, examplePlanet, familySpec, readParams, toVec } from '../src/mixer/index';
import { buildPlanet, tempoSpeed, type MaterialSource } from '../src/planet/index';
import { surfacePoint } from '../src/craft/index';

const plain: MaterialSource = async () => new MeshStandardMaterial();

function drawables(root: Object3D): number {
  let n = 0;
  root.traverse((o) => {
    if ((o as Mesh).isMesh) n++;
  });
  return n;
}

function triangles(root: Object3D): number {
  let t = 0;
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const g = m.geometry;
    t += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  });
  return t;
}

function batchMatrices(root: Object3D): number[] {
  const out: number[] = [];
  const m = new Matrix4();
  root.traverse((o) => {
    const b = o as BatchedMesh;
    if (!b.isBatchedMesh) return;
    for (let i = 0; i < b.instanceCount; i++) out.push(...b.getMatrixAt(i, m).elements);
  });
  return out;
}

/** A ray from outside the planet straight down onto a recipe position. */
function rayAt(at: [number, number]): Raycaster {
  const p = surfacePoint(at[0], at[1], 1);
  return new Raycaster(p.clone().multiplyScalar(3), p.clone().negate());
}

/** A yard: a two-floor house with a pot on its front sill, a crate stack and two linked towers. */
function yard(): { recipe: PlanetRecipe; house: string; pot: string; crates: string[]; towers: string[] } {
  const e = createEditor(defaultPlanet(11));
  const house = e.apply({ op: 'add', family: 'house', at: [0.25, 0.5], params: { floors: 2 } }).id!;
  const pot = e.apply({ op: 'add', family: 'pot', at: [0.25, 0.62] }).id!;
  expect(e.apply({ op: 'slot', id: pot, parent: house, slot: 'sill-front' }).ok).toBe(true);
  const c1 = e.apply({ op: 'add', family: 'crate', at: [0.4, 0.5], params: { size: 0.032 } }).id!;
  const c2 = e.apply({
    op: 'add',
    family: 'crate',
    at: [0.45, 0.5],
    params: { size: 0.022, banded: false },
  }).id!;
  expect(e.apply({ op: 'slot', id: c2, parent: c1, slot: 'top' }).ok).toBe(true);
  const t1 = e.apply({ op: 'add', family: 'tower', at: [0.6, 0.5] }).id!;
  const t2 = e.apply({ op: 'add', family: 'tower', at: [0.64, 0.5] }).id!;
  expect(e.apply({ op: 'link', a: t1, b: t2 }).ok).toBe(true);
  return { recipe: e.recipe, house, pot, crates: [c1, c2], towers: [t1, t2] };
}

describe('planet: slots', () => {
  it('builds slot children, counted, inside the footprint of what they sit on', async () => {
    const y = yard();
    const p = await buildPlanet(y.recipe, { materials: plain });
    expect(p.stats.built).toBe(y.recipe.nodes.length);
    expect(p.stats.skipped).toBe(0);
    // Every slot child's triangles stay within its root's footprint circle (plus a hair).
    p.object.updateMatrixWorld(true);
    for (const [rootId, childIds] of [
      [y.house, [y.pot]],
      [y.crates[0]!, [y.crates[1]!]],
    ] as const) {
      const r = y.recipe.nodes.find((n) => n.id === rootId)!;
      const spec = familySpec(r.family!)!;
      const reach = spec.footprint(readParams(spec, r.params)) * r.scale;
      const centre = new Vector3(...toVec(r.at![0], r.at![1]));
      for (const id of childIds) {
        const g = p.ghost(id)!;
        const child = y.recipe.nodes.find((n) => n.id === id)!;
        expect(child.at).toBeUndefined();
        g.dispose();
      }
      // Measured on the baked mesh: the triangles tagged with the child's index.
      const idx = y.recipe.nodes.findIndex((n) => n.id === childIds[0]);
      let worst = 0;
      p.object.traverse((o) => {
        const m = o as Mesh;
        const tag = m.isMesh ? m.geometry.getAttribute('tag') : undefined;
        if (!tag) return;
        const pos = m.geometry.getAttribute('position');
        const v = new Vector3();
        for (let i = 0; i < tag.count; i++) {
          if (tag.getX(i) !== idx) continue;
          v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).normalize();
          worst = Math.max(worst, v.angleTo(centre) * HULL_RADIUS);
        }
      });
      expect(worst, `${childIds[0]} on ${rootId}`).toBeGreaterThan(0);
      expect(worst, `${childIds[0]} on ${rootId}`).toBeLessThanOrEqual(reach * 1.02);
    }
    p.dispose();
  });

  it('skips a slot child that breaks a slot rule (a hostile link cannot put a tower on a sill)', async () => {
    const y = yard();
    const r = structuredClone(y.recipe);
    const tower = r.nodes.find((n) => n.id === y.towers[1])!;
    delete tower.at;
    r.nodes = r.nodes.filter((n) => !n.link);
    r.nodes.find((n) => n.id === y.house)!.slots['sill-front']!.push(tower.id);
    const p = await buildPlanet(r, { materials: plain });
    expect(p.stats.skipped).toBe(1);
    expect(p.stats.built).toBe(r.nodes.length - 1);
    p.dispose();
  });
});

describe('planet: picking, hiding, ghosts', () => {
  it('picks the object under the pointer, slot children first', async () => {
    const y = yard();
    const p = await buildPlanet(y.recipe, { materials: plain });
    p.object.updateMatrixWorld(true);
    for (const id of [y.house, y.towers[0]!, y.towers[1]!]) {
      const n = y.recipe.nodes.find((x) => x.id === id)!;
      expect(p.pick(rayAt(n.at!))?.id, id).toBe(id);
    }
    // Straight down onto the crate stack the top crate is hit first.
    const stack = y.recipe.nodes.find((x) => x.id === y.crates[0])!;
    expect(p.pick(rayAt(stack.at!))?.id).toBe(y.crates[1]);
    // From the side, low, the bottom crate is hit.
    const side = surfacePoint(stack.at![0], stack.at![1], HULL_RADIUS + 0.008);
    const from = side
      .clone()
      .add(new Vector3(0, 0, 0).crossVectors(side, new Vector3(0, 1, 0)).setLength(0.5));
    expect(p.pick(new Raycaster(from, side.clone().sub(from).normalize()))?.id).toBe(y.crates[0]);
    expect(p.pick(rayAt([0.9, 0.2]))).toBeNull();
    p.dispose();
  });

  it('hides an object with its slot children and its pipes, and shows them again', async () => {
    const y = yard();
    const p = await buildPlanet(y.recipe, { materials: plain });
    p.object.updateMatrixWorld(true);
    const box = () => new Box3().setFromObject(p.object.getObjectByName('site')!, true);
    const t0 = y.recipe.nodes.find((n) => n.id === y.towers[0])!;
    expect(p.pick(rayAt(t0.at!))?.id).toBe(t0.id);
    const full = box();
    p.hide([y.towers[0]!]);
    expect(p.pick(rayAt(t0.at!))?.id ?? null).not.toBe(t0.id);
    p.hide([y.crates[0]!]);
    expect(p.pick(rayAt(y.recipe.nodes.find((n) => n.id === y.crates[0])!.at!))).toBeNull();
    p.hide(null);
    expect(p.pick(rayAt(t0.at!))?.id).toBe(t0.id);
    expect(box().equals(full)).toBe(true);
    p.dispose();
  });

  it('makes a ghost that stands where it is placed and frees itself', async () => {
    const y = yard();
    const p = await buildPlanet(y.recipe, { materials: plain });
    const g = p.ghost(y.house)!;
    p.object.add(g.object);
    g.place([0.8, 0.4]);
    g.object.updateMatrixWorld(true);
    const c = new Box3().setFromObject(g.object).getCenter(new Vector3()).normalize();
    expect(c.angleTo(surfacePoint(0.8, 0.4, 1))).toBeLessThan(0.08);
    let freed = 0;
    g.object.traverse((o) => (o as Mesh).geometry?.addEventListener('dispose', () => freed++));
    g.dispose();
    expect(freed).toBeGreaterThan(0);
    expect(g.object.parent).toBeNull();
    expect(p.ghost('nope')).toBeNull();
    p.dispose();
  });
});

describe('planet: motion from time', () => {
  async function bouncy() {
    const y = yard();
    const e = createEditor(y.recipe);
    expect(e.apply({ op: 'motion', id: y.house, motion: ['bob', 'sway'] }).ok).toBe(true);
    expect(e.apply({ op: 'motion', id: y.towers[0]!, motion: ['spin'] }).ok).toBe(true);
    // A clock has its own spinning parts (hands): 'spin' turns those, by time too.
    const clock = e.apply({ op: 'add', family: 'clock', at: [0.85, 0.5] }).id!;
    expect(e.apply({ op: 'motion', id: clock, motion: ['spin'] }).ok).toBe(true);
    return { ...y, recipe: e.recipe };
  }

  it('the same moment looks the same however it is reached', async () => {
    const r = (await bouncy()).recipe;
    const cam = new PerspectiveCamera();
    const a = await buildPlanet(r, { materials: plain });
    const b = await buildPlanet(r, { materials: plain });
    for (let i = 0; i < 37; i++) a.update(1 / 37, cam, true);
    b.update(0.4, cam, true);
    b.update(0.6, cam, true);
    const ma = batchMatrices(a.object);
    const mb = batchMatrices(b.object);
    expect(ma.length).toBeGreaterThan(0);
    ma.forEach((x, i) => expect(x).toBeCloseTo(mb[i]!, 9));
    // seek() to the same clock gives it too, and going back gives back the start.
    const c = await buildPlanet(r, { materials: plain });
    const start = batchMatrices(c.object);
    c.seek({ clock: 1 * tempoSpeed(r.mix.tempo) });
    batchMatrices(c.object).forEach((x, i) => expect(x).toBeCloseTo(ma[i]!, 9));
    c.seek({ clock: 0 });
    batchMatrices(c.object).forEach((x, i) => expect(x).toBeCloseTo(start[i]!, 9));
    for (const p of [a, b, c]) p.dispose();
  });

  it('a pinned planet stays still; the poke show plays even then, and ends', async () => {
    const y = await bouncy();
    const e = createEditor(y.recipe);
    e.apply({ op: 'cue-add', cue: { t: 0, node: y.crates[0]!, do: 'jump' } });
    const p = await buildPlanet(e.recipe, { materials: plain });
    const cam = new PerspectiveCamera();
    const rest = batchMatrices(p.object);
    expect(p.update(0.3, cam, false)).toBe(false);
    expect(batchMatrices(p.object)).toEqual(rest);
    expect(p.poke()).toBeCloseTo(p.showLength);
    expect(p.showing).toBe(true);
    expect(p.update(0.5, cam, false)).toBe(true);
    expect(batchMatrices(p.object)).not.toEqual(rest);
    for (let i = 0; i < 100 && p.showing; i++) p.update(0.1, cam, false);
    expect(p.showing).toBe(false);
    // After the show the crate is back where it stood.
    p.seek({ show: -1 });
    batchMatrices(p.object).forEach((x, i) => expect(x).toBeCloseTo(rest[i]!, 9));
    p.dispose();
  });

  it('sixty moving objects stay within the draw-call and triangle budgets', async () => {
    const r = structuredClone(examplePlanet());
    let moving = 0;
    for (const n of r.nodes) {
      if (n.link || moving >= 60) continue;
      n.motion = ['bob'];
      moving++;
    }
    r.show = [];
    const p = await buildPlanet(r, { materials: plain });
    expect(p.stats.moving).toBeGreaterThan(20);
    expect(drawables(p.object)).toBeLessThan(60);
    expect(triangles(p.object)).toBeLessThanOrEqual(150_000);
    p.dispose();
  });

  it('frees the batches on dispose', async () => {
    const p = await buildPlanet((await bouncy()).recipe, { materials: plain });
    const batches: BatchedMesh[] = [];
    p.object.traverse((o) => {
      if ((o as BatchedMesh).isBatchedMesh) batches.push(o as BatchedMesh);
    });
    expect(batches.length).toBeGreaterThan(0);
    let freed = 0;
    for (const b of batches) {
      const own = b.dispose.bind(b);
      b.dispose = () => {
        freed++;
        own();
      };
    }
    p.dispose();
    expect(freed).toBe(batches.length);
  });
});

describe('planet: per-object colour and material', () => {
  it('paints the main part of a recoloured object with its own material, at most 8 looks', async () => {
    const e = createEditor(defaultPlanet(5));
    const ids: string[] = [];
    for (let i = 0; i < 12; i++)
      ids.push(e.apply({ op: 'add', family: 'crate', at: [0.05 + i * 0.07, 0.5], seed: i }).id!);
    for (let i = 0; i < 10; i++) {
      const hex = `#${(0x102030 + i * 0x0a0b0c).toString(16).padStart(6, '0')}` as const;
      expect(e.apply({ op: 'color', id: ids[i]!, slot: 'main', color: hex }).ok).toBe(true);
    }
    expect(e.apply({ op: 'material', id: ids[11]!, material: 'brass' }).ok).toBe(true);
    const asked: { key: string; material: string; main: string }[] = [];
    const src: MaterialSource = async (req) => {
      asked.push({ key: req.key, material: req.paint.material, main: req.paint.main });
      return new MeshStandardMaterial();
    };
    const p = await buildPlanet(e.recipe, { materials: src });
    const extra = asked.filter((a) => a.key === 'wood').slice(1); // the first is the style's own wood
    expect(extra).toHaveLength(8);
    expect(extra[0]!.main).toBe('#102030');
    expect(p.stats.built).toBe(12);
    p.dispose();
  });
});
