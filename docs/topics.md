# Topics

A topic is what a planet is about: a tea house, a harbour, a school. The topic card picks a **topic rule** (`packages/kit/src/mixer/topics.ts`), and `mixPlanet()` turns the rule into objects on the surface. Since K6d all 16 catalogue topics are built. A recipe stores only the result (the objects), never the rule, so a planet looks the same even if a rule changes later.

## What a rule says

**Hero.** The landmark of the topic (a lighthouse tower, a forge, a gramophone). It stands at the front centre of the planet, the spot a viewer sees first, often a little bigger than normal (`hero.scale`). The poke show starts with it.

**Groups.** Everything else: a family, how many (`count`), where (`zone`), fixed parameters (`fixed`, e.g. desks of kind `table`) and a scale range. Zones:

| Zone     | Where                                                                             |
| -------- | --------------------------------------------------------------------------------- |
| `plaza`  | close around the hero, mostly on the viewer's side: the things the topic is about |
| `hamlet` | one of three small neighbourhoods around the hero (left, right and behind)        |
| `near`   | next to an object of the families in `near` (default: houses and towers)          |
| `front`  | anywhere in the front town                                                        |
| `back`   | the far side of the planet                                                        |
| `any`    | anywhere on the sphere                                                            |

So a planet reads as a town: a big landmark, medium buildings in small groups around it, small things on the square in front.

**Facing.** A `near` group with `face: true` turns each object towards the object it stands next to: chairs at a desk, an audience in front of a stage. The turn is computed with the same surface frame the builder uses (`rotTowards` in `core/sphere.ts`), so the chair's front really points at the desk.

**Filling slots.** Furniture has slots (a desk top, shelf boards, house sills, a crate lid). A group's `fill` lists **sets**: things that belong together (a reading desk: books, a lamp, a cup; a tea table: cups and one teapot). Each slot gets one set, laid out in order from one end and repeated on a longer slot. Every slot gets at least one thing (a bare desk looks unfinished) and fills up to a share of its capacity (`share`). `max` limits an item per piece of furniture ("one teapot per table"). An object is only placed when it and its filling fit the triangle budget.

**Connectors.** `pipes` (the K3 count) and `connectors`: fences or bridges between objects of the listed families, only where the path is clear.

**Atmosphere.** The palettes and times of day that "mix again" rolls for this topic, and the planet's air (`glow`, `clouds`) kept in `recipe.atmosphere`. The builder does not draw clouds or rim glow yet; the values are stored so a later version can.

**Show.** The default poke show: the hero's action, then waves over families (up to `max` objects each, slot children included), at most 12 cues in 12 seconds.

## The 16 topics

