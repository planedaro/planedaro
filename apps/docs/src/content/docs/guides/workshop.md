---
title: Embed the workshop
description: <planedaro-workshop> is the whole no-code planet maker as one element.
---

`<planedaro-workshop>` lets visitors make a planet without writing code: they pick cards, lock
the ones they like, mix again, add rings and moons, share a link, download the birth card, the
picture, the 3D model or the recipe, keep planets on a shelf in their own browser and see the
shelf as a galaxy. The galaxy window downloads the galaxy too (card PNG and SVG, a picture of the
view, the `.galaxy.json` file) and puts its planets back on the shelf; "Open" in the share box takes
a galaxy code, link or file as well as a planet. Nothing is sent to a server.

It is built only on the kit's public entries; the planet in it is a
[`<planedaro-planet>`](../planet-element/).

## On a page with a bundler

```ts
import '@planedaro/workshop'; // registers <planedaro-workshop>
```

```html
<planedaro-workshop lang="en"></planedaro-workshop>
```

## On a static site

`pnpm --filter @planedaro/workshop build` also writes one self-contained file,
`apps/workshop/dist-embed/planedaro-workshop.js` (about 1.4 MB, 450 KB gzipped), with `LICENSE.txt`
next to it. It contains the kit, three.js and the paint worker. Copy both files to your site and
load the script as a module:

```html
<script type="module" src="/planedaro/planedaro-workshop.js"></script>
<planedaro-workshop lang="tr"></planedaro-workshop>
```

The file is loaded once and cached; load it only on the page that shows the workshop.

## Attributes

| Attribute    | What it does                                                                        |
| ------------ | ----------------------------------------------------------------------------------- |
| `lang`       | `tr` or `en` (else the page's `lang`, else English); can change while shown         |
| `no-hash`    | do not read the planet from, or write it to, the address (`#p2.…`)                  |
| `share-url`  | base address for share links (default: this page)                                   |
| `shelf-key`  | `localStorage` key of the shelf (default `planedaro-shelf`)                         |
| `webgl`      | draw with WebGL 2 even where WebGPU exists                                          |
| `perf`       | adds a 100-planet galaxy test with live frame numbers (also `?perf` in the address) |
| `hide-title` | leaves out the element's own heading, for a page that already has a title           |

Without `no-hash`, the planet on show is kept in the address (`#p2.…`), so the browser's back
button and a copied address both work, and a share link opens the same planet.

## Events and methods

| Kind            | Name                                                                               |
| --------------- | ---------------------------------------------------------------------------------- |
| Events          | `planet` {recipe} after every change, `share` {link} after a link was copied       |
| From the planet | `ready`, `poke`, `failed` bubble up (also from the galaxy dialog while it is open) |
| Methods         | `open(recipe)` shows a recipe as if it came from a share link                      |
| Properties      | `recipe`: the recipe on show                                                       |

## Look

The element uses a shadow root, so your page's CSS does not leak into it. Change its look with
custom properties on the element (or any ancestor):

```css
planedaro-workshop {
  --planedaro-font: 'Texturina', serif;
  --planedaro-bg: #0b0d14; /* background */
  --planedaro-panel: #141a2b; /* card background */
  --planedaro-ink: #ece6d8; /* text */
  --planedaro-muted: #a6aec2; /* quiet text */
  --planedaro-accent: #ffd27a; /* buttons, focus ring */
  --planedaro-on-accent: #1a1408;
  --planedaro-line: #2c3552; /* borders */
  --planedaro-stage: #10152a; /* behind the planet */
  --planedaro-radius: 12px;
}
```

The layout follows the element's own width (container queries), not the window: two columns
from 780 px, one column below, labels above their controls on phones.

## Content Security Policy

The workshop needs no outside origin. A strict policy works with these additions:

| Directive             | Why                                                                                            |
| --------------------- | ---------------------------------------------------------------------------------------------- |
| `worker-src blob:`    | the paint worker is inlined; without it painting runs on the main thread (slower, still works) |
| `img-src data: blob:` | card and planet previews                                                                       |

## Privacy

The shelf lives in the visitor's `localStorage` (up to 24 planets) and never leaves the
browser. Share links carry only the recipe. The workshop makes no network requests of its own.
