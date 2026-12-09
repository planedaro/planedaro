---
'@planedaro/kit': patch
---

Faster picking: `planet.pick()` now checks one bounding sphere per object first and tests only the triangles of the objects the ray crosses (moving parts too, in their current pose). Objects on the far side of the planet can no longer be picked through it.

`planet.update()` takes an optional fourth argument, `showDt`: the real time for the poke show, so on a slow device the show draws fewer frames instead of playing slower.
