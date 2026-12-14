# Planedaro

_Planedaro_ is Esperanto for "planet system".

Planedaro is a library and a workshop for building detailed, original planets and galaxies in the browser:

1. **Mix:** pick about ten cards (topic, style, dweller, action, colour, mood, …) and the mixer builds a planet from scratch.
2. **Tap and change:** re-roll, recolour, move or resize any part.
3. **Place objects:** houses, trees, desks, lamps and more. Each one is a generator, so no two are the same. Objects stack in slots: a desk, books on the desk, a cat on the books.
4. **Draw:** sketch something and turn it into a 3D object by extruding, lathing, inflating or making a paper cut-out. Wobbly lines are cleaned up, and the sketch is recognised so it can be tidied gently. Your own line stays visible.

The same recipe always gives the same planet, on every device. Everything runs in the browser, with no server and no accounts.

> Status: 0.1.0, an internal release. Nothing is published yet and the API may still change.

## Repository

```
packages/kit    @planedaro/kit: the library (MIT, framework-free TypeScript, three.js peer dependency)
apps/workshop   <planedaro-workshop>: the no-code planet maker as one web component
apps/docs       documentation site (Astro Starlight, English and Turkish) with a live playground
apps/lab        development bench, rendering proofs and visual tests
docs/           notes for contributors (families, topics, living planets, styles)
brand/          logo and icons (not covered by the MIT license)
```

## Getting started

Requirements: Node 22+, pnpm 10+ (`corepack enable` installs it).

```bash
pnpm install
pnpm dev          # builds the kit, then opens the lab at http://localhost:5173
pnpm docs         # the documentation site at http://localhost:4321
pnpm --filter @planedaro/workshop dev   # the workshop at http://localhost:5174
pnpm check        # format, build, API docs coverage, lint, boundaries, types, unit tests
pnpm e2e          # browser tests for the lab and the workshop (WebGL 2 fallback; for the lab add PLANEDARO_REAL_GPU=1 on a machine with a GPU)
```

## Tech

- three.js `WebGPURenderer` with automatic WebGL 2 fallback, and TSL for every custom material
- Web Workers and OffscreenCanvas for painting materials and building geometry
- Vite, Vitest, Playwright, pnpm workspaces, Changesets

## License

The library (`packages/kit`) is MIT licensed. See [LICENSE](LICENSE).
The Planedaro name and logo (`brand/`) are not covered by the MIT license.
