/**
 * Hero families: big landmarks that a topic puts at the centre of its town (K6d). Telescope
 * (observatory), forge with anvil (smithy), gramophone (music). Each has a `size` so a topic
 * can make it tower over the houses. Local space: y up, front +z.
 */
import { Group, Mesh, TorusGeometry, Vector3 } from 'three';
import { boxUV, extrudeOutline, tube } from '../shapes/index';
import {
  box,
  circle,
  cyl,
  mark,
  moving,
  pyramid,
  radialOf,
  rivetStep,
  spun,
  type FamilyBuilder,
  type FamilyContext,
} from './parts';

/** Telescope measures shared by the builder and the footprint in mixer/families.ts. */
export const TELESCOPE = { pier: 0.055, fork: 0.024, refractor: 0.17, reflector: 0.12 } as const;

/** Builds one telescope from its checked params and colours (a family builder). */
export const buildTelescope: FamilyBuilder = (p, c) => {
  const g = new Group();
  const k = p.size as number;
  const tilt = p.tilt as number;
  const reflector = p.kind === 'reflector';
  const { stone, metal, trim, wood } = c.mats;
  const seg = radialOf(c, 20);
  const pier = TELESCOPE.pier * k;
  g.add(
    cyl(
      stone,
      {
        radiusTop: 0.026 * k,
        radiusBottom: 0.03 * k,
        height: 0.008 * k,
        radial: radialOf(c, 8),
        bevel: 0.002,
        openBottom: true,
      },
      0,
      0.004 * k,
      0,
    ),
  );
  g.add(
    cyl(
      stone,
      {
        radiusTop: 0.012 * k,
        radiusBottom: 0.016 * k,
        height: pier,
        radial: radialOf(c, 8),
        bevel: 0.002,
        openBottom: true,
      },
      0,
      0.008 * k + pier / 2,
      0,
    ),
  );
  const top = 0.008 * k + pier;
  // Turntable and fork.
  g.add(
    cyl(trim, { radiusTop: 0.017 * k, height: 0.005 * k, radial: seg, bevel: 0.001 }, 0, top + 0.0025 * k, 0),
  );
  const tubeR = (reflector ? 0.017 : 0.0095) * k;
  const fork = TELESCOPE.fork * k;
  for (const x of [-1, 1])
    g.add(
      box(metal, 0.004 * k, fork, 0.012 * k, x * (tubeR + 0.003 * k), top + 0.005 * k + fork / 2, 0, 0.001),
    );
  const pivot = new Vector3(0, top + 0.005 * k + fork - 0.004 * k, 0);
  const scope = new Group();
  const len = (reflector ? TELESCOPE.reflector : TELESCOPE.refractor) * k;
  // The tube lies along +z (front) before it is tilted up.
  const body = cyl(
    metal,
    { radiusTop: tubeR, height: len, radial: seg, bevel: 0.0015, openTop: reflector },
    0,
    0,
    len * 0.08,
    true,
  );
  body.rotation.x = Math.PI / 2;
  scope.add(body);
  const rivets: Vector3[] = [];
  for (const t of [-0.3, 0.05, 0.4]) {
    // Open rings: closed ends would sit inside the tube, never seen.
    const band = cyl(
      trim,
      { radiusTop: tubeR * 1.06, height: 0.004 * k, radial: seg, openTop: true, openBottom: true },
      0,
      0,
      len * t,
    );
    band.rotation.x = Math.PI / 2;
    scope.add(band);
    for (const v of circle(
      tubeR * 1.08,
      0,
      Math.max(6, Math.round((Math.PI * 2 * tubeR) / rivetStep(c.style))),
    ))
      rivets.push(new Vector3(v.x, v.z, len * t));
  }
  if (reflector) {
    // An open front ring and an eyepiece on the side near the front.
    const ring = new Mesh(new TorusGeometry(tubeR, 0.0016 * k, 6, seg), trim);
    ring.position.z = len * 0.58;
    scope.add(ring);
    const eye = cyl(
      wood,
      { radiusTop: 0.002 * k, height: 0.012 * k, radial: 8 },
      tubeR + 0.005 * k,
      0,
      len * 0.42,
    );
    eye.rotation.z = Math.PI / 2;
    scope.add(eye);
  } else {
    // Dew shield at the front, focuser and eyepiece at the back, a finder on top.
    const shield = cyl(
      metal,
      { radiusTop: tubeR * 1.22, height: len * 0.18, radial: seg, bevel: 0.001, openTop: true },
      0,
      0,
      len * 0.5,
    );
    shield.rotation.x = Math.PI / 2;
    scope.add(shield);
    const foc = cyl(
      trim,
      { radiusTop: tubeR * 0.45, height: 0.016 * k, radial: 10 },
      0,
      0,
      -len * 0.42 - 0.008 * k,
    );
    foc.rotation.x = Math.PI / 2;
    scope.add(foc);
    const eye = cyl(
      wood,
      { radiusTop: 0.0022 * k, height: 0.01 * k, radial: 8 },
      0,
      0.004 * k,
      -len * 0.42 - 0.018 * k,
    );
    eye.rotation.x = 1.2;
    scope.add(eye);
    const finder = cyl(
      trim,
      { radiusTop: 0.0028 * k, height: len * 0.3, radial: 8 },
      0,
      tubeR + 0.005 * k,
      len * 0.05,
    );
    finder.rotation.x = Math.PI / 2;
    scope.add(finder);
  }
  mark(scope, 'rivet', rivets);
  scope.position.copy(pivot);
  scope.rotation.x = -tilt;
  g.add(scope);
  return g;
};

