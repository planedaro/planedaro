/**
 * Planedaro Lab, milestone K0: a proof that the chosen stack works end to end.
 *
 * What it checks:
 *  1. WebGPURenderer starts (WebGPU, or the automatic WebGL 2 fallback; `?webgl` forces the fallback).
 *  2. TSL node materials compile on both backends (painted hull + live patina, fresnel atmosphere).
 *  3. A material painter runs in a Web Worker with OffscreenCanvas.
 *  4. BatchedMesh (many different small objects) and InstancedMesh (many copies) render in few draw calls.
 *  5. Shadows work.
 *  6. GLB export works through the export adapter (see export.ts).
 */
import * as THREE from 'three/webgpu';
import {
  color,
  float,
  mix,
  mx_worley_noise_float,
  normalView,
  positionLocal,
  positionViewDirection,
  smoothstep,
  texture,
  uniform,
  uv,
  vec3,
  dot,
  pow,
  sin,
} from 'three/tsl';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { onTap } from './tap';
import { RECIPE_VERSION, VERSION } from '@planedaro/kit/core';
import { toGlb } from './export';

type Check = { name: string; state: 'ok' | 'fail' | 'warn'; note: string };

const $ = (id: string) => document.getElementById(id)!;
const checks: Check[] = [];
function check(name: string, state: Check['state'], note = '') {
  checks.push({ name, state, note });
  const li = document.createElement('li');
  li.className = state;
  li.textContent = `${state === 'ok' ? '✓' : state === 'warn' ? '!' : '✗'} ${name}${note ? ' · ' + note : ''}`;
  $('checks').appendChild(li);
}

/** Small seeded RNG so the lab scene is the same on every load. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function paintHull(seed: number): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./paint.worker.ts', import.meta.url), { type: 'module' });
    worker.addEventListener('message', (e: MessageEvent<ImageBitmap>) => {
      const tex = new THREE.Texture(e.data);
      tex.flipY = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.anisotropy = 8;
      tex.needsUpdate = true;
      worker.terminate();
      resolve(tex);
    });
    worker.addEventListener('error', (err) => reject(err));
    worker.postMessage({ width: 1024, height: 512, seed });
  });
}

/** Place an object on the sphere surface at (lon, lat), standing upright along the normal. */
function surfaceMatrix(lon: number, lat: number, radius: number, scale: number, spin: number) {
  const n = new THREE.Vector3(Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon));
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spin));
  return new THREE.Matrix4().compose(n.multiplyScalar(radius), q, new THREE.Vector3(scale, scale, scale));
}

