/**
 * K13 slot table: what can stand on what, read from the families themselves, and the editor's
 * `put` (a new object straight into a slot).
 */
import { describe, expect, it } from 'vitest';
import { LIMITS } from '../src/core/index';
import { createEditor, familiesOn, placementProblems } from '../src/edit/index';
import { mixPlanet } from '../src/mixer/index';
import {
  availableFamilies,
  examplePlanet,
  familySpec,
  fitInSlot,
  fitsSlot,
  readParams,
  slotTable,
} from '../src/mixer/index';

const table = slotTable();
const base = examplePlanet();
const garden = mixPlanet({ seed: 7, mix: { ...base.mix, topic: 'tea-house' }, palette: base.palette }).recipe;

describe('the slot table', () => {
  it('has a line for every family that opens slots, and only for those', () => {
    const withSlots = availableFamilies().filter((f) => familySpec(f)!.slots);
    expect([...new Set(table.map((r) => r.family))]).toEqual(withSlots);
    expect(withSlots.length).toBeGreaterThan(3);
  });

  it('no slot is useless: something fits everywhere, and only small things', () => {
    for (const row of table) {
      expect(row.takes.length, `${row.family}/${row.slot}`).toBeGreaterThan(0);
      expect(row.capacity).toBeGreaterThan(0);
      for (const f of row.takes) expect(familySpec(f)!.small, f).toBe(true);
    }
  });

  it('what a person expects: a cup on a desk, a book on a shelf, no house on a chair', () => {
    const takes = (f: string) => new Set(table.filter((r) => r.family === f).flatMap((r) => r.takes));
    expect(takes('desk').has('mug')).toBe(true);
    expect(takes('shelf').has('book')).toBe(true);
    expect(takes('chair').has('house')).toBe(false);
  });

  it('a fit really fits, by the same rule the validator uses, and one seed gives one variant', () => {
    for (const f of ['desk', 'shelf', 'crate', 'house', 'chair']) {
      const spec = familySpec(f)!;
      for (const s of spec.slots!(readParams(spec, {})))
        for (const small of availableFamilies()) {
          const fit = fitInSlot(small, s, 9);
          expect(fit).toEqual(fitInSlot(small, s, 9));
          if (!fit) continue;
          const cs = familySpec(small)!;
          expect(fitsSlot(cs, readParams(cs, fit.params), fit.scale, s, 0, fit.rot)).toBe(true);
          expect(fit.scale).toBeGreaterThanOrEqual(LIMITS.scaleMin);
        }
    }
  });
});

describe('putting a new object into a slot', () => {
  const hosts = garden.nodes.filter((n) => n.at && familySpec(n.family!)?.slots);

  it('everything offered for an object can really be put on it, and breaks no rule', () => {
    expect(hosts.length).toBeGreaterThan(0);
    let tried = 0;
    for (const h of hosts.slice(0, 12))
      for (const f of familiesOn(garden.nodes, h.id)) {
        const e = createEditor(garden);
        const r = e.apply({ op: 'put', family: f, parent: h.id, seed: tried + 1 });
        expect(
          r.ok || r.reason === 'budget' || r.reason === 'limit',
          `${f} on ${h.family}: ${r.reason}`,
        ).toBe(true);
        if (r.ok) expect(placementProblems(e.recipe.nodes)).toEqual(placementProblems(garden.nodes));
        tried++;
      }
    expect(tried).toBeGreaterThan(5);
  });

  it('fills up, then says the slot is full; one undo takes the last one away', () => {
    const e = createEditor(base);
    let host: string | undefined;
    for (let k = 0; k < 60 && !host; k++)
      host = e.apply({ op: 'add', family: 'desk', at: [(k * 0.097) % 1, 0.08 + (k % 9) * 0.1], seed: 2 }).id;
    expect(host).toBeDefined();
    let n = 0;
    let last = e.apply({ op: 'put', family: 'mug', parent: host!, seed: 1 });
    while (last.ok && n < 50) {
      n++;
      last = e.apply({ op: 'put', family: 'mug', parent: host!, seed: n + 1 });
    }
    expect(n).toBeGreaterThan(0);
    expect(last.reason).toBe('slot-full');
    expect(familiesOn(e.recipe.nodes, host!)).toEqual([]);
    e.undo();
    expect(familiesOn(e.recipe.nodes, host!)).toContain('mug');
  });

  it('refuses what cannot be: a house, an unknown family, an object without slots', () => {
    const e = createEditor(garden);
    const id = hosts[0]!.id;
    expect(e.apply({ op: 'put', family: 'house', parent: id }).reason).toBe('not-small');
    expect(e.apply({ op: 'put', family: 'dragon', parent: id }).reason).toBe('unknown-family');
    expect(e.apply({ op: 'put', family: 'mug', parent: 'zzz' }).reason).toBe('unknown-node');
    const bare = garden.nodes.find((n) => n.at && !familySpec(n.family!)?.slots)!;
    expect(e.apply({ op: 'put', family: 'mug', parent: bare.id }).reason).toBe('not-allowed');
    expect(e.recipe).toEqual(createEditor(garden).recipe);
  });
});
