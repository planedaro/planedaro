/**
 * What may sit in a slot (refactor pass after K9). The editor used to check only an object's
 * reach (its footprint) against the slot, so a user could put a book on a window sill whose
 * front edge is 0.0075 away, turn a crate on a crate of the same size, or scale a lamp until it
 * went through the shelf board above. Now one rule (`fitsSlot`) checks the reach, the foot
 * (`FamilySpec.base`), the height and a chair's rail, and the mixer, the editor and the
 * validator all use it. A long foot (a cat) may also fit a narrow seat (a sill) turned along it
 * (`FamilySpec.baseAcross`, `SlotSpec.seatSide`), checked at the turn it really has.
 *
 * Two layers, both on real built geometry:
 * 1. every small family's declared foot and height are upper bounds of what is built;
 * 2. for every slot of every furniture family, every small family at its extreme parameters,
 *    turned three ways, at the LARGEST size the editor lets in: it stands on the seat, there is
 *    furniture under every point of its foot, nothing of the furniture cuts into it, and it
 *    stays under a board above. Cases the editor refuses are counted, and known misfits must
 *    be among them.
 */
import { describe, expect, it } from 'vitest';
import { Box3, MeshStandardMaterial, Object3D, Raycaster, Triangle, Vector3, type Mesh } from 'three';
import { LIMITS, defaultPlanet, validatePlanet, type PlanetRecipe } from '../src/core/index';
import { createEditor, misfitSlotChildren, slotsOf } from '../src/edit/index';
import {
  availableFamilies,
  familySpec,
  fitsSlot,
  readParams,
  slotPosition,
  toLonLat,
  type Params,
  type SlotSpec,
} from '../src/mixer/index';
import { buildPlanet, type MaterialSource } from '../src/planet/index';

const plain: MaterialSource = async () => new MeshStandardMaterial();
const SMALL = availableFamilies().filter((f) => familySpec(f)!.small);

/** Evenly spread surface positions (a Fibonacci sphere), away from the poles. */
function spots(count: number): [number, number][] {
  const out: [number, number][] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 0.85 - (1.7 * (i + 0.5)) / count;
    const r = Math.sqrt(1 - y * y);
    const a = golden * i;
    out.push(toLonLat([Math.cos(a) * r, y, Math.sin(a) * r]));
  }
  return out;
}

/** Parameter combinations: every choice, both booleans, every int, `steps` floats per range. */
function combos(id: string, steps: number): Params[] {
  let list: Params[] = [{}];
  for (const p of familySpec(id)!.params) {
    let vals: (string | number | boolean)[];
    if (p.kind === 'choice') vals = [...p.options!];
    else if (p.kind === 'bool') vals = [false, true];
    else if (p.kind === 'int') vals = Array.from({ length: p.max! - p.min! + 1 }, (_, i) => p.min! + i);
    else vals = Array.from({ length: steps }, (_, i) => p.min! + ((p.max! - p.min!) * i) / (steps - 1));
    list = list.flatMap((l) => vals.map((v) => ({ ...l, [p.key]: v })));
  }
  return list;
}

/** Meshes whose nearest named object (a family object) is `owner`. */
function meshesOf(o: Object3D, owner: Object3D): Mesh[] {
  const out: Mesh[] = [];
  o.traverse((x) => {
    if (!(x as Mesh).isMesh) return;
    let p: Object3D | null = x;
    while (p && !p.name.includes(':')) p = p.parent;
    if (p === owner) out.push(x as Mesh);
  });
  return out;
}

function eachVertex(meshes: Mesh[], fn: (v: Vector3) => void): void {
  const v = new Vector3();
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) fn(v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
  }
}

function trianglesOf(meshes: Mesh[]): Triangle[] {
  const out: Triangle[] = [];
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position');
    const idx = m.geometry.getIndex();
    const count = idx ? idx.count : pos.count;
    const at = (k: number) =>
      new Vector3().fromBufferAttribute(pos, idx ? idx.getX(k) : k).applyMatrix4(m.matrixWorld);
    for (let k = 0; k < count; k += 3) out.push(new Triangle(at(k), at(k + 1), at(k + 2)));
  }
  return out;
}

/** A ghost of node `id` at the origin, unturned and unscaled (its own frame). */
function standAlone(planet: Awaited<ReturnType<typeof buildPlanet>>, id: string) {
  const g = planet.ghost(id)!;
  g.object.position.set(0, 0, 0);
  g.object.quaternion.identity();
  g.object.scale.setScalar(1);
  g.object.updateMatrixWorld(true);
  return g;
}

