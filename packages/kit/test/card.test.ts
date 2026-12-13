/**
 * K8: the birth card SVG. Every size × sky × language is well-formed XML, fits its text inside
 * its boxes, never lets a hostile name or maker out of its text node, never loads anything from
 * outside, and is the same string every time (Node = every browser, because text is fitted
 * with a width table, not with a font engine).
 */
import { describe, expect, it } from 'vitest';
import {
  birthCardSvg,
  CARD_SIZES,
  CARD_THEMES,
  cardTheme,
  ellipsize,
  fit,
  measure,
  wrap,
  type CardFormat,
  type CardSky,
} from '../src/card/index';
import { CARD_FONT_FACES } from '../src/card/font';
import { CARD_METRICS } from '../src/card/metrics';
import { hash32, type PlanetRecipe } from '../src/core/index';
import { en, tr } from '../src/locales/index';
import topics from '../../../fixtures/topic-planets.json';

const planets = topics.planets as unknown as PlanetRecipe[];
const formats = Object.keys(CARD_SIZES) as CardFormat[];
const skies = Object.keys(CARD_THEMES) as CardSky[];

/** Checks that tags open and close in order and attributes are quoted (enough for our writer). */
function wellFormed(svg: string): string | null {
  const stack: string[] = [];
  const re =
    /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>|<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->/g;
  let last = 0;
  for (const m of svg.matchAll(re)) {
    const between = svg.slice(last, m.index);
    if (between.includes('<'))
      return `stray "<" near ${between.slice(between.indexOf('<'), between.indexOf('<') + 40)}`;
    last = m.index + m[0].length;
    if (!m[2]) continue;
    if (m[1]) {
      if (stack.pop() !== m[2]) return `</${m[2]}> closes the wrong tag`;
    } else if (!m[4]) stack.push(m[2]);
  }
  if (svg.slice(last).includes('<')) return 'stray "<" at the end';
  return stack.length ? `unclosed <${stack.at(-1)}>` : null;
}

const born = (r: PlanetRecipe, by = 'Zero'): PlanetRecipe => ({ ...r, born: '2026-12-08T14:32', by });

