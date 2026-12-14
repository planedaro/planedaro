---
title: Getting started
description: Put a first planet on a page, then build one with the JavaScript API.
---

Planedaro is a TypeScript library for the browser. It draws with three.js (`WebGPURenderer`,
with an automatic WebGL 2 fallback) and has no other runtime framework.

:::note[Status]
Version 0.1.0 is an internal release: the package is not on npm yet and the API may still
change. Inside this repository, apps use it as `@planedaro/kit` through the pnpm workspace.
:::

## A planet without code

The `element` entry registers two custom elements when it is imported. Give the planet a share
code (or a file) and a size:

```html
<script type="module">
  import '@planedaro/kit/element';
</script>

<planedaro-planet code="p2.…" spin style="width: 320px; height: 320px"></planedaro-planet>
```

For a plain page without a bundler, the kit also builds one file that contains everything:
`dist/planedaro-element.js`. Copy it next to your page and load it with
`<script type="module" src="planedaro-element.js"></script>`.

See [The planet element](../guides/planet-element/) for every attribute, event and method.

## The whole workshop

`<planedaro-workshop>` is the no-code planet maker as one element: cards, locks, share links,
downloads, a shelf in the browser and a galaxy view. Try it on the [playground](../playground/),
and see [Embed the workshop](../guides/workshop/) to put it on your own site.

## A planet with the API

Mix cards into a recipe, build it, and put it in a three.js scene:

```ts
import { examplePlanet, mixPlanet, rollCards } from '@planedaro/kit/mixer';
import { buildPlanet } from '@planedaro/kit/planet';
import { elementMaterials } from '@planedaro/kit/element';

// Cards in, a valid recipe out. Locked cards keep their value when you roll again.
const sample = examplePlanet();
const cards = rollCards({ mix: sample.mix, palette: sample.palette }, new Set(['topic']), 42);
const { recipe, notes } = mixPlanet({ seed: 42, ...cards, name: 'Lantern Hill' });

// Materials are painted in Web Workers; the element entry shares one painter per page.
const planet = await buildPlanet(recipe, { materials: elementMaterials() });
scene.add(planet.object);

// Every frame (pass playing = true while the planet should move):
planet.update(dt, camera, playing);

// Before building the next planet:
planet.dispose();
```

[A planet in your own three.js scene](../guides/three/) shows the stage, the renderer and the
frame loop the kit uses itself.

## In this repository

```bash
pnpm install
pnpm dev              # builds the kit, then opens the lab at http://localhost:5173
pnpm --filter @planedaro/workshop dev    # the workshop at http://localhost:5174
pnpm --filter @planedaro/docs dev        # this site at http://localhost:4321
pnpm check            # format, build, API docs, lint, boundaries, types, unit tests
pnpm e2e              # browser tests (lab and workshop)
```
