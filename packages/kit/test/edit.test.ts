import { describe, expect, it } from 'vitest';
import { LIMITS, cellAt, defaultPlanet, makeRng, validatePlanet, type PlanetRecipe } from '../src/core/index';
import {
  createEditor,
  editFingerprint,
  misfitSlotChildren,
  placementProblems,
  totalCost,
  type EditOp,
} from '../src/edit/index';
import {
  TRIANGLE_BUDGET,
  examplePlanet,
  keptSubset,
  mixPlanet,
  offset,
  toLonLat,
  toVec,
} from '../src/mixer/index';

const empty = (): PlanetRecipe => defaultPlanet(7);
const near = (at: [number, number], dist: number, dir = 0) =>
  toLonLat(offset(toVec(at[0], at[1]), dist, dir));

/** An editor with a two-floor house (so it has front sills) and a crate beside it. */
function yard() {
  const e = createEditor(empty());
  const house = e.apply({ op: 'add', family: 'house', at: [0.3, 0.5], params: { floors: 2 } });
  const crate = e.apply({ op: 'add', family: 'crate', at: near([0.3, 0.5], 0.4, 1.5), seed: 3 });
  expect(house.ok && crate.ok).toBe(true);
  return { e, house: house.id!, crate: crate.id! };
}

describe('editor: each operation', () => {
  it('adds, moves, rotates, scales, colours and removes, and undo/redo walks back exactly', () => {
    const { e, house } = yard();
    const states = [structuredClone(e.recipe)];
    const ops: EditOp[] = [
      { op: 'move', id: house, at: [0.6, 0.45] },
      { op: 'rotate', id: house, rot: 0.25 },
      { op: 'scale', id: house, scale: 1.3 },
      { op: 'color', id: house, slot: 'main', color: '#aa3322' },
      { op: 'material', id: house, material: 'brick' },
      { op: 'motion', id: house, motion: ['bob'] },
      { op: 'remove', id: house },
    ];
    for (const op of ops) {
      const r = e.apply(op);
      expect(r.ok, `${op.op}: ${r.reason}`).toBe(true);
      states.push(structuredClone(e.recipe));
    }
    expect(e.recipe.nodes.find((n) => n.id === house)).toBeUndefined();
    for (let i = states.length - 2; i >= 0; i--) {
      expect(e.undo()).toBe(true);
      expect(e.recipe).toEqual(states[i]);
    }
    // The two adds of yard() come before, then nothing.
    expect(e.undo() && e.undo()).toBe(true);
    expect(e.recipe.nodes).toEqual([]);
    expect(e.undo()).toBe(false);
    e.redo();
    e.redo();
    for (let i = 1; i < states.length; i++) {
      expect(e.redo()).toBe(true);
      expect(e.recipe).toEqual(states[i]);
    }
    expect(e.redo()).toBe(false);
  });

  it('a new change after undo drops the redo steps', () => {
    const { e, house } = yard();
    e.apply({ op: 'rotate', id: house, rot: 0.5 });
    e.undo();
    expect(e.canRedo).toBe(true);
    e.apply({ op: 'scale', id: house, scale: 0.8 });
    expect(e.canRedo).toBe(false);
  });

  it('keeps at most `history` undo steps', () => {
    const e = createEditor(empty(), { history: 5 });
    const id = e.apply({ op: 'add', family: 'tower', at: [0.5, 0.5] }).id!;
    for (let i = 1; i <= 10; i++) e.apply({ op: 'rotate', id, rot: i / 20 });
    let steps = 0;
    while (e.undo()) steps++;
    expect(steps).toBe(5);
  });

  it('marks touched objects (and what they stand on) as kept', () => {
    const { e, house } = yard();
    const mixed = mixPlanet({ seed: 5, mix: e.recipe.mix, palette: e.recipe.palette }).recipe;
    const f = createEditor(mixed);
    const target = f.recipe.nodes.find((n) => n.family !== 'pipe')!;
    expect(target.kept).toBeUndefined();
    f.apply({ op: 'rotate', id: target.id, rot: 0.1 });
    expect(f.recipe.nodes.find((n) => n.id === target.id)!.kept).toBe(true);
    // Putting a pot on a sill marks the house too (a crate no longer fits a sill, K6d).
    const pot = e.apply({
      op: 'add',
      family: 'pot',
      at: near([0.3, 0.5], 0.4, 3),
      params: { size: 0.009 },
    }).id!;
    expect(e.apply({ op: 'slot', id: pot, parent: house, slot: 'sill-front' }).ok).toBe(true);
    expect(e.recipe.nodes.find((n) => n.id === house)!.kept).toBe(true);
  });

  it('snaps to cell centres only when asked', () => {
    const e = createEditor(empty());
    const at: [number, number] = [0.4125, 0.567]; // on the 0.0005 recipe grid
    const free = e.apply({ op: 'add', family: 'tower', at }).id!;
    expect(e.recipe.nodes.find((n) => n.id === free)!.at).toEqual(at);
    e.snap = true;
    const snapped = e.apply({ op: 'add', family: 'tower', at: [0.7, 0.3] }).id!;
    const n = e.recipe.nodes.find((x) => x.id === snapped)!;
    expect(n.at).not.toEqual([0.7, 0.3]);
    expect(cellAt(n.at!)).toBe(cellAt([0.7, 0.3]));
  });
});

