/**
 * Birth card: an SVG "sky atlas plate" for a planet. Thin frame, viewfinder corners, the
 * planet's own constellation, small tidy labels. One accent colour.
 *
 * Pure text in, text out: no DOM, no three.js, no fonts loaded. The same recipe, options and
 * locale give the same SVG string in Node, in a GitHub Action and in every browser (text is
 * fitted with the card font's own widths, see fit.ts).
 */
import type { PlanetRecipe } from '../core/recipe';
import { galaxyFacts, orbitPosition, type GalaxyRecipe } from '../core/galaxy';
import { derive, type Constellation, type DeriveConfig } from '../core/derive';
import { dhypot } from '../core/dmath';
import { familyLinks } from '../core/family';
import { makeRng, subSeed } from '../core/rng';
import { toVec } from '../core/sphere';
import type { Locale } from '../locales/types';
import { attrs, el, esc, num } from './xml';
import { ellipsize, fit, measure, wrap, type Face } from './fit';
import { cardTheme, type CardSky, type CardTheme } from './themes';
import type { CardFontFace } from './font-data';

/** Shape of a birth card: `portrait` 1080 × 1350, `story` 1080 × 1920, `landscape` 1200 × 630, `square` 1080 × 1080. */
export type CardFormat = 'portrait' | 'story' | 'landscape' | 'square';

/** Pixel sizes of the four formats. */
export const CARD_SIZES: Record<CardFormat, { width: number; height: number }> = {
  portrait: { width: 1080, height: 1350 },
  story: { width: 1080, height: 1920 },
  landscape: { width: 1200, height: 630 },
  square: { width: 1080, height: 1080 },
};

/** Options of `birthCardSvg()`: language, format, sky, colours, the planet picture, signature and fonts. */
export interface BirthCardOptions {
  /** Language of every word on the card (`tr` or `en` from `@planedaro/kit/locales`, or your own). */
  locale: Locale;
  format?: CardFormat;
  sky?: CardSky;
  /** Colours over the sky's own; values must be "#rrggbb". */
  theme?: Partial<CardTheme>;
  /**
   * The planet picture as a `data:image/png|jpeg|webp;base64,…` URL (for example from
   * `planetPng()`). Anything else is ignored and a flat drawn planet is used instead, so a card
   * never loads anything from outside.
   */
  image?: string | null;
  /** Small line at the bottom right, for example the site that made the card. Plain text, 60 chars. */
  signature?: string;
  /** Prefix of the catalogue number (default "PL"). */
  catalogPrefix?: DeriveConfig['catalogPrefix'];
  /** Draws the constellation line by line when shown (CSS only; stops with reduced motion). */
  animate?: boolean;
  /**
   * Font files to put inside the SVG (from `@planedaro/kit/card-font`). Needed when the SVG is
   * turned into a PNG in a browser, which does not load outside fonts for SVG images.
   */
  embedFonts?: readonly CardFontFace[];
}

const FONT_STACK = "Texturina, 'Iowan Old Style', 'Palatino Linotype', Georgia, serif";
const IMAGE_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;

interface Box {
  x: number;
  y: number;
  w: number;
}

/** Positions of everything for one format. */
interface Layout {
  W: number;
  H: number;
  inset: number;
  header: { y: number; size: number; left: number; right: number };
  planet: { cx: number; cy: number; r: number };
  /** Constellation drawing area (kept clear of the text). */
  sky: { x: number; y: number; w: number; h: number };
  name: Box & { size: number; min: number };
  sub: Box & { size: number };
  rule1: number;
  grid: { x: number; y: number; cols: number; colW: number; rowH: number; label: number; value: number };
  rule2: number;
  traits: Box & { size: number };
  motto: Box & { size: number; lines: number };
  footer: { y: number; size: number; left: number; right: number };
}

