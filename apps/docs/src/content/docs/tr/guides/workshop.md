---
title: Atölyeyi göm
description: <planedaro-workshop>, kodsuz gezegen yapıcının tamamını tek öğede toplar.
---

`<planedaro-workshop>` ziyaretçilerin kod yazmadan gezegen yapmasını sağlar: kartları seçerler,
beğendiklerini kilitler, yeniden karıştırır, halka ve ay ekler, bağlantı paylaşır; doğum kartını,
resmi, 3B modeli ya da tarifi indirir, gezegenleri kendi tarayıcılarındaki rafta saklar ve rafı
galaksi olarak görürler. Galaksi penceresi galaksiyi de indirir (kart PNG ve SVG, o anki görüntünün
resmi, `.galaxy.json` dosyası) ve gezegenlerini rafa geri koyar; paylaşım kutusundaki "Aç" gezegenin
yanında galaksi kodunu, bağlantısını ya da dosyasını da açar. Hiçbir şey bir sunucuya gönderilmez.

Yalnızca kitin herkese açık girişleri üzerine kuruludur; içindeki gezegen bir
[`<planedaro-planet>`](../planet-element/)'tir.

## Paketleyicili bir sayfada

```ts
import '@planedaro/workshop'; // <planedaro-workshop> kaydolur
```

```html
<planedaro-workshop lang="tr"></planedaro-workshop>
```

## Durağan (statik) bir sitede

`pnpm --filter @planedaro/workshop build` kendi kendine yeten tek bir dosya da yazar:
`apps/workshop/dist-embed/planedaro-workshop.js` (yaklaşık 1,4 MB, gzip ile 450 KB) ve yanında
`LICENSE.txt`. İçinde kit, three.js ve boyama worker'ı vardır. İki dosyayı da siteye kopyala ve
betiği modül olarak yükle:

```html
<script type="module" src="/planedaro/planedaro-workshop.js"></script>
<planedaro-workshop lang="tr"></planedaro-workshop>
```

Dosya bir kez yüklenir ve önbelleğe alınır; yalnızca atölyeyi gösteren sayfada yükle.

## Öznitelikler

| Öznitelik    | Ne yapar                                                                             |
| ------------ | ------------------------------------------------------------------------------------ |
| `lang`       | `tr` ya da `en` (yoksa sayfanın `lang`'i, o da yoksa İngilizce); açıkken değişebilir |
| `no-hash`    | gezegeni adresten (`#p2.…`) okuma ve adrese yazma                                    |
| `share-url`  | paylaşım bağlantılarının temel adresi (varsayılan: bu sayfa)                         |
| `shelf-key`  | rafın `localStorage` anahtarı (varsayılan `planedaro-shelf`)                         |
| `webgl`      | WebGPU olsa bile WebGL 2 ile çiz                                                     |
| `perf`       | canlı kare sayılarıyla 100 gezegenlik galaksi testi ekler (adreste `?perf` de olur)  |
| `hide-title` | öğenin kendi başlığını göstermez (sayfanın kendi başlığı varsa)                      |

`no-hash` yoksa gösterilen gezegen adreste tutulur (`#p2.…`); tarayıcının geri düğmesi de
kopyalanan adres de çalışır ve bir paylaşım bağlantısı aynı gezegeni açar.

## Olaylar ve yöntemler

| Tür        | Ad                                                                                  |
| ---------- | ----------------------------------------------------------------------------------- |
| Olaylar    | her değişiklikten sonra `planet` \{recipe\}, bağlantı kopyalanınca `share` \{link\} |
| Gezegenden | `ready`, `poke`, `failed` yukarı kabarır (galaksi penceresi açıkken ondan da)       |
| Yöntemler  | `open(recipe)` bir tarifi paylaşım bağlantısından gelmiş gibi gösterir              |
| Özellikler | `recipe`: gösterilen tarif                                                          |

## Görünüş

Öğe gölge kökü kullanır; sayfanın CSS'i içine sızmaz. Görünüşünü öğenin (ya da bir üst öğenin)
özel özellikleriyle değiştir:

```css
planedaro-workshop {
  --planedaro-font: 'Texturina', serif;
  --planedaro-bg: #0b0d14; /* arka plan */
  --planedaro-panel: #141a2b; /* kart arka planı */
  --planedaro-ink: #ece6d8; /* metin */
  --planedaro-muted: #a6aec2; /* sessiz metin */
  --planedaro-accent: #ffd27a; /* düğmeler, odak halkası */
  --planedaro-on-accent: #1a1408;
  --planedaro-line: #2c3552; /* çizgiler */
  --planedaro-stage: #10152a; /* gezegenin arkası */
  --planedaro-radius: 12px;
}
```

Yerleşim pencereye değil öğenin kendi genişliğine göre değişir (container query): 780 pikselden
itibaren iki sütun, altında tek sütun, telefonlarda etiketler denetimlerin üstünde.

## İçerik Güvenlik Politikası (CSP)

Atölye başka bir kökene ihtiyaç duymaz. Sıkı bir politika şu eklemelerle çalışır:

| Yönerge               | Neden                                                                                              |
| --------------------- | -------------------------------------------------------------------------------------------------- |
| `worker-src blob:`    | boyama worker'ı dosyanın içindedir; yoksa boyama ana iş parçacığında olur (daha yavaş ama çalışır) |
| `img-src data: blob:` | kart ve gezegen önizlemeleri                                                                       |

## Gizlilik

Raf ziyaretçinin `localStorage`'ında yaşar (en çok 24 gezegen) ve tarayıcıdan hiç çıkmaz.
Paylaşım bağlantıları yalnızca tarifi taşır. Atölye kendi başına hiçbir ağ isteği yapmaz.