describe('editor: refusals change nothing', () => {
  it('refuses overlaps, unknown nodes, unknown families and pipes added by hand', () => {
    const { e, house } = yard();
    const before = structuredClone(e.recipe);
    const at = e.recipe.nodes.find((n) => n.id === house)!.at!;
    const tries: [EditOp, string][] = [
      [{ op: 'add', family: 'tower', at }, 'overlap'],
      [{ op: 'move', id: 'nope', at: [0.1, 0.1] }, 'unknown-node'],
      [{ op: 'add', family: 'dragon', at: [0.1, 0.5] }, 'unknown-family'],
      [{ op: 'add', family: 'pipe', at: [0.1, 0.5] }, 'not-allowed'],
      [{ op: 'material', id: house, material: 'unobtainium' }, 'not-allowed'],
      [{ op: 'cue-move', index: 99, t: 1 }, 'not-allowed'],
    ];
    for (const [op, reason] of tries) {
      const r = e.apply(op);
      expect(r.ok, op.op).toBe(false);
      expect(r.reason, op.op).toBe(reason);
      expect(e.recipe).toEqual(before);
    }
    expect(e.canRedo).toBe(false);
  });

  it('refuses a fourth object in one cell', () => {
    const e = createEditor(empty());
    // Small pots on a fine lattice inside one cell: three stand, then the cell is full
    // (and no fourth pot gets in, whatever its spot).
    const c: [number, number] = [0.25, 0.5];
    const cell = cellAt(c);
    const placed: string[] = [];
    const reasons = new Set<string>();
    for (let i = -8; i <= 8; i++)
      for (let j = -8; j <= 8; j++) {
        const at: [number, number] = [c[0] + i * 0.002, c[1] + j * 0.004];
        if (cellAt(at) !== cell) continue;
        const r = e.apply({ op: 'add', family: 'pot', at, params: { size: 0.009 } });
        if (r.ok) placed.push(r.id!);
        else reasons.add(r.reason!);
      }
    expect(placed.length).toBe(3);
    expect(reasons.has('cell-full')).toBe(true);
    expect(placementProblems(e.recipe.nodes)).toEqual([]);
  });

  it('refuses to go over the triangle budget', () => {
    const e = createEditor(empty());
    let last: { ok: boolean; reason?: string } = { ok: true };
    for (let i = 0; i < 400 && last.ok; i++) {
      const lon = (i * 0.61803398875) % 1;
      const lat = 0.12 + ((i * 0.38196601125) % 1) * 0.76;
      const r = e.apply({ op: 'add', family: 'tower', at: [lon, lat], seed: i });
      if (!r.ok && r.reason !== 'budget') continue;
      last = r;
    }
    expect(last.reason).toBe('budget');
    expect(totalCost(e.recipe.nodes)).toBeLessThanOrEqual(TRIANGLE_BUDGET);
  });
});

