/**
 * Family trees (0.4). The promises: links join a child to its real parents (by number, or by a name
 * that only one planet has), never in a circle; the tree layout puts generations on rings, leaves
 * every planet its room and turns as one; other galaxies keep their recipe and code.
 */
import { describe, expect, it } from 'vitest';
import { Color, PerspectiveCamera, Vector3 } from 'three';
import {
  birth,
  decodeGalaxy,
  encodeGalaxy,
  familyLinks,
  galaxyCatalog,
  galaxyJson,
  mixFamily,
  mixGalaxy,
  orbitPosition,
  validateGalaxy,
  type FamilyLink,
  type PlanetRecipe,
} from '../src/core/index';
import { galaxyCardSvg } from '../src/card/index';
import { en } from '../src/locales/index';
import { crossPlanets, dailyPlanet, shiftDay } from '../src/mixer/index';
import { bloodline, makeFamilyLines } from '../src/galaxy/family-lines';

const now = new Date(2026, 11, 30, 10, 0);
const founder = (i: number, name = `F${i}`): PlanetRecipe => ({
  ...dailyPlanet(shiftDay('2026-01-01', i)),
  name,
});
const cross = (a: PlanetRecipe, b: PlanetRecipe, seed: number, name: string): PlanetRecipe =>
  birth(crossPlanets(a, b, { seed, name }).recipe, now);

/** Two families: a, b → c; c, d → e, f; and g, h → i. Plus one planet without family. */
function town(): PlanetRecipe[] {
  const [a, b, d, g, h, lone] = [0, 1, 2, 3, 4, 5].map((i) => founder(i)) as [
    PlanetRecipe,
    PlanetRecipe,
    PlanetRecipe,
    PlanetRecipe,
    PlanetRecipe,
    PlanetRecipe,
  ];
  const c = cross(a, b, 1, 'C');
  return [cross(c, d, 2, 'E'), a, lone, c, b, cross(c, d, 3, 'F'), d, g, cross(g, h, 4, 'I'), h];
}
const pairs = (l: FamilyLink[]) => l.map((x) => `${x.child}<${x.parent}`).sort();

describe('familyLinks', () => {
  it('finds both parents of every crossed planet, in any order', () => {
    expect(pairs(familyLinks(town()))).toEqual(
      ['0<3', '0<6', '3<1', '3<4', '5<3', '5<6', '8<7', '8<9'].sort(),
    );
  });

  it('a renamed parent is still found, a namesake is not taken for it', () => {
    const [a, b] = [founder(0), founder(1)];
    const c = cross(a, b, 1, 'C');
    expect(pairs(familyLinks([{ ...a, name: 'New name' }, b, c]))).toEqual(['2<0', '2<1']);
    // Another planet that happens to have the parent's name:
    expect(pairs(familyLinks([founder(9, 'F0'), b, c]))).toEqual(['2<1']);
  });

  it('planets crossed before 0.4 are linked by name, when the name is clear', () => {
    const [a, b] = [founder(0), founder(1)];
    const { parentIds: _i, ...old } = cross(a, b, 1, 'C');
    expect(pairs(familyLinks([a, b, old]))).toEqual(['2<0', '2<1']);
    expect(pairs(familyLinks([a, founder(7, 'F0'), b, old]))).toEqual(['3<2']);
  });

  it('names never make a circle or a planet its own parent', () => {
    const [a, b] = [founder(0, 'A'), founder(1, 'B')];
    const x = { ...a, parents: ['A', 'B'] as [string, string] };
    const y = { ...b, parents: ['A', 'B'] as [string, string] };
    expect(pairs(familyLinks([x, y]))).toEqual(['0<1']);
  });

  it('a bloodline is ancestors and descendants, not partners or siblings', () => {
    const links = familyLinks(town());
    expect(bloodline(links, 3)).toEqual(new Set([0, 1, 3, 4, 5]));
    expect(bloodline(links, 0)).toEqual(new Set([0, 1, 3, 4, 6]));
    expect([...bloodline(links, 2)]).toEqual([2]);
  });
});