function layout(format: CardFormat): Layout {
  switch (format) {
    case 'story':
      return {
        W: 1080,
        H: 1920,
        inset: 48,
        header: { y: 150, size: 28, left: 104, right: 976 },
        planet: { cx: 540, cy: 600, r: 320 },
        sky: { x: 110, y: 210, w: 860, h: 780 },
        name: { x: 104, y: 1110, w: 872, size: 104, min: 54 },
        sub: { x: 104, y: 1168, w: 872, size: 34 },
        rule1: 1215,
        grid: { x: 104, y: 1285, cols: 3, colW: 291, rowH: 112, label: 22, value: 34 },
        rule2: 1610,
        traits: { x: 104, y: 1675, w: 872, size: 32 },
        motto: { x: 104, y: 1735, w: 872, size: 32, lines: 2 },
        footer: { y: 1838, size: 22, left: 104, right: 976 },
      };
    case 'landscape':
      return {
        W: 1200,
        H: 630,
        inset: 28,
        header: { y: 82, size: 18, left: 590, right: 1140 },
        planet: { cx: 300, cy: 318, r: 205 },
        sky: { x: 60, y: 70, w: 480, h: 490 },
        name: { x: 590, y: 160, w: 550, size: 62, min: 34 },
        sub: { x: 590, y: 196, w: 550, size: 21 },
        rule1: 222,
        grid: { x: 590, y: 258, cols: 3, colW: 183, rowH: 64, label: 14, value: 21 },
        rule2: 448,
        traits: { x: 590, y: 488, w: 550, size: 21 },
        motto: { x: 590, y: 524, w: 550, size: 21, lines: 1 },
        footer: { y: 590, size: 15, left: 590, right: 1140 },
      };
    case 'square':
      return {
        W: 1080,
        H: 1080,
        inset: 40,
        header: { y: 112, size: 24, left: 96, right: 984 },
        planet: { cx: 540, cy: 318, r: 168 },
        sky: { x: 170, y: 130, w: 740, h: 360 },
        name: { x: 96, y: 590, w: 888, size: 76, min: 42 },
        sub: { x: 96, y: 634, w: 888, size: 27 },
        rule1: 664,
        grid: { x: 96, y: 702, cols: 3, colW: 296, rowH: 76, label: 17, value: 26 },
        rule2: 902,
        traits: { x: 96, y: 942, w: 888, size: 26 },
        motto: { x: 96, y: 980, w: 888, size: 26, lines: 1 },
        footer: { y: 1026, size: 17, left: 96, right: 984 },
      };
    default:
      return {
        W: 1080,
        H: 1350,
        inset: 44,
        header: { y: 124, size: 26, left: 100, right: 980 },
        planet: { cx: 540, cy: 410, r: 225 },
        sky: { x: 120, y: 150, w: 840, h: 520 },
        name: { x: 100, y: 760, w: 880, size: 88, min: 46 },
        sub: { x: 100, y: 810, w: 880, size: 30 },
        rule1: 846,
        grid: { x: 100, y: 902, cols: 3, colW: 293, rowH: 92, label: 19, value: 29 },
        rule2: 1140,
        traits: { x: 100, y: 1192, w: 880, size: 29 },
        motto: { x: 100, y: 1238, w: 880, size: 29, lines: 1 },
        footer: { y: 1286, size: 19, left: 100, right: 980 },
      };
  }
}

/** A four-pointed star (✦) as a path, centred on (x, y) with outer radius r. */
function starPath(x: number, y: number, r: number): string {
  const i = r * 0.28;
  return (
    `M${num(x)} ${num(y - r)}Q${num(x + i)} ${num(y - i)} ${num(x + r)} ${num(y)}` +
    `Q${num(x + i)} ${num(y + i)} ${num(x)} ${num(y + r)}Q${num(x - i)} ${num(y + i)} ${num(x - r)} ${num(y)}` +
    `Q${num(x - i)} ${num(y - i)} ${num(x)} ${num(y - r)}Z`
  );
}