describe('editor: slots and stacking', () => {
  it('puts a small object on a sill, refuses big ones and full slots', () => {
    const { e, house, crate } = yard();
    const tower = e.apply({ op: 'add', family: 'tower', at: [0.8, 0.5] }).id!;
    expect(e.apply({ op: 'slot', id: tower, parent: house, slot: 'sill-front' }).reason).toBe('not-small');
    expect(e.apply({ op: 'slot', id: crate, parent: house, slot: 'roof' }).reason).toBe('not-allowed');
    // A crate sticks out of a sill (K6d: sills take things up to footprint 0.016); a pot fits.
    expect(e.apply({ op: 'slot', id: crate, parent: house, slot: 'sill-front' }).reason).toBe('too-big');
    const pot = e.apply({
      op: 'add',
      family: 'pot',
      at: near([0.3, 0.5], 0.4, 3),
      params: { size: 0.009 },
    }).id!;
    expect(e.apply({ op: 'slot', id: pot, parent: house, slot: 'sill-front' }).ok).toBe(true);
    const n = e.recipe.nodes.find((x) => x.id === pot)!;
    expect(n.at).toBeUndefined();
    expect(e.apply({ op: 'scale', id: pot, scale: 2 }).reason).toBe('too-big');
    expect(misfitSlotChildren(e.recipe.nodes).size).toBe(0);
  });

  it('stacks crates at most four levels deep, and never into itself', () => {
    const e = createEditor(empty());
    const ids: string[] = [];
    // A crate stands on a lid only if its foot stays on it turned any way: a 0.022 crate on a
    // 0.032 one (without bands, which stick out 1 mm), and from there crates scaled to 0.68.
    for (let i = 0; i < 6; i++) {
      const r = e.apply({
        op: 'add',
        family: 'crate',
        at: [0.1 + i * 0.12, 0.5],
        params: { size: i === 0 ? 0.032 : 0.022, banded: false },
        scale: i < 2 ? 1 : 0.68,
      });
      ids.push(r.id!);
    }
    for (let i = 1; i < 5; i++)
      expect(e.apply({ op: 'slot', id: ids[i]!, parent: ids[i - 1]!, slot: 'top' }).ok, `level ${i}`).toBe(
        true,
      );
    expect(e.apply({ op: 'slot', id: ids[5]!, parent: ids[4]!, slot: 'top' }).reason).toBe('too-deep');
    expect(e.apply({ op: 'slot', id: ids[0]!, parent: ids[3]!, slot: 'top' }).reason).toBe('not-allowed');
    expect(validatePlanet(e.recipe).warnings).toEqual([]);
  });

  it('removing an object takes its slot children; undo brings all back', () => {
    const e = createEditor(empty());
    const a = e.apply({ op: 'add', family: 'crate', at: [0.2, 0.5], params: { size: 0.032 } }).id!;
    const b = e.apply({
      op: 'add',
      family: 'crate',
      at: [0.4, 0.5],
      params: { size: 0.022, banded: false },
    }).id!;
    const p = e.apply({ op: 'add', family: 'pot', at: [0.6, 0.5] }).id!;
    e.apply({ op: 'slot', id: b, parent: a, slot: 'top' });
    e.apply({ op: 'slot', id: p, parent: b, slot: 'top' });
    const full = structuredClone(e.recipe);
    const r = e.apply({ op: 'remove', id: a });
    expect(r.ok).toBe(true);
    expect(r.notes).toEqual(['2 more removed with it']);
    expect(e.recipe.nodes).toEqual([]);
    e.undo();
    expect(e.recipe).toEqual(full);
  });

  it('duplicate copies the whole stack with fresh ids to the nearest free spot', () => {
    const e = createEditor(empty());
    const a = e.apply({ op: 'add', family: 'crate', at: [0.2, 0.5], params: { size: 0.03 } }).id!;
    const p = e.apply({ op: 'add', family: 'pot', at: [0.6, 0.5] }).id!;
    e.apply({ op: 'slot', id: p, parent: a, slot: 'top' });
    const r = e.apply({ op: 'duplicate', id: a });
    expect(r.ok).toBe(true);
    const copy = e.recipe.nodes.find((n) => n.id === r.id)!;
    expect(copy.slots.top).toHaveLength(1);
    expect(copy.slots.top![0]).not.toBe(p);
    expect(e.recipe.nodes).toHaveLength(4);
    expect(placementProblems(e.recipe.nodes)).toEqual([]);
  });
});

