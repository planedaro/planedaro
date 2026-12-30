---
title: Atölyeyi göm
description: <planedaro-workshop>, kodsuz gezegen yapıcının tamamını tek öğede toplar.
---

`<planedaro-workshop>` ziyaretçilerin kod yazmadan gezegen yapmasını sağlar: kartları seçerler,
beğendiklerini kilitler, yeniden karıştırır, halka ve ay ekler, bağlantı paylaşır; doğum kartını,
resmi, 3B modeli ya da tarifi indirir, gezegenleri kendi tarayıcılarındaki rafta saklar ve rafı
galaksi olarak görürler. Galaksi penceresi galaksiyi de indirir (kart PNG ve SVG, o anki görüntünün
resmi, `.galaxy.json` dosyası) ve gezegenlerini rafa geri koyar; paylaşım kutusundaki "Aç" gezegenin
yanında galaksi kodunu, bağlantısını ya da dosyasını da açar. Her adım geri alınabilir. Hiçbir şey bir
sunucuya gönderilmez.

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
`apps/workshop/dist-embed/planedaro-workshop.js` (yaklaşık 1,7 MB, gzip ile 555 KB) ve yanında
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
| `packs`      | baştan yüklenecek paketler (`cute`); `none` paketler kutusunu göstermez              |
| `hide-title` | öğenin kendi başlığını göstermez (sayfanın kendi başlığı varsa)                      |
| `tab`        | gösterilen bölüm: `mix` (varsayılan), `edit`, `share` ya da `shelf`; açıkken değişir |

`no-hash` yoksa gösterilen gezegen adreste tutulur (`#p2.…`); tarayıcının geri düğmesi de
kopyalanan adres de çalışır ve bir paylaşım bağlantısı aynı gezegeni açar.

## Yaklaşmak

Sürüklemek gezegeni döndürür; fare tekerleği, iki parmak ya da **+** ve **−** tuşları gezegeni
2 kata kadar yaklaştırır, **0** bütün gezegene geri döner. Düzenle sekmesinde bir eşya seçiliyken
**+** ve **−** o eşyanın boyunu değiştirir.

## Bölümler, araç çubuğu ve geri al

Gezegenin küçük bir araç çubuğu var: **geri al**, **yinele**, sonra döndür, canlı, dürt ve fotoğraf ve video penceresi. Yanında
(daha dar bir öğede altında) bölümler sekmedir: **Karıştır** (ad, kartlar, halka ve ay, yollar ve su),
**Düzenle** (eşyaları elle taşı, döndür, ekle, bağla; yol ve nehir çiz), **Paylaş ve indir**, **Raf ve galaksi**. **Karıştır** ve **Örnek gezegen** her sekmede elinin
altındadır. Sekmeler WAI-ARIA sekme desenine uyar: ok tuşları, Home ve End aralarında gezer.

Gezegeni değiştiren her adım geri alınabilir (en çok 100 adım): karıştırmak, örnek gezegen, bir
kart, bir renk, halka, ay, ad, her elle düzenleme, koddan, dosyadan ya da raftan açılan gezegen.
Sürgüyü sürüklemek, adı yazmak, bir eşyayı sürüklemek ya da ok tuşunu basılı tutmak tek adımdır. Kilitler ve görünüm düğmeleri adım değildir. Kısayollar Ctrl+Z,
Ctrl+Shift+Z ve Ctrl+Y'dir (Mac'te Cmd), odak atölyedeyken; ad kutusunda Ctrl+Z, her yazı
kutusunda olduğu gibi yazıyı geri alır. Geçmiş sayfa yüklenince sıfırdan başlar (gezegeni adres
geri getirir).

## Düzenle

**Düzenle** sekmesi tek tek eşyalarla çalışır. Bir eşyaya dokununca seçilir: durduğu yeri bir
halka gösterir (sığıyorsa yeşil, sığmıyorsa kırmızı). Sonra:

