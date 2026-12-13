# Export and import (K8)

A planet leaves the kit in five shapes, and every one of them can be opened again:

| Shape          | Made by                         | Opens with                     | Notes                                                    |
| -------------- | ------------------------------- | ------------------------------ | -------------------------------------------------------- |
| share code     | `encodePlanet(recipe)` → `p2.…` | `readPlanet(code)`             | compact, fits in a link                                  |
| `.planet.json` | `toPlanetJson(recipe)`          | `readPlanet(text)`             | the recipe, readable, with `v` for migrations            |
| PNG picture    | `planetPng(built, { recipe })`  | `readPlanet(bytes)`            | the code rides in a `tEXt` chunk                         |
| PNG / SVG card | `cardPng()`, `birthCardSvg()`   | `readPlanet(bytes)` (PNG only) | see [card.md](card.md)                                   |
| GLB model      | `toGlb(built.object, { code })` | `readPlanet(bytes)`            | glTF 2.0 binary; the code is in `asset.extras.planedaro` |

`readPlanet(input)` takes a code, a link, JSON text, or the bytes of a PNG or GLB (as
`Uint8Array`, `ArrayBuffer` or `Blob`), finds out which it is, and returns the validated recipe
with the validator's warnings and where it came from. Anything larger than 64 MB is refused before
it is read. Galaxies work the same way with `g1.…` codes, `.galaxy.json`, galaxy card PNGs and
`readGalaxy()`.

`planetFileNames(recipe)` gives matching file names (`lantern-hill.planet.json`,
`lantern-hill.png`, `lantern-hill-card.png`, …) made from the planet's name, safe on every system.

## PNG

`planetPng(built, opts)` (`@planedaro/kit/view`) draws a built planet with the page's shared
renderer into a square picture: `size` (default 1024, refused above what the GPU can draw:
`PictureTooLargeError`), `mood` for the light, `transparent`, `zoom`. The PNG encoder
(`@planedaro/kit/export`, `encodePng`) is our own small one on top of fflate's zlib: no canvas
`toBlob`, so the same pixels give the same bytes everywhere.

## GLB

`toGlb(root, opts)` writes a glTF 2.0 binary from any built planet:

- Meshes, instanced repeats and the planet's batched parts are written as plain meshes with
  their world transforms; ink outline shells, invisible parts and helpers are left out
  (`stats.skipped` counts them).
- Materials become glTF metallic-roughness materials. Painted textures go in as PNGs, halved
  until they are at most `maxTexture` (default 1024) on a side.
- A slow spin animation is included (`spinSeconds`, default 60; 0 for none).
- Numbers are snapped to fixed grids, so the same planet gives byte-identical files in every
  browser and in Node (a test pins the file's hash).

The files open in Blender, the three.js editor and model viewers. The kit does not write GLBs of
whole galaxies (a galaxy is too large for one file to be useful); a GLB that carries a `g1.` code
can still be read by `readGalaxy()`.
