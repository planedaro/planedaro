---
title: Content packs
description: Add object families, styles and topics as one pack, load it only when a planet needs it, and see what fits on what.
---

A **content pack** is a themed set of things for planets: object families, styles, topics and their
names. It comes as one piece. A planet that uses something from a pack says so in its recipe, so a
page can load the pack when it meets such a planet, and not before.

Loading a pack only adds choices. Planets made without it keep exactly the recipe, the picture and
the share code they had. Rolling is different: `rollCards()` and `crossPlanets()` pick from
everything that is loaded, so a roll can come out as a pack's topic or style once the pack is in.

## The cute and toy pack

The kit comes with one pack of its own, `cute`:

- **34 objects**: a cake house, an ice cream tower, a gingerbread house, a mushroom house, a toy
  castle, a carousel, a toy train, a rainbow, lollipops, a snow globe, a teddy and more. A toadstool
  table and a picnic blanket carry the small ones.
- **8 friends** that walk about: bunny, bear cub, piglet, lamb, hedgehog, turtle, duckling, penguin.
- **4 faces** for the whole planet: smiling, sleepy, winking and surprised. A face has a place of
  its own, so the planet can wear a hat and glasses with it.
- **4 styles**: pastel clay, plush, candy and toy blocks. They work with the kit's own topics, and the pack's
  objects work with the kit's own styles.
- **3 topics**: candy land, toy room and cuddle meadow.

A page with `@planedaro/kit/element` needs to do nothing: the pack is offered there, and a share code
that uses it fetches it. To mix such planets yourself, load it first:

```ts
import { loadPacks } from '@planedaro/kit/core';
import { mixPlanet } from '@planedaro/kit/mixer';
import '@planedaro/kit/element';

await loadPacks(['cute']);
const { recipe } = mixPlanet({ seed: 7, mix: { ...mix, topic: 'candy-land', style: 'candy' }, palette });
```

Without the element, offer it with `offerPack('cute', () => import('@planedaro/kit/packs/cute'))`.

## Writing a pack

A pack is a plain object. Its families are described the same way as the kit's own: `spec` tells
the mixer about size and cost, `build` makes the three.js object.

```ts
import { Group } from 'three';
import { box, type PlanetPack } from '@planedaro/kit/planet';

export const kites: PlanetPack = {
  id: 'kites',
  version: '1.0.0',
  families: [
    {
      spec: {
        id: 'spool',
        small: true, // may stand in a slot
        params: [{ key: 'size', kind: 'float', min: 0.006, max: 0.009 }],
        footprint: (p) => Number(p.size) * 0.75,
        height: (p) => Number(p.size),
        cost: () => 60,
      },
      build: (p, c) => {
        const g = new Group();
        const s = Number(p.size);
        g.add(box(c.mats.trim, s, s, s, 0, s / 2, 0));
        return g;
      },
      main: 'trim', // the material the object's own colour changes
      actions: ['shake'], // extra steps for the poke show
    },
  ],
  names: {
    en: { families: { spool: 'Spool' } },
    tr: { families: { spool: 'Makara' } },
  },
};
```

`styles` and `topics` take the same `StyleSpec` and `TopicRule` that the kit uses. A pack that builds on
another one lists it in `needs`. A pack can also bring:

- **friends**: a family whose `spec` has `creature: 'walk'`, with its colours in `coats`;
- **accessories**: things the whole planet wears, each with its `places`, a colour, a `build` and what
  it `covers`;
- **bodyMaterials**: ids of materials for the ground. Their painters have to be registered with
  `registerPainter()` where painting happens, which is a worker on most pages.

A builder that uses `ctx.clearGlass` sets `clearGlass: true` on its family.

## Loading it now, or when it is needed

```ts
import { offerPack, registerPack } from '@planedaro/kit/planet';

registerPack(kites); // now

// or: tell the page where it is, and let the first planet that needs it fetch it
offerPack('kites', () => import('./kites.js'));
```

An offered pack is fetched when `decodePlanet()`, `readPlanet()` or their galaxy versions meet a
recipe that names it, or when you call `loadPacks(['kites'])`. It is fetched once; after a failed
download the next planet tries again. `loadPacks()` never throws: it returns the ids that are still missing.

`registerPack()` puts in all of a pack or none of it. It throws when an id is already taken, when a
pack in `needs` is missing, or when a topic mentions a family nobody knows.

## What the recipe keeps

```json
{ "packs": [{ "id": "kites", "version": "1.0.0" }] }
```

The kit writes this field by itself from what the planet really uses, and leaves it out for a planet of
built-in things. Three rules follow:

- **A recipe can only name a pack.** Where the code comes from is up to the page that called
  `offerPack()`. A share code cannot make a page load anything else.
- **A missing pack does not break a planet.** It opens without the pack's objects, and the
  validator's `warnings` say which pack is missing.
- **Versions are for people.** If a planet was made with a newer pack than the page has, a warning
  says so; nothing is refused.

## What fits on what

Small objects stand in the **slots** of bigger ones: a desk's top, a shelf's boards, a chair's seat, a
house's window sills. Every family states the size of its own foot and of its slots, and the kit works the
rest out:

```ts
import { familiesForSlot, fitInSlot, slotTable } from '@planedaro/kit/mixer';
import { familiesOn } from '@planedaro/kit/edit';

slotTable(); // [{ family: 'desk', slot: 'top', capacity: 3, takes: ['crate', 'pot', …] }, …]
familiesOn(recipe.nodes, 'n4'); // what still fits on this object now
```

The families of a pack are in the table as soon as it is loaded: a desk takes the spool above, and a
pack's own table takes the kit's mugs. The editor's `put` step places a new object straight into a slot:

```ts
editor.apply({ op: 'put', family: 'mug', parent: 'n4', seed: 7 });
```

In the workshop the same table is the **What fits on it?** list of the Edit tab.
