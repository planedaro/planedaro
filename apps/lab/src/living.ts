/**
 * Planedaro Lab, K7: living planets. Pick a dweller, a topic, a climate, a mood, an action and a
 * secret; the planet is mixed from the seed and built. "play" runs the planet clock (creatures
 * walk, fly, swim, sleep); the time slider jumps to any moment (everything is a function of
 * time, so a jump looks the same as playing there). "follow" keeps the camera on the first
 * creature. Tap a creature: it hops. Tap the secret's keeper: the secret opens (once).
 *
 * `?webgl` forces the WebGL 2 backend. Tests call `window.livingShow(...)`.
 */
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ACTIONS, CLIMATES, DWELLERS, MOODS, SECRETS, TOPICS } from '@planedaro/kit/core';
import { createPainter } from '@planedaro/kit/materials';
import { studioEnvironment } from '@planedaro/kit/craft';
import { examplePlanet, mixPlanet } from '@planedaro/kit/mixer';
import { buildPlanet, moodLight, paintedMaterials, type BuiltPlanet } from '@planedaro/kit/planet';

const $ = (id: string): HTMLElement => document.getElementById(id)!;
const sel = (id: string) => $(id) as HTMLSelectElement;
const params = new URLSearchParams(location.search);

/** Fills a select with options (text only). */
function fill(id: string, list: readonly string[], value: string): void {
  const el = sel(id);
  el.replaceChildren(
    ...list.map((v) => {
      const o = document.createElement('option');
      o.textContent = v;
      o.selected = v === value;
      return o;
    }),
  );
}

export interface LivingOptions {
  dweller?: string;
  topic?: string;
  climate?: string;
  mood?: string;
  action?: string;
  secret?: string;
  seed?: number;
  /** Planet clock to show (seconds). */
  t?: number;
  /** Show clock (seconds into the poke show), or < 0 for none. */
  show?: number;
  /** Close-up on the first creature. */
  closeUp?: boolean;
  /** Jump the show to this many seconds into the action's finale. */
  finale?: number;
}

declare global {
  interface Window {
    livingShow(o: LivingOptions): Promise<{
      calls: number;
      triangles: number;
      creatures: string[];
      keeper: string | null;
      image: string;
      recipe: unknown;
    }>;
    livingTap(id: string): string | null;
    /** Opens the secret, lets `seconds` of real time pass, and returns a picture. */
    livingSecret(seconds: number): Promise<{ opened: boolean; image: string }>;
    livingSecrets: string[];
  }
}

