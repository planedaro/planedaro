/**
 * Planedaro Lab, K6a: the golden planets, one at a time, with a fixed camera and light, for the
 * screenshot tests (e2e/visual.spec.ts). Same scene as the mixer page, but nothing moves and
 * the canvas is always 640 × 640 at pixel ratio 1, so a picture only changes when the kit does.
 *
 * `?i=3` opens a planet; `?webgl` forces the WebGL 2 backend; `?set=styles` shows the K6b style
 * planets (fixtures/style-planets.json, one per style) instead, `?set=topics` the K6d topic planets
 * (fixtures/topic-planets.json), `?set=paths` the K12c planets with roads and rivers
 * (fixtures/path-planets.json), `?set=wear` the K14a planets wearing accessories
 * (fixtures/wear-planets.json), `?set=glow` the K14b planets with hand-picked ring styles, a glow
 * colour and polar lights (fixtures/glow-planets.json), `?set=cute` the K17 planets of the cute
 * and toy pack (fixtures/cute-planets.json; the pack is loaded for this set only),
 * `?set=land` the 0.4 planets with real land and other forms (fixtures/land-planets.json). Tests call
 * `window.showGolden(i)`.
 */
import * as THREE from 'three/webgpu';
import type { PlanetRecipe } from '@planedaro/kit/core';
import { createPainter } from '@planedaro/kit/materials';
import { studioEnvironment } from '@planedaro/kit/craft';
import {
  REACH_BASE,
  buildPlanet,
  moodLight,
  paintedMaterials,
  registerPack,
  type BuiltPlanet,
} from '@planedaro/kit/planet';
import { HULL_RADIUS } from '@planedaro/kit/mixer';
import golden from '../../../fixtures/golden-planets.json';
import styles from '../../../fixtures/style-planets.json';
import topics from '../../../fixtures/topic-planets.json';
import paths from '../../../fixtures/path-planets.json';
import wear from '../../../fixtures/wear-planets.json';
import glow from '../../../fixtures/glow-planets.json';
import land from '../../../fixtures/land-planets.json';
import cute from '../../../fixtures/cute-planets.json';

const $ = (id: string): HTMLElement => document.getElementById(id)!;
const params = new URLSearchParams(location.search);
const set = params.get('set');
const planets = (set === 'styles'
  ? styles.planets
  : set === 'topics'
    ? topics.planets
    : set === 'paths'
      ? paths.planets
      : set === 'wear'
        ? wear.planets
        : set === 'glow'
          ? glow.planets
          : set === 'cute'
            ? cute.planets
            : set === 'land'
              ? land.planets
              : golden.planets) as unknown as PlanetRecipe[];

declare global {
  interface Window {
    showGolden(i: number): Promise<{ name: string; calls: number; triangles: number; image: string }>;
    goldenCount: number;
  }
}

async function main() {
  if (set === 'cute') registerPack((await import('@planedaro/kit/packs/cute')).default);
  const canvas = $('stage') as HTMLCanvasElement;
  const forceWebGL = params.has('webgl');
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL });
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
  camera.position.set(0.4, 1.55, 4.2);
  camera.lookAt(0, 0.22, 0);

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
  let current = 0;

  window.goldenCount = planets.length;
  window.showGolden = async (i: number) => {
    const r = planets[((i % planets.length) + planets.length) % planets.length]!;
    $('status').dataset.state = 'loading';
    $('status').textContent = 'building…';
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
    if (set === 'wear' || set === 'glow' || set === 'cute' || set === 'land') {
      // K14a: a tall hat reaches above the planet; step back as the stage does (view/stage.ts),
      // so the whole accessory is in the picture. The other sets keep their fixed camera.
      const z = 1 / Math.max(1, planet.reach / (REACH_BASE * HULL_RADIUS));
      camera.position
        .set(0.4 / z, 1.55 / z, 4.2 / z)
        .add(new THREE.Vector3(0, 0.22, 0).multiplyScalar(1 - 1 / z));
      camera.lookAt(0, 0.22, 0);
    }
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
    // Time stands still: one update at t = 0, then a single frame.
    planet.update(0, camera, false);
    await renderer.compileAsync(scene, camera);
    await renderer.renderAsync(scene, camera);
    const calls = renderer.info.render.drawCalls;
    // The picture for the screenshot tests, read from the canvas right after the frame is drawn
    // (same task, so the drawing buffer is still there). It does not wait for the browser to
    // show the frame, which headless Chromium on CI may not do while nothing changes.
    const image = canvas.toDataURL('image/png');
    $('calls').textContent = String(calls);
    $('label').textContent = `${current + 1}/${planets.length} · ${r.name}`;
    $('status').dataset.state = 'ready';
    $('status').textContent = 'ready';
    return { name: r.name, calls, triangles, image };
  };

  const go = (d: number) => {
    current = (current + d + planets.length) % planets.length;
    void window.showGolden(current);
  };
  $('prev').addEventListener('click', () => go(-1));
  $('next').addEventListener('click', () => go(1));
  current = Number(params.get('i')) || 0;
  await window.showGolden(current);
}

main().catch((err) => {
  console.error(err);
  $('status').dataset.state = 'error';
  $('status').textContent = String(err).slice(0, 120);
});
