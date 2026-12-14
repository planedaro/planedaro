/**
 * Street furniture: pole, sign, flag, antenna, mailbox, birdhouse. Thin, tall objects that
 * fill the gaps between buildings. Local space: y up, front +z.
 */
import { BufferAttribute, Group, Mesh, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { boxUV, extrudeOutline, resample } from '../shapes/index';
import {
  box,
  cyl,
  mark,
  moving,
  pyramid,
  radialOf,
  spun,
  type FamilyBuilder,
  type FamilyContext,
} from './parts';

function footing(c: FamilyContext, g: Group, r: number): void {
  g.add(
    cyl(
      c.mats.stone,
      {
        radiusTop: r,
        radiusBottom: r * 1.12,
        height: 0.008,
        radial: radialOf(c, 10),
        bevel: 0.0015,
        openBottom: true,
      },
      0,
      0.004,
      0,
    ),
  );
}

/** Builds one pole from its checked params and colours (a family builder). */
export const buildPole: FamilyBuilder = (p, c) => {
  const g = new Group();
  const h = p.height as number;
  const kind = p.kind as string;
  const { wood, metal, trim, roof } = c.mats;
  footing(c, g, 0.008);
  if (kind === 'telegraph') {
    g.add(
      cyl(
        wood,
        { radiusTop: 0.0028, radiusBottom: 0.0038, height: h, radial: 8, bevel: 0.0008, openBottom: true },
        0,
        h / 2,
        0,
      ),
    );
    // Cross arm with four glass insulators, and climbing pegs.
    g.add(box(wood, 0.046, 0.004, 0.005, 0, h - 0.012, 0, 0.001));
    for (const x of [-0.02, -0.008, 0.008, 0.02]) {
      g.add(
        cyl(
          c.darkGlass,
          { radiusTop: 0.0014, radiusBottom: 0.0022, height: 0.005, radial: 6 },
          x,
          h - 0.0075,
          0,
        ),
      );
    }
    for (let i = 0; i < 4; i++) {
      const y = 0.03 + i * (h - 0.06) * 0.25;
      const peg = cyl(metal, { radiusTop: 0.0007, height: 0.008, radial: 5 }, 0, y, 0);
      peg.rotation.set(Math.PI / 2, 0, (i % 2 ? 1 : -1) * 0.9);
      g.add(peg);
    }
  } else if (kind === 'weather') {
    g.add(
      cyl(
        metal,
        { radiusTop: 0.0018, radiusBottom: 0.0026, height: h, radial: 8, openBottom: true },
        0,
        h / 2,
        0,
      ),
    );
    // Compass cross, then a vane that turns in the wind.
    for (const turn of [0, Math.PI / 2]) {
      const bar = box(trim, 0.024, 0.0014, 0.0014, 0, h - 0.008, 0, 0);
      bar.rotation.y = turn;
      g.add(bar);
    }
    for (const [x, z] of [
      [0.012, 0],
      [-0.012, 0],
      [0, 0.012],
      [0, -0.012],
    ] as const) {
      const ball = new Mesh(new SphereGeometry(0.0016, 6, 4), trim);
      ball.position.set(x, h - 0.008, z);
      g.add(ball);
    }
    const vane = new Group();
    vane.add(box(trim, 0.03, 0.0016, 0.0016, 0, 0, 0, 0));
    vane.add(box(roof, 0.009, 0.008, 0.001, -0.012, 0.002, 0, 0));
    const tip = pyramid(trim, 0.005, 0.0016, 0.006);
    tip.rotation.z = -Math.PI / 2;
    tip.position.x = 0.015;
    vane.add(tip);
    vane.position.y = h + 0.002;
    vane.rotation.y = c.rng.next() * Math.PI * 2;
    g.add(moving(vane, { axis: 'y', speed: 0.3 }));
  } else {
    g.add(
      cyl(
        trim,
        { radiusTop: 0.0018, radiusBottom: 0.0026, height: h, radial: 8, openBottom: true },
        0,
        h / 2,
        0,
      ),
    );
    // A long banner hung from a bracket, and a lamp on top.
    g.add(box(trim, 0.016, 0.0016, 0.0016, 0.008, h - 0.012, 0, 0));
    g.add(box(roof, 0.012, h * 0.4, 0.0012, 0.009, h - 0.014 - h * 0.2, 0, 0));
    g.add(
      cyl(
        c.glass,
        { radiusTop: 0.0036, radiusBottom: 0.003, height: 0.008, radial: 8, openBottom: true },
        0,
        h + 0.004,
        0,
      ),
    );
    const cap = spun(trim, [0, 0.005, 0.0048, 0], 8);
    cap.position.y = h + 0.008;
    g.add(cap);
    mark(g, 'light', [new Vector3(0, h + 0.004, 0)]);
  }
  return g;
};

/** Builds one sign from its checked params and colours (a family builder). */
export const buildSign: FamilyBuilder = (p, c) => {
  const g = new Group();
  const h = p.height as number;
  const kind = p.kind as string;
  const { wood, wallAlt, trim, roof } = c.mats;
  const lights: Vector3[] = [];
  if (kind === 'board') {
    const w = 0.036;
    for (const x of [-1, 1]) g.add(box(wood, 0.003, h, 0.003, (x * w) / 2, h / 2, 0, 0, ['ny']));
    g.add(box(trim, w + 0.004, h * 0.48, 0.003, 0, h * 0.68, 0, 0.001));
    g.add(box(wallAlt, w - 0.002, h * 0.42, 0.0012, 0, h * 0.68, 0.0018, 0, ['nz']));
    g.add(box(roof, w + 0.01, 0.003, 0.009, 0, h + 0.0015, 0, 0.001));
    if (p.light) lights.push(new Vector3(0, h * 0.95, 0.008));
  } else if (kind === 'arrows') {
    g.add(
      cyl(
        wood,
        { radiusTop: 0.0018, radiusBottom: 0.0022, height: h, radial: 8, openBottom: true },
        0,
        h / 2,
        0,
      ),
    );
    const turn = c.rng.next() * Math.PI;
    for (let i = 0; i < 3; i++) {
      const arrow = new Group();
      const len = 0.024 - i * 0.003;
      arrow.add(box(i === 1 ? trim : wallAlt, len, 0.0062, 0.0018, len / 2 + 0.002, 0, 0, 0));
      const tip = box(i === 1 ? trim : wallAlt, 0.0045, 0.0045, 0.0018, len + 0.002, 0, 0, 0);
      tip.rotation.z = Math.PI / 4;
      arrow.add(tip);
      arrow.position.y = h * (0.92 - i * 0.16);
      arrow.rotation.y = turn + i * 2.2;
      g.add(arrow);
    }
    g.add(cyl(trim, { radiusTop: 0.0026, height: 0.003, radial: 8 }, 0, h + 0.0015, 0));
    if (p.light) lights.push(new Vector3(0, h + 0.006, 0));
  } else {
    g.add(
      cyl(
        wood,
        { radiusTop: 0.0018, radiusBottom: 0.0024, height: h, radial: 8, openBottom: true },
        0,
        h / 2,
        0,
      ),
    );
    g.add(box(wood, 0.026, 0.0024, 0.0024, 0.012, h - 0.004, 0, 0));
    for (const x of [0.008, 0.02])
      g.add(cyl(trim, { radiusTop: 0.0005, height: 0.006, radial: 4 }, x, h - 0.008, 0));
    g.add(box(trim, 0.019, 0.014, 0.0026, 0.014, h - 0.018, 0, 0.001));
    g.add(box(wallAlt, 0.016, 0.011, 0.001, 0.014, h - 0.018, 0.0016, 0, ['nz']));
    if (p.light) lights.push(new Vector3(0.024, h - 0.002, 0));
  }
  mark(g, 'light', lights);
  return g;
};

/** Flag cloth outline (x along the pole arm, y up), `L` long and `H` high. */
function clothOutline(kind: string, L: number, H: number): number[] {
  if (kind === 'pennant') return [0, 0, L, H * 0.5, 0, H];
  if (kind === 'swallowtail') return [0, 0, L, 0, L * 0.72, H * 0.5, L, H, 0, H];
  return [0, 0, L, 0, L, H, 0, H];
}

/** Builds one flag from its checked params and colours (a family builder). */
export const buildFlag: FamilyBuilder = (p, c) => {
  const g = new Group();
  const h = p.height as number;
  const L = p.cloth as number;
  const H = L * 0.62;
  const { trim, roof } = c.mats;
  footing(c, g, 0.007);
  g.add(
    cyl(
      trim,
      { radiusTop: 0.0014, radiusBottom: 0.002, height: h, radial: 8, openBottom: true },
      0,
      h / 2,
      0,
    ),
  );
  const ball = new Mesh(new SphereGeometry(0.0028, 8, 6), trim);
  ball.position.y = h + 0.002;
  g.add(ball);
  // The cloth: a thin cut shape with a wave that grows away from the pole.
  const geo = extrudeOutline(resample(clothOutline(p.kind as string, L, H), 40), { depth: 0.0012, bevel: 0 });
  const pos = geo.getAttribute('position') as BufferAttribute;
  const phase = c.rng.next() * Math.PI;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    pos.setZ(i, pos.getZ(i) + Math.sin((x / L) * Math.PI * 2 + phase) * 0.0035 * (x / L));
  }
  geo.computeVertexNormals();
  const cloth = new Mesh(boxUV(geo, 0.12), roof);
  cloth.position.set(0.0016, h - H - 0.002, 0);
  g.add(cloth);
  return g;
};

