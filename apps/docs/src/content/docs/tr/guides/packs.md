---
title: İçerik paketleri
description: Eşya aileleri, stiller ve konuları tek paket olarak ekle, yalnız bir gezegen isteyince yükle, neyin üstüne ne konur gör.
---

**İçerik paketi** gezegenler için temalı bir takımdır: eşya aileleri, stiller, konular ve bunların
adları. Tek parça gelir. Paketten bir şey kullanan gezegen bunu tarifine yazar; sayfa da paketi
ancak böyle bir gezegenle karşılaşınca yükler.

Paket yüklemek yalnızca seçenek ekler. Paketsiz yapılmış gezegenlerin tarifi, resmi ve paylaşım kodu
aynen kalır. Zar atmak farklıdır: `rollCards()` ve `crossPlanets()` yüklü olan her şeyden seçer, yani
paket yüklüyken zar paketin bir konusunu ya da stilini getirebilir.

## Sevimli ve oyuncak paketi

Kitin kendi paketi `cute`:

- **34 eşya**: pasta ev, dondurma kulesi, zencefilli kurabiye ev, mantar ev, oyuncak kale,
  atlıkarınca, oyuncak tren, gökkuşağı, lolipop, kar küresi, oyuncak ayı ve diğerleri. Küçük
  eşyaları mantar masa ve piknik örtüsü taşır.
- Ortalıkta gezen **8 canlı**: tavşan, yavru ayı, domuzcuk, kuzu, kirpi, kaplumbağa, ördek yavrusu, penguen.
- Bütün gezegen için **4 yüz**: gülen, uykulu, göz kırpan ve şaşıran. Yüzün kendi yeri vardır; gezegen
  onunla birlikte şapka ve gözlük de takabilir.
- **4 stil**: pastel kil, peluş, şeker ve oyuncak blok. Kitin kendi konularıyla da çalışırlar; paketin
  eşyaları da kitin kendi stilleriyle çizilir.
- **3 konu**: şeker diyarı, oyuncak odası ve sevimli çayır.

`@planedaro/kit/element` kullanan sayfanın bir şey yapması gerekmez: paket orada sunulur, onu kullanan
bir paylaşım kodu paketi kendisi getirir. Böyle gezegenleri kendin karıştırmak için önce yükle:

```ts
import { loadPacks } from '@planedaro/kit/core';
import { mixPlanet } from '@planedaro/kit/mixer';
import '@planedaro/kit/element';

await loadPacks(['cute']);
const { recipe } = mixPlanet({ seed: 7, mix: { ...mix, topic: 'candy-land', style: 'candy' }, palette });
```

Element yoksa paketi `offerPack('cute', () => import('@planedaro/kit/packs/cute'))` ile sun.

## Paket yazmak

Paket düz bir nesnedir. Aileleri kitin kendi aileleri gibi anlatılır: `spec` karıştırıcıya boyunu ve
maliyetini söyler, `build` three.js nesnesini kurar.

```ts
import { Group } from 'three';
import { box, type PlanetPack } from '@planedaro/kit/planet';

export const kites: PlanetPack = {
  id: 'kites',
  version: '1.0.0',
  families: [
    {
      spec: {
        id: 'spool',
        small: true, // bir yuvaya konabilir
        params: [{ key: 'size', kind: 'float', min: 0.006, max: 0.009 }],
        footprint: (p) => Number(p.size) * 0.75,
        height: (p) => Number(p.size),
        cost: () => 60,
      },
      build: (p, c) => {
        const g = new Group();
        const s = Number(p.size);
        g.add(box(c.mats.trim, s, s, s, 0, s / 2, 0));
        return g;
      },
      main: 'trim', // eşyanın kendi renginin değiştirdiği malzeme
      actions: ['shake'], // canlandır gösterisi için ek adımlar
    },
  ],
  names: {
    en: { families: { spool: 'Spool' } },
    tr: { families: { spool: 'Makara' } },
  },
};
```

