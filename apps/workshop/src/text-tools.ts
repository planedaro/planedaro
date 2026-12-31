/**
 * Words of the 0.4 workshop tools (crossing locks, planet of the day, family tree, photo and video
 * studio) in Turkish and English. Apart from text.ts, so a tool's words sit together.
 */
export interface ToolText {
  // crossing locks
  crossLocks: string;
  crossLocksHint: string;
  crossLocked: (n: number) => string;
  crossFree: string;
  crossChance: string;
  crossBoth: string;
  crossNone: string;
  crossSky: (rings: number, moons: number) => string;
  crossParts: Record<'palette' | 'land' | 'sky' | 'wear' | 'event', string>;
  // planet of the day
  daily: string;
  dailyHint: string;
  day: string;
  dayOpen: string;
  dayBefore: string;
  dayAfter: string;
  dayLong: (day: string) => string;
  dayToday: (name: string) => string;
  dayOf: (day: string, name: string) => string;
  // family tree
  family: string;
  familyName: string;
  familyNone: string;
  /** "C: A × B" for one crossed planet, and the whole tree for the status line. */
  familyChild: (child: string, parents: readonly string[]) => string;
  familyTold: (births: readonly string[], more: number) => string;
  studio: StudioText;
}

/** Words of the photo and video studio. */
export interface StudioText {
  title: string;
  close: string;
  mode: string;
  photo: string;
  video: string;
  preview: string;
  previewHint: string;
  shape: string;
  shapes: Record<'square' | 'story' | 'phone' | 'desktop' | 'wide' | 'screen', string>;
  backdrop: string;
  backdrops: Record<'sky' | 'stars' | 'glow' | 'plain' | 'none', string>;
  color: string;
  zoom: string;
  turn: string;
  tilt: string;
  height: string;
  reset: string;
  scene: string;
  scenes: Record<'spin' | 'show', string>;
  seconds: string;
  secondsOf: (n: number) => string;
  showLong: (n: number) => string;
  play: string;
  pause: string;
  savePhoto: string;
  saveVideo: string;
  cancel: string;
  making: (percent: number) => string;
  finishing: string;
  cancelled: string;
  saved: (file: string, size: string) => string;
  noVideo: string;
  failed: string;
  notReady: string;
  calm: string;
}

