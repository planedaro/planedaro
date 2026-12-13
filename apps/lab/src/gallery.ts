/**
 * Planedaro Lab, K6d: every topic in every style, side by side. Each cell is the planet the
 * mixer makes for that topic and style (the topic's first palette and time of day, a climate
 * that changes along the row), drawn with the same camera and light as the golden planets and
 * shown as a picture. Click a picture to see it large.
 *
 * Planets are drawn one at a time on one hidden canvas, so the page stays light. "draw all"
 * fills the whole grid (slow without a GPU); a click on an empty cell draws only that one.
 * `?webgl` forces WebGL 2. Tests and scripts call `window.galleryCell(topic, style)`.
 */
import * as THREE from 'three/webgpu';
import { CLIMATES, type PlanetRecipe } from '@planedaro/kit/core';
import { en } from '@planedaro/kit/locales';
import { createPainter } from '@planedaro/kit/materials';
import { studioEnvironment } from '@planedaro/kit/craft';
import {
  PALETTES,
  availableStyles,
  availableTopics,
  examplePlanet,
  mixPlanet,
  topicRule,
} from '@planedaro/kit/mixer';
import { buildPlanet, moodLight, paintedMaterials, type BuiltPlanet } from '@planedaro/kit/planet';

const $ = (id: string): HTMLElement => document.getElementById(id)!;
const params = new URLSearchParams(location.search);

declare global {
  interface Window {
    galleryCell(topic: string, style: string): Promise<{ calls: number; triangles: number; image: string }>;
    galleryRecipe(topic: string, style: string): PlanetRecipe;
  }
}

/** The recipe of one cell: same seed for the whole grid, so a row compares like with like. */
function recipeFor(topic: string, style: string, seed: number): PlanetRecipe {
  const rule = topicRule(topic);
  const air = rule.atmosphere;
  const col = availableStyles().indexOf(style);
  const pal = air?.palettes[0] ?? PALETTES[0]!;
  const base = examplePlanet();
  return mixPlanet({
    seed,
    name: `${en.names.topics[topic] ?? topic}`,
    mix: {
      ...base.mix,
      topic,
      style,
      climate: CLIMATES[(col + availableTopics().indexOf(topic)) % CLIMATES.length]!,
      mood: air?.moods[0] ?? base.mix.mood,
    },
    palette: { main: pal.main, accent: pal.accent, extra: [] },
  }).recipe;
}

