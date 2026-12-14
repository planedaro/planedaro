/**
 * Furniture and things that stand on it: desk, chair, shelf, lamp, book, mug, teapot.
 *
 * Desks, chairs and shelves open slots (the desk top, the seat, every shelf board), so a desk
 * holds a stack of books and a mug, and a shelf holds books on each level. Lamps, books, mugs
 * and teapots are small: they sit in slots. Slot heights come from the same measures as the
 * schemas in mixer/families.ts. Local space: y up, front +z.
 */
import { Group, Mesh, TorusGeometry, Vector3, type Material } from 'three';
import { tube } from '../shapes/index';
import { box, cyl, mark, radialOf, spun, type FamilyBuilder, type FamilyContext } from './parts';
import { CHAIR_SEAT, DESK_HEIGHT, SHELF_BOARD, SHELF_DEPTH, SHELF_LEVEL } from '../mixer/families';

const LEG = 0.0034;

/** Builds one desk from its checked params and colours (a family builder). */
export const buildDesk: FamilyBuilder = (p, c) => {
  const g = new Group();
  const w = p.width as number;
  const d = p.depth as number;
  const kind = p.kind as string;
  const { wood, trim, metal } = c.mats;
  const top = kind === 'workbench' ? 0.006 : 0.004;
  const H = DESK_HEIGHT;
  g.add(box(wood, w, top, d, 0, H - top / 2, 0, 0.0015));
  const legH = H - top;
  const lx = w / 2 - LEG;
  const lz = d / 2 - LEG;
  const leg = (x: number, z: number) =>
    g.add(box(wood, LEG * 1.4, legH, LEG * 1.4, x, legH / 2, z, 0, ['py', 'ny']));
  if (kind === 'desk') {
    // A block of drawers on the right, two legs on the left.
    const bw = Math.min(0.026, w * 0.36);
    g.add(box(wood, bw, legH, d * 0.94, lx + LEG - bw / 2, legH / 2, 0, 0, ['py', 'ny']));
    for (let i = 0; i < 3; i++) {
      const y = legH * (0.2 + i * 0.3);
      g.add(box(wood, bw * 0.84, legH * 0.24, 0.0014, lx + LEG - bw / 2, y, d * 0.47 + 0.0007, 0, ['nz']));
      g.add(box(trim, 0.004, 0.0014, 0.0016, lx + LEG - bw / 2, y, d * 0.47 + 0.0021, 0, ['nz']));
    }
    leg(-lx, -lz);
    leg(-lx, lz);
  } else {
    leg(-lx, -lz);
    leg(-lx, lz);
    leg(lx, -lz);
    leg(lx, lz);
  }
  if (kind === 'workbench') {
    // A low shelf between the legs and a vice at the front left corner.
    g.add(box(wood, w - LEG * 3, 0.003, d - LEG * 3, 0, 0.009, 0, 0));
    g.add(box(metal, 0.012, 0.007, 0.008, -w / 2 + 0.01, H + 0.0035, d / 2 - 0.006, 0.001, ['ny']));
    g.add(
      cyl(trim, { radiusTop: 0.0009, height: 0.012, radial: 6 }, -w / 2 + 0.01, H + 0.004, d / 2 + 0.001),
    );
  }
  return g;
};

