/**
 * Faces the whole planet can wear: eyes, a mouth and rosy cheeks on the front of the hull. They are
 * accessories with a place of their own (`features`), so a smiling planet can also wear a hat and
 * glasses. The accessory's colour is the colour of the cheeks.
 */
import { Group, Mesh, SphereGeometry, Vector3, type Material } from 'three';
import type { AccessoryKit, AccessorySpec } from '../../planet/accessories';
import { boxUV, tube } from '../../shapes/index';

const EYE = { lon: 0.245, lat: 0.19 };

/** The unit direction at (lon, lat) radians, seen from the front. */
const dir = (lon: number, lat: number) =>
  new Vector3(Math.sin(lon) * Math.cos(lat), Math.sin(lat), Math.cos(lon) * Math.cos(lat));

/** A smooth button lying on the hull at (lon, lat): `w` × `h` wide and high, `d` thick. */
function button(
  g: Group,
  k: AccessoryKit,
  m: Material,
  lon: number,
  lat: number,
  w: number,
  h: number,
  d: number,
  lift = 0,
): void {
  const geo = new SphereGeometry(1, 20, 12);
  geo.scale(w * k.R, h * k.R, d * k.R);
  const o = new Mesh(boxUV(geo, 0.25), m);
  const n = dir(lon, lat);
  o.position.copy(n).multiplyScalar(k.rr + lift * k.R);
  o.lookAt(n.clone().multiplyScalar(k.rr * 2));
  g.add(o);
}

/** A line drawn on the hull through (lon, lat) points. */
function line(g: Group, k: AccessoryKit, m: Material, points: [number, number][], r: number): void {
  const pts: number[] = [];
  for (const [lon, lat] of points) {
    const v = dir(lon, lat).multiplyScalar(k.rr + r * k.R * 0.4);
    pts.push(v.x, v.y, v.z);
  }
  g.add(new Mesh(boxUV(tube(pts, { radius: r * k.R, radialSegments: 8, segments: 26 }), 0.25), m));
  // Round ends.
  for (const [lon, lat] of [points[0]!, points[points.length - 1]!]) {
    const cap = new Mesh(boxUV(new SphereGeometry(r * k.R, 8, 6), 0.25), m);
    cap.position.copy(dir(lon, lat)).multiplyScalar(k.rr + r * k.R * 0.4);
    g.add(cap);
  }
}

const curve = (w: number, y: number, bend: number, x = 0): [number, number][] =>
  [-1, -0.5, 0, 0.5, 1].map((u) => [x + u * w, y + bend * (u * u - 1)]);

const INK = '#2b2430';
const LIGHT = '#fffaf2';

function eyes(g: Group, k: AccessoryKit): void {
  const ink = k.paint(INK);
  const light = k.paint(LIGHT);
  for (const s of [-1, 1]) {
    button(g, k, ink, s * EYE.lon, EYE.lat, 0.066, 0.092, 0.03);
    button(g, k, light, s * EYE.lon + 0.022, EYE.lat + 0.036, 0.022, 0.026, 0.012, 0.026);
  }
}

const cheeks = (g: Group, k: AccessoryKit) => {
  for (const s of [-1, 1]) button(g, k, k.main, s * 0.52, 0.02, 0.085, 0.052, 0.014);
};

/** What stands where the face is would hide it: eyes, cheeks and mouth keep their ground free. */
const covers = (v: Vector3): boolean =>
  v.z > 0 && Math.abs(Math.atan2(v.x, v.z)) < 0.66 && v.y > -0.26 && v.y < 0.38;

const spec = (id: string, build: AccessorySpec['build']): AccessorySpec => ({
  id,
  places: ['features'],
  color: '#f08a98',
  build,
  covers,
});

/** The four faces of the pack. */
export const FACES: AccessorySpec[] = [
  spec('face-smile', (g, k) => {
    eyes(g, k);
    cheeks(g, k);
    line(g, k, k.paint(INK), curve(0.13, -0.02, 0.075), 0.014);
  }),
  spec('face-sleepy', (g, k) => {
    const ink = k.paint(INK);
    for (const s of [-1, 1]) line(g, k, ink, curve(0.085, EYE.lat, 0.05, s * EYE.lon), 0.014);
    cheeks(g, k);
    button(g, k, ink, 0, -0.03, 0.028, 0.034, 0.016);
  }),
  spec('face-wink', (g, k) => {
    const ink = k.paint(INK);
    button(g, k, ink, -EYE.lon, EYE.lat, 0.066, 0.092, 0.03);
    button(g, k, k.paint(LIGHT), -EYE.lon + 0.022, EYE.lat + 0.036, 0.022, 0.026, 0.012, 0.026);
    line(g, k, ink, curve(0.085, EYE.lat - 0.02, -0.055, EYE.lon), 0.014);
    cheeks(g, k);
    line(g, k, ink, curve(0.13, -0.02, 0.075), 0.014);
    button(g, k, k.main, 0.045, -0.105, 0.034, 0.04, 0.02);
  }),
  spec('face-wow', (g, k) => {
    eyes(g, k);
    cheeks(g, k);
    button(g, k, k.paint(INK), 0, -0.05, 0.05, 0.064, 0.016);
    button(g, k, k.main, 0, -0.08, 0.03, 0.026, 0.012, 0.01);
  }),
];
