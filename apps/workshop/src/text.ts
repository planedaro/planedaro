/**
 * The workshop's own words in Turkish and English. Names of card values (topics, styles, …)
 * come from the kit's locales, so the workshop and the birth card always say the same thing.
 */
import type { CardName } from '@planedaro/kit/mixer';

export interface WorkshopText {
  code: 'tr' | 'en';
  title: string;
  cards: Record<CardName, string>;
  rings: string;
  moons: string;
  /** K12c: the "roads and water" choice and its four values. */
  ways: string;
  waysNames: Record<'none' | 'rivers' | 'roads' | 'both', string>;
  /** 0.4: the "Form and land" box. */
  land: string;
  landHint: string;
  landRoll: string;
  landLock: string;
  form: string;
  formAmount: string;
  terrain: string;
  terrainHeight: string;
  sea: string;
  name: string;
  namePlaceholder: string;
  seed: string;
  mix: string;
  mixHint: string;
  packs: string;
  packsHint: string;
  packNames: Record<string, string>;
  packLoading(name: string): string;
  packReady(name: string): string;
  packFailed(name: string): string;
  example: string;
  roll: (card: string) => string;
  lock: (card: string) => string;
  locked: string;
  main: string;
  accent: string;
  spin: string;
  living: string;
  poke: string;
  share: string;
  copyLink: string;
  copied: string;
  copyFailed: string;
  open: string;
  openPlaceholder: string;
  openFile: string;
  openButton: string;
  opened: (name: string) => string;
  openFailed: string;
  download: string;
  cardPng: string;
  cardSvg: string;
  planetPng: string;
  glb: string;
  json: string;
  working: string;
  saved: (file: string) => string;
  shelf: string;
  shelfEmpty: string;
  shelfAdd: string;
  shelfAdded: (name: string) => string;
  shelfFull: (max: number) => string;
  shelfOpen: string;
  shelfRemove: (name: string) => string;
  shelfNote: string;
  /** K16: crossing two shelf planets. */
  cross: string;
  crossHint: string;
  crossNew: string;
  crossPick: (name: string) => string;
  crossed: (a: string, b: string) => string;
  galaxy: string;
  galaxyClose: string;
  galaxyNeeds: string;
  galaxyName: string;
  galaxyDownload: string;
  galaxyCardPng: string;
  galaxyCardSvg: string;
  galaxyPicture: string;
  galaxyFile: string;
  galaxyToShelf: string;
  galaxyOpened: (name: string) => string;
  galaxyShelved: (count: number) => string;
  galaxyShelfFull: (count: number, max: number) => string;
  ready: (name: string, objects: number) => string;
  building: string;
  failed: string;
  notes: string;
  unnamed: string;
  dragHint: string;
  tabs: string;
  tabMix: string;
  tabShare: string;
  tabShelf: string;
  tools: string;
  undo: string;
  redo: string;
  sheet: string;
  tabEdit: string;
  edit: EditText;
}