const long = (locale: string) => (day: string) =>
  new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00Z`),
  );

export const TOOL_TEXT: Record<'tr' | 'en', ToolText> = {
  tr: {
    crossLocks: 'Kimden ne gelsin?',
    crossLocksHint:
      'Bir satırı ebeveynlerden birine kilitle, ötekiler şansa kalsın. Kilitler aynı iki ebeveyn seçiliyken durur.',
    crossLocked: (n) => (n ? `${n} kilit` : 'hepsi şansa'),
    crossFree: 'Hepsini şansa bırak',
    crossChance: 'Şans',
    crossBoth: 'İkisinde de',
    crossNone: 'Yok',
    crossSky: (r, m) => (r || m ? `${r} halka, ${m} ay` : 'Yok'),
    crossParts: {
      palette: 'Renkler',
      land: 'Biçim ve arazi',
      sky: 'Halka ve ay',
      wear: 'Süsler',
      event: 'Olay',
    },
    daily: 'Günün gezegeni',
    dailyHint:
      'Tarihten doğar: o gün bakan herkes aynı gezegeni görür. Doğum gününün gezegenine de bakabilirsin.',
    day: 'Gün',
    dayOpen: 'Bugünün gezegeni',
    dayBefore: 'Bir gün önce',
    dayAfter: 'Bir gün sonra',
    dayLong: long('tr'),
    dayToday: (name) => `Bugünün gezegeni: ${name}.`,
    dayOf: (day, name) => `${day} gününün gezegeni: ${name}.`,
    family: 'Soy ağacı',
    familyName: 'Rafımın soy ağacı',
    familyNone:
      'Rafta akraba gezegen yok. İki gezegeni birleştir, çocuklarını da ebeveynlerinin yanına, rafa koy.',
    familyChild: (child, parents) => `${child}: ${parents.join(' × ')}`,
    familyTold: (births, more) => `Soy ağacı. ${births.join('; ')}${more ? `; ${more} gezegen daha` : ''}.`,
    studio: {
      title: 'Fotoğraf ve video',
      close: 'Kapat',
      mode: 'Ne çekelim?',
      photo: 'Fotoğraf',
      video: 'Video',
      preview: 'Önizleme',
      previewHint: 'Sürükle: çevir ve eğ. Klavyeyle: sürgüler.',
      shape: 'Boyut',
      shapes: {
        square: 'Kare',
        story: 'Hikâye',
        phone: 'Telefon duvar kâğıdı',
        desktop: 'Masaüstü duvar kâğıdı',
        wide: 'Yatay',
        screen: 'Bu ekran',
      },
      backdrop: 'Arka plan',
      backdrops: { sky: 'Gökyüzü', stars: 'Yıldızlar', glow: 'Işıma', plain: 'Düz renk', none: 'Saydam' },
      color: 'Arka plan rengi',
      zoom: 'Yakınlık',
      turn: 'Çevir',
      tilt: 'Eğ',
      height: 'Yükseklik',
      reset: 'Baştan',
      scene: 'Sahne',
      scenes: { spin: 'Bir tam tur (döngü)', show: 'Dürtme gösterisi' },
      seconds: 'Süre',
      secondsOf: (n) => `${n} saniye`,
      showLong: (n) => `Gösteri kadar: ${n} saniye`,
      play: 'Oynat',
      pause: 'Durdur',
      savePhoto: 'Fotoğrafı indir',
      saveVideo: 'Videoyu indir',
      cancel: 'Vazgeç',
      making: (percent) => `Video hazırlanıyor: %${percent}`,
      finishing: 'Video dosyası toplanıyor…',
      cancelled: 'Video yarıda bırakıldı, dosya inmedi.',
      saved: (file, size) => `${file} indirildi (${size}).`,
      noVideo: 'Bu tarayıcı video hazırlayamıyor. Fotoğraf çekebilirsin.',
      failed: 'Olmadı. Daha küçük bir boyutla yeniden dene.',
      notReady: 'Gezegen hâlâ kuruluyor. Birazdan yeniden dene.',
      calm: '"Hareketi azalt" açık olduğu için önizleme kendiliğinden oynamıyor.',
    },
  },
  en: {
    crossLocks: 'What comes from whom?',
    crossLocksHint:
      'Lock a row to one of the parents and leave the rest to chance. The locks stay while the same two parents are picked.',
    crossLocked: (n) => (n ? `${n} locked` : 'all by chance'),
    crossFree: 'Leave all to chance',
    crossChance: 'Chance',
    crossBoth: 'In both',
    crossNone: 'None',
    crossSky: (r, m) =>
      r || m ? `${r} ${r === 1 ? 'ring' : 'rings'}, ${m} ${m === 1 ? 'moon' : 'moons'}` : 'None',
    crossParts: {
      palette: 'Colours',
      land: 'Form and land',
      sky: 'Rings and moons',
      wear: 'Accessories',
      event: 'Event',
    },
    daily: 'Planet of the day',
    dailyHint:
      'It comes from the date: everyone who looks that day sees the same planet. Try the day you were born, too.',
    day: 'Day',
    dayOpen: 'Today’s planet',
    dayBefore: 'One day back',
    dayAfter: 'One day on',
    dayLong: long('en-GB'),
    dayToday: (name) => `Today’s planet: ${name}.`,
    dayOf: (day, name) => `The planet of ${day}: ${name}.`,
    family: 'Family tree',
    familyName: 'My shelf’s family tree',
    familyNone:
      'No planets on the shelf are related. Cross two planets, then put their child on the shelf beside its parents.',
    familyChild: (child, parents) => `${child}: ${parents.join(' × ')}`,
    familyTold: (births, more) =>
      `Family tree. ${births.join('; ')}${more ? `; ${more} more ${more === 1 ? 'planet' : 'planets'}` : ''}.`,
    studio: {
      title: 'Photo and video',
      close: 'Close',
      mode: 'What shall we make?',
      photo: 'Photo',
      video: 'Video',
      preview: 'Preview',
      previewHint: 'Drag to turn and tilt. By keyboard: the sliders.',
      shape: 'Size',
      shapes: {
        square: 'Square',
        story: 'Story',
        phone: 'Phone wallpaper',
        desktop: 'Desktop wallpaper',
        wide: 'Landscape',
        screen: 'This screen',
      },
      backdrop: 'Background',
      backdrops: { sky: 'Sky', stars: 'Stars', glow: 'Glow', plain: 'Plain colour', none: 'Transparent' },
      color: 'Background colour',
      zoom: 'Closeness',
      turn: 'Turn',
      tilt: 'Tilt',
      height: 'Height',
      reset: 'Start over',
      scene: 'Scene',
      scenes: { spin: 'One full turn (loops)', show: 'The poke show' },
      seconds: 'Length',
      secondsOf: (n) => `${n} seconds`,
      showLong: (n) => `As long as the show: ${n} seconds`,
      play: 'Play',
      pause: 'Pause',
      savePhoto: 'Download the photo',
      saveVideo: 'Download the video',
      cancel: 'Cancel',
      making: (percent) => `Making the video: ${percent}%`,
      finishing: 'Putting the video file together…',
      cancelled: 'The video was stopped; no file was saved.',
      saved: (file, size) => `${file} downloaded (${size}).`,
      noVideo: 'This browser cannot make videos. Photos work.',
      failed: 'That did not work. Try again with a smaller size.',
      notReady: 'The planet is still being built. Try again in a moment.',
      calm: 'The preview does not play by itself because "reduce motion" is on.',
    },
  },
};
