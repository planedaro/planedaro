/**
 * Planedaro Lab, milestones K3 and K4: the mixer, and touch-and-edit (see edit-ui.ts).
 *
 * Cards on the left (🎲 roll one card, 🔒 keep it on "Mix again"), the planet on the right.
 * Only the cards that are built in this version can change; the rest are shown greyed.
 * "Example" opens the sample planet "Buhar Dairesi". "Edit" turns on touch-and-edit; objects you
 * change are kept when you mix again.
 *
 * `?webgl` forces the WebGL 2 backend. `?seed=123` opens a seed.
 */
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { onTap } from './tap';
import { editUI } from './edit-ui';
import {
  ACTIONS,
  CLIMATES,
  DWELLERS,
  MOODS,
  SECRETS,
  STYLES,
  TOPICS,
  derive,
  encodePlanet,
  freshSeed,
  type Hex,
  type PlanetRecipe,
} from '@planedaro/kit/core';
import { en } from '@planedaro/kit/locales';
import { createPainter } from '@planedaro/kit/materials';
import { studioEnvironment } from '@planedaro/kit/craft';
import {
  CARDS,
  EXAMPLE_SEED,
  cardChoices,
  examplePlanet,
  keptSubset,
  mixPlanet,
  rollCards,
  type CardName,
  type Cards,
  HULL_RADIUS,
  toVec,
} from '@planedaro/kit/mixer';
import { buildPlanet, moodLight, paintedMaterials, type BuiltPlanet } from '@planedaro/kit/planet';

const $ = (id: string): HTMLElement => document.getElementById(id)!;
const LONG_LINK = 2000;
const inputEl = (id: string) => $(id) as HTMLInputElement;
const params = new URLSearchParams(location.search);

const example = examplePlanet();
const state: {
  seed: number;
  cards: Cards;
  name: string;
  locks: Set<CardName>;
  spin: boolean;
  play: boolean;
} = {
  seed: Number(params.get('seed')) >>> 0 || EXAMPLE_SEED,
  cards: { mix: { ...example.mix }, palette: { ...example.palette } },
  name: example.name,
  locks: new Set<CardName>(),
  spin: false,
  // The planet is a design: it stands still until asked. Looping motion (bobbing, swaying,
  // gears, steam) plays while it spins (as in K3) or with the "motion" box ticked.
  play: false,
};

const painter = createPainter(
  Array.from(
    { length: Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) },
    () => new Worker(new URL('./paint.k2.worker.ts', import.meta.url), { type: 'module' }),
  ),
);
const materials = paintedMaterials(painter);

/** Every value a card can show, with the names from the locale. */
const LISTS: Partial<Record<CardName, { all: readonly string[]; names: Record<string, string> }>> = {
  topic: { all: TOPICS, names: en.names.topics },
  style: { all: STYLES, names: en.names.styles },
  climate: { all: CLIMATES, names: en.names.climates },
  mood: { all: MOODS, names: en.names.moods },
  dweller: { all: DWELLERS, names: en.names.dwellers },
  action: { all: ACTIONS, names: en.names.actions },
  secret: { all: SECRETS, names: en.names.secrets },
};