- **sürükle**, taşınsın; boş yuvası olan bir eşyanın üstüne bırakılan küçük bir eşya en yakın
  yuvaya oturur, gezegenin kurallarının izin vermediği bir taşıma nedeniyle geri çevrilir (örneğin
  "Yolda bir şey var.");
- **sarı halkayı** sürükle, dönsün; **halkadaki topuzu** sürükle, büyüsün ya da küçülsün;
  telefonda iki parmakla **çevir ve sıkıştır**;
- sekmedeki düğmeler: yalnız bunu yeniden karıştır, döndür, küçült, büyüt, çoğalt, sil,
  boru ya da köprüyle bağla, renk, malzeme ve hareket;
- **Üstüne ne konur?**: seçili eşyada boş yer varsa (masa, raf, sandalye, pencere pervazı) oraya
  sığan küçük eşyaların listesi; her basış üstüne bir tane koyar;
- **Eşya ekle**: aileler arasında ara, birini görünümün ortasına ekle;
- **Canlandır gösterisi**: gösteriyi oynat, zaman çizgisinde bir an seç ve oraya bir eylem ekle
  (zıpla, dön, parla…); her adımın zamanı değiştirilebilir ya da adım silinebilir. **Olay**,
  dürtülünce gezegenin bütün olarak önce ne yapacağını seçer: parçalara ayrılıp birleşmek,
  atomlarına ayrılıp yeniden toplanmak, tohumdan doğmak, deprem, kara deliğe çekilip geri
  fırlatılmak, güneş tutulması, meteor yağmuru, havai fişek, saniyeler içinde bir gün ya da karttan
  çıkmak. Gösterinin adımları ondan
  sonra gelir. Yeniden karıştırınca olay kalır, Örnek gezegen olaysız başlar; hareketin azaltılmasını
  isteyen ziyaretçide olay kısa, sakin bir nefese döner;
- **Yollar ve nehirler**: bir tür (yol, patika, nehir) ve genişlik seç, **Çiz**'e bas ve gezegenin
  üstünde sürükle. Çizgi yumuşatılır ve düzlenir; bir eşyanın üstünde (ya da yanında) başlayan ya
  da biten uç ona bağlanır ve eşya taşınınca onunla gider. **Silgi** üstünden geçtiğin yeri siler
  (ortadan kesilen yol ikiye ayrılır). Her yol bir silme düğmesiyle listelenir; Escape aracı
  kapatır. Nehrin üstünden geçen yola köprü kurulur, yolun üstüne konan eşya bildirilir.

Düzenle sekmesindeki kısayollar (yazı kutularının dışında): oklar seçili eşyayı biraz taşır
(odak gezegendeyken), R ve Shift+R döndürür, + ve − boyunu değiştirir, D çoğaltır, Delete siler,
Escape seçimi bırakır. Düzenle dışında dokunmak gezegeni eskisi gibi dürter; Düzenle sekmesinde
dokunmak seçer.

Elle yapılanlar korunur: bir kartı, bir rengi değiştirmek ya da **Karıştır**'a basmak taşıdığın,
eklediğin ya da değiştirdiğin her eşyayı yerinde tutar, kalanını onların çevresinde karıştırır.
**Örnek gezegen** sıfırdan başlar. Düzenlemeler tarifin geri kalanı gibi paylaşım bağlantısıyla,
dosyayla ve rafla taşınır.

## Biçim ve arazi

Karıştır sekmesindeki **Biçim ve arazi** kutusu gövdenin biçimini (küre, basık, yumurta, köşeli,
yumrulu) ve arazisini (düz, tepeler, dağlar, kanyonlar, basamaklar, kraterler, yanardağ) seçer.
Sürgüler biçimin gücünü, arazinin yüksekliğini ve gezegenin ne kadarının deniz olacağını ayarlar.
Zar yalnız bunları, iklime yakışacak biçimde yeniden atar; kilit **Karıştır**'a basınca onları yerinde
tutar. Kilit yokken Karıştır her gezegene yeni bir arazi atar, yaklaşık yedi gezegenden biri pürüzsüz
küre kalır. **Örnek gezegen** her zaman öyledir. Kodda: tarifteki `form` ve `terrain` ya da
düzenleyicinin `form` ve `terrain` adımları.

