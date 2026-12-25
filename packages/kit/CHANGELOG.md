# @planedaro/kit

## 0.3.0

### Minor Changes

- ed8566f: The cute and toy pack (K17), the first content pack: `@planedaro/kit/packs/cute` with 34 objects (cake house,
  ice cream tower, toy castle, carousel, train, snow globe…), 8 small friends that walk about, 4 faces for the
  whole planet, 4 styles (pastel clay, plush, candy, toy blocks) and 3 topics (candy land, toy room, cuddle
  meadow). The elements offer it, so a share code that uses it opens anywhere and nobody else downloads it. Packs
  can now bring creatures with their coats, accessories (with the new place `features`) and ground materials; the
  painters `sugar-gloss` and `toy-plastic` are new. The workshop has a Packs box and a `packs` attribute.
  Planets without the pack keep their recipe, code and picture. · Sevimli ve oyuncak paketi: 34 eşya, 8 canlı,
  4 yüz, 4 üslup, 3 konu.
- ed8566f: Light and rings: the atmosphere can carry polar lights (`atmosphere.aurora`, 0..1, left out when
  none), and rings get eight hand-picked styles: `bulbs`, `notes`, `ticker`, `paper`, `yarn`, `ice`,
  `crystal` and `flowers`. The mixer still picks only the four old styles, so every seed makes the same
  planet as before. The editor gains the `air` step (glow colour, strength, polar lights) and the
  `ring` step (one ring's style and colour). Ring style names are in both locales.
- ed8566f: Content packs and the slot table (K13). A pack brings object families, styles, topics and their names in
  one piece: `registerPack()` loads it now, `offerPack()` when a share code, a file or a galaxy names it.
  A recipe has a `packs` field only when the planet uses something from a pack; planets of built-in things
  keep their recipe and code. A recipe can name a pack but never where it comes from, and a planet still opens
  without a missing pack. `slotTable()`, `familiesForSlot()`, `fitInSlot()` and `familiesOn()` say what fits on
  what, worked out from the families themselves, and the editor's new `put` step places an object straight into a
  slot. · İçerik paketleri ve "neyin üstüne ne konur" tablosu.
- ed8566f: Accessories: a planet can wear headphones, earmuffs, a top hat, a beanie, a crown, a party hat, a wizard hat, a flower crown, antennae, a scarf, a bow tie or glasses (`ACCESSORIES`). New optional recipe field `accessories` (left out when none, so older recipes and share codes are unchanged), at most four, one per place; editor steps `accessory-add`, `accessory-set`, `accessory-remove`. Accessories are drawn in the planet's style, hide what stands under them (`stats.underAccessories`), light up at night, go into the GLB and are named on the birth card. A crossed child dresses like one of its parents.
- ed8566f: Six more events (K15b): `black-hole` (every object spirals into a hole above the planet and is thrown
  back), `eclipse` (the moon covers the sun, the town goes dark and its lamps come on), `meteors`,
  `day-night` (a whole day in seconds), `fireworks` and `card-out` (the planet pops out of a paper card).
  `BuiltPlanet.night` says how dark the planet is at this moment and `Stage.relight()` lights the scene to
  match; `<planedaro-planet>` calls it by itself. The galaxy view plays the calm version for visitors who
  ask for reduced motion. A poke show now always plays to its end: on a slow device or after a hidden tab it
  no longer stops halfway. · Altı yeni olay: kara delik, güneş tutulması, meteor yağmuru, saniyeler içinde
  bir gün, havai fişek ve karttan çıkış.
- 3e56b50: Events (K15a): a planet can play an event before its poke show. `PlanetRecipe.event` (left out when
  there is none, so older recipes and share codes stay the same) takes one of `EVENTS`: `shatter`
  (objects fly apart, tumble and land back), `atomize` (the planet turns to sparkling dust and gathers
  again), `sprout` (it grows from a seed, objects sprout in a wave) and `quake`. `buildPlanet` plays it at
  the start of the show (`eventLength`, cues and finale follow it) and the editor's `event` op sets it.
  `calmEvents` (set by `<planedaro-planet>` for reduced motion) turns every event into a short, calm
  breath. The workshop's Edit tab has an Event choice. · Olaylar: gezegen gösteriden önce bir olay
  oynayabilir (parçalara ayrıl, atomlarına ayrıl, tohumdan doğ, deprem).
- 8eb75fb: Crossing (K16): `crossPlanets(a, b, { seed, locks, mutation })` makes a child of two planets. Every
  card comes from one parent or the other (locks pick the parent, `mutation` lets some cards be new),
  the colours blend, rings, moons and the event come from one parent, and the town grows from the
  child's own cards. New optional `PlanetRecipe.parents` (left out unless crossed; does not change the
  catalogue number); the birth card names the parents. The workshop's shelf has Cross and Newness. ·
  Raftan birleştirme: iki gezegenden çocuk gezegen; doğum kartında ebeveynler.