/** A dish of radius `r`, opening towards +y, `t` thick, as one closed turned shape. */
function dish(c: FamilyContext, r: number): Mesh {
  const d = r * 0.32;
  const t = 0.0015;
  const prof: number[] = [];
  // Top to bottom for spun: inner surface from the centre out, then the outer back in.
  for (let i = 0; i <= 5; i++) prof.push((r * i) / 5, t + d * (i / 5) ** 2);
  for (let i = 5; i >= 0; i--) prof.push((r * i) / 5, d * (i / 5) ** 2);
  // spun() turns the list around, so LatheGeometry gets the outer surface first: the loop runs
  // counter-clockwise in (r, y), which makes the faces point out.
  return spun(c.mats.metal, prof, radialOf(c, 20));
}

/** Builds one antenna from its checked params and colours (a family builder). */
export const buildAntenna: FamilyBuilder = (p, c) => {
  const g = new Group();
  const h = p.height as number;
  const kind = p.kind as string;
  const { metal, trim, stone } = c.mats;
  g.add(box(stone, 0.03, 0.006, 0.03, 0, 0.003, 0, 0.0015, ['ny']));
  const lights: Vector3[] = [];
  const mastH = kind === 'dish' ? 0 : h;
  if (mastH) {
    // Three legs leaning in, braced in a zigzag.
    const legs = 3;
    const rb = 0.011;
    const rt = 0.003;
    const at = (i: number, y: number) => {
      const a = (i / legs) * Math.PI * 2;
      const r = rb + (rt - rb) * (y / mastH);
      return new Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
    };
    const rod = (a: Vector3, b: Vector3, rad: number) => {
      const len = a.distanceTo(b);
      const m = cyl(trim, { radiusTop: rad, height: len, radial: 4 });
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize());
      g.add(m);
    };
    for (let i = 0; i < legs; i++) rod(at(i, 0.006), at(i, mastH), 0.0011);
    const steps = Math.max(3, Math.round(mastH / 0.03));
    for (let s = 0; s < steps; s++) {
      const y0 = 0.006 + ((mastH - 0.006) * s) / steps;
      const y1 = 0.006 + ((mastH - 0.006) * (s + 1)) / steps;
      for (let i = 0; i < legs; i++) rod(at(i, y0), at((i + 1) % legs, y1), 0.0006);
    }
    g.add(cyl(metal, { radiusTop: 0.0008, height: 0.03, radial: 5 }, 0, mastH + 0.015, 0));
    lights.push(new Vector3(0, mastH + 0.032, 0));
  }
  if (kind !== 'mast') {
    const r = p.dish as number;
    const y = kind === 'dish' ? 0.03 : h * 0.55;
    if (kind === 'dish')
      g.add(
        cyl(
          metal,
          { radiusTop: 0.004, radiusBottom: 0.006, height: y, radial: radialOf(c, 10), openBottom: true },
          0,
          y / 2,
          0,
        ),
      );
    const head = new Group();
    const bowl = dish(c, r);
    head.add(bowl);
    // Feed arm and horn at the focus.
    head.add(cyl(trim, { radiusTop: 0.0008, height: r * 0.62, radial: 4 }, 0, r * 0.31 + 0.002, 0));
    head.add(
      cyl(trim, { radiusTop: 0.0026, radiusBottom: 0.0016, height: 0.004, radial: 6 }, 0, r * 0.64, 0),
    );
    head.rotation.x = 0.75;
    head.position.set(0, y, kind === 'both' ? 0.008 : 0);
    g.add(head);
  }
  mark(g, 'light', lights);
  return g;
};