/** Words of the Edit tab (K12b). */
export interface EditText {
  hint: string;
  dragHint: string;
  none: string;
  inSlot: string;
  objects: string;
  pickNone: string;
  reroll: string;
  turnLeft: string;
  turnRight: string;
  smaller: string;
  bigger: string;
  duplicate: string;
  remove: string;
  join: string;
  joinAs: string;
  joinHint: (what: string) => string;
  color: string;
  material: string;
  materialDefault: string;
  motion: string;
  still: string;
  motionReduced: string;
  align: string;
  onIt: string;
  add: string;
  addFilter: string;
  addNone: string;
  added: (what: string) => string;
  show: string;
  showHint: string;
  showPlay: string;
  showTime: string;
  showAction: string;
  showAdd: string;
  showEmpty: string;
  /** K15: the event the whole planet plays first. */
  event: string;
  eventNone: string;
  /** K14: what the whole planet wears. */
  wear: string;
  wearHint: string;
  wearEmpty: string;
  wearColor: (what: string) => string;
  wearTilt: (what: string) => string;
  wearRemove: (what: string) => string;
  /** K14b: the glow round the planet, polar lights and ring styles. */
  light: string;
  lightHint: string;
  glowColor: string;
  glowAuto: string;
  glowStrength: string;
  aurora: string;
  ringStyle: (n: number) => string;
  ringColor: (n: number) => string;
  noRings: string;
  cueTime: (n: number) => string;
  cueRemove: (n: number) => string;
  /** Show actions (jump, spin, …); the kit has no names for them. */
  actions: Record<string, string>;
  /** Why an edit was refused, per `EditReason`. */
  reasons: Record<string, string>;
  refused: string;
  pipeRemoved: (id: string) => string;
  moreRemoved: (n: number) => string;
  keys: string;
  /** K12c: drawing roads, trails and rivers. */
  paths: string;
  pathsHint: string;
  pathKind: string;
  pathWidth: string;
  draw: string;
  erase: string;
  drawing: string;
  erasing: string;
  pathsEmpty: string;
  pathRemove: (what: string) => string;
  pathAdded: (what: string) => string;
  pathTied: string;
  pathOver: (id: string, what: string) => string;
  standsOnPath: (what: string, path: string) => string;
}

