/**
 * K15b events: black hole, eclipse, meteors, a day in seconds, fireworks, card.
 *
 * What is new next to K15a: things in the sky (`makeEventProps`) and a night that falls and lifts
 * during the event (`BuiltPlanet.night`). Both must be gone, exactly, when the event is over.
 */
import { describe, expect, it } from 'vitest';
import { Mesh, MeshStandardMaterial, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { examplePlanet, mixPlanet } from '../src/mixer/index';
import { EVENTS } from '../src/core/index';
import { en, tr } from '../src/locales/index';
import {
  bodyMove,
  bodyRest,
  buildPlanet,
  eventNight,
  eventSeconds,
  pieceMove,
  pieceRest,
  type MaterialSource,
} from '../src/planet/index';
import { BURSTS, HOLE_AT, METEORS } from '../src/planet/event-props';

const materials: MaterialSource = async () => new MeshStandardMaterial();
const base = examplePlanet();
const plain = mixPlanet({ seed: 5, mix: base.mix, palette: base.palette }).recipe;
const NEW = ['black-hole', 'eclipse', 'meteors', 'day-night', 'fireworks', 'card-out'] as const;
const DARK = ['eclipse', 'day-night', 'fireworks'] as const;
const at = (kind: string, u: number) => u * eventSeconds(kind);

describe('the night of an event', () => {
  for (const own of [0, 0.45, 1]) {
    it(`is the planet's own (${own}) before, at both ends, after and when calm`, () => {
      for (const kind of EVENTS) {
        const len = eventSeconds(kind);
        for (const t of [-1, 0, len, len + 1]) expect(eventNight(kind, t, own, false)).toBe(own);
        expect(eventNight(kind, 0.6, own, true)).toBe(own);
      }
      expect(eventNight(undefined, 1, own, false)).toBe(own);
    });
  }

  it('falls in an eclipse and under fireworks, and never leaves 0..1', () => {
    expect(eventNight('eclipse', at('eclipse', 0.53), 0, false)).toBe(1);
    expect(eventNight('fireworks', at('fireworks', 0.5), 0, false)).toBeCloseTo(0.85, 6);
    for (const kind of EVENTS)
      for (const own of [0, 0.45, 1])
        for (let u = 0; u <= 1; u += 0.02) {
          const n = eventNight(kind, at(kind, u), own, false);
          expect(n).toBeGreaterThanOrEqual(0);
          expect(n).toBeLessThanOrEqual(1);
        }
  });

  it('a day in seconds goes to the other side: night by day, day by night', () => {
    expect(eventNight('day-night', at('day-night', 0.5), 0, false)).toBe(1);
    expect(eventNight('day-night', at('day-night', 0.5), 1, false)).toBe(0);
  });

  it('has no jump: a hundredth of the event changes it by little', () => {
    for (const kind of DARK) {
      let last = eventNight(kind, 0, 0, false);
      for (let u = 0; u <= 1.0001; u += 0.01) {
        const n = eventNight(kind, at(kind, u), 0, false);
        expect(Math.abs(n - last)).toBeLessThan(0.15);
        last = n;
      }
    }
  });
});

describe('the motion of the new events', () => {
  const piece = (up: Vector3, seed: number) => ({ pivot: up.clone(), up: up.clone(), seed });

  it('the black hole takes every object, wherever it stands', () => {
    const t = at('black-hole', 0.66);
    for (const [i, up] of [
      new Vector3(0, 1, 0),
      new Vector3(1, 0, 0),
      new Vector3(0, -1, 0),
      new Vector3(-0.6, 0, 0.8),
    ].entries()) {
      const p = piece(up, i + 1);
      const m = pieceMove('black-hole', t, p, 1, false, pieceRest());
      expect(m.scale).toBeLessThan(0.01);
      expect(p.pivot.clone().add(m.offset).distanceTo(HOLE_AT)).toBeLessThan(0.05);
    }
  });

  it('objects never go under the ground on their way to the black hole', () => {
    for (let i = 0; i < 40; i++) {
      const y = 1 - (2 * (i + 0.5)) / 40;
      const r = Math.sqrt(1 - y * y);
      const p = piece(new Vector3(Math.cos(i * 2.4) * r, y, Math.sin(i * 2.4) * r), i);
      for (let u = 0; u <= 1; u += 0.02) {
        const m = pieceMove('black-hole', at('black-hole', u), p, 1, false, pieceRest());
        expect(p.pivot.clone().add(m.offset).length()).toBeGreaterThan(0.999);
      }
    }
  });

  it('an object hops when a meteor lands beside it, not before the first one falls', () => {
    const m = METEORS[0]!;
    const p = piece(m.to, 3);
    const hop = (u: number) =>
      pieceMove('meteors', at('meteors', u), p, 1, false, pieceRest()).offset.length();
    expect(hop(m.lands - 0.01)).toBe(0);
    expect(hop(m.lands + 0.05)).toBeGreaterThan(0.05);
  });

  it('meteors land on the planet from above it, and all of them within the event', () => {
    for (const m of METEORS) {
      expect(m.to.length()).toBeCloseTo(1, 6);
      expect(m.from.dot(m.to)).toBeGreaterThan(0);
      // Falls for 0.12 before landing, its ring of light runs for 0.1 after.
      expect(m.lands - 0.12).toBeGreaterThan(0);
      expect(m.lands + 0.1).toBeLessThan(1);
    }
  });

  it('every firework goes up, bursts above the ground and is out before the end', () => {
    for (const b of BURSTS) {
      expect(b.at.length() - b.size).toBeGreaterThan(1);
      expect(b.when - 0.13).toBeGreaterThan(0);
      expect(b.when + 0.24).toBeLessThan(1);
    }
  });

  it('the card swallows the planet and gives it back', () => {
    const size = (u: number) => bodyMove('card-out', at('card-out', u), 1, false, bodyRest()).scale;
    expect(size(0.4)).toBeLessThan(0.01);
    expect(size(0.95)).toBe(1);
  });
});

describe('a built planet with a new event', () => {
  for (const kind of NEW) {
    it(`${kind}: its things are there during the event only, light, and never exported`, async () => {
      const before = await buildPlanet(plain, { materials });
      const p = await buildPlanet({ ...plain, event: kind }, { materials });
      const props = p.object.getObjectByName('event-props')!;
      expect(props.visible).toBe(false);
      p.seek({ show: at(kind, 0.5) });
      expect(props.visible).toBe(true);
      let meshes = 0;
      props.traverse((o) => {
        if (!(o as Mesh).isMesh) return;
        meshes++;
        expect(o.userData.noExport).toBe(true);
        expect(o.castShadow).toBe(false);
      });
      expect(meshes).toBeGreaterThan(0);
      const added = p.stats.triangles - before.stats.triangles;
      expect(added).toBeGreaterThan(0);
      expect(added).toBeLessThan(5000);
      expect(p.stats.overBudget).toBe(before.stats.overBudget);
      p.seek({ show: eventSeconds(kind) + 0.01 });
      expect(props.visible).toBe(false);
      before.dispose();
      p.dispose();
    });
  }

  it('night falls and lifts with the event, back to exactly the mood it had', async () => {
    const p = await buildPlanet({ ...plain, event: 'eclipse' }, { materials });
    p.setNight(0.25);
    expect(p.night).toBe(0.25);
    p.seek({ show: at('eclipse', 0.53) });
    expect(p.night).toBe(1);
    p.seek({ show: eventSeconds('eclipse') + 0.01 });
    expect(p.night).toBe(0.25);
    p.dispose();
  });

  it('a day in seconds has the sun up while it is light and the moon while it is dark', async () => {
    const p = await buildPlanet({ ...plain, event: 'day-night' }, { materials });
    const props = p.object.getObjectByName('event-props')!;
    // Children in order: sun, its rays, moon, its shine.
    const higher = () => (props.children[0]!.position.y > props.children[2]!.position.y ? 'sun' : 'moon');
    for (const own of [0, 1]) {
      p.setNight(own);
      for (const u of [0.1, 0.5, 0.9]) {
        p.seek({ show: at('day-night', u) });
        expect(higher()).toBe(p.night > 0.5 ? 'moon' : 'sun');
      }
      p.seek({ show: -1 });
    }
    p.dispose();
  });

  it('calm: nothing in the sky, no sudden dark', async () => {
    for (const kind of NEW) {
      const p = await buildPlanet({ ...plain, event: kind }, { materials, calmEvents: true });
      expect(p.object.getObjectByName('event-props')).toBeUndefined();
      p.seek({ show: 0.6 });
      expect(p.night).toBe(0);
      p.dispose();
    }
  });

  it('the sun and moon face the camera whichever way the planet has turned', async () => {
    const p = await buildPlanet({ ...plain, event: 'eclipse' }, { materials });
    const camera = new PerspectiveCamera();
    camera.position.set(2, 1, 3);
    camera.lookAt(0, 0, 0);
    p.object.rotation.set(0.2, 1.7, 0);
    p.seek({ show: at('eclipse', 0.5) });
    p.update(0, camera, false, 0);
    const props = p.object.getObjectByName('event-props')!;
    p.object.updateMatrixWorld(true);
    expect(props.getWorldQuaternion(new Quaternion()).angleTo(camera.quaternion)).toBeLessThan(1e-6);
    p.dispose();
  });
});

it('every event has a name in both languages', () => {
  for (const e of EVENTS) {
    expect(en.names.events[e]).toBeTruthy();
    expect(tr.names.events[e]).toBeTruthy();
  }
});
