import { describe, expect, it } from 'vitest';
import {
  BatchedMesh,
  Box3,
  InstancedMesh,
  Matrix4,
  Vector3,
  type BufferAttribute,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import { makeRng, register, resetRegistry, type PlanetNode, type PlanetRecipe } from '../src/core/index';
import {
  HULL_COST,
  HULL_RADIUS,
  MARKER_COST,
  MATERIAL_ROLES,
  availableFamilies,
  offset,
  toLonLat,
  toVec,
  examplePlanet,
  familySpec,
  mixPlanet,
  readParams,
  rollCards,
  rollParams,
  styleSpec,
} from '../src/mixer/index';
import { buildPlanet, familyBuilder, moodLight, tempoSpeed, type MaterialSource } from '../src/planet/index';
import { haloTexture } from '../src/craft/index';

/** Plain materials instead of painted ones: painting needs a canvas, geometry does not. */
const plain: MaterialSource = async () => new MeshStandardMaterial();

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

/** Objects the renderer draws in the main pass (a material array draws once per group). */
function drawables(root: Object3D): number {
  let n = 0;
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    n += Array.isArray(m.material) ? Math.max(1, m.geometry.groups.length) : 1;
  });
  return n;
}

function batchesOf(root: Object3D): BatchedMesh[] {
  const out: BatchedMesh[] = [];
  root.traverse((o) => {
    if ((o as BatchedMesh).isBatchedMesh) out.push(o as BatchedMesh);
  });
  return out;
}

/** Every instance matrix of the batches, in order. */
function* matrices(batches: BatchedMesh[]): Generator<number> {
  const m = new Matrix4();
  for (const b of batches)
    for (let i = 0; i < b.instanceCount; i++) {
      b.getMatrixAt(i, m);
      yield* m.elements;
    }
}

const childNames = (o: Object3D) => o.children.map((c) => c.name).join(',');

/**
 * Signed volume of a mesh around its own centre, divided by its box: positive when the faces
 * point outwards, negative when the solid is inside out (then back-face culling shows its
 * inside and hidden faces fight with what is under them). Flat parts give about 0.
 */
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

/** How far from its centre line any part of an object reaches, measured flat on the ground. */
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
    // Markers become rivets (balls of radius 0.0034), bulbs and steam around these points.
    const mk = o.userData.mark as { points: Vector3[] } | undefined;
    if (mk)
      for (const pt of mk.points) {
        v.copy(pt).applyMatrix4(o.matrixWorld);
        r = Math.max(r, Math.hypot(v.x, v.z) + 0.0034);
      }
  });
  return r;
}

function hasNaN(root: Object3D): boolean {
  let bad = false;
  root.traverse((o) => {
    const pos = (o as Mesh).geometry?.getAttribute('position');
    if (pos) for (let i = 0; i < pos.array.length; i++) if (!Number.isFinite(pos.array[i])) bad = true;
  });
  return bad;
}

const flat = new MeshStandardMaterial();
const familyCtx = (node: PlanetNode, seed: number) => ({
  mats: Object.fromEntries(MATERIAL_ROLES.map((k) => [k, flat])) as unknown as Record<
    (typeof MATERIAL_ROLES)[number],
    Material
  >,
  glass: flat,
  darkGlass: flat,
  face: flat,
  ink: flat,
  style: styleSpec('steam-copper'),
  rng: makeRng(seed),
  radius: HULL_RADIUS,
  node,
});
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
/** Where a pipe that starts at node().at ends when it is as long as the mixer allows (0.3). */
function longestPipeEnd() {
  const [toLon, toLat] = toLonLat(offset(toVec(0, 0.6), 0.3 / HULL_RADIUS, 1));
  return { toLon, toLat };
}

/** Triangles an object costs once built: its meshes plus what its markers turn into. */
function cost(root: Object3D): number {
  let t = triangles(root);
  root.traverse((o) => {
    const mk = o.userData.mark as { kind: keyof typeof MARKER_COST; points: unknown[] } | undefined;
    if (mk) t += MARKER_COST[mk.kind] * mk.points.length;
  });
  return t;
}

