/**
 * K15 events: the recipe field, the motion maths and what a built planet does with them.
 *
 * The promises checked here: a planet without an event is exactly what it was before events
 * existed (recipe, share code, build); every event starts and ends exactly at rest; the show's
 * cues and finale follow the event; after the event every vertex is back where it was.
 */
import { describe, expect, it } from 'vitest';
import { Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { EVENTS, validatePlanet, type PlanetRecipe } from '../src/core/index';
import { decodePlanet, encodePlanet } from '../src/core/codec';
import { examplePlanet, mixPlanet } from '../src/mixer/index';
import {
  CALM_EVENT_SECONDS,
  EVENT_SECONDS,
  bodyMove,
  bodyRest,
  buildPlanet,
  eventSeconds,
  pieceMove,
  pieceRest,
  type BuiltPlanet,
  type MaterialSource,
} from '../src/planet/index';

const materials: MaterialSource = async () => new MeshStandardMaterial();
const base = examplePlanet();
const R = 1;

/** Every vertex of the planet's merged static meshes, in order. */
function staticVertices(p: BuiltPlanet): number[] {
  const out: number[] = [];
  p.object.getObjectByName('site')!.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh) out.push(...(m.geometry.getAttribute('position').array as Float32Array));
  });
  return out;
}

describe('event in the recipe', () => {
  it('lists the four first events', () => {
    expect([...EVENTS]).toEqual([
      'shatter',
      'atomize',
      'sprout',
      'quake',
      'black-hole',
      'eclipse',
      'meteors',
      'day-night',
      'fireworks',
      'card-out',
    ]);
    for (const e of EVENTS) expect(EVENT_SECONDS[e]).toBeGreaterThan(1);
  });

  it('a planet without an event has no event field and the same share code', async () => {
    const r = validatePlanet(base).recipe;
    expect('event' in r).toBe(false);
    const withEmpty = validatePlanet({ ...base, event: '' });
    expect('event' in withEmpty.recipe).toBe(false);
    expect(withEmpty.warnings).toEqual([]);
    expect((await encodePlanet(withEmpty.recipe)).code).toBe((await encodePlanet(r)).code);
  });

  it('keeps a known event and drops an unknown one with a warning', async () => {
    const ok = validatePlanet({ ...base, event: 'atomize' });
    expect(ok.recipe.event).toBe('atomize');
    expect(ok.warnings).toEqual([]);
    const bad = validatePlanet({ ...base, event: 'explode-forever' });
    expect('event' in bad.recipe).toBe(false);
    expect(bad.warnings.join(' ')).toContain('unknown event');
    const code = (await encodePlanet(ok.recipe)).code;
    expect((await decodePlanet(code))!.recipe.event).toBe('atomize');
  });
});

describe('event motion', () => {
  const piece = { pivot: new Vector3(0, R, 0), up: new Vector3(0, 1, 0), seed: 7 };
  const atRest = (kind: string, t: number, calm = false) => {
    const m = pieceMove(kind, t, piece, R, calm, pieceRest());
    const b = bodyMove(kind, t, R, calm, bodyRest());
    return (
      m.offset.length() < 1e-9 &&
      Math.abs(Math.sin(m.angle / 2)) < 1e-9 &&
      Math.abs(m.scale - 1) < 1e-9 &&
      Math.abs(b.scale - 1) < 1e-9 &&
      b.shake.length() < 1e-9 &&
      Math.abs(b.orbit - 1) < 1e-9
    );
  };

  for (const kind of EVENTS) {
    it(`${kind}: at rest before, at the start, at the end and after`, () => {
      const len = eventSeconds(kind);
      for (const t of [-1, 0, len, len + 1]) expect(atRest(kind, t)).toBe(true);
    });

    it(`${kind}: something moves in the middle`, () => {
      const len = eventSeconds(kind);
      const moving = [0.2, 0.4, 0.5, 0.6].some((f) => !atRest(kind, len * f));
      expect(moving).toBe(true);
    });

    it(`${kind}: calm version only breathes, pieces stay still`, () => {
      expect(eventSeconds(kind, true)).toBe(CALM_EVENT_SECONDS);
      const m = pieceMove(kind, 0.6, piece, R, true, pieceRest());
      expect(m.offset.length()).toBe(0);
      expect(m.angle).toBe(0);
      expect(m.scale).toBe(1);
      const b = bodyMove(kind, 0.6, R, true, bodyRest());
      expect(b.scale).toBeLessThan(1);
      expect(b.scale).toBeGreaterThan(0.95);
    });
  }

  it('unknown or missing event: no time, always at rest', () => {
    expect(eventSeconds(undefined)).toBe(0);
    expect(eventSeconds('nope')).toBe(0);
    expect(atRest('nope', 1)).toBe(true);
  });

  it('shatter throws a piece away from the planet and back', () => {
    const len = eventSeconds('shatter');
    const mid = pieceMove('shatter', len * 0.45, piece, R, false, pieceRest());
    expect(mid.offset.dot(piece.up)).toBeGreaterThan(0.2 * R);
  });

  it('sprout: pieces are not there yet early, full size at the end', () => {
    const len = eventSeconds('sprout');
    expect(pieceMove('sprout', len * 0.1, piece, R, false, pieceRest()).scale).toBeLessThan(0.01);
    expect(bodyMove('sprout', len * 0.02, R, false, bodyRest()).scale).toBeLessThan(0.2);
  });
});

