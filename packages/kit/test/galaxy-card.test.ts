/**
 * K9: the galaxy card SVG. Same promises as the birth card: well-formed in every size × sky ×
 * language, self-contained, the same string every time, hostile names stay text, and a galaxy
 * of 128 planets still fits (names are cut with "…", never past the frame).
 */
import { describe, expect, it } from 'vitest';
import {
  CARD_SIZES,
  CARD_THEMES,
  galaxyCardSvg,
  measure,
  type CardFormat,
  type CardSky,
} from '../src/card/index';
import { hash32, mixGalaxy, type GalaxyRecipe, type PlanetRecipe } from '../src/core/index';
import { en, tr } from '../src/locales/index';
import golden from '../../../fixtures/golden-planets.json';
import topics from '../../../fixtures/topic-planets.json';

const planets = [...golden.planets, ...topics.planets] as unknown as PlanetRecipe[];
const formats = Object.keys(CARD_SIZES) as CardFormat[];
const skies = Object.keys(CARD_THEMES) as CardSky[];
const galaxy = (n = 40, extra: Partial<GalaxyRecipe> = {}): GalaxyRecipe => ({
  ...mixGalaxy({
    seed: 20261213,
    planets: Array.from({ length: n }, (_, i) => planets[i % planets.length]!),
    name: 'Kış Bahçesi',
    by: 'Zero',
  }),
  born: '2026-12-13T09:41',
  ...extra,
});

/** Same tag-balance check as the birth card test. */
function wellFormed(svg: string): string | null {
  const stack: string[] = [];
  const re = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/g;
  let last = 0;
  for (const m of svg.matchAll(re)) {
    if (svg.slice(last, m.index).includes('<')) return 'stray "<"';
    last = m.index + m[0].length;
    if (m[1]) {
      if (stack.pop() !== m[2]) return `</${m[2]}> closes the wrong tag`;
    } else if (!m[4]) stack.push(m[2]!);
  }
  return stack.length ? `unclosed <${stack.at(-1)}>` : null;
}

/** Text nodes with their x and font size (enough to check that lines stay inside the frame). */
function texts(svg: string): { x: number; y: number; size: number; anchor: string | null; body: string }[] {
  const out: { x: number; y: number; size: number; anchor: string | null; body: string }[] = [];
  for (const m of svg.matchAll(/<text([^>]*)>([^<]*)<\/text>/g)) {
    const a = m[1]!;
    const num = (k: string) => Number(new RegExp(`\\s${k}="([^"]+)"`).exec(a)?.[1] ?? NaN);
    out.push({
      x: num('x'),
      y: num('y'),
      size: num('font-size'),
      anchor: /text-anchor="end"/.test(a) ? 'end' : null,
      body: m[2]!,
    });
  }
  return out;
}
const unescape = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

describe('galaxy card', () => {
  it('every format, sky and language is well-formed, sized and self-contained', () => {
    for (const f of formats)
      for (const sky of skies)
        for (const locale of [tr, en]) {
          const svg = galaxyCardSvg(galaxy(), { locale, format: f, sky, signature: 'planedaro.example' });
          expect(wellFormed(svg), `${f}/${sky}/${locale.code}`).toBeNull();
          const { width, height } = CARD_SIZES[f];
          expect(svg).toContain(`viewBox="0 0 ${width} ${height}"`);
          expect(svg).toContain(locale === tr ? 'GALAKSİ KARTI' : 'GALAXY CARD');
          expect(svg).not.toMatch(/href="(?!#)/);
          expect(svg).not.toMatch(/<script|\son\w+=|javascript:/i);
        }
  });

  it('is the same string every time', () => {
    const sig = formats.map((f) => hash32(galaxyCardSvg(galaxy(), { locale: tr, format: f })).toString(36));
    expect(sig).toEqual(
      formats.map((f) => hash32(galaxyCardSvg(galaxy(), { locale: tr, format: f })).toString(36)),
    );
    expect(sig).toMatchSnapshot();
  });

  it('keeps every line inside the frame, even with 128 planets and long names', () => {
    const long = galaxy(128);
    long.orbits = long.orbits.map((o, i) => ({
      ...o,
      planet: { ...o.planet, name: `Çok Uzun Gezegen Adı ${i} Ğüşiöç` },
    }));
    long.name = 'Bir galaksi adı ki hiçbir karta sığmayacak kadar uzun olsun diye yazıldı';
    for (const f of formats) {
      const { width, height } = CARD_SIZES[f];
      const svg = galaxyCardSvg(long, { locale: tr, format: f });
      for (const t of texts(svg)) {
        const body = unescape(t.body);
        // Measured with the card font's width table at the size the card chose (spacing ignored:
        // only short labels use it, and they are fitted with it).
        const w = measure(body, '600', t.size) * 1.0;
        const left = t.anchor === 'end' ? t.x - w : t.x;
        expect(left, `${f}: "${body}"`).toBeGreaterThanOrEqual(0);
        expect(left + w * 0.92, `${f}: "${body}"`).toBeLessThanOrEqual(width);
        expect(t.y, `${f}: "${body}" below the frame`).toBeLessThan(height - 20);
      }
      expect(svg).toContain('…');
    }
  });

  it('never lets a hostile name or maker out of its text node', () => {
    const bad = '"/><script>alert(1)</script><text x="0">';
    const g = galaxy(5, { name: bad, by: bad });
    g.orbits[0] = { ...g.orbits[0]!, planet: { ...g.orbits[0]!.planet, name: bad } };
    const svg = galaxyCardSvg(g, { locale: en, signature: bad });
    expect(wellFormed(svg)).toBeNull();
    expect(svg).not.toContain('<script');
    expect(svg.match(/<text /g)!.length).toBe(svg.match(/<\/text>/g)!.length);
  });

  it('describes the galaxy for screen readers and names an unnamed one', () => {
    const svg = galaxyCardSvg(galaxy(3, { name: '', born: null }), { locale: tr });
    expect(svg).toContain('Adsız galaksi');
    expect(svg).toContain('henüz doğmadı');
    expect(svg).toMatch(/<desc[^>]*>Adsız bir galaksi: .* 3 gezegenli/);
    const empty = galaxyCardSvg({ ...galaxy(0), orbits: [] }, { locale: en });
    expect(wellFormed(empty)).toBeNull();
  });
});
