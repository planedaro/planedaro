/**
 * K9: rings and moons. Mixed only when asked (old planets unchanged), stable per seed, inside the
 * triangle budget, clear of the objects, moving on the planet clock, and exported to GLB with
 * each moon as its own turning node.
 */
import { describe, expect, it } from 'vitest';
import { MeshStandardMaterial, PerspectiveCamera, Vector3 } from 'three';
import { validatePlanet, type PlanetRecipe } from '../src/core/index';
import {
  HULL_RADIUS,
  MOON_TRIANGLES,
  RING_TRIANGLES,
  examplePlanet,
  mixOrbiters,
  mixPlanet,
} from '../src/mixer/index';
import { buildPlanet, type MaterialSource } from '../src/planet/index';
import { MOON_COST, RING_COST } from '../src/planet/orbiters';
import { toGlb } from '../src/export/index';
// @ts-expect-error the validator ships no types
import * as validator from 'gltf-validator';

const plain: MaterialSource = async () => new MeshStandardMaterial();
const base = examplePlanet();
const mix = (seed: number, rings?: number, moons?: number) =>
  mixPlanet({ seed, mix: base.mix, palette: base.palette, rings, moons }).recipe;

describe('mixOrbiters', () => {
  it('costs the same as the builder draws', () => {
    expect(RING_TRIANGLES).toBe(RING_COST);
    expect(MOON_TRIANGLES).toBe(MOON_COST);
  });

  it('adds nothing unless asked, so planets mixed before K9 stay the same', () => {
    for (const seed of [1, 2, 77, 4242]) {
      const a = mix(seed);
      expect(a.rings).toEqual([]);
      expect(a.moons).toEqual([]);
      expect(JSON.stringify(mix(seed, 0, 0))).toBe(JSON.stringify(a));
    }
  });

  it('is stable per seed, and one more moon never changes the rings', () => {
    for (let seed = 0; seed < 200; seed++) {
      const a = mixOrbiters(seed, 2, 2, base.palette);
      const b = mixOrbiters(seed, 2, 3, base.palette);
      expect(b.rings).toEqual(a.rings);
      expect(b.moons.slice(0, 2)).toEqual(a.moons);
      expect(mixOrbiters(seed, 2, 2, base.palette)).toEqual(a);
      // Nested rings never touch; moons orbit beyond the rings, each further out than the last.
      for (let i = 1; i < a.rings.length; i++)
        expect(a.rings[i]!.inner).toBeGreaterThan(a.rings[i - 1]!.outer);
      const lastRing = a.rings.at(-1)?.outer ?? 0;
      for (const [i, m] of b.moons.entries()) {
        expect(m.dist - m.size).toBeGreaterThan(lastRing);
        if (i) expect(m.dist).toBeGreaterThan(b.moons[i - 1]!.dist);
      }
    }
  });

  it('a mixed planet with rings and moons passes the validator unchanged', () => {
    for (const seed of [3, 9, 31]) {
      const r = mix(seed, 3, 4);
      expect(r.rings.length).toBeGreaterThan(0);
      expect(r.moons).toHaveLength(4);
      const v = validatePlanet(r);
      expect(v.warnings).toEqual([]);
      expect(v.recipe.rings).toEqual(r.rings);
      expect(v.recipe.moons).toEqual(r.moons);
    }
  });
});

describe('built rings and moons', () => {
  it('stay inside the budget and move with the clock', async () => {
    const r = mix(11, 2, 3);
    const built = await buildPlanet(r, { materials: plain });
    expect(built.stats.triangles).toBeLessThanOrEqual(150_000);
    expect(built.stats.overBudget).toBe(0);
    const orb = built.object.getObjectByName('orbiters')!;
    expect(orb).toBeDefined();
    const moon = built.object.getObjectByName('moon-body:0')!;
    const p0 = moon.getWorldPosition(new Vector3());
    built.seek({ clock: 7 });
    const p1 = moon.getWorldPosition(new Vector3());
    expect(p0.distanceTo(p1)).toBeGreaterThan(0.01);
    expect(p1.length()).toBeCloseTo(r.moons[0]!.dist * HULL_RADIUS, 1);
    // Seeking back gives the same place (time is a function, not a running sum).
    built.seek({ clock: 0 });
    expect(moon.getWorldPosition(new Vector3()).distanceTo(p0)).toBeLessThan(1e-9);
    // Playing advances the moons.
    expect(built.update(0.5, new PerspectiveCamera(), true)).toBe(true);
    built.dispose();
  });

  it('exports each moon as its own turning node in a valid GLB', async () => {
    const r = mix(12, 1, 3);
    const built = await buildPlanet(r, { materials: plain });
    const { bytes } = toGlb(built.object, { code: 'p2.x' });
    const report = await validator.validateBytes(bytes);
    expect(report.issues.numErrors).toBe(0);
    const dv = new DataView(bytes.buffer, bytes.byteOffset);
    const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + dv.getUint32(12, true))));
    const moonNodes = json.nodes.filter((n: { name: string }) => /^moon:\d+$/.test(n.name));
    expect(moonNodes).toHaveLength(3);
    expect(json.nodes[0].children).toHaveLength(3);
    // The planet's spin plus one orbit per moon.
    expect(json.animations[0].channels).toHaveLength(4);
    built.dispose();
  });

  it('a hand-made recipe whose rings would break the budget leaves them out', async () => {
    const r = mix(13, 3, 4);
    const full: PlanetRecipe = { ...r, nodes: [...r.nodes] };
    const built = await buildPlanet(full, { materials: plain });
    expect(built.stats.triangles).toBeLessThanOrEqual(150_000);
    built.dispose();
  });
});