/** Builds one chair from its checked params and colours (a family builder). */
export const buildChair: FamilyBuilder = (p, c) => {
  const g = new Group();
  const k = p.size as number;
  const kind = p.kind as string;
  const { wood, wallAlt } = c.mats;
  const seat = CHAIR_SEAT * k;
  const s = 0.022 * k;
  if (kind === 'stool') {
    g.add(
      cyl(
        wood,
        { radiusTop: s * 0.55, height: 0.003 * k, radial: radialOf(c, 14), bevel: 0.001 },
        0,
        seat - 0.0015 * k,
        0,
      ),
    );
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const lg = cyl(
        wood,
        { radiusTop: 0.0013 * k, height: seat * 1.02, radial: 6 },
        Math.sin(a) * s * 0.36,
        seat / 2 - 0.0012 * k,
        Math.cos(a) * s * 0.36,
      );
      lg.rotation.set(Math.cos(a) * 0.12, 0, -Math.sin(a) * 0.12);
      g.add(lg);
    }
    return g;
  }
  g.add(box(wood, s, 0.003 * k, s, 0, seat - 0.0015 * k, 0, 0.001));
  // Cushion in the light wall colour.
  g.add(box(wallAlt, s * 0.86, 0.0022 * k, s * 0.86, 0, seat + 0.0011 * k, 0.0005 * k, 0.001, ['ny']));
  const lh = seat - 0.003 * k;
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      g.add(
        box(
          wood,
          0.0026 * k,
          z < 0 ? lh + 0.028 * k : lh,
          0.0026 * k,
          (x * (s - 0.0026 * k)) / 2,
          (z < 0 ? lh + 0.028 * k : lh) / 2,
          (z * (s - 0.0026 * k)) / 2,
          0,
          ['ny'],
        ),
      );
  // Back rails between the rear legs.
  for (const y of [seat + 0.012 * k, seat + 0.024 * k])
    g.add(box(wood, s - 0.004 * k, 0.003 * k, 0.0018 * k, 0, y, -(s - 0.0026 * k) / 2, 0));
  if (kind === 'arm')
    for (const x of [-1, 1]) {
      g.add(box(wood, 0.0024 * k, 0.0022 * k, s * 0.9, (x * (s - 0.0024 * k)) / 2, seat + 0.012 * k, 0, 0));
      g.add(
        box(wood, 0.002 * k, 0.012 * k, 0.002 * k, (x * (s - 0.0024 * k)) / 2, seat + 0.006 * k, s * 0.4, 0),
      );
    }
  return g;
};

/** Builds one shelf from its checked params and colours (a family builder). */
export const buildShelf: FamilyBuilder = (p, c) => {
  const g = new Group();
  const w = p.width as number;
  const levels = p.levels as number;
  const d = SHELF_DEPTH;
  const { wood, wallAlt } = c.mats;
  const H = levels * SHELF_LEVEL + SHELF_BOARD;
  const side = 0.0032;
  for (const x of [-1, 1]) g.add(box(wood, side, H, d, (x * (w - side)) / 2, H / 2, 0, 0.001, ['ny']));
  for (let i = 0; i <= levels; i++) {
    const y = i * SHELF_LEVEL + SHELF_BOARD / 2;
    g.add(
      box(
        wood,
        w - side * 2,
        SHELF_BOARD,
        d - 0.001,
        0,
        y,
        0,
        0,
        i === 0 ? ['ny', 'px', 'nx'] : ['px', 'nx'],
      ),
    );
  }
  // Crown on top.
  g.add(box(wood, w + 0.002, 0.003, d + 0.002, 0, H + 0.0015, 0, 0.001));
  if (p.back)
    g.add(box(wallAlt, w - side * 2, H - SHELF_BOARD, 0.0012, 0, H / 2, -d / 2 + 0.0006, 0, ['px', 'nx']));
  return g;
};

