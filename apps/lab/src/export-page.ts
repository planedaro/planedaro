/**
 * Planedaro Lab, K8: save and share. Pick a golden planet; see its birth card; save it as a
 * planet PNG, card PNG, card SVG, GLB model or .planet.json. Every file carries the planet's
 * share code, so each one opens the planet again (`readPlanet`).
 *
 * `?webgl` forces the WebGL 2 backend. Tests call `window.exportAll(i)` and `window.cardPicture(...)`.
 */
import {
  birth,
  encodePlanet,
  planetFileNames,
  readPlanet,
  toPlanetJson,
  validatePlanet,
  type PlanetRecipe,
} from '@planedaro/kit/core';
import { birthCardSvg, CARD_SIZES, CARD_THEMES, type CardFormat, type CardSky } from '@planedaro/kit/card';
import { CARD_FONT_FACES } from '@planedaro/kit/card-font';
import { toGlb } from '@planedaro/kit/export';
import { en, tr } from '@planedaro/kit/locales';
import { createPainter, makeMaterial } from '@planedaro/kit/materials';
import { buildPlanet, paintedMaterials, type BuiltPlanet } from '@planedaro/kit/planet';
import {
  cardPng,
  createRenderer,
  downloadBytes,
  planetPng,
  pngDataUrl,
  type SharedRenderer,
} from '@planedaro/kit/view';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import golden from '../../../fixtures/golden-planets.json';

const $ = (id: string): HTMLElement => document.getElementById(id)!;
const sel = (id: string) => $(id) as HTMLSelectElement;
const params = new URLSearchParams(location.search);
const planets = golden.planets as unknown as PlanetRecipe[];
const b64 = (bytes: Uint8Array) => pngDataUrl(bytes).slice('data:image/png;base64,'.length);

/** Fixed birth time for the lab and the tests: a card must not change with the clock. */
const BORN = new Date(2026, 11, 13, 9, 41);

declare global {
  interface Window {
    exportAll(i: number): Promise<{
      name: string;
      code: string;
      files: Record<string, { bytes: string; source: string | null; same: boolean }>;
      glbStats: unknown;
    }>;
    /** A card as PNG (fonts embedded, no planet picture: the drawn disc), for screenshot tests. */
    cardPicture(i: number, format: CardFormat, sky: string, lang: 'tr' | 'en'): Promise<string>;
    /** Opens a GLB with three.js's own GLTFLoader (an independent reader) and counts what it finds. */
    loadGlb(b64: string): Promise<{
      meshes: number;
      triangles: number;
      animations: string[];
      textures: number;
      extras: unknown;
    }>;
    /** SHA-256 (16 hex) of the GLB of golden planet 3 with 64 px textures: must equal Node's (test/glb.test.ts). */
    glbFingerprint(): Promise<string>;
    /** A planet PNG (square, standard view) for screenshot tests. */
    planetPicture(i: number, size: number, transparent: boolean): Promise<string>;
  }
}

function fill(id: string, list: readonly string[]): void {
  sel(id).replaceChildren(
    ...list.map((v) => {
      const o = document.createElement('option');
      o.textContent = v;
      return o;
    }),
  );
}