async function main() {
  const canvas = $('stage') as HTMLCanvasElement;
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL: params.has('webgl') });
  renderer.setPixelRatio(1);
  renderer.setSize(960, 640, false);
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
  const camera = new THREE.PerspectiveCamera(32, 1.5, 0.002, 100);
  camera.position.set(0.4, 1.55, 4.2);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0.22, 0);
  controls.minDistance = 0.05;
  controls.update();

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

  fill('dweller', DWELLERS, params.get('dweller') ?? 'cat');
  fill('topic', TOPICS, params.get('topic') ?? 'clockwork');
  fill('climate', CLIMATES, params.get('climate') ?? 'stone');
  fill('mood', MOODS, params.get('mood') ?? 'calm-morning');
  fill('action', ACTIONS, params.get('action') ?? 'mends');
  fill('secret', SECRETS, params.get('secret') ?? 'comet');

  let planet: BuiltPlanet | null = null;
  window.livingSecrets = [];
  const target = new THREE.Vector3();
  /** The creature to watch, and the object whose slot it sits in (if any). */
  let watch: { id: string; host: string | null } | null = null;
  const followCam = (snap: boolean) => {
    if (!planet || !watch) return;
    const p = planet;
    if (!p.locate(watch.id, target) && !(watch.host && p.locate(watch.host, target))) return;
    p.object.localToWorld(target);
    if (snap) {
      // From above and from the viewer's side, so nearby houses rarely stand in the way; a
      // creature on a sill or desk is seen from outside its host.
      const up = target.clone().normalize();
      const hostAt = watch.host ? p.locate(watch.host) : null;
      const toward = hostAt
        ? target.clone().sub(p.object.localToWorld(hostAt))
        : new THREE.Vector3(0.4, 1.55, 4.2).sub(target);
      toward.addScaledVector(up, -toward.dot(up));
      if (toward.lengthSq() < 1e-10) toward.set(1, 0, 0);
      toward.normalize();
      if (hostAt) camera.position.copy(target).addScaledVector(up, 0.035).addScaledVector(toward, 0.085);
      else camera.position.copy(target).addScaledVector(up, 0.075).addScaledVector(toward, 0.065);
      camera.up.copy(up);
    } else camera.position.add(target.clone().sub(controls.target));
    controls.target.copy(target);
    camera.lookAt(target);
    controls.update();
  };

  /** While a test picture is made, the frame loop draws nothing (two renders at once would mix their counts). */
  let busy = false;
  window.livingShow = async (o) => {
    busy = true;
    try {
      return await show(o);
    } finally {
      busy = false;
    }
  };
  const show = async (o: LivingOptions) => {
    $('status').dataset.state = 'loading';
    $('status').textContent = 'building…';
    const base = examplePlanet();
    const mix = {
      ...base.mix,
      dweller: o.dweller ?? sel('dweller').value,
      topic: o.topic ?? sel('topic').value,
      climate: o.climate ?? sel('climate').value,
      mood: o.mood ?? sel('mood').value,
      action: o.action ?? sel('action').value,
      secret: o.secret ?? sel('secret').value,
    };
    const { recipe } = mixPlanet({
      seed: o.seed ?? Number(($('seed') as HTMLInputElement).value),
      mix,
      palette: base.palette,
    });
    const built = await buildPlanet(recipe, {
      materials,
      onSecret: (kind) => {
        window.livingSecrets.push(kind);
        $('event').textContent = `✦ secret: ${kind}`;
      },
    });
    planet?.dispose();
    if (planet) scene.remove(planet.object);
    planet = built;
    let triangles = 0;
    planet.object.traverse((x) => {
      const mesh = x as THREE.Mesh;
      if (!mesh.isMesh) return;
      const g = mesh.geometry;
      const count = (x as THREE.InstancedMesh).isInstancedMesh ? (x as THREE.InstancedMesh).count : 1;
      triangles += ((g.index ? g.index.count : g.getAttribute('position').count) / 3) * count;
      if (x.userData.noExport) return;
      x.castShadow = !(x as THREE.InstancedMesh).isInstancedMesh;
      x.receiveShadow = true;
    });
    scene.add(planet.object);
    const m = moodLight(recipe.mix.mood);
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
    {
      const nodes = recipe.nodes;
      const ground = built.creatures.find((id) => nodes.find((n) => n.id === id)?.at);
      const id = ground ?? built.creatures[0] ?? nodes.find((n) => n.family === 'bowl')?.id;
      const host = id ? nodes.find((n) => Object.values(n.slots).some((l) => l.includes(id))) : undefined;
      watch = id ? { id, host: host?.id ?? null } : null;
    }
    planet.seek({
      clock: o.t ?? 0,
      show: o.finale !== undefined && planet.finaleAt >= 0 ? planet.finaleAt + o.finale : (o.show ?? -1),
    });
    planet.update(0, camera, false, 0);
    if (o.closeUp) followCam(true);
    else {
      camera.position.set(0.4, 1.55, 4.2);
      camera.up.set(0, 1, 0);
      controls.target.set(0, 0.22, 0);
      camera.lookAt(controls.target);
      controls.update();
    }
    await renderer.compileAsync(scene, camera);
    await renderer.renderAsync(scene, camera);
    const calls = renderer.info.render.drawCalls;
    const image = canvas.toDataURL('image/png');
    $('calls').textContent = String(calls);
    $('status').dataset.state = 'ready';
    $('status').textContent = `ready · ${planet.creatures.length} creature(s)`;
    return { calls, triangles, creatures: [...planet.creatures], keeper: planet.secretKeeper, image, recipe };
  };
  window.livingTap = (id) => planet?.tap(id) ?? null;
  window.livingSecret = async (seconds) => {
    if (!planet) return { opened: false, image: '' };
    busy = true;
    const opened = planet.revealSecret();
    // Real time is what drives a secret: step it in small frames, as a browser would.
    for (let t = 0; t < seconds; t += 0.05) planet.update(0, camera, false, Math.min(0.05, seconds - t));
    await renderer.renderAsync(scene, camera);
    const image = canvas.toDataURL('image/png');
    busy = false;
    return { opened, image };
  };

  $('build').addEventListener('click', () => void window.livingShow({ closeUp: true }));
  $('poke').addEventListener('click', () => planet?.poke());
  $('time').addEventListener('input', () => {
    const t = Number(($('time') as HTMLInputElement).value);
    planet?.seek({ clock: t });
    planet?.update(0, camera, false, 0);
  });
  // A tap is a short press that does not move (turning the view is a drag).
  let down: { x: number; y: number; t: number } | null = null;
  canvas.addEventListener(
    'pointerdown',
    (e) => (down = { x: e.clientX, y: e.clientY, t: performance.now() }),
  );
  canvas.addEventListener('pointerup', (e) => {
    const d = down;
    down = null;
    if (!planet || !d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 || performance.now() - d.t > 400)
      return;
    const rc = new THREE.Raycaster();
    const r = canvas.getBoundingClientRect();
    rc.setFromCamera(
      new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1),
      camera,
    );
    const hit = planet.pick(rc);
    if (hit) $('event').textContent = `tap ${hit.id}: ${planet.tap(hit.id) ?? '–'}`;
  });

  let last = performance.now();
  let clock = 0;
  const frame = () => {
    const now = performance.now();
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    const playing = ($('play') as HTMLInputElement).checked;
    // Nothing moves while a test picture is made, so the picture shows exactly the moment asked.
    if (planet && !busy) {
      planet.update(dt, camera, playing, dt);
      if (playing) {
        clock += dt;
        $('clock').textContent = clock.toFixed(1);
      }
      if (($('follow') as HTMLInputElement).checked && playing) followCam(false);
    }
    controls.update();
    if (!busy) void renderer.renderAsync(scene, camera);
    requestAnimationFrame(frame);
  };
  await window.livingShow({ closeUp: true });
  requestAnimationFrame(frame);
}

main().catch((err) => {
  console.error(err);
  $('status').dataset.state = 'error';
  $('status').textContent = String(err).slice(0, 120);
});
