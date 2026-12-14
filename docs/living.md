# Living planets (K7)

The dweller, action and secret cards make a planet feel inhabited. Everything here is worked out
from the recipe when the planet is built: nothing new is stored, an old recipe needs no change,
and a recipe with dweller `nobody` mixes exactly as before K7.

## Dwellers

| Card  | What lives there                                   | How many | Moves                              |
| ----- | -------------------------------------------------- | -------- | ---------------------------------- |
| cat   | a cat (half the time on a desk, a chair or a sill) | 1–2      | walks, sits, looks, sleeps         |
| dog   | a dog                                              | 1–2      | walks, sits, looks, sleeps         |
| fox   | a fox                                              | 1        | walks, sits, looks, sleeps         |
| robot | a little robot                                     | 1–2      | walks, waves when tapped           |
| snail | a snail (often on a sill or a crate)               | 1–3      | crawls very slowly                 |
| owl   | an owl                                             | 1–2      | flies from roof to roof            |
| bird  | one flock of 3–5 birds                             | 1 flock  | flies from roof to roof, pecks     |
| fish  | a school of 3–6 fish (ocean), else 1–2 fish bowls  | 1 school | leaps out of the sea / swims round |

The dice lean towards what fits the topic (an owl among books, a robot in the code town; see
`mixer/dwellers.ts`), and about one planet in seven has nobody. A creature's share of the triangle
budget is kept aside before the town is placed; the creatures themselves are placed last, on free
ground near the houses (never on a pipe, fence or bridge) or in a free slot.

**Scale.** A cat is about a fifth of a one-storey house: small enough to sleep on a desk or a
chair, large enough to read on screen. Only the smaller cats fit a window sill: a big one's
belly would hang over the front edge (see "What fits a slot" in `families.md`).

**Skins.** Creatures keep natural colours (a ginger cat is ginger on every planet) but are made of
the style's figurine material: cloth (steam & copper), hatching (ink), folded paper (origami),
lacquer (art deco, neon night), frosted glass (crystal), terracotta (stone & clay), felt (knitted).
Only the coat is painted; belly and small accents are plain.

## Where they go

Walkers loop: home, up to three spots in front of nearby objects (the topic's hero first when it is
close), a rest at each, then home to sleep. Between spots they take the shortest way round
everything on the ground: **A\* on a visibility graph**. Each object is a circle on the sphere
(its footprint grown by the walker's body), each connector a band of overlapping circles; the
graph's corners are points just outside every circle, and two corners are joined when the
great-circle arc between them misses every circle. `arcDistance` checks that exactly, so nothing
slips between samples. (The K4 surface cells are too coarse for this: one cell is wider than a
street.)

Fliers hop from perch to perch on arcs (perches are the tops of nearby objects). Fish leap one at a
time and swim under the sea in between. Creatures in a slot stay where they are and only look
around, sit and sleep.

Routes use exact maths only (core/dmath), so every browser computes the same walks:
`livingFingerprint()` is checked in Node, Chromium, Firefox and WebKit.

All motion is a function of time (`update`, `seek`): a still planet shows the creatures at home,
and any moment can be shown directly.

## Actions: the finale

The poke show now ends with the action's finale (`FINALE_SECONDS`, 2.4 s) at the topic's hero:

| Action     | Particles   |
| ---------- | ----------- |
| brews      | steam       |
| broadcasts | radio rings |
| watches    | sparkles    |
| grows      | leaves      |
| mends      | sparks      |
| carries    | letters     |
| plays      | notes       |
| writes     | letters     |

Creatures hop and cheer during the finale. `BuiltPlanet.finaleAt` says when it starts.

## Moods and air

`rainy` (grey daylight, rain falls over the whole planet) and `festive` (a warm evening, fireworks
over the front) join the four moods of K3. The recipe's `atmosphere` is now drawn: a soft rim glow
(a camera-facing ring texture) and slowly drifting clouds.

All particles of a planet share one instanced mesh (plus one for radio rings), at most
`MAX_PARTICLES` (640), so particles cost one or two draw calls.

## Secrets

Each secret hides behind a keeper object chosen from the recipe (`secretKeeper`): a rock, a tree,
a bush, the telescope… A faint glint over the keeper every 20 seconds is the only hint.

```ts
const planet = await buildPlanet(recipe, {
  materials,
  secretFound: localStorage.getItem(key) === '1', // the kit stores nothing itself
  onSecret: (kind) => localStorage.setItem(key, '1'),
});
// on a tap: planet.tap(hit.id) → 'creature' | 'secret' | null
```

| Secret         | Scene                                            |
| -------------- | ------------------------------------------------ |
| comet          | a comet with a long tail crosses the sky         |
| shooting-star  | three shooting stars                             |
| tiny-ufo       | a tiny saucer rises, beams, spins and flies off  |
| fireflies      | a swarm of fireflies round the keeper            |
| secret-door    | a little door appears, opens, light spills out   |
| bottle-message | a bottle pops out of the ground, letters fly out |
| whale-cloud    | a whale-shaped cloud floats over and spouts      |

A secret plays once. Scenes are built only when they open and run on real time, so they play on a
still planet too.

## Not in K7

No sound. No new motion ids in the recipe. Creatures cannot be told where to go (their routes come
from the town). The editor treats creatures like other objects; they take no show cues.
