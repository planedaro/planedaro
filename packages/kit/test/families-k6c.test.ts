import { describe, expect, it } from 'vitest';
import {
  DoubleSide,
  MeshStandardMaterial,
  Raycaster,
  Vector3,
  type BufferAttribute,
  type Material,
  type Mesh,
  type Object3D,
} from 'three';
import { defaultPlanet, ids, makeRng, type ParamValue, type PlanetNode } from '../src/core/index';
import { connectorWidth, createEditor } from '../src/edit/index';
import {
  COMMON_ACTIONS,
  HULL_RADIUS,
  MATERIAL_ROLES,
  PIPE_CLEARANCE,
  availableFamilies,
  familySpec,
  offset,
  readParams,
  rollParams,
  showActions,
  styleSpec,
  toLonLat,
  toVec,
  type SlotSpec,
} from '../src/mixer/index';
import { buildPlanet, familyBuilder, type MaterialSource } from '../src/planet/index';
import { addAction, restPose } from '../src/planet/motion';

// K6c: 28 new families. The shared family tests (planet.test, styles.test) check every family's
// footprint, cost, outward faces and height. This file checks what is new in K6c: furniture
// slots that things really stand on, connectors other than pipes, the show and hidden triangles.

const K6C = [
  'bridge',
  'fence',
  'pole',
  'tent',
  'greenhouse',
  'windmill',
  'bush',
  'flower',
  'rock',
  'desk',
  'chair',
  'shelf',
  'lamp',
  'book',
  'mug',
  'teapot',
  'sign',
  'flag',
  'antenna',
  'stairs',
  'wagon',
  'balloon',
  'birdhouse',
  'telescope',
  'boat',
  'forge',
  'gramophone',
  'mailbox',
];
const plain: MaterialSource = async () => new MeshStandardMaterial();
const flat = new MeshStandardMaterial({ side: DoubleSide });

function build(
  family: string,
  raw: Record<string, ParamValue>,
  style: string = 'steam-copper',
  seed = 1,
): Object3D {
  const spec = familySpec(family)!;
  const node = {
    id: 'n1',
    family,
    params: raw,
    at: [0, 0.5],
    rot: 0,
    scale: 1,
    colors: {},
    motion: [],
    slots: {},
  };
  const o = familyBuilder(family)!(readParams(spec, raw), {
    mats: Object.fromEntries(MATERIAL_ROLES.map((k) => [k, flat])) as unknown as Record<
      (typeof MATERIAL_ROLES)[number],
      Material
    >,
    glass: flat,
    darkGlass: flat,
    face: flat,
    ink: flat,
    style: styleSpec(style),
    rng: makeRng(seed),
    radius: HULL_RADIUS,
    node: node as unknown as PlanetNode,
  });
  o.updateMatrixWorld(true);
  return o;
}

function meshes(o: Object3D): Mesh[] {
  const out: Mesh[] = [];
  o.traverse((x) => {
    if ((x as Mesh).isMesh) out.push(x as Mesh);
  });
  return out;
}

/** Just enough of a node for `connectorWidth`. */
const nodeOf = (family: string, params: Record<string, unknown>) =>
  ({ family, params }) as unknown as PlanetNode;

/** Where each object of a slot sits: `at`, `at + step`, … */
const seats = (s: SlotSpec) =>
  Array.from({ length: s.capacity }, (_, i) =>
    new Vector3(...s.at).addScaledVector(new Vector3(...(s.step ?? [0, 0, 0])), i),
  );

describe('K6c families are registered', () => {
  it('all 28 have a spec, a builder and a catalogue id', () => {
    const known = new Set(ids('families'));
    for (const f of K6C) {
      expect(availableFamilies(), f).toContain(f);
      expect(familyBuilder(f), f).toBeTruthy();
      expect(known.has(f), f).toBe(true);
    }
    expect(availableFamilies()).toHaveLength(46); // K6d: + tools; K7: + 8 creatures and the fish bowl
  });
});