`styles` ve `topics`, kitin kullandığı `StyleSpec` ve `TopicRule` türlerini alır. Başka bir paketin
üstüne kurulan paket onu `needs` içinde yazar. Paket şunları da getirebilir:

- **canlılar**: `spec` içinde `creature: 'walk'` olan aile, renkleri `coats` içinde;
- **süsler** (`accessories`): bütün gezegenin taktığı şeyler; her birinin yeri (`places`), rengi,
  `build` işlevi ve örttüğü alan (`covers`) vardır;
- **zemin malzemeleri** (`bodyMaterials`): malzeme kimlikleri. Boyacıları, boyamanın yapıldığı yerde
  (çoğu sayfada bir worker) `registerPainter()` ile kaydedilmelidir.

`ctx.clearGlass` kullanan bir ailede `clearGlass: true` yazılır.

## Hemen ya da gerekince yüklemek

```ts
import { offerPack, registerPack } from '@planedaro/kit/planet';

registerPack(kites); // hemen

// ya da: sayfaya nerede olduğunu söyle, ona ihtiyaç duyan ilk gezegen getirsin
offerPack('kites', () => import('./kites.js'));
```

Sunulan paket, `decodePlanet()`, `readPlanet()` ya da galaksi karşılıkları onu adıyla isteyen bir
tarifle karşılaşınca ya da sen `loadPacks(['kites'])` deyince indirilir. Bir kez indirilir; indirme
başarısız olursa sonraki gezegen yeniden dener. `loadPacks()` hata fırlatmaz, hâlâ eksik olan
kimlikleri döndürür.

`registerPack()` paketin ya hepsini ekler ya hiçbirini. Bir kimlik zaten alınmışsa, `needs` içindeki bir
paket yoksa ya da bir konu kimsenin bilmediği bir aileden söz ediyorsa hata fırlatır.

## Tarifte ne kalır

```json
{ "packs": [{ "id": "kites", "version": "1.0.0" }] }
```

Bu alanı kit, gezegenin gerçekten kullandıklarına bakarak kendisi yazar; yalnız yerleşik eşyalardan
oluşan gezegende alan hiç yoktur. Bundan üç kural çıkar:

- **Tarif bir paketin yalnızca adını söyleyebilir.** Kodun nereden geleceğine `offerPack()` çağıran
  sayfa karar verir. Paylaşım kodu bir sayfaya başka bir şey yükletemez.
- **Eksik paket gezegeni bozmaz.** Gezegen paketin eşyaları olmadan açılır, doğrulayıcının `warnings`
  listesi hangi paketin eksik olduğunu yazar.
- **Sürüm bilgi içindir.** Gezegen sayfadakinden yeni bir paketle yapılmışsa bir uyarı bunu söyler;
  hiçbir şey geri çevrilmez.

## Neyin üstüne ne konur

Küçük eşyalar büyüklerin **yuvalarında** durur: masanın üstü, rafın tahtaları, sandalyenin oturağı, evin
pencere pervazları. Her aile kendi ayağının ve yuvalarının ölçüsünü söyler, gerisini kit hesaplar:

```ts
import { familiesForSlot, fitInSlot, slotTable } from '@planedaro/kit/mixer';
import { familiesOn } from '@planedaro/kit/edit';

slotTable(); // [{ family: 'desk', slot: 'top', capacity: 3, takes: ['crate', 'pot', …] }, …]
familiesOn(recipe.nodes, 'n4'); // bu eşyanın üstüne şu anda ne sığar
```

Paketin aileleri yüklenir yüklenmez tabloya girer: masa yukarıdaki makarayı alır, paketin kendi masası da
kitin kupalarını. Düzenleyicinin `put` adımı yeni bir eşyayı doğrudan yuvaya koyar:

```ts
editor.apply({ op: 'put', family: 'mug', parent: 'n4', seed: 7 });
```

Atölyede aynı tablo, Düzenle sekmesindeki **Üstüne ne konur?** listesidir.
