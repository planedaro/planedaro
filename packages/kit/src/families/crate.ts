/**
 * Crate: a wooden box with brass corner bands and rivets. Small: it sits in slots, and its top
 * is a slot of its own, so crates stack. Local space: y up, front +z.
 */
import { Group, Vector3 } from 'three';
import { box, mark, type FamilyBuilder } from './parts';

/** Builds one crate from its checked params and colours (a family builder). */
export const buildCrate: FamilyBuilder = (p, c) => {
  const g = new Group();
  const s = p.size as number;
  const h = s * (p.tall as number);
  const { wood, trim } = c.mats;
  // The underside rests on the ground or on another crate: nobody sees it.
  g.add(box(wood, s, h, s, 0, h / 2, 0, 0.0015, ['ny']));
  const rivets: Vector3[] = [];
  if (p.banded) {
    // Brass bands round the top and bottom edges, with a rivet at each corner.
    for (const y of [0.0025, h - 0.0025]) {
      g.add(box(trim, s + 0.002, 0.004, s + 0.002, 0, y, 0, 0, y < h / 2 ? ['ny'] : []));
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) rivets.push(new Vector3((sx * s) / 2.6, y, (sz * (s + 0.002)) / 2));
    }
  } else {
    // Plank lines on the front and back.
    for (const sz of [-1, 1])
      g.add(box(trim, s * 0.9, 0.0018, 0.0012, 0, h / 2, (sz * s) / 2 + sz * 0.0006, 0));
  }
  mark(g, 'rivet', rivets);
  return g;
};
