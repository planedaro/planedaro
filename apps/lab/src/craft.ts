/**
 * Planedaro Lab, milestone K2: the craft bench.
 *
 * Three views:
 *  - Showcase: a small planet with a cottage, a riveted copper tank, a pipe, a lamp post,
 *    bushes and a paper flag, all made from kit primitives, painted materials and the craft
 *    layer, then baked. This is the quality bar check.
 *  - Shapes: every primitive on a shelf (box, cylinder, lathe, extrude with hole, tube,
 *    inflate, paper cut-out, carve).
 *  - Hull: one planet with the chosen material and colours.
 *
 * `?webgl` forces the WebGL 2 backend. `?view=shapes|hull|showcase` opens a view.
 */
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { onTap } from './tap';
import { BODY_MATERIALS, makeRng } from '@planedaro/kit/core';
import { en } from '@planedaro/kit/locales';
import {
  createPainter,
  makeMaterial,
  disposeMaterial,
  type PaintRequest,
  type PaintResult,
} from '@planedaro/kit/materials';
import {
  boxUV,
  carve,
  cylinderUV,
  extrudeOutline,
  inflate,
  lathe,
  normalize,
  paperCut,
  roundedBox,
  roundedCylinder,
  smooth,
  star,
  tube,
} from '@planedaro/kit/shapes';
import {
  bake,
  bulbs,
  glowMaterial,
  instances,
  placeOnSurface,
  rivetRow,
  setNight,
  studioEnvironment,
  weather,
  type Bulbs,
} from '@planedaro/kit/craft';

type View = 'showcase' | 'shapes' | 'hull';
const HULLS = BODY_MATERIALS.slice(0, 12);

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const state = {
  view: (['showcase', 'shapes', 'hull'].includes(params.get('view') ?? '')
    ? params.get('view')
    : 'showcase') as View,
  material: 'moss',
  main: '#6d8c3f',
  accent: '#d9a441',
  wear: 0.45,
  seed: 2948,
  night: false,
  spin: false,
};

const painter = createPainter(
  Array.from(
    { length: Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) },
    () => new Worker(new URL('./paint.k2.worker.ts', import.meta.url), { type: 'module' }),
  ),
);
const live = new Set<THREE.MeshStandardMaterial>();
let paintMs = 0;

/** Paints a material and wraps it; objects use 512² maps, hulls 1024 × 512. */
async function material(
  req: Partial<PaintRequest> & { material: string },
  opts: { object?: boolean; repeat?: [number, number] } = {},
) {
  const full: PaintRequest = {
    main: state.main,
    accent: state.accent,
    wear: state.wear,
    seed: state.seed,
    width: opts.object ? 512 : 1024,
    height: opts.object ? 512 : 512,
    ...req,
  };
  const res: PaintResult = await painter.paint(full);
  paintMs += res.ms;
  const m = makeMaterial(res, { repeat: opts.repeat });
  live.add(m);
  return m;
}

