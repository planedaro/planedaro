/**
 * The galaxy centre draws next to 100 planets in the overview, whose whole budget is 50 draw
 * calls (lab e2e). Repeated pieces of a centre are merged or instanced, so every combination of
 * core × crown × surround stays at or under `CENTER_MAX_DRAWS` calls.
 *
 * Instanced pieces keep their pose in per-instance buffers, not in object matrices, so the pose
 * check here also reads those buffers (glow places, sizes, colours and instance matrices).
 */
import { describe, expect, it } from 'vitest';
import type { InstancedMesh, Object3D } from 'three';
import { CENTER_MAX_DRAWS, makeCenter } from '../src/galaxy/center';
import { GALAXY_CORES, GALAXY_CROWNS, GALAXY_SURROUNDS, type GalaxyCenter } from '../src/core/galaxy';

const ALL: GalaxyCenter[] = GALAXY_CORES.flatMap((core) =>
  GALAXY_CROWNS.flatMap((crown) =>
    GALAXY_SURROUNDS.map((surround) => ({ core, crown, surround, color: '#ffcf70', accent: '#7fa8ff' })),
  ),
);

/** Objects the renderer draws: meshes (instanced ones once), sprites (batches once), points, lines. */
function draws(root: Object3D): number {
  let n = 0;
  root.traverse((o) => {
    const d = o as Object3D & { isMesh?: boolean; isSprite?: boolean; isPoints?: boolean; isLine?: boolean };
    if (o.visible && (d.isMesh || d.isSprite || d.isPoints || d.isLine)) n++;
  });
  return n;
}

/** Everything that places what is drawn: world matrices, instance matrices and instanced buffers. */
function pose(root: Object3D): number[] {
  const out: number[] = [];
  const q = (x: number) => Math.round(x * 1e5);
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    out.push(...o.matrixWorld.elements.map(q));
    const im = o as InstancedMesh;
    if (im.isInstancedMesh) out.push(...Array.from(im.instanceMatrix.array, q));
    const nodes = (o as { material?: { positionNode?: unknown; scaleNode?: unknown } }).material;
    for (const node of [nodes?.positionNode, nodes?.scaleNode]) {
      const attr = (node as { value?: { isInstancedBufferAttribute?: boolean; array: ArrayLike<number> } })
        ?.value;
      if (attr?.isInstancedBufferAttribute) out.push(...Array.from(attr.array, q));
    }
  });
  return out;
}

/** Upload counters of the per-instance buffers (each `needsUpdate = true` raises one). */
function versions(root: Object3D): number[] {
  const out: number[] = [];
  root.traverse((o) => {
    const im = o as InstancedMesh;
    if (im.isInstancedMesh) out.push(im.instanceMatrix.version);
    // Glow batches only: a sprite cloud (dust) keeps its dots and turns as a whole.
    const nodes = (o as { material?: { positionNode?: unknown; scaleNode?: unknown } }).material;
    if (!nodes?.scaleNode) return;
    for (const node of [nodes?.positionNode, nodes?.scaleNode]) {
      const attr = (node as { value?: { isInstancedBufferAttribute?: boolean; version: number } })?.value;
      if (attr?.isInstancedBufferAttribute) out.push(attr.version);
    }
  });
  return out;
}

describe('galaxy centre draw calls', () => {
  it(`every core × crown × surround draws in at most ${CENTER_MAX_DRAWS} calls`, () => {
    const over: string[] = [];
    let worst = 0;
    for (const spec of ALL) {
      const c = makeCenter(spec, 3);
      c.update(12.5);
      const n = draws(c.object);
      worst = Math.max(worst, n);
      if (n > CENTER_MAX_DRAWS) over.push(`${spec.core}/${spec.crown}/${spec.surround}: ${n}`);
      c.dispose();
    }
    expect(over).toEqual([]);
    // Before merging and instancing (0.1.0) the worst centre drew 65 calls.
    expect(worst).toBeLessThanOrEqual(CENTER_MAX_DRAWS);
  });

  it('instanced pieces pose from time too: the same moment looks the same however it was reached', () => {
    for (const spec of ALL) {
      const a = makeCenter(spec, 11);
      const b = makeCenter(spec, 11);
      for (let t = 0; t <= 6; t += 0.75) a.update(t);
      b.update(6);
      // Moved instances must also reach the GPU: every per-instance buffer was marked for upload.
      const before = versions(b.object);
      b.update(7);
      versions(b.object).forEach((v, i) =>
        expect(v, `${spec.core}/${spec.crown}/${spec.surround}`).toBeGreaterThan(before[i]!),
      );
      b.update(6);
      expect(pose(a.object), `${spec.core}/${spec.crown}/${spec.surround}`).toEqual(pose(b.object));
      // A show moves the instances as well, and they come back when it ends.
      const rest = pose(b.object);
      b.poke();
      b.tick(1.5);
      expect(pose(b.object), `${spec.core}/${spec.crown}/${spec.surround} in a show`).not.toEqual(rest);
      while (b.tick(0.5));
      expect(pose(b.object), `${spec.core}/${spec.crown}/${spec.surround} after the show`).toEqual(rest);
      a.dispose();
      b.dispose();
    }
  });
});
