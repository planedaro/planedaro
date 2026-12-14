---
title: Doğum kartları
description: Bir gezegenin ya da galaksinin afişi; SVG metni olarak ve gezegeni yeniden açan PNG olarak.
---

Kart bir gezegenin (ya da galaksinin) afişidir: resmi, adı, tarifin ona verdiği bilgiler (katalog
numarası, takımyıldız, burç, mizaç, düstur) ve kısa bir tanım. Kartlar **metin girer, metin
çıkar** ilkesiyle çalışır: `birthCardSvg()` bir tarif alır ve SVG metni döndürür. Dışarıdan hiçbir
şey yüklenmez, WebGL ile hiçbir şey çizilmez; aynı tarif her tarayıcıda ve Node'da aynı SVG'yi verir.

```ts
import { birthCardSvg, galaxyCardSvg } from '@planedaro/kit/card';
import { tr } from '@planedaro/kit/locales';

const svg = birthCardSvg(recipe, { locale: tr, format: 'portrait', sky: 'night' });
const map = galaxyCardSvg(galaxy, { locale: tr, format: 'landscape' });
```

## Seçenekler

| Seçenek         | Varsayılan | Ne yapar                                                                                              |
| --------------- | ---------- | ----------------------------------------------------------------------------------------------------- |
| `locale`        | (gerekli)  | karttaki her sözcük; `tr` ve `en` kitle gelir, ya da kendi `Locale`'ını ver                           |
| `format`        | `portrait` | `portrait` 1080×1350, `story` 1080×1920, `landscape` 1200×630, `square` 1080×1080                     |
| `sky`           | `night`    | `night`, `dusk` ya da `day` renkleri                                                                  |
| `theme`         | yok        | göğün renklerinin üstüne renkler (yalnızca `#rrggbb`; başkası yok sayılır)                            |
| `image`         | yok        | gezegen resmi, `data:image/png`, `jpeg` ya da `webp` base64 adresi olarak; yoksa düz çizilmiş gezegen |
| `signature`     | yok        | sağ altta küçük düz metin satırı (60 karakter)                                                        |
| `catalogPrefix` | `PL`/`GX`  | katalog numarasının öneki                                                                             |
| `animate`       | `false`    | takımyıldızı çizgi çizgi çizer (yalnız CSS; azaltılmış harekette durur)                               |
| `embedFonts`    | yok        | SVG'nin içine konacak yazı tipi dosyaları; tarayıcıda PNG'ye çevirmeden önce gerekir                  |

**Her zaman sığan metin.** Her satır kart yazı tipinin gerçek harf genişlikleriyle ölçülür
(Texturina, SIL Open Font License 1.1): uzun bir ad önce küçülür, sonra alt satıra geçer, sonra
"…" ile biter.

**Her şeyi göstermek güvenli.** Her metin kaçışlanır, renkler denetlenir ve kartın kabul ettiği
tek resim PNG, JPEG ya da WebP'nin base64 `data:` adresidir: kötü niyetli bir tariften yapılan
kart hiçbir şey yükleyemez, çalıştıramaz.

## Galaksi kartı

`galaxyCardSvg(galaxy, opts)` aynı levhayı kullanır. Gezegen yerine galaksinin yukarıdan
haritasını çizer (toz, yörüngeler, merkezin simgesi, her gezegen kendi renginde, gövdesine göre
boyutlu, halkalarıyla); ardından galaksinin adı, merkezi, altı bilgi ve gezegen adlarının listesi
gelir.

## PNG kartlar

Tarayıcıda `@planedaro/kit/view` içindeki `cardPng(recipe, opts)` ve `galaxyCardPng(galaxy, opts)`
SVG'yi yazı tipleri gömülü bir PNG'ye çevirir ve paylaşım kodunu PNG'nin içine koyar (`planedaro`
adlı bir `tEXt` parçası). O PNG bir siteye geri bırakılınca aynı gezegen açılır: `readPlanet()`
ve `readGalaxy()` onu okur.

```ts
import { cardPng, planetPng, pngDataUrl, downloadBytes } from '@planedaro/kit/view';
import { CARD_FONT_FACES } from '@planedaro/kit/card-font';

const picture = await planetPng(built, { recipe, size: 720, transparent: true });
const png = await cardPng(recipe, { locale: tr, image: pngDataUrl(picture), embedFonts: CARD_FONT_FACES });
downloadBytes(png, 'fener-tepesi-card.png', 'image/png');
```

Yazı tipi girişi yaklaşık 60 KB'tır; yalnızca PNG istendiğinde içe aktar
(`await import('@planedaro/kit/card-font')`).