describe('furniture slots', () => {
  const FURNITURE = ['desk', 'chair', 'shelf'];

  it('every seat lies on a real surface: a ray just above it lands on the furniture', () => {
    const rc = new Raycaster();
    const down = new Vector3(0, -1, 0);
    for (const f of FURNITURE) {
      const spec = familySpec(f)!;
      const rng = makeRng(77);
      for (let i = 0; i < 40; i++) {
        const raw = rollParams(spec, rng);
        const p = readParams(spec, raw);
        for (const style of ['steam-copper', 'stone-clay', 'ink'] as const) {
          const o = build(f, raw, style, i);
          const parts = meshes(o).filter((m) => !m.userData.outline);
          for (const s of spec.slots!(p))
            for (const seat of seats(s)) {
              rc.set(seat.clone().add(new Vector3(0, 0.003, 0)), down);
              const hit = rc.intersectObjects(parts, false)[0];
              expect(hit, `${f} ${style} ${s.name} ${JSON.stringify(raw)}`).toBeTruthy();
              // Lands within 0.6 mm of the seat: nothing floats above or sinks into the top.
              expect(Math.abs(hit!.point.y - seat.y), `${f} ${style} ${s.name}`).toBeLessThan(0.0006);
            }
        }
      }
    }
  });

  it('neighbours in a row do not overlap and the row stays on the furniture', () => {
    for (const f of FURNITURE) {
      const spec = familySpec(f)!;
      const rng = makeRng(78);
      for (let i = 0; i < 200; i++) {
        const p = readParams(spec, rollParams(spec, rng));
        for (const s of spec.slots!(p)) {
          const step = Math.hypot(...(s.step ?? [0, 0, 0]));
          if (s.capacity > 1) expect(step, f).toBeGreaterThanOrEqual(2 * s.maxFootprint - 1e-9);
          for (const seat of seats(s))
            expect(Math.hypot(seat.x, seat.z) + s.maxFootprint, f).toBeLessThanOrEqual(spec.footprint(p));
        }
      }
    }
  });

  it('whatever fits a shelf level by footprint also fits under the board above', () => {
    const shelf = familySpec('shelf')!;
    const p = readParams(shelf, { width: 0.07, levels: 3 });
    const [l1, l2] = shelf.slots!(p);
    const headroom = l2!.at[1] - l1!.at[1] - 0.0028; // board thickness
    for (const f of availableFamilies().filter((x) => familySpec(x)!.small)) {
      const spec = familySpec(f)!;
      const rng = makeRng(79);
      for (let i = 0; i < 150; i++) {
        const raw = rollParams(spec, rng);
        if (spec.footprint(readParams(spec, raw)) > l1!.maxFootprint) continue;
        let top = 0;
        const v = new Vector3();
        for (const m of meshes(build(f, raw, 'steam-copper', i))) {
          if (m.userData.outline) continue;
          const pos = m.geometry.getAttribute('position') as BufferAttribute;
          for (let k = 0; k < pos.count; k++)
            top = Math.max(top, v.fromBufferAttribute(pos, k).applyMatrix4(m.matrixWorld).y);
        }
        expect(top, `${f} ${JSON.stringify(raw)}`).toBeLessThan(headroom);
      }
    }
  });

  it('the editor fills a desk, a shelf and a chair, refuses big or extra things, and the planet builds them', async () => {
    const e = createEditor(defaultPlanet(21));
    const desk = e.apply({
      op: 'add',
      family: 'desk',
      at: [0.3, 0.5],
      params: { kind: 'desk', width: 0.07 },
    }).id!;
    const shelf = e.apply({
      op: 'add',
      family: 'shelf',
      at: [0.36, 0.5],
      params: { width: 0.07, levels: 2 },
    }).id!;
    const chair = e.apply({
      op: 'add',
      family: 'chair',
      at: [0.3, 0.56],
      params: { kind: 'plain', size: 1 },
    }).id!;
    expect(desk && shelf && chair).toBeTruthy();
    const small = (family: string, params: Record<string, ParamValue>, at: [number, number]) => {
      const r = e.apply({ op: 'add', family, at, params });
      expect(r.ok, `${family}: ${r.reason}`).toBe(true);
      return r.id!;
    };
    const mug = small('mug', { kind: 'mug' }, [0.2, 0.4]);
    const book = small('book', {}, [0.22, 0.4]);
    const lamp = small('lamp', { kind: 'candle' }, [0.24, 0.4]);
    expect(e.apply({ op: 'slot', id: mug, parent: desk, slot: 'top' }).ok).toBe(true);
    expect(e.apply({ op: 'slot', id: lamp, parent: desk, slot: 'top' }).ok).toBe(true);
    expect(e.apply({ op: 'slot', id: book, parent: shelf, slot: 'level-2' }).ok).toBe(true);
    // A house is not small; the shelf has no fourth level.
    const house = e.apply({ op: 'add', family: 'house', at: [0.7, 0.5] }).id!;
    expect(e.apply({ op: 'slot', id: house, parent: desk, slot: 'top' }).reason).toBe('not-small');
    expect(e.apply({ op: 'slot', id: book, parent: shelf, slot: 'level-4' }).reason).toBe('not-allowed');
    // The chair seat takes one thing only.
    const book2 = small('book', {}, [0.2, 0.44]);
    const book3 = small('book', {}, [0.22, 0.44]);
    expect(e.apply({ op: 'slot', id: book2, parent: chair, slot: 'seat' }).ok).toBe(true);
    expect(e.apply({ op: 'slot', id: book3, parent: chair, slot: 'seat' }).reason).toBe('slot-full');
    const p = await buildPlanet(e.recipe, { materials: plain });
    expect(p.stats.skipped).toBe(0);
    expect(p.stats.built).toBe(e.recipe.nodes.length);
  });
});