### Patch Changes

- ed8566f: Workshop: "Add an object" looks further out for a free spot. In a crowded town it could say "Something is in the
  way" although the planet had room. · Atölye: "Nesne ekle" boş yeri daha uzakta da arıyor.
- ed8566f: A road drawn from the middle of an object starts at the object's edge instead of inside it. · Bir nesnenin
  ortasından çizilen yol artık nesnenin kenarından başlıyor.
- ed8566f: The planet element shows an edited planet sooner: the studio light, the shadow map and the shader programs stay
  for the next planet instead of being made again. On a device with very slow frames a poke show now plays in
  about real time instead of slow motion. · Düzenlenen gezegen daha çabuk görünüyor; yavaş cihazda gösteri ağır
  çekime dönmüyor.

## 0.2.1

### Patch Changes

- 59fd5e9: `<planedaro-planet zoomable>`: the visitor can come closer to the planet with the mouse wheel, two fingers or the + / − keys (0 goes back), up to 2×. New `zoom` property and `PLANET_ZOOM` range. Off by default, so planets in a page keep the page's scroll.

## 0.2.0

### Minor Changes

- 1d25119: Brighter evening and night moods: `golden-dusk`, `night-lamp` and `festive` light a planet about a third more (stronger key light, lighter sky fill, a little more environment), so dark planets read well on a page. The light keeps its colour (warm dusk, cool moonlight) and windows and lamps stay the brightest things on the planet. Day moods do not change. Pictures of planets in these moods look brighter than before.
- 8760238: Roads, trails and rivers. A recipe can hold `paths` (up to 16, each a line of points on the ground with a kind, a width, an optional colour and ends tied to objects); a recipe without paths is written exactly as before, so old share codes and files do not change. `mixPlanet({ ways })` lays rivers (downhill on a hidden height map, ending in a pond or another river) and roads (joining buildings to the landmark, around everything in their way) when asked; the default `'none'` mixes every planet as before. The viewer builds paths as two merged meshes lying on the hull's facets, with bridges where a road crosses a river, ponds, flowing water while the planet plays and road lamps that light up at night; the birth card draws them too. The editor gains `path-add`, `path-set`, `path-remove` and `path-erase` (all undoable; ends come loose when their object goes), `tidyStroke()` smooths a hand-drawn line, and `<planedaro-planet>` gains `groundAt(clientX, clientY)`. The workshop's Edit tab gets **Roads and rivers** (Draw, Eraser, kind, width, list) and the Mix tab **Roads and water**.
- cda8bb0: Hand editing on `<planedaro-planet>` and in the workshop. The planet element gains an `editing` attribute (a tap no longer pokes, and every pointer step is first sent as a cancelable `edit-pointer` event, so a page can claim a gesture and stop the view turning), `rayAt(clientX, clientY)`, `redraw()` and an `overlay` group that follows the planet and never appears in PNG or GLB exports. The new `createEditGestures(host)` holds the selection ring, drag with slot magnet, turn and size handles, two-finger twist and pinch, and pipe or span joining that the lab editor used; the lab and the workshop's new **Edit** tab both use it. The workshop keeps hand edits when a card changes or Mix is pressed (Sample planet starts afresh), and every edit is one undoable step.

### Patch Changes

- 32856f1: Galaxy centre: repeated pieces are now merged or instanced, so the worst core × crown × surround draws in 11 calls instead of 65 (the 100-planet overview with the busiest centre: 71 → 13 calls, under its budget of 50). The picture is unchanged: same pieces, places, sizes, colours and blending (checked for every combination). Every combination is now tested to stay at or under 12 calls.
- 9d29da8: `<planedaro-planet>`: `built` is now null until the planet of the current recipe has sent `ready`, as documented; before, it was set a moment earlier, while shaders were still compiling, and kept the old planet during a rebuild.
- 32856f1: Mixer: an object placed `near` others (lanterns by houses, for example) that finds no room gets a second try after the whole town is placed, with its own random stream. Theatre lanterns, placed before the houses they stand by, were often left out (43 of 60 seeds); now none are. Planets where everything fitted the first time mix exactly as before; the frozen theatre fixture gains one lantern.