describe('editor: pipes follow their ends', () => {
  function linked() {
    const e = createEditor(empty());
    const a = e.apply({ op: 'add', family: 'tower', at: [0.3, 0.5] }).id!;
    const b = e.apply({ op: 'add', family: 'tower', at: near([0.3, 0.5], 0.3, 0) }).id!;
    const pipe = e.apply({ op: 'link', a, b });
    expect(pipe.ok, pipe.reason).toBe(true);
    return { e, a, b, pipe: pipe.id! };
  }

  it('moves with a building and is removed (with a note) when stretched too far', () => {
    const { e, a, b, pipe } = linked();
    const bAt = e.recipe.nodes.find((n) => n.id === b)!.at!;
    expect(e.apply({ op: 'move', id: a, at: near(bAt, 0.32, Math.PI) }).ok).toBe(true);
    expect(e.recipe.nodes.some((n) => n.id === pipe)).toBe(true);
    const far = e.apply({ op: 'move', id: a, at: near(bAt, 1.2, Math.PI) });
    expect(far.ok).toBe(true);
    expect(far.notes).toEqual([`pipe ${pipe} removed: too long`]);
    expect(e.recipe.nodes.some((n) => n.id === pipe)).toBe(false);
  });

  it('goes when one of its buildings is removed, and refuses duplicates and self-links', () => {
    const { e, a, b, pipe } = linked();
    expect(e.apply({ op: 'link', a: b, b: a }).reason).toBe('not-allowed');
    expect(e.apply({ op: 'link', a, b: a }).reason).toBe('not-allowed');
    expect(e.apply({ op: 'remove', id: b }).ok).toBe(true);
    expect(e.recipe.nodes.map((n) => n.id)).toEqual([a]);
    expect(e.recipe.nodes.some((n) => n.id === pipe)).toBe(false);
  });

  it('refuses to put something on top of a pipe', () => {
    const { e, a, b } = linked();
    const pa = e.recipe.nodes.find((n) => n.id === a)!.at!;
    const pb = e.recipe.nodes.find((n) => n.id === b)!.at!;
    const mid: [number, number] = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2];
    const r = e.apply({ op: 'add', family: 'pot', at: mid });
    expect(r.ok).toBe(false);
    expect(placementProblems(e.recipe.nodes)).toEqual([]);
  });
});

describe('editor: the show', () => {
  it('adds, moves and removes cues; refuses actions a family does not have', () => {
    const { e, house } = yard();
    expect(e.apply({ op: 'cue-add', cue: { t: 2.03, node: house, do: 'puff' } }).ok).toBe(true);
    expect(e.recipe.show).toEqual([{ t: 2.05, node: house, do: 'puff' }]);
    expect(e.apply({ op: 'cue-add', cue: { t: 1, node: house, do: 'chime' } }).reason).toBe('not-allowed');
    expect(e.apply({ op: 'cue-add', cue: { t: 99, node: house, do: 'jump' } }).ok).toBe(true);
    expect(e.recipe.show.map((c) => c.t)).toEqual([2.05, LIMITS.showSeconds]);
    expect(e.apply({ op: 'cue-move', index: 1, t: 0.5 }).ok).toBe(true);
    expect(e.recipe.show[0]).toEqual({ t: 0.5, node: house, do: 'jump' });
    expect(e.apply({ op: 'cue-remove', index: 0 }).ok).toBe(true);
    expect(e.recipe.show).toHaveLength(1);
  });

  it('removing an object removes its cues', () => {
    const { e, house } = yard();
    e.apply({ op: 'cue-add', cue: { t: 1, node: house, do: 'jump' } });
    e.apply({ op: 'remove', id: house });
    expect(e.recipe.show).toEqual([]);
  });
});

describe('editor: rotation near the poles', () => {
  it('keeps the object where it is and its turn exact, at 89.9°', () => {
    const e = createEditor(empty());
    for (const lat of [0.0005, 0.9995]) {
      const id = e.apply({ op: 'add', family: 'tower', at: [0.5, lat] }).id!;
      for (const rot of [0.13, 0.5, 0.99, 1.27, -0.25]) {
        const r = e.apply({ op: 'rotate', id, rot });
        expect(r.ok, `lat ${lat} rot ${rot}`).toBe(true);
        const n = e.recipe.nodes.find((x) => x.id === id)!;
        expect(n.at).toEqual([0.5, lat]);
        expect(n.rot).toBeCloseTo((((rot % 1) + 1) % 1) % 1, 9);
      }
    }
  });
});

