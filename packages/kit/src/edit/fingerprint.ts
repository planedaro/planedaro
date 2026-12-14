import { hash32, makeRng } from '../core/rng';
import { examplePlanet } from '../mixer/mix';
import { createEditor, type EditOp } from './editor';

/**
 * A short code that changes if editing gives a different recipe on this engine: 400 seeded
 * operations (add, move, snap, duplicate, reroll, slot, link, ...) on the sample planet.
 * Like `fingerprint()` in the mixer, every browser and Node must give the same code: an edited
 * planet shared by link must open the same everywhere.
 */
export function editFingerprint(): string {
  const rng = makeRng(41);
  const e = createEditor(examplePlanet());
  const fams = ['house', 'tower', 'clock', 'lantern', 'tree', 'crate', 'pot'];
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(rng.next() * xs.length)]!;
  const id = () => (e.recipe.nodes.length ? pick(e.recipe.nodes).id : 'n1');
  const at = (): [number, number] => [rng.next(), 0.02 + rng.next() * 0.96];
  const trail: string[] = [];
  for (let i = 0; i < 400; i++) {
    if (i % 50 === 0) e.snap = !e.snap;
    const ops: (() => EditOp)[] = [
      () => ({ op: 'add', family: pick(fams), at: at(), seed: i }),
      () => ({ op: 'move', id: id(), at: at() }),
      () => ({ op: 'rotate', id: id(), rot: rng.next() }),
      () => ({ op: 'scale', id: id(), scale: 0.5 + rng.next() * 1.5 }),
      () => ({ op: 'duplicate', id: id() }),
      () => ({ op: 'remove', id: id() }),
      () => ({ op: 'reroll', id: id(), seed: i }),
      () => ({ op: 'slot', id: id(), parent: id(), slot: pick(['top', 'sill-front', 'sill-back']) }),
      () => ({ op: 'unslot', id: id(), at: at() }),
      () => ({ op: 'link', a: id(), b: id(), seed: i }),
      () => ({ op: 'cue-add', cue: { t: rng.next() * 12, node: id(), do: pick(['jump', 'spin', 'flash']) } }),
    ];
    const r = e.apply(pick(ops)());
    trail.push(r.ok ? (r.id ?? '+') : (r.reason ?? '-'));
  }
  return `${hash32(JSON.stringify(e.recipe)).toString(36)}-${hash32(trail.join(',')).toString(36)}`;
}
