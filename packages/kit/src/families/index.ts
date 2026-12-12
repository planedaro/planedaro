/**
 * Family builders by id. Each pairs with a parameter schema in `mixer/families.ts`.
 */
import type { FamilyBuilder } from './parts';
import { buildHouse } from './house';
import { buildTower } from './tower';
import { buildPipe } from './pipe';
import { buildClock } from './clock';
import { buildLantern } from './lantern';
import { buildTree } from './tree';
import { buildCrate } from './crate';
import { buildPot } from './pot';

export * from './parts';
export * from './form';
export { buildHouse, buildTower, buildPipe, buildClock, buildLantern, buildTree, buildCrate, buildPot };

const BUILDERS = new Map<string, FamilyBuilder>([
  ['house', buildHouse],
  ['tower', buildTower],
  ['pipe', buildPipe],
  ['clock', buildClock],
  ['lantern', buildLantern],
  ['tree', buildTree],
  ['crate', buildCrate],
  ['pot', buildPot],
]);

export function familyBuilder(id: string): FamilyBuilder | undefined {
  return BUILDERS.get(id);
}

/** Adds or replaces a builder (pair it with `registerFamilySpec` and `register({ families })`). */
export function registerFamilyBuilder(id: string, build: FamilyBuilder): void {
  BUILDERS.set(id, build);
}