describe('feet and heights of small things, built', () => {
  for (const family of SMALL) {
    it(`${family}: its foot and its top stay within base() and height()`, async () => {
      const spec = familySpec(family)!;
      const all = combos(family, 5);
      let checked = 0;
      // Creatures count against LIMITS.creatures per planet.
      const per = spec.creature ? LIMITS.creatures : 24;
      for (let from = 0; from < all.length; from += per) {
        const chunk = all.slice(from, from + per);
        const r: PlanetRecipe = { ...defaultPlanet(5), nodes: [] };
        const at = spots(chunk.length);
        chunk.forEach((params, i) =>
          r.nodes.push({
            id: `n${i}`,
            family,
            params,
            at: at[i]!,
            rot: 0,
            scale: 1,
            colors: {},
            motion: [],
            slots: {},
          }),
        );
        const planet = await buildPlanet(r, { materials: plain });
        // Parameters as built: the validator puts them on a 0.001 grid.
        const valid = validatePlanet(r).recipe.nodes;
        for (let i = 0; i < chunk.length; i++) {
          const params = valid.find((n) => n.id === `n${i}`)!.params;
          const p = readParams(spec, params);
          const g = standAlone(planet, `n${i}`);
          const meshes = meshesOf(g.object, g.object);
          const box = new Box3().setFromObject(g.object, true);
          let foot = 0;
          let across = 0;
          let reach = 0;
          eachVertex(meshes, (v) => {
            const h = Math.hypot(v.x, v.z);
            reach = Math.max(reach, h);
            if (v.y < box.min.y + 0.0006) {
              foot = Math.max(foot, h);
              across = Math.max(across, Math.abs(v.x));
            }
          });
          const label = `${family} ${JSON.stringify(params)}`;
          expect(box.min.y, `${label} sunk in`).toBeGreaterThan(-0.00015);
          expect(reach, `${label} reach`).toBeLessThanOrEqual(spec.footprint(p));
          expect(foot, `${label} foot`).toBeLessThanOrEqual(spec.base ? spec.base(p) : spec.footprint(p));
          if (spec.baseAcross) {
            expect(across, `${label} foot across`).toBeLessThanOrEqual(spec.baseAcross(p));
            expect(spec.baseAcross(p), `${label} across within base`).toBeLessThanOrEqual(spec.base!(p));
          }
          expect(spec.height, `${family} has a height`).toBeDefined();
          expect(box.max.y, `${label} top`).toBeLessThanOrEqual(spec.height!(p));
          g.dispose();
          checked++;
        }
        planet.dispose();
      }
      expect(checked).toBe(all.length);
    }, 120_000);
  }
});

/** Furniture variants: the smallest and largest of each, every kind. */
const HOSTS: [string, Params][] = [
  ['house', { floors: 2, width: 0.14, depth: 0.12 }],
  ['house', { floors: 3, width: 0.22, depth: 0.17 }],
  ['crate', { size: 0.022, tall: 0.8 }],
  ['crate', { size: 0.032, tall: 1.15, banded: true }],
  ['desk', { kind: 'table', width: 0.06, depth: 0.035 }],
  ['desk', { kind: 'desk', width: 0.1, depth: 0.05 }],
  ['desk', { kind: 'workbench', width: 0.06, depth: 0.035 }],
  ['chair', { kind: 'stool', size: 0.9 }],
  ['chair', { kind: 'plain', size: 0.9 }],
  ['chair', { kind: 'arm', size: 1.15 }],
  ['shelf', { width: 0.05, levels: 2, back: true }],
];

interface Case {
  host: string;
  child: string;
  slot: SlotSpec;
  label: string;
  /** What the rule allowed, scaled: foot and reach radius, height. */
  foot: number;
  /** A long foot let in only turned along a narrow seat: its half sizes and its turn (radians). */
  box?: { long: number; wide: number; turn: number };
  reach: number;
  height: number;
}

/**
 * A point of a furniture triangle inside the upright cylinder of radius `r` round `at`, between
 * heights `y0` and `y1` (triangles sampled at 0.2 mm), or null.
 */