/** Builds one mailbox from its checked params and colours (a family builder). */
export const buildMailbox: FamilyBuilder = (p, c) => {
  const g = new Group();
  const k = p.size as number;
  const { metal, trim, wood, stone } = c.mats;
  if (p.kind === 'pillar') {
    const r = 0.011 * k;
    const h = 0.042 * k;
    g.add(
      cyl(
        stone,
        { radiusTop: r * 1.18, height: 0.004 * k, radial: radialOf(c, 16), bevel: 0.001, openBottom: true },
        0,
        0.002 * k,
        0,
      ),
    );
    g.add(
      cyl(
        metal,
        { radiusTop: r, height: h, radial: radialOf(c, 16), bevel: 0.0015, openTop: true, openBottom: true },
        0,
        0.004 * k + h / 2,
        0,
        true,
      ),
    );
    g.add(
      cyl(trim, { radiusTop: r * 1.08, height: 0.003 * k, radial: radialOf(c, 16) }, 0, 0.004 * k + h, 0),
    );
    const cap = spun(metal, [0, r * 0.75, r * 0.55, r * 0.6, r, 0.0005, r, 0], radialOf(c, 16));
    cap.position.y = 0.004 * k + h + 0.0015 * k;
    g.add(cap);
    // Letter slot and a plate.
    g.add(box(c.ink, r * 0.9, 0.0016 * k, 0.002, 0, 0.004 * k + h * 0.78, r - 0.0006, 0, ['nz']));
    g.add(box(trim, r * 0.8, r * 0.5, 0.0015, 0, 0.004 * k + h * 0.48, r - 0.0003, 0.0004, ['nz']));
  } else {
    const h = 0.034 * k;
    g.add(box(wood, 0.0036 * k, h, 0.0036 * k, 0, h / 2, 0, 0, ['ny']));
    const L = 0.022 * k;
    const r = 0.0062 * k;
    const body = new Group();
    body.add(box(metal, L, r, r * 2, 0, r / 2, 0, 0.0008, ['ny']));
    const top = cyl(
      metal,
      { radiusTop: r, height: L, radial: radialOf(c, 14), openTop: true, openBottom: true },
      0,
      r,
      0,
      true,
    );
    top.rotation.z = Math.PI / 2;
    top.scale.set(1, 1, 1);
    body.add(top);
    // Door at the front end, and the little flag on the side.
    const door = cyl(trim, { radiusTop: r, height: 0.0012 * k, radial: radialOf(c, 14) }, L / 2, r, 0);
    door.rotation.z = Math.PI / 2;
    body.add(door);
    body.add(box(trim, L / 2, r, 0.0012 * k, 0.003 * k, r * 1.6, r + 0.001 * k, 0));
    body.position.y = h;
    body.rotation.y = -Math.PI / 2;
    g.add(body);
  }
  return g;
};