/** Side outline of an anvil (x along it, y up): foot, waist, face and the horn. */
const ANVIL = [
  -0.5, 0, 0.42, 0, 0.3, 0.2, 0.18, 0.3, 0.2, 0.55, 0.5, 0.6, 0.9, 0.72, 0.5, 0.84, -0.5, 0.84, -0.6, 0.7,
  -0.3, 0.55, -0.22, 0.3, -0.34, 0.2,
];

/** Builds one forge from its checked params and colours (a family builder). */
export const buildForge: FamilyBuilder = (p, c) => {
  const g = new Group();
  const w = p.width as number;
  const ch = p.chimney as number;
  const { stone, wall, metal, wood, trim, wallAlt } = c.mats;
  const d = w * 0.62;
  const hh = 0.026;
  const bx = -w * 0.12;
  // Hearth: a stone block with a glowing fire mouth at the front.
  g.add(box(stone, w * 0.66, hh, d, bx, hh / 2, -d * 0.1, 0.002, ['ny']));
  g.add(box(c.ink, w * 0.3, hh * 0.42, 0.002, bx, hh * 0.5, -d * 0.1 + d / 2 + 0.0008, 0, ['nz']));
  g.add(box(c.glass, w * 0.24, hh * 0.18, 0.002, bx, hh * 0.38, -d * 0.1 + d / 2 + 0.0016, 0, ['nz']));
  // Hood narrowing into a brick chimney that smokes.
  const hood = pyramid(metal, w * 0.6, d * 0.9, 0.024);
  hood.position.set(bx, hh + 0.012, -d * 0.1);
  g.add(hood);
  const cw = 0.016;
  g.add(box(wall, cw, ch, cw, bx, hh + 0.012 + ch / 2, -d * 0.1, 0.0015));
  g.add(box(stone, cw * 1.25, 0.004, cw * 1.25, bx, hh + 0.012 + ch, -d * 0.1, 0.001));
  for (const x of [-1, 1])
    g.add(box(metal, 0.003, 0.012, 0.003, bx + x * w * 0.28, hh + 0.006, -d * 0.1 + d * 0.38, 0));
  mark(g, 'steam', [new Vector3(bx, hh + 0.016 + ch, -d * 0.1)]);
  mark(g, 'light', [new Vector3(bx, hh * 0.5, -d * 0.1 + d / 2 + 0.004)]);
  // Anvil on a stump at the front right.
  const ax = w * 0.32;
  const az = d * 0.36;
  g.add(
    cyl(
      wood,
      {
        radiusTop: 0.0075,
        radiusBottom: 0.0085,
        height: 0.012,
        radial: radialOf(c, 10),
        bevel: 0.0015,
        openBottom: true,
      },
      ax,
      0.006,
      az,
      true,
    ),
  );
  const s = 0.024;
  const anvil = new Mesh(
    boxUV(
      extrudeOutline(
        ANVIL.map((v) => v * s),
        { depth: 0.008, bevel: 0.0008, bevelSegments: 1 },
      ),
      0.12,
    ),
    metal,
  );
  anvil.position.set(ax, 0.012, az);
  anvil.rotation.y = 0.4;
  g.add(anvil);
  // A hammer resting on the anvil face.
  const hammer = new Group();
  hammer.add(cyl(wood, { radiusTop: 0.0008, height: 0.014, radial: 5 }, 0, 0, 0).rotateZ(Math.PI / 2));
  hammer.add(box(trim, 0.004, 0.004, 0.0065, -0.007, 0, 0, 0));
  hammer.position.set(ax + 0.002, 0.012 + 0.84 * s + 0.0022, az + 0.001);
  hammer.rotation.y = 1.3;
  g.add(hammer);
  if (p.bellows) {
    // Bellows on the left: two boards and the leather between them.
    const bl = new Group();
    bl.add(box(wood, 0.018, 0.0018, 0.011, 0, 0.0009, 0, 0, ['ny']));
    bl.add(box(wallAlt, 0.016, 0.006, 0.009, 0, 0.0048, 0, 0.0015));
    const lid = box(wood, 0.018, 0.0018, 0.011, 0, 0.0088, 0, 0);
    lid.rotation.z = 0.1;
    bl.add(lid);
    bl.add(cyl(trim, { radiusTop: 0.0012, height: 0.008, radial: 5 }, 0.012, 0.004, 0).rotateZ(Math.PI / 2));
    bl.position.set(bx - w * 0.33 - 0.01, 0, d * 0.2);
    g.add(bl);
  }
  // Water barrel at the back right.
  g.add(
    cyl(
      wood,
      {
        radiusTop: 0.0075,
        radiusBottom: 0.0068,
        height: 0.016,
        radial: radialOf(c, 12),
        bevel: 0.001,
        openBottom: true,
      },
      w * 0.33,
      0.008,
      -d * 0.22,
      true,
    ),
  );
  for (const y of [0.004, 0.012])
    g.add(cyl(trim, { radiusTop: 0.0077, height: 0.0014, radial: radialOf(c, 12) }, w * 0.33, y, -d * 0.22));
  return g;
};

