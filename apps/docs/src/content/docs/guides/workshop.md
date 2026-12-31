---
title: Embed the workshop
description: <planedaro-workshop> is the whole no-code planet maker as one element.
---

`<planedaro-workshop>` lets visitors make a planet without writing code: they pick cards, lock
the ones they like, mix again, add rings and moons, share a link, download the birth card, the
picture, the 3D model or the recipe, keep planets on a shelf in their own browser and see the
shelf as a galaxy. The galaxy window downloads the galaxy too (card PNG and SVG, a picture of the
view, the `.galaxy.json` file) and puts its planets back on the shelf; "Open" in the share box takes
a galaxy code, link or file as well as a planet. Every step can be undone. Nothing is sent to a
server.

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
`apps/workshop/dist-embed/planedaro-workshop.js` (about 1.7 MB, 555 KB gzipped), with `LICENSE.txt`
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
| `packs`      | packs to load at the start (`cute`); `none` leaves the packs box out                |
| `hide-title` | leaves out the element's own heading, for a page that already has a title           |
| `tab`        | the section on show: `mix` (default), `edit`, `share` or `shelf`; can change live   |

Without `no-hash`, the planet on show is kept in the address (`#p2.…`), so the browser's back
button and a copied address both work, and a share link opens the same planet.

## Coming closer

Drag turns the planet; the mouse wheel, two fingers or the **+** and **−** keys bring it up to
twice as close, and **0** goes back to the whole planet. On the Edit tab, with an object
selected, **+** and **−** size that object instead.

## Sections, tool bar and undo

The planet has a small tool bar: **undo**, **redo**, then spin, living, poke and the photo and video window. Beside it (below
it on a narrower element) the sections are tabs: **Mix** (name, cards, rings and moons, roads and water),
**Edit** (move, turn, add and join objects by hand, draw roads and rivers), **Share and download**, **Shelf and
galaxy**. **Mix** and **Sample planet** stay in reach on every
tab. The tabs follow the WAI-ARIA tab pattern: arrow keys, Home and End move between them.

Every step that changes the planet can be undone (up to 100 steps): mixing, the sample planet, a
card, a colour, rings, moons, the name, a planet opened from a code, a file or the shelf. Dragging
a slider or typing a name is one step. Locks and the view buttons are not steps. The keys are
Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y (Cmd on a Mac) while the focus is in the workshop; in the name box
Ctrl+Z undoes the typing, as in any text box. The history starts afresh when the page loads (the
address brings the planet back).

## Edit

The **Edit** tab works on single objects. Tap an object to select it: a ring shows where it
stands (green where it fits, red where it does not). Then:

- **drag** it to move it; a small object dropped onto one with free slots snaps into the nearest
  slot, and a move the planet's rules do not allow is refused with the reason (for example
  "Something is in the way.");
- **drag the yellow ring** to turn it and **the knob on the ring** to make it bigger or smaller;
  on a phone, **twist and pinch** with two fingers;
- the buttons on the tab: mix this one again, turn, smaller, bigger, duplicate, delete,
  join with a pipe or a span, colour, material and motion;
- **What fits on it?**: when the selected object has free places (a desk, a shelf, a chair, a
  window sill), a list of the small things that fit there; each press puts one on it;
- **Add an object**: search the families and add one at the middle of the view;
- **Poke show**: play the show, choose a moment on the time line and add an action there
  (jump, spin, flash…); each step can be retimed or removed. **Event** picks what the whole
  planet does first when it is poked: break apart and come together, turn to dust and gather
  again, grow from a seed, quake, be pulled into a black hole and thrown back, stand under an
  eclipse, a meteor shower or fireworks, live a whole day in seconds, or pop out of a card. The show's steps follow it. Mixing again keeps the event, a
  new sample starts without one; for visitors who ask for reduced motion it is a short, calm
  breath;
- **Roads and rivers**: choose a kind (road, trail, river) and a width, press **Draw** and drag on
  the planet. The line is smoothed and evened out; an end that starts or stops on an object (or
  next to it) is tied to it and follows it when it moves. **Eraser** rubs out what you drag over
  (a path cut in the middle becomes two). Each path is listed with a remove button; Escape turns
  the tool off. A road over a river gets a bridge, and an object put on a path is noted.

Keys on the Edit tab (outside text boxes): arrows move (while the planet has the focus) the selected object a little, R and Shift+R
turn it, + and − change its size, D duplicates, Delete removes, Escape clears the selection.
Tapping outside Edit pokes the planet as before; on the Edit tab a tap selects instead.

