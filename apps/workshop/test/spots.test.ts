import { describe, expect, it } from 'vitest';
import { createEditor } from '@planedaro/kit/edit';
import { make, sampleState } from '../src/state';
import { placeNear, SPOTS } from '../src/spots';

// "Add an object" could say "Something is in the way" although the planet had room (5 of 30 desks
// on the first planet): the search stopped a few steps from the middle of the view, inside the town.

describe('placeNear', () => {
  it('finds room for a desk of any size, wherever one looks at the first planet', () => {
    const planet = make(sampleState()).recipe;
    const refused: string[] = [];
    for (let lon = 0; lon < 1; lon += 0.02)
      for (const lat of [0.5, 0.7, 0.8, 0.9])
        for (const seed of [7919, 15838, 23757]) {
          const editor = createEditor(planet);
          const r = placeNear([lon, lat], (at) => editor.apply({ op: 'add', family: 'desk', at, seed }));
          if (!r.ok) refused.push(`${lon.toFixed(2)},${lat} seed ${seed}: ${r.reason}`);
        }
    expect(refused).toEqual([]);
  });

  it('takes the spot asked for when it is free, and otherwise the first free one outwards', () => {
    const tried: [number, number][] = [];
    const free = (after: number) => (at: [number, number]) => {
      tried.push(at);
      return tried.length > after
        ? { ok: true as const, notes: [] }
        : { ok: false as const, reason: 'overlap' as const, notes: [] };
    };
    expect(placeNear([0.3, 0.5], free(0)).ok).toBe(true);
    expect(tried).toEqual([[0.3, 0.5]]);
    tried.length = 0;
    expect(placeNear([0.3, 0.5], free(60)).ok).toBe(true);
    const away = tried.map(([lon, lat]) => Math.hypot(lon - 0.3, lat - 0.5));
    expect(away).toEqual([...away].sort((a, b) => a - b));
  });

  it('stops at once for another refusal, and gives up on a full planet', () => {
    let calls = 0;
    const refuse = (reason: 'limit' | 'overlap') => () => {
      calls++;
      return { ok: false as const, reason, notes: [] };
    };
    expect(placeNear([0.5, 0.5], refuse('limit')).reason).toBe('limit');
    expect(calls).toBe(1);
    calls = 0;
    expect(placeNear([0.5, 0.5], refuse('overlap')).ok).toBe(false);
    expect(calls).toBe(SPOTS + 1);
  });
});
