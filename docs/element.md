# Web components (K8, K9)

Two custom elements put planets and galaxies on any page without writing three.js code.

```html
<script type="module">
  import { definePlanetElement, defineGalaxyElement } from '@planedaro/kit/element';
  definePlanetElement(); // <planedaro-planet>
  defineGalaxyElement(); // <planedaro-galaxy>
</script>

<planedaro-planet code="p2.…" spin></planedaro-planet>
<planedaro-galaxy src="/winter-garden.galaxy.json" style="height: 70vh"></planedaro-galaxy>
```

Both pick the language from `lang` (else the page's `lang`, else English), respect
`prefers-reduced-motion` (nothing moves until the visitor asks), are keyboard reachable, and
report trouble with a `failed` event (not `error`, which the DOM reserves for `ErrorEvent`).

## `<planedaro-planet>`

| Attribute | What it does                                                                        |
| --------- | ----------------------------------------------------------------------------------- |
| `code`    | share code or link (wins over `src`)                                                |
| `src`     | URL of a `.planet.json`, a planet PNG or a GLB made by the kit                      |
| `spin`    | turns slowly (one turn a minute)                                                    |
| `living`  | plays the planet's clock: dwellers walk, lamps flicker                              |
| `lang`    | `tr` or `en`: label, status text and card language                                  |
| `mood`    | overrides the recipe's mood (`night` is short for `night-lamp`)                     |
| `detail`  | `low`, `medium` or `high` texture detail; by default chosen from the element's size |

Events: `ready` {name, triangles, warnings}, `poke` {length}, `secret` {kind}, `failed` {message}.
Methods: `poke()`, `toPng(opts)`, `toGlb()`, `cardSvg(opts)`, `cardPng(opts)`, `show(recipe)`.
Properties: `recipe`, `built`.

**Many on one page.** Every planet element draws with the page's one shared renderer
(`view/renderer.ts`) and one shared frame loop (`view/loop.ts`): forty planets use one GPU
context, at most six move at the same time, a planet is built only when it first comes near the
screen, at most two build at once, and a planet that leaves the page frees what it holds.
`configurePlanetElements({ forceWebGL: true })` makes every element use WebGL 2.

## `<planedaro-galaxy>`

| Attribute | What it does                                                 |
| --------- | ------------------------------------------------------------ |
| `code`    | galaxy share code or link (wins over `src`)                  |
| `src`     | URL of a `.galaxy.json` or a galaxy card PNG made by the kit |
| `still`   | the clock starts paused                                      |
| `lang`    | `tr` or `en` for the status text                             |

Events: `ready` {name, planets}, `focus` {index, name}, `poke` {index}, `secret` {index, kind},
`failed` {message}. Methods: `focusPlanet(i)` (not `focus()`, which the DOM already gives every
element), `poke()`, `play(on)`. Property `view`: the `GalaxyView` (see [galaxy.md](galaxy.md)).

Give the element a height: it is a block that fills its box. The galaxy has its own renderer,
because it fills a large part of the page; planet elements elsewhere keep the shared one.

**Controls.** Drag to turn, wheel or pinch to zoom, tap a planet to fly to it, tap the focused
planet's objects to poke them, tap empty space to go back. Keyboard: arrows turn, `+`/`-` zoom,
`Tab` steps through the planets, `Enter` or `Space` pokes, `Esc` goes back.