describe('mixFamily', () => {
  const tree = mixFamily({ seed: 7, planets: town(), name: 'Family' });
  const r = tree.orbits.map((o) => o.r);

  it('older generations circle inside, a partner beside its partner, the rest outside', () => {
    expect(new Set([r[1], r[4], r[7], r[9]]).size).toBe(1); // a, b, g, h
    expect(r[3]).toBe(r[6]); // c and its partner d
    expect(r[0]).toBe(r[5]);
    expect(r[1]!).toBeLessThan(r[3]!);
    expect(r[3]!).toBeLessThan(r[0]!);
    expect(r[2]!).toBeGreaterThan(r[0]!);
  });

  it('is a valid galaxy that survives its share code', async () => {
    expect(validateGalaxy(tree)).toEqual({ galaxy: tree, warnings: [] });
    const back = await decodeGalaxy(await encodeGalaxy(tree));
    expect(back!.galaxy).toEqual(tree);
  });

  it('planets keep their distance and the tree its shape as it turns, for big shelves too', () => {
    const many = [...town()];
    let k = 10;
    // A deep, wide family: everyone has a child with the next one, three times over.
    for (let round = 0; round < 3; round++) {
      const size = many.length;
      for (let i = 0; i + 1 < size && many.length < 60; i += 2)
        many.push(cross(many[i]!, many[i + 1]!, k, `K${k++}`));
    }
    for (const g of [
      tree,
      mixFamily({ seed: 3, planets: many }),
      mixFamily({ seed: 1, planets: many.slice(0, 1) }),
    ]) {
      const at = (t: number) => g.orbits.map((o) => orbitPosition(g, o, t));
      const gap = (p: number[][], i: number, j: number) =>
        Math.hypot(p[i]![0]! - p[j]![0]!, p[i]![1]! - p[j]![1]!, p[i]![2]! - p[j]![2]!);
      const [p0, p1] = [at(0), at(200)];
      for (let i = 0; i < g.orbits.length; i++)
        for (let j = 0; j < i; j++) {
          expect(gap(p0, i, j)).toBeGreaterThan(1.1);
          expect(gap(p1, i, j)).toBeCloseTo(gap(p0, i, j), 3);
        }
    }
  });

  it('a galaxy without the tree has no new field, and the tree a number of its own', () => {
    const plain = mixGalaxy({ seed: 7, planets: town() });
    expect('family' in plain).toBe(false);
    expect('family' in (JSON.parse(galaxyJson(plain)) as object)).toBe(false);
    expect(galaxyCatalog({ ...plain, family: true })).not.toBe(galaxyCatalog(plain));
  });

  it('the galaxy card draws the lines of a tree only', () => {
    const svg = galaxyCardSvg(tree, { locale: en });
    const group = /<g[^>]*data-family[^>]*>(.*?)<\/g>/.exec(svg)?.[1] ?? '';
    expect(group.match(/<path/g)).toHaveLength(8);
    const { family: _f, ...plain } = tree;
    expect(galaxyCardSvg(plain, { locale: en })).not.toContain('data-family');
  });
});

describe('makeFamilyLines', () => {
  it('is one mesh whose arcs start at the parent and end at the child, dim outside the family', () => {
    const planets = town();
    const links = familyLinks(planets);
    const at = planets.map((_, i) => new Vector3(i * 2, 0, (i % 3) * 4));
    const lines = makeFamilyLines(
      links,
      planets.map(() => new Color('#ffffff')),
    );
    const camera = new PerspectiveCamera();
    camera.position.set(3, 20, 40);
    lines.update((i) => at[i]!, camera, 0, -1);
    const pos = lines.object.geometry.getAttribute('position');
    const per = pos.count / links.length;
    const middle = (i: number) =>
      new Vector3().fromBufferAttribute(pos, i).lerp(new Vector3().fromBufferAttribute(pos, i + 1), 0.5);
    links.forEach((l, k) => {
      expect(middle(k * per).distanceTo(at[l.parent]!)).toBeLessThan(1e-4);
      expect(middle((k + 1) * per - 2).distanceTo(at[l.child]!)).toBeLessThan(1e-4);
    });
    const light = (k: number) => {
      const c = lines.object.geometry.getAttribute('color');
      let sum = 0;
      for (let i = k * per; i < (k + 1) * per; i++) sum += c.getX(i);
      return sum / per;
    };
    const mine = links.findIndex((l) => l.child === 8);
    const other = links.findIndex((l) => l.child === 3);
    lines.update((i) => at[i]!, camera, 0, 8);
    expect(light(mine)).toBeGreaterThan(light(other) * 4);
    lines.dispose();
  });
});
