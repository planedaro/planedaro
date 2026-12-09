---
'@planedaro/kit': minor
---

Touch and edit (K4): a new `@planedaro/kit/edit` entry (`createEditor`: add, move, rotate, scale, colour, material, duplicate, remove, reroll, motion, slot, link and show cues, with undo/redo; every operation keeps the placement rules and the triangle budget, and `editFingerprint()` checks it is the same in every browser); invisible surface cells (`core/cells`, 1,442 near-equal cells, at most three objects each); slots and stacking (house sills, crate lids, four levels deep); pipes that join two objects and follow them; crate and pot families; per-object colour and material; and in `buildPlanet`: slot children, `pick`, `hide`, `ghost`, time-based motion drawn with one BatchedMesh per material, and the poke show (`poke`, `seek`). Recipes now carry a default show, and pipes store `link` instead of a position.
