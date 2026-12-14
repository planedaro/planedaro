---
title: Export and import
description: Share codes, JSON, PNG pictures, PNG cards and GLB models, and how each opens again.
---

A planet leaves the kit in five shapes, and every one of them can be opened again:

| Shape          | Made by                         | Opens with                     | Notes                                                    |
| -------------- | ------------------------------- | ------------------------------ | -------------------------------------------------------- |
| share code     | `encodePlanet(recipe)` → `p2.…` | `readPlanet(code)`             | compact, fits in a link                                  |
| `.planet.json` | `toPlanetJson(recipe)`          | `readPlanet(text)`             | the recipe, readable, with `v` for migrations            |
| PNG picture    | `planetPng(built, { recipe })`  | `readPlanet(bytes)`            | the code rides in a `tEXt` chunk                         |
| PNG / SVG card | `cardPng()`, `birthCardSvg()`   | `readPlanet(bytes)` (PNG only) | see [Birth cards](../card/)                              |
| GLB model      | `toGlb(built.object, { code })` | `readPlanet(bytes)`            | glTF 2.0 binary; the code is in `asset.extras.planedaro` |

`readPlanet(input)` takes a code, a link, JSON text, or the bytes of a PNG or GLB (as
`Uint8Array`, `ArrayBuffer` or `Blob`), finds out which it is, and returns the validated recipe
with the validator's warnings and where it came from. Anything larger than 64 MB is refused
before it is read. Galaxies work the same way with `g1.…` codes, `.galaxy.json`, galaxy card
PNGs and `readGalaxy()`.

```ts
import { readPlanet, planetFileNames } from '@planedaro/kit/core';

input.addEventListener('change', async () => {
  const file = input.files?.[0];
  const opened = file && (await readPlanet(file));
  if (opened) show(opened.recipe);
});
```

`planetFileNames(recipe)` gives matching file names (`lantern-hill.planet.json`,
`lantern-hill.png`, `lantern-hill-card.png`, …) made from the planet's name, safe on every system.

## PNG

`planetPng(built, opts)` (`@planedaro/kit/view`) draws a built planet with the page's shared
renderer into a square picture: `size` (default 1024; refused above what the GPU can draw with
`PictureTooLargeError`), `mood` for the light, `transparent`, `zoom`. The PNG encoder
(`encodePng` in `@planedaro/kit/export`) is the kit's own, on top of fflate's zlib: no canvas
`toBlob`, so the same pixels give the same bytes everywhere.

## GLB

`toGlb(root, opts)` (`@planedaro/kit/export`) writes a glTF 2.0 binary from any built planet:

- Meshes, instanced repeats and batched parts are written as plain meshes with their world
  transforms; ink outline shells, invisible parts and helpers are left out.
- Materials become glTF metallic-roughness materials. Painted textures go in as PNGs, halved
  until they are at most `maxTexture` (default 1024) on a side.
- A slow spin animation is included (`spinSeconds`, default 60; 0 for none).
- Numbers are snapped to fixed grids, so the same planet gives byte-identical files in every
  browser and in Node.

The files open in Blender, the three.js editor and model viewers. The kit does not write GLBs of
whole galaxies; a GLB that carries a `g1.` code can still be read by `readGalaxy()`.
