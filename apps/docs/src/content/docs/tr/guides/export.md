---
title: Dışa ve içe aktarma
description: Paylaşım kodları, JSON, PNG resimleri, PNG kartları ve GLB modelleri; her biri nasıl yeniden açılır.
---

Bir gezegen kitten beş biçimde çıkar ve her biri yeniden açılabilir:

| Biçim          | Yapan                           | Açan                             | Not                                                 |
| -------------- | ------------------------------- | -------------------------------- | --------------------------------------------------- |
| paylaşım kodu  | `encodePlanet(recipe)` → `p2.…` | `readPlanet(code)`               | kısa, bir bağlantıya sığar                          |
| `.planet.json` | `toPlanetJson(recipe)`          | `readPlanet(text)`               | okunabilir tarif; göçler için `v` alanıyla          |
| PNG resim      | `planetPng(built, { recipe })`  | `readPlanet(bytes)`              | kod bir `tEXt` parçasında taşınır                   |
| PNG / SVG kart | `cardPng()`, `birthCardSvg()`   | `readPlanet(bytes)` (yalnız PNG) | bkz. [Doğum kartları](../card/)                     |
| GLB model      | `toGlb(built.object, { code })` | `readPlanet(bytes)`              | glTF 2.0 ikili; kod `asset.extras.planedaro` içinde |

`readPlanet(input)` bir kod, bir bağlantı, JSON metni ya da bir PNG veya GLB'nin baytlarını
(`Uint8Array`, `ArrayBuffer` ya da `Blob`) alır, hangisi olduğunu bulur ve doğrulanmış tarifi,
doğrulayıcının uyarıları ve nereden geldiğiyle birlikte döndürür. 64 MB'tan büyük her şey
okunmadan reddedilir. Galaksiler `g1.…` kodları, `.galaxy.json`, galaksi kartı PNG'leri ve
`readGalaxy()` ile aynı biçimde çalışır.

```ts
import { readPlanet, planetFileNames } from '@planedaro/kit/core';

input.addEventListener('change', async () => {
  const file = input.files?.[0];
  const opened = file && (await readPlanet(file));
  if (opened) show(opened.recipe);
});
```

`planetFileNames(recipe)` gezegenin adından, her sistemde güvenli, uyumlu dosya adları verir
(`fener-tepesi.planet.json`, `fener-tepesi.png`, `fener-tepesi-card.png`, …).

## PNG

`planetPng(built, opts)` (`@planedaro/kit/view`) kurulmuş bir gezegeni sayfanın ortak çizicisiyle
kare bir resme çizer: `size` (varsayılan 1024; GPU'nun çizebileceğinden büyüğü
`PictureTooLargeError` ile reddedilir), ışık için `mood`, `transparent`, `zoom`. PNG kodlayıcı
(`@planedaro/kit/export` içinde `encodePng`) kitin kendi kodlayıcısıdır, fflate'in zlib'i
üzerine: canvas `toBlob` yok, böylece aynı pikseller her yerde aynı baytları verir.

## Fotoğraf ve video

Stüdyo her boyutta ve oranda, arka planlı resimler ve kısa videolar yapar:

```ts
import { canFilm } from '@planedaro/kit/view';

const studio = await element.studio(); // öğe close() çağrılana kadar durur
const shot = { backdrop: { kind: 'stars' }, zoom: 1.1, turn: 0.4, tilt: 0.2 };
const png = await studio.photo(shot, 1440, 3120);
if (await canFilm(1080, 1920)) {
  const film = await studio.film({ shot, width: 1080, height: 1920, scene: 'spin', seconds: 8 });
  // film.bytes, film.type ('video/mp4' ya da 'video/webm'), film.extension
}
studio.close();
```

`BACKDROPS` arka planları, `SHOT_LIMITS` bir çekimin sınırlarını sayar. `draw(ctx, shot)` aynı resmi
önizleme için senin tuvaline çizer, `step(seconds)` zamanı ilerletir. Video bir tam tur (`spin`, döngü)
ya da dürtme gösterisidir (`show`), tarayıcının WebCodecs'iyle kare kare kodlanır; `onProgress` ve
`signal` onu izler ve durdurur, kodlayıcısı olmayan tarayıcı `NoVideoError` verir. Öğe olmadan aynısını
`createStudio(built, { recipe, renderer })` yapar. PNG ve video kodlayıcıları tarayıcının kendisinindir,
yani bu dosyalar her yerde bayt bayt aynı değildir.

## GLB

`toGlb(root, opts)` (`@planedaro/kit/export`) kurulmuş her gezegenden glTF 2.0 ikili dosyası yazar:

- Örgüler, örneklenmiş tekrarlar ve birleştirilmiş parçalar dünya dönüşümleriyle düz örgü olarak
  yazılır; mürekkep kontur kabukları, görünmez parçalar ve yardımcılar dışarıda kalır.
- Malzemeler glTF metalik-pürüzlülük malzemelerine dönüşür. Boyanmış dokular PNG olarak girer;
  bir kenarı en çok `maxTexture` (varsayılan 1024) olana dek yarıya indirilir.
- Yavaş bir dönme animasyonu eklenir (`spinSeconds`, varsayılan 60; 0 ise yok).
- Sayılar sabit ızgaralara oturtulur; böylece aynı gezegen her tarayıcıda ve Node'da bayt bayt
  aynı dosyayı verir.

Dosyalar Blender'da, three.js düzenleyicisinde ve model görüntüleyicilerde açılır. Kit bütün
galaksilerin GLB'sini yazmaz; `g1.` kodu taşıyan bir GLB yine de `readGalaxy()` ile okunabilir.