async function main() {
  const renderer: SharedRenderer = await createRenderer({ forceWebGL: params.has('webgl') });
  const painter = createPainter(
    Array.from(
      { length: Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) },
      () => new Worker(new URL('./paint.k2.worker.ts', import.meta.url), { type: 'module' }),
    ),
  );
  const materials = paintedMaterials(painter);
  // Same recipe, same small textures and same code as the Node test (glbFingerprint).
  const smallMaterials = async (req: Parameters<typeof materials>[0]) =>
    makeMaterial(await painter.paint({ ...req.paint, width: 64, height: req.object ? 64 : 32 }), {
      wrapX: true,
      repeat: req.repeat,
    });
  let current: { i: number; recipe: PlanetRecipe; built: BuiltPlanet } | null = null;

  const load = async (i: number) => {
    if (current?.i === i) return current;
    const recipe = birth(planets[i]!, BORN);
    const built = await buildPlanet(recipe, { materials });
    current?.built.dispose();
    current = { i, recipe, built };
    return current;
  };

  const locale = () => (sel('lang').value === 'en' ? en : tr);
  const show = async () => {
    const c = await load(sel('pick').selectedIndex);
    const shot = await planetPng(c.built, { recipe: c.recipe, size: 768, transparent: true, renderer });
    ($('shot') as HTMLImageElement).src = pngDataUrl(shot);
    const svg = birthCardSvg(c.recipe, {
      locale: locale(),
      format: sel('format').value as CardFormat,
      sky: sel('sky').value as CardSky,
      image: pngDataUrl(shot),
      animate: true,
    });
    // Parsed as an SVG document, never as HTML (the lab follows the kit's own no-innerHTML rule).
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    $('card').replaceChildren(document.importNode(doc.documentElement, true));
  };

  window.exportAll = async (i) => {
    const c = await load(i);
    const code = (await encodePlanet(c.recipe)).code;
    const names = planetFileNames(c.recipe);
    const png = await planetPng(c.built, { recipe: c.recipe, size: 512, renderer });
    const card = await cardPng(c.recipe, {
      locale: tr,
      embedFonts: CARD_FONT_FACES,
      image: pngDataUrl(await planetPng(c.built, { size: 512, transparent: true, renderer })),
    });
    const glb = toGlb(c.built.object, { code, name: c.recipe.name });
    const json = new TextEncoder().encode(toPlanetJson(c.recipe));
    const files: Record<string, { bytes: string; source: string | null; same: boolean }> = {};
    // A file gives back the validated recipe: same values, compared with sorted keys (key order
    // inside free-form objects such as params follows the input and means nothing).
    const sorted = (v: unknown): unknown =>
      Array.isArray(v)
        ? v.map(sorted)
        : v && typeof v === 'object'
          ? Object.fromEntries(
              Object.entries(v as Record<string, unknown>)
                .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
                .map(([k, x]) => [k, sorted(x)]),
            )
          : v;
    const want = JSON.stringify(sorted(validatePlanet(c.recipe).recipe));
    for (const [key, bytes] of [
      [names.png, png],
      [names.card, card],
      [names.glb, glb.bytes],
      [names.json, json],
    ] as const) {
      const back = await readPlanet(bytes);
      files[key] = {
        bytes: b64(bytes),
        source: back?.source ?? null,
        same: JSON.stringify(sorted(back?.recipe)) === want,
      };
    }
    return { name: c.recipe.name, code, files, glbStats: glb.stats };
  };

  window.cardPicture = async (i, format, sky, lang) => {
    const recipe = birth(planets[i]!, BORN);
    const bytes = await cardPng(recipe, {
      locale: lang === 'en' ? en : tr,
      format,
      sky: sky as CardSky,
      embedFonts: CARD_FONT_FACES,
    });
    return pngDataUrl(bytes);
  };

  window.loadGlb = async (data) => {
    const bin = Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0));
    const gltf = await new GLTFLoader().parseAsync(bin.buffer, '');
    let meshes = 0;
    let triangles = 0;
    const textures = new Set<unknown>();
    gltf.scene.traverse((o) => {
      const m = o as unknown as {
        isMesh?: boolean;
        geometry: { index: { count: number } | null; getAttribute(n: string): { count: number } };
        material: Record<string, unknown>;
      };
      if (!m.isMesh) return;
      meshes++;
      triangles +=
        (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3;
      for (const k of ['map', 'normalMap', 'roughnessMap', 'emissiveMap'])
        if (m.material[k]) textures.add(m.material[k]);
    });
    return {
      meshes,
      triangles,
      animations: gltf.animations.map((a) => a.name),
      textures: textures.size,
      extras: (gltf.asset as { extras?: unknown }).extras ?? null,
    };
  };

  window.glbFingerprint = async () => {
    // Same recipe, same small textures and same code as the Node test: the bytes must match.
    const built = await buildPlanet(planets[2]!, { materials: smallMaterials });
    const bytes = toGlb(built.object, { code: 'p2.test' }).bytes;
    built.dispose();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
    return Array.from(digest.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
  };

  window.planetPicture = async (i, size, transparent) => {
    const c = await load(i);
    return pngDataUrl(await planetPng(c.built, { recipe: c.recipe, size, transparent, renderer }));
  };

  fill(
    'pick',
    planets.map((p, i) => `${i + 1} · ${p.name}`),
  );
  fill('format', Object.keys(CARD_SIZES));
  fill('sky', Object.keys(CARD_THEMES));
  for (const id of ['pick', 'format', 'sky', 'lang']) $(id).addEventListener('change', () => void show());
  const save = async (kind: 'png' | 'cardpng' | 'cardsvg' | 'glb' | 'json') => {
    const c = await load(sel('pick').selectedIndex);
    const names = planetFileNames(c.recipe);
    if (kind === 'png')
      downloadBytes(await planetPng(c.built, { recipe: c.recipe, renderer }), names.png, 'image/png');
    else if (kind === 'cardpng') {
      const image = pngDataUrl(await planetPng(c.built, { size: 768, transparent: true, renderer }));
      const bytes = await cardPng(c.recipe, {
        locale: locale(),
        format: sel('format').value as CardFormat,
        sky: sel('sky').value as CardSky,
        embedFonts: CARD_FONT_FACES,
        image,
      });
      downloadBytes(bytes, names.card, 'image/png');
    } else if (kind === 'cardsvg') {
      const image = pngDataUrl(await planetPng(c.built, { size: 768, transparent: true, renderer }));
      const svg = birthCardSvg(c.recipe, {
        locale: locale(),
        format: sel('format').value as CardFormat,
        sky: sel('sky').value as CardSky,
        image,
        embedFonts: CARD_FONT_FACES,
      });
      downloadBytes(new TextEncoder().encode(svg), names.svg, 'image/svg+xml');
    } else if (kind === 'glb') {
      const code = (await encodePlanet(c.recipe)).code;
      downloadBytes(
        toGlb(c.built.object, { code, name: c.recipe.name }).bytes,
        names.glb,
        'model/gltf-binary',
      );
    } else downloadBytes(new TextEncoder().encode(toPlanetJson(c.recipe)), names.json, 'application/json');
  };
  for (const k of ['png', 'cardpng', 'cardsvg', 'glb', 'json'] as const)
    $(k).addEventListener('click', () => void save(k));
  sel('pick').selectedIndex = Number(params.get('i')) || 0;
  await show();
  $('status').dataset.state = 'ready';
  $('status').textContent = 'ready';
}

main().catch((err) => {
  console.error(err);
  $('status').dataset.state = 'error';
  $('status').textContent = String(err).slice(0, 120);
});
