import { describe, expect, it } from 'vitest';
import { encodePlanet } from '@planedaro/kit/core';
import { createEditor, placementProblems } from '@planedaro/kit/edit';
import { cardChoices } from '@planedaro/kit/mixer';
import { make, mixAgain, sampleState, setCard } from '../src/state';

// K12b: objects edited by hand stay when the planet is mixed again (`make(state, keep)`), and a
// planet without hand edits comes out exactly as before, so share codes do not change.

const state = sampleState();

describe('mixing with hand edits', () => {
  it('without hand edits, keep changes nothing: same recipe, same share code', async () => {
    const plain = make(state);
    const withNodes = make(state, plain.recipe.nodes);
    expect(withNodes.recipe).toEqual(plain.recipe);
    expect((await encodePlanet(withNodes.recipe)).code).toBe((await encodePlanet(plain.recipe)).code);
    // and for a mixed planet too
    const other = mixAgain(state, 4242);
    expect(make(other, make(other).recipe.nodes).recipe).toEqual(make(other).recipe);
  });

  it('an object moved by hand stays where it was when a card changes', () => {
    const start = make(state).recipe;
    const ed = createEditor(start);
    const n = start.nodes.find((x) => x.family === 'house' && x.at)!;
    const turned = ed.apply({ op: 'rotate', id: n.id, rot: n.rot + 0.25 });
    expect(turned.ok).toBe(true);
    const edited = ed.recipe.nodes.find((x) => x.id === n.id)!;
    expect(edited.kept).toBe(true);

    const style = cardChoices('style').find((s) => s !== state.cards.mix.style)!;
    const next = make(setCard(state, 'style', style), ed.recipe.nodes).recipe;
    const kept = next.nodes.filter((x) => x.kept);
    expect(
      kept.some(
        (x) => x.family === edited.family && x.rot === edited.rot && x.at?.join() === edited.at?.join(),
      ),
    ).toBe(true);
    expect(placementProblems(next.nodes)).toEqual([]);
    expect(next.mix.style).toBe(style);
  });

  it('Sample (no keep) starts afresh', () => {
    const start = make(state).recipe;
    const ed = createEditor(start);
    const n = start.nodes.find((x) => x.at && !x.link)!;
    ed.apply({ op: 'rotate', id: n.id, rot: n.rot + 0.25 });
    expect(make(sampleState(), []).recipe).toEqual(start);
  });
});
