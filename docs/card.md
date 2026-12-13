# Birth card and galaxy card (K8, K9)

A card is a poster of a planet (or a galaxy): its picture, its name, the facts the recipe gives it
(catalogue number, constellation, zodiac, temperament, motto) and a short description. Cards are
**pure text in, text out**: `birthCardSvg()` takes a recipe and returns an SVG string. Nothing is
loaded from outside, nothing is drawn with WebGL, and the same recipe gives the same SVG in every
browser and in Node.

```ts
import { birthCardSvg, galaxyCardSvg } from '@planedaro/kit/card';
import { en } from '@planedaro/kit/locales';

const svg = birthCardSvg(recipe, { locale: en, format: 'portrait', sky: 'night' });
const map = galaxyCardSvg(galaxy, { locale: en, format: 'landscape' });
```

## Options

| Option          | Default    | What it does                                                                                     |
| --------------- | ---------- | ------------------------------------------------------------------------------------------------ |
| `locale`        | (required) | every word on the card; `tr` and `en` ship with the kit, or pass your own `Locale`               |
| `format`        | `portrait` | `portrait` 1080×1350, `story` 1080×1920, `landscape` 1200×630, `square` 1080×1080                |
| `sky`           | `night`    | `night`, `dusk` or `day` colours                                                                 |
| `theme`         | —          | colours over the sky's own (`#rrggbb` only; anything else is ignored)                            |
| `image`         | —          | the planet picture as a `data:image/png\|jpeg\|webp;base64,…` URL; otherwise a flat drawn planet |
| `signature`     | —          | small plain-text line at the bottom right (60 characters)                                        |
| `catalogPrefix` | `PL`/`GX`  | prefix of the catalogue number                                                                   |
| `animate`       | `false`    | draws the constellation line by line (CSS only, stops for reduced motion)                        |
| `embedFonts`    | —          | font files to put inside the SVG; needed before turning it into a PNG in a browser               |

**Text that always fits.** Every line is measured with the card font's real glyph widths
(`card/metrics.ts`, Texturina, SIL Open Font License 1.1): a long name gets smaller, then wraps,
then ends in "…". Names keep their words together (no break inside a name). Tests check the
fitting maths (a fitted line is never wider than its box, never smaller than its minimum size)
and draw long Turkish names in every format.

**Safe to show anything.** Every text is escaped, colours are checked, and the only picture a card
accepts is a base64 `data:` URL of a PNG, JPEG or WebP: a card made from a hostile recipe cannot
load anything or run anything.

## The galaxy card

`galaxyCardSvg(galaxy, opts)` uses the same plate. Instead of a planet it draws a map of the
galaxy seen from above: the dust, the orbits (every orbit up to 40, then every n-th), the centre's
glyph and each planet where it starts, in its own colour, sized by its body, with its rings. Below
the map: the galaxy's name, its centre (core · crown · surround), six facts (planets, farthest
orbit, longest year, heart, born, dust) and the list of planet names (up to four lines, then "…").

## PNG cards

In a browser, `cardPng(recipe, opts)` and `galaxyCardPng(galaxy, opts)` from `@planedaro/kit/view`
turn the SVG into a PNG (with the fonts embedded) and store the planet's (or galaxy's) share code
inside the PNG, in a `tEXt` chunk named `planedaro`. Dropping that PNG back onto a site opens the
same planet: `readPlanet()` and `readGalaxy()` read it. The code is at most 256 KB
(`PNG_TEXT_MAX`); a galaxy of 128 planets needs about 136 KB.
