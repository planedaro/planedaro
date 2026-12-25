<div align="center">

<picture><source media="(prefers-color-scheme: light)" srcset="docs/readme/header-light.svg"><img src="docs/readme/header-dark.svg" alt="Planedaro: a planet and galaxy workshop for the web. Mix a few cards, get a detailed little world. Share it as a link. Hang it in your galaxy." width="100%"></picture>

<p><a href="https://planedaro.github.io/planedaro/"><picture><source media="(prefers-color-scheme: light)" srcset="docs/readme/buttons/docs-light.svg"><img src="docs/readme/buttons/docs-dark.svg" alt="Documentation" height="44"></picture></a> <a href="https://planedaro.github.io/planedaro/playground/"><picture><source media="(prefers-color-scheme: light)" srcset="docs/readme/buttons/workshop-light.svg"><img src="docs/readme/buttons/workshop-dark.svg" alt="Workshop" height="44"></picture></a> <a href="https://planedaro.github.io/planedaro/guides/galaxy/"><picture><source media="(prefers-color-scheme: light)" srcset="docs/readme/buttons/galaxy-light.svg"><img src="docs/readme/buttons/galaxy-dark.svg" alt="Galaxies" height="44"></picture></a> <a href="CONTRIBUTING.md"><picture><source media="(prefers-color-scheme: light)" srcset="docs/readme/buttons/contribute-light.svg"><img src="docs/readme/buttons/contribute-dark.svg" alt="Contribute" height="44"></picture></a></p>

<p><img alt="version" src="https://img.shields.io/badge/version-0.3.0_pre--release-0b0e17?style=for-the-badge&labelColor=0b0e17&color=1f2a4a"> <img alt="license" src="https://img.shields.io/badge/license-MIT-0b0e17?style=for-the-badge&labelColor=0b0e17&color=1f2a4a"> <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-0b0e17?style=for-the-badge&logo=typescript&logoColor=eef0f5"> <img alt="three.js" src="https://img.shields.io/badge/three.js-0b0e17?style=for-the-badge&logo=threedotjs&logoColor=eef0f5"> <img alt="WebGPU" src="https://img.shields.io/badge/WebGPU_+_WebGL_2-0b0e17?style=for-the-badge"></p>

</div>

_Planedaro_ is Esperanto for "planet system". It is a browser library and a no-code workshop for building **detailed, original little planets** and putting them together into **galaxies**. Pick a few cards, and the mixer builds a planet from scratch: houses, towers, trees, lanterns and creatures, all generated, so no two are the same. The same recipe gives the same planet on every device, and a whole planet fits in a link. Everything runs in the browser, with no server and no accounts.

<picture><source media="(prefers-color-scheme: light)" srcset="docs/readme/styles-light.svg"><img src="docs/readme/styles-dark.svg" alt="Eight planets, one for each style: steam-copper, ink, origami, art-deco, crystal, stone-clay, neon-night and knit. These are real renders from the visual tests." width="100%"></picture>

<h2><picture><source media="(prefers-color-scheme: light)" srcset="docs/readme/titles/what-light.svg"><img src="docs/readme/titles/what-dark.svg" alt="What it does" height="58"></picture></h2>

<picture><source media="(prefers-color-scheme: light)" srcset="docs/readme/features-light.svg"><img src="docs/readme/features-dark.svg" alt="Six features. Mix: about ten cards in, a valid planet out; 8 styles, 16 topics, 36 object families, 9 kinds of creatures. Tap and change: re-roll, recolour, move or resize any part; objects stack in slots and nothing floats. Living planets: creatures walk real paths, smoke rises, rain falls, and some planets keep a secret. Share as a link: a short p2. code rebuilds the same planet, exact in every browser. Birth card and export: catalogue number, constellation, card; GLB, PNG and JSON out and back in. Galaxies: up to a hundred planets around a centre, four levels of detail as you zoom in." width="100%"></picture>

Everything is also a drop-in element: `<planedaro-planet>`, `<planedaro-galaxy>` and the whole workshop as `<planedaro-workshop>`, each one tag, in English and Turkish.

<h2><picture><source media="(prefers-color-scheme: light)" srcset="docs/readme/titles/try-light.svg"><img src="docs/readme/titles/try-dark.svg" alt="Try it" height="58"></picture></h2>

> **Status:** 0.3.0 is a pre-release. The package is **not on npm yet** and the API may still change. Until then, build it from this repository (see below).

