/**
 * K14b: the ring styles chosen by hand (the mixer keeps to flat, lined, grainy and dust, see
 * `MIXED_RING_STYLES`). Each has a band texture painted in JS from the seed; four also carry
 * small things round the band:
 *
 *  - `bulbs`    a thin wire with glowing bulbs (a string of lights round the planet),
 *  - `notes`    a five-line staff with music notes bobbing along it,
 *  - `ticker`   a dark band with the planet's name running round in lit dots, like a news ticker,
 *  - `paper`    a folded paper strip,
 *  - `yarn`     a twisted knitted rope,
 *  - `ice`      clear blue ice with cracks and a cold glow,
 *  - `crystal`  a faint glittering band with crystal shards,
 *  - `flowers`  a green vine with flowers along it.
 *
 * Everything is deterministic (seeded, no Math.random). The band uses u = radial (inner → outer)
 * and v = around, like the older styles (see `orbiters.ts`).
 */
import {
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  IcosahedronGeometry,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  MeshStandardMaterial,
  NearestFilter,
  Object3D,
  OctahedronGeometry,
  Quaternion,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeRng } from '../core/rng';
import { fbm, makeNoise3 } from '../core/noise';
import { glowMaterial } from '../craft/light';

/** Styles that carry things round the band (and need the clock when they move). */
export const DECORATED_RING_STYLES: readonly string[] = ['bulbs', 'notes', 'crystal', 'flowers'];
/** Styles painted by this module (the older four are painted in `orbiters.ts`). */
export const HAND_RING_STYLES: readonly string[] = [
  'bulbs',
  'notes',
  'ticker',
  'paper',
  'yarn',
  'ice',
  'crystal',
  'flowers',
];

/** How a hand-picked ring's band is drawn: its texture and how it lights. */
export interface RingLook {
  texture: DataTexture;
  /** Own glow in daylight (the older styles use 0.22). */
  emissive: number;
  roughness: number;
  metalness: number;
  /** For the ticker: turns of text scroll per second (the texture moves round the ring). */
  scroll?: number;
}

const rgb = (hex: string) => {
  const c = new Color(/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#c8b89a');
  // Bytes in sRGB, as written in the recipe (the texture is tagged sRGB).
  c.convertLinearToSRGB();
  return { r: c.r, g: c.g, b: c.b };
};

function strip(w: number, h: number, data: Uint8Array, nearest = false): DataTexture {
  const t = new DataTexture(data, w, h);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = ClampToEdgeWrapping;
  t.wrapT = RepeatWrapping;
  t.magFilter = nearest ? NearestFilter : LinearFilter;
  t.minFilter = LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

/** Writes one texel (values 0..1). */
function put(d: Uint8Array, o: number, r: number, g: number, b: number, a: number): void {
  d[o] = Math.round(Math.max(0, Math.min(1, r)) * 255);
  d[o + 1] = Math.round(Math.max(0, Math.min(1, g)) * 255);
  d[o + 2] = Math.round(Math.max(0, Math.min(1, b)) * 255);
  d[o + 3] = Math.round(Math.max(0, Math.min(1, a)) * 255);
}

// --- the ticker's dot font: 5 × 7 letters, accents in two rows above, a cedilla below --------

/** Rows top to bottom, 5 bits each (bit 4 = left column). */
const GLYPHS: Record<string, number[]> = {
  A: [14, 17, 17, 31, 17, 17, 17],
  B: [30, 17, 17, 30, 17, 17, 30],
  C: [14, 17, 16, 16, 16, 17, 14],
  D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 15],
  H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17],
  L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17],
  N: [17, 17, 25, 21, 19, 17, 17],
  O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13],
  R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30],
  T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4],
  W: [17, 17, 17, 21, 21, 21, 10],
  X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4],
  Z: [31, 1, 2, 4, 8, 16, 31],
  '0': [14, 17, 19, 21, 25, 17, 14],
  '1': [4, 12, 4, 4, 4, 4, 14],
  '2': [14, 17, 1, 2, 4, 8, 31],
  '3': [31, 2, 4, 2, 1, 17, 14],
  '4': [2, 6, 10, 18, 31, 2, 2],
  '5': [31, 16, 30, 1, 1, 17, 14],
  '6': [6, 8, 16, 30, 17, 17, 14],
  '7': [31, 1, 2, 4, 8, 8, 8],
  '8': [14, 17, 17, 14, 17, 17, 14],
  '9': [14, 17, 17, 15, 1, 2, 12],
  '-': [0, 0, 0, 31, 0, 0, 0],
  '.': [0, 0, 0, 0, 0, 12, 12],
  '!': [4, 4, 4, 4, 4, 0, 4],
  '?': [14, 17, 1, 2, 4, 0, 4],
  "'": [4, 4, 8, 0, 0, 0, 0],
  '·': [0, 0, 0, 4, 0, 0, 0],
  ' ': [0, 0, 0, 0, 0, 0, 0],
};

