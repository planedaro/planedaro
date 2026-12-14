/**
 * Street lantern: a brass post on a stone foot with one to three glowing cages (round or
 * square). Local space: y up.
 */
import { Group, Mesh, Vector3 } from 'three';
import { tube } from '../shapes/index';
import { box, cyl, mark, pyramid, spun, type FamilyBuilder, type FamilyContext } from './parts';

function cage(c: FamilyContext, square: boolean, x: number, y: number, z: number): Group {
  const g = new Group();
  const { trim } = c.mats;
  if (square) {
    g.add(box(c.glass, 0.012, 0.016, 0.012, 0, 0, 0, 0.001));
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) g.add(box(trim, 0.0024, 0.018, 0.0024, sx * 0.0068, 0, sz * 0.0068, 0.0006));
    const cap = pyramid(trim, 0.018, 0.018, 0.012);
    cap.position.y = 0.009;
    g.add(cap);
    g.add(box(trim, 0.014, 0.003, 0.014, 0, -0.0095, 0, 0.0008));
  } else {
    // Top and bottom of the glass are inside the cap and the base ring.
    g.add(
      cyl(c.glass, {
        radiusTop: 0.0065,
        radiusBottom: 0.0055,
        height: 0.015,
        radial: 10,
        bevel: 0.001,
        openTop: true,
        openBottom: true,
      }),
    );
    const cap = spun(trim, [0, 0.012, 0.011, 0.002, 0.008, 0], 10);
    cap.position.y = 0.0075;
    g.add(cap);
    g.add(cyl(trim, { radiusTop: 0.006, height: 0.003, radial: 10, bevel: 0.0008 }, 0, -0.009, 0));
  }
  g.position.set(x, y, z);
  return g;
}

/** Builds one lantern from its checked params and colours (a family builder). */
export const buildLantern: FamilyBuilder = (p, c) => {
  const g = new Group();
  const h = p.height as number;
  const arms = p.arms as number;
  const square = p.cage === 'square';
  const { trim, stone } = c.mats;
  g.add(
    cyl(stone, { radiusTop: 0.013, height: 0.012, radial: 10, bevel: 0.002, openBottom: true }, 0, 0.006, 0),
  );
  g.add(cyl(trim, { radiusTop: 0.008, height: 0.012, radial: 10, openBottom: true }, 0, 0.017, 0));
  g.add(
    cyl(
      trim,
      { radiusTop: 0.0032, radiusBottom: 0.0045, height: h, radial: 10, bevel: 0.001, openBottom: true },
      0,
      h / 2,
      0,
    ),
  );
  const lights: Vector3[] = [];
  if (arms === 0) {
    g.add(cage(c, square, 0, h + 0.009, 0));
    lights.push(new Vector3(0, h + 0.009, 0));
  } else {
    const sides = arms === 1 ? [1] : [-1, 1];
    for (const s of sides) {
      const arm = new Mesh(
        // Starts at the post's surface, not its axis.
        tube([s * 0.0035, h - 0.012, 0, s * 0.012, h + 0.004, 0, s * 0.026, h + 0.002, 0], {
          radius: 0.0018,
          radialSegments: 6,
        }),
        trim,
      );
      g.add(arm);
      g.add(cage(c, square, s * 0.026, h - 0.014, 0));
      lights.push(new Vector3(s * 0.026, h - 0.014, 0));
    }
    g.add(cyl(trim, { radiusTop: 0.003, height: 0.014, radial: 8 }, 0, h + 0.008, 0));
  }
  mark(g, 'light', lights);
  return g;
};
