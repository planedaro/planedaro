/**
 * Text measuring from the card font's own advance widths (card/metrics.ts), so a long name
 * shrinks the same way in Node, in a GitHub Action and in every browser. Characters the font
 * does not have are counted generously (0.62 em), so a fallback glyph never overflows.
 */
import { CARD_METRICS } from './metrics';

/** A card font face with known letter widths (see `card/metrics.ts`). */
export type Face = keyof typeof CARD_METRICS;

const maps = new Map<Face, Map<string, number>>();
function widths(face: Face): Map<string, number> {
  let m = maps.get(face);
  if (!m) {
    const f = CARD_METRICS[face];
    m = new Map();
    let i = 0;
    for (const ch of f.chars) m.set(ch, (f.advances[i++] as number) / f.unitsPerEm);
    maps.set(face, m);
  }
  return m;
}

/** Unknown-character width in em. Wider than any Latin letter of the font except W/M. */
export const UNKNOWN_EM = 0.62;

/** Width of `text` in px at `size` px with `spacing` px between letters. */
export function measure(text: string, face: Face, size: number, spacing = 0): number {
  const m = widths(face);
  let em = 0;
  let n = 0;
  for (const ch of text) {
    // A no-break space is drawn as wide as a space (the font tables list only the space).
    em += m.get(ch === '\u00a0' ? ' ' : ch) ?? UNKNOWN_EM;
    n++;
  }
  return em * size + Math.max(0, n - 1) * spacing;
}

/** Result of `fit()`: the font size, letter spacing and width a line ends up with. */
export interface Fitted {
  size: number;
  spacing: number;
  width: number;
}

/**
 * Fits one line into `max` px: first letter spacing goes down to 0, then the size goes down to
 * `min`. If even that is too wide the result says so (`width > max`); callers then cut the text.
 */
export function fit(text: string, face: Face, max: number, size: number, min: number, spacing = 0): Fitted {
  let sp = spacing;
  let w = measure(text, face, size, sp);
  if (w <= max) return { size, spacing: sp, width: w };
  const n = Math.max(1, Array.from(text).length - 1);
  sp = Math.max(0, sp - (w - max) / n);
  w = measure(text, face, size, sp);
  if (w <= max) return { size, spacing: sp, width: w };
  const s = Math.max(min, Math.floor(size * (max / w) * 100) / 100);
  return { size: s, spacing: 0, width: measure(text, face, s, 0) };
}

/** Cuts `text` with "…" until it fits `max` px at a fixed size. */
export function ellipsize(text: string, face: Face, size: number, max: number): string {
  if (measure(text, face, size) <= max) return text;
  const chars = Array.from(text);
  while (chars.length > 1 && measure(`${chars.join('').trimEnd()}…`, face, size) > max) chars.pop();
  return `${chars.join('').trimEnd()}…`;
}

/**
 * Breaks `text` into at most `lines` lines of `max` px (words kept whole; the last line
 * ellipsized). Lines break at ordinary spaces only: a no-break space (U+00A0) keeps words together.
 */
export function wrap(text: string, face: Face, size: number, max: number, lines: number): string[] {
  const words = text.split(/[ \t\r\n]+/).filter(Boolean);
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < words.length; i++) {
    const w = words[i] as string;
    const next = cur ? `${cur} ${w}` : w;
    if (measure(next, face, size) <= max || !cur) cur = next;
    else {
      out.push(cur);
      cur = w;
      if (out.length === lines - 1) {
        cur = words.slice(i).join(' ');
        break;
      }
    }
  }
  if (cur) out.push(cur);
  return out.slice(0, lines).map((l, i, a) => (i === a.length - 1 ? ellipsize(l, face, size, max) : l));
}