/** Turkish (and a few more) letters: the base letter plus a mark. */
const MARKED: Record<string, { base: string; mark: 'dot' | 'dots' | 'breve' | 'cedilla' }> = {
  Ç: { base: 'C', mark: 'cedilla' },
  Ş: { base: 'S', mark: 'cedilla' },
  Ğ: { base: 'G', mark: 'breve' },
  İ: { base: 'I', mark: 'dot' },
  Ö: { base: 'O', mark: 'dots' },
  Ü: { base: 'U', mark: 'dots' },
  Ä: { base: 'A', mark: 'dots' },
};

/** A glyph as 10 rows of 5 bits: 2 accent rows, 7 letter rows, 1 cedilla row. */
function glyph(ch: string): number[] {
  const m = MARKED[ch];
  const rows = [...(GLYPHS[m ? m.base : ch] ?? GLYPHS['?']!)];
  const top =
    m?.mark === 'dot' ? [0, 4] : m?.mark === 'dots' ? [0, 10] : m?.mark === 'breve' ? [17, 14] : [0, 0];
  return [...top, ...rows, m?.mark === 'cedilla' ? 4 : 0];
}

/** The text a ticker shows: the planet's name in capitals, repeated with a dot between. */
export function tickerText(name: string): string {
  const up = (name.trim() || 'Planedaro').normalize('NFC').toLocaleUpperCase('tr');
  return letters(up)
    .map((c) => (GLYPHS[c] || MARKED[c] ? c : '?'))
    .join('');
}

/** A string's letters as the reader sees them (an emoji or a letter with a mark is one). */
function letters(text: string): string[] {
  return Array.from(new Intl.Segmenter('tr', { granularity: 'grapheme' }).segment(text), (s) => s.segment);
}

/** A ticker band: dark, with lit dots spelling `text` round the ring (v = around). */
function tickerTexture(color: string, text: string): DataTexture {
  const cells = letters(`${text} · `);
  const per = 6; // 5 columns + a gap
  // The text is repeated round the ring as many whole times as fit 1024 dot columns.
  const len = cells.length * per;
  const reps = Math.max(1, Math.floor(1024 / Math.max(len, 1)));
  const h = len * reps;
  const w = 16; // radial: 3 dark rows, 10 font rows, 3 dark rows
  const d = new Uint8Array(w * h * 4);
  const c = rgb(color);
  const lit = { r: c.r * 0.4 + 0.6, g: c.g * 0.4 + 0.6, b: c.b * 0.4 + 0.6 };
  for (let y = 0; y < h; y++) {
    // Seen from the front, the angle grows to the left: the text runs the other way to read.
    const at = len - 1 - (y % len);
    const g = glyph(cells[Math.floor(at / per)]!);
    const col = at % per;
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      // Font rows from the inner edge outwards, so the part in front of the planet stands upright.
      const fr = x - 3;
      const on = col < 5 && fr >= 0 && fr < 10 && (g[fr]! >> (4 - col)) & 1;
      const edge = x === 0 || x === w - 1 ? 0.5 : 1;
      if (on) put(d, o, lit.r, lit.g, lit.b, 1);
      else put(d, o, 0.06 + c.r * 0.06, 0.06 + c.g * 0.06, 0.08 + c.b * 0.06, 0.92 * edge);
    }
  }
  return strip(w, h, d, true);
}

