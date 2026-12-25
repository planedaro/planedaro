---
title: A planet in your own scene
description: Build a planet with the API and draw it with your own three.js renderer.
---

The elements are the easy way. When a planet must live in a three.js scene you already have,
use the API directly: `buildPlanet()` returns an ordinary `Group`.

```ts
import * as THREE from 'three/webgpu';
import { examplePlanet } from '@planedaro/kit/mixer';
import { buildPlanet } from '@planedaro/kit/planet';
import { elementMaterials } from '@planedaro/kit/element';
import { createStage, setupRenderer } from '@planedaro/kit/view';

const canvas = document.querySelector('canvas')!;
const renderer = new THREE.WebGPURenderer({ canvas, antialias: true }); // WebGL 2 where WebGPU is missing
setupRenderer(renderer); // tone mapping and shadows as the kit's stage expects
await renderer.init();

// The kit's standard stage: scene, camera, lights and the planet's mood light.
const stage = createStage({ shadowSize: 1024 });
const planet = await buildPlanet(examplePlanet(), { materials: elementMaterials() });
stage.showPlanet(planet);

function resize() {
  const { clientWidth: w, clientHeight: h } = canvas;
  renderer.setSize(w, h, false);
  stage.frame(w / h); // looks at the planet from the standard angle, moons included
}
resize();
addEventListener('resize', resize);

let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  planet.object.rotation.y += dt * 0.1;
  planet.update(dt, stage.camera, true);
  stage.relight(); // an eclipse or a night event darkens the scene too
  renderer.render(stage.scene, stage.camera);
});
```

## Things worth knowing

- **Materials.** `elementMaterials()` paints in Web Workers shared by every planet on the page.
  For your own painter, use `createPainter(worker)` from `@planedaro/kit/materials` and
  `paintedMaterials(painter)` from `@planedaro/kit/planet`.
- **Dispose.** `planet.dispose()` frees geometry, materials and textures. Call it before you
  build the next planet; `stage.showPlanet(null)` takes it off the stage first.
- **Render on demand.** `planet.update()` returns `true` when something moved. A page that draws
  only when it returns `true` (or the camera moved) uses no GPU while the planet stands still.
  The elements work that way.
- **Poke and tap.** `planet.poke()` starts the poke show; `planet.tap(id)` makes a creature hop
  or opens the secret. The picking helpers in `@planedaro/kit/planet` find the object under a
  pointer.
- **Night.** `planet.night` says how dark the planet is right now (0 day, 1 night); an eclipse, a
  day in seconds or fireworks change it for a moment. `stage.relight()` follows it. With your own
  lights, dim them by the same number.
- **Budget.** A planet is at most 150,000 triangles, so a scene with a few planets stays light.
  A galaxy of many planets should use the [galaxy view](../galaxy/), which draws distant planets
  with less detail.
