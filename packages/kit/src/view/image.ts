/**
 * Pictures to save or share (K8): a planet PNG and a birth card PNG. Both carry the planet's
 * share code in a PNG text chunk (key "planedaro"), so `readPlanet()` opens the planet again
 * from the picture alone. Browser only (they draw with the GPU and the 2D canvas).
 */
import type { PlanetRecipe } from '../core/recipe';
import { encodePlanet } from '../core/codec';
import { PNG_KEY, pngWithText } from '../core/png';
import {
  birthCardSvg,
  galaxyCardSvg,
  CARD_SIZES,
  type BirthCardOptions,
  type CardFormat,
  type GalaxyCardOptions,
} from '../card/index';
import { encodeGalaxy, type GalaxyRecipe } from '../core/galaxy';
import type { BuiltPlanet } from '../planet/build';
import { createStage } from './stage';
import { sharedRenderer, releaseSharedRenderer, type SharedRenderer } from './renderer';

/** Options of `planetPng()`: mood, size, background, the code to store and the renderer. */
export interface PlanetPngOptions {
  /** Mood whose light to use (default the recipe's, else calm morning). */
  mood?: string;
  /** Side of the square picture in pixels (default 1024). */
  size?: number;
  /** Transparent background instead of the mood's sky colour. */
  transparent?: boolean;
  /** Recipe or share code to store in the PNG (recommended: the picture opens the planet again). */
  recipe?: PlanetRecipe;
  code?: string;
  /** Draw with this renderer instead of the page's shared one. */
  renderer?: SharedRenderer;
  /** Closer (> 1) or further (< 1) than the standard view. */
  zoom?: number;
}

/** Thrown when a picture is bigger than the renderer can draw on this device. */
export class PictureTooLargeError extends Error {
  constructor(
    readonly size: number,
    readonly max: number,
  ) {
    super(`planedaro: this device draws pictures up to ${max} px; ${size} px was asked`);
    this.name = 'PictureTooLargeError';
  }
}

function dataUrlBytes(url: string): Uint8Array {
  const b64 = url.slice(url.indexOf(',') + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Adds the share code; a code that cannot be stored is an error, never a silent picture without it. */
function withCode(bytes: Uint8Array, code: string): Uint8Array {
  const out = pngWithText(bytes, code, PNG_KEY);
  if (!out)
    throw new Error(
      'planedaro: the share code could not be stored in the PNG (not a valid PNG, or code too long)',
    );
  return out;
}

async function codeOf(o: { recipe?: PlanetRecipe; code?: string }): Promise<string | undefined> {
  if (o.code) return o.code;
  if (o.recipe) return (await encodePlanet(o.recipe)).code;
  return undefined;
}

/**
 * A square PNG of a built planet, standard view. The planet is lent to a private stage for
 * the picture and given back to its parent afterwards (with its night level for `mood`).
 */
export async function planetPng(built: BuiltPlanet, opts: PlanetPngOptions = {}): Promise<Uint8Array> {
  const own = !opts.renderer;
  const r = opts.renderer ?? (await sharedRenderer());
  try {
    const size = Math.round(opts.size ?? 1024);
    if (!(size >= 16)) throw new RangeError('planedaro: picture size must be at least 16 px');
    if (size > r.maxSize) throw new PictureTooLargeError(size, r.maxSize);
    const stage = createStage({ shadowSize: size > 1024 ? 4096 : 2048 });
    const parent = built.object.parent;
    try {
      stage.showPlanet(built, opts.mood ?? opts.recipe?.mix.mood ?? 'calm-morning');
      stage.setTransparent(opts.transparent === true);
      stage.frame(1, opts.zoom);
      built.update(0, stage.camera, false, 0);
      await r.renderer.compileAsync(stage.scene, stage.camera);
      r.renderer.setSize(size, size, false);
      r.renderer.setClearColor(0x000000, opts.transparent ? 0 : 1);
      r.renderer.render(stage.scene, stage.camera);
      // Read in the same task as the frame: the drawing buffer is only kept until it ends.
      const bytes = dataUrlBytes(r.canvas.toDataURL('image/png'));
      const code = await codeOf(opts);
      return code ? withCode(bytes, code) : bytes;
    } finally {
      stage.showPlanet(null);
      parent?.add(built.object);
      stage.dispose();
    }
  } finally {
    if (own) releaseSharedRenderer();
  }
}

/** Options of `cardPng()`: the card options plus pixel scale and whether to store the code. */
export interface CardPngOptions extends BirthCardOptions {
  /** Pixel scale of the PNG (default 1 = the card's own size, e.g. 1080 × 1350). */
  scale?: number;
  /** Store the share code in the PNG (default true). */
  withCode?: boolean;
}

/**
 * The birth card as a PNG. Fonts must be embedded (`embedFonts: CARD_FONT_FACES` from
 * `@planedaro/kit/card-font`), because an SVG drawn as an image cannot load fonts from the page.
 * Put a planet picture on it with `image: dataUrl` (for example from `planetPng`).
 */
export async function cardPng(recipe: PlanetRecipe, opts: CardPngOptions): Promise<Uint8Array> {
  if (!opts.embedFonts?.length)
    throw new Error('planedaro: cardPng needs embedFonts (CARD_FONT_FACES from @planedaro/kit/card-font)');
  const bytes = await svgToPng(birthCardSvg(recipe, { ...opts, animate: false }), opts.format, opts.scale);
  return opts.withCode !== false ? withCode(bytes, (await encodePlanet(recipe)).code) : bytes;
}

/** Options of `galaxyCardPng()`: the galaxy card options plus pixel scale and whether to store the code. */
export interface GalaxyCardPngOptions extends GalaxyCardOptions {
  scale?: number;
  /** Store the galaxy's share code in the PNG (default true), so the card opens the galaxy. */
  withCode?: boolean;
}

/** The galaxy card as a PNG (fonts must be embedded, as for `cardPng`). */
export async function galaxyCardPng(galaxy: GalaxyRecipe, opts: GalaxyCardPngOptions): Promise<Uint8Array> {
  if (!opts.embedFonts?.length)
    throw new Error(
      'planedaro: galaxyCardPng needs embedFonts (CARD_FONT_FACES from @planedaro/kit/card-font)',
    );
  const bytes = await svgToPng(galaxyCardSvg(galaxy, opts), opts.format, opts.scale);
  return opts.withCode !== false ? withCode(bytes, await encodeGalaxy(galaxy)) : bytes;
}

/** Draws a card SVG into a canvas at its format's size × scale and returns PNG bytes. */
async function svgToPng(svg: string, format: CardFormat = 'portrait', scaleIn = 1): Promise<Uint8Array> {
  const size = CARD_SIZES[format] ?? CARD_SIZES.portrait;
  const scale = Math.max(0.25, Math.min(4, scaleIn));
  const w = Math.round(size.width * scale);
  const h = Math.round(size.height * scale);
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image(w, h);
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    // Fonts inside an SVG image may still be decoding after `decode()` in some engines; one
    // more frame lets them settle before the picture is taken.
    await new Promise((ok) => requestAnimationFrame(() => ok(null)));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('planedaro: no 2D canvas');
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'));
    if (!blob) throw new Error('planedaro: the card could not be turned into a PNG');
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** PNG bytes → data URL (for `BirthCardOptions.image` or an `<img>`). */
export function pngDataUrl(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return 'data:image/png;base64,' + btoa(s);
}

/** Starts a download of bytes as a file (browser only). */
export function downloadBytes(bytes: Uint8Array, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
