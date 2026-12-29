---
title: How it works
description: Recipes, cards, seeds, validation, share codes and why every device shows the same planet.
---

## The recipe

Everything about a planet is one small JSON object, a `PlanetRecipe` (`@planedaro/kit/core`):

| Field                | What it holds                                                                      |
| -------------------- | ---------------------------------------------------------------------------------- |
| `seed`               | the number every random choice starts from                                         |
| `name`, `by`         | the planet's name (24 characters) and its maker (32)                               |
| `born`               | local birth time, `null` until the planet is born (see below)                      |
| `mix`                | the cards: topic, style, climate, mood, tempo, dweller, action, secret             |
| `palette`            | main colour, accent and up to four extra colours                                   |
| `body`, `atmosphere` | the planet's size and shape, its air (glow colour, polar lights)                   |
| `rings`, `moons`     | up to three rings and four moons                                                   |
| `nodes`              | every object on the surface (family, place, turn, size, parameters, slot children) |
| `sketches`, `show`   | drawings turned into objects, the poke show                                        |
| `paths`              | roads, trails and rivers on the ground (left out when there are none)              |
| `parents`            | the names of the two planets this one was crossed from (left out when none)        |
| `event`              | what the whole planet plays first when poked, e.g. `shatter` (left out when none)  |
| `accessories`        | what the whole planet wears, e.g. a `top-hat` and a `scarf` (left out when none)   |
| `form`               | the body's form, e.g. an `egg` (left out for the round ball)                       |
| `terrain`            | the land: which one, how high, how much sea (left out for smooth ground)           |
| `extra`              | unknown fields from newer versions or plugins, kept as they are                    |

A recipe stores results, not rules: the objects the mixer placed, not the topic rule that placed
them. A planet therefore looks the same even if a later version of the kit mixes differently.

## Cards and the mixer

`mixPlanet()` (`@planedaro/kit/mixer`) turns cards into a recipe. There are nine cards:
`topic`, `style`, `palette`, `climate`, `mood`, `tempo`, `dweller`, `action` and `secret`.
`rollCards(current, locks, seed)` rolls new values for every card that is not locked.
Every card draws its random number even when it is locked, so locking one card never changes
what the others get. `cardChoices(card)` lists what a card can be.

The topic picks a landmark (a lighthouse, a forge, a gramophone) and the things around it; the
style picks the look (steam and copper, origami, knit, neon night, …); the dweller adds
creatures that walk on their own.

`mixPlanet({ …, ways })` can also lay roads and water by itself: `ways` is `'none'` (the default,
so every planet mixed without it comes out as before), `'rivers'`, `'roads'` or `'both'`. Rivers
run downhill on a hidden height map from a spring and end in a pond or in another river; roads
join the buildings to the landmark and go round everything in their way; long ones become
trails. Where a road crosses a river the viewer puts a bridge; at night road lamps are lit.
Paths marked `kept` (drawn by hand) stay when the planet is mixed again.

## Form and land

A planet need not be a smooth ball. `form` is the shape of its body (`flat`, `egg`, `cube` with
soft edges or `lumpy`) and `amount` says how far it goes, 0 to 1. `terrain` is its land: `hills`,
`mountains`, `canyons`, `terraces`, `craters` or `volcano`, with a `height` and a share of `sea` (0
to 0.8).

```ts
const { recipe } = mixPlanet({
  seed: 7,
  mix,
  palette,
  ways: 'both',
  form: { kind: 'egg', amount: 0.8 },
  terrain: { kind: 'mountains', height: 0.8, sea: 0.3 },
});
```

The mixer knows the land: houses look for dry, fairly level ground, roads bend round steep slopes
and rivers run from high ground down to the sea. `rollLand(seed, climate)` picks a land (and
sometimes a form) that suits a climate. Both fields are left out when unused, so a planet without
them keeps its recipe, code and picture. `makeSurface(recipe)` gives the ground itself: its height,
its up direction and the sea at any place.

## Validation

`validatePlanet(anything)` takes any value and returns a safe recipe with a list of warnings.
It never throws. It clamps numbers to their limits (`LIMITS`), drops unknown ids, keeps objects
from overlapping, checks that every object in a slot really fits there, and quantises
parameters to a grid of 0.001. Everything that reads a recipe from outside (a share link, a
file) goes through it first, and `buildPlanet()` validates again and counts triangles as it
builds, so a hostile link cannot build a planet that is too heavy to draw. Every planet stays
within 150,000 triangles.

## Share codes

`encodePlanet(recipe)` gives a code such as `p2.eJy…`: the recipe without its default values,
deflated and written in base64url. `decodePlanet(code)` reverses it and returns `null` for
anything that is not a planet code. `linkSafe` tells you whether the code is short enough for a
link. Galaxies use `g1.…` codes the same way (`encodeGalaxy`, `decodeGalaxy`).

`readPlanet(input)` opens anything the kit writes: a code, a link with a code in it, JSON
text, or the bytes of a planet PNG, card PNG or GLB model. See [Export and import](../guides/export/).

## Birth

A freshly mixed planet is not born yet (`born: null`). `birth(recipe)` stamps the local date
and time once; a born planet keeps its birth time forever. The birth time takes part in the
derived facts of the birth card: the catalogue number (`PL · 7K3M-QX9A`), the constellation,
the zodiac sign, the temperament and the motto (`derive(recipe, locale)`). Renaming a planet
keeps its catalogue number.

## Same planet everywhere

Browsers round `Math.sin` and friends differently, so recipe code never uses them. The core,
mixer and editor use exact arithmetic (`dsin`, `dcos`, `datan2`, … from `@planedaro/kit/core`).
The same seed and cards give the same recipe in every browser and in Node, and the same recipe
gives the same planet, the same card SVG and a byte-identical GLB. Tests pin fingerprints of the
mixer output and the hash of an exported model.

## Entry points

The kit is split into entries, so a page only loads what it uses:

| Import                     | What                                                                        | three.js  |
| -------------------------- | --------------------------------------------------------------------------- | --------- |
| `@planedaro/kit/core`      | recipes, validation, share codes, seeded RNG, derived facts, galaxy recipes | no        |
| `@planedaro/kit/locales`   | Turkish and English texts                                                   | no        |
| `@planedaro/kit/mixer`     | cards to recipe: styles, families, topics, placement                        | no        |
| `@planedaro/kit/edit`      | one edit at a time on a recipe, with undo                                   | no        |
| `@planedaro/kit/card`      | the birth card and galaxy card as SVG text                                  | no        |
| `@planedaro/kit/card-font` | the card font, for PNG cards                                                | no        |
| `@planedaro/kit/materials` | painted materials (in a worker) and `makeMaterial`                          | partly    |
| `@planedaro/kit/shapes`    | bevelled primitives, extrude, lathe, inflate, carve                         | yes       |
| `@planedaro/kit/craft`     | rivets, window rows, lights, weathering, the baker                          | yes       |
| `@planedaro/kit/planet`    | `buildPlanet(recipe)`                                                       | yes       |
| `@planedaro/kit/export`    | GLB model and PNG encoder (also in Node)                                    | core only |
| `@planedaro/kit/view`      | stage, shared renderer, frame loop, planet PNG and PNG cards                | yes       |
| `@planedaro/kit/galaxy`    | the galaxy view with four levels of detail                                  | yes       |
| `@planedaro/kit/element`   | `<planedaro-planet>` and `<planedaro-galaxy>`                               | yes       |

Every name in every entry is listed in the [API reference](../reference/core/).
