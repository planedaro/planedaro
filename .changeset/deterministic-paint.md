---
'@planedaro/kit': minor
---

Deterministic textures and visual tests (K6a): texture painting no longer uses a canvas. A small pure-JS rasteriser (`Path`, `fillCoverage`, `strokeCoverage`) and our own `dexp`, `dlog`, `dpow` and `dcbrt` make every material byte for byte the same in Node and in every browser; `paintFingerprint()` checks it. The validator now warns when a field has the wrong type instead of silently using the default. Twenty frozen golden planets (`fixtures/golden-planets.json`) are checked for the triangle and draw-call budget, and the lab gains a golden page used by screenshot tests in CI. Textures look the same as before (at most 0.05% of pixels differ visibly).