async function main() {
  const canvas = $('stage') as HTMLCanvasElement;
  const forceWebGL = params.has('webgl');
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  await renderer.init();
  const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
  $('backend').textContent = backend + (forceWebGL ? ' (forced)' : '');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0c1020');
  scene.environment = studioEnvironment();

  const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.01, 100);
  camera.position.set(0.4, 1.55, 4.2);
  // On wide screens the panel covers the left: shift the picture right instead of moving the
  // orbit target, so dragging still turns around the planet's centre.
  const frame = () => {
    const shift = innerWidth > 900 ? 150 : 0;
    camera.aspect = innerWidth / innerHeight;
    camera.setViewOffset(innerWidth, innerHeight, -shift, 0, innerWidth, innerHeight);
    camera.updateProjectionMatrix();
  };
  frame();
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0.22, 0);
  controls.enableDamping = true;
  controls.minDistance = 1.2;
  controls.maxDistance = 9;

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

  // Render on demand: a frame is drawn only when something changed.
  let dirty = true;
  const requestRender = () => {
    dirty = true;
  };
  controls.addEventListener('change', requestRender);

  let planet: BuiltPlanet | null = null;
  let recipe: PlanetRecipe = example;
  let building = 0;

  const status = (text: string, s: 'loading' | 'ready' | 'error') => {
    $('status').textContent = text;
    $('status').dataset.state = s;
  };

  function applyMood(mood: string) {
    const m = moodLight(mood);
    key.color.set(m.key);
    key.intensity = m.keyIntensity;
    hemi.color.set(m.hemiSky);
    hemi.groundColor.set(m.hemiGround);
    hemi.intensity = m.hemiIntensity;
    rim.color.set(m.rim);
    rim.intensity = m.rimIntensity;
    (scene.background as THREE.Color).set(m.background);
    scene.environmentIntensity = m.env;
    planet?.setNight(m.night);
  }

  /** Mixes (no `next`) or shows a given recipe. `fromEdit` keeps the editor's own notes. */
  async function rebuild(next?: PlanetRecipe, fromEdit = false) {
    const id = ++building;
    status('building…', 'loading');
    const t0 = performance.now();
    const mixed = next
      ? { recipe: next, notes: [] as string[] }
      : mixPlanet({
          seed: state.seed,
          mix: state.cards.mix,
          palette: state.cards.palette,
          name: state.name,
          // Objects changed by hand stay where they are; the rest is mixed around them.
          keep: ed ? keptSubset(ed.editor.recipe.nodes) : [],
        });
    let built: BuiltPlanet;
    try {
      built = await buildPlanet(mixed.recipe, { materials });
    } catch (err) {
      console.error(err);
      status(String(err).slice(0, 80), 'error');
      return;
    }
    if (id !== building) {
      built.dispose(); // a newer build started meanwhile
      return;
    }
    const spinY = planet?.object.rotation.y ?? 0;
    planet?.dispose();
    planet = built;
    recipe = mixed.recipe;
    planet.object.rotation.y = spinY;
    let geometryTriangles = 0;
    planet.object.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const g = mesh.geometry;
      const count = (o as THREE.InstancedMesh).isInstancedMesh ? (o as THREE.InstancedMesh).count : 1;
      geometryTriangles += ((g.index ? g.index.count : g.getAttribute('position').count) / 3) * count;
      if (o.userData.noExport) return;
      // Rivets, bulbs and steam are instanced and tiny: their shadows are a pixel at most but would
      // double their cost in the shadow pass, so only the solid parts cast shadows.
      o.castShadow = !(o as THREE.InstancedMesh).isInstancedMesh;
      o.receiveShadow = true;
    });
    $('geometry').textContent = geometryTriangles.toLocaleString('en');
    scene.add(planet.object);
    applyMood(recipe.mix.mood);
    requestRender();
    $('paint').textContent = `${Math.round(performance.now() - t0)} ms`;
    $('seed').textContent = String(recipe.seed);
    $('catalog').textContent = derive(recipe, en).catalog;
    $('objects').textContent =
      `${planet.stats.built} (${planet.stats.rivets} rivets, ${planet.stats.lights} lights)`;
    if (!fromEdit) $('notes').textContent = mixed.notes.join('\n');
    if (ed && !next) ed.replace(recipe);
    ed?.syncPanel();
    syncCards();
    const { code } = await encodePlanet(recipe);
    if (id === building) {
      ($('code') as HTMLTextAreaElement).value = `${code.length} chars · ${code}`;
      // Chat apps and browsers start cutting links around 2,000 characters.
      $('long').hidden = code.length <= LONG_LINK;
      $('long').textContent =
        `This share link is long (${code.length} characters): some apps cut links over ${LONG_LINK.toLocaleString('en')}.`;
    }
    status('ready', 'ready');
  }

  // ------------------------------------------------------------ edit (K4)

  let ed: ReturnType<typeof editUI> | null = null;
  const startEditing = (r: PlanetRecipe) => {
    ed = editUI(
      {
        canvas,
        camera,
        controls,
        planet: () => planet,
        show: (next) => rebuild(next, true),
        requestRender,
        note: (t) => ($('notes').textContent = t),
      },
      r,
    );
  };
  $('edit-mode').addEventListener('click', () => {
    if (!ed) return;
    ed.on = !ed.on;
    $('edit-mode').setAttribute('aria-pressed', String(ed.on));
  });

  // ------------------------------------------------------------ cards

  const box = $('cards');
  const rows = new Map<CardName, { input: HTMLElement; roll: HTMLButtonElement; lock: HTMLButtonElement }>();
  for (const card of CARDS) {
    const row = document.createElement('div');
    row.className = 'card';
    row.dataset.card = card;
    const label = document.createElement('span');
    label.textContent = card;
    const choices = cardChoices(card);
    const live = card === 'palette' || card === 'tempo' || choices.length > 0;
    if (!live) row.classList.add('off');
    let input: HTMLElement;
    if (card === 'palette') {
      const pair = document.createElement('div');
      pair.className = 'pair';
      for (const k of ['main', 'accent'] as const) {
        const c = document.createElement('input');
        c.type = 'color';
        c.dataset.key = k;
        c.setAttribute('aria-label', `palette ${k}`);
        c.addEventListener('change', () => {
          state.cards.palette = { ...state.cards.palette, [k]: c.value as Hex };
          void rebuild();
        });
        pair.appendChild(c);
      }
      input = pair;
    } else if (card === 'tempo') {
      const r = document.createElement('input');
      r.type = 'range';
      r.min = '0';
      r.max = '1';
      r.step = '0.05';
      r.setAttribute('aria-label', 'tempo');
      r.addEventListener('change', () => {
        state.cards.mix = { ...state.cards.mix, tempo: Number(r.value) };
        void rebuild();
      });
      input = r;
    } else {
      const sel = document.createElement('select');
      sel.setAttribute('aria-label', card);
      const list = LISTS[card]!;
      for (const id of list.all) {
        const o = document.createElement('option');
        o.value = id;
        const ok = choices.includes(id);
        o.disabled = !ok;
        o.textContent = (list.names[id] ?? id) + (ok ? '' : ' · later');
        sel.appendChild(o);
      }
      sel.disabled = !live;
      sel.addEventListener('change', () => {
        state.cards.mix = { ...state.cards.mix, [card]: sel.value };
        void rebuild();
      });
      input = sel;
    }
    const roll = document.createElement('button');
    roll.type = 'button';
    roll.className = 'icon';
    roll.textContent = '🎲';
    roll.title = `Roll ${card}`;
    roll.disabled = !live;
    roll.addEventListener('click', () => {
      const others = new Set<CardName>(CARDS.filter((c) => c !== card));
      state.cards = rollCards(state.cards, others, freshSeed());
      void rebuild();
    });
    const lock = document.createElement('button');
    lock.type = 'button';
    lock.className = 'icon';
    lock.textContent = '🔒';
    lock.title = `Keep ${card} when mixing again`;
    lock.setAttribute('aria-pressed', 'false');
    lock.disabled = !live;
    lock.addEventListener('click', () => {
      if (state.locks.has(card)) state.locks.delete(card);
      else state.locks.add(card);
      lock.setAttribute('aria-pressed', String(state.locks.has(card)));
    });
    row.append(label, input, roll, lock);
    box.appendChild(row);
    rows.set(card, { input, roll, lock });
  }

  function syncCards() {
    for (const [card, { input }] of rows) {
      if (card === 'palette') {
        for (const c of input.querySelectorAll<HTMLInputElement>('input'))
          c.value = state.cards.palette[c.dataset.key as 'main' | 'accent'];
      } else if (card === 'tempo') (input as HTMLInputElement).value = String(state.cards.mix.tempo);
      else (input as HTMLSelectElement).value = state.cards.mix[card];
    }
    inputEl('name').value = state.name;
  }

  function remix(seed = freshSeed()) {
    state.seed = seed;
    state.cards = rollCards(state.cards, state.locks, seed);
    return rebuild();
  }

  $('remix').addEventListener('click', () => void remix());
  $('example').addEventListener('click', () => {
    const r = examplePlanet();
    state.seed = r.seed;
    state.cards = { mix: { ...r.mix }, palette: { ...r.palette } };
    state.name = r.name;
    ed?.reset(r);
    void rebuild(r);
  });
  inputEl('name').addEventListener('change', (e) => {
    state.name = (e.target as HTMLInputElement).value;
    void rebuild();
  });
  inputEl('spin').addEventListener('change', (e) => {
    state.spin = (e.target as HTMLInputElement).checked;
  });
  inputEl('play').checked = state.play;
  inputEl('play').addEventListener('change', (e) => {
    state.play = (e.target as HTMLInputElement).checked;
    requestRender();
  });
  // The planet is a design: it stays still until you tap it. Dragging turns it by hand.
  onTap(
    canvas,
    camera,
    () => planet?.object ?? scene,
    () => {
      if (ed?.on) return; // in edit mode a tap selects
      state.spin = !state.spin;
      inputEl('spin').checked = state.spin;
    },
  );

  // ------------------------------------------------------------ loop

  let frames = 0;
  let framesTotal = 0;
  let last = performance.now();
  setInterval(() => {
    const t = performance.now();
    $('fps').textContent = frames ? String(Math.round((frames * 1000) / (t - last))) : 'idle';
    frames = 0;
    last = t;
  }, 500);
  const clock = new THREE.Timer();
  void renderer.setAnimationLoop(() => {
    clock.update();
    // Looping motion and spin step by real time, capped so a long gap (a hidden tab, a very
    // slow frame) does not make them jump. The poke show is a timeline in real seconds and
    // gets the uncapped time: on a slow device it draws fewer frames, it does not play slower.
    const real = clock.getDelta();
    const dt = Math.min(0.25, real);
    if (state.spin && planet) {
      planet.object.rotation.y += dt * 0.08;
      dirty = true;
    }
    controls.update();
    const playing = state.play || state.spin;
    if (planet && ((playing && planet.animated) || planet.showing)) dirty = true;
    if (!dirty) return;
    dirty = false;
    planet?.update(dt, camera, playing, real);
    renderer.render(scene, camera);
    frames++;
    framesTotal++;
    $('calls').textContent = String(renderer.info.render.drawCalls);
    $('tris').textContent = renderer.info.render.triangles.toLocaleString('en');
  });
  addEventListener('resize', () => {
    frame();
    renderer.setSize(innerWidth, innerHeight);
    requestRender();
  });

  /** Where a node's object stands on screen (client pixels), for the e2e test. */
  const screenOf = (id: string) => {
    const n = recipe.nodes.find((x) => x.id === id);
    if (!n?.at || !planet) return null;
    const v = new THREE.Vector3(...toVec(n.at[0], n.at[1])).multiplyScalar(HULL_RADIUS + 0.02);
    v.applyMatrix4(planet.object.matrixWorld).project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  };

  /** Hooks for the e2e test. */
  (window as unknown as { labMixer: unknown }).labMixer = {
    edit: {
      on: (v: boolean) => {
        if (ed && ed.on !== v) $('edit-mode').click();
      },
      selected: () => $('edit').dataset.selected ?? '',
      recipe: () => ed?.editor.recipe,
      screenOf,
      pickTimes: () => ed?.pickTimes ?? [],
      canUndo: () => ed?.editor.canUndo ?? false,
      showing: () => planet?.showing ?? false,
      stats: () => planet?.stats,
    },
    frames: () => framesTotal,
    recipe: () => recipe,
    locks: () => [...state.locks],
    remix: (seed?: number) => remix(seed),
    /** Rebuilds a given seed with the current cards (no rolling), for the memory check. */
    build: (seed: number) => {
      state.seed = seed;
      return rebuild();
    },
    /**
     * GPU objects in use. three.js counts a geometry only once it has been drawn, and this page
     * draws only when something changed, so draw one frame first: the count then always matches
     * the scene as it is now, not as it was at the last frame.
     */
    memory: () => {
      renderer.render(scene, camera);
      return { ...renderer.info.memory };
    },
    /** Renders once off-screen and returns how much of the picture is planet, and its contrast. */
    pixels: async () => {
      const w = 192;
      const h = 192;
      const rt = new THREE.RenderTarget(w, h);
      camera.clearViewOffset();
      camera.aspect = 1;
      camera.updateProjectionMatrix();
      planet?.update(0, camera, false);
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      const px = (await renderer.readRenderTargetPixelsAsync(rt, 0, 0, w, h)) as Uint8Array;
      rt.dispose();
      frame();
      requestRender();
      const bg = scene.background as THREE.Color;
      const bgv = [bg.r, bg.g, bg.b].map((v) => v * 255);
      let fg = 0;
      let sum = 0;
      let sq = 0;
      const n = w * h;
      for (let i = 0; i < px.length; i += 4) {
        const l = (px[i]! + px[i + 1]! + px[i + 2]!) / 3;
        sum += l;
        sq += l * l;
        if (Math.abs(px[i]! - bgv[0]!) + Math.abs(px[i + 1]! - bgv[1]!) + Math.abs(px[i + 2]! - bgv[2]!) > 30)
          fg++;
      }
      const mean = sum / n;
      return { planet: fg / n, contrast: Math.sqrt(Math.max(0, sq / n - mean * mean)) };
    },
  };

  syncCards();
  await rebuild(params.has('seed') ? undefined : example);
  startEditing(recipe);
}

main().catch((err: unknown) => {
  console.error(err);
  $('status').textContent = String(err).slice(0, 120);
  $('status').dataset.state = 'error';
});