describe('families', () => {
  /** Triangle budget per object (a planet has ~35 objects and 150k triangles in all). */
  const BUDGET: Record<string, number> = {
    house: 6000,
    tower: 6000,
    pipe: 4000,
    clock: 9000,
    lantern: 2500,
    tree: 4000,
    crate: 1500,
    pot: 1500,
    // K6c: hard ceilings a little above each spec's largest cost (the cost test checks the fit).
    bridge: 3500,
    fence: 2000,
    pole: 1000,
    tent: 1000,
    greenhouse: 2000,
    windmill: 2000,
    bush: 1500,
    flower: 1000,
    rock: 500,
    desk: 500,
    chair: 1000,
    shelf: 500,
    lamp: 1000,
    book: 500,
    mug: 1500,
    teapot: 1000,
    sign: 500,
    flag: 1000,
    antenna: 2000,
    stairs: 2500,
    wagon: 2500,
    balloon: 1000,
    birdhouse: 1000,
    telescope: 4000,
    boat: 2000,
    forge: 3000,
    gramophone: 3500,
    mailbox: 1500,
    tools: 500,
    // K7 creatures and the fish bowl (bird and fish: a whole flock or school).
    cat: 1500,
    dog: 1500,
    fox: 1500,
    robot: 1000,
    snail: 1000,
    owl: 1500,
    bird: 2000,
    fish: 1500,
    bowl: 600,
  };

  for (const id of availableFamilies()) {
    it(`${id}: sound geometry at the edges of every parameter and for 30 random sets`, () => {
      const spec = familySpec(id)!;
      const build = familyBuilder(id)!;
      const sets: Record<string, number | string | boolean>[] = [];
      // All minimums, all maximums (first and last option, false and true).
      for (const end of [0, 1]) {
        const p: Record<string, number | string | boolean> = {};
        for (const s of spec.params) {
          if (s.kind === 'int' || s.kind === 'float') p[s.key] = end ? s.max : s.min;
          else if (s.kind === 'choice') p[s.key] = s.options[end ? s.options.length - 1 : 0]!;
          else p[s.key] = end === 1;
        }
        sets.push(p);
      }
      const rng = makeRng(7);
      for (let i = 0; i < 30; i++) sets.push(rollParams(spec, rng));
      for (const raw of sets) {
        if (spec.span) Object.assign(raw, { toLon: 0.06, toLat: 0.62 });
        const p = readParams(spec, raw);
        const o = build(p, familyCtx(node(id, raw), 3));
        expect(hasNaN(o), JSON.stringify(raw)).toBe(false);
        o.traverse((part) => {
          if ((part as Mesh).isMesh)
            expect(outwardness(part as Mesh), `inside-out part, ${JSON.stringify(raw)}`).toBeGreaterThan(
              -0.01,
            );
        });
        expect(triangles(o), JSON.stringify(raw)).toBeLessThan(BUDGET[id]!);
        expect(cost(o), JSON.stringify(raw)).toBeLessThanOrEqual(spec.cost(p));
        if (!spec.span) {
          // Precise box (from vertices): the quick box of a rotated part is too big.
          const box = new Box3().setFromObject(o, true);
          // Stands on the ground and is at most 0.6 tall (about 2/3 of the hull radius: the hero
          // clock tower is the tallest thing on a planet).
          expect(box.min.y).toBeGreaterThan(-0.01);
          expect(box.max.y).toBeLessThan(0.6);
          // Every part, rivets included, stays inside the footprint circle. The mixer keeps
          // footprints apart, so this is what stops neighbours from growing into each other.
          expect(reach(o), JSON.stringify(raw)).toBeLessThanOrEqual(spec.footprint(p));
        }
      }
    });
  }
});

describe('family costs', () => {
  // The mixer keeps a planet inside its triangle budget by adding up FamilySpec.cost. The bounds
  // were fitted on other random sets (seed 99); here 1,500 fresh sets per family must stay under.
  for (const id of availableFamilies()) {
    it(`${id}: never costs more than its spec says`, () => {
      const spec = familySpec(id)!;
      const build = familyBuilder(id)!;
      const rng = makeRng(2026);
      for (let i = 0; i < 1500; i++) {
        const raw = rollParams(spec, rng);
        // The longest pipe the mixer lays: 0.3 planet units.
        if (spec.span) Object.assign(raw, longestPipeEnd());
        const p = readParams(spec, raw);
        const o = build(p, familyCtx(node(id, raw), i));
        expect(cost(o), JSON.stringify(raw)).toBeLessThanOrEqual(spec.cost(p));
      }
    }, 30_000);
  }
});