/** A horn: a double-walled flare (so it is solid from inside too) from `r0` to `r1` over `h`. */
function horn(c: FamilyContext, r0: number, r1: number, h: number, tulip: boolean): Mesh {
  const outer: number[] = [];
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const shape = tulip ? t ** 2.2 + 0.12 * Math.sin(Math.PI * t) : t ** 3;
    outer.push(r0 + (r1 - r0) * shape, h * t);
  }
  const wall = Math.max(0.0012, r0 * 0.35);
  // Loop counter-clockwise in (r, y): up the outside, over the lip, down the inside.
  const loop: number[] = [];
  for (let i = 0; i <= n; i++) loop.push(outer[i * 2]!, outer[i * 2 + 1]!);
  for (let i = n; i >= 0; i--) loop.push(Math.max(0.0003, outer[i * 2]! - wall), outer[i * 2 + 1]!);
  // spun() takes the profile top to bottom and turns it around.
  const prof: number[] = [];
  for (let i = loop.length - 2; i >= 0; i -= 2) prof.push(loop[i]!, loop[i + 1]!);
  return spun(c.mats.trim, prof, radialOf(c, 24));
}

/** Builds one gramophone from its checked params and colours (a family builder). */
export const buildGramophone: FamilyBuilder = (p, c) => {
  const g = new Group();
  const k = p.size as number;
  const cabinet = p.case === 'cabinet';
  const { wood, trim, metal, roof } = c.mats;
  const W = 0.056 * k;
  const H = (cabinet ? 0.05 : 0.022) * k;
  g.add(box(wood, W, H, W, 0, H / 2, 0, 0.002, ['ny']));
  g.add(box(trim, W + 0.002 * k, 0.003 * k, W + 0.002 * k, 0, H - 0.0015 * k, 0, 0.001));
  if (cabinet)
    for (const x of [-1, 1]) {
      g.add(
        box(wood, W * 0.44, H * 0.7, 0.002 * k, x * W * 0.23, H * 0.42, W / 2 + 0.0009 * k, 0.0008, ['nz']),
      );
      g.add(box(trim, 0.002 * k, 0.006 * k, 0.002 * k, x * W * 0.05, H * 0.42, W / 2 + 0.002 * k, 0));
    }
  // Turntable with a record that spins.
  const rec = new Group();
  // The record lies on the platter (no bottom) and the label lies on the record (no bottom).
  rec.add(
    cyl(c.ink, {
      radiusTop: W * 0.4,
      height: 0.0016 * k,
      radial: radialOf(c, 28),
      bevel: 0.0004,
      openBottom: true,
    }),
  );
  rec.add(
    cyl(
      roof,
      { radiusTop: W * 0.12, height: 0.0006 * k, radial: radialOf(c, 14), bevel: 0.0002, openBottom: true },
      0,
      0.0011 * k,
      0,
    ),
  );
  rec.position.set(0, H + 0.0023 * k, 0);
  g.add(
    cyl(metal, { radiusTop: W * 0.42, height: 0.002 * k, radial: radialOf(c, 28) }, 0, H + 0.0005 * k, 0),
  );
  g.add(moving(rec, { axis: 'y', speed: 1.2 }));
  // Tone arm from the back right corner, and the neck up into the horn.
  const ax = W * 0.36;
  const az = -W * 0.36;
  g.add(cyl(trim, { radiusTop: 0.003 * k, height: 0.008 * k, radial: 10 }, ax, H + 0.004 * k, az));
  g.add(
    new Mesh(
      tube([ax, H + 0.007 * k, az, ax * 0.6, H + 0.006 * k, az * 0.1, W * 0.16, H + 0.004 * k, W * 0.12], {
        radius: 0.0012 * k,
        radialSegments: 5,
        segments: 14,
      }),
      trim,
    ),
  );
  const hl = 0.085 * k;
  const throat = new Vector3(ax, H + 0.012 * k, az);
  g.add(
    new Mesh(
      tube(
        [ax, H + 0.007 * k, az, ax, H + 0.016 * k, az - 0.004 * k, ax * 0.4, H + 0.024 * k, az - 0.002 * k],
        { radius: 0.0022 * k, radialSegments: 6, segments: 12 },
      ),
      metal,
    ),
  );
  const h = horn(c, 0.0024 * k, 0.04 * k, hl, p.horn === 'tulip');
  // Points up and to the front, over the record.
  h.position.set(ax * 0.4, throat.y + 0.012 * k, az - 0.002 * k);
  h.rotation.x = 1.0;
  g.add(h);
  // Crank on the right side.
  g.add(
    cyl(trim, { radiusTop: 0.0012 * k, height: 0.008 * k, radial: 6 }, W / 2 + 0.004 * k, H * 0.5, 0).rotateZ(
      Math.PI / 2,
    ),
  );
  g.add(box(trim, 0.002 * k, 0.012 * k, 0.002 * k, W / 2 + 0.008 * k, H * 0.5 - 0.005 * k, 0, 0));
  return g;
};
