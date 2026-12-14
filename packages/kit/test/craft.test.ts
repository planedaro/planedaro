import { describe, expect, it } from 'vitest';
import { Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { bake, sinkFor, surfaceMatrix, surfacePoint, weather } from '../src/craft/index';
import { roundedBox } from '../src/shapes/index';

describe('placement', () => {
  it('maps recipe coordinates to the sphere', () => {
    expect(surfacePoint(0, 0.5, 1).distanceTo(new Vector3(0, 0, 1))).toBeLessThan(1e-9);
    expect(surfacePoint(0, 1, 1).y).toBeCloseTo(1);
    expect(surfacePoint(0.25, 0.5, 2).x).toBeCloseTo(2);
  });
  it('stands objects upright along the normal', () => {
    const m = surfaceMatrix(0.1, 0.7, 0.95, 0.2);
    const up = new Vector3(0, 1, 0).transformDirection(m);
    expect(up.distanceTo(surfacePoint(0.1, 0.7, 1))).toBeLessThan(1e-6);
  });
  it('sinks wide objects so their edges touch the ground', () => {
    expect(sinkFor(0.1, 0.95)).toBeLessThan(0);
    expect(sinkFor(0, 0.95)).toBe(-0);
  });
});

describe('bake', () => {
  it('merges static meshes per material and leaves moving ones', () => {
    const root = new Group();
    const a = new MeshStandardMaterial();
    const b = new MeshStandardMaterial();
    for (let i = 0; i < 5; i++) {
      const m = new Mesh(roundedBox(0.1, 0.1, 0.1), i < 3 ? a : b);
      m.position.x = i;
      root.add(m);
    }
    const moving = new Mesh(roundedBox(0.1, 0.1, 0.1), a);
    moving.userData.moving = true;
    root.add(moving);
    const s = bake(root);
    expect(s.before).toBe(6);
    expect(s.after).toBe(3);
    expect(root.children.filter((c) => c.name === 'baked')).toHaveLength(2);
    expect(root.children).toContain(moving);
  });
});

describe('weather', () => {
  it('adds darker vertex colours lower down', () => {
    const g = weather(roundedBox(0.2, 0.2, 0.2), { amount: 1, seed: 1 });
    const c = g.getAttribute('color');
    const p = g.getAttribute('position');
    let low = 0;
    let high = 0;
    let nl = 0;
    let nh = 0;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) < -0.05) {
        low += c.getX(i);
        nl++;
      } else if (p.getY(i) > 0.05) {
        high += c.getX(i);
        nh++;
      }
    }
    expect(low / nl).toBeLessThan(high / nh);
  });
});