/** The band texture of a hand-picked style. */
export function ringLook(style: string, color: string, seed: number, name: string): RingLook | null {
  if (!HAND_RING_STYLES.includes(style)) return null;
  if (style === 'ticker')
    return {
      texture: tickerTexture(color, tickerText(name)),
      emissive: 0.9,
      roughness: 0.5,
      metalness: 0,
      scroll: -0.015,
    };
  const w = 128;
  const h = 64;
  const d = new Uint8Array(w * h * 4);
  const c = rgb(color);
  const noise = makeNoise3(seed);
  const rng = makeRng(seed);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const o = (y * w + x) * 4;
      const edge = Math.min(1, u / 0.05, (1 - u) / 0.05);
      const n = fbm(noise, u * 5, v * 9, 0.3, 3);
      switch (style) {
        case 'bulbs': {
          // A thin dark wire along the middle; the bulbs are separate.
          const wire = Math.abs(u - 0.5) < 0.05 ? 1 : 0;
          put(d, o, 0.12, 0.12, 0.13, wire);
          break;
        }
        case 'notes': {
          // Five staff lines in the ring's colour.
          const line = [0.2, 0.35, 0.5, 0.65, 0.8].some((l) => Math.abs(u - l) < 0.018) ? 0.9 : 0;
          put(d, o, c.r, c.g, c.b, line * edge);
          break;
        }
        case 'paper': {
          // Folds round the strip: light and shade every few degrees.
          const fold = 0.82 + 0.18 * Math.abs(((v * 48) % 2) - 1);
          const fibre = 0.97 + n * 0.06;
          put(d, o, c.r * fold * fibre + 0.08, c.g * fold * fibre + 0.08, c.b * fold * fibre + 0.08, edge);
          break;
        }
        case 'yarn': {
          // A twisted rope: diagonal strands, darker between them.
          const s = Math.abs(Math.sin((u * 5 + v * 160) * Math.PI));
          const k = 0.6 + 0.4 * s + n * 0.08;
          const a = Math.abs(u - 0.5) < 0.42 ? 1 : 0;
          put(d, o, c.r * k, c.g * k, c.b * k, a);
          break;
        }
        case 'ice': {
          // Clear blue-white ice with a few bright cracks.
          const crack = Math.abs(fbm(noise, u * 3, v * 20, 2.1, 3)) < 0.03 ? 0.6 : 0;
          const tone = 0.75 + n * 0.2;
          put(
            d,
            o,
            (0.7 + c.r * 0.3) * tone + crack,
            (0.85 + c.g * 0.15) * tone + crack,
            1 * tone + crack,
            (0.42 + crack) * edge,
          );
          break;
        }
        case 'crystal': {
          // A faint glittering haze; the shards are separate.
          const sparkle = rng.next() > 0.985 ? 1 : 0;
          put(
            d,
            o,
            c.r * 0.6 + 0.4 * sparkle,
            c.g * 0.6 + 0.4 * sparkle,
            c.b * 0.6 + 0.4 * sparkle,
            (0.18 + 0.12 * n + sparkle * 0.6) * edge,
          );
          break;
        }
        default: {
          // flowers: a green vine winding along the middle.
          const vine = Math.abs(u - 0.5 - 0.12 * Math.sin(v * Math.PI * 2 * 24)) < 0.04 ? 1 : 0;
          put(d, o, 0.22, 0.48 + n * 0.1, 0.2, vine);
        }
      }
    }
  }
  const glow = style === 'ice' ? 0.45 : style === 'crystal' ? 0.5 : 0.22;
  return {
    texture: strip(w, h, d),
    emissive: glow,
    roughness: style === 'ice' || style === 'crystal' ? 0.15 : style === 'paper' ? 0.95 : 0.8,
    metalness: style === 'crystal' ? 0.3 : 0,
  };
}

/** Things carried round a decorated ring, in the ring's own (flat, XZ) frame. */
export interface RingDecor {
  object: Object3D;
  triangles: number;
  /** True when they move with the clock (the notes bob). */
  animated: boolean;
  update(clock: number): void;
  dispose(): void;
}

/** A music note: an oval head and a stem with a little flag. */
function noteGeometry(s: number): BufferGeometry {
  const head = new SphereGeometry(s, 8, 6);
  head.scale(1.25, 0.85, 0.5);
  head.rotateZ(-0.35);
  const stem = new IcosahedronGeometry(1, 0);
  stem.scale(s * 0.16, s * 2.2, s * 0.16);
  stem.translate(s * 1.05, s * 2.1, 0);
  const flag = new SphereGeometry(s * 0.6, 6, 4);
  flag.scale(0.5, 1.2, 0.3);
  flag.rotateZ(0.6);
  flag.translate(s * 1.45, s * 3.6, 0);
  const g = mergeGeometries([head.toNonIndexed(), stem.toNonIndexed(), flag.toNonIndexed()])!;
  for (const x of [head, stem, flag]) x.dispose();
  return g;
}

/** A flower: five petals round a heart, facing up. */
function flowerGeometry(s: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const p = new SphereGeometry(s, 6, 4);
    p.scale(1, 0.35, 0.6);
    p.translate(s * 1.1, 0, 0);
    p.rotateY((i / 5) * Math.PI * 2);
    parts.push(p.toNonIndexed());
    p.dispose();
  }
  const heart = new SphereGeometry(s * 0.55, 6, 4);
  heart.translate(0, s * 0.2, 0);
  parts.push(heart.toNonIndexed());
  heart.dispose();
  const g = mergeGeometries(parts)!;
  for (const x of parts) x.dispose();
  return g;
}