## 0.1.0

### Minor Changes

- d16061b: Core (K1): recipe v2 schema with a scene tree, a validator that never throws, share codes (`p2.`), seeded RNG and noise, a runtime id registry, derived birth-card facts and Turkish/English locales.
- 9d0f3db: Craft layer (K2): material painters for 18 materials (colour, relief, roughness, metal and glow, painted in a worker), bevelled primitives and drawing-to-shape operations (extrude, lathe, inflate, tube, paper cut-out, carve with manifold-3d), surface placement, instanced repeats, warm lights with night glow, vertex weathering, a baker and a studio environment map.
- c40c699: Deterministic textures and visual tests (K6a): texture painting no longer uses a canvas. A small pure-JS rasteriser (`Path`, `fillCoverage`, `strokeCoverage`) and our own `dexp`, `dlog`, `dpow` and `dcbrt` make every material byte for byte the same in Node and in every browser; `paintFingerprint()` checks it. The validator now warns when a field has the wrong type instead of silently using the default. Twenty frozen golden planets (`fixtures/golden-planets.json`) are checked for the triangle and draw-call budget, and the lab gains a golden page used by screenshot tests in CI. Textures look the same as before (at most 0.05% of pixels differ visibly).
- 3b80d15: First style and the mixer (K3): the steam-copper style, six object families (house, tower, pipe, clock, lantern, tree), the clockwork topic, `mixPlanet` and `rollCards` with locks, a triangle budget the mixer keeps by construction, `buildPlanet` with moods, rivets, lights and steam, and the sample planet "Buhar Dairesi". `buildPlanet` validates its input and enforces the budget itself; recipe maths is deterministic across browsers (`core/dmath`, `fingerprint()`).
- 80a3ed5: Living planets (K7): the dweller, action and secret cards now do something. Eight dwellers (cat, dog, fox, robot, snail, owl, a flock of birds, a school of fish; fish live in a bowl on dry planets) are placed by the mixer on free ground or in a free slot, walk round everything on the ground (A* on a visibility graph, exact maths, the same in every browser: `livingFingerprint()`), fly from roof to roof, leap from the sea, sit, look around and sleep, and hop when tapped (`BuiltPlanet.tap`). The poke show ends with the action's finale (steam, sparks, leaves, letters, notes, sparkles or radio rings at the hero; creatures cheer). Rainy and festive moods have their own light, rain and fireworks; the recipe's atmosphere is drawn (a soft rim glow and drifting clouds). Each secret hides behind a keeper object with a faint glint, opens once with a short scene and calls `onSecret`; a site that remembers it passes `secretFound`. Recipes without a dweller mix exactly as before.
- 9d86c75: More families (K6c): 28 new object families, so all 36 catalogue families can be built: bridge, fence, pole, tent, greenhouse, windmill, bush, flower, rock, desk, chair, shelf, lamp, book, mug, teapot, sign, flag, antenna, stairs, wagon, balloon, birdhouse and five new hero families (telescope, boat, forge, gramophone, mailbox; appended to the catalogue). Each has a parameter schema, a tested footprint and triangle bound, outward faces and a look in all eight styles. Desks, chairs and shelves have slots that small things (lamp, book, mug, teapot, flower) stand on. Fences and bridges are connectors like the pipe: the editor's `link` op takes an optional `family` (default `pipe`), and each connector keeps its own width clear (`FamilySpec.spanWidth`, `connectorWidth()`). New families face-down ground triangles are dropped (`dropGroundFaces`). Existing families and recipes build exactly as before.
- 4a4ae18: Seven new styles (K6b): ink, origami, art-deco, crystal, stone-clay, neon-night and knit. A style now has a shape language (`StyleSpec.form` and `StyleSpec.hull`): flat or smooth shading, round-part sides, window shape, roof and tower-top shapes, studs, bands, tree crowns, fins, ink outlines within the triangle budget, window glow and hull detail. Twelve new materials: ink-hatch, folded-paper, marble, lacquer, gold-leaf, frosted-glass, terracotta, glaze, adobe, felt, wet-asphalt and neon-tube. The night-lamp mood is brighter so night planets stay readable. Steam-copper planets are unchanged.
- 0efa57e: Share and galaxy (K8 + K9). **Birth card**: `birthCardSvg()` makes a poster of a planet in four formats and three skies, with text measured by the card font's real glyph widths so it always fits, safe to show any recipe; `cardPng()` stores the planet's code inside the PNG. **Export**: `planetPng()`, `toGlb()` (byte-identical everywhere, opens again with `readPlanet()`), `.planet.json`, and `readPlanet()` / `readGalaxy()` that open a code, a link, JSON, a PNG or a GLB. **Web components**: `<planedaro-planet>` (forty on a page share one renderer and one frame loop) and `<planedaro-galaxy>`. **Galaxy**: a `GalaxyRecipe` (centre with core, crown and surround; orbits placed from time alone; dust), `mixGalaxy()`, `g1.` codes, `galaxyCardSvg()` / `galaxyCardPng()`, and `createGalaxyView()` that keeps a hundred planets smooth with four detail levels by size on screen, small caches and rendering only when something changes. **Planets** may have up to three rings and four moons (`mixPlanet({ rings, moons })`; left out, a mix is the same as before), and the `orbit` motion now plays.

  **What fits a slot**: one rule, `fitsSlot()`, used by the mixer, the editor and the validator, checks an object's reach, its foot (`FamilySpec.base`), its height (`FamilySpec.height`) and a chair's rail, so nothing put in a slot overhangs its edge or goes through the board above. The editor now refuses a big book on a window sill or a turned crate on a crate of the same size; the mixer no longer puts a big cat on a sill. A mix with dwellers can come out differently than before for the same seed (stored recipes and codes are unchanged).

  Breaking for custom locales: `Locale` has a new required `galaxy` block (see `en.ts`).