// ---------------------------------------------------------------- scene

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
  const dayBg = new THREE.Color('#0c1020');
  const nightBg = new THREE.Color('#03040a');
  scene.background = dayBg.clone();
  scene.environment = studioEnvironment();
  scene.environmentIntensity = 0.9;

  const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.01, 100);
  camera.position.set(0.4, 1.2, 3.3);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.minDistance = 0.6;
  controls.maxDistance = 9;

  const hemi = new THREE.HemisphereLight('#c9d6ff', '#2a1f18', 0.6);
  const key = new THREE.DirectionalLight('#fff0dc', 2.6);
  key.position.set(3, 4, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = key.shadow.camera.bottom = -2;
  key.shadow.camera.right = key.shadow.camera.top = 2;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.01;
  const rim = new THREE.DirectionalLight('#8fb0ff', 1.2);
  rim.position.set(-4, 1, -3);
  scene.add(hemi, key, rim);

  // Render on demand: a frame is drawn only when something changed (camera, spin, night
  // fade, a rebuilt view, size). An idle page then costs no CPU or GPU.
  let dirty = true;
  const requestRender = () => {
    dirty = true;
  };
  controls.addEventListener('change', requestRender);

  let root = new THREE.Group();
  scene.add(root);
  let halos: Bulbs[] = [];
  let building = 0;

  const status = (text: string, s: 'loading' | 'ready' | 'error') => {
    $('status').textContent = text;
    $('status').dataset.state = s;
  };

  async function rebuild() {
    const id = ++building;
    status('painting…', 'loading');
    paintMs = 0;
    const t0 = performance.now();
    const next = new THREE.Group();
    const nextHalos: Bulbs[] = [];
    try {
      if (state.view === 'hull') await buildHull(next);
      else if (state.view === 'shapes') await buildShapes(next, nextHalos);
      else await buildShowcase(next, nextHalos);
    } catch (err) {
      console.error(err);
      status(String(err).slice(0, 80), 'error');
      return;
    }
    if (id !== building) return; // a newer rebuild started meanwhile
    // dispose the old view
    const oldMats = new Set<THREE.MeshStandardMaterial>();
    root.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (m)
        for (const x of Array.isArray(m) ? m : [m])
          if (live.has(x as THREE.MeshStandardMaterial)) oldMats.add(x as THREE.MeshStandardMaterial);
      (o as THREE.Mesh).geometry?.dispose();
    });
    for (const m of oldMats) {
      disposeMaterial(m);
      live.delete(m);
    }
    scene.remove(root);
    root = next;
    halos = nextHalos;
    scene.add(root);
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !o.userData.noExport) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    setNight(root, nightT);
    requestRender();
    $('paint').textContent =
      `${Math.round(performance.now() - t0)} ms (worker total ${Math.round(paintMs)} ms)`;
    status('ready', 'ready');
  }

  // ------------------------------------------------------------ views

  async function buildHull(g: THREE.Group) {
    const mat = await material({ material: state.material });
    const planet = new THREE.Mesh(new THREE.SphereGeometry(0.95, 128, 64), mat);
    planet.userData.spin = true;
    g.add(planet);
    camera.position.set(0, 0.4, 3.4);
    controls.target.set(0, 0, 0);
  }

  async function buildShapes(g: THREE.Group, hs: Bulbs[]) {
    const [wood, brass, plaster, copper, knit, paper, brick, stone, moss] = await Promise.all([
      material({ material: 'wood', main: '#7a5234' }, { object: true }),
      material({ material: 'brass' }, { object: true }),
      material({ material: 'plaster', main: '#d9cdb8' }, { object: true }),
      material({ material: 'copper-plates', main: '#b5673a' }, { object: true, repeat: [3, 1] }),
      material({ material: 'knit' }, { object: true }),
      material({ material: 'paper' }, { object: true }),
      material({ material: 'brick', main: '#9a4a32' }, { object: true }),
      material({ material: 'stone-plates', main: '#8a8378' }, { object: true }),
      material({ material: 'moss', main: '#5d7a3a' }, { object: true }),
    ]);
    const edge = new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.95 });

    // plinth
    const plinth = new THREE.Mesh(boxUV(roundedBox(1.9, 0.1, 1.0, 0.02), 0.5), stone);
    plinth.position.y = -0.05;
    g.add(plinth);

    const shelf: [string, THREE.Object3D][] = [];
    const add = (name: string, o: THREE.Object3D) => shelf.push([name, o]);

    add('rounded box', new THREE.Mesh(boxUV(roundedBox(0.2, 0.2, 0.2, 0.014), 0.25), wood));

    const can = new THREE.Group();
    can.add(
      new THREE.Mesh(
        boxUV(
          roundedCylinder({ radiusTop: 0.08, radiusBottom: 0.095, height: 0.22, bevel: 0.012, radial: 48 }),
          0.3,
        ),
        brass,
      ),
    );
    const rivetGeo = new THREE.SphereGeometry(0.006, 8, 6);
    const ring: number[] = [];
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      ring.push(Math.cos(a) * 0.092, -0.06, Math.sin(a) * 0.092);
    }
    can.add(rivetRow(rivetGeo, brass, ring, 0.024, new THREE.Vector3(0, 0, 1), makeRng(state.seed)));
    add('cylinder + rivets', can);

    const vase = new THREE.Mesh(
      lathe(
        smooth(
          [
            0.0, -0.11, 0.06, -0.11, 0.075, -0.08, 0.09, -0.02, 0.07, 0.05, 0.035, 0.08, 0.04, 0.11, 0.05,
            0.12,
          ],
          2,
          false,
        ),
        {
          segments: 48,
        },
      ),
      plaster,
    );
    add('lathe', vase);

    const circle: number[] = [];
    for (let i = 0; i < 32; i++)
      circle.push(Math.cos((i / 32) * Math.PI * 2) * 0.025, Math.sin((i / 32) * Math.PI * 2) * 0.025);
    const starGeo = boxUV(
      extrudeOutline(star(5, 0.12, 0.055), { depth: 0.045, bevel: 0.006, holes: [circle] }),
      0.3,
    );
    const starMesh = new THREE.Mesh(starGeo, brass);
    starMesh.position.y = 0.02;
    add('extrude + hole', starMesh);

    const pipe = new THREE.Group();
    pipe.add(
      new THREE.Mesh(
        tube([-0.1, -0.1, 0, -0.1, 0.05, 0, -0.02, 0.12, 0, 0.06, 0.05, 0, 0.1, -0.1, 0], {
          radius: 0.018,
          tension: 0.4,
        }),
        copper,
      ),
    );
    for (const x of [-0.1, 0.1]) {
      const fl = new THREE.Mesh(roundedCylinder({ radiusTop: 0.03, height: 0.016, bevel: 0.004 }), brass);
      fl.position.set(x, -0.1, 0);
      pipe.add(fl);
    }
    add('tube', pipe);

    // a hand-drawn-ish cloud blob, inflated: becomes a plush knitted cushion
    const cloud = normalize(
      smooth([0, 0, 30, -18, 70, -10, 95, 10, 110, 40, 90, 70, 55, 78, 20, 72, -5, 50, -15, 20], 3),
      0.24,
    );
    const plush = new THREE.Mesh(inflate(cloud, { puff: 0.9, back: 0.5 }), knit);
    plush.position.y = 0.02;
    add('inflate', plush);

    const bird = normalize(
      smooth([0, 0, 40, 10, 80, -10, 120, 5, 95, 25, 130, 45, 85, 40, 60, 60, 45, 35, 10, 30], 2),
      0.24,
    );
    const card = new THREE.Mesh(boxUV(paperCut(bird, { curl: 0.2 }), 0.3), [paper, edge]);
    card.position.y = 0.03;
    add('paper cut-out', card);

    const arch: number[] = [-0.035, -0.09];
    arch.push(0.035, -0.09);
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * Math.PI;
      arch.push(Math.cos(a) * 0.035, 0.0 + Math.sin(a) * 0.035);
    }
    const wall = roundedBox(0.26, 0.2, 0.05, 0.006);
    const door = extrudeOutline(arch, { depth: 0.2, bevel: 0 });
    door.translate(0, -0.012, 0);
    const carved = await carve(wall, door, 'subtract', 0.3);
    const wallMesh = new THREE.Mesh(carved, brick);
    add('carve', wallMesh);
    const lantern = bulbs([new THREE.Vector3(0.07, 0.04, 0.03)], '#ffb24a', 0.008, 0.08);
    wallMesh.add(lantern.object);
    hs.push(lantern);

    const bush = new THREE.Mesh(
      inflate(normalize(smooth(star(7, 1, 0.72), 2), 0.16), { puff: 1, back: 1 }),
      moss,
    );
    bush.rotation.x = -Math.PI / 2;
    bush.position.set(0.8, 0.03, 0.42);
    g.add(bush);

    // two rows of four
    shelf.forEach(([name, o], i) => {
      o.position.x = -0.66 + (i % 4) * 0.44;
      o.position.z = i < 4 ? -0.22 : 0.22;
      o.position.y += 0.13;
      o.name = name;
      g.add(o);
    });
    camera.position.set(-0.32, 1.05, 2.55);
    controls.target.set(-0.18, 0.08, 0);
  }

  async function buildShowcase(g: THREE.Group, hs: Bulbs[]) {
    const R = 0.95;
    const [hullMat, plaster, tiles, brick, wood, copper, brass, moss, paper] = await Promise.all([
      material({ material: state.material, width: 2048, height: 1024 }),
      material({ material: 'plaster', main: '#ddd2bd', accent: state.accent }, { object: true }),
      material({ material: 'roof-tiles', main: '#9b4b33' }, { object: true }),
      material({ material: 'brick', main: '#8f4a34' }, { object: true }),
      material({ material: 'wood', main: '#6e4a2e' }, { object: true }),
      material({ material: 'copper-plates', main: '#b5673a', width: 1024, height: 512 }),
      material({ material: 'brass' }, { object: true }),
      material({ material: 'moss', main: '#5b7a39' }, { object: true }),
      material({ material: 'paper', main: state.accent }, { object: true }),
    ]);
    const edge = new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.95 });
    const glass = glowMaterial('#ffbf6b', 0.08, 2.6);
    const darkGlass = new THREE.MeshStandardMaterial({ color: '#1d2433', roughness: 0.15, metalness: 0.2 });
    const rng = makeRng(state.seed);

    const planet = new THREE.Mesh(new THREE.SphereGeometry(R, 128, 64), hullMat);
    planet.userData.spin = true;
    g.add(planet);

    // Everything below stands on the surface near lon 0, lat 0.66 (towards the camera, up a bit).
    const site = new THREE.Group();
    site.userData.spin = true;
    g.add(site);
    const put = (o: THREE.Object3D, lon: number, lat: number, rot = 0, lift = 0, scale = 1) => {
      placeOnSurface(o, lon, lat, R, rot, lift, scale);
      site.add(o);
      return o;
    };

    // --- cottage
    const cottage = new THREE.Group();
    const wall = roundedBox(0.22, 0.15, 0.17, 0.006);
    wall.translate(0, 0.075, 0);
    const doorCut = roundedBox(0.05, 0.09, 0.1, 0.004);
    doorCut.translate(-0.05, 0.045, 0.085);
    const winCut = roundedBox(0.045, 0.045, 0.1, 0.003);
    winCut.translate(0.05, 0.085, 0.085);
    const sideCut = roundedBox(0.1, 0.045, 0.045, 0.003);
    sideCut.translate(0.11, 0.085, 0);
    let shell = await carve(wall, doorCut, 'subtract', 0.35);
    shell = await carve(shell, winCut, 'subtract', 0.35);
    shell = await carve(shell, sideCut, 'subtract', 0.35);
    weather(shell, { amount: state.wear, seed: state.seed });
    const plasterV = plaster.clone();
    plasterV.vertexColors = true;
    live.add(plasterV);
    cottage.add(new THREE.Mesh(shell, plasterV));

    const door = new THREE.Mesh(boxUV(roundedBox(0.044, 0.086, 0.012, 0.003), 0.2), wood);
    door.position.set(-0.05, 0.045, 0.072);
    cottage.add(door);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.004, 8, 6), brass);
    knob.position.set(-0.035, 0.045, 0.08);
    cottage.add(knob);

    const pane = (x: number, y: number, z: number, ry: number, lit: boolean) => {
      const p = new THREE.Mesh(roundedBox(0.04, 0.04, 0.004, 0.001), lit ? glass : darkGlass);
      p.position.set(x, y, z);
      p.rotation.y = ry;
      cottage.add(p);
      const frameV = new THREE.Mesh(boxUV(roundedBox(0.004, 0.044, 0.008, 0.001), 0.2), wood);
      const frameH = new THREE.Mesh(boxUV(roundedBox(0.044, 0.004, 0.008, 0.001), 0.2), wood);
      for (const f of [frameV, frameH]) {
        f.position.set(x, y, z);
        f.rotation.y = ry;
        f.position.add(new THREE.Vector3(0, 0, 0.004).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry));
        cottage.add(f);
      }
      const sill = new THREE.Mesh(boxUV(roundedBox(0.056, 0.008, 0.02, 0.002), 0.2), wood);
      sill.position.set(x, y - 0.026, z);
      sill.rotation.y = ry;
      sill.position.add(new THREE.Vector3(0, 0, 0.008).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry));
      cottage.add(sill);
    };
    pane(0.05, 0.085, 0.072, 0, true);
    pane(0.098, 0.085, 0, Math.PI / 2, rng.chance(0.5));

    // roof: an extruded triangle, overhanging, with a ridge cap
    const roof = extrudeOutline([-0.135, 0, 0.135, 0, 0, 0.1], { depth: 0.21, bevel: 0.005 });
    boxUV(roof, 0.25);
    const roofMesh = new THREE.Mesh(roof, tiles);
    roofMesh.position.y = 0.148;
    cottage.add(roofMesh);
    const ridge = new THREE.Mesh(
      roundedCylinder({ radiusTop: 0.009, height: 0.22, bevel: 0.003, radial: 12 }),
      tiles,
    );
    ridge.rotation.x = Math.PI / 2;
    ridge.position.y = 0.248;
    cottage.add(ridge);

    const chimney = new THREE.Mesh(boxUV(roundedBox(0.036, 0.1, 0.036, 0.003), 0.2), brick);
    chimney.position.set(0.06, 0.24, -0.04);
    cottage.add(chimney);
    const cap = new THREE.Mesh(boxUV(roundedBox(0.046, 0.01, 0.046, 0.002), 0.2), brick);
    cap.position.set(0.06, 0.292, -0.04);
    cottage.add(cap);

    // step stones to the door
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Mesh(
        boxUV(
          roundedCylinder({ radiusTop: 0.014 + rng.next() * 0.006, height: 0.006, bevel: 0.002, radial: 10 }),
          0.1,
        ),
        plaster,
      );
      s.position.set(-0.05 + (rng.next() - 0.5) * 0.02, 0.002, 0.11 + i * 0.03);
      cottage.add(s);
    }
    put(cottage, 0.0, 0.64, -0.03, -0.004);

    // --- copper tank with rivets and a pipe into the house
    const tank = new THREE.Group();
    const body = new THREE.Mesh(
      cylinderUV(roundedCylinder({ radiusTop: 0.055, height: 0.16, bevel: 0.008, radial: 48 }), 0.12),
      copper,
    );
    body.position.y = 0.09;
    tank.add(body);
    const dome = new THREE.Mesh(
      cylinderUV(
        lathe([0, 0.06, 0.02, 0.058, 0.04, 0.05, 0.052, 0.035, 0.057, 0.015, 0.057, 0], { segments: 48 }),
        0.12,
      ),
      copper,
    );
    dome.position.y = 0.165;
    tank.add(dome);
    for (const y of [0.03, 0.15]) {
      const ring: number[] = [];
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        ring.push(Math.cos(a) * 0.0565, y, Math.sin(a) * 0.0565);
      }
      tank.add(
        rivetRow(new THREE.SphereGeometry(0.0035, 6, 5), brass, ring, 0.014, new THREE.Vector3(0, 0, 1), rng),
      );
    }
    for (let i = 0; i < 3; i++) {
      const leg = new THREE.Mesh(
        roundedCylinder({ radiusTop: 0.006, height: 0.03, bevel: 0.002, radial: 8 }),
        brass,
      );
      const a = (i / 3) * Math.PI * 2;
      leg.position.set(Math.cos(a) * 0.04, 0.012, Math.sin(a) * 0.04);
      tank.add(leg);
    }
    const gauge = new THREE.Mesh(roundedCylinder({ radiusTop: 0.014, height: 0.008, bevel: 0.002 }), brass);
    gauge.rotation.x = Math.PI / 2;
    gauge.position.set(0, 0.11, 0.058);
    tank.add(gauge);
    const gaugeFace = new THREE.Mesh(
      new THREE.CircleGeometry(0.011, 24),
      new THREE.MeshStandardMaterial({ color: '#efe6d0', roughness: 0.6 }),
    );
    gaugeFace.position.set(0, 0.11, 0.0625);
    tank.add(gaugeFace);
    put(tank, 0.06, 0.66, 0.1, -0.003);

    // --- lamp post with a warm bulb
    const lamp = new THREE.Group();
    lamp.add(
      new THREE.Mesh(
        roundedCylinder({ radiusTop: 0.004, radiusBottom: 0.006, height: 0.16, bevel: 0.002, radial: 10 }),
        brass,
      ),
    );
    lamp.children[0]!.position.y = 0.08;
    const arm = new THREE.Mesh(
      tube([0, 0.155, 0, 0.0, 0.17, 0.0, 0.02, 0.175, 0, 0.03, 0.165, 0], { radius: 0.0025 }),
      brass,
    );
    lamp.add(arm);
    const hood = new THREE.Mesh(
      lathe([0, 0.012, 0.006, 0.011, 0.014, 0.002, 0.016, 0], { segments: 20 }),
      brass,
    );
    hood.position.set(0.03, 0.155, 0);
    lamp.add(hood);
    const bulb = bulbs([new THREE.Vector3(0.03, 0.152, 0)], '#ffcf7a', 0.005, 0.09);
    lamp.add(bulb.object);
    hs.push(bulb);
    put(lamp, -0.06, 0.69, 0.2, -0.002);

    // window glow halos
    const winHalo = bulbs([new THREE.Vector3(0.05, 0.085, 0.08)], '#ffbf6b', 0.001, 0.12);
    cottage.add(winHalo.object);
    hs.push(winHalo);

    // --- bushes: inflated wobbly outlines, scattered and turned
    const bushGeo = inflate(normalize(smooth(star(9, 1, 0.78), 2), 0.07), { puff: 1, back: 1 });
    bushGeo.rotateX(-Math.PI / 2);
    bushGeo.translate(0, 0.012, 0);
    const bushSpots: [number, number][] = [
      [-0.035, 0.6],
      [0.03, 0.6],
      [-0.075, 0.64],
      [0.09, 0.61],
      [-0.02, 0.72],
    ];
    for (const [lon, lat] of bushSpots)
      put(new THREE.Mesh(bushGeo, moss), lon, lat, rng.next(), -0.006, 0.7 + rng.next() * 0.6);

    // --- paper flag on a pole
    const flag = new THREE.Group();
    flag.add(
      new THREE.Mesh(roundedCylinder({ radiusTop: 0.002, height: 0.14, bevel: 0.001, radial: 8 }), wood),
    );
    flag.children[0]!.position.y = 0.07;
    const pennant = new THREE.Mesh(
      boxUV(paperCut([0, 0, 0.06, 0.015, 0, 0.03], { thickness: 0.002, curl: 0.3 }), 0.1),
      [paper, edge],
    );
    pennant.position.set(0.002, 0.11, 0);
    flag.add(pennant);
    put(flag, 0.03, 0.73, 0.15, -0.002);

    // --- small fence of instanced posts
    const posts: THREE.Vector3[] = [];
    for (let i = 0; i < 9; i++) posts.push(new THREE.Vector3(-0.12 + i * 0.03, 0.02, 0.15));
    const fence = new THREE.Group();
    fence.add(
      instances(boxUV(roundedBox(0.008, 0.04, 0.008, 0.002), 0.2), wood, posts, {
        rng,
        scaleJitter: 0.1,
        turnJitter: 0.02,
      }),
    );
    const rail = new THREE.Mesh(boxUV(roundedBox(0.25, 0.005, 0.005, 0.0015), 0.2), wood);
    rail.position.set(0, 0.03, 0.15);
    fence.add(rail);
    put(fence, 0.0, 0.64, -0.03, -0.004);

    const stats = bake(site);
    console.info('[craft] baked', stats);
    // Look at the little village from the front and a bit above.
    const spot = cottage.getWorldPosition(new THREE.Vector3());
    const n = spot.clone().normalize();
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(
      cottage.getWorldQuaternion(new THREE.Quaternion()),
    );
    const side = new THREE.Vector3().crossVectors(n, front).normalize();
    controls.target.copy(spot).addScaledVector(n, 0.1).addScaledVector(side, 0.08);
    camera.position
      .copy(spot)
      .addScaledVector(front, 0.75)
      .addScaledVector(n, 0.32)
      .addScaledVector(side, 0.12);
  }

  // ------------------------------------------------------------ UI

  const sel = $<HTMLSelectElement>('material');
  for (const id of HULLS) {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = en.names.bodyMaterials[id] ?? id;
    sel.appendChild(o);
  }
  sel.value = state.material;
  $<HTMLInputElement>('main').value = state.main;
  $<HTMLInputElement>('accent').value = state.accent;

  let timer = 0;
  const later = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void rebuild(), 160);
  };
  sel.addEventListener('change', () => {
    state.material = sel.value;
    later();
  });
  for (const k of ['main', 'accent'] as const)
    $<HTMLInputElement>(k).addEventListener('input', (e) => {
      state[k] = (e.target as HTMLInputElement).value;
      later();
      void thumbs();
    });
  $<HTMLInputElement>('wear').addEventListener('input', (e) => {
    state.wear = Number((e.target as HTMLInputElement).value);
    later();
  });
  $<HTMLInputElement>('seed').addEventListener('change', (e) => {
    state.seed = Math.max(0, Math.floor(Number((e.target as HTMLInputElement).value) || 0));
    later();
  });
  $<HTMLInputElement>('night').addEventListener('change', (e) => {
    state.night = (e.target as HTMLInputElement).checked;
  });
  $<HTMLInputElement>('spin').addEventListener('change', (e) => {
    state.spin = (e.target as HTMLInputElement).checked;
  });
  // The planet is a design: it stays still until you tap it. Dragging turns it by hand.
  onTap(
    canvas,
    camera,
    () => root,
    () => {
      state.spin = !state.spin;
      $<HTMLInputElement>('spin').checked = state.spin;
    },
  );
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-view]')) {
    b.setAttribute('aria-pressed', String(b.dataset.view === state.view));
    b.addEventListener('click', () => {
      state.view = b.dataset.view as View;
      for (const x of document.querySelectorAll<HTMLButtonElement>('[data-view]'))
        x.setAttribute('aria-pressed', String(x === b));
      void rebuild();
    });
  }

  // Thumbnails of every hull material, painted small, in the current colours.
  let thumbJob = 0;
  async function thumbs() {
    const job = ++thumbJob;
    const box = $('thumbs');
    for (const id of HULLS) {
      const res = await painter.paint({
        material: id,
        main: state.main,
        accent: state.accent,
        wear: state.wear,
        seed: state.seed,
        width: 256,
        height: 128,
      });
      if (job !== thumbJob) return;
      let btn = box.querySelector<HTMLButtonElement>(`[data-m="${id}"]`);
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.m = id;
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 128;
        const label = document.createElement('span');
        label.textContent = en.names.bodyMaterials[id] ?? id;
        btn.append(c, label);
        btn.addEventListener('click', () => {
          state.material = id;
          sel.value = id;
          void rebuild();
        });
        box.appendChild(btn);
      }
      const ctx = btn.querySelector('canvas')!.getContext('2d')!;
      ctx.putImageData(new ImageData(new Uint8ClampedArray(res.color), 256, 128), 0, 0);
    }
  }

  // ------------------------------------------------------------ loop

  let nightT = 0;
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
    const dt = Math.min(0.05, clock.getDelta());
    const target = state.night ? 1 : 0;
    if (Math.abs(nightT - target) > 1e-3) {
      nightT += Math.sign(target - nightT) * Math.min(Math.abs(target - nightT), dt / 1.2);
      setNight(root, nightT);
      key.intensity = 2.6 * (1 - nightT * 0.85);
      hemi.intensity = 0.6 * (1 - nightT * 0.6);
      rim.intensity = 1.2 * (1 - nightT * 0.3);
      scene.environmentIntensity = 0.9 * (1 - nightT * 0.75);
      (scene.background as THREE.Color).copy(dayBg).lerp(nightBg, nightT);
      dirty = true;
    }
    if (state.spin) {
      root.traverse((o) => o.userData.spin && (o.rotation.y += dt * 0.08));
      dirty = true;
    }
    controls.update(); // fires 'change' while damping is still settling
    if (!dirty) return;
    dirty = false;
    for (const h of halos) h.update(camera);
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

  (window as unknown as { __craft: unknown }).__craft = {
    ready: () => $('status').dataset.state,
    /** Frames drawn since the page opened (render on demand: stays put while idle). */
    frames: () => framesTotal,
    setView: async (v: View) => {
      state.view = v;
      await rebuild();
    },
    setNight: (on: boolean) => {
      state.night = on;
    },
    /** Paints one material and returns simple statistics, for tests. */
    paintStats: async (id: string) => {
      const r = await painter.paint({
        material: id,
        main: state.main,
        accent: state.accent,
        wear: 0.5,
        seed: 7,
        width: 256,
        height: 128,
      });
      const spread = (a: Uint8ClampedArray) => {
        let sum = 0;
        let sq = 0;
        const n = a.length / 4;
        for (let i = 0; i < a.length; i += 4) {
          const v = (a[i]! + a[i + 1]! + a[i + 2]!) / 3;
          sum += v;
          sq += v * v;
        }
        const mean = sum / n;
        return Math.sqrt(Math.max(0, sq / n - mean * mean));
      };
      // Relief: mean tilt of the normal map (0 = flat). Reads x and y separately, so slopes in
      // different directions can never cancel out.
      let tilt = 0;
      for (let i = 0; i < r.normal.length; i += 4) {
        const nx = (r.normal[i]! - 127.5) / 127.5;
        const ny = (r.normal[i + 1]! - 127.5) / 127.5;
        tilt += Math.hypot(nx, ny);
      }
      tilt = (tilt / (r.normal.length / 4)) * 100;
      return { color: spread(r.color), tilt, ms: r.ms, glow: r.emissive !== null };
    },
    state,
  };

  await rebuild();
  void thumbs();
}

main().catch((err: unknown) => {
  console.error(err);
  $('status').textContent = String(err).slice(0, 120);
  $('status').dataset.state = 'error';
});