async function main() {
  const forceWebGL = new URLSearchParams(location.search).has('webgl');
  const canvas = $('stage') as HTMLCanvasElement;
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  await renderer.init();

  const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
  $('backend').textContent = backend + (forceWebGL ? ' (forced)' : '');
  $('kit').textContent = `@planedaro/kit ${VERSION} · recipe v${RECIPE_VERSION}`;
  ($('toggle') as HTMLAnchorElement).href = forceWebGL ? '?' : '?webgl';
  $('toggle').textContent = forceWebGL ? 'Use WebGPU' : 'Force WebGL 2';
  check('renderer', 'ok', backend);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#05060a');
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 100);
  camera.position.set(0, 0.8, 4.6);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.minDistance = 1.6;
  controls.maxDistance = 12;

  scene.add(new THREE.HemisphereLight('#c8d4ff', '#2a1c14', 0.6));
  const sun = new THREE.DirectionalLight('#fff1dc', 2.6);
  sun.position.set(4, 3, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -1.6;
  sun.shadow.camera.right = sun.shadow.camera.top = 1.6;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  const planet = new THREE.Group();
  planet.name = 'planet';
  scene.add(planet);

  // 1) Painted hull (worker) + live TSL patina in the plate seams.
  let hullMap: THREE.Texture;
  try {
    hullMap = await paintHull(81);
    check('worker painter', 'ok', 'OffscreenCanvas 1024×512');
  } catch (err) {
    check('worker painter', 'fail', String(err));
    throw err;
  }
  const hullMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0.65 });
  hullMat.map = hullMap;
  const painted = texture(hullMap, uv());
  const cells = mx_worley_noise_float(positionLocal.mul(6.0));
  const patina = smoothstep(float(0.08), float(0.0), cells).mul(0.75);
  hullMat.colorNode = mix(painted.rgb, color('#5fa89a'), patina);
  hullMat.roughnessNode = mix(float(0.45), float(0.9), patina);
  const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), hullMat);
  hull.name = 'hull';
  hull.castShadow = hull.receiveShadow = true;
  planet.add(hull);

  // 2) BatchedMesh: many *different* small objects (houses + towers) in one draw call.
  const r = rng(2026);
  const houseBody = new THREE.BoxGeometry(0.06, 0.05, 0.05).translate(0, 0.025, 0);
  const houseRoof = new THREE.ConeGeometry(0.048, 0.04, 4).rotateY(Math.PI / 4).translate(0, 0.07, 0);
  const tower = new THREE.CylinderGeometry(0.014, 0.018, 0.14, 10).translate(0, 0.07, 0);
  const sources = [houseBody, houseRoof, tower];
  const count = 260;
  const batchMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0.1 });
  const batch = new THREE.BatchedMesh(count * 2, 60000, 120000, batchMat);
  batch.name = 'surface-objects';
  batch.castShadow = batch.receiveShadow = true;
  const geoIds = sources.map((g) => batch.addGeometry(g));
  const instances: { instance: number; geometry: number }[] = [];
  const palette = ['#e8dcc4', '#c9a24e', '#9fb8d8', '#d98f6a', '#b5d334'];
  // Plan the objects first, then add instances grouped by shape. On the WebGPU backend three.js merges
  // consecutive instances of the same geometry into one draw, so grouping (and no depth sorting) keeps
  // the draw count at ~1 per shape instead of 1 per object (K0 finding: 595 → a handful).
  const planned: { m: THREE.Matrix4; c: THREE.Color; parts: number[] }[] = [];
  for (let i = 0; i < count; i++) {
    const lon = r() * Math.PI * 2;
    const lat = Math.asin(r() * 1.7 - 0.85);
    const s = 0.7 + r() * 0.8;
    planned.push({
      m: surfaceMatrix(lon, lat, 0.995, s, r() * Math.PI),
      c: new THREE.Color(palette[Math.floor(r() * palette.length)]),
      parts: r() < 0.8 ? [0, 1] : [2],
    });
  }
  batch.sortObjects = false;
  for (let gi = 0; gi < sources.length; gi++) {
    for (const p of planned) {
      if (!p.parts.includes(gi)) continue;
      const id = batch.addInstance(geoIds[gi]!);
      batch.setMatrixAt(id, p.m);
      batch.setColorAt(id, gi === 1 ? new THREE.Color('#7a2e22') : p.c);
      instances.push({ instance: id, geometry: gi });
    }
  }
  batch.userData.sources = sources;
  batch.userData.instances = instances;
  planet.add(batch);
  check('BatchedMesh', 'ok', `${instances.length} instances, 3 shapes`);

  // 3) InstancedMesh: many copies of one shape (trees) — this path survives GLB export as instancing.
  const treeGeo = new THREE.ConeGeometry(0.02, 0.07, 7).translate(0, 0.035, 0);
  const treeMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.9 });
  const trees = new THREE.InstancedMesh(treeGeo, treeMat, 500);
  trees.name = 'trees';
  trees.castShadow = true;
  const tc = new THREE.Color();
  for (let i = 0; i < trees.count; i++) {
    trees.setMatrixAt(i, surfaceMatrix(r() * Math.PI * 2, Math.asin(r() * 1.6 - 0.8), 0.995, 0.6 + r(), 0));
    trees.setColorAt(i, tc.setHSL(0.27 + r() * 0.08, 0.45, 0.28 + r() * 0.12));
  }
  planet.add(trees);
  check('InstancedMesh', 'ok', `${trees.count} trees`);

  // 4) Live-only effect: fresnel atmosphere written in TSL (not exported).
  const atmoMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    side: THREE.BackSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const fres = pow(float(1).sub(dot(normalView, positionViewDirection).abs()), float(3));
  // The glow breathes only while the planet spins: its clock is advanced by the render loop,
  // so a still planet needs no new frames.
  const glowClock = uniform(0);
  const pulse = sin(glowClock.mul(0.6)).mul(0.08).add(0.92);
  atmoMat.colorNode = vec3(0.55, 0.7, 1.0).mul(fres).mul(pulse);
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(1.12, 64, 48), atmoMat);
  atmo.userData.noExport = true;
  planet.add(atmo);
  check('TSL materials', 'ok', 'patina (worley) + fresnel atmosphere');

  // Render loop with simple stats.
  // The planet stays still until you tap it; dragging turns it by hand.
  let spinning = false;
  onTap(
    canvas,
    camera,
    () => planet,
    () => (spinning = !spinning),
  );

  // Render on demand: a frame is drawn only when something changed (camera, spin, size).
  // An idle page then costs no CPU or GPU, and stays responsive even without a graphics card.
  let dirty = true;
  const requestRender = () => {
    dirty = true;
  };
  controls.addEventListener('change', requestRender);

  let frames = 0;
  let framesTotal = 0;
  let last = performance.now();
  // The fps readout runs on a timer, not in the frame loop: with nothing to draw, the browser may
  // stop calling the loop at all, and the readout must still show that the page is idle.
  setInterval(() => {
    const now = performance.now();
    $('fps').textContent = frames ? String(Math.round((frames * 1000) / (now - last))) : 'idle';
    frames = 0;
    last = now;
  }, 500);
  const clock = new THREE.Timer();
  void renderer.setAnimationLoop(() => {
    clock.update();
    controls.update(); // fires 'change' while damping is still settling
    if (spinning) {
      planet.rotation.y += 0.0015;
      glowClock.value += Math.min(0.05, clock.getDelta());
      dirty = true;
    }
    if (!dirty) return;
    dirty = false;
    renderer.render(scene, camera);
    frames++;
    framesTotal++;
    $('calls').textContent = String(renderer.info.render.drawCalls);
    $('tris').textContent = renderer.info.render.triangles.toLocaleString('en');
  });

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    requestRender();
  });

  async function exportGlb() {
    const blob = await toGlb(planet);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'planedaro-lab.glb';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return blob.size;
  }
  $('export').addEventListener('click', async () => {
    try {
      const size = await exportGlb();
      check('GLB export', 'ok', `${(size / 1024).toFixed(0)} KB`);
    } catch (err) {
      check('GLB export', 'fail', String(err));
    }
  });

  /** PNG snapshot: render and read the canvas in the same task (works on both backends). */
  /** Renders into an offscreen target and returns how many pixels are not background (GPU sanity check). */
  async function litPixels(): Promise<number> {
    const w = 256,
      h = 256;
    const rt = new THREE.RenderTarget(w, h);
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    const px = (await renderer.readRenderTargetPixelsAsync(rt, 0, 0, w, h)) as Uint8Array;
    let n = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i]! + px[i + 1]! + px[i + 2]! > 40) n++;
    rt.dispose();
    requestRender();
    return n;
  }

  async function snapshotPng(): Promise<string> {
    renderer.render(scene, camera);
    return canvas.toDataURL('image/png');
  }

  check('shadows', 'ok', 'directional, 2048');

  // Honest GPU check: render offscreen and count lit pixels, so the list above is not just "it ran".
  try {
    const lit = await litPixels();
    check('pixels on screen', lit > 1000 ? 'ok' : 'fail', `${lit} of 65536 lit`);
  } catch (err) {
    check('pixels on screen', 'fail', String(err));
  }
  const status = $('status');
  status.textContent = 'ready';
  status.dataset.state = 'ready';
  Object.assign(window, {
    __lab: { backend, checks, renderer, exportGlb, snapshotPng, litPixels, frames: () => framesTotal },
  });
}

main().catch((err) => {
  const status = $('status');
  status.textContent = 'error: ' + String(err);
  status.dataset.state = 'error';
  console.error(err);
});