/** Builds one birdhouse from its checked params and colours (a family builder). */
export const buildBirdhouse: FamilyBuilder = (p, c) => {
  const g = new Group();
  const h = p.height as number;
  const { wood, wallAlt, roof, trim } = c.mats;
  g.add(box(wood, 0.0034, h, 0.0034, 0, h / 2, 0, 0, ['ny']));
  const w = 0.016;
  const bh = 0.016;
  g.add(box(wood, 0.02, 0.002, 0.02, 0, h + 0.001, 0, 0.0008));
  g.add(box(wallAlt, w, bh, w, 0, h + 0.002 + bh / 2, 0, 0.001, ['ny']));
  const hole = cyl(
    c.ink,
    { radiusTop: 0.0032, height: 0.0008, radial: 10 },
    0,
    h + 0.002 + bh * 0.62,
    w / 2 + 0.0002,
  );
  hole.rotation.x = Math.PI / 2;
  g.add(hole);
  if (p.perch) {
    const perch = cyl(
      trim,
      { radiusTop: 0.0006, height: 0.006, radial: 5 },
      0,
      h + 0.002 + bh * 0.36,
      w / 2 + 0.003,
    );
    perch.rotation.x = Math.PI / 2;
    g.add(perch);
  }
  const top = h + 0.002 + bh;
  if (p.roof === 'round') {
    const r = cyl(
      roof,
      { radiusTop: w * 0.66, height: w * 1.22, radial: radialOf(c, 12), bevel: 0.001 },
      0,
      top,
      0,
    );
    r.rotation.x = Math.PI / 2;
    g.add(r);
  } else {
    const r = pyramid(roof, w * 1.3, w * 1.3, 0.011);
    r.position.y = top;
    g.add(r);
  }
  // A ring of trim under the eaves.
  const ring = new Mesh(new TorusGeometry(0.0009, 0.0005, 4, 6), trim);
  ring.position.set(0, top + 0.012, 0);
  g.add(ring);
  return g;
};