Hand edits are kept: changing a card, a colour or pressing **Mix** keeps every object you moved,
added or changed, and mixes the rest around them. **Sample planet** starts afresh. Edits travel in
share links, files and the shelf like the rest of the recipe.

## Form and land

The **Form and land** box on the Mix tab picks the body's form (ball, cushion, egg, soft box, potato)
and its land (smooth, hills, mountains, canyons, terraces, craters, volcano). Sliders set how strong
the form is, how high the land rises and how much of the planet is sea. The dice rolls only these, to
suit the climate; the lock keeps them when you press **Mix**. Without the lock Mix rolls a new land
with every planet, and about one planet in seven stays a smooth ball. **Sample planet** is always one.
In code: the recipe's `form` and `terrain`, or the editor's `form` and `terrain` steps.

## Packs

**Packs** in the Mix tab adds the kit's cute and toy pack: new topics and styles on the cards, new objects and
friends in the Edit tab, and four faces among the accessories. It is off until someone presses the button,
and the planet on show stays as it is. From then on Mix can pick from the pack too, until the page is
closed. A planet that uses the pack opens from its link or file without the button.

With `packs="cute"` the pack is there from the start; `packs="none"` leaves the box out. More in
[Content packs](../packs/).

## Accessories

At the end of the Edit tab, **Accessories** dresses the whole planet: headphones, earmuffs, a top
hat, a beanie, a crown, a party hat, a wizard hat, a flower crown, antennae, a scarf, a bow tie or
glasses. Each takes a place (the head, the ears, the neck or the face); putting on a second one for
the same place takes the first off. An accessory rests on the planet and hides what stands under
it (a house under a hat is not drawn, but stays in the recipe: take the hat off and it is back).
Each worn accessory has a colour and a small tilt. Accessories are drawn in the planet's style, light
up at night where they have lights (the crown's jewels, the antennae's tips), go into the 3D model
and are named on the birth card. In code: the recipe's `accessories`, or the editor's
`accessory-add`, `accessory-set` and `accessory-remove` steps.

## Light and rings

The last box of the Edit tab, **Light and rings**, sets the glow round the planet: its colour (or
**From the palette** to follow the palette again) and its strength, and **Polar lights**: curtains
of light over both poles that ripple slowly and shine brighter at night. They are a picture only and
stay out of the 3D model. Each ring gets a style and a colour of its own. Besides the four mixed
styles (flat, lined, grainy, dust) there are eight you pick by hand: a string of lights that shines
at night, music notes that bob round the ring, a ticker that spells the planet's name (Turkish
letters too) and scrolls, a paper strip, a knitted rope, ice, crystal and a flower chain. Mixing
never picks the hand-picked styles, so a seed makes the same planet as before; mixing again keeps
your glow colour, polar lights and ring styles. In code: the recipe's `atmosphere.tint`,
`atmosphere.aurora` and each ring's `style`, or the editor's `air` and `ring` steps.

## Crossing two planets

On **Shelf and galaxy**, pick two planets as parents (the button with two circles beside each)
and press **Cross**: a new planet is born that carries something of both. Every card (topic,
style, dweller, action, mood, climate, secret) comes from one parent or the other, the colours are
a blend of both, rings, moons, the event and the accessories come from one of them, and the town grows anew from
the child's own cards. **Newness** (0 to 1) lets a few cards pick something neither parent had.
Each press gives another child; one undo step goes back. The child's birth card names its
parents ("Parents: A × B"). In code: `crossPlanets(a, b, { seed, locks, mutation })` from
`@planedaro/kit/mixer`.

**What comes from whom?** opens once two parents are picked: a row for each card, the colours, form
and land, rings and moons, accessories and the event. Lock a row to one parent and the child has
exactly that parent's ("the style from its mother"); the rest is left to chance. A lock changes only
its own row, and the locks stay while the same two parents are picked. In code: `locks`, for example
`{ style: 'a', palette: 'b', wear: 'a' }` (`CROSS_CARDS` and `CROSS_PARTS` list the names).