**No install needed to look around:** the [playground](https://planedaro.github.io/planedaro/playground/) is the whole workshop on one page.

A planet without code:

```html
<script type="module">
  import '@planedaro/kit/element';
</script>

<planedaro-planet code="p2.…" spin style="width: 320px; height: 320px"></planedaro-planet>
```

No bundler? `packages/kit` also builds `dist/planedaro-element.js`, one file with everything in it:
`<script type="module" src="planedaro-element.js"></script>`.

A planet with the API, inside your own three.js scene:

```ts
import { examplePlanet, mixPlanet, rollCards } from '@planedaro/kit/mixer';
import { buildPlanet } from '@planedaro/kit/planet';
import { elementMaterials } from '@planedaro/kit/element';

const sample = examplePlanet();
const cards = rollCards({ mix: sample.mix, palette: sample.palette }, new Set(['topic']), 42);
const { recipe } = mixPlanet({ seed: 42, ...cards, name: 'Lantern Hill' });

const planet = await buildPlanet(recipe, { materials: elementMaterials() });
scene.add(planet.object);

// every frame
planet.update(dt, camera, playing);
```

The full guide, the API reference and a live playground are on the [documentation site](https://planedaro.github.io/planedaro/) (English and [Turkish](https://planedaro.github.io/planedaro/tr/); source in `apps/docs`).

<h2><picture><source media="(prefers-color-scheme: light)" srcset="docs/readme/titles/entries-light.svg"><img src="docs/readme/titles/entries-dark.svg" alt="Inside the kit" height="58"></picture></h2>

`@planedaro/kit` has one entry point per job, so a page only loads what it uses:

| Entry                                       | What it is for                                                |
| ------------------------------------------- | ------------------------------------------------------------- |
| `core`                                      | recipes, the validator, share codes, seeds, catalogue numbers |
| `locales`                                   | English and Turkish texts                                     |
| `mixer` · `edit`                            | cards to recipe; tap-and-change rules                         |
| `planet` · `shapes` · `materials` · `craft` | building the 3D planet                                        |
| `card` · `export`                           | birth card, GLB / PNG / JSON in and out                       |
| `view` · `galaxy` · `element`               | shared renderer, galaxies, the custom elements                |

`core`, `mixer`, `edit`, `card` and `locales` do not import three.js. three.js (`>= 0.187`) is a peer dependency. Rendering uses `WebGPURenderer` with an automatic WebGL 2 fallback, TSL for custom materials, and Web Workers for painting textures.

<h2><picture><source media="(prefers-color-scheme: light)" srcset="docs/readme/titles/repo-light.svg"><img src="docs/readme/titles/repo-dark.svg" alt="Build it" height="58"></picture></h2>

```
packages/kit    @planedaro/kit, the library (MIT, framework-free TypeScript)
apps/workshop   <planedaro-workshop>, the no-code planet maker as one web component
apps/docs       documentation site (Astro Starlight, English and Turkish) with a live playground
apps/lab        development bench, rendering proofs and visual tests
brand/          logo and icons (not covered by the MIT license)
```

Requirements: Node 22+, pnpm 10+ (`corepack enable` installs it).

```bash
pnpm install
pnpm dev          # builds the kit, then opens the lab at http://localhost:5173
pnpm docs         # the documentation site at http://localhost:4321
pnpm --filter @planedaro/workshop dev   # the workshop at http://localhost:5174
pnpm check        # format, build, API docs coverage, lint, boundaries, types, unit tests
pnpm e2e          # browser tests for the lab and the workshop
```

Every public name has a doc comment (CI checks it), and visual tests compare every style, topic and living planet with reference images. See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

<h2><picture><source media="(prefers-color-scheme: light)" srcset="docs/readme/titles/next-light.svg"><img src="docs/readme/titles/next-dark.svg" alt="What comes next" height="58"></picture></h2>

- More variety inside every object family, and new styles
- Galaxy centres with fewer draw calls
- A plugin system, so you can add your own object families and styles
- npm release
- Later: draw something by hand and turn it into a 3D object

<h2><picture><source media="(prefers-color-scheme: light)" srcset="docs/readme/titles/license-light.svg"><img src="docs/readme/titles/license-dark.svg" alt="License" height="58"></picture></h2>

The code is MIT licensed, © The Planedaro Authors. See [LICENSE](LICENSE).
The Planedaro name and logo (`brand/`) are not covered by the MIT license: all rights reserved.

<sub>Türkçe: Planedaro, tarayıcıda ayrıntılı ve özgün küçük gezegenler kurup onları galaksilerde bir araya getiren bir kütüphane ve atölyedir. Türkçe belgeler: <a href="https://planedaro.github.io/planedaro/tr/">https://planedaro.github.io/planedaro/tr/</a></sub>

<picture><source media="(prefers-color-scheme: light)" srcset="docs/readme/footer-light.svg"><img src="docs/readme/footer-dark.svg" alt="A small galaxy turning slowly. Made with three.js and a lot of stars." width="100%"></picture>