describe('buildPlanet', () => {
  it('builds the sample planet inside the performance budget', async () => {
    const r = examplePlanet();
    const p = await buildPlanet(r, { materials: plain });
    expect(p.stats.built).toBe(r.nodes.length);
    expect(p.stats.skipped).toBe(0);
    expect(p.stats.rivets).toBeGreaterThan(200);
    expect(p.stats.lights).toBeGreaterThan(5);
    expect(p.stats.vents).toBeGreaterThan(0);
    // Plan, section 10: one planet up close ≤ 150k triangles and ≤ 120 draw calls. Draw calls are
    // counted for the main pass here; the e2e test measures the real number with shadows.
    expect(triangles(p.object)).toBeLessThan(150_000);
    expect(drawables(p.object)).toBeLessThan(60);
    let markers = 0;
    p.object.traverse((o) => {
      if (o.name.startsWith('mark:')) markers++;
    });
    expect(markers).toBe(0);
    p.dispose();
  });

  it('stays inside the budget for 150 random mixes', async () => {
    let c = { mix: examplePlanet().mix, palette: examplePlanet().palette };
    for (let i = 0; i < 150; i++) {
      c = rollCards(c, new Set(), i + 11);
      const r = mixPlanet({ seed: i * 31337 + 5, ...c }).recipe;
      const p = await buildPlanet(r, { materials: plain, hullSegments: 128 });
      expect(triangles(p.object), `seed ${r.seed}`).toBeLessThan(150_000);
      // ...and the mixer's own count is an honest upper bound of what was built.
      const planned = r.nodes.reduce((t, n) => {
        const spec = familySpec(n.family!)!;
        return t + spec.cost(readParams(spec, n.params));
      }, HULL_COST);
      expect(triangles(p.object), `seed ${r.seed}`).toBeLessThanOrEqual(planned);
      expect(drawables(p.object), `seed ${r.seed}`).toBeLessThan(60);
      p.dispose();
    }
  }, 60_000);

  it('keeps a hostile recipe inside the budget too', async () => {
    // A share link can carry anything: here 2,000 of the heaviest towers at the largest scale.
    const r = JSON.parse(JSON.stringify(examplePlanet())) as PlanetRecipe;
    r.nodes = Array.from({ length: 2000 }, (_, i) => ({
      id: `h${i}`,
      family: 'tower',
      params: { shape: 'round', top: 'tank', bands: 4, height: 9, radius: 9 },
      // Spread over the sphere: the validator's per-cell cap would otherwise cut the pile first.
      at: [(i * 0.618034) % 1, Math.acos(1 - (2 * (i + 0.5)) / 2000) / Math.PI] as [number, number],
      rot: 0,
      scale: 99,
      colors: {},
      motion: [],
      slots: {},
    }));
    const p = await buildPlanet(r, { materials: plain, hullSegments: 4096 });
    expect(triangles(p.object)).toBeLessThanOrEqual(150_000);
    expect(p.stats.triangles).toBeLessThanOrEqual(150_000);
    expect(triangles(p.object)).toBeLessThanOrEqual(p.stats.triangles);
    expect(p.stats.overBudget).toBeGreaterThan(300);
    expect(p.stats.warnings.length).toBeGreaterThan(0); // the validator cut the list to 400
    p.dispose();
  });

  it('builds something from garbage instead of throwing', async () => {
    for (const junk of [
      null,
      42,
      'p2.nonsense',
      { nodes: 'x', mix: [] },
      { nodes: [{ family: 'house', at: 'x' }] },
    ]) {
      const p = await buildPlanet(junk as unknown as PlanetRecipe, { materials: plain });
      expect(hasNaN(p.object)).toBe(false);
      expect(triangles(p.object)).toBeLessThanOrEqual(150_000);
      p.dispose();
    }
  });

  it('counts rivets, lights and steam at no less than they really cost', async () => {
    const p = await buildPlanet(examplePlanet(), { materials: plain });
    // Triangles of one marker's worth: per rivet, per light (bulb + halo), per steam vent.
    const per = (name: string, markers: number) => {
      let t = 0;
      p.object.getObjectByName(name)!.traverse((x) => {
        const m = x as InstancedMesh;
        if (!m.isMesh) return;
        const g = m.geometry;
        t += ((g.index ? g.index.count : g.getAttribute('position').count) / 3) * m.count;
      });
      return t / markers;
    };
    expect(per('rivets', p.stats.rivets)).toBeLessThanOrEqual(MARKER_COST.rivet);
    expect(per('lights', p.stats.lights)).toBeLessThanOrEqual(MARKER_COST.light);
    expect(per('steam', p.stats.vents)).toBeLessThanOrEqual(MARKER_COST.steam);
    p.dispose();
  });

  it('builds the same planet twice from the same recipe', async () => {
    const r = examplePlanet();
    const a = await buildPlanet(r, { materials: plain });
    const b = await buildPlanet(r, { materials: plain });
    expect(triangles(a.object)).toBe(triangles(b.object));
    expect(childNames(a.object)).toBe(childNames(b.object));
    expect(a.stats.rivets).toBe(b.stats.rivets);
  });

  it('frees every geometry, material and texture on dispose', async () => {
    const p = await buildPlanet(examplePlanet(), { materials: plain });
    const geos = new Set<BufferGeometry>();
    const mats = new Set<Material>();
    const texs = new Set<Texture>();
    p.object.traverse((o) => {
      const m = o as Mesh;
      if (m.geometry) geos.add(m.geometry);
      if (m.material) for (const x of Array.isArray(m.material) ? m.material : [m.material]) mats.add(x);
    });
    for (const m of mats) {
      const map = (m as MeshStandardMaterial).map;
      if (map) texs.add(map);
    }
    // The halo texture is shared by every planet on the page: it must survive.
    const shared = haloTexture();
    expect(texs.has(shared)).toBe(true);
    texs.delete(shared);
    let sharedFreed = false;
    shared.addEventListener('dispose', () => (sharedFreed = true));
    const left = new Set<object>([...geos, ...mats, ...texs]);
    for (const x of left) (x as Mesh['geometry']).addEventListener('dispose', () => left.delete(x));
    p.dispose();
    expect(left.size).toBe(0);
    expect(sharedFreed).toBe(false);
    expect(p.object.parent).toBeNull();
  });

  it('moves hands, gears and steam only while playing', async () => {
    const p = await buildPlanet(examplePlanet(), { materials: plain });
    expect(p.animated).toBe(true);
    const cam = new PerspectiveCamera();
    // Moving parts are drawn batched (K4): their instance matrices are what moves.
    const batches = batchesOf(p.object);
    expect(batches.length).toBeGreaterThan(0);
    const steam = p.object.getObjectByName('steam') as InstancedMesh;
    const before = [...matrices(batches)];
    const puffs = [...steam.instanceMatrix.array];
    expect(p.update(0.5, cam, false)).toBe(false);
    expect([...matrices(batches)]).toEqual(before);
    expect([...steam.instanceMatrix.array]).toEqual(puffs);
    expect(p.update(0.5, cam, true)).toBe(true);
    expect([...matrices(batches)]).not.toEqual(before);
    expect([...steam.instanceMatrix.array]).not.toEqual(puffs);
    p.dispose();
  });

  it('skips nodes whose family has no builder, and counts them', async () => {
    register({ families: ['submarine'] });
    const r = examplePlanet();
    r.nodes.push({ ...r.nodes[1]!, id: 'zz', family: 'submarine' });
    const p = await buildPlanet(r, { materials: plain });
    expect(p.stats.skipped).toBe(1);
    expect(p.stats.built).toBe(r.nodes.length - 1);
    p.dispose();
    resetRegistry();
  });
});

describe('mood and tempo', () => {
  it('lights every built mood and falls back for the rest', () => {
    expect(moodLight('night-lamp').night).toBe(1);
    expect(moodLight('calm-morning').night).toBe(0);
    // K7: rainy and festive have their own light; a mood that does not exist falls back.
    expect(moodLight('rainy')).not.toEqual(moodLight('calm-morning'));
    expect(moodLight('festive').night).toBeGreaterThan(0.5);
    expect(moodLight('no-such-mood')).toEqual(moodLight('calm-morning'));
  });
  it('maps tempo to a speed', () => {
    expect(tempoSpeed(0)).toBeCloseTo(0.4);
    expect(tempoSpeed(1)).toBeCloseTo(1.6);
    expect(tempoSpeed(5)).toBeCloseTo(1.6);
  });
});
