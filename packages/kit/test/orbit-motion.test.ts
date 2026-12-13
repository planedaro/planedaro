/**
 * K9: the 'orbit' motion (in the catalogue since K1, unplayed until now). The object circles its
 * own spot at a fixed radius, from the clock (seek-safe), and its footprint grows by that radius
 * so the editor never lets it swing into a neighbour.
 */
import { describe, expect, it } from 'vitest';
import { MeshStandardMaterial, Vector3 } from 'three';
import { ORBIT_MOTION, type PlanetRecipe } from '../src/core/index';
import { examplePlanet } from '../src/mixer/index';
import { footprintOf } from '../src/edit/index';
import { buildPlanet, type MaterialSource } from '../src/planet/index';
import { PLAYED_MOTIONS, addMotion, restPose } from '../src/planet/motion';

const plain: MaterialSource = async () => new MeshStandardMaterial();

describe("'orbit' motion", () => {
  it('is played, and offsets a pose by exactly its radius', () => {
    expect(PLAYED_MOTIONS).toContain('orbit');
    for (const t of [0, 1.3, 3.5, 7, 100]) {
      const p = addMotion(['orbit'], t, 0.25, false, restPose());
      expect(Math.hypot(p.sideX, p.sideZ)).toBeCloseTo(ORBIT_MOTION.radius, 12);
      expect(p.lift).toBe(0);
    }
    // One round in ORBIT_MOTION.seconds.
    const a = addMotion(['orbit'], 2, 0, false, restPose());
    const b = addMotion(['orbit'], 2 + ORBIT_MOTION.seconds, 0, false, restPose());
    expect(b.sideX).toBeCloseTo(a.sideX, 12);
    expect(b.sideZ).toBeCloseTo(a.sideZ, 12);
  });

  it('moves a built object around its spot, the same at a moment however it was reached', async () => {
    const base = examplePlanet();
    const target = base.nodes.find((n) => n.at && n.family && !n.link)!;
    const recipe: PlanetRecipe = {
      ...base,
      nodes: base.nodes.map((n) => (n.id === target.id ? { ...n, motion: ['orbit'] } : n)),
    };
    const a = await buildPlanet(recipe, {
      materials: plain,
      objectTexture: 16,
      hullTexture: 32,
      hullSegments: 16,
    });
    const b = await buildPlanet(recipe, {
      materials: plain,
      objectTexture: 16,
      hullTexture: 32,
      hullSegments: 16,
    });
    expect(a.animated).toBe(true);
    const spots: Vector3[] = [];
    for (const t of [0, 1.75, 3.5, 5.25]) {
      a.seek({ clock: t });
      spots.push(a.locate(target.id)!.clone());
    }
    const centre = spots.reduce((s, p) => s.add(p), new Vector3()).multiplyScalar(1 / spots.length);
    const r = ORBIT_MOTION.radius * target.scale;
    for (const p of spots) expect(p.distanceTo(centre)).toBeCloseTo(r, 4);
    // Seek straight to 5.25 on a fresh planet: the same place.
    b.seek({ clock: 5.25 });
    expect(b.locate(target.id)!.distanceTo(spots[3]!)).toBeLessThan(1e-9);
    a.dispose();
    b.dispose();
  });

  it('widens the footprint by its radius, at the node scale', () => {
    const n = examplePlanet().nodes.find((x) => x.at && x.family && !x.link)!;
    const still = footprintOf({ ...n, motion: [] });
    expect(footprintOf({ ...n, motion: ['orbit'] })).toBeCloseTo(still + ORBIT_MOTION.radius * n.scale, 12);
  });
});
