import { describe, expect, it } from 'vitest';
import { decodePlanet, encodePlanet, makeRng, validatePlanet, type Rng } from '../src/core/index';
import { rich } from './fixtures';

/** Random JSON-ish values, biased towards shapes that look like recipes. */
function junk(rng: Rng, depth = 0): unknown {
  const pick = rng.range(0, depth > 3 ? 6 : 10);
  switch (pick) {
    case 0:
      return null;
    case 1:
      return rng.chance(0.5);
    case 2:
      return rng.pick([0, -1, 1e308, -1e308, NaN, Infinity, 0.1 + 0.2, 2 ** 32, rng.float(-10, 10)]);
    case 3:
      return rng.pick(['', 'tree', '__proto__', '#fff', 'x'.repeat(rng.range(0, 500)), '‮​', '🪐']);
    case 4:
      return rng.int();
    case 5:
      return rng.pick(['n1', 'n2', 's1', 'a', 'BAD']);
    case 6:
      return rng.pick(['sway', 'house', 'desk', 'inflate', 'cat', 'ink']);
    case 7:
    case 8:
      return Array.from({ length: rng.range(0, 6) }, () => junk(rng, depth + 1));
    default: {
      const keys = [
        'v',
        'seed',
        'name',
        'mix',
        'nodes',
        'slots',
        'id',
        'family',
        'sketch',
        'at',
        'strokes',
        'rings',
        'moons',
        'show',
        'extra',
        'colors',
        'params',
        'motion',
        'top',
        'topic',
        '__proto__',
        'constructor',
      ];
      const o: Record<string, unknown> = {};
      for (let i = rng.range(0, 6); i > 0; i--) o[rng.pick(keys)] = junk(rng, depth + 1);
      return o;
    }
  }
}

/** Randomly damages a copy of a good recipe. */
function mutate(rng: Rng): unknown {
  const r = structuredClone(rich) as Record<string, unknown>;
  for (let i = rng.range(1, 4); i > 0; i--) {
    const paths: [Record<string, unknown> | unknown[], string | number][] = [];
    const walk = (x: unknown) => {
      if (Array.isArray(x))
        x.forEach((_, k) => {
          paths.push([x, k]);
          walk(x[k]);
        });
      else if (x && typeof x === 'object')
        for (const k of Object.keys(x)) {
          paths.push([x as Record<string, unknown>, k]);
          walk((x as Record<string, unknown>)[k]);
        }
    };
    walk(r);
    const [obj, key] = rng.pick(paths);
    (obj as Record<string | number, unknown>)[key] = junk(rng, 2);
  }
  return r;
}

describe('fuzz', () => {
  it('never throws and always returns a stable recipe (20 000 inputs)', () => {
    const rng = makeRng(2026);
    for (let i = 0; i < 20_000; i++) {
      const input = i % 2 ? junk(rng) : mutate(rng);
      const { recipe } = validatePlanet(input);
      // Validating a valid recipe changes nothing (idempotent).
      const again = validatePlanet(recipe);
      expect(again.recipe).toEqual(recipe);
      expect(again.warnings).toEqual([]);
    }
  });

  it('round-trips random valid recipes through share codes', async () => {
    const rng = makeRng(99);
    for (let i = 0; i < 300; i++) {
      const { recipe } = validatePlanet(mutate(rng));
      const { code } = await encodePlanet(recipe);
      expect((await decodePlanet(code))?.recipe).toEqual(recipe);
    }
  });

  it('never throws on random share codes', async () => {
    const rng = makeRng(7);
    const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    for (let i = 0; i < 500; i++) {
      const body = Array.from({ length: rng.range(0, 200) }, () => abc[rng.range(0, 63)]).join('');
      const res = await decodePlanet('p2.' + body);
      if (res) expect(validatePlanet(res.recipe).warnings).toEqual([]);
    }
  });
});