function cutsCylinder(tris: Triangle[], at: Vector3, r: number, y0: number, y1: number): Vector3 | null {
  const p = new Vector3();
  for (const t of tris) {
    const minY = Math.min(t.a.y, t.b.y, t.c.y);
    const maxY = Math.max(t.a.y, t.b.y, t.c.y);
    if (minY >= y1 || maxY <= y0) continue;
    const near = (v: Vector3) => Math.hypot(v.x - at.x, v.z - at.z);
    const edge = Math.max(t.a.distanceTo(t.b), t.b.distanceTo(t.c), t.c.distanceTo(t.a));
    if (Math.min(near(t.a), near(t.b), near(t.c)) > r + edge) continue;
    const n = Math.min(400, Math.max(1, Math.ceil(edge / 0.0002)));
    for (let i = 0; i <= n; i++)
      for (let j = 0; i + j <= n; j++) {
        p.copy(t.a)
          .addScaledVector(t.b.clone().sub(t.a), i / n)
          .addScaledVector(t.c.clone().sub(t.a), j / n);
        if (p.y > y0 && p.y < y1 && near(p) < r) return p.clone();
      }
  }
  return null;
}

describe('what the editor lets into a slot stands on it, built', () => {
  for (const [hostFamily, hostParams] of HOSTS) {
    it(`${hostFamily} ${JSON.stringify(hostParams)}`, async () => {
      // Every slot × every small family at its extremes × three turns (0.71: along a sill), each on its own copy of
      // the furniture, as big as the editor allows.
      const wanted: { slot: string; family: string; params: Params; rot: number }[] = [];
      const probe = createEditor({ ...defaultPlanet(5), nodes: [] });
      const host0 = probe.apply({ op: 'add', family: hostFamily, params: hostParams, at: [0, 0.3] });
      expect(host0.ok).toBe(true);
      const slots = slotsOf(probe.recipe.nodes[0]!);
      for (const s of slots)
        for (const family of SMALL)
          for (const params of combos(family, 2))
            for (const rot of [0, 0.37, 0.71]) wanted.push({ slot: s.name, family, params, rot });

      let accepted = 0;
      let refused = 0;
      let checked = 0;
      let turned = 0;
      // Few enough that the planet stays inside its triangle budget and creature limit.
      const per = 12;
      for (let from = 0; from < wanted.length; from += per) {
        const chunk = wanted.slice(from, from + per);
        const at = spots(chunk.length);
        const e = createEditor({ ...defaultPlanet(5), nodes: [] }, { history: 1 });
        const cases: Case[] = [];
        for (const [i, w] of chunk.entries()) {
          const h = e.apply({ op: 'add', family: hostFamily, params: hostParams, at: at[i]! });
          expect(h.ok, `room for furniture ${i}`).toBe(true);
          const c = e.apply({
            op: 'add',
            family: w.family,
            params: w.params,
            rot: w.rot,
            at: [at[i]![0] + 180, -at[i]![1]],
          });
          if (!c.ok) {
            // No room on the far side of the planet: put it back on the list for another round.
            e.apply({ op: 'remove', id: h.id! });
            wanted.push(w);
            continue;
          }
          const label = `${hostFamily} ${w.slot} <- ${w.family} ${JSON.stringify(w.params)} turn ${w.rot}`;
          if (!e.apply({ op: 'slot', id: c.id!, parent: h.id!, slot: w.slot }).ok) {
            refused++;
            e.apply({ op: 'remove', id: c.id! });
            e.apply({ op: 'remove', id: h.id! });
            continue;
          }
          // As big as the editor lets it grow.
          for (let s = 2; s > 1; s = Math.round((s - 0.05) * 100) / 100)
            if (e.apply({ op: 'scale', id: c.id!, scale: s }).ok) break;
          accepted++;
          const slot = slotsOf(e.recipe.nodes.find((n) => n.id === h.id)!).find((s) => s.name === w.slot)!;
          const child = e.recipe.nodes.find((n) => n.id === c.id)!;
          const spec = familySpec(w.family)!;
          const p = readParams(spec, child.params);
          const foot = (spec.base ? spec.base(p) : spec.footprint(p)) * child.scale;
          cases.push({
            host: h.id!,
            child: c.id!,
            slot,
            label: `${label} scale ${child.scale}`,
            foot,
            // Let in only turned along the seat: its foot box at that turn is what must be held.
            box:
              foot > (slot.seat ?? slot.maxFootprint)
                ? {
                    long: foot,
                    wide: spec.baseAcross!(p) * child.scale,
                    turn: (slot.turn ?? 0) + child.rot * Math.PI * 2,
                  }
                : undefined,
            reach: spec.footprint(p) * child.scale,
            height: spec.height!(p) * child.scale,
          });
        }
        expect(misfitSlotChildren(e.recipe.nodes).size, 'the validator agrees with the editor').toBe(0);
        if (!cases.length) continue;
        const planet = await buildPlanet(e.recipe, { materials: plain });
        for (const k of cases) {
          const g = standAlone(planet, k.host);
          const tree = g.object;
          const own = meshesOf(tree, tree);
          const ownTris = trianglesOf(own);
          const c = tree.children.find((x) => x.name.endsWith(`:${k.child}`))!;
          expect(c, k.label).toBeDefined();
          const box = new Box3().setFromObject(c, true);
          const seat = new Vector3(...slotPosition(k.slot, 0));
          // On the seat: not floating, and not sunk into the furniture (a cat's belly dips
          // 0.00013 per unit of size below its feet; nothing more).
          expect(box.min.y - seat.y, `${k.label}: floats`).toBeLessThan(0.0006);
          expect(box.min.y - seat.y, `${k.label}: sunk in`).toBeGreaterThan(-0.0003);
          const rc = new Raycaster();
          const under = (x: number, z: number) => {
            rc.set(new Vector3(x, seat.y + 0.001, z), new Vector3(0, -1, 0));
            const hit = rc.intersectObjects(own, false)[0];
            return hit !== undefined && hit.distance < 0.0025;
          };
          // Furniture under every point of its foot as built. A ray that lands exactly on an
          // edge between two triangles of a fan can slip through, so one 0.01 mm aside is
          // asked too.
          eachVertex(meshesOf(c, c), (b) => {
            if (b.y >= box.min.y + 0.0006) return;
            const ok = under(b.x, b.z) || under(b.x + 1e-5, b.z + 1e-5);
            expect(ok, `${k.label}: nothing under ${b.x.toFixed(4)},${b.z.toFixed(4)}`).toBe(true);
          });
          // And under the whole circle its foot may cover turned any way (the rule's promise,
          // not just this turn): the slot's seat is true to the furniture. A long foot let in
          // only turned along the seat: under the edge of its foot box at its turn.
          if (k.box) {
            const { long, wide, turn } = k.box;
            const c0 = Math.cos(turn);
            const s0 = Math.sin(turn);
            for (let i = 0; i <= 16; i++)
              for (const [x, z] of [
                [-wide + (2 * wide * i) / 16, long],
                [-wide + (2 * wide * i) / 16, -long],
                [wide, -long + (2 * long * i) / 16],
                [-wide, -long + (2 * long * i) / 16],
              ] as const) {
                // three.js turns about y: x' = x cos + z sin, z' = -x sin + z cos.
                const ok = under(seat.x + x * c0 + z * s0, seat.z - x * s0 + z * c0);
                expect(ok, `${k.label}: its foot box leaves the furniture`).toBe(true);
              }
          } else
            for (let i = 0; i < 32; i++) {
              const a = 0.1 + (i / 32) * Math.PI * 2;
              const ok = under(seat.x + Math.cos(a) * k.foot, seat.z + Math.sin(a) * k.foot);
              expect(ok, `${k.label}: its foot circle (${k.foot.toFixed(4)}) leaves the furniture`).toBe(
                true,
              );
            }
          // Nothing of the furniture inside the cylinder it may sweep turned any way: its reach,
          // from a hair above the seat to its declared height.
          const cut = cutsCylinder(ownTris, seat, k.reach, seat.y + 0.0004, seat.y + k.height - 0.0004);
          expect(cut, `${k.label}: the furniture comes into its reach`).toBeNull();
          if (k.slot.maxHeight !== undefined)
            expect(box.max.y, `${k.label}: under the board`).toBeLessThanOrEqual(seat.y + k.slot.maxHeight);
          if (k.box) turned++;
          g.dispose();
          checked++;
        }
        planet.dispose();
      }
      expect(checked).toBe(accepted);
      if (hostFamily === 'house') expect(turned, 'a cat turned along a sill').toBeGreaterThan(0);
      expect(accepted, 'some things fit').toBeGreaterThan(0);
      // Not every combination fits: the rule is not empty.
      expect(refused, 'some things do not').toBeGreaterThan(0);
    }, 300_000);
  }
});

