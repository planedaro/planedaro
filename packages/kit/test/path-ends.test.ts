import { describe, expect, it } from 'vitest';
import { toVec, type PlanetNode, type PlanetPath } from '../src/core';
import { createEditor, footprintOf } from '../src/edit';
import { HULL_RADIUS, angle, examplePlanet, resolvePath } from '../src/mixer';

// A road tied to a house starts at the edge of the house. When the line was drawn from the middle
// of the house, its first points lie under it: the road used to start there, inside the building.

const LAT = 0.5;
/** A house on an empty planet, and its edge (radians) where a tied road starts. */
function houseAt(lon: number): { nodes: PlanetNode[]; id: string; edge: number } {
  const e = createEditor({ ...examplePlanet(), nodes: [] });
  const r = e.apply({ op: 'add', family: 'house', at: [lon, LAT], seed: 3 });
  expect(r.ok).toBe(true);
  const nodes = e.recipe.nodes;
  return { nodes, id: r.id!, edge: (footprintOf(nodes[0]!) * 0.85) / HULL_RADIUS };
}
/** Points along the equator from `from` radians to `to`, `step` apart, counted from `lon`. */
const along = (lon: number, from: number, to: number, step: number): [number, number][] => {
  const out: [number, number][] = [];
  for (let a = from; a <= to; a += step) out.push([lon + a / (2 * Math.PI), LAT]);
  return out;
};
const road = (pts: [number, number][], ends: PlanetPath['ends']): PlanetPath =>
  ({ id: 'w1', kind: 'road', width: 0.03, pts, ends }) as PlanetPath;

describe('the tied end of a path', () => {
  const { nodes, id, edge } = houseAt(0.5);
  const middle = toVec(nodes[0]!.at![0], nodes[0]!.at![1]);

  for (const [name, from] of [
    ['the middle of the house', 0],
    ['the far side of the house', -0.8 * edge],
    ['the edge of the house', edge],
    ['outside the house', 2 * edge],
  ] as const)
    it(`starts at the edge when the line was drawn from ${name}`, () => {
      const pts = along(nodes[0]!.at![0], from, edge + 0.3, edge / 3);
      const start = resolvePath(nodes, road(pts, [id, null]));
      expect(angle(middle, start[0]!)).toBeCloseTo(edge, 6);
      // From there it only leads away, without a sliver at the seam.
      for (let i = 1; i < start.length; i++) {
        expect(angle(middle, start[i]!)).toBeGreaterThan(angle(middle, start[i - 1]!) + 0.001);
      }
      // The other end works the same way.
      const end = resolvePath(nodes, road([...pts].reverse(), [null, id]));
      expect(angle(middle, end.at(-1)!)).toBeCloseTo(edge, 6);
      expect(end).toHaveLength(start.length);
    });

  it('a path that lies wholly under its object keeps its points', () => {
    const pts = along(nodes[0]!.at![0], 0, 0.7 * edge, edge / 3);
    expect(resolvePath(nodes, road(pts, [id, null]))).toHaveLength(pts.length);
  });
});
