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
  name: string;
  namePlaceholder: string;
  seed: string;
  mix: string;
  mixHint: string;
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
    name: 'Adı',
    namePlaceholder: 'gezegenine bir ad ver',
    seed: 'Tohum',
    mix: 'Karıştır',
    mixHint: 'Kilitli kartlar yerinde kalır.',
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
    name: 'Name',
    namePlaceholder: 'give your planet a name',
    seed: 'Seed',
    mix: 'Mix',
    mixHint: 'Locked cards stay as they are.',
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
  },
};

/** `tr` for Turkish, otherwise English. */
export function pickText(lang: string | null | undefined): WorkshopText {
  return (lang ?? '').slice(0, 2).toLowerCase() === 'tr' ? TEXT.tr : TEXT.en;
}