export const TEXT: Record<'tr' | 'en', WorkshopText> = {
  tr: {
    code: 'tr',
    title: 'Gezegen atölyesi',
    cards: {
      topic: 'Konu',
      style: 'Üslup',
      palette: 'Renkler',
      climate: 'İklim',
      mood: 'Saat ve hava',
      tempo: 'Tempo',
      dweller: 'Sakin',
      action: 'Eylem',
      secret: 'Sır',
    },
    rings: 'Halka',
    moons: 'Ay',
    ways: 'Yollar ve su',
    waysNames: { none: 'Yok', rivers: 'Nehirler', roads: 'Yollar', both: 'Yollar ve nehirler' },
    land: 'Biçim ve arazi',
    landHint: 'Kasaba, yollar ve nehirler seçtiğin araziye uyar.',
    landRoll: 'Biçimi ve araziyi yeniden at',
    landLock: 'Biçimi ve araziyi kilitle',
    form: 'Biçim',
    formAmount: 'Biçimin gücü',
    terrain: 'Arazi',
    terrainHeight: 'Yükseklik',
    sea: 'Deniz',
    name: 'Adı',
    namePlaceholder: 'gezegenine bir ad ver',
    seed: 'Tohum',
    mix: 'Karıştır',
    mixHint: 'Kilitli kartlar yerinde kalır.',
    packs: 'Paketler',
    packsHint: 'Yeni konular, üsluplar, eşyalar ve canlılar ekler. Karıştır da artık onlardan seçebilir.',
    packNames: { cute: 'Sevimli ve oyuncak' },
    packLoading: (name) => `“${name}” paketi yükleniyor…`,
    packReady: (name) => `“${name}” paketi hazır: kartlara ve eşya listesine eklendi.`,
    packFailed: (name) => `“${name}” paketi yüklenemedi. Bağlantını denetleyip yeniden dene.`,
    example: 'Örnek gezegen',
    roll: (card) => `${card} kartını yeniden at`,
    lock: (card) => `${card} kartını kilitle`,
    locked: 'kilitli',
    main: 'Ana renk',
    accent: 'Vurgu rengi',
    spin: 'Dönsün',
    living: 'Canlı',
    poke: 'Dürt',
    share: 'Paylaş',
    copyLink: 'Bağlantıyı kopyala',
    copied: 'Bağlantı kopyalandı.',
    copyFailed: 'Kopyalanamadı; bağlantı adres çubuğunda.',
    open: 'Aç',
    openPlaceholder: 'paylaşım kodu ya da bağlantısı',
    openFile: 'Dosyadan aç',
    openButton: 'Aç',
    opened: (name) => `${name} açıldı.`,
    openFailed: 'Bu kodda ya da dosyada gezegen ya da galaksi bulunamadı.',
    download: 'İndir',
    cardPng: 'Doğum kartı (PNG)',
    cardSvg: 'Doğum kartı (SVG)',
    planetPng: 'Gezegen resmi (PNG)',
    glb: '3B model (GLB)',
    json: 'Tarif (JSON)',
    working: 'Hazırlanıyor…',
    saved: (file) => `${file} indirildi.`,
    shelf: 'Rafım',
    shelfEmpty: 'Raf boş. Beğendiğin gezegeni rafa koy.',
    shelfAdd: 'Rafa koy',
    shelfAdded: (name) => `${name} rafa kondu.`,
    shelfFull: (max) => `Raf dolu (en çok ${max} gezegen). Önce birini kaldır.`,
    shelfOpen: 'Aç',
    shelfRemove: (name) => `${name} gezegenini raftan kaldır`,
    shelfNote: 'Raf yalnızca bu tarayıcıda durur; hiçbir yere gönderilmez.',
    cross: 'Birleştir',
    crossHint:
      'Raftan iki gezegeni ebeveyn seç, Birleştir: ikisinden de bir şeyler taşıyan yeni bir gezegen doğar. Her basışta başka bir çocuk.',
    crossNew: 'Yenilik',
    crossPick: (name) => `${name} gezegenini ebeveyn seç`,
    crossed: (a, b) => `${a} × ${b}: yeni bir gezegen doğdu.`,
    galaxy: 'Galaksi olarak gör',
    galaxyClose: 'Kapat',
    galaxyNeeds: 'Galaksi için rafta en az iki gezegen olmalı.',
    galaxyName: 'Rafımın galaksisi',
    galaxyDownload: 'Galaksiyi indir',
    galaxyCardPng: 'Galaksi kartı (PNG)',
    galaxyCardSvg: 'Galaksi kartı (SVG)',
    galaxyPicture: 'Galaksi resmi (PNG)',
    galaxyFile: 'Galaksi dosyası (JSON)',
    galaxyToShelf: 'Gezegenlerini rafa koy',
    galaxyOpened: (name) => `${name} galaksisi açıldı.`,
    galaxyShelved: (count) => (count ? `${count} gezegen rafa kondu.` : 'Bu gezegenlerin hepsi zaten rafta.'),
    galaxyShelfFull: (count, max) => `${count} gezegen rafa kondu; raf doldu (en çok ${max} gezegen).`,
    ready: (name, objects) => `${name} hazır: ${objects} nesne.`,
    building: 'Gezegen kuruluyor…',
    failed: 'Gezegen kurulamadı.',
    notes: 'Notlar',
    unnamed: 'Adsız gezegen',
    dragHint: 'Sürükle: döndür · Dokun: dürt',
    tabs: 'Atölye bölümleri',
    tabMix: 'Karıştır',
    tabShare: 'Paylaş ve indir',
    tabShelf: 'Raf ve galaksi',
    tools: 'Gezegen araçları',
    undo: 'Geri al',
    redo: 'Yinele',
    sheet: 'Paneli büyüt ya da küçült',
    tabEdit: 'Düzenle',
    edit: {
      hint: 'Bir eşyaya dokun ya da listeden seç. Seçili eşyayı sürükle: taşı. Sarı halka: döndür, halkadaki top: büyüt ya da küçült. Telefonda iki parmak: çevir ve sıkıştır.',
      dragHint: 'Dokun: seç · Seçileni sürükle: taşı · Boşluğu sürükle: döndür',
      none: 'Bir eşyaya dokun',
      inSlot: 'bir yuvada',
      objects: 'Eşyalar',
      pickNone: '— seçili değil —',
      reroll: 'Yalnız bunu yeniden karıştır',
      turnLeft: 'Sola döndür',
      turnRight: 'Sağa döndür',
      smaller: 'Küçült',
      bigger: 'Büyüt',
      duplicate: 'Çoğalt',
      remove: 'Sil',
      join: 'Bağla',
      joinAs: 'Bağlantı türü',
      joinHint: (what) => `${what} için ikinci eşyaya dokun (Esc: vazgeç).`,
      color: 'Renk',
      material: 'Malzeme',
      materialDefault: 'Üslubun malzemesi',
      motion: 'Hareket',
      still: 'Durgun',
      motionReduced: 'Hareket kaydedildi; "hareketi azalt" açık olduğu için oynamıyor.',
      align: 'Hizala',
      onIt: 'Üstüne ne konur?',
      add: 'Eşya ekle',
      addFilter: 'Eşya ara',
      addNone: 'Bu adla eşya yok.',
      added: (what) => `${what} eklendi.`,
      show: 'Canlandır gösterisi',
      showHint: 'Dürtünce oynayan gösteri: seçili eşyaya bir eylem seç, sürgüyle zamanını ayarla, ekle.',
      showPlay: 'Gösteriyi oynat',
      showTime: 'Gösteri zamanı',
      showAction: 'Eylem',
      showAdd: 'Bu ana ekle',
      showEmpty: 'Gösteride henüz bir şey yok.',
      event: 'Olay',
      eventNone: 'Yok',
      wear: 'Süsler',
      wearHint:
        'Gezegenin bütününe bir şey giydir. Aynı yere ikinci bir süs gelince eskisi çıkar; altında kalan eşyalar görünmez.',
      wearEmpty: 'Gezegen henüz bir şey giymiyor.',
      wearColor: (what) => `${what} rengi`,
      wearTilt: (what) => `${what} eğimi`,
      wearRemove: (what) => `${what} çıkar`,
      light: 'Işık ve halkalar',
      lightHint: 'Gezegenin çevresindeki parıltının rengi ve gücü, kutup ışıkları ve her halkanın stili.',
      glowColor: 'Parıltı rengi',
      glowAuto: 'Paletten al',
      glowStrength: 'Parıltı gücü',
      aurora: 'Kutup ışığı',
      ringStyle: (n) => `${n}. halkanın stili`,
      ringColor: (n) => `${n}. halkanın rengi`,
      noRings: 'Halka yok. Karıştır sekmesinden halka sayısını artırabilirsin.',
      cueTime: (n) => `${n}. adımın zamanı (saniye)`,
      cueRemove: (n) => `${n}. adımı sil`,
      actions: {
        jump: 'Zıpla',
        spin: 'Dön',
        flash: 'Parla',
        wobble: 'Titre',
        puff: 'Puf',
        chime: 'Çal',
        blink: 'Yanıp sön',
        shake: 'Silkelen',
        beacon: 'Işık çevir',
      },
      reasons: {
        'unknown-node': 'Bu eşya artık yok.',
        'unknown-family': 'Bu eşya bu sürümde yok.',
        overlap: 'Yolda bir şey var.',
        'cell-full': 'Burada zaten üç eşya var.',
        budget: 'Gezegen üçgen bütçesinin sınırında.',
        limit: 'Bir sınıra ulaşıldı (eşya, bağlantı ya da hareketli eşya sayısı).',
        'not-small': 'Yuvalara yalnız küçük eşyalar girer.',
        'slot-full': 'Bu yuva dolu.',
        'too-big': 'Bu yuva için çok büyük.',
        'too-deep': 'Üst üste en çok dört kat olur.',
        'no-space': 'Yakında boş yer yok.',
        'pipe-too-long': 'Bağlamak için çok uzak.',
        'pipe-blocked': 'Bağlantının yolunda bir şey var.',
        'not-allowed': 'Bu burada yapılamaz.',
        invalid: 'Bu değişiklik gezegeni bozardı, yapılmadı.',
        'too-short': 'Çizgi yol olmak için çok kısa.',
      },
      refused: 'Yapılamadı.',
      pipeRemoved: (id) => `${id} bağlantısı kaldırıldı: uçları artık uymuyor.`,
      moreRemoved: (n) => `Onunla birlikte ${n} eşya daha silindi.`,
      keys: 'Klavye: Delete sil · R / Shift+R döndür · + / − boyut · D çoğalt · oklar kaydır · Esc bırak',
      paths: 'Yollar ve nehirler',
      pathsHint:
        'Türünü seç, "Çiz"e bas ve parmağınla ya da fareyle gezegenin üstüne çiz; çizgi kendiliğinden yumuşar. Ucunu bir evin yanına bırakırsan yol ona bağlanır ve ev taşınınca peşinden gelir. Silgiyle bir parçasını silersin.',
      pathKind: 'Tür',
      pathWidth: 'Genişlik',
      draw: 'Çiz',
      erase: 'Silgi',
      drawing: 'Çizmek için gezegenin üstünde sürükle (Esc: bitir).',
      erasing: 'Silmek için yolun üstünde sürükle (Esc: bitir).',
      pathsEmpty: 'Henüz yol ya da nehir yok.',
      pathRemove: (what) => `${what} sil`,
      pathAdded: (what) => `${what} eklendi.`,
      pathTied: 'ucu bir eşyaya bağlı',
      pathOver: (id, what) => `${id} bir eşyanın üstünden geçiyor (${what}).`,
      standsOnPath: (what, path) => `${what} bir yolun üstünde duruyor (${path}).`,
    },
  },
  en: {
    code: 'en',
    title: 'Planet workshop',
    cards: {
      topic: 'Topic',
      style: 'Style',
      palette: 'Colours',
      climate: 'Climate',
      mood: 'Time and weather',
      tempo: 'Tempo',
      dweller: 'Dweller',
      action: 'Action',
      secret: 'Secret',
    },
    rings: 'Rings',
    moons: 'Moons',
    ways: 'Roads and water',
    waysNames: { none: 'None', rivers: 'Rivers', roads: 'Roads', both: 'Roads and rivers' },
    land: 'Form and land',
    landHint: 'The town, the roads and the rivers follow the land you pick.',
    landRoll: 'Roll the form and the land again',
    landLock: 'Lock the form and the land',
    form: 'Form',
    formAmount: 'How strong',
    terrain: 'Land',
    terrainHeight: 'Height',
    sea: 'Sea',
    name: 'Name',
    namePlaceholder: 'give your planet a name',
    seed: 'Seed',
    mix: 'Mix',
    mixHint: 'Locked cards stay as they are.',
    packs: 'Packs',
    packsHint: 'Adds new topics, styles, objects and friends. Mix can pick from them too.',
    packNames: { cute: 'Cute and toys' },
    packLoading: (name) => `Loading the “${name}” pack…`,
    packReady: (name) => `The “${name}” pack is ready: its cards and objects are in the lists.`,
    packFailed: (name) => `The “${name}” pack could not be loaded. Check the connection and try again.`,
    example: 'Sample planet',
    roll: (card) => `Roll the ${card.toLowerCase()} card again`,
    lock: (card) => `Lock the ${card.toLowerCase()} card`,
    locked: 'locked',
    main: 'Main colour',
    accent: 'Accent colour',
    spin: 'Spin',
    living: 'Living',
    poke: 'Poke',
    share: 'Share',
    copyLink: 'Copy link',
    copied: 'Link copied.',
    copyFailed: 'Could not copy; the link is in the address bar.',
    open: 'Open',
    openPlaceholder: 'share code or link',
    openFile: 'Open a file',
    openButton: 'Open',
    opened: (name) => `${name} is open.`,
    openFailed: 'No planet or galaxy found in this code or file.',
    download: 'Download',
    cardPng: 'Birth card (PNG)',
    cardSvg: 'Birth card (SVG)',
    planetPng: 'Planet picture (PNG)',
    glb: '3D model (GLB)',
    json: 'Recipe (JSON)',
    working: 'Preparing…',
    saved: (file) => `${file} downloaded.`,
    shelf: 'My shelf',
    shelfEmpty: 'The shelf is empty. Put a planet you like on it.',
    shelfAdd: 'Put on shelf',
    shelfAdded: (name) => `${name} is on the shelf.`,
    shelfFull: (max) => `The shelf is full (at most ${max} planets). Remove one first.`,
    shelfOpen: 'Open',
    shelfRemove: (name) => `Remove ${name} from the shelf`,
    shelfNote: 'The shelf stays in this browser only; nothing is sent anywhere.',
    cross: 'Cross',
    crossHint:
      'Pick two planets on the shelf as parents and press Cross: a new planet is born with something of both. Each press gives another child.',
    crossNew: 'Newness',
    crossPick: (name) => `Pick ${name} as a parent`,
    crossed: (a, b) => `${a} × ${b}: a new planet is born.`,
    galaxy: 'See as a galaxy',
    galaxyClose: 'Close',
    galaxyNeeds: 'A galaxy needs at least two planets on the shelf.',
    galaxyName: 'My shelf galaxy',
    galaxyDownload: 'Download the galaxy',
    galaxyCardPng: 'Galaxy card (PNG)',
    galaxyCardSvg: 'Galaxy card (SVG)',
    galaxyPicture: 'Galaxy picture (PNG)',
    galaxyFile: 'Galaxy file (JSON)',
    galaxyToShelf: 'Put its planets on the shelf',
    galaxyOpened: (name) => `The galaxy ${name} is open.`,
    galaxyShelved: (count) =>
      count
        ? `${count} ${count === 1 ? 'planet is' : 'planets are'} on the shelf now.`
        : 'These planets are all on the shelf already.',
    galaxyShelfFull: (count, max) =>
      `${count} ${count === 1 ? 'planet' : 'planets'} put on the shelf; it is full now (at most ${max} planets).`,
    ready: (name, objects) => `${name} is ready: ${objects} objects.`,
    building: 'Building the planet…',
    failed: 'The planet could not be built.',
    notes: 'Notes',
    unnamed: 'Unnamed planet',
    dragHint: 'Drag: turn · Tap: poke',
    tabs: 'Workshop sections',
    tabMix: 'Mix',
    tabShare: 'Share and download',
    tabShelf: 'Shelf and galaxy',
    tools: 'Planet tools',
    undo: 'Undo',
    redo: 'Redo',
    sheet: 'Make the panel bigger or smaller',
    tabEdit: 'Edit',
    edit: {
      hint: 'Tap an object or pick it from the list. Drag the selected object to move it. The yellow ring turns it, the knob on the ring sizes it. On a phone, two fingers twist and pinch.',
      dragHint: 'Tap: select · Drag the selection: move · Drag elsewhere: turn',
      none: 'Tap an object',
      inSlot: 'in a slot',
      objects: 'Objects',
      pickNone: '— none selected —',
      reroll: 'Mix this one again',
      turnLeft: 'Turn left',
      turnRight: 'Turn right',
      smaller: 'Smaller',
      bigger: 'Bigger',
      duplicate: 'Duplicate',
      remove: 'Delete',
      join: 'Join',
      joinAs: 'Join with',
      joinHint: (what) => `Tap the second object for the ${what} (Esc: never mind).`,
      color: 'Colour',
      material: 'Material',
      materialDefault: 'The style’s material',
      motion: 'Motion',
      still: 'Still',
      motionReduced: 'Motion saved; it does not play because reduced motion is on.',
      align: 'Align',
      onIt: 'What fits on it?',
      add: 'Add an object',
      addFilter: 'Find an object',
      addNone: 'No object by that name.',
      added: (what) => `${what} added.`,
      show: 'Poke show',
      showHint:
        'The show that plays when the planet is poked: pick an action for the selected object, set its time with the slider, add it.',
      showPlay: 'Play the show',
      showTime: 'Show time',
      showAction: 'Action',
      showAdd: 'Add at this moment',
      showEmpty: 'Nothing in the show yet.',
      event: 'Event',
      eventNone: 'None',
      wear: 'Accessories',
      wearHint:
        'Dress the whole planet. A second accessory for the same place replaces the first; what stands under one is hidden.',
      wearEmpty: 'The planet wears nothing yet.',
      wearColor: (what) => `${what} colour`,
      wearTilt: (what) => `${what} tilt`,
      wearRemove: (what) => `Take off ${what}`,
      light: 'Light and rings',
      lightHint: "The colour and strength of the glow round the planet, polar lights, and each ring's style.",
      glowColor: 'Glow colour',
      glowAuto: 'From the palette',
      glowStrength: 'Glow strength',
      aurora: 'Polar lights',
      ringStyle: (n) => `Style of ring ${n}`,
      ringColor: (n) => `Colour of ring ${n}`,
      noRings: 'No rings. Raise the number of rings on the Mix tab.',
      cueTime: (n) => `Time of step ${n} (seconds)`,
      cueRemove: (n) => `Remove step ${n}`,
      actions: {
        jump: 'Jump',
        spin: 'Spin',
        flash: 'Flash',
        wobble: 'Wobble',
        puff: 'Puff',
        chime: 'Chime',
        blink: 'Blink',
        shake: 'Shake',
        beacon: 'Beacon',
      },
      reasons: {
        'unknown-node': 'That object is gone.',
        'unknown-family': 'That object is not in this version.',
        overlap: 'Something is in the way.',
        'cell-full': 'Three objects already stand here.',
        budget: 'The planet is at its triangle budget.',
        limit: 'A limit is reached (objects, links or moving objects).',
        'not-small': 'Only small objects go into slots.',
        'slot-full': 'That slot is full.',
        'too-big': 'Too big for that slot.',
        'too-deep': 'Stacks go four levels deep at most.',
        'no-space': 'No free spot nearby.',
        'pipe-too-long': 'Too far apart to join.',
        'pipe-blocked': 'Something stands in the way of the link.',
        'not-allowed': 'That cannot be done here.',
        invalid: 'That change would break the planet, so it was not made.',
        'too-short': 'That line is too short to be a path.',
      },
      refused: 'Could not be done.',
      pipeRemoved: (id) => `Link ${id} removed: its ends no longer fit.`,
      moreRemoved: (n) => `${n} more removed with it.`,
      keys: 'Keys: Delete removes · R / Shift+R turn · + / − size · D duplicates · arrows nudge · Esc lets go',
      paths: 'Roads and rivers',
      pathsHint:
        'Pick a kind, press "Draw" and draw on the planet with a finger or the mouse; the line smooths itself. Let an end go next to a house and the road is tied to it: it follows when the house moves. The eraser rubs out a piece.',
      pathKind: 'Kind',
      pathWidth: 'Width',
      draw: 'Draw',
      erase: 'Eraser',
      drawing: 'Drag on the planet to draw (Esc: done).',
      erasing: 'Drag over a path to rub it out (Esc: done).',
      pathsEmpty: 'No roads or rivers yet.',
      pathRemove: (what) => `Remove ${what}`,
      pathAdded: (what) => `${what} added.`,
      pathTied: 'tied to an object',
      pathOver: (id, what) => `${id} runs over an object (${what}).`,
      standsOnPath: (what, path) => `${what} stands on a path (${path}).`,
    },
  },
};

/** `tr` for Turkish, otherwise English. */
export function pickText(lang: string | null | undefined): WorkshopText {
  return (lang ?? '').slice(0, 2).toLowerCase() === 'tr' ? TEXT.tr : TEXT.en;
}
