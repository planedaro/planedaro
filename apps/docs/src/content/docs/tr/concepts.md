---
title: Nasıl çalışır
description: Tarifler, kartlar, tohumlar, doğrulama, paylaşım kodları ve her cihazın neden aynı gezegeni gösterdiği.
---

## Tarif

Bir gezegenle ilgili her şey tek bir küçük JSON nesnesidir: `PlanetRecipe` (`@planedaro/kit/core`):

| Alan                 | Ne tutar                                                                            |
| -------------------- | ----------------------------------------------------------------------------------- |
| `seed`               | her rastgele seçimin başladığı sayı                                                 |
| `name`, `by`         | gezegenin adı (24 karakter) ve yapanı (32)                                          |
| `born`               | yerel doğum zamanı; gezegen doğana kadar `null` (aşağıya bak)                       |
| `mix`                | kartlar: konu, üslup, iklim, saat ve hava, tempo, sakin, eylem, sır                 |
| `palette`            | ana renk, vurgu ve en çok dört ek renk                                              |
| `body`, `atmosphere` | gezegenin boyu ve biçimi, havası (parıltı rengi, kutup ışığı)                       |
| `rings`, `moons`     | en çok üç halka ve dört ay                                                          |
| `nodes`              | yüzeydeki her nesne (aile, yer, dönüş, boy, parametreler, yuvadaki çocuklar)        |
| `sketches`, `show`   | nesneye dönüşen çizimler, dürtme gösterisi                                          |
| `paths`              | yerdeki yollar, patikalar ve nehirler (hiç yoksa alan yazılmaz)                     |
| `parents`            | bu gezegenin birleştirildiği iki gezegenin adı (yoksa alan yazılmaz)                |
| `event`              | dürtülünce gezegenin önce oynadığı olay, ör. `shatter` (yoksa alan yazılmaz)        |
| `accessories`        | gezegenin bütününün giydikleri, ör. `top-hat` ve `scarf` (yoksa alan yazılmaz)      |
| `form`               | gövdenin biçimi, ör. `egg` (yuvarlak gezegende alan yazılmaz)                       |
| `terrain`            | arazi: hangisi, ne kadar yüksek, ne kadarı deniz (düz yüzeyde alan yazılmaz)        |
| `extra`              | yeni sürümlerden ya da eklentilerden gelen bilinmeyen alanlar, olduğu gibi saklanır |

Tarif kuralları değil sonuçları saklar: konu kuralını değil, karıştırıcının yerleştirdiği
nesneleri. Bu yüzden kitin sonraki bir sürümü farklı karıştırsa bile gezegen aynı görünür.

## Kartlar ve karıştırıcı

`mixPlanet()` (`@planedaro/kit/mixer`) kartları tarife çevirir. Dokuz kart vardır:
`topic`, `style`, `palette`, `climate`, `mood`, `tempo`, `dweller`, `action` ve `secret`.
`rollCards(current, locks, seed)` kilitli olmayan her kart için yeni değer atar. Her kart
kilitli olsa bile kendi rastgele sayısını çeker; böylece bir kartı kilitlemek diğerlerine düşeni
hiç değiştirmez. `cardChoices(card)` bir kartın alabileceği değerleri listeler.

Konu bir simge yapı (deniz feneri, demirci ocağı, gramofon) ve çevresindekileri seçer; üslup
görünüşü seçer (buhar ve bakır, origami, örgü, neon gece, …); sakin kartı kendi başına
dolaşan canlılar ekler.

`mixPlanet({ …, ways })` yolları ve suyu da kendisi döşeyebilir: `ways` değeri `'none'` (varsayılan;
onsuz karıştırılan her gezegen eskisi gibi çıkar), `'rivers'`, `'roads'` ya da `'both'` olur.
Nehirler gizli bir yükseklik haritasında bir kaynaktan yokuş aşağı akar, bir gölete ya da başka bir
nehre dökülür; yollar yapıları simge yapıya bağlar ve yoldaki her şeyin çevresinden dolanır; uzun
olanlar patika olur. Bir yol nehri kestiği yerde görüntüleyici köprü kurar; gece yol lambaları
yanar. `kept` işaretli (elle çizilmiş) yollar gezegen yeniden karıştırılınca yerinde kalır.

## Biçim ve arazi

Bir gezegen pürüzsüz bir küre olmak zorunda değil. `form` gövdesinin biçimidir (`flat` basık, `egg`
yumurta, `cube` yumuşak köşeli, `lumpy` yumrulu); `amount` 0 ile 1 arasında ne kadar ileri
gittiğini söyler. `terrain` arazisidir: `hills` (tepeler), `mountains` (dağlar), `canyons`
(kanyonlar), `terraces` (basamaklar), `craters` (kraterler) ya da `volcano` (yanardağ); yüksekliği
(`height`) ve denizin payı (`sea`, 0 ile 0,8 arası) ayarlanır.

```ts
const { recipe } = mixPlanet({
  seed: 7,
  mix,
  palette,
  ways: 'both',
  form: { kind: 'egg', amount: 0.8 },
  terrain: { kind: 'mountains', height: 0.8, sea: 0.3 },
});
```