## Paketler

Karıştır sekmesindeki **Paketler** kitin sevimli ve oyuncak paketini ekler: kartlara yeni konu ve üsluplar,
Düzenle sekmesine yeni eşya ve canlılar, süslere dört yüz. Biri düğmeye basana kadar kapalıdır ve
ekrandaki gezegen olduğu gibi kalır. Sonrasında, sayfa kapanana kadar, Karıştır da paketten seçebilir.
Paketi kullanan bir gezegen bağlantısından ya da dosyasından düğmeye basmadan açılır.

`packs="cute"` paketi baştan yükler, `packs="none"` kutuyu göstermez. Ayrıntısı
[İçerik paketleri](../packs/) sayfasında.

## Süsler

Düzenle sekmesinin sonundaki **Süsler** gezegenin bütününe bir şey giydirir: kulaklık, kulak
ısıtıcı, silindir şapka, bere, taç, parti şapkası, büyücü şapkası, çiçek tacı, antenler, atkı,
papyon ya da gözlük. Her biri bir yer tutar (baş, kulaklar, boyun ya da yüz); aynı yere ikincisini
takınca ilki çıkar. Süs gezegenin üstüne oturur ve altında kalanı gizler (şapkanın altındaki ev
çizilmez ama tarifte durur: şapkayı çıkarınca geri gelir). Takılı her süsün bir rengi ve küçük bir
eğimi var. Süsler gezegenin üslubuyla çizilir, ışığı olanlar gece yanar (tacın taşları, antenlerin
uçları), 3B modele girer ve doğum kartında adı yazar. Kodda: tarifteki `accessories` ya da
düzenleyicinin `accessory-add`, `accessory-set` ve `accessory-remove` adımları.

## Işık ve halkalar

Düzenle sekmesinin son kutusu **Işık ve halkalar** gezegenin çevresindeki parıltıyı ayarlar: rengini
(paletin rengine dönmek için **Paletten al**) ve gücünü. **Kutup ışığı** iki kutbun üstüne yavaşça
dalgalanan, gece daha parlak yanan ışık perdeleri koyar; yalnızca görüntüdür, 3B modele girmez. Her
halkanın kendi stili ve rengi olur. Karıştırıcının seçtiği dört stilin (düz, çizgili, taneli, toz)
yanında elle seçilen sekiz stil var: gece yanan ampul zinciri, halkanın çevresinde sallanan notalar,
gezegenin adını (Türkçe harfler de) yazıp kayan kayan yazı, kâğıt şerit, örgü ip, buz, kristal ve
çiçek zinciri. Karıştırıcı elle seçilen stilleri hiç seçmez, yani bir tohum eskisi gibi aynı gezegeni
yapar; yeniden karıştırınca parıltı rengin, kutup ışığın ve halka stillerin kalır. Kodda: tarifteki
`atmosphere.tint`, `atmosphere.aurora` ve her halkanın `style` alanı ya da düzenleyicinin `air` ve
`ring` adımları.

## İki gezegeni birleştirmek

**Raf ve galaksi**'de iki gezegeni ebeveyn seç (her birinin yanındaki iki halkalı düğme) ve
**Birleştir**'e bas: ikisinden de bir şeyler taşıyan yeni bir gezegen doğar. Her kart (konu,
üslup, sakin, eylem, hava, iklim, sır) ebeveynlerden birinden gelir, renkler ikisinin karışımıdır,
halkalar, aylar, olay ve süsler ikisinden birinden gelir, kasaba çocuğun kendi kartlarından yeniden kurulur.
**Yenilik** (0–1) bazı kartların iki ebeveynde de olmayan bir şey seçmesine izin verir. Her basış
başka bir çocuk verir; tek geri alma adımı geri döner. Çocuğun doğum kartında ebeveynleri yazar
("Ebeveynler: A × B"). Kodda: `@planedaro/kit/mixer` içinden `crossPlanets(a, b, { seed, locks, mutation })`.

