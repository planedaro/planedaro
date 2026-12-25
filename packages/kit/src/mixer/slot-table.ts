/**
 * The slot table (K13): what can stand on what. Every family says which slots it opens and how big
 * its own foot, reach and height are; this file reads those numbers into one table, so nobody has
 * to keep a second list by hand. A content pack's families are in it as soon as the pack is loaded.
 */
import { makeRng, subSeed } from '../core/rng';
import { LIMITS } from '../core/recipe';
import {
  availableFamilies,
  familySpec,
  fitsSlot,
  readParams,
  rollParams,
  type FamilySpec,
  type Params,
  type SlotSpec,
} from './families';

/** Sizes tried when looking for one that fits, the natural one first. */
const SCALES = [1, 0.9, 0.8, 0.7, 0.6, LIMITS.scaleMin] as const;
/** Turns tried: as it is, then turned along a narrow seat. */
const TURNS = [0, 0.25] as const;
/** Variants of an object tried per size. */
const ROLLS = 12;

/** An object variant that fits a slot. */
export interface SlotFit {
  params: Record<string, number | string | boolean>;
  scale: number;
  rot: number;
}

/**
 * A variant of `family` that fits `slot`: the largest size first, its parameters rolled from
 * `seed`. Null when it never sits in a slot or none of the variants fits. The same seed gives the
 * same variant.
 */
export function fitInSlot(family: string, slot: SlotSpec, seed = 1): SlotFit | null {
  const spec = familySpec(family);
  if (!spec?.small || spec.span) return null;
  for (const scale of SCALES)
    for (let i = 0; i < ROLLS; i++) {
      const params = rollParams(spec, makeRng(subSeed(seed, `slot:${i}`)));
      const p = readParams(spec, params);
      for (const rot of TURNS) if (fitsSlot(spec, p, scale, slot, 0, rot)) return { params, scale, rot };
    }
  return null;
}

/** The families that fit a slot, in catalogue order. */
export function familiesForSlot(slot: SlotSpec): string[] {
  return availableFamilies().filter((f) => fitInSlot(f, slot) !== null);
}

/** One line of the slot table: a slot of a family and what can stand in it. */
export interface SlotRow {
  /** The object that carries. */
  family: string;
  slot: string;
  /** The most objects the slot takes, over the variants of the family. */
  capacity: number;
  /** Families that fit in the slot of at least one variant. */
  takes: string[];
}

/** Every variant worth looking at: each value of each choice and flag, ends and middle of numbers. */
function variants(spec: FamilySpec): Params[] {
  const out: Params[] = [];
  for (let i = 0; i < 24; i++) out.push(readParams(spec, rollParams(spec, makeRng(subSeed(i, spec.id)))));
  for (const p of spec.params) {
    const values = p.kind === 'choice' ? [...p.options] : p.kind === 'bool' ? [false, true] : [p.min, p.max];
    for (const v of values) for (const base of out.slice(0, 4)) out.push({ ...base, [p.key]: v });
  }
  return out;
}

/** The whole table, by family and slot name. Worked out on each call: keep the result. */
export function slotTable(): SlotRow[] {
  const rows: SlotRow[] = [];
  for (const family of availableFamilies()) {
    const spec = familySpec(family)!;
    if (!spec.slots) continue;
    const byName = new Map<string, { capacity: number; takes: Set<string>; seen: Set<string> }>();
    for (const p of variants(spec))
      for (const s of spec.slots(p)) {
        let row = byName.get(s.name);
        if (!row) byName.set(s.name, (row = { capacity: 0, takes: new Set(), seen: new Set() }));
        row.capacity = Math.max(row.capacity, s.capacity);
        const shape = JSON.stringify([s.maxFootprint, s.seat, s.seatSide, s.maxHeight, s.rail]);
        if (row.seen.has(shape)) continue;
        row.seen.add(shape);
        for (const f of familiesForSlot(s)) row.takes.add(f);
      }
    for (const [slot, r] of byName)
      rows.push({
        family,
        slot,
        capacity: r.capacity,
        takes: availableFamilies().filter((f) => r.takes.has(f)),
      });
  }
  return rows;
}