Karıştırıcı araziyi tanır: evler kuru ve düzce yer arar, yollar dik yamaçların çevresinden dolanır,
nehirler yüksekten denize akar. `rollLand(seed, climate)` iklime yakışan bir arazi (bazen bir de
biçim) seçer. İki alan da kullanılmayınca yazılmaz; onlarsız bir gezegenin tarifi, kodu ve görüntüsü
aynı kalır. `makeSurface(recipe)` zeminin kendisini verir: herhangi bir yerdeki yüksekliği, yukarı
yönü ve denizi.

## Doğrulama

`validatePlanet(herhangiBirŞey)` her değeri alır ve uyarı listesiyle birlikte güvenli bir tarif
döndürür. Asla hata fırlatmaz. Sayıları sınırlarına kırpar (`LIMITS`), bilinmeyen kimlikleri
atar, nesnelerin üst üste binmesini önler, yuvadaki her nesnenin oraya gerçekten sığdığını
denetler ve parametreleri 0,001'lik ızgaraya oturtur. Dışarıdan tarif okuyan her şey (paylaşım
bağlantısı, dosya) önce ondan geçer; `buildPlanet()` de kurarken yeniden doğrular ve üçgen sayar.
Böylece kötü niyetli bir bağlantı çizilemeyecek kadar ağır bir gezegen kuramaz. Her gezegen
150.000 üçgenin içinde kalır.

## Paylaşım kodları

`encodePlanet(recipe)` `p2.eJy…` gibi bir kod verir: varsayılan değerleri çıkarılmış, sıkıştırılmış
ve base64url ile yazılmış tarif. `decodePlanet(code)` bunu geri çevirir; gezegen kodu olmayan
her şey için `null` döndürür. `linkSafe` kodun bir bağlantıya sığacak kadar kısa olup olmadığını
söyler. Galaksiler `g1.…` kodlarını aynı biçimde kullanır (`encodeGalaxy`, `decodeGalaxy`).

`readPlanet(input)` kitin yazdığı her şeyi açar: bir kod, içinde kod olan bir bağlantı, JSON
metni ya da gezegen PNG'si, kart PNG'si veya GLB modelinin baytları. Bkz.
[Dışa ve içe aktarma](../guides/export/).

## Doğum

Yeni karıştırılmış bir gezegen henüz doğmamıştır (`born: null`). `birth(recipe)` yerel tarih ve
saati bir kez basar; doğmuş bir gezegen doğum zamanını sonsuza dek korur. Doğum zamanı doğum
kartındaki türetilmiş bilgilere katılır: katalog numarası (`PL · 7K3M-QX9A`), takımyıldız, burç,
mizaç ve düstur (`derive(recipe, locale)`). Gezegenin adını değiştirmek katalog numarasını
değiştirmez.

## Her yerde aynı gezegen

Tarayıcılar `Math.sin` ve benzerlerini farklı yuvarlar; bu yüzden tarif kodu onları hiç
kullanmaz. Çekirdek, karıştırıcı ve düzenleyici kesin aritmetik kullanır (`@planedaro/kit/core`
içindeki `dsin`, `dcos`, `datan2`, …). Aynı tohum ve kartlar her tarayıcıda ve Node'da aynı
tarifi, aynı tarif de aynı gezegeni, aynı kart SVG'sini ve bayt bayt aynı GLB'yi verir. Testler
karıştırıcı çıktısının parmak izini ve dışa aktarılan bir modelin özetini sabitler.

## Giriş noktaları

Kit girişlere bölünmüştür; bir sayfa yalnızca kullandığını yükler:

| İçe aktarma                | Ne                                                                                                 | three.js        |
| -------------------------- | -------------------------------------------------------------------------------------------------- | --------------- |
| `@planedaro/kit/core`      | tarifler, doğrulama, paylaşım kodları, tohumlu rastgelelik, türetilmiş bilgiler, galaksi tarifleri | yok             |
| `@planedaro/kit/locales`   | Türkçe ve İngilizce metinler                                                                       | yok             |
| `@planedaro/kit/mixer`     | kartlardan tarife: üsluplar, aileler, konular, yerleşim                                            | yok             |
| `@planedaro/kit/edit`      | tarif üzerinde geri alınabilir tek tek düzenleme                                                   | yok             |
| `@planedaro/kit/card`      | doğum kartı ve galaksi kartı, SVG metni olarak                                                     | yok             |
| `@planedaro/kit/card-font` | PNG kartlar için kart yazı tipi                                                                    | yok             |
| `@planedaro/kit/materials` | boyanmış malzemeler (worker'da) ve `makeMaterial`                                                  | kısmen          |
| `@planedaro/kit/shapes`    | pahlı temel biçimler, çekme, döndürme, şişirme, oyma                                               | var             |
| `@planedaro/kit/craft`     | perçinler, pencere sıraları, ışıklar, yıpranma, birleştirici                                       | var             |
| `@planedaro/kit/planet`    | `buildPlanet(recipe)`                                                                              | var             |
| `@planedaro/kit/export`    | GLB modeli ve PNG kodlayıcı (Node'da da)                                                           | yalnız çekirdek |
| `@planedaro/kit/view`      | sahne, ortak çizici, kare döngüsü, gezegen PNG'si ve PNG kartlar                                   | var             |
| `@planedaro/kit/galaxy`    | dört ayrıntı düzeyli galaksi görünümü                                                              | var             |
| `@planedaro/kit/element`   | `<planedaro-planet>` ve `<planedaro-galaxy>`                                                       | var             |

Her girişteki her ad [API başvurusunda](../reference/core/) listelenir (başvuru yalnızca İngilizcedir).
