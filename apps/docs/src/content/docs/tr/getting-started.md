---
title: Başlangıç
description: Sayfaya ilk gezegeni koy, sonra JavaScript API'siyle bir tane kur.
---

Planedaro tarayıcı için bir TypeScript kütüphanesidir. three.js ile çizer (`WebGPURenderer`,
WebGPU yoksa kendiliğinden WebGL 2) ve başka bir çalışma zamanı çerçevesi kullanmaz.

:::note[Durum]
0.3.0 bir ön sürümdür: paket henüz npm'de değildir ve API değişebilir. Bu depoda uygulamalar
onu pnpm çalışma alanı üzerinden `@planedaro/kit` olarak kullanır.
:::

## Kodsuz bir gezegen

`element` girişi içe aktarıldığında iki özel öğe kaydeder. Gezegene bir paylaşım kodu (ya da
bir dosya) ve bir boyut ver:

```html
<script type="module">
  import '@planedaro/kit/element';
</script>

<planedaro-planet code="p2.…" spin style="width: 320px; height: 320px"></planedaro-planet>
```

Paketleyicisi olmayan düz bir sayfa için kit her şeyi içeren tek bir dosya da üretir:
`dist/planedaro-element.js`. Sayfanın yanına kopyala ve
`<script type="module" src="planedaro-element.js"></script>` ile yükle.

Tüm öznitelikler, olaylar ve yöntemler için [Gezegen öğesi](../guides/planet-element/) sayfasına bak.

## Bütün atölye

`<planedaro-workshop>`, kodsuz gezegen yapıcının tek öğe hâlidir: kartlar, kilitler, paylaşım
bağlantıları, indirmeler, tarayıcıda bir raf ve galaksi görünümü. [Oyun alanında](../playground/)
dene; kendi sitene koymak için [Atölyeyi göm](../guides/workshop/) sayfasına bak.

## API ile bir gezegen

Kartları bir tarife karıştır, kur ve bir three.js sahnesine koy:

```ts
import { examplePlanet, mixPlanet, rollCards } from '@planedaro/kit/mixer';
import { buildPlanet } from '@planedaro/kit/planet';
import { elementMaterials } from '@planedaro/kit/element';

// Kartlar girer, geçerli bir tarif çıkar. Kilitli kartlar yeniden atınca değerini korur.
const sample = examplePlanet();
const cards = rollCards({ mix: sample.mix, palette: sample.palette }, new Set(['topic']), 42);
const { recipe, notes } = mixPlanet({ seed: 42, ...cards, name: 'Fener Tepesi' });

// Malzemeler Web Worker'larda boyanır; element girişi sayfa başına bir boyacı paylaşır.
const planet = await buildPlanet(recipe, { materials: elementMaterials() });
scene.add(planet.object);

// Her karede (gezegen hareket etmeliyse playing = true ver):
planet.update(dt, camera, playing);

// Sonraki gezegeni kurmadan önce:
planet.dispose();
```

[Kendi sahnende bir gezegen](../guides/three/) kitin kendi kullandığı sahneyi, çiziciyi ve kare
döngüsünü gösterir.

## Bu depoda

```bash
pnpm install
pnpm dev              # kiti kurar, sonra laboratuvarı açar: http://localhost:5173
pnpm --filter @planedaro/workshop dev    # atölye: http://localhost:5174
pnpm --filter @planedaro/docs dev        # bu site: http://localhost:4321
pnpm check            # biçim, derleme, API belgesi, lint, sınırlar, tipler, birim testleri
pnpm e2e              # tarayıcı testleri (laboratuvar ve atölye)
```
