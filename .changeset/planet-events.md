---
'@planedaro/kit': minor
---

Events (K15a): a planet can play an event before its poke show. `PlanetRecipe.event` (left out when
there is none, so older recipes and share codes stay the same) takes one of `EVENTS`: `shatter`
(objects fly apart, tumble and land back), `atomize` (the planet turns to sparkling dust and gathers
again), `sprout` (it grows from a seed, objects sprout in a wave) and `quake`. `buildPlanet` plays it at
the start of the show (`eventLength`, cues and finale follow it) and the editor's `event` op sets it.
`calmEvents` (set by `<planedaro-planet>` for reduced motion) turns every event into a short, calm
breath. The workshop's Edit tab has an Event choice. · Olaylar: gezegen gösteriden önce bir olay
oynayabilir (parçalara ayrıl, atomlarına ayrıl, tohumdan doğ, deprem).