describe('connectors', () => {
  it('each connector keeps its own width clear; standing things keep none', () => {
    expect(connectorWidth(nodeOf('pipe', { radius: 0.01 }))).toBeCloseTo(0.01);
    expect(connectorWidth(nodeOf('fence', {}))).toBeCloseTo(0.003);
    expect(connectorWidth(nodeOf('bridge', { width: 0.024 }))).toBeCloseTo(0.012);
    expect(connectorWidth(nodeOf('house', {}))).toBe(0);
  });

  /** Slim towers (domed, footprint 0.062) as connector ends. */
  const SLIM = { radius: 0.04, top: 'dome' };

  /** Two slim towers 0.3 rad apart along the equator and a lantern `side` beside the line. */
  function crossing(side: number) {
    const e = createEditor(defaultPlanet(31));
    const vA = toVec(0.3, 0.5);
    const a = e.apply({ op: 'add', family: 'tower', at: [0.3, 0.5], params: SLIM }).id!;
    const b = e.apply({
      op: 'add',
      family: 'tower',
      at: toLonLat(offset(vA, 0.3, Math.PI / 2)),
      params: SLIM,
    }).id!;
    const mid = offset(vA, 0.15, Math.PI / 2);
    const lantern = e.apply({
      op: 'add',
      family: 'lantern',
      at: toLonLat(offset(mid, side / HULL_RADIUS, 0)),
    });
    expect(a && b && lantern.ok, String(lantern.reason)).toBeTruthy();
    const n = e.recipe.nodes.find((x) => x.id === lantern.id)!;
    const fp = familySpec('lantern')!.footprint(readParams(familySpec('lantern')!, n.params));
    return { e, a, b, fp };
  }

  it('the editor lays a fence or a bridge as well as a pipe, and the planet builds them', async () => {
    const e = createEditor(defaultPlanet(32));
    const vA = toVec(0.3, 0.5);
    const ids2 = [0, 1, 2].map(
      (i) =>
        e.apply({ op: 'add', family: 'tower', at: toLonLat(offset(vA, 0.2 * i, Math.PI / 2)), params: SLIM })
          .id!,
    );
    expect(e.apply({ op: 'link', a: ids2[0]!, b: ids2[1]!, family: 'fence' }).ok).toBe(true);
    expect(e.apply({ op: 'link', a: ids2[1]!, b: ids2[2]!, family: 'bridge' }).ok).toBe(true);
    const fams = e.recipe.nodes.filter((n) => n.link).map((n) => n.family);
    expect(fams.sort((x, y) => String(x).localeCompare(String(y)))).toEqual(['bridge', 'fence']);
    // Without a family it is still a pipe (old recipes and old callers do not change).
    const t = e.apply({ op: 'add', family: 'tower', at: toLonLat(offset(vA, 0.2, 0)), params: SLIM }).id!;
    expect(e.apply({ op: 'link', a: ids2[0]!, b: t }).ok).toBe(true);
    expect(e.recipe.nodes.find((n) => n.link?.includes(t))!.family).toBe('pipe');
    // Only connector families can be laid; unknown names are refused.
    expect(e.apply({ op: 'link', a: ids2[1]!, b: t, family: 'house' }).reason).toBe('not-allowed');
    expect(e.apply({ op: 'link', a: ids2[1]!, b: t, family: 'nope' }).reason).toBe('unknown-family');
    const p = await buildPlanet(e.recipe, { materials: plain });
    expect(p.stats.skipped).toBe(0);
    expect(p.stats.built).toBe(e.recipe.nodes.length);
  });

  it('a lantern beside the line lets a thin pipe pass but blocks a wide bridge', () => {
    const pipe = familySpec('pipe')!;
    const bridge = familySpec('bridge')!;
    const seedOf = (spec: typeof pipe, ok: (w: number) => boolean) => {
      for (let s = 1; s < 500; s++)
        if (ok(spec.spanWidth!(readParams(spec, rollParams(spec, makeRng(s)))))) return s;
      throw new Error('no seed');
    };
    const pipeSeed = seedOf(pipe, (w) => w < 0.009);
    const bridgeSeed = seedOf(bridge, (w) => w > 0.0115);
    const pw = pipe.spanWidth!(readParams(pipe, rollParams(pipe, makeRng(pipeSeed))));
    const bw = bridge.spanWidth!(readParams(bridge, rollParams(bridge, makeRng(bridgeSeed))));
    // Lantern edge halfway between what the pipe and the bridge need.
    const probe = crossing(0.07);
    const side = probe.fp + PIPE_CLEARANCE + (pw + bw) / 2;
    const { e, a, b } = crossing(side);
    expect(e.apply({ op: 'link', a, b, family: 'bridge', seed: bridgeSeed }).reason).toBe('pipe-blocked');
    expect(e.apply({ op: 'link', a, b, family: 'pipe', seed: pipeSeed }).ok).toBe(true);
  });
});