describe('birth card', () => {
  it('every format, sky and language is well-formed, sized and self-contained', () => {
    for (const f of formats)
      for (const sky of skies)
        for (const locale of [tr, en]) {
          const svg = birthCardSvg(born(planets[3]!), {
            locale,
            format: f,
            sky,
            signature: 'planedaro.example',
          });
          expect(wellFormed(svg), `${f}/${sky}/${locale.code}`).toBeNull();
          const { width, height } = CARD_SIZES[f];
          expect(svg).toContain(`viewBox="0 0 ${width} ${height}"`);
          expect(svg).toContain('<title');
          expect(svg).toContain('role="img"');
          // Nothing from outside: no external hrefs, no scripts, no event handlers.
          expect(svg).not.toMatch(/href="(?!#|data:image\/(png|jpeg|webp);base64,)/);
          expect(svg).not.toMatch(/<script|\son\w+=|javascript:/i);
        }
  });

  it('is the same string every time', () => {
    const a = birthCardSvg(born(planets[0]!), { locale: tr, embedFonts: CARD_FONT_FACES });
    const b = birthCardSvg(born(planets[0]!), { locale: tr, embedFonts: CARD_FONT_FACES });
    expect(a).toBe(b);
    const sig = planets.slice(0, 6).map((r) => hash32(birthCardSvg(born(r), { locale: en })).toString(36));
    expect(sig.join('-')).toMatchSnapshot();
  });

  it('keeps hostile text inside its text node', () => {
    const evil = '</text><script>alert(1)</script><a href="javascript:x">&amp;';
    const svg = birthCardSvg(
      { ...born(planets[1]!, '"><img src=x onerror=alert(1)>'), name: evil },
      { locale: tr, signature: '<b onload=x>' },
    );
    expect(wellFormed(svg)).toBeNull();
    // Only the card's own elements, no event attributes; the hostile words stay escaped text.
    const allowed = new Set([
      'svg',
      'title',
      'desc',
      'defs',
      'style',
      'radialGradient',
      'linearGradient',
      'stop',
      'clipPath',
      'rect',
      'circle',
      'ellipse',
      'path',
      'g',
      'text',
      'tspan',
      'line',
      'polyline',
      'image',
    ]);
    for (const m of svg.matchAll(/<([a-zA-Z][\w:-]*)((?:\s+[\w:-]+="[^"]*")*)\s*\/?>/g)) {
      expect(allowed.has(m[1]!), `<${m[1]}>`).toBe(true);
      for (const a of m[2]!.matchAll(/\s([\w:-]+)=/g))
        expect(a[1]!.toLowerCase().startsWith('on'), a[1]).toBe(false);
    }
    expect(svg).toContain('&lt;/text&gt;&lt;script&gt;');
    expect(svg).toContain('&quot;&gt;&lt;img');
  });

  it('accepts only an inline PNG, JPEG or WebP picture and only #rrggbb colours', () => {
    const r = born(planets[2]!);
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    expect(birthCardSvg(r, { locale: tr, image: png })).toContain(png);
    for (const bad of [
      'https://evil.example/x.png',
      'data:image/svg+xml;base64,PHN2Zz4=',
      'data:image/png;base64,abc"onload="x',
      'javascript:alert(1)',
      '//evil.example/x.png',
    ]) {
      const svg = birthCardSvg(r, { locale: tr, image: bad });
      expect(svg, bad).not.toContain(bad);
      expect(svg).not.toContain('<image');
    }
    expect(cardTheme('day', { ink: '#123456' }).ink).toBe('#123456');
    expect(cardTheme('day', { ink: 'red;}</style><script>' }).ink).toBe(CARD_THEMES.day.ink);
    expect(cardTheme('nope' as CardSky).ink).toBe(CARD_THEMES.night.ink);
  });

  it('shows an unborn planet as not born yet, and an unnamed one by the locale word', () => {
    const r = { ...planets[4]!, born: null, name: '' } as PlanetRecipe;
    const svg = birthCardSvg(r, { locale: tr });
    expect(svg).toContain(tr.labels.notBorn);
    expect(svg).toContain(tr.labels.unnamed);
    expect(wellFormed(svg)).toBeNull();
  });

  it('long and Turkish names shrink or shorten to fit their box', () => {
    for (const name of ['ĞÜŞİÖÇ ğüşıöç Uzun Adlı Gezegen', 'W'.repeat(40), 'İ', 'Ünlü']) {
      for (const f of formats) {
        const svg = birthCardSvg({ ...born(planets[5]!), name }, { locale: tr, format: f });
        expect(wellFormed(svg), `${name}/${f}`).toBeNull();
      }
    }
    // The fitting itself: within the width, never below the minimum size.
    const name = 'Çok Uzun Bir Gezegen Adı';
    const fitted = fit(name, '600', 900, 110, 56);
    expect(fitted.width).toBeCloseTo(measure(name, '600', fitted.size, fitted.spacing), 6);
    expect(fitted.width).toBeLessThanOrEqual(900 + 0.01);
    expect(fitted.size).toBeGreaterThanOrEqual(56);
    // Too long even at the minimum: the size stops at the minimum (the card then shortens it).
    expect(fit('W'.repeat(80), '600', 900, 110, 56).size).toBe(56);
    expect(measure(ellipsize('a'.repeat(200), '400', 20, 100), '400', 20)).toBeLessThanOrEqual(100 + 0.01);
    const lines = wrap('bir iki üç dört beş altı yedi sekiz dokuz on', '400i', 30, 200, 2);
    expect(lines.length).toBeLessThanOrEqual(2);
    for (const l of lines) expect(measure(l, '400i', 30)).toBeLessThanOrEqual(200 + 0.01);
  });

  it('the width table covers every Turkish letter in every face', () => {
    for (const face of Object.keys(CARD_METRICS) as (keyof typeof CARD_METRICS)[])
      for (const ch of 'ÇĞİÖŞÜçğıöşü·“”’…—–') {
        const i = CARD_METRICS[face].chars.indexOf(ch);
        expect(i, `${face} ${ch}`).toBeGreaterThanOrEqual(0);
        expect(CARD_METRICS[face].advances[i]).toBeGreaterThan(0);
      }
  });

  it('embedded fonts are real woff2 files under their licence', () => {
    expect(CARD_FONT_FACES.map((f) => `${f.weight}${f.style === 'italic' ? 'i' : ''}`)).toEqual([
      '400',
      '400i',
      '600',
    ]);
    for (const f of CARD_FONT_FACES) {
      const head = atob(f.woff2.slice(0, 8));
      expect(head.startsWith('wOF2')).toBe(true);
      expect(f.woff2.length).toBeLessThan(40_000);
    }
  });
});