describe('known misfits are refused', () => {
  const read = (family: string, params: Params) => readParams(familySpec(family)!, params);
  const slot = (family: string, params: Params, name: string) =>
    familySpec(family)!.slots!(read(family, params)).find((s) => s.name === name)!;

  it('a big book on a window sill (its corner would stand on air)', () => {
    const sill = slot('house', { floors: 2, width: 0.14, depth: 0.12 }, 'sill-front');
    expect(fitsSlot(familySpec('book')!, read('book', { size: 1.15, stack: 1 }), 1, sill)).toBe(false);
    // A pot of the kind the window-box rule plants still fits.
    expect(fitsSlot(familySpec('pot')!, read('pot', { size: 0.009, plant: 'round' }), 1, sill)).toBe(true);
  });

  it('a crate turned on a crate of the same size; a smaller one fits', () => {
    const lid = slot('crate', { size: 0.032, tall: 1 }, 'top');
    expect(fitsSlot(familySpec('crate')!, read('crate', { size: 0.032, tall: 1 }), 1, lid)).toBe(false);
    expect(fitsSlot(familySpec('crate')!, read('crate', { size: 0.022, tall: 1 }), 1, lid)).toBe(true);
  });

  it('a tall teapot on an arm chair (it would go through the arm)', () => {
    const seat = slot('chair', { kind: 'arm', size: 1.15 }, 'seat');
    expect(fitsSlot(familySpec('teapot')!, read('teapot', { size: 0.0055, kind: 'tall' }), 1, seat)).toBe(
      false,
    );
    // On a stool, with no back or arms, it fits.
    const stool = slot('chair', { kind: 'stool', size: 1.15 }, 'seat');
    expect(fitsSlot(familySpec('teapot')!, read('teapot', { size: 0.0055, kind: 'tall' }), 1, stool)).toBe(
      true,
    );
  });

  it('a lamp grown through the shelf board above', () => {
    const level = slot('shelf', { width: 0.05, levels: 2 }, 'level-1');
    const lamp = familySpec('lamp')!;
    const p = read('lamp', { kind: 'oil', size: 1.15 });
    expect(fitsSlot(lamp, p, 1, level)).toBe(true);
    expect(fitsSlot(lamp, p, 1.3, level)).toBe(false);
  });

  it('a cat across a sill (its paws would stand on air); along it, it fits', () => {
    const sill = slot('house', { floors: 2, width: 0.14, depth: 0.12 }, 'sill-front');
    const cat = familySpec('cat')!;
    const p = read('cat', { size: 1.05, coat: 'grey', tail: 'up' });
    expect(fitsSlot(cat, p, 1, sill)).toBe(false);
    expect(fitsSlot(cat, p, 1, sill, 0, 0)).toBe(false);
    expect(fitsSlot(cat, p, 1, sill, 0, 0.25)).toBe(true);
    expect(fitsSlot(cat, p, 1, sill, 0, 0.71)).toBe(true);
    expect(fitsSlot(cat, p, 1, sill, 0, 'best')).toBe(true);
    // A cat that circles its spot gets no help from its turn.
    expect(fitsSlot(cat, p, 1, sill, 0.004, 'best')).toBe(false);
    // The editor: a cat sitting along a sill cannot be turned across it.
    const e = createEditor({ ...defaultPlanet(5), nodes: [] });
    const h = e.apply({
      op: 'add',
      family: 'house',
      params: { floors: 2, width: 0.14, depth: 0.12 },
      at: [10, 20],
    });
    const c = e.apply({
      op: 'add',
      family: 'cat',
      params: { size: 1.05, coat: 'grey', tail: 'up' },
      rot: 0.25,
      at: [190, -20],
    });
    expect(e.apply({ op: 'slot', id: c.id!, parent: h.id!, slot: 'sill-front' }).ok).toBe(true);
    expect(e.apply({ op: 'rotate', id: c.id!, rot: 0 }).reason).toBe('too-big');
    expect(e.apply({ op: 'rotate', id: c.id!, rot: 0.75 }).ok).toBe(true);
    expect(misfitSlotChildren(e.recipe.nodes).size).toBe(0);
  });

  it('an object that circles its spot (orbit) on a sill', () => {
    const sill = slot('house', { floors: 2, width: 0.14, depth: 0.12 }, 'sill-front');
    const p = read('flower', { size: 0.8, kind: 'daisy', stems: 1 });
    expect(fitsSlot(familySpec('flower')!, p, 1, sill)).toBe(true);
    expect(fitsSlot(familySpec('flower')!, p, 1, sill, 0.012)).toBe(false);
  });
});
