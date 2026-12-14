/**
 * Tower / water tower: a plated shaft with brass bands and rivets, a door and slit windows,
 * topped by a riveted tank, a dome or a glazed lookout. Local space: y up, front +z.
 */
import { Group, Mesh, TorusGeometry, Vector3 } from 'three';
import { box, circle, cyl, dome, mark, radialOf, rivetStep, spun, type FamilyBuilder } from './parts';

/** Builds one tower from its checked params and colours (a family builder). */
export const buildTower: FamilyBuilder = (p, c) => {
  const g = new Group();
  const r = p.radius as number;
  const hb = p.height as number;
  const radial = radialOf(c, p.shape === 'round' ? 28 : 8);
  const { metal, trim, stone, wood } = c.mats;
  const step = rivetStep(c.style);
  const rivets: Vector3[] = [];
  const lights: Vector3[] = [];
  const ring = (radius: number, y: number) =>
    rivets.push(...circle(radius, y, Math.max(8, Math.round((Math.PI * 2 * radius) / step))));

  g.add(cyl(stone, { radiusTop: r * 1.28, height: 0.022, radial, bevel: 0.003 }, 0, 0.011, 0));
  g.add(
    cyl(
      metal,
      { radiusTop: r * 0.94, radiusBottom: r, height: hb, radial, bevel: 0.004 },
      0,
      hb / 2,
      0,
      true,
    ),
  );

  const bands = c.style.form.bands === 'band' ? (p.bands as number) : 0;
  for (let i = 0; i < bands; i++) {
    const y = 0.04 + ((hb - 0.05) * i) / Math.max(1, bands - 1);
    const rr = r * (1 - 0.06 * (y / hb)) * 1.035;
    g.add(cyl(trim, { radiusTop: rr, height: 0.008, radial, bevel: 0.002 }, 0, y, 0));
    ring(rr + 0.002, y);
  }

  // Door and two slit windows on the front.
  g.add(box(stone, 0.034, 0.052, 0.012, 0, 0.022 + 0.026, r * 0.96, 0.002));
  g.add(box(wood, 0.024, 0.044, 0.01, 0, 0.022 + 0.023, r * 0.99, 0.002));
  for (const t of [0.45, 0.72]) {
    const y = hb * t;
    const rr = r * (1 - 0.06 * t);
    g.add(box(trim, 0.017, 0.036, 0.006, 0, y, rr - 0.001, 0.0015));
    g.add(box(c.rng.chance(0.7) ? c.glass : c.darkGlass, 0.011, 0.03, 0.006, 0, y, rr + 0.0015, 0.001));
  }

  const top = hb;
  const kind = c.style.form.tops[p.top as 'tank' | 'dome' | 'lookout'];
  if (kind === 'spire') {
    // A tall cone on a ring: crystal and paper towers.
    g.add(cyl(trim, { radiusTop: r * 1.12, height: 0.01, radial }, 0, top + 0.005, 0));
    const cone = spun(metal, [0, Math.min(0.13, r * 2.6), r * 1.08, 0], radial);
    cone.position.y = top + 0.01;
    g.add(cone);
    lights.push(new Vector3(0, top + 0.01 + Math.min(0.13, r * 2.6) + 0.008, 0));
  } else if (kind === 'stepped') {
    // Setback drums with gold rings, then a needle (art deco).
    let y = top;
    let rr = r * 1.05;
    for (let i = 0; i < 3; i++) {
      const h = 0.022 - i * 0.004;
      g.add(cyl(metal, { radiusTop: rr, height: h, radial, bevel: 0 }, 0, y + h / 2, 0));
      g.add(cyl(trim, { radiusTop: rr * 1.04, height: 0.004, radial, bevel: 0 }, 0, y + h, 0));
      y += h;
      rr *= 0.72;
    }
    const needle = spun(trim, [0, 0.05, rr * 0.9, 0], radial);
    needle.position.y = y;
    g.add(needle);
    lights.push(new Vector3(0, y + 0.058, 0));
  } else if (kind === 'tank') {
    const tr = r * 1.55;
    const th = 0.075;
    g.add(cyl(trim, { radiusTop: tr * 0.9, radiusBottom: r, height: 0.016, radial }, 0, top + 0.008, 0));
    g.add(cyl(metal, { radiusTop: tr, height: th, radial, bevel: 0.006 }, 0, top + 0.016 + th / 2, 0, true));
    for (const y of [top + 0.026, top + 0.006 + th]) {
      g.add(cyl(trim, { radiusTop: tr * 1.02, height: 0.006, radial }, 0, y, 0));
      ring(tr * 1.03, y);
    }
    const cone = spun(metal, [0, 0.05, tr * 1.08, 0], radial);
    cone.position.y = top + 0.016 + th;
    g.add(cone);
    g.add(cyl(trim, { radiusTop: 0.003, height: 0.03, radial: 8 }, 0, top + 0.016 + th + 0.06, 0));
  } else if (kind === 'dome') {
    g.add(cyl(trim, { radiusTop: r * 1.08, height: 0.01, radial }, 0, top, 0));
    const cap = dome(metal, r * 1.02, 8, radial);
    cap.position.y = top + 0.004;
    g.add(cap);
    g.add(cyl(trim, { radiusTop: 0.0035, height: 0.03, radial: 8 }, 0, top + r + 0.018, 0));
    lights.push(new Vector3(0, top + r + 0.038, 0));
  } else {
    const br = r * 1.55;
    g.add(cyl(stone, { radiusTop: br, height: 0.01, radial, bevel: 0.003 }, 0, top + 0.005, 0));
    const posts = circle(br * 0.94, top + 0.021, 12);
    for (const pt of posts)
      g.add(cyl(trim, { radiusTop: 0.0018, height: 0.022, radial: 6, bevel: 0.0008 }, pt.x, pt.y, pt.z));
    const rail = new Mesh(new TorusGeometry(br * 0.94, 0.0022, 5, 28), trim);
    rail.rotation.x = Math.PI / 2;
    rail.position.y = top + 0.032;
    g.add(rail);
    g.add(cyl(c.glass, { radiusTop: r * 0.85, height: 0.042, radial, bevel: 0.002 }, 0, top + 0.031, 0));
    const roof = spun(metal, [0, 0.045, r * 1.25, 0], radial);
    roof.position.y = top + 0.052;
    g.add(roof);
    g.add(cyl(trim, { radiusTop: 0.003, height: 0.026, radial: 8 }, 0, top + 0.108, 0));
    lights.push(new Vector3(0, top + 0.031, r * 0.9));
  }
  mark(g, 'rivet', rivets);
  mark(g, 'light', lights);
  return g;
};