/** Builds one lamp from its checked params and colours (a family builder). */
export const buildLamp: FamilyBuilder = (p, c) => {
  const g = new Group();
  const k = p.size as number;
  const kind = p.kind as string;
  const { metal, trim, wallAlt } = c.mats;
  const r = radialOf(c, 14);
  let light: Vector3;
  if (kind === 'desk') {
    g.add(
      cyl(
        metal,
        {
          radiusTop: 0.0055 * k,
          radiusBottom: 0.0062 * k,
          height: 0.0018 * k,
          radial: r,
          bevel: 0.0006,
          openBottom: true,
        },
        0,
        0.0009 * k,
        0,
      ),
    );
    g.add(
      new Mesh(
        tube(
          [
            0,
            0.0015 * k,
            0,
            0.0012 * k,
            0.011 * k,
            -0.002 * k,
            0.0035 * k,
            0.019 * k,
            0.001 * k,
            0.006 * k,
            0.018 * k,
            0.003 * k,
          ],
          { radius: 0.0007 * k, radialSegments: 5, segments: 12 },
        ),
        metal,
      ),
    );
    const shade = spun(trim, [0.0012 * k, 0.005 * k, 0.0035 * k, 0.001 * k, 0.0048 * k, 0], r, true);
    shade.position.set(0.0062 * k, 0.0128 * k, 0.003 * k);
    shade.rotation.z = -0.5;
    g.add(shade);
    light = new Vector3(0.0068 * k, 0.0135 * k, 0.003 * k);
  } else if (kind === 'candle') {
    // A candlestick: a brass dish, a wax candle and its flame.
    g.add(
      cyl(
        trim,
        { radiusTop: 0.0045 * k, radiusBottom: 0.005 * k, height: 0.0014 * k, radial: r, openBottom: true },
        0,
        0.0007 * k,
        0,
      ),
    );
    g.add(
      cyl(
        trim,
        { radiusTop: 0.0012 * k, radiusBottom: 0.0016 * k, height: 0.004 * k, radial: 8 },
        0,
        0.0034 * k,
        0,
      ),
    );
    g.add(
      cyl(wallAlt, { radiusTop: 0.0016 * k, height: 0.011 * k, radial: 10, bevel: 0.0004 }, 0, 0.0108 * k, 0),
    );
    const flame = spun(c.glass, [0, 0.0042 * k, 0.0011 * k, 0.0014 * k, 0, 0], 6);
    flame.position.y = 0.0166 * k;
    g.add(flame);
    light = new Vector3(0, 0.0185 * k, 0);
  } else {
    // Oil lamp: a turned brass foot, a fuel bowl and a glass chimney.
    g.add(
      spun(
        trim,
        [
          0.0028 * k,
          0.009 * k,
          0.0048 * k,
          0.0062 * k,
          0.0022 * k,
          0.003 * k,
          0.0045 * k,
          0.0008 * k,
          0.0045 * k,
          0,
          0,
          0,
        ],
        r,
      ),
    );
    g.add(
      spun(
        c.glass,
        [0.0016 * k, 0.022 * k, 0.0018 * k, 0.017 * k, 0.0034 * k, 0.0125 * k, 0.0026 * k, 0.009 * k],
        r,
      ),
    );
    light = new Vector3(0, 0.013 * k, 0);
  }
  mark(g, 'light', [light]);
  return g;
};

const COVERS = ['wall', 'roof', 'trim', 'wood', 'metal'] as const;

/** Builds one book from its checked params and colours (a family builder). */
export const buildBook: FamilyBuilder = (p, c) => {
  const g = new Group();
  const k = p.size as number;
  const n = p.stack as number;
  const L = 0.012 * k;
  const W = 0.0085 * k;
  const T = 0.0022 * k;
  const first = Math.floor(c.rng.next() * COVERS.length);
  for (let i = 0; i < n; i++) {
    const b = new Group();
    const cover: Material = c.mats[COVERS[(first + i * 2) % COVERS.length]!];
    b.add(box(cover, L, T, W, 0, T / 2, 0, 0, i === 0 ? ['ny'] : []));
    // Pages show on three sides; the spine (−x) is all cover.
    b.add(box(c.mats.wallAlt, L * 0.96, T * 0.7, W * 0.94, 0.0003 * k, T / 2, 0.0002 * k, 0, ['nx']));
    b.position.y = i * T;
    b.rotation.y = (c.rng.next() - 0.5) * 0.7;
    g.add(b);
  }
  return g;
};

function handle(c: FamilyContext, mat: Material, r: number, x: number, y: number, flip = 1): Mesh {
  const m = new Mesh(new TorusGeometry(r, r * 0.26, 5, 10, Math.PI * 1.1), mat);
  m.rotation.z = flip > 0 ? -Math.PI * 0.55 : Math.PI * 0.45;
  m.position.set(x, y, 0);
  return m;
}

