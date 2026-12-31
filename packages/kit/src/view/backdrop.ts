/**
 * Backgrounds for photos and films of a planet (0.4): the sky of its mood, a starry night, a glow in
 * its own colours, a plain colour, or nothing. Painted with the 2D canvas under the planet; the same
 * planet always gets the same stars.
 */
import { Color } from 'three';
import type { Hex, PlanetRecipe } from '../core/recipe';
import { makeRng, subSeed, type Rng } from '../core/rng';
import { moodLight } from '../planet/mood';

/** The backgrounds a shot can have; `none` is transparent (photos only, a film shows black). */
export const BACKDROPS = ['sky', 'stars', 'glow', 'plain', 'none'] as const;
/** One of `BACKDROPS`. */
export type BackdropKind = (typeof BACKDROPS)[number];

/** A shot's background. */
export interface Backdrop {
  kind: BackdropKind;
  /** The colour of `plain` (default: the mood's own background). */
  color?: Hex;
}

/** Side of the noise tile. */
const GRAIN = 128;
let grain: HTMLCanvasElement | null = null;

/**
 * Fine noise over a dark gradient: eight bits per colour (and a video's compression even more) show
 * such a gradient as steps, and a grain too fine to see hides them.
 */
function grainTile(): HTMLCanvasElement {
  if (grain) return grain;
  const c = document.createElement('canvas');
  c.width = c.height = GRAIN;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(GRAIN, GRAIN);
  const rng = makeRng(0x6a17);
  for (let i = 0; i < img.data.length; i += 4) {
    const light = rng.chance(0.5) ? 255 : 0;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = light;
    img.data[i + 3] = rng.range(0, 6);
  }
  ctx.putImageData(img, 0, 0);
  return (grain = c);
}

const css = (c: Color, alpha = 1) => {
  const h = c.getHex();
  return `rgba(${(h >> 16) & 255},${(h >> 8) & 255},${h & 255},${alpha})`;
};
const mix = (a: Color, b: Color, t: number) => a.clone().lerp(b, t);

/** Where the planet stands in the picture: its middle and radius in pixels. */
export interface PlanetSpot {
  x: number;
  y: number;
  r: number;
}

/** Paints a backdrop over the whole canvas. */
export function paintBackdrop(
  ctx: CanvasRenderingContext2D,
  backdrop: Backdrop,
  recipe: PlanetRecipe,
  mood: string,
  spot: PlanetSpot,
): void {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  if (backdrop.kind === 'none') return;
  const light = moodLight(mood);
  const base = new Color(light.background);
  if (backdrop.kind === 'plain') {
    ctx.fillStyle = backdrop.color ?? css(base);
    ctx.fillRect(0, 0, w, h);
    return;
  }
  const main = new Color(recipe.palette.main);
  const accent = new Color(recipe.palette.accent);
  const black = new Color('#000000');
  const fill = (g: CanvasGradient) => {
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  };
  if (backdrop.kind === 'glow') {
    // The planet's own colours, brightest behind it and falling to a deep shade at the corners.
    const far = Math.hypot(Math.max(spot.x, w - spot.x), Math.max(spot.y, h - spot.y));
    const g = ctx.createRadialGradient(spot.x, spot.y, spot.r * 0.4, spot.x, spot.y, far);
    const near = mix(main, accent, 0.45);
    g.addColorStop(0, css(mix(near, base, 0.18)));
    g.addColorStop(0.3, css(mix(near, base, 0.62)));
    g.addColorStop(0.65, css(mix(main, base, 0.86)));
    g.addColorStop(1, css(mix(base, black, 0.45)));
    fill(g);
  } else {
    const night = backdrop.kind === 'stars';
    const deep = mix(base, black, night ? 0.62 : 0.35);
    const horizon = night ? base : mix(base, new Color(light.hemiSky), 0.2);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, css(deep));
    g.addColorStop(0.55, css(base));
    g.addColorStop(1, css(horizon));
    fill(g);
    if (night) stars(ctx, recipe, accent, spot);
  }
  ctx.fillStyle = ctx.createPattern(grainTile(), 'repeat')!;
  ctx.fillRect(0, 0, w, h);
}

/** A number around 0, mostly within -1..1 (three draws add up to a bell shape). */
const bell = (rng: Rng) => (rng.next() + rng.next() + rng.next() - 1.5) * 1.6;

/** A milky band and stars of many sizes; sizes follow the picture, so 4K looks like the preview. */
function stars(ctx: CanvasRenderingContext2D, recipe: PlanetRecipe, accent: Color, spot: PlanetSpot): void {
  const { width: w, height: h } = ctx.canvas;
  const rng = makeRng(subSeed(recipe.seed >>> 0, 'backdrop:stars'));
  const unit = Math.min(w, h) / 1000;
  const across = Math.hypot(w, h);
  const lean = rng.float(-0.9, -0.35);
  const [cos, sin] = [Math.cos(lean), Math.sin(lean)];
  const white = new Color('#ffffff');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // The band: soft clouds along a leaning line through the picture.
  for (let i = 0; i < 26; i++) {
    const along = rng.float(-0.55, 0.55) * across;
    const off = bell(rng) * 0.07 * across;
    const x = w / 2 + along * cos - off * sin;
    const y = h * 0.42 + along * sin + off * cos;
    const r = rng.float(0.09, 0.2) * across;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const c = mix(new Color('#8fa8ff'), accent, rng.float(0, 0.6));
    g.addColorStop(0, css(c, 0.05));
    g.addColorStop(1, css(c, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // As many stars per area whatever the ratio; a third of them in the band.
  const count = Math.round(520 * ((w * h) / Math.min(w, h) ** 2));
  for (let i = 0; i < count; i++) {
    let x = rng.float(0, w);
    let y = rng.float(0, h);
    if (rng.chance(0.34)) {
      const along = rng.float(-0.55, 0.55) * across;
      const off = bell(rng) * 0.05 * across;
      x = w / 2 + along * cos - off * sin;
      y = h * 0.42 + along * sin + off * cos;
    }
    const big = rng.next() ** 16;
    const r = unit * (0.5 + rng.next() * 0.45 + big * 1.7);
    const c = mix(white, rng.chance(0.5) ? new Color('#a9c4ff') : new Color('#ffdca8'), rng.float(0, 0.7));
    const bright = rng.float(0.2, 0.9);
    // Nothing right at the planet's edge: a star there reads as a speck on its glow.
    if (Math.abs(Math.hypot(x - spot.x, y - spot.y) - spot.r) < spot.r * 0.12) continue;
    ctx.fillStyle = css(c, bright);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (big > 0.35) {
      const halo = ctx.createRadialGradient(x, y, 0, x, y, r * 7);
      halo.addColorStop(0, css(c, 0.22));
      halo.addColorStop(1, css(c, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(x - r * 7, y - r * 7, r * 14, r * 14);
    }
  }
  ctx.restore();
}
