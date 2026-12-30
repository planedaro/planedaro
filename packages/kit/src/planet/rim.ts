/**
 * The glow round a planet that is not a ball (0.4): a band of light that starts at the planet's
 * outline as the camera sees it, so it hugs an egg, a box or a mountain range. The outline is found
 * from points spread over the ground: the farthest one in every direction round the planet's centre
 * in the picture. It is worked out again only when the camera or the planet turned.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Vector3,
  type Camera,
} from 'three';
import type { Surface } from '../mixer/surface';

/** Directions round the outline, and steps from it outwards. */
const COLUMNS = 96;
const STEPS = [-0.05, -0.012, 0, 0.015, 0.035, 0.06, 0.1, 0.15, 0.22, 0.3] as const;
/** Points spread over the ground. */
const POINTS = 4000;

export interface Rim {
  object: Mesh<BufferGeometry, MeshBasicMaterial>;
  material: MeshBasicMaterial;
  triangles: number;
  update(camera: Camera): void;
}

/** Builds the glow of `color` round a surface; `strength` 0..1. */
export function makeRim(s: Surface, color: Color, strength: number): Rim {
  const spots = new Float64Array(POINTS * 3);
  for (let i = 0; i < POINTS; i++) {
    // An even spiral over the ball (a Fibonacci lattice).
    const y = 1 - (2 * (i + 0.5)) / POINTS;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.399963229728653;
    const x = r * Math.cos(a);
    const z = r * Math.sin(a);
    const t = s.top([x, y, z]);
    spots.set([x * t, y * t, z * t], i * 3);
  }
  const rows = STEPS.length;
  const position = new BufferAttribute(new Float32Array(COLUMNS * rows * 3), 3);
  const shade = new Float32Array(COLUMNS * rows * 4);
  const index: number[] = [];
  for (let i = 0; i < COLUMNS; i++)
    for (let j = 0; j < rows; j++) {
      const d = STEPS[j]!;
      // The light fades by its opacity, not by a darker colour: added to a picture both look the
      // same, but in a transparent one a dark colour that still covers would draw a black ring.
      const k = j === rows - 1 ? 0 : d < -0.03 ? 0 : d < 0 ? 0.6 : Math.exp(-d * 20);
      shade.set([color.r, color.g, color.b, k], (i * rows + j) * 4);
      if (j + 1 === rows) continue;
      const a = i * rows + j;
      const b = ((i + 1) % COLUMNS) * rows + j;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', position);
  g.setAttribute('color', new BufferAttribute(shade, 4));
  g.setIndex(index);
  const material = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: strength,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false,
  });
  material.name = 'air-glow';
  const object = new Mesh(g, material);
  object.name = 'air-glow';
  object.userData.noExport = true;
  object.userData.castShadow = false;
  object.renderOrder = -1;
  object.frustumCulled = false;

  const eye = new Vector3();
  const seen = new Vector3(Infinity, 0, 0);
  const out = new Vector3();
  const right = new Vector3();
  const up = new Vector3();
  const lastUp = new Vector3();
  const far = new Float64Array(COLUMNS);
  const even = new Float64Array(COLUMNS);
  return {
    object,
    material,
    triangles: index.length / 3,
    update(camera) {
      object.updateWorldMatrix(true, false);
      object.worldToLocal(eye.setFromMatrixPosition(camera.matrixWorld));
      up.setFromMatrixColumn(camera.matrixWorld, 1);
      up.add(out.setFromMatrixPosition(camera.matrixWorld));
      object.worldToLocal(up).sub(eye).normalize();
      if (eye.distanceToSquared(seen) < 1e-6 && up.distanceToSquared(lastUp) < 1e-6) return;
      seen.copy(eye);
      lastUp.copy(up);
      const distance = eye.length();
      if (distance < s.max * 1.01) return;
      out.copy(eye).divideScalar(distance);
      right.crossVectors(up, out).normalize();
      up.crossVectors(out, right);
      // Everything is projected onto the plane through the centre that faces the camera.
      far.fill(0);
      for (let i = 0; i < POINTS * 3; i += 3) {
        const x = spots[i]!;
        const y = spots[i + 1]!;
        const z = spots[i + 2]!;
        const near = distance - (x * out.x + y * out.y + z * out.z);
        const k = distance / near;
        const a = (x * right.x + y * right.y + z * right.z) * k;
        const b = (x * up.x + y * up.y + z * up.z) * k;
        const r = Math.sqrt(a * a + b * b);
        const c = Math.round((Math.atan2(b, a) / (Math.PI * 2)) * COLUMNS + COLUMNS) % COLUMNS;
        if (r > far[c]!) far[c] = r;
      }
      for (let i = 0; i < COLUMNS; i++) {
        const a = far[(i + COLUMNS - 1) % COLUMNS]!;
        const b = far[(i + 1) % COLUMNS]!;
        even[i] = (a + 2 * far[i]! + b) / 4;
      }
      for (let i = 0; i < COLUMNS; i++) {
        const t = (i / COLUMNS) * Math.PI * 2;
        const x = Math.cos(t);
        const y = Math.sin(t);
        for (let j = 0; j < rows; j++) {
          const r = even[i]! + STEPS[j]!;
          position.setXYZ(
            i * rows + j,
            (right.x * x + up.x * y) * r,
            (right.y * x + up.y * y) * r,
            (right.z * x + up.z * y) * r,
          );
        }
      }
      position.needsUpdate = true;
    },
  };
}