/** Builds one mug from its checked params and colours (a family builder). */
export const buildMug: FamilyBuilder = (p, c) => {
  const g = new Group();
  const r = p.size as number;
  const cup = p.kind === 'cup';
  const { wallAlt, wood, trim } = c.mats;
  const h = cup ? r * 1.1 : r * 1.9;
  const base = cup ? 0.001 : 0;
  if (cup)
    g.add(
      cyl(
        trim,
        {
          radiusTop: r * 1.6,
          radiusBottom: r * 1.2,
          height: 0.001,
          radial: radialOf(c, 16),
          openBottom: true,
        },
        0,
        0.0005,
        0,
      ),
    );
  g.add(
    spun(
      wallAlt,
      [
        r * 0.86,
        h + base,
        r,
        h + base,
        cup ? r * 0.72 : r * 0.96,
        base + 0.0004,
        cup ? r * 0.6 : r * 0.9,
        base,
        0,
        base,
      ],
      radialOf(c, 16),
    ),
  );
  // The drink, just under the rim.
  const drink = cyl(
    wood,
    { radiusTop: r * 0.86, height: 0.0004, radial: radialOf(c, 16), openBottom: true },
    0,
    h + base - 0.0006,
    0,
  );
  g.add(drink);
  g.add(handle(c, wallAlt, h * 0.3, r * (cup ? 0.95 : 1.02), base + h * 0.52));
  if (p.steam) mark(g, 'steam', [new Vector3(0, h + base + 0.001, 0)]);
  return g;
};

/** Builds one teapot from its checked params and colours (a family builder). */
export const buildTeapot: FamilyBuilder = (p, c) => {
  const g = new Group();
  const r = p.size as number;
  const tall = p.kind === 'tall';
  const { metal, trim } = c.mats;
  const h = tall ? r * 1.5 : r * 1.1;
  const seg = radialOf(c, 18);
  // Body bottom to top, given top to bottom: neck, belly, foot.
  g.add(spun(metal, [r * 0.55, h, r * 0.8, h * 0.85, r, h * 0.5, r * 0.82, h * 0.12, r * 0.6, 0, 0, 0], seg));
  const lid = spun(
    trim,
    [0, r * 0.32, r * 0.18, r * 0.3, r * 0.14, r * 0.2, r * 0.58, r * 0.06, r * 0.56, 0],
    seg,
  );
  lid.position.y = h - 0.0002;
  g.add(lid);
  // Spout: rises from the belly to the front right, past the rim.
  g.add(
    new Mesh(
      tube([r * 0.7, h * 0.35, 0, r * 1.25, h * 0.55, 0, r * 1.55, h * 0.95, 0, r * 1.72, h * 1.08, 0], {
        radius: r * 0.11,
        radialSegments: 6,
        segments: 10,
      }),
      metal,
    ),
  );
  g.add(handle(c, trim, h * 0.34, -r * 0.92, h * 0.55, -1));
  if (p.steam) mark(g, 'steam', [new Vector3(0, h + r * 0.36, 0)]);
  return g;
};

/**
 * K6d: workshop tools lying on a bench (hammer, tongs, saw). Flat on the ground plane, the long
 * side along x; the pieces that touch the ground drop their bottom face.
 */
export const buildTools: FamilyBuilder = (p, c) => {
  const g = new Group();
  const k = p.size as number;
  const L = 0.022 * k;
  const { wood, metal } = c.mats;
  if (p.kind === 'hammer') {
    // The head lies on its side; the handle rests on the head and the bench.
    const hh = 0.0034 * k;
    g.add(box(metal, 0.0036 * k, hh, 0.0085 * k, L / 2 - 0.0018 * k, hh / 2, 0, 0, ['ny']));
    const t = 0.0019 * k;
    g.add(box(wood, L - 0.0036 * k, t, t, -0.0018 * k, t / 2, 0, 0, ['ny']));
  } else if (p.kind === 'tongs') {
    // Two long jaws crossing at a pivot, opened a little.
    const t = 0.0014 * k;
    for (const s of [-1, 1]) {
      const arm = box(metal, L, t, t, 0, t / 2 + (s > 0 ? t : 0), 0, 0, s < 0 ? ['ny'] : []);
      arm.rotation.y = s * 0.09;
      g.add(arm);
    }
    g.add(cyl(metal, { radiusTop: 0.0014 * k, height: t * 2.2, radial: 8 }, L * 0.18, t * 1.1, 0));
  } else {
    // Saw: a thin blade and a wooden grip at one end.
    const bt = 0.0007 * k;
    g.add(box(metal, L * 0.74, bt, 0.0072 * k, -L * 0.13, bt / 2, 0, 0, ['ny']));
    g.add(box(wood, L * 0.26, 0.0026 * k, 0.0085 * k, L * 0.37, 0.0013 * k, 0, 0, ['ny']));
  }
  return g;
};