| Topic       | Hero                                                       | On the square                                                | Filled (sets)                                                                                                                                               | Connectors                         | Air                                            | Show                                                      |
| ----------- | ---------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ---------------------------------------------- | --------------------------------------------------------- |
| tea-house   | house (floors 1, roof dome, width 0.22) ×1.15              | desk table; chairs → desk                                    | hero, desk table, house: pot+flower; flower+pot; mug+teapot+mug; teapot+mug+mug                                                                             | fence (house)                      | golden-dusk/calm-morning; glow 0.4, clouds 0.1 | puff, then teapot puff, lantern blink, tree shake         |
| music       | gramophone (size 1.4) ×1.3                                 | tent stall, flag; chairs → gramophone                        | –                                                                                                                                                           | –                                  | night-lamp/golden-dusk; glow 0.5, clouds 0     | chime, then flag shake, balloon jump, lantern blink       |
| lighthouse  | tower (top lookout, height 0.34, shape round) ×1.15        | boat rowboat, rock                                           | –                                                                                                                                                           | fence (house/tower)                | night-lamp/calm-morning; glow 0.45, clouds 0.5 | beacon, then boat wobble, lantern blink, flag shake       |
| books       | tower (top dome, height 0.32, shape octagon) ×1.15         | shelf, desk desk; chairs → desk                              | shelf, desk desk: book+book+book+lamp; book+book+lamp+book; book+book+book+book; book+lamp+mug; lamp+book+book; book+mug+lamp                               | –                                  | night-lamp/golden-dusk; glow 0.35, clouds 0    | beacon, then book chime, shelf shake, lantern blink       |
| code        | antenna (kind both, height 0.24) ×1.2                      | desk workbench, sign; chairs → desk                          | desk workbench: lamp+mug+book; book+lamp+mug                                                                                                                | fence (pole/antenna)               | night-lamp/busy-noon; glow 0.55, clouds 0      | beacon, then pole blink, lamp blink, sign chime           |
| garden      | greenhouse (roof arch, length 0.16) ×1.15                  | flower, bush, desk table; chairs → desk                      | desk table, house: mug+flower+mug; mug+teapot+flower; pot+flower; flower+pot                                                                                | fence (greenhouse/house/birdhouse) | calm-morning/busy-noon; glow 0.3, clouds 0.2   | blink, then flower shake, windmill shake, birdhouse chime |
| post        | house (floors 2, roof gable, width 0.22) ×1.15             | mailbox, wagon cart                                          | –                                                                                                                                                           | fence (pole)                       | busy-noon/calm-morning; glow 0.3, clouds 0.3   | puff, then mailbox chime, balloon jump, wagon puff        |
| observatory | telescope (size 1.3) ×1.3                                  | tower, antenna dish, stairs spiral, desk desk; chairs → desk | desk desk: book+lamp+mug; lamp+book+book; book+mug+lamp                                                                                                     | –                                  | night-lamp; glow 0.6, clouds 0                 | beacon, then antenna beacon, lantern blink, rock shake    |
| smithy      | forge (bellows true, width 0.09) ×1.3                      | crate, desk workbench, wagon cart                            | crate, desk workbench: pot; tools+tools+lamp; tools+tools+tools; tools+tools+mug                                                                            | pipe 1–3                           | golden-dusk/busy-noon; glow 0.4, clouds 0.3    | puff, then house puff, crate jump, lantern blink          |
| station     | house (floors 2, roof hip, width 0.22, depth 0.17) ×1.15   | wagon rail, clock post                                       | –                                                                                                                                                           | bridge (house)                     | busy-noon/golden-dusk; glow 0.35, clouds 0.3   | puff, then wagon puff, clock chime, lantern blink         |
| bakery      | house (floors 2, chimneys 2, roof gable, width 0.22) ×1.15 | desk table, crate, wagon cart; chairs → desk                 | desk table, crate, house: mug+flower+mug; mug+teapot+flower; pot; pot+flower; flower+pot                                                                    | –                                  | calm-morning/busy-noon; glow 0.35, clouds 0.1  | puff, then house puff, mug chime, sign chime              |
| radio       | antenna (kind mast, height 0.24) ×1.25                     | desk desk, sign; chairs → desk                               | desk desk: lamp+mug+book; book+lamp+mug                                                                                                                     | fence (pole/antenna)               | night-lamp/golden-dusk; glow 0.5, clouds 0.2   | beacon, then pole blink, antenna beacon, lantern blink    |
| theatre     | tent (kind peak, size 0.065, flag true) ×1.4               | flag, sign board; chairs → tent                              | –                                                                                                                                                           | –                                  | night-lamp/golden-dusk; glow 0.5, clouds 0     | puff, then lantern blink, flag shake, chair jump          |
| harbor      | boat (kind steamer, length 0.11) ×1.25                     | boat, crate                                                  | crate: pot                                                                                                                                                  | bridge (house/tower)               | calm-morning/golden-dusk; glow 0.4, clouds 0.6 | puff, then boat wobble, tower beacon, crate jump          |
| clockwork   | clock (kind tower)                                         |                                                              | –                                                                                                                                                           | pipe 3–5                           | general dice                                   | K3 clockwork show                                         |
| school      | house (floors 3, roof hip, width 0.22) ×1.15               | tower, desk desk, shelf, flag; chairs → desk                 | hero, desk desk, shelf: pot+flower; flower+pot; book+lamp+mug; lamp+book+book; book+mug+lamp; book+book+book+lamp; book+book+lamp+book; book+book+book+book | –                                  | calm-morning/busy-noon; glow 0.3, clouds 0.2   | puff, then tower beacon, book chime, flag shake           |

`clockwork` is the K3 rule, kept as it was (its sample planet must not change).

## What the tests check

`packages/kit/test/topics.test.ts`, for every topic over several seeds and styles:

- the recipe passes the validator unchanged, with no placement problem and no misfit in a slot;
- no desk or shelf is left bare, and each slot holds one set of its own rule;
- the hero is the topic's landmark at the front centre, and bigger (real built size) than everything on its square;
- plaza things stand close around the hero; facing chairs point at what they stand next to (within 2.5°, the recipe's 0.01 turn grid);
- rolled palettes and times of day come from the topic; the show is valid and starts with the hero;
- on real built geometry: everything in a slot stands on the seat (not floating, not sunk), there is furniture under every point of its base (no overhang), nothing of the furniture cuts into it (no window frame through a plant), it stays under the shelf board above, and neighbours in a row do not touch.

`budget.test.ts` builds every topic in every style and climate once (1,024 planets) and checks triangles, draw calls and that every object is built.

## Adding a topic

1. Add its id to the topic list in the catalogue (`core/catalog.ts`) and its names to both locales.
2. Write a `TopicRule` in `topics.ts`: a hero, groups, connectors, a show and an atmosphere. Use families that have slots for the things the topic is about, and give them `fill` sets that belong together.
3. Add it to `TOPIC_RULES` (or call `registerTopic(rule)` from your own code).
4. Run `pnpm test`: `topics.test.ts` and `budget.test.ts` check the new rule like the others. Look at it in the lab gallery (`apps/lab/gallery.html`) in all 8 styles.