describe('editor: fuzz (2,000 random operations)', () => {
  it('always leaves a valid recipe within budget that breaks no placement rule', () => {
    const base = examplePlanet();
    const e = createEditor(base);
    const rand = makeRng(20261209);
    const rng = () => rand.next();
    const fams = ['house', 'tower', 'clock', 'lantern', 'tree', 'crate', 'pot'];
    const pick = <T>(xs: readonly T[]) => xs[Math.floor(rng() * xs.length)]!;
    const anyId = () => (e.recipe.nodes.length ? pick(e.recipe.nodes).id : 'n1');
    const at = (): [number, number] => [rng(), 0.02 + rng() * 0.96];
    let ok = 0;
    for (let i = 0; i < 2000; i++) {
      const kind = Math.floor(rng() * 14);
      const op: EditOp = [
        () => ({ op: 'add', family: pick(fams), at: at(), seed: i }) as EditOp,
        () => ({ op: 'move', id: anyId(), at: at() }) as EditOp,
        () => ({ op: 'rotate', id: anyId(), rot: rng() * 3 - 1 }) as EditOp,
        () => ({ op: 'scale', id: anyId(), scale: rng() * 3 }) as EditOp,
        () => ({ op: 'duplicate', id: anyId() }) as EditOp,
        () => ({ op: 'remove', id: anyId() }) as EditOp,
        () => ({ op: 'reroll', id: anyId(), seed: i }) as EditOp,
        () => ({ op: 'motion', id: anyId(), motion: [pick(['spin', 'bob', 'sway', 'x'])] }) as EditOp,
        () =>
          ({
            op: 'slot',
            id: anyId(),
            parent: anyId(),
            slot: pick(['top', 'sill-front', 'sill-back']),
          }) as EditOp,
        () => ({ op: 'unslot', id: anyId(), at: at() }) as EditOp,
        () => ({ op: 'link', a: anyId(), b: anyId(), seed: i }) as EditOp,
        () =>
          ({
            op: 'cue-add',
            cue: { t: rng() * 14, node: anyId(), do: pick(['jump', 'spin', 'puff']) },
          }) as EditOp,
        () => ({ op: 'cue-move', index: Math.floor(rng() * 8), t: rng() * 12 }) as EditOp,
        () =>
          rng() < 0.5
            ? ({ op: 'cue-remove', index: 0 } as EditOp)
            : ({ op: 'color', id: anyId(), slot: 'main', color: '#123456' } as EditOp),
      ][kind]!();
      const before = e.recipe;
      const r = e.apply(op);
      if (r.ok) ok++;
      else expect(e.recipe, `refused ${op.op} changed the recipe`).toBe(before);
      if (rng() < 0.05) e.undo();
      if (rng() < 0.02) e.redo();
      const v = validatePlanet(e.recipe);
      expect(v.warnings, `step ${i} ${op.op}`).toEqual([]);
      expect(totalCost(e.recipe.nodes)).toBeLessThanOrEqual(TRIANGLE_BUDGET);
      expect(placementProblems(e.recipe.nodes), `step ${i} ${op.op}`).toEqual([]);
    }
    // The fuzz must exercise real changes, not just refusals.
    expect(ok).toBeGreaterThan(500);
  }, 120_000);
});

describe('mix again keeps what was changed by hand', () => {
  it('kept nodes stay exactly as they were; new ids do not collide', () => {
    const start = examplePlanet();
    const e = createEditor(start);
    const free = e.recipe.nodes.find((n) => n.family === 'tree' || n.family === 'lantern')!;
    e.apply({ op: 'rotate', id: free.id, rot: 0.42 });
    const added = e.apply({ op: 'add', family: 'crate', at: [0.05, 0.3], seed: 9 });
    const keep = keptSubset(e.recipe.nodes);
    expect(keep.length).toBeGreaterThanOrEqual(2);
    for (const seed of [1, 2, 3, 99, 12345]) {
      const again = mixPlanet({ seed, mix: start.mix, palette: start.palette, keep }).recipe;
      for (const k of keep) expect(again.nodes.find((n) => n.id === k.id)).toEqual(k);
      const ids = again.nodes.map((n) => n.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(validatePlanet(again).warnings).toEqual([]);
      expect(placementProblems(again.nodes)).toEqual([]);
    }
    expect(added.ok).toBe(true);
  });
});

describe('mixer and cells', () => {
  it('1,000 random planets never put a fourth object in a cell (nothing dropped by the cap)', () => {
    for (let i = 0; i < 1000; i++) {
      const b = examplePlanet();
      const r = mixPlanet({ seed: (i * 2654435761) >>> 0, mix: b.mix, palette: b.palette }).recipe;
      expect(placementProblems(r.nodes), `seed ${r.seed}`).toEqual([]);
    }
  }, 120_000);
});

describe('editing is the same on every engine', () => {
  it('gives a fixed edit fingerprint (the lab e2e test checks the browser gives the same)', () => {
    expect(editFingerprint()).toMatchSnapshot();
  });
});