describe('a built planet with an event', () => {
  const plain = mixPlanet({ seed: 5, mix: base.mix, palette: base.palette }).recipe;

  it('without an event the build is what it was (no event time, same triangles)', async () => {
    const a = await buildPlanet(plain, { materials });
    expect(a.eventLength).toBe(0);
    const b = await buildPlanet({ ...plain, event: undefined } as PlanetRecipe, { materials });
    expect(b.stats.triangles).toBe(a.stats.triangles);
    expect(b.showLength).toBe(a.showLength);
    a.dispose();
    b.dispose();
  });

  for (const kind of EVENTS) {
    it(`${kind}: plays first, cues follow, everything goes back to rest`, async () => {
      const before = await buildPlanet(plain, { materials });
      const p = await buildPlanet({ ...plain, event: kind }, { materials });
      const len = EVENT_SECONDS[kind]!;
      expect(p.eventLength).toBe(len);
      expect(p.showLength).toBeCloseTo(before.showLength + len, 6);
      if (before.finaleAt >= 0) expect(p.finaleAt).toBeCloseTo(before.finaleAt + len, 6);
      const rest = staticVertices(p);
      expect(rest).toEqual(staticVertices(before));

      p.seek({ show: len * 0.5 });
      const mid = staticVertices(p);
      const hull = p.object.getObjectByName('hull')!;
      const bodyMoved = hull.scale.x !== 1 || hull.position.length() > 0;
      const moved = mid.some((x, i) => Math.abs(x - rest[i]!) > 1e-4);
      expect(moved || bodyMoved).toBe(true);
      if (kind === 'atomize') {
        const dust = p.object.getObjectByName('event-dust')!;
        expect(dust.visible).toBe(true);
        expect(hull.scale.x).toBeLessThan(0.1);
      }

      // After the event (into the cues) and after the whole show: exactly at rest.
      p.seek({ show: len + 0.01 });
      expect(staticVertices(p)).toEqual(rest);
      expect(hull.scale.x).toBe(1);
      expect(hull.position.length()).toBe(0);
      p.seek({ show: -1 });
      expect(staticVertices(p)).toEqual(rest);
      before.dispose();
      p.dispose();
    });
  }

  it('poke plays the event on a planet without show cues', async () => {
    const p = await buildPlanet({ ...plain, show: [], event: 'quake' }, { materials });
    expect(p.poke()).toBe(EVENT_SECONDS.quake);
    expect(p.showing).toBe(true);
    const camera = new (await import('three')).PerspectiveCamera();
    p.update(EVENT_SECONDS.quake! + 0.1, camera, false);
    expect(p.showing).toBe(false);
    p.dispose();
  });

  it('calm events: short, the objects stay in place', async () => {
    const p = await buildPlanet({ ...plain, event: 'shatter' }, { materials, calmEvents: true });
    expect(p.eventLength).toBe(CALM_EVENT_SECONDS);
    const rest = staticVertices(p);
    p.seek({ show: CALM_EVENT_SECONDS / 2 });
    expect(staticVertices(p)).toEqual(rest);
    expect(p.object.getObjectByName('hull')!.scale.x).toBeLessThan(1);
    p.dispose();
  });
});