async function main() {
  const canvas = $('stage') as HTMLCanvasElement;
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL: params.has('webgl') });
  renderer.setPixelRatio(1);
  renderer.setSize(640, 640, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  await renderer.init();

  const painter = createPainter(
    Array.from(
      { length: Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) },
      () => new Worker(new URL('./paint.k2.worker.ts', import.meta.url), { type: 'module' }),
    ),
  );
  const materials = paintedMaterials(painter);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0c1020');
  scene.environment = studioEnvironment();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
  // `?zoom` looks closely at the front town (the hero and its plaza) instead of the whole planet.
  if (params.has('zoom')) {
    camera.position.set(0.05, 1.25, 1.75);
    camera.lookAt(0, 0.66, 0.55);
  } else {
    camera.position.set(0.4, 1.55, 4.2);
    camera.lookAt(0, 0.22, 0);
  }
  const hemi = new THREE.HemisphereLight('#c9d6ff', '#2a1f18', 0.6);
  const key = new THREE.DirectionalLight('#fff0dc', 2.6);
  key.position.set(3, 4, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = key.shadow.camera.bottom = -1.4;
  key.shadow.camera.right = key.shadow.camera.top = 1.4;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.01;
  const rim = new THREE.DirectionalLight('#8fb0ff', 1.2);
  rim.position.set(-4, 1, -3);
  scene.add(hemi, key, rim);

  let planet: BuiltPlanet | null = null;
  const seed = () => Number((($('seed') as HTMLInputElement).value as string) || 2026) >>> 0;

  /** Draws one planet and returns its picture. Calls are queued, one planet at a time. */
  let queue = Promise.resolve();
  const draw = (r: PlanetRecipe) => {
    const job = queue.then(async () => {
      const built = await buildPlanet(r, { materials });
      planet?.dispose();
      if (planet) scene.remove(planet.object);
      planet = built;
      let triangles = 0;
      planet.object.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const g = mesh.geometry;
        const count = (o as THREE.InstancedMesh).isInstancedMesh ? (o as THREE.InstancedMesh).count : 1;
        triangles += ((g.index ? g.index.count : g.getAttribute('position').count) / 3) * count;
        if (o.userData.noExport) return;
        o.castShadow = !(o as THREE.InstancedMesh).isInstancedMesh;
        o.receiveShadow = true;
      });
      scene.add(planet.object);
      const m = moodLight(r.mix.mood);
      key.color.set(m.key);
      key.intensity = m.keyIntensity;
      hemi.color.set(m.hemiSky);
      hemi.groundColor.set(m.hemiGround);
      hemi.intensity = m.hemiIntensity;
      rim.color.set(m.rim);
      rim.intensity = m.rimIntensity;
      (scene.background as THREE.Color).set(m.background);
      scene.environmentIntensity = m.env;
      planet.setNight(m.night);
      planet.update(0, camera, false);
      await renderer.compileAsync(scene, camera);
      await renderer.renderAsync(scene, camera);
      return { calls: renderer.info.render.drawCalls, triangles, image: canvas.toDataURL('image/png') };
    });
    queue = job.then(
      () => undefined,
      () => undefined,
    );
    return job;
  };

  window.galleryRecipe = (topic, style) => recipeFor(topic, style, seed());
  window.galleryCell = (topic, style) => draw(recipeFor(topic, style, seed()));

  // --- the grid
  const topics = availableTopics();
  const styles = availableStyles();
  const grid = $('grid');
  const head = document.createElement('tr');
  head.append(document.createElement('th'));
  for (const s of styles) {
    const th = document.createElement('th');
    th.textContent = en.names.styles[s] ?? s;
    head.append(th);
  }
  grid.append(head);
  const cells = new Map<string, HTMLButtonElement>();
  const big = $('big') as HTMLDialogElement;
  for (const t of topics) {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.textContent = en.names.topics[t] ?? t;
    tr.append(th);
    for (const s of styles) {
      const td = document.createElement('td');
      const b = document.createElement('button');
      b.type = 'button';
      b.title = `${t} · ${s}`;
      b.addEventListener('click', async () => {
        const img = b.querySelector('img');
        if (img) {
          (big.querySelector('img') as HTMLImageElement).src = img.src;
          $('bigLabel').textContent = b.title;
          big.showModal();
        } else await fill(t, s);
      });
      td.append(b);
      tr.append(td);
      cells.set(`${t}|${s}`, b);
    }
    grid.append(tr);
  }
  big.addEventListener('click', () => big.close());

  const fill = async (t: string, s: string) => {
    $('status').dataset.state = 'loading';
    $('status').textContent = `drawing ${t} · ${s}…`;
    const r = await window.galleryCell(t, s);
    const b = cells.get(`${t}|${s}`)!;
    b.replaceChildren(Object.assign(document.createElement('img'), { src: r.image, alt: b.title }));
    b.title = `${t} · ${s} · ${r.calls} draw calls · ${r.triangles} triangles`;
    $('status').dataset.state = 'ready';
    $('status').textContent = 'ready';
  };

  let stop = false;
  $('stop').addEventListener('click', () => (stop = true));
  $('all').addEventListener('click', async () => {
    stop = false;
    for (const t of topics)
      for (const s of styles) {
        if (stop) return;
        if (!cells.get(`${t}|${s}`)!.querySelector('img')) await fill(t, s);
      }
  });
  $('seed').addEventListener('change', () => {
    for (const b of cells.values()) b.replaceChildren();
  });
  $('status').dataset.state = 'ready';
  $('status').textContent = 'ready';
}

main().catch((err) => {
  console.error(err);
  $('status').dataset.state = 'error';
  $('status').textContent = String(err).slice(0, 120);
});