describe('show', () => {
  it('connectors do nothing; every new standing family has its own pose, and the planet plays it', () => {
    for (const f of K6C) {
      const list = showActions(f);
      if (familySpec(f)!.span) {
        expect(list, f).toEqual([]);
        continue;
      }
      const own = list.filter((x) => !(COMMON_ACTIONS as readonly string[]).includes(x));
      expect(own.length, f).toBeGreaterThan(0);
      // Every action moves the object away from rest at some point (an unknown name never does).
      for (const x of list) {
        const moves = [0.1, 0.3, 0.5, 0.7].some(
          (u) => JSON.stringify(addAction(x, u, restPose())) !== JSON.stringify(restPose()),
        );
        expect(moves, `${f}: ${x}`).toBe(true);
      }
    }
  });
});

describe('hidden triangles', () => {
  // Same measure as hidden.test: a triangle is hidden when it faces down onto the ground, or
  // the point just off its face is inside another part (odd crossings in three directions).
  const DIRS = [new Vector3(1, 0.13, 0.07), new Vector3(-0.2, 0.11, 1), new Vector3(0.05, 1, -0.17)].map(
    (d) => d.normalize(),
  );

  function hidden(o: Object3D): { total: number; hidden: number } {
    const rc = new Raycaster();
    const parts = meshes(o);
    const [a, b, c, n] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    let total = 0;
    let hid = 0;
    for (const mesh of parts) {
      const others = parts.filter((x) => x !== mesh);
      const pos = mesh.geometry.getAttribute('position');
      const idx = mesh.geometry.index;
      const count = idx ? idx.count : pos.count;
      for (let i = 0; i < count; i += 3) {
        total++;
        a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(mesh.matrixWorld);
        b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(mesh.matrixWorld);
        c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(mesh.matrixWorld);
        n.subVectors(b, a).cross(c.clone().sub(a));
        if (n.lengthSq() < 1e-20) continue;
        n.normalize();
        const centre = a.clone().add(b).add(c).divideScalar(3);
        if (n.y < -0.9 && centre.y < 0.004) {
          hid++;
          continue;
        }
        if (!others.length) continue;
        const q = centre.addScaledVector(n, 0.0005);
        if (DIRS.every((d) => (rc.set(q, d), rc.intersectObjects(others, false).length % 2 === 1))) hid++;
      }
    }
    return { total, hidden: hid };
  }

  it('stay under 15 % over the new families', () => {
    let total = 0;
    let hid = 0;
    for (const f of K6C) {
      const spec = familySpec(f)!;
      if (spec.span) continue;
      for (let s = 0; s < 6; s++) {
        const o = build(f, rollParams(spec, makeRng(s)), 'steam-copper', s);
        const h = hidden(o);
        total += h.total;
        hid += h.hidden;
      }
    }
    expect(hid / total, `${hid} of ${total}`).toBeLessThan(0.15);
  }, 120_000);

  it('ground faces are dropped (an object with one would show a face-down triangle at y = 0)', () => {
    for (const f of K6C) {
      const spec = familySpec(f)!;
      if (spec.span) continue;
      const o = build(f, rollParams(spec, makeRng(5)));
      const [a, b, c, n] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
      for (const mesh of meshes(o)) {
        const pos = mesh.geometry.getAttribute('position');
        const idx = mesh.geometry.index;
        const count = idx ? idx.count : pos.count;
        for (let i = 0; i < count; i += 3) {
          a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(mesh.matrixWorld);
          b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(mesh.matrixWorld);
          c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(mesh.matrixWorld);
          n.subVectors(b, a).cross(c.clone().sub(a));
          if (n.lengthSq() < 1e-20) continue;
          n.normalize();
          const down = n.y < -0.9 && (a.y + b.y + c.y) / 3 < 0.004;
          expect(down, `${f}: face-down triangle on the ground`).toBe(false);
        }
      }
    }
  });
});