function hexToRgb(h: string): [number, number, number] {
  const n = Number.parseInt(h.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function shade(h: string, f: number): string {
  const [r, g, b] = hexToRgb(/^#[0-9a-fA-F]{6}$/.test(h) ? h : '#888888');
  const t = (c: number) => Math.max(0, Math.min(255, Math.round(f >= 0 ? c + (255 - c) * f : c * (1 + f))));
  return `#${[t(r), t(g), t(b)].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

/** Flat drawn planet for cards made without a picture (Node, CI): a shaded ball in the palette. */
function drawnPlanet(r: PlanetRecipe, cx: number, cy: number, rad: number, id: string): string {
  const main = r.palette.main;
  const acc = r.palette.accent;
  const rng = makeRng(subSeed(r.seed, 'card-disc'));
  let bands = '';
  const n = 3 + rng.range(0, 3);
  for (let i = 0; i < n; i++) {
    const yy = cy - rad + ((i + 0.5) / n) * rad * 2 + rng.float(-rad * 0.08, rad * 0.08);
    const h = rad * rng.float(0.05, 0.14);
    bands += el('rect', {
      x: cx - rad,
      y: yy - h / 2,
      width: rad * 2,
      height: h,
      fill: i % 2 ? shade(main, -0.18) : shade(acc, -0.1),
      opacity: 0.35,
    });
  }
  return (
    el(
      'defs',
      {},
      el(
        'radialGradient',
        { id: `${id}-ball`, cx: '36%', cy: '32%', r: '78%' },
        el('stop', { offset: '0', 'stop-color': shade(main, 0.3) }) +
          el('stop', { offset: '0.6', 'stop-color': main }) +
          el('stop', { offset: '1', 'stop-color': shade(main, -0.6) }),
      ) +
        el(
          'radialGradient',
          { id: `${id}-shadow`, cx: '30%', cy: '28%', r: '95%' },
          el('stop', { offset: '0.55', 'stop-color': '#000', 'stop-opacity': 0 }) +
            el('stop', { offset: '1', 'stop-color': '#000', 'stop-opacity': 0.55 }),
        ) +
        el('clipPath', { id: `${id}-clip` }, el('circle', { cx, cy, r: rad })),
    ) +
    el(
      'g',
      { 'clip-path': `url(#${id}-clip)` },
      el('circle', { cx, cy, r: rad, fill: `url(#${id}-ball)` }) +
        bands +
        drawnPaths(r, cx, cy, rad) +
        el('circle', { cx, cy, r: rad, fill: `url(#${id}-shadow)` }),
    )
  );
}

/** Line colours of the built-in path kinds on a drawn card (K12c). */
const CARD_PATH: Record<string, string> = { road: '#4b4741', trail: '#9a7651', river: '#3c7fae' };

/**
 * K12c: the planet's roads, trails and rivers as thin lines on the drawn ball, seen from the
 * front (longitude 0, tilted a little so the town near the top shows), back side left out.
 */
function drawnPaths(r: PlanetRecipe, cx: number, cy: number, rad: number): string {
  let out = '';
  const tilt = 0.35;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  for (const p of r.paths ?? []) {
    const color = p.color ?? CARD_PATH[p.kind] ?? CARD_PATH.road!;
    let d = '';
    let pen = false;
    for (const [lon, lat] of p.pts) {
      const [x, y, z] = toVec(lon, lat);
      // Turn the far top towards the viewer: rotate about the x axis by `tilt`.
      const y2 = y * ct - z * st;
      const z2 = y * st + z * ct;
      if (z2 <= 0.02) {
        pen = false;
        continue;
      }
      d += `${pen ? 'L' : 'M'}${num(cx + x * rad)} ${num(cy - y2 * rad)}`;
      pen = true;
    }
    if (!d) continue;
    out += el('path', {
      d,
      fill: 'none',
      stroke: color,
      'stroke-width': num(Math.max(1.2, (p.width / 0.95) * rad)),
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: 0.85,
    });
  }
  return out;
}

function constellationSvg(
  c: Constellation,
  box: Layout['sky'],
  t: CardTheme,
  animate: boolean,
  id: string,
): string {
  const k = Math.min(box.w, box.h) / 1000;
  const px = (x: number) => box.x + (x / 1000) * box.w;
  const py = (y: number) => box.y + (y / 1000) * box.h;
  let lines = '';
  c.edges.forEach(([a, b], i) => {
    const s = c.stars[a];
    const e = c.stars[b];
    if (!s || !e) return;
    lines += el('line', {
      x1: px(s.x),
      y1: py(s.y),
      x2: px(e.x),
      y2: py(e.y),
      class: animate ? `${id}-draw` : null,
      style: animate ? `animation-delay:${num(0.35 * i)}s` : null,
    });
  });
  let stars = '';
  c.stars.forEach((s, i) => {
    const r = (s.mag === 1 ? 22 : s.mag === 2 ? 14 : 9) * Math.max(0.6, k * 1.25);
    stars += el('path', { d: starPath(px(s.x), py(s.y), r), fill: i === c.lead ? t.accent : t.ink });
  });
  return (
    el(
      'g',
      { opacity: 0.55, stroke: t.ink, 'stroke-width': Math.max(1.2, 2 * k), 'stroke-linecap': 'round' },
      lines,
    ) + el('g', { opacity: 0.9 }, stars)
  );
}

function fontCss(faces: readonly CardFontFace[]): string {
  let css = '';
  for (const f of faces) {
    if (!B64.test(f.woff2) || f.family !== 'Texturina') continue;
    const w = f.weight === 600 ? 600 : 400;
    const st = f.style === 'italic' ? 'italic' : 'normal';
    css += `@font-face{font-family:Texturina;font-weight:${w};font-style:${st};src:url(data:font/woff2;base64,${f.woff2}) format('woff2')}`;
  }
  return css;
}

interface TextOpts {
  x: number;
  y: number;
  size: number;
  face: Face;
  fill: string;
  anchor?: 'start' | 'end';
  spacing?: number;
}
function text(s: string, o: TextOpts): string {
  return el(
    'text',
    {
      x: o.x,
      y: o.y,
      'font-size': o.size,
      'font-weight': o.face === '600' ? 600 : 400,
      'font-style': o.face === '400i' ? 'italic' : null,
      'letter-spacing': o.spacing ? num(o.spacing) : null,
      'text-anchor': o.anchor === 'end' ? 'end' : null,
      fill: o.fill,
    },
    esc(s),
  );
}

const fmtInt = (n: number, code: string) => {
  const s = String(Math.round(Math.abs(n)));
  const sep = code === 'tr' ? '.' : ',';
  return (n < 0 ? '−' : '') + s.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
};
const fmtDec = (n: number, code: string) => (code === 'tr' ? String(n).replace('.', ',') : String(n));

/**
 * The birth card of a planet as an SVG document (a string). Width and height are the format's
 * pixel size; the SVG scales to any size.
 */
export function birthCardSvg(r: PlanetRecipe, opts: BirthCardOptions): string {
  const L = opts.locale;
  const format: CardFormat = opts.format && opts.format in CARD_SIZES ? opts.format : 'portrait';
  const lay = layout(format);
  const t = cardTheme(opts.sky ?? 'night', opts.theme ?? {});
  const facts = derive(r, L, { catalogPrefix: opts.catalogPrefix });
  const id = `pc${facts.catalog.replace(/[^0-9A-Z]/g, '').toLowerCase()}`;
  const up = (s: string) => s.toLocaleUpperCase(L.code);
  const lab = L.labels;
  const out: string[] = [];

  // --- background, glow, star dust
  out.push(el('rect', { width: lay.W, height: lay.H, fill: t.bg }));
  out.push(
    el(
      'defs',
      {},
      el(
        'radialGradient',
        { id: `${id}-glow`, cx: num(lay.planet.cx / lay.W), cy: num(lay.planet.cy / lay.H), r: '0.6' },
        el('stop', { offset: '0', 'stop-color': t.glow }) +
          el('stop', { offset: '1', 'stop-color': t.bg, 'stop-opacity': 0 }),
      ),
    ),
  );
  out.push(el('rect', { width: lay.W, height: lay.H, fill: `url(#${id}-glow)` }));
  if (t.stars > 0) {
    const rng = makeRng(subSeed(r.seed, 'card-stars'));
    let dots = '';
    const count = Math.round((t.stars * lay.W * lay.H) / (1080 * 1350));
    for (let i = 0; i < count; i++) {
      dots += el('circle', {
        cx: rng.float(lay.inset, lay.W - lay.inset),
        cy: rng.float(lay.inset, lay.H - lay.inset),
        r: rng.float(0.6, 1.8),
        opacity: num(rng.float(0.25, 0.8)),
      });
    }
    out.push(el('g', { fill: t.ink }, dots));
  }

  // --- frame with viewfinder corners
  const i0 = lay.inset;
  const c = Math.round(Math.min(lay.W, lay.H) * 0.05);
  out.push(
    el('rect', {
      x: i0,
      y: i0,
      width: lay.W - 2 * i0,
      height: lay.H - 2 * i0,
      fill: 'none',
      stroke: t.muted,
      'stroke-width': 1,
      opacity: 0.55,
    }),
  );
  const g = 10;
  const corners =
    `M${i0 - g} ${i0 - g + c}V${i0 - g}H${i0 - g + c}` +
    `M${lay.W - i0 + g - c} ${i0 - g}H${lay.W - i0 + g}V${i0 - g + c}` +
    `M${lay.W - i0 + g} ${lay.H - i0 + g - c}V${lay.H - i0 + g}H${lay.W - i0 + g - c}` +
    `M${i0 - g + c} ${lay.H - i0 + g}H${i0 - g}V${lay.H - i0 + g - c}`;
  out.push(el('path', { d: corners, fill: 'none', stroke: t.ink, 'stroke-width': 2.2 }));

  // --- header: title left, catalogue number right
  const h = lay.header;
  const title = up(lab.birthCard);
  const catText = r.born ? facts.catalog : lab.notBorn;
  const half = (h.right - h.left) / 2 - 16;
  const tf = fit(title, '600', half, h.size, h.size * 0.7, h.size * 0.18);
  out.push(text(title, { x: h.left, y: h.y, size: tf.size, face: '600', fill: t.ink, spacing: tf.spacing }));
  const cf = fit(catText, '400', half, h.size, h.size * 0.7, h.size * 0.06);
  out.push(
    text(catText, {
      x: h.right,
      y: h.y,
      size: cf.size,
      face: '400',
      fill: t.accent,
      anchor: 'end',
      spacing: cf.spacing,
    }),
  );

  // --- constellation behind the planet, then the planet
  out.push(
    el(
      'g',
      { 'aria-hidden': 'true' },
      constellationSvg(facts.constellation, lay.sky, t, opts.animate === true, id),
    ),
  );
  const p = lay.planet;
  const img = typeof opts.image === 'string' && IMAGE_URL.test(opts.image) ? opts.image : null;
  if (img) {
    // The picture is square with the planet filling ~84% of it (see planetPng), so it is drawn a
    // little larger than the planet circle.
    const s = p.r * 2.38;
    out.push(
      el('image', {
        href: img,
        x: p.cx - s / 2,
        y: p.cy - s / 2,
        width: s,
        height: s,
        preserveAspectRatio: 'xMidYMid meet',
      }),
    );
  } else {
    out.push(drawnPlanet(r, p.cx, p.cy, p.r, id));
  }

  // --- name and subtitle
  const n = lay.name;
  const name = r.name || lab.unnamed;
  const nf = fit(name, '600', n.w, n.size, n.min, n.size * 0.04);
  const nameShown = nf.width > n.w ? ellipsize(name, '600', nf.size, n.w) : name;
  out.push(text(nameShown, { x: n.x, y: n.y, size: nf.size, face: '600', fill: t.ink, spacing: nf.spacing }));
  const names = L.names;
  const sub = [
    names.sizes[r.body.size] ?? r.body.size,
    names.climates[r.mix.climate] ?? r.mix.climate,
    names.styles[r.mix.style] ?? r.mix.style,
  ].join(' · ');
  out.push(
    text(ellipsize(sub, '400i', lay.sub.size, lay.sub.w), {
      x: lay.sub.x,
      y: lay.sub.y,
      size: lay.sub.size,
      face: '400i',
      fill: t.muted,
    }),
  );
  out.push(
    el('line', {
      x1: n.x,
      y1: lay.rule1,
      x2: n.x + n.w,
      y2: lay.rule1,
      stroke: t.accent,
      'stroke-width': 1.4,
      opacity: 0.8,
    }),
  );

  // --- facts grid (label above value)
  const ph = facts.physical;
  const u = L.units;
  const cells: [string, string][] = [
    [lab.born, r.born ? L.formatBorn(r.born) : '—'],
    [lab.sign, facts.zodiac?.name ?? '—'],
    [lab.constellation, facts.constellation.name],
    [lab.diameter, `${fmtInt(ph.diameterKm, L.code)} ${u.km}`],
    [lab.day, `${fmtDec(ph.dayHours, L.code)} ${u.hours}`],
    [lab.year, `${fmtInt(ph.yearDays, L.code)} ${u.days}`],
    [lab.moons, r.moons.length ? String(r.moons.length) : lab.none],
    [lab.rings, r.rings.length ? String(r.rings.length) : lab.none],
    [lab.temperature, `${fmtInt(ph.temperatureC, L.code)} ${u.celsius}`],
  ];
  const gr = lay.grid;
  cells.forEach(([label, value], k) => {
    const x = gr.x + (k % gr.cols) * gr.colW;
    const y = gr.y + Math.floor(k / gr.cols) * gr.rowH;
    const w = gr.colW - 26;
    const lf = fit(up(label), '400', w, gr.label, gr.label * 0.75, gr.label * 0.12);
    out.push(text(up(label), { x, y, size: lf.size, face: '400', fill: t.muted, spacing: lf.spacing }));
    const vf = fit(value, '400', w, gr.value, gr.value * 0.62);
    const shown = vf.width > w ? ellipsize(value, '400', vf.size, w) : value;
    out.push(text(shown, { x, y: y + gr.value * 1.25, size: vf.size, face: '400', fill: t.ink }));
  });
  out.push(
    el('line', {
      x1: n.x,
      y1: lay.rule2,
      x2: n.x + n.w,
      y2: lay.rule2,
      stroke: t.muted,
      'stroke-width': 1,
      opacity: 0.5,
    }),
  );

  // --- temperament and motto
  const tr = lay.traits;
  const tLabel = up(lab.temperament);
  const tLabelW = measure(tLabel, '400', tr.size * 0.72, tr.size * 0.08);
  out.push(
    text(tLabel, {
      x: tr.x,
      y: tr.y,
      size: tr.size * 0.72,
      face: '400',
      fill: t.muted,
      spacing: tr.size * 0.08,
    }),
  );
  const traitText = facts.temperament.names.join(' · ');
  const vx = tr.x + Math.max(tLabelW + tr.size * 0.9, tr.size * 4.2);
  out.push(
    text(ellipsize(traitText, '400', tr.size, tr.x + tr.w - vx), {
      x: vx,
      y: tr.y,
      size: tr.size,
      face: '400',
      fill: t.ink,
    }),
  );
  const m = lay.motto;
  const quote = L.code === 'tr' || L.code === 'en' ? `“${facts.motto}”` : `"${facts.motto}"`;
  const lines = wrap(quote, '400i', m.size, m.w, m.lines);
  lines.forEach((line, k) =>
    out.push(text(line, { x: m.x, y: m.y + k * m.size * 1.3, size: m.size, face: '400i', fill: t.ink })),
  );

  // --- footer: maker left, signature right
  const f = lay.footer;
  const halfF = (f.right - f.left) / 2 - 12;
  // K16: a crossed planet names its parents after its maker; K14: what it wears comes between.
  const footLeft = [
    r.by ? `${lab.maker}: ${r.by}` : '',
    // 0.4: its land and form.
    r.terrain || r.form
      ? `${lab.land}: ${[
          r.terrain ? (L.names.terrains[r.terrain.kind] ?? r.terrain.kind) : '',
          r.form ? (L.names.forms[r.form.kind] ?? r.form.kind) : '',
        ]
          .filter(Boolean)
          .join(', ')}`
      : '',
    r.accessories?.length
      ? `${lab.wears}: ${r.accessories.map((a) => L.names.accessories[a.kind] ?? a.kind).join(', ')}`
      : '',
    r.parents ? `${lab.parents}: ${r.parents[0]} × ${r.parents[1]}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  if (footLeft)
    out.push(
      text(ellipsize(footLeft, '400', f.size, halfF), {
        x: f.left,
        y: f.y,
        size: f.size,
        face: '400',
        fill: t.muted,
      }),
    );
  const sig = typeof opts.signature === 'string' ? opts.signature.slice(0, 60) : '';
  if (sig) {
    out.push(
      el('path', {
        d: starPath(f.right - measure(sig, '400', f.size) - f.size * 0.9, f.y - f.size * 0.33, f.size * 0.38),
        fill: t.accent,
      }),
    );
    out.push(
      text(ellipsize(sig, '400', f.size, halfF), {
        x: f.right,
        y: f.y,
        size: f.size,
        face: '400',
        fill: t.muted,
        anchor: 'end',
      }),
    );
  }

  // --- style: fonts, optional drawing animation
  let css = `text{font-family:${FONT_STACK}}`;
  if (opts.animate) {
    css +=
      `.${id}-draw{stroke-dasharray:1200;stroke-dashoffset:1200;animation:${id}-d 1.2s ease-out forwards}` +
      `@keyframes ${id}-d{to{stroke-dashoffset:0}}` +
      `@media (prefers-reduced-motion:reduce){.${id}-draw{animation:none;stroke-dashoffset:0}}`;
  }
  if (opts.embedFonts?.length) css = fontCss(opts.embedFonts) + css;

  const desc = `${facts.description} ${L.constellationAlt(facts.constellation.name, facts.constellation.stars.length)}`;
  const { width, height } = CARD_SIZES[format];
  return (
    `<svg${attrs({ xmlns: 'http://www.w3.org/2000/svg', width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-labelledby': `${id}-t ${id}-d`, lang: L.code })}>` +
    el('title', { id: `${id}-t` }, esc(`${lab.birthCard}: ${name}`)) +
    el('desc', { id: `${id}-d` }, esc(desc)) +
    `<style>${css}</style>` +
    out.join('') +
    '</svg>'
  );
}

// --- galaxy card (K9) --------------------------------------------------------------------------

/** Options of `galaxyCardSvg()`: the birth card options without the planet picture, with the galaxy's own catalogue prefix. */
export interface GalaxyCardOptions extends Omit<BirthCardOptions, 'image' | 'catalogPrefix'> {
  /** Prefix of the galaxy catalogue number (default "GX"). */
  catalogPrefix?: string;
}

/** Turns per minute → minutes for one turn, rounded for a card. */
const yearText = (minutes: number, code: string) =>
  fmtDec(minutes >= 10 ? Math.round(minutes) : Math.round(minutes * 10) / 10, code);

/**
 * A galaxy's card: the same plate as the birth card, with a map of the galaxy seen from above
 * (centre, orbits, dust, each planet in its own colour where it starts) instead of a planet.
 * Pure text in, text out, like `birthCardSvg`.
 */
export function galaxyCardSvg(g: GalaxyRecipe, opts: GalaxyCardOptions): string {
  const L = opts.locale;
  const G = L.galaxy;
  const format: CardFormat = opts.format && opts.format in CARD_SIZES ? opts.format : 'portrait';
  const lay = layout(format);
  const t = cardTheme(opts.sky ?? 'night', opts.theme ?? {});
  const facts = galaxyFacts(g, opts.catalogPrefix);
  const id = `gc${facts.catalog.replace(/[^0-9A-Z]/g, '').toLowerCase()}`;
  const up = (s: string) => s.toLocaleUpperCase(L.code);
  const out: string[] = [];

  // --- background and star dust (as on the birth card)
  out.push(el('rect', { width: lay.W, height: lay.H, fill: t.bg }));
  out.push(
    el(
      'defs',
      {},
      el(
        'radialGradient',
        { id: `${id}-glow`, cx: num(lay.planet.cx / lay.W), cy: num(lay.planet.cy / lay.H), r: '0.6' },
        el('stop', { offset: '0', 'stop-color': t.glow }) +
          el('stop', { offset: '1', 'stop-color': t.bg, 'stop-opacity': 0 }),
      ) +
        el(
          'radialGradient',
          { id: `${id}-core` },
          el('stop', { offset: '0', 'stop-color': '#ffffff' }) +
            el('stop', { offset: '0.35', 'stop-color': cleanCardHex(g.center.color) }) +
            el('stop', { offset: '1', 'stop-color': cleanCardHex(g.center.color), 'stop-opacity': 0 }),
        ),
    ),
  );
  out.push(el('rect', { width: lay.W, height: lay.H, fill: `url(#${id}-glow)` }));
  if (t.stars > 0) {
    const rng = makeRng(subSeed(g.seed, 'card-stars'));
    let dots = '';
    const count = Math.round((t.stars * lay.W * lay.H) / (1080 * 1350));
    for (let i = 0; i < count; i++)
      dots += el('circle', {
        cx: rng.float(lay.inset, lay.W - lay.inset),
        cy: rng.float(lay.inset, lay.H - lay.inset),
        r: rng.float(0.6, 1.8),
        opacity: num(rng.float(0.25, 0.8)),
      });
    out.push(el('g', { fill: t.ink }, dots));
  }

  // --- frame
  const i0 = lay.inset;
  const c = Math.round(Math.min(lay.W, lay.H) * 0.05);
  out.push(
    el('rect', {
      x: i0,
      y: i0,
      width: lay.W - 2 * i0,
      height: lay.H - 2 * i0,
      fill: 'none',
      stroke: t.muted,
      'stroke-width': 1,
      opacity: 0.55,
    }),
  );
  const gap = 10;
  out.push(
    el('path', {
      d:
        `M${i0 - gap} ${i0 - gap + c}V${i0 - gap}H${i0 - gap + c}` +
        `M${lay.W - i0 + gap - c} ${i0 - gap}H${lay.W - i0 + gap}V${i0 - gap + c}` +
        `M${lay.W - i0 + gap} ${lay.H - i0 + gap - c}V${lay.H - i0 + gap}H${lay.W - i0 + gap - c}` +
        `M${i0 - gap + c} ${lay.H - i0 + gap}H${i0 - gap}V${lay.H - i0 + gap - c}`,
      fill: 'none',
      stroke: t.ink,
      'stroke-width': 2.2,
    }),
  );

  // --- header
  const h = lay.header;
  const title = up(G.card);
  const catText = g.born ? facts.catalog : L.labels.notBorn;
  const half = (h.right - h.left) / 2 - 16;
  const tf = fit(title, '600', half, h.size, h.size * 0.7, h.size * 0.18);
  out.push(text(title, { x: h.left, y: h.y, size: tf.size, face: '600', fill: t.ink, spacing: tf.spacing }));
  const cf = fit(catText, '400', half, h.size, h.size * 0.7, h.size * 0.06);
  out.push(
    text(catText, {
      x: h.right,
      y: h.y,
      size: cf.size,
      face: '400',
      fill: t.accent,
      anchor: 'end',
      spacing: cf.spacing,
    }),
  );

  // --- the map: seen from above, a little tilted (y squashed), farthest orbit fills the box
  const box = lay.sky;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const squash = 0.62;
  const far = Math.max(facts.farthest, 6);
  const k = Math.min(box.w / 2, box.h / 2 / squash) / (far * 1.08);
  const map: string[] = [];
  // Dust: seeded dots along the galaxy's shape.
  if (g.dust.shape !== 'none') {
    const rng = makeRng(subSeed(g.seed, 'card-dust'));
    const arms = 2 + (subSeed(g.seed, 'arms') % 3);
    let dots = '';
    for (let i = 0; i < 900; i++) {
      let x: number;
      let y: number;
      if (g.dust.shape === 'spiral') {
        const u = Math.pow(rng.next(), 0.8);
        const r = 3 + u * far;
        const a =
          (Math.floor(rng.next() * arms) / arms) * Math.PI * 2 -
          Math.log(r / 3) / 0.28 +
          rng.float(-0.3, 0.3) * (0.6 + u);
        x = Math.cos(a) * r;
        y = Math.sin(a) * r;
      } else if (g.dust.shape === 'elliptic') {
        const r = Math.pow(rng.next(), 1.6) * far;
        const a = rng.float(0, Math.PI * 2);
        x = Math.cos(a) * r;
        y = Math.sin(a) * r * 0.75;
      } else {
        const cl = Math.floor(rng.next() * 6);
        const cr = makeRng(subSeed(g.seed, `card-clump-${cl}`));
        x = cr.float(-0.7, 0.7) * far + rng.float(-0.18, 0.18) * far;
        y = cr.float(-0.7, 0.7) * far + rng.float(-0.18, 0.18) * far;
      }
      dots += el('circle', {
        cx: cx + x * k,
        cy: cy + y * k * squash,
        r: num(rng.float(0.7, 2.2)),
        opacity: num(rng.float(0.15, 0.5)),
      });
    }
    map.push(el('g', { fill: cleanCardHex(g.dust.tint) }, dots));
  }
  // Orbits (every one when there are few, a thinner sample when there are many).
  const every = Math.max(1, Math.ceil(g.orbits.length / 40));
  let rings = '';
  g.orbits.forEach((o, i) => {
    if (i % every) return;
    rings += el('ellipse', { cx, cy, rx: num(o.r * k), ry: num(o.r * k * squash) });
  });
  map.push(el('g', { fill: 'none', stroke: t.muted, 'stroke-width': 0.8, opacity: 0.45 }, rings));
  // Centre glyph: glow, ring and a star in the accent colour.
  const cr = Math.max(10, k * 2.2);
  map.push(el('circle', { cx, cy, r: num(cr * 2.4), fill: `url(#${id}-core)` }));
  map.push(el('path', { d: starPath(cx, cy, cr * 1.1), fill: cleanCardHex(g.center.accent), opacity: 0.9 }));
  // A family tree's lines, under the planets.
  if (g.family) {
    const spot = (i: number) => {
      const p = orbitPosition(g, g.orbits[i]!, 0);
      return { x: cx + p[0] * k, y: cy + p[2] * k * squash };
    };
    let lines = '';
    for (const l of familyLinks(g.orbits.map((o) => o.planet))) {
      const a = spot(l.parent);
      const b = spot(l.child);
      const lift = dhypot(a.x - b.x, a.y - b.y) * 0.16;
      lines += el('path', {
        d: `M${num(a.x)} ${num(a.y)}Q${num((a.x + b.x) / 2)} ${num((a.y + b.y) / 2 - lift)} ${num(b.x)} ${num(b.y)}`,
      });
    }
    if (lines)
      map.push(
        el(
          'g',
          { fill: 'none', stroke: t.accent, 'stroke-width': 1.6, opacity: 0.8, 'data-family': '' },
          lines,
        ),
      );
  }
  // Planets where they start (t = 0), behind ones first.
  const at: [number, number, number] = [0, 0, 0];
  const placed = g.orbits
    .map((o) => {
      orbitPosition(g, o, 0, at);
      return { o, x: cx + at[0] * k, y: cy + at[2] * k * squash, z: at[2] };
    })
    .sort((a, b) => a.z - b.z);
  const sizes: Record<string, number> = { small: 0.8, mid: 1, large: 1.25 };
  const pr = Math.max(3.5, Math.min(14, k * 0.9));
  let planetsSvg = '';
  for (const p of placed) {
    const r = pr * (sizes[p.o.planet.body.size] ?? 1);
    if (p.o.planet.rings.length)
      planetsSvg += el('ellipse', {
        cx: p.x,
        cy: p.y,
        rx: num(r * 1.9),
        ry: num(r * 0.6),
        fill: 'none',
        stroke: cleanCardHex(p.o.planet.palette.accent),
        'stroke-width': num(Math.max(1, r * 0.22)),
      });
    planetsSvg += el('circle', {
      cx: p.x,
      cy: p.y,
      r: num(r),
      fill: cleanCardHex(p.o.planet.palette.main),
      stroke: t.bg,
      'stroke-width': num(Math.max(0.8, r * 0.18)),
    });
  }
  map.push(el('g', {}, planetsSvg));
  out.push(el('g', { 'aria-hidden': 'true' }, map.join('')));

  // --- name and subtitle
  const n = lay.name;
  const name = g.name || G.unnamed;
  const nf = fit(name, '600', n.w, n.size, n.min, n.size * 0.04);
  out.push(
    text(nf.width > n.w ? ellipsize(name, '600', nf.size, n.w) : name, {
      x: n.x,
      y: n.y,
      size: nf.size,
      face: '600',
      fill: t.ink,
      spacing: nf.spacing,
    }),
  );
  const coreName = G.cores[g.center.core] ?? g.center.core;
  const dustName = G.dustShapes[g.dust.shape] ?? g.dust.shape;
  const sub = [
    coreName,
    G.crowns[g.center.crown] ?? g.center.crown,
    G.surrounds[g.center.surround] ?? g.center.surround,
  ]
    .filter((x) => x && x !== G.crowns.none)
    .join(' · ');
  out.push(
    text(ellipsize(sub, '400i', lay.sub.size, lay.sub.w), {
      x: lay.sub.x,
      y: lay.sub.y,
      size: lay.sub.size,
      face: '400i',
      fill: t.muted,
    }),
  );
  out.push(
    el('line', {
      x1: n.x,
      y1: lay.rule1,
      x2: n.x + n.w,
      y2: lay.rule1,
      stroke: t.accent,
      'stroke-width': 1.4,
      opacity: 0.8,
    }),
  );

  // --- facts grid
  const cells: [string, string][] = [
    [G.planets, String(facts.planets)],
    [G.farthest, `${fmtDec(Math.round(facts.farthest * 10) / 10, L.code)} ${G.units.orbit}`],
    [G.longestYear, facts.longestYear ? `${yearText(facts.longestYear, L.code)} ${G.units.minutes}` : '—'],
    [G.core, coreName],
    [L.labels.born, g.born ? L.formatBorn(g.born) : '—'],
    [G.dust, dustName],
  ];
  const gr = lay.grid;
  cells.forEach(([label, value], i) => {
    const x = gr.x + (i % gr.cols) * gr.colW;
    const y = gr.y + Math.floor(i / gr.cols) * gr.rowH;
    const w = gr.colW - 26;
    const lf = fit(up(label), '400', w, gr.label, gr.label * 0.75, gr.label * 0.12);
    out.push(text(up(label), { x, y, size: lf.size, face: '400', fill: t.muted, spacing: lf.spacing }));
    const vf = fit(value, '400', w, gr.value, gr.value * 0.62);
    out.push(
      text(vf.width > w ? ellipsize(value, '400', vf.size, w) : value, {
        x,
        y: y + gr.value * 1.25,
        size: vf.size,
        face: '400',
        fill: t.ink,
      }),
    );
  });
  // The third grid row of the birth card is free here: the rule moves up to meet the text.
  const rule2 = gr.y + 2 * gr.rowH + gr.label * 0.4;
  out.push(
    el('line', {
      x1: n.x,
      y1: rule2,
      x2: n.x + n.w,
      y2: rule2,
      stroke: t.muted,
      'stroke-width': 1,
      opacity: 0.5,
    }),
  );

  // --- planet names (as many as fit, the rest counted)
  const tr = lay.traits;
  const names = g.orbits.map((o) => o.planet.name).filter(Boolean);
  const nameLines = Math.max(
    1,
    Math.floor((lay.footer.y - tr.size * 1.6 - (rule2 + tr.size * 1.6)) / (tr.size * 1.35)),
  );
  // Lines break only between planets: spaces inside a name are no-break spaces, and each
  // separator sticks to the name before it.
  const listText = names.map((x) => x.replace(/ /g, '\u00a0')).join('\u00a0· ');
  const lineList = wrap(listText, '400', tr.size, tr.w, Math.min(4, nameLines));
  lineList.forEach((line, i) =>
    out.push(
      text(line, {
        x: tr.x,
        y: rule2 + tr.size * 1.7 + i * tr.size * 1.35,
        size: tr.size,
        face: '400',
        fill: t.ink,
      }),
    ),
  );

  // --- footer
  const f = lay.footer;
  const halfF = (f.right - f.left) / 2 - 12;
  if (g.by)
    out.push(
      text(ellipsize(`${L.labels.maker}: ${g.by}`, '400', f.size, halfF), {
        x: f.left,
        y: f.y,
        size: f.size,
        face: '400',
        fill: t.muted,
      }),
    );
  const sig = typeof opts.signature === 'string' ? opts.signature.slice(0, 60) : '';
  if (sig) {
    out.push(
      el('path', {
        d: starPath(f.right - measure(sig, '400', f.size) - f.size * 0.9, f.y - f.size * 0.33, f.size * 0.38),
        fill: t.accent,
      }),
    );
    out.push(
      text(ellipsize(sig, '400', f.size, halfF), {
        x: f.right,
        y: f.y,
        size: f.size,
        face: '400',
        fill: t.muted,
        anchor: 'end',
      }),
    );
  }

  let css = `text{font-family:${FONT_STACK}}`;
  if (opts.embedFonts?.length) css = fontCss(opts.embedFonts) + css;
  const desc = G.describe({ name: g.name, planets: facts.planets, core: coreName, dust: dustName, names });
  const { width, height } = CARD_SIZES[format];
  return (
    `<svg${attrs({ xmlns: 'http://www.w3.org/2000/svg', width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-labelledby': `${id}-t ${id}-d`, lang: L.code })}>` +
    el('title', { id: `${id}-t` }, esc(`${G.card}: ${name}`)) +
    el('desc', { id: `${id}-d` }, esc(desc)) +
    `<style>${css}</style>` +
    out.join('') +
    '</svg>'
  );
}

/** A recipe colour for an attribute: validated recipes hold "#rrggbb"; anything else is grey. */
function cleanCardHex(h: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(h) ? h : '#888888';
}
