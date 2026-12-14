/**
 * House / workshop: 1–3 floors, gable, hip or dome roof, chimneys, framed windows on every
 * side, a door with an awning, brass floor bands with rivets. Local space: y up, front +z.
 *
 * The style's form changes the shapes: window openings (square, tall, arch, round, slit), what
 * the roof becomes (stepped, spire, barrel, faceted dome), floor bands, fins on the front.
 */
import { CircleGeometry, CylinderGeometry, Group, Mesh, SphereGeometry, Vector3, type Material } from 'three';
import { extrudeOutline, boxUV, roundedCylinder } from '../shapes/index';
import {
  box,
  cyl,
  dome,
  mark,
  pyramid,
  radialOf,
  rivetStep,
  type FamilyBuilder,
  type FamilyContext,
} from './parts';
// Shared with the slot layout in mixer/families.ts, so sills and slots line up.
import { HOUSE_FLOOR as FLOOR, HOUSE_PLINTH as PLINTH, SILL_DEPTH, SILL_WIDTH } from '../mixer/families';

const flatRoof = () => 0.012;

interface Face {
  /** Turn around y that maps face space (z out) to house space. */
  turn: number;
  /** Distance of the face plane from the centre. */
  at: number;
}

function windowAt(c: FamilyContext, x: number, y: number, lit: boolean, deep: boolean): Group {
  const g = new Group();
  const { wood, stone } = c.mats;
  const glass = lit ? c.glass : c.darkGlass;
  const shape = c.style.form.window;
  // Backs sit against the wall (or the frame, or the glass) and are left out.
  if (shape === 'square') {
    g.add(box(wood, 0.036, 0.046, 0.006, x, y, 0.001, 0.0015, ['nz']));
    g.add(box(glass, 0.028, 0.038, 0.004, x, y, 0.0035, 0.001, ['nz']));
    if (c.style.detail > 0.4) {
      g.add(box(wood, 0.003, 0.038, 0.003, x, y, 0.0055, 0.001, ['nz']));
      g.add(box(wood, 0.028, 0.003, 0.003, x, y + 0.004, 0.0055, 0.001, ['nz']));
    }
  } else if (shape === 'tall') {
    // Tall and narrow, with a keystone: art deco fronts.
    g.add(box(wood, 0.026, 0.054, 0.006, x, y + 0.003, 0.001, 0.0015, ['nz']));
    g.add(box(glass, 0.018, 0.046, 0.004, x, y + 0.003, 0.0035, 0.001, ['nz']));
    g.add(box(wood, 0.018, 0.003, 0.003, x, y - 0.006, 0.0055, 0.001, ['nz']));
    g.add(box(c.mats.trim, 0.008, 0.008, 0.004, x, y + 0.032, 0.004, 0.001, ['nz']));
  } else if (shape === 'slit') {
    g.add(box(wood, 0.018, 0.05, 0.006, x, y, 0.001, 0.0015, ['nz']));
    g.add(box(glass, 0.01, 0.042, 0.004, x, y, 0.0035, 0.001, ['nz']));
  } else if (shape === 'arch') {
    // A square lower part and a half disc on top, frame and glass alike.
    const low = y - 0.006;
    g.add(box(wood, 0.034, 0.03, 0.006, x, low, 0.001, 0.0015, ['nz']));
    g.add(box(glass, 0.026, 0.026, 0.004, x, low, 0.0035, 0.001, ['nz']));
    const top = low + 0.015;
    const frame = new Mesh(new CircleGeometry(0.017, 10, 0, Math.PI), wood);
    frame.position.set(x, top - 0.0001, 0.004);
    g.add(frame);
    const pane = new Mesh(new CircleGeometry(0.013, 10, 0, Math.PI), glass);
    pane.position.set(x, top - 0.002, 0.0056);
    g.add(pane);
  } else {
    // Round: a ringed porthole (or a buttonhole on a knitted wall).
    const frame = new Mesh(new CircleGeometry(0.021, 14), wood);
    frame.position.set(x, y + 0.002, 0.004);
    g.add(frame);
    const pane = new Mesh(new CircleGeometry(0.015, 14), glass);
    pane.position.set(x, y + 0.002, 0.0056);
    g.add(pane);
  }
  // Sills that are slots are deep (window boxes): a pot stands on one clear of the window frame,
  // its foot on the stone. The others stay shallow.
  const sd = deep ? SILL_DEPTH : 0.014;
  g.add(box(stone, deep ? SILL_WIDTH : 0.044, 0.006, sd, x, y - 0.026, sd / 2 - 0.001, 0.0015, ['nz']));
  return g;
}