- 190c108: Topic rules (K6d): all 16 catalogue topics can be mixed (tea house, music, lighthouse, books, code, garden, post, observatory, smithy, station, bakery, radio, theatre, harbour, school, plus clockwork as before). A topic is a small town: its landmark (hero) at the front centre, the things it is about on a square in front (`plaza` zone), houses in three small neighbourhoods around it (`hamlet` zone). Furniture is filled with sets that belong together (`GroupRule.fill`: a reading desk gets books, a lamp and a cup; every slot gets at least one thing), chairs and audiences turn to face what they stand next to (`face`, `rotTowards()`), fences and bridges join objects (`connectors`), and each topic has its own palettes, times of day, air (`recipe.atmosphere`) and default poke show (`topicShow()`). A new small family `tools` (hammer, tongs, saw; appended to the catalogue) fills a smith's workbench, and a workbench keeps the end with its vice free (a tool there cut into it). The mixer now also keeps the validator's cap of three objects per cell. House sills that are slots are deeper (window boxes, inside the unchanged house footprint) and take things up to footprint 0.016, placed further out, so a pot stands on the stone clear of the window frame; a crate no longer fits on a sill (it stuck out by 2 cm). Houses look slightly different (those sills only); clockwork planets mix exactly as before.
- c10b335: Touch and edit (K4): a new `@planedaro/kit/edit` entry (`createEditor`: add, move, rotate, scale, colour, material, duplicate, remove, reroll, motion, slot, link and show cues, with undo/redo; every operation keeps the placement rules and the triangle budget, and `editFingerprint()` checks it is the same in every browser); invisible surface cells (`core/cells`, 1,442 near-equal cells, at most three objects each); slots and stacking (house sills, crate lids, four levels deep); pipes that join two objects and follow them; crate and pot families; per-object colour and material; and in `buildPlanet`: slot children, `pick`, `hide`, `ghost`, time-based motion drawn with one BatchedMesh per material, and the poke show (`poke`, `seek`). Recipes now carry a default show, and pipes store `link` instead of a position.

### Patch Changes

- e638660: Documentation (K10): every public name in every entry now has a JSDoc comment, and an API reference is generated from them (`scripts/api-docs.mjs`; `pnpm check:docs` fails when a name has none). A documentation site (`apps/docs`, English and Turkish) has guides for the planet and galaxy elements, birth cards, export and import, using the kit in your own three.js scene, and the new `<planedaro-workshop>` element (`apps/workshop`), with a live playground.
- 59fcb05: Faster picking: `planet.pick()` now checks one bounding sphere per object first and tests only the triangles of the objects the ray crosses (moving parts too, in their current pose). Objects on the far side of the planet can no longer be picked through it.

  `planet.update()` takes an optional fourth argument, `showDt`: the real time for the poke show, so on a slow device the show draws fewer frames instead of playing slower.