/** The things a decorated ring carries, or null for a plain band. */
export function ringDecor(
  style: string,
  inner: number,
  outer: number,
  color: string,
  seed: number,
): RingDecor | null {
  if (!DECORATED_RING_STYLES.includes(style)) return null;
  const rng = makeRng(seed);
  const mid = (inner + outer) / 2;
  const width = outer - inner;
  const R = mid / 1.7; // about the planet's radius, for sizes
  let geo: BufferGeometry;
  let mat: MeshStandardMaterial;
  let count: number;
  if (style === 'bulbs') {
    count = Math.round(Math.min(96, Math.max(32, mid * 40)));
    geo = new SphereGeometry(R * 0.022, 8, 6);
    mat = glowMaterial(color, 0.6, 3);
  } else if (style === 'notes') {
    count = 24;
    geo = noteGeometry(R * 0.055);
    // Lifted towards white, so dark ink still reads against a night sky.
    mat = new MeshStandardMaterial({
      color: new Color(color).lerp(new Color('#ffffff'), 0.55),
      roughness: 0.4,
    });
    mat.emissive.copy(mat.color);
    mat.emissiveIntensity = 0.15;
  } else if (style === 'crystal') {
    count = 64;
    geo = new OctahedronGeometry(R * 0.03, 0);
    geo.scale(0.6, 1.6, 0.6);
    mat = new MeshStandardMaterial({
      color,
      roughness: 0.1,
      metalness: 0.35,
      emissive: color,
      flatShading: true,
    });
    mat.emissiveIntensity = 0.25;
    mat.userData.nightGlow = { day: 0.25, night: 0.9 };
  } else {
    count = 40;
    geo = flowerGeometry(R * 0.028);
    mat = new MeshStandardMaterial({ color, roughness: 0.8 });
  }
  mat.name = `ring-${style}`;
  const mesh = new InstancedMesh(geo, mat, count);
  mesh.name = `ring-${style}`;
  const base: { a: number; r: number; y: number; turn: number; tilt: number; phase: number; s: number }[] =
    [];
  for (let i = 0; i < count; i++) {
    const even = (i / count) * Math.PI * 2;
    base.push({
      a: style === 'bulbs' ? even : even + rng.float(-0.06, 0.06),
      r:
        style === 'bulbs'
          ? mid
          : mid +
            (style === 'notes' ? rng.pick([-0.3, -0.15, 0, 0.15, 0.3]) : rng.float(-0.35, 0.35)) * width,
      y: style === 'bulbs' ? -R * 0.012 : style === 'notes' ? 0 : rng.float(-0.01, 0.01),
      turn: rng.float(0, Math.PI * 2),
      tilt: rng.float(-0.4, 0.4),
      phase: rng.float(0, Math.PI * 2),
      s: style === 'bulbs' ? 1 : rng.float(0.75, 1.25),
    });
  }
  const m = new Matrix4();
  const q = new Quaternion();
  const p = new Vector3();
  const sc = new Vector3();
  const up = new Vector3(0, 1, 0);
  const side = new Vector3(1, 0, 0);
  const place = (clock: number) => {
    base.forEach((b, i) => {
      const bob = style === 'notes' ? Math.sin(clock * 2 + b.phase) * R * 0.025 : 0;
      p.set(Math.cos(b.a) * b.r, b.y + bob, Math.sin(b.a) * b.r);
      if (style === 'notes') {
        // Upright notes facing outwards from the planet, swaying a little.
        q.setFromAxisAngle(up, -b.a + Math.PI / 2)
          .multiply(new Quaternion().setFromAxisAngle(side, 0))
          .multiply(
            new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.sin(clock * 1.5 + b.phase) * 0.15),
          );
      } else q.setFromAxisAngle(up, b.turn).multiply(new Quaternion().setFromAxisAngle(side, b.tilt));
      mesh.setMatrixAt(i, m.compose(p, q, sc.setScalar(b.s)));
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  place(0);
  mesh.computeBoundingSphere();
  const per = (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3;
  const animated = style === 'notes';
  return {
    object: mesh,
    triangles: per * count,
    animated,
    update(clock) {
      if (animated) place(clock);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      mesh.removeFromParent();
    },
  };
}
