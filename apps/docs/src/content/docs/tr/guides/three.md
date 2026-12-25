---
title: Kendi sahnende bir gezegen
description: API ile bir gezegen kur ve kendi three.js çizicinle çiz.
---

Öğeler kolay yoldur. Gezegenin zaten var olan bir three.js sahnesinde yaşaması gerekiyorsa API'yi
doğrudan kullan: `buildPlanet()` sıradan bir `Group` döndürür.

```ts
import * as THREE from 'three/webgpu';
import { examplePlanet } from '@planedaro/kit/mixer';
import { buildPlanet } from '@planedaro/kit/planet';
import { elementMaterials } from '@planedaro/kit/element';
import { createStage, setupRenderer } from '@planedaro/kit/view';

const canvas = document.querySelector('canvas')!;
const renderer = new THREE.WebGPURenderer({ canvas, antialias: true }); // WebGPU yoksa WebGL 2
setupRenderer(renderer); // kitin sahnesinin beklediği ton eşleme ve gölgeler
await renderer.init();

// Kitin standart sahnesi: sahne, kamera, ışıklar ve gezegenin saat-hava ışığı.
const stage = createStage({ shadowSize: 1024 });
const planet = await buildPlanet(examplePlanet(), { materials: elementMaterials() });
stage.showPlanet(planet);

function resize() {
  const { clientWidth: w, clientHeight: h } = canvas;
  renderer.setSize(w, h, false);
  stage.frame(w / h); // gezegene standart açıdan bakar, aylar dahil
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
  stage.relight(); // tutulma gibi olaylar sahneyi de karartır
  renderer.render(stage.scene, stage.camera);
});
```

## Bilmeye değer

- **Malzemeler.** `elementMaterials()` sayfadaki tüm gezegenlerin paylaştığı Web Worker'larda
  boyar. Kendi boyacın için `@planedaro/kit/materials` içindeki `createPainter(worker)` ve
  `@planedaro/kit/planet` içindeki `paintedMaterials(painter)`'ı kullan.
- **Bırakma.** `planet.dispose()` geometriyi, malzemeleri ve dokuları serbest bırakır. Sonraki
  gezegeni kurmadan önce çağır; `stage.showPlanet(null)` önce onu sahneden indirir.
- **İstek üzerine çizim.** `planet.update()` bir şey kıpırdadığında `true` döndürür. Yalnızca
  `true` döndüğünde (ya da kamera oynadığında) çizen bir sayfa, gezegen dururken GPU kullanmaz.
  Öğeler böyle çalışır.
- **Dürtme ve dokunma.** `planet.poke()` dürtme gösterisini başlatır; `planet.tap(id)` bir canlıyı
  zıplatır ya da sırrı açar. `@planedaro/kit/planet` içindeki seçme yardımcıları imlecin
  altındaki nesneyi bulur.
- **Gece.** `planet.night` gezegenin o anda ne kadar karanlık olduğunu söyler (0 gündüz, 1 gece);
  tutulma, saniyeler içinde bir gün ve havai fişek onu bir anlığına değiştirir. `stage.relight()`
  onu izler. Kendi ışıkların varsa onları aynı sayıyla kıs.
- **Bütçe.** Bir gezegen en çok 150.000 üçgendir; birkaç gezegenli bir sahne hafif kalır. Çok
  gezegenli bir galaksi için uzak gezegenleri daha az ayrıntıyla çizen
  [galaksi görünümünü](../galaxy/) kullan.
