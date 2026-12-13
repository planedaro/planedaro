---
'@planedaro/kit': minor
---

Share and galaxy (K8 + K9). **Birth card**: `birthCardSvg()` makes a poster of a planet in four formats and three skies, with text measured by the card font's real glyph widths so it always fits, safe to show any recipe; `cardPng()` stores the planet's code inside the PNG. **Export**: `planetPng()`, `toGlb()` (byte-identical everywhere, opens again with `readPlanet()`), `.planet.json`, and `readPlanet()` / `readGalaxy()` that open a code, a link, JSON, a PNG or a GLB. **Web components**: `<planedaro-planet>` (forty on a page share one renderer and one frame loop) and `<planedaro-galaxy>`. **Galaxy**: a `GalaxyRecipe` (centre with core, crown and surround; orbits placed from time alone; dust), `mixGalaxy()`, `g1.` codes, `galaxyCardSvg()` / `galaxyCardPng()`, and `createGalaxyView()` that keeps a hundred planets smooth with four detail levels by size on screen, small caches and rendering only when something changes. **Planets** may have up to three rings and four moons (`mixPlanet({ rings, moons })`; left out, a mix is the same as before), and the `orbit` motion now plays.

**What fits a slot**: one rule, `fitsSlot()`, used by the mixer, the editor and the validator, checks an object's reach, its foot (`FamilySpec.base`), its height (`FamilySpec.height`) and a chair's rail, so nothing put in a slot overhangs its edge or goes through the board above. The editor now refuses a big book on a window sill or a turned crate on a crate of the same size; the mixer no longer puts a big cat on a sill. A mix with dwellers can come out differently than before for the same seed (stored recipes and codes are unchanged).

Breaking for custom locales: `Locale` has a new required `galaxy` block (see `en.ts`).
