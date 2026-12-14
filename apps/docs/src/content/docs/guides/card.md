---
title: Birth cards
description: A poster of a planet or a galaxy as SVG text, and as a PNG that opens the planet again.
---

A card is a poster of a planet (or a galaxy): its picture, its name, the facts the recipe gives it
(catalogue number, constellation, zodiac, temperament, motto) and a short description. Cards are
**text in, text out**: `birthCardSvg()` takes a recipe and returns an SVG string. Nothing is
loaded from outside, nothing is drawn with WebGL, and the same recipe gives the same SVG in every
browser and in Node.

```ts
import { birthCardSvg, galaxyCardSvg } from '@planedaro/kit/card';
import { en } from '@planedaro/kit/locales';

const svg = birthCardSvg(recipe, { locale: en, format: 'portrait', sky: 'night' });
const map = galaxyCardSvg(galaxy, { locale: en, format: 'landscape' });
```

## Options

| Option          | Default    | What it does                                                                                         |
| --------------- | ---------- | ---------------------------------------------------------------------------------------------------- |
| `locale`        | (required) | every word on the card; `tr` and `en` ship with the kit, or pass your own `Locale`                   |
| `format`        | `portrait` | `portrait` 1080×1350, `story` 1080×1920, `landscape` 1200×630, `square` 1080×1080                    |
| `sky`           | `night`    | `night`, `dusk` or `day` colours                                                                     |
| `theme`         | none       | colours over the sky's own (`#rrggbb` only; anything else is ignored)                                |
| `image`         | none       | the planet picture as a `data:image/png`, `jpeg` or `webp` base64 URL; otherwise a flat drawn planet |
| `signature`     | none       | small plain-text line at the bottom right (60 characters)                                            |
| `catalogPrefix` | `PL`/`GX`  | prefix of the catalogue number                                                                       |
| `animate`       | `false`    | draws the constellation line by line (CSS only, stops for reduced motion)                            |
| `embedFonts`    | none       | font files to put inside the SVG; needed before turning it into a PNG in a browser                   |

**Text that always fits.** Every line is measured with the card font's real glyph widths
(Texturina, SIL Open Font License 1.1): a long name gets smaller, then wraps, then ends in "…".

**Safe to show anything.** Every text is escaped, colours are checked, and the only picture a
card accepts is a base64 `data:` URL of a PNG, JPEG or WebP: a card made from a hostile recipe
cannot load or run anything.

## The galaxy card

`galaxyCardSvg(galaxy, opts)` uses the same plate. Instead of a planet it draws a map of the
galaxy seen from above (dust, orbits, the centre's glyph, each planet in its own colour, sized by
its body, with its rings), then the galaxy's name, its centre, six facts and the list of planet
names.

## PNG cards

In a browser, `cardPng(recipe, opts)` and `galaxyCardPng(galaxy, opts)` from `@planedaro/kit/view`
turn the SVG into a PNG with the fonts embedded, and store the share code inside the PNG (a
`tEXt` chunk named `planedaro`). Dropping that PNG back onto a site opens the same planet:
`readPlanet()` and `readGalaxy()` read it.

```ts
import { cardPng, planetPng, pngDataUrl, downloadBytes } from '@planedaro/kit/view';
import { CARD_FONT_FACES } from '@planedaro/kit/card-font';

const picture = await planetPng(built, { recipe, size: 720, transparent: true });
const png = await cardPng(recipe, { locale: en, image: pngDataUrl(picture), embedFonts: CARD_FONT_FACES });
downloadBytes(png, 'lantern-hill-card.png', 'image/png');
```

The font entry is about 60 KB; import it only when a PNG is asked for
(`await import('@planedaro/kit/card-font')`).