**Family tree** shows the shelf as a galaxy by generation: thin lines run from each parent to its
child, older generations circle inside, and visiting a planet brightens its ancestors and
descendants. A crossed planet remembers its parents' catalogue numbers, so a renamed parent is still
found; planets crossed before 0.4 are matched by name when only one planet has it. See
[Family trees](../galaxy/#family-trees).

On the **Mix** tab, **Roads and water** (None, Rivers, Roads, Roads and rivers) lets the mixer lay
paths by itself. Paths you drew are kept like hand edits; the mixer's own are laid afresh.

## Planet of the day

**Planet of the day** on the Mix tab opens a planet that comes from a date. Everyone who looks at the
same date sees the same planet, with no server behind it: today's in one press, or any day since 1900
by its date, for example the day someone was born. It is a planet like any other: change it, put it
on the shelf, share it. In code: `dailyPlanet('2026-12-30')` from `@planedaro/kit/mixer`, with
`dayKey(new Date())` for the visitor's own today. Packs loaded on the page do not change it. A later
version of the kit may mix a day differently, so keep a planet by its link or file, not by its date.

## Photo and video

The camera button opens **Photo and video**: a preview, the size, the background and four sliders
(closeness, turn, tilt, height). Dragging the preview turns and tilts too.

- **Photo**: a PNG as a square, a story, a phone or desktop wallpaper (up to 4K), or the size of
  the visitor's own screen. The background is the sky of the planet's mood, stars, a glow in the
  planet's colours, a plain colour, or transparent. The planet's code is inside, so the picture
  opens the planet again.
- **Video**: one full turn of 4 to 12 seconds that starts again without a jump, or the poke show, at
  30 pictures a second in full HD. Every picture is drawn in its own time, so a slow phone makes the
  same smooth video, only later; it can be stopped at any time. The file is an MP4 (H.264), or a
  WebM where the browser has no H.264 encoder. A browser without a video encoder says so, and photos
  still work.

The files are made in the browser and sent nowhere. With reduced motion the preview stands still
until **Play** is pressed.

## Events and methods

| Kind            | Name                                                                               |
| --------------- | ---------------------------------------------------------------------------------- |
| Events          | `planet` {recipe} after every change, `share` {link} after a link was copied       |
| Events          | `history` {canUndo, canRedo} after every step recorded, undone or redone           |
| From the planet | `ready`, `poke`, `failed` bubble up (also from the galaxy dialog while it is open) |
| Methods         | `open(recipe)` shows a recipe as if it came from a share link                      |
| Methods         | `undo()`, `redo()`: return false when there is nothing to undo or redo             |
| Properties      | `recipe`: the recipe on show; `canUndo`, `canRedo`                                 |

## Look

The element uses a shadow root, so your page's CSS does not leak into it. Change its look with
custom properties, set on the element itself or on any ancestor (so
`--planedaro-accent: var(--accent)` on the element picks up your own `--accent`):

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
  --planedaro-sheet: #141a2b; /* the phone panel (default: the card background) */
  --planedaro-tab: #ffd27a; /* the open tab's mark (default: the accent) */
  --planedaro-height: min(100svh, 860px); /* the element's height on a phone */
}
```

For more, style its parts with `::part()`:

| Part                                        | What it is                                         |
| ------------------------------------------- | -------------------------------------------------- |
| `root`                                      | everything inside the element                      |
| `stage`, `toolbar`, `status`                | the planet with its tool bar and status line       |
| `sheet`, `handle`, `actions`, `tabs`, `tab` | the sections, the phone panel's handle, Mix bar    |
| `panel`, `card`, `field`                    | a section, one row in it, an input or a list       |
| `button`, `button-primary`                  | buttons (Mix is both)                              |
| `dialog`                                    | the galaxy window, the photo and video window      |
| `planet-canvas`, `planet-status`            | the planet's own parts (from `<planedaro-planet>`) |

```css
planedaro-workshop::part(tab) {
  text-transform: uppercase;
}
planedaro-workshop::part(button-primary) {
  border-radius: 999px;
}
```

Custom property and part names are part of the public API: a change to them is a breaking change.

The layout follows the element's own width (container queries), not the window: two columns
from 780 px, one column from 640 px. Narrower (a phone), the planet fills the element and the
sections sit in a panel that slides up from its bottom: closed (only Mix and the tabs), half
(the planet stays in view above it) or full. Drag its handle, tap it, or use the arrow keys on
it. The panel stays inside the element, so the page keeps its own scrolling; on a phone the
element is as tall as `--planedaro-height`.

## Content Security Policy

The workshop needs no outside origin. A strict policy works with these additions:

| Directive             | Why                                                                                            |
| --------------------- | ---------------------------------------------------------------------------------------------- |
| `worker-src blob:`    | the paint worker is inlined; without it painting runs on the main thread (slower, still works) |
| `img-src data: blob:` | card and planet previews                                                                       |

## Privacy

The shelf lives in the visitor's `localStorage` (up to 24 planets) and never leaves the
browser. Share links carry only the recipe. The workshop makes no network requests of its own.