**Kimden ne gelsin?** iki ebeveyn seçilince açılır: her kart, renkler, biçim ve arazi, halka ve ay,
süsler ve olay için bir satır. Bir satırı ebeveynlerden birine kilitlersen çocukta tam onunki olur
("üslubu annesinden gelsin"); gerisi şansa kalır. Kilit yalnız kendi satırını değiştirir ve aynı iki
ebeveyn seçiliyken durur. Kodda: `locks`, örneğin `{ style: 'a', palette: 'b', wear: 'a' }` (adları
`CROSS_CARDS` ve `CROSS_PARTS` sayar).

**Soy ağacı** rafı kuşaklara göre dizilmiş bir galaksi olarak gösterir: her ebeveynden çocuğuna ince
bir çizgi gider, eski kuşaklar içeride döner, bir gezegene uçunca atalarının ve torunlarının çizgileri
parlar. Birleştirilen gezegen ebeveynlerinin katalog numaralarını da saklar, yani adı değişen ebeveyn
yine bulunur; 0.4'ten önce birleştirilenler, o adı yalnız bir gezegen taşıyorsa adla eşleşir. Bkz.
[Soy ağaçları](../galaxy/#soy-ağaçları).

**Karıştır** sekmesindeki **Yollar ve su** (Yok, Nehirler, Yollar, Yollar ve nehirler) yolları
karıştırıcıya döşetir. Senin çizdiğin yollar elle yapılanlar gibi korunur; karıştırıcınınkiler
her seferinde yeniden döşenir.

## Günün gezegeni

Karıştır sekmesindeki **Günün gezegeni** tarihten doğan bir gezegen açar. Aynı tarihe bakan herkes aynı
gezegeni görür, arkasında sunucu yoktur: bugününki tek basışla, 1900'den beri herhangi bir gününki
tarihiyle, örneğin birinin doğduğu gün. Öteki gezegenlerden farkı yoktur: değiştir, rafa koy, paylaş.
Kodda: `@planedaro/kit/mixer` içinden `dailyPlanet('2026-12-30')`; ziyaretçinin kendi bugünü için
`dayKey(new Date())`. Sayfaya yüklenen paketler onu değiştirmez. Kitin sonraki bir sürümü bir günü başka
karıştırabilir; gezegeni tarihiyle değil bağlantısıyla ya da dosyasıyla sakla.

## Fotoğraf ve video

Kamera düğmesi **Fotoğraf ve video** penceresini açar: önizleme, boyut, arka plan ve dört sürgü
(yakınlık, çevir, eğ, yükseklik). Önizlemeyi sürüklemek de çevirir ve eğer.

- **Fotoğraf**: kare, hikâye, telefon ya da masaüstü duvar kâğıdı (4K'ya kadar) ya da ziyaretçinin
  kendi ekranı boyutunda PNG. Arka plan gezegenin havasının gökyüzü, yıldızlar, gezegenin renklerinde
  bir ışıma, düz renk ya da saydam olabilir. Gezegenin kodu içindedir, yani resim gezegeni yeniden açar.
- **Video**: başa sıçramadan dönen 4–12 saniyelik bir tam tur ya da dürtme gösterisi; saniyede 30 kare,
  Full HD. Her kare kendi vaktinde çizilir: yavaş bir telefon da aynı akıcı videoyu yapar, yalnız daha
  geç; istenince durdurulur. Dosya MP4 (H.264), tarayıcının H.264 kodlayıcısı yoksa WebM olur. Video
  kodlayıcısı olmayan tarayıcı bunu söyler, fotoğraf yine çalışır.

Dosyalar tarayıcıda hazırlanır, hiçbir yere gönderilmez. "Hareketi azalt" açıksa önizleme **Oynat**'a
basılana kadar durur.

## Olaylar ve yöntemler

| Tür        | Ad                                                                                    |
| ---------- | ------------------------------------------------------------------------------------- |
| Olaylar    | her değişiklikten sonra `planet` \{recipe\}, bağlantı kopyalanınca `share` \{link\}   |
| Olaylar    | her adım kaydedilince, geri alınınca ya da yinelenince `history` \{canUndo, canRedo\} |
| Gezegenden | `ready`, `poke`, `failed` yukarı kabarır (galaksi penceresi açıkken ondan da)         |
| Yöntemler  | `open(recipe)` bir tarifi paylaşım bağlantısından gelmiş gibi gösterir                |
| Yöntemler  | `undo()`, `redo()`: geri alınacak ya da yinelenecek bir şey yoksa false döner         |
| Özellikler | `recipe`: gösterilen tarif; `canUndo`, `canRedo`                                      |

## Görünüş

Öğe gölge kökü kullanır; sayfanın CSS'i içine sızmaz. Görünüşünü özel özelliklerle değiştir;
bunları öğenin kendisine de bir üst öğeye de yazabilirsin (öğeye yazılan
`--planedaro-accent: var(--accent)` senin kendi `--accent`'ini alır):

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
  --planedaro-sheet: #141a2b; /* telefondaki panel (varsayılan: kart arka planı) */
  --planedaro-tab: #ffd27a; /* açık sekmenin işareti (varsayılan: vurgu rengi) */
  --planedaro-height: min(100svh, 860px); /* telefonda öğenin yüksekliği */
}
```

Daha fazlası için parçalarını `::part()` ile biçimlendir:

| Parça                                       | Ne                                                    |
| ------------------------------------------- | ----------------------------------------------------- |
| `root`                                      | öğenin içindeki her şey                               |
| `stage`, `toolbar`, `status`                | gezegen, araç çubuğu ve durum satırı                  |
| `sheet`, `handle`, `actions`, `tabs`, `tab` | bölümler, telefon panelinin tutamağı, Karıştır çubuğu |
| `panel`, `card`, `field`                    | bir bölüm, içindeki bir satır, bir giriş ya da liste  |
| `button`, `button-primary`                  | düğmeler (Karıştır ikisi birden)                      |
| `dialog`                                    | galaksi penceresi, fotoğraf ve video penceresi        |
| `planet-canvas`, `planet-status`            | gezegenin kendi parçaları (`<planedaro-planet>`'ten)  |

```css
planedaro-workshop::part(tab) {
  text-transform: uppercase;
}
planedaro-workshop::part(button-primary) {
  border-radius: 999px;
}
```

Özel özelliklerin ve parçaların adları herkese açık API'nin parçasıdır: değişmeleri kırıcı
değişikliktir.

Yerleşim pencereye değil öğenin kendi genişliğine göre değişir (container query): 780 pikselden
itibaren iki sütun, 640 pikselden itibaren tek sütun. Daha darda (telefonda) gezegen öğeyi
doldurur, bölümler altından kayarak açılan bir panelde durur: kapalı (yalnız Karıştır ve
sekmeler), yarım (gezegen üstünde görünmeye devam eder) ya da tam. Tutamağı sürükle, ona dokun ya
da üstündeyken ok tuşlarını kullan. Panel öğenin içinde kalır, sayfa kendi kaydırmasını korur;
telefonda öğe `--planedaro-height` kadar uzundur.

## İçerik Güvenlik Politikası (CSP)

Atölye başka bir kökene ihtiyaç duymaz. Sıkı bir politika şu eklemelerle çalışır:

| Yönerge               | Neden                                                                                              |
| --------------------- | -------------------------------------------------------------------------------------------------- |
| `worker-src blob:`    | boyama worker'ı dosyanın içindedir; yoksa boyama ana iş parçacığında olur (daha yavaş ama çalışır) |
| `img-src data: blob:` | kart ve gezegen önizlemeleri                                                                       |

## Gizlilik

Raf ziyaretçinin `localStorage`'ında yaşar (en çok 24 gezegen) ve tarayıcıdan hiç çıkmaz.
Paylaşım bağlantıları yalnızca tarifi taşır. Atölye kendi başına hiçbir ağ isteği yapmaz.