function doorAt(c: FamilyContext, x: number, lights: Vector3[], face: Face): Group {
  const g = new Group();
  const { wood, stone, trim } = c.mats;
  const y = PLINTH + 0.029;
  g.add(box(stone, 0.044, 0.064, 0.006, x, y + 0.002, 0.001, 0.0015, ['nz']));
  g.add(box(wood, 0.032, 0.056, 0.008, x, y, 0.004, 0.0015, ['nz']));
  const knob = new Mesh(new SphereGeometry(0.0032, 8, 6), trim);
  knob.position.set(x + 0.01, y, 0.009);
  g.add(knob);
  g.add(box(trim, 0.05, 0.004, 0.02, x, y + 0.036, 0.01, 0.0015, ['nz']));
  if (c.rng.chance(0.5)) {
    const p = new Vector3(x + 0.022, y + 0.026, 0.012).applyAxisAngle(new Vector3(0, 1, 0), face.turn);
    lights.push(p.add(new Vector3(Math.sin(face.turn), 0, Math.cos(face.turn)).multiplyScalar(face.at)));
  }
  return g;
}

/** Builds one house from its checked params and colours (a family builder). */
export const buildHouse: FamilyBuilder = (p, c) => {
  const g = new Group();
  const w = p.width as number;
  const d = p.depth as number;
  const floors = p.floors as number;
  const H = PLINTH + floors * FLOOR;
  const { trim, stone, roof: roofMat, metal } = c.mats;
  const wallMat: Material = p.wall === 'brick' ? c.mats.wall : c.mats.wallAlt;
  const rng = c.rng;

  g.add(box(stone, w + 0.014, PLINTH, d + 0.014, 0, PLINTH / 2, 0, 0.003));
  g.add(box(wallMat, w, H - PLINTH, d, 0, PLINTH + (H - PLINTH) / 2, 0, c.style.bevel));
  if (c.style.detail > 0.5) {
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        g.add(
          // Corner posts: the two faces inside the wall and the base on the plinth are hidden.
          box(stone, 0.012, H - PLINTH, 0.012, (sx * w) / 2, PLINTH + (H - PLINTH) / 2, (sz * d) / 2, 0.002, [
            sx > 0 ? 'nx' : 'px',
            sz > 0 ? 'nz' : 'pz',
            'ny',
          ]),
        );
  }

  // Brass bands on every floor line and a cornice on top, with rivets along front and back.
  const rivets: Vector3[] = [];
  const step = rivetStep(c.style);
  const bands = c.style.form.bands === 'band';
  for (let f = 1; f <= floors; f++) {
    if (!bands && f < floors) continue; // without bands only the cornice on top stays
    const y = PLINTH + f * FLOOR - 0.0035;
    g.add(box(trim, w + 0.01, 0.007, d + 0.01, 0, y, 0, 0.002));
    for (let x = -w / 2 + step; x < w / 2 - step / 2; x += step)
      for (const sz of [-1, 1]) rivets.push(new Vector3(x, y, sz * (d / 2 + 0.0055)));
  }
  mark(g, 'rivet', rivets);

  // Windows on all four sides; a door on the front.
  const faces: Face[] = [
    { turn: 0, at: d / 2 },
    { turn: Math.PI, at: d / 2 },
  ];
  if (d > 0.14) faces.push({ turn: Math.PI / 2, at: w / 2 }, { turn: -Math.PI / 2, at: w / 2 });
  const lights: Vector3[] = [];
  faces.forEach((face, fi) => {
    const span = fi < 2 ? w : d;
    const n = Math.max(1, Math.floor((span - 0.03) / 0.052));
    const door = fi === 0 ? rng.range(0, n - 1) : -1;
    const side = new Group();
    for (let f = 0; f < floors; f++) {
      const y = PLINTH + f * FLOOR + FLOOR * 0.5;
      for (let i = 0; i < n; i++) {
        const x = -span / 2 + ((i + 0.5) * span) / n;
        if (f === 0 && i === door) side.add(doorAt(c, x, lights, face));
        else
          side.add(
            // Deep sills only where the house has its slots (mixer/families.ts houseSlots):
            // the top floor at the front (2+ floors), the ground floor at the back.
            windowAt(
              c,
              x,
              y,
              rng.chance(c.style.litWindows),
              (fi === 0 && floors >= 2 && f === floors - 1) || (fi === 1 && f === 0),
            ),
          );
      }
    }
    if (fi === 0 && c.style.form.ornament === 'fins') {
      // Vertical fins between the front windows, wall to cornice (art deco).
      for (let i = 1; i < n; i++) {
        const x = -span / 2 + (i * span) / n;
        side.add(box(trim, 0.006, H - PLINTH, 0.008, x, PLINTH + (H - PLINTH) / 2, 0.004, 0, ['nz', 'ny']));
      }
    }
    side.rotation.y = face.turn;
    side.position.set(Math.sin(face.turn) * face.at, 0, Math.cos(face.turn) * face.at);
    g.add(side);
  });
  mark(g, 'light', lights);

  // Roof.
  const ov = 0.012;
  let roofAt: (x: number, z: number) => number = flatRoof;
  let roofTop = 0.012;
  const roof = c.style.form.roofs[p.roof as 'gable' | 'hip' | 'dome'];
  if (roof === 'gable') {
    const rh = Math.min(0.085, w * 0.42);
    const geo = extrudeOutline([-(w / 2 + ov), 0, w / 2 + ov, 0, 0, rh], { depth: d + ov * 2, bevel: 0.004 });
    const r = new Mesh(boxUV(geo, 0.25), roofMat);
    r.position.y = H;
    g.add(r);
    const ridge = new Mesh(
      boxUV(
        roundedCylinder({ radiusTop: 0.007, height: d + ov * 2 + 0.006, bevel: 0.002, radial: 12 }),
        0.25,
      ),
      roofMat,
    );
    ridge.rotation.x = Math.PI / 2;
    ridge.position.y = H + rh;
    g.add(ridge);
    roofAt = (x) => rh * (1 - Math.abs(x) / (w / 2 + ov));
    roofTop = rh;
  } else if (roof === 'hip' || roof === 'spire') {
    // A spire is a hip roof drawn up high: crystal and paper towns.
    const rh =
      roof === 'spire' ? Math.min(0.13, Math.max(w, d) * 0.75) : Math.min(0.075, Math.min(w, d) * 0.5);
    const r = pyramid(roofMat, w + ov * 2, d + ov * 2, rh);
    r.position.y = H;
    g.add(r);
    roofAt = (x, z) => rh * (1 - Math.max(Math.abs(x) / (w / 2 + ov), Math.abs(z) / (d / 2 + ov)));
    roofTop = rh;
  } else if (roof === 'stepped') {
    // Three setbacks, each smaller and taller than the cornice under it (art deco).
    const steps = [
      [w + ov * 2 - 0.004, d + ov * 2 - 0.004, 0.018],
      [w * 0.72, d * 0.72, 0.022],
      [w * 0.42, d * 0.42, 0.026],
    ] as const;
    let y = H;
    const tops: [number, number, number][] = [];
    for (const [sw, sd, sh] of steps) {
      g.add(box(roofMat, sw, sh, sd, 0, y + sh / 2, 0, 0.002, ['ny']));
      g.add(box(trim, sw + 0.004, 0.004, sd + 0.004, 0, y + sh, 0, 0, ['ny']));
      y += sh;
      tops.push([sw / 2, sd / 2, y - H]);
    }
    roofAt = (x, z) => {
      let h = 0;
      for (const [hx, hz, top] of tops) if (Math.abs(x) <= hx && Math.abs(z) <= hz) h = top;
      return h;
    };
    roofTop = y - H;
  } else if (roof === 'barrel') {
    // A half cylinder along the depth: vaulted adobe roofs.
    const rr = w / 2 + ov * 0.5;
    const geo = new CylinderGeometry(rr, rr, d + ov * 2, 14, 1, false, -Math.PI / 2, Math.PI);
    geo.rotateX(-Math.PI / 2);
    const r = new Mesh(boxUV(geo, 0.25), roofMat);
    r.position.y = H;
    r.scale.y = 0.62;
    g.add(r);
    roofAt = (x) => 0.62 * Math.sqrt(Math.max(0, rr * rr - x * x));
    roofTop = rr * 0.62;
  } else {
    // 'dome' or 'facet-dome' (the style's few sides).
    const radial = roof === 'facet-dome' ? radialOf(c, 32) : 32;
    g.add(box(stone, w + 0.01, 0.012, d + 0.01, 0, H + 0.006, 0, 0.003));
    const r = Math.min(w, d) * 0.32;
    g.add(cyl(metal, { radiusTop: r, height: 0.022, radial }, 0, H + 0.023, 0, true));
    const cap = radial === 32 ? dome(metal, r * 1.02) : dome(metal, r * 1.02, 3, radial);
    cap.position.y = H + 0.034;
    g.add(cap);
    g.add(cyl(trim, { radiusTop: 0.003, height: 0.022, radial: 8 }, 0, H + 0.034 + r + 0.009, 0));
    roofTop = 0.034 + r;
  }

  // Chimneys, with a vent for steam.
  const vents: Vector3[] = [];
  const chimneys = p.chimneys as number;
  for (let i = 0; i < chimneys; i++) {
    // On a dome roof the chimneys go to the back corners: in the middle they would stand inside
    // the dome's drum.
    const onDome = roof === 'dome' || roof === 'facet-dome';
    const x = (i === 0 ? -1 : 1) * (onDome ? w / 2 - 0.02 : w * 0.27);
    const z = onDome ? -(d / 2 - 0.02) : -d * 0.18;
    const base = H + roofAt(x, z) - 0.012;
    const top = H + roofTop + 0.03;
    // Its foot is inside the roof and its top under the cap: a plain box without those faces
    // (rounded, nearly all its triangles were in hidden corners).
    g.add(box(c.mats.wall, 0.026, top - base, 0.026, x, (base + top) / 2, z, 0.002, ['ny', 'py']));
    g.add(box(trim, 0.034, 0.008, 0.034, x, top, z, 0.002));
    vents.push(new Vector3(x, top + 0.006, z));
  }
  mark(g, 'steam', vents);
  return g;
};
