/**
 * The galaxy view (K9): a centre, dust, far stars and up to 128 planets on their orbits, drawn
 * with four levels of detail so 100 planets stay smooth on a phone (see lod.ts).
 *
 *   const view = await createGalaxyView(container, galaxy, { materials });
 *   view.focus(3);      // fly to planet 3 (builds it at medium detail)
 *   view.poke();        // the focused planet's show, or the centre's
 *   view.dispose();
 *
 * Draw-call budget (the e2e test measures it): the overview of 100 planets is about 20 calls
 * (all planets far = 1 instanced call, their glows 1, orbits 1, dust 1, stars 1, the centre's
 * parts). Zoomed in, at most `NEAR_LIMIT` full planets draw, each a few dozen calls.
 *
 * Input: drag turns, wheel / pinch zooms, a tap on a planet focuses it, a tap on the centre pokes
 * it, a tap on empty sky goes back. Keys: arrows turn, + / - zoom, Enter pokes, Escape goes back,
 * Tab / Shift+Tab step through planets. Reduced motion (the user's setting) starts the galaxy
 * still and moves the camera without easing.
 *
 * The view renders on demand: when nothing moves (paused clock, camera at rest, no show, nothing
 * building) it stops its frame loop, so an idle galaxy costs nothing. It also stops while the
 * canvas is off screen or the tab is hidden.
 */
import {
  Color,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  BufferGeometry,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  Quaternion,
  Raycaster,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  type Material,
} from 'three';
import { orbitPosition, validateGalaxy, type GalaxyRecipe } from '../core/galaxy';
import { familyLinks } from '../core/family';
import type { PlanetRecipe } from '../core/recipe';
import { HULL_RADIUS } from '../mixer/mix';
import {
  buildPlanet,
  hullRequest,
  paintedMaterials,
  type BuiltPlanet,
  type MaterialSource,
} from '../planet/build';
import { buildGround } from '../planet/ground';
import { makeSurface } from '../mixer/surface';
import { createPainter } from '../materials/client';
import { disposeMaterial } from '../materials/material';
import { createRenderer, type SharedRenderer } from '../view/renderer';
import { makeCenter, type Center } from './center';
import { dustRadius, makeDust, type Dust } from './dust';
import { makeFamilyLines, type FamilyLines } from './family-lines';
import { spriteCloud, type SpriteCloud } from './sprites';
import { assignLods, BUILT_CACHE, LruCache, NEAR_LIMIT, screenDiameter, type Lod } from './lod';

/** A planet's diameter in galaxy units (orbits are 3..90 units out). */
export const GALAXY_PLANET_SIZE = 0.8;
/** Texture and mesh detail for the three drawn levels. */
export const GALAXY_DETAIL = {
  mid: { hullTexture: 128, segments: 32 },
  near: { objectTexture: 128, hullTexture: 256, hullSegments: 64 },
  focus: { objectTexture: 256, hullTexture: 512, hullSegments: 96 },
} as const;
/** Hull-only planets kept painted (each a 128 × 64 texture). */
export const MID_CACHE = 64;
const FOV = 42;
/** Planet spin in the galaxy (radians per galaxy second). */
const SPIN = 0.35;

/** Options of `createGalaxyView()`: materials, backend, starting play state and event callbacks. */
export interface GalaxyViewOptions {
  /** How materials are painted (pass a worker-backed source for speed; default: main thread). */
  materials?: MaterialSource;
  /** Use the WebGL2 backend even where WebGPU exists. */
  forceWebGL?: boolean;
  /** Start with the clock running (default: true, false when the user prefers reduced motion). */
  playing?: boolean;
  /** Galaxy seconds per real second (default 1). */
  timeScale?: number;
  /** Called when the focus changes (-1: back to the overview). */
  onFocus?: (index: number) => void;
  /** Called when a show starts: `index` of the planet, or -1 for the centre. */
  onPoke?: (index: number) => void;
  /** A tap on a creature or the secret's keeper of the focused planet. */
  onTap?: (index: number, what: 'creature' | 'secret') => void;
  /** Called once a planet's secret opens (K7) — `secretFound` is remembered by the site. */
  onSecret?: (index: number, kind: string) => void;
  /** Planets whose secret was found before (indexes). */
  secretsFound?: readonly number[];
}

/** Numbers about the galaxy view right now: draw calls, triangles, levels, caches, frame time, memory. */
export interface GalaxyViewStats {
  drawCalls: number;
  triangles: number;
  /** Planets per level right now. */
  lods: Record<Lod, number>;
  /** Built (full) planets held, and hull-only planets held. */
  built: number;
  mids: number;
  /** Builds waiting or running. */
  queued: number;
  /** JS time of the last frame (update + render call), ms; `updateMs` is the update part. */
  frameMs: number;
  updateMs: number;
  /** Frames drawn since the view started. */
  frames: number;
  /** True while the frame loop runs (false = idle, nothing to draw). */
  running: boolean;
  /** GPU objects the renderer holds (they must not grow while the visitor flies around). */
  memory: { geometries: number; textures: number };
  backend: 'webgpu' | 'webgl2';
}

/** A running galaxy view: change the galaxy, fly to a planet, poke, play or pause, read stats, dispose. */
export interface GalaxyView {
  canvas: HTMLCanvasElement;
  readonly galaxy: GalaxyRecipe;
  /** Galaxy clock in seconds. */
  readonly time: number;
  readonly playing: boolean;
  readonly focused: number;
  /** Replaces the galaxy (validated; old planets are disposed). */
  setGalaxy(g: GalaxyRecipe): void;
  /** Flies to planet `index` (-1: back to the overview). */
  focus(index: number): void;
  /** The focused planet's show (if built), otherwise the centre's. Returns the show's length. */
  poke(): number;
  play(on: boolean): void;
  /** Jumps the galaxy clock (planets are placed from time, so any moment looks the same). */
  seek(t: number): void;
  /** Where planet `index` is now (galaxy units), for labels on a site. */
  planetPosition(index: number, out?: Vector3): Vector3 | null;
  /** Screen position (CSS px in the canvas) of planet `index`, or null when behind the camera. */
  planetOnScreen(index: number): { x: number; y: number; px: number } | null;
  stats(): GalaxyViewStats;
  /**
   * Frees every built planet and painted hull that is not on screen right now (for a site under
   * memory pressure, or before hiding the galaxy for a while). They are built again when needed.
   * A planet or hull still being made is dropped too: the promise resolves once that work has
   * let go of what it held, so memory counted after it is what the view really keeps.
   */
  releaseCaches(): Promise<void>;
  /** Draws one frame now (tests; the view draws by itself otherwise). Resolves after it. */
  frame(): void;
  resize(): void;
  dispose(): void;
}

interface PlanetState {
  index: number;
  lod: Lod;
  pos: Vector3;
  px: number;
  mid: Mesh | null;
  midLoading: boolean;
  /** The built planet drawn now (near or focus version), or null. */
  shown: BuiltPlanet | null;
}

/** A material with its textures (`Material.dispose()` alone leaves the maps on the GPU). */
function freeMaterial(m: Material): void {
  if (m instanceof MeshStandardMaterial) disposeMaterial(m);
  else m.dispose();
}

const prefersReducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The hull of a planet in the middle distance: the shared ball, or (0.4) a coarse drawing of its
 * own land and sea.
 */
function midPlanet(recipe: PlanetRecipe, mat: Material, ball: BufferGeometry): Mesh {
  if (!recipe.form && !recipe.terrain) return new Mesh(ball, mat);
  const g = buildGround(recipe, makeSurface(recipe), mat, { grid: 32, triangles: MID_GROUND });
  if (g.sea) g.land.add(g.sea);
  if (g.lava) g.land.add(g.lava);
  return g.land;
}
/** Most triangles of a planet's land and sea in the middle distance. */
const MID_GROUND = 5000;

/** Frees the geometry of a planet's own land, and its sea and lava. */
function freeGround(land: Mesh): void {
  land.geometry.dispose();
  for (const o of land.children as Mesh[]) {
    o.geometry.dispose();
    (o.material as Material).dispose();
  }
}

/** Camera elevation stays short of the poles (looking straight down flips the view). */
const clampEl = (x: number) => Math.max(-1.35, Math.min(1.35, x));
/** `to` shifted by whole turns to lie within half a turn of `from` (the camera takes the short way). */
const nearestAngle = (from: number, to: number) => to + Math.round((from - to) / (Math.PI * 2)) * Math.PI * 2;

/** Smooth step toward a target that does not depend on the frame rate. */
const ease = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);

/** Puts a galaxy view into `container` (a canvas that fills it) and starts drawing on demand. */
export async function createGalaxyView(
  container: HTMLElement,
  input: GalaxyRecipe,
  opts: GalaxyViewOptions = {},
): Promise<GalaxyView> {
  const r: SharedRenderer = await createRenderer({ forceWebGL: opts.forceWebGL === true });
  const { renderer } = r;
  renderer.shadowMap.enabled = false;
  renderer.setPixelRatio(Math.min(2, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1));
  const canvas = r.canvas;
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.touchAction = 'none';
  canvas.style.outline = 'none';
  container.appendChild(canvas);

  const materials = opts.materials ?? paintedMaterials(createPainter(undefined, 96));
  const reduced = prefersReducedMotion();
  const secrets = new Set(opts.secretsFound ?? []);

  const scene = new Scene();
  scene.background = new Color('#05060c');
  const camera = new PerspectiveCamera(FOV, 1, 0.05, 4000);
  const hemi = new HemisphereLight('#8ea0d8', '#1d1712', 0.55);
  const sun = new PointLight('#ffffff', 3, 0, 0);
  scene.add(hemi, sun);

  // --- camera rig: spherical around a target that eases toward its goal.
  const target = new Vector3();
  const goal = { target: new Vector3(), dist: 60, az: 0.6, el: 0.5 };
  let dist = 60;
  let az = 0.6;
  let el = 0.5;
  let overview = 60;

  // --- galaxy content (rebuilt by setGalaxy).
  let g: GalaxyRecipe = validateGalaxy(input).galaxy;
  let generation = 0;
  /** Bumped by releaseCaches(): work started before it is dropped when it finishes. */
  let releases = 0;
  /** Work in flight (a planet build, a hull's material), so releaseCaches() can wait for it. */
  const inFlight = new Set<Promise<unknown>>();
  const track = <T>(p: Promise<T>): Promise<T> => {
    inFlight.add(p);
    void p.finally(() => inFlight.delete(p)).catch(() => undefined);
    return p;
  };
  let center: Center | null = null;
  let dust: Dust | null = null;
  let orbitLines: LineSegments | null = null;
  let family: FamilyLines | null = null;
  let dots: InstancedMesh | null = null;
  let glows: SpriteCloud | null = null;
  let planets: PlanetState[] = [];
  const dotGeometry = new IcosahedronGeometry(1, 2);
  const midGeometry = new SphereGeometry(
    HULL_RADIUS,
    GALAXY_DETAIL.mid.segments,
    GALAXY_DETAIL.mid.segments / 2,
  );
  const planetScale = GALAXY_PLANET_SIZE / (2 * HULL_RADIUS);

  // Hull-only planets by index. An evicted one is taken off the scene and forgotten by its planet
  // (a stale mesh left in the scene would stay behind at an old position).
  const mids = new LruCache<number, Mesh>(MID_CACHE, (i, mesh) => {
    mesh.removeFromParent();
    if (mesh.geometry !== midGeometry) freeGround(mesh);
    freeMaterial(mesh.material as Material);
    const p = planets[i];
    if (p && p.mid === mesh) p.mid = null;
  });
  const midKeep = (): Set<number> => {
    const keep = new Set<number>();
    for (const p of planets) if (p.lod !== 'far') keep.add(p.index);
    return keep;
  };
  // Full planets by "index:level". Evicted ones are taken off the scene and disposed.
  const built = new LruCache<string, BuiltPlanet>(BUILT_CACHE, (_k, b) => {
    for (const p of planets) if (p.shown === b) p.shown = null;
    b.dispose();
  });
  const queue: { key: string; index: number; level: 'near' | 'focus' }[] = [];
  let building: string | null = null;

  let focused = -1;
  let clock = 0;
  let playing = opts.playing ?? !reduced;
  const timeScale = Math.max(0, Math.min(1000, opts.timeScale ?? 1));
  let disposed = false;
  let frames = 0;
  let frameMs = 0;
  let updateMs = 0;
  let lastDraw = { calls: 0, triangles: 0 };
  let dirty = true;
  let onScreen = true;
  let raf = 0;
  let last = 0;

  function setup(): void {
    generation++;
    overview = overviewDistance();
    if (focused < 0) goal.dist = overview;
    dist = focused < 0 ? overview : dist;
    canvas.setAttribute(
      'aria-label',
      g.name ? `Galaxy ${g.name}, ${g.orbits.length} planets` : `Galaxy with ${g.orbits.length} planets`,
    );

    center = makeCenter(g.center, g.seed);
    scene.add(center.object);
    sun.color.copy(center.light.color);
    sun.intensity = center.light.intensity * 1.25;

    const small = Math.min(container.clientWidth || 800, container.clientHeight || 600) < 520;
    dust = makeDust(g, { count: small ? 3200 : 5200, stars: small ? 1100 : 1600 });
    scene.add(dust.object, dust.stars);

    // Orbits: one line set for all (64 segments each).
    const seg = 64;
    const pts: number[] = [];
    // A family tree has many planets on one ring: its line is drawn once.
    const lines = g.family ? [...new Map(g.orbits.map((o) => [`${o.r}:${o.tilt}`, o])).values()] : g.orbits;
    for (const o of lines) {
      const ti = o.tilt * Math.PI * 2;
      for (let k = 0; k < seg; k++) {
        for (const a of [(k / seg) * Math.PI * 2, ((k + 1) / seg) * Math.PI * 2]) {
          const z0 = Math.sin(a) * o.r;
          pts.push(Math.cos(a) * o.r, -z0 * Math.sin(ti), z0 * Math.cos(ti));
        }
      }
    }
    const lg = new BufferGeometry();
    lg.setAttribute('position', new Float32BufferAttribute(pts, 3));
    orbitLines = new LineSegments(
      lg,
      // Many orbits overlap: the more there are, the fainter each line, so the sum stays calm.
      new LineBasicMaterial({
        color: new Color(g.dust.tint).lerp(new Color('#ffffff'), 0.3),
        transparent: true,
        opacity: 0.12 * Math.sqrt(Math.min(1, 8 / Math.max(1, lines.length))),
        depthWrite: false,
      }),
    );
    orbitLines.name = 'orbits';
    scene.add(orbitLines);

    const n = g.orbits.length;
    // Far planets: one instanced mesh. Flat colour (a few pixels wide, light does not read).
    const dotMesh = new InstancedMesh(
      dotGeometry,
      new MeshBasicMaterial({ color: '#ffffff' }),
      Math.max(1, n),
    );
    dots = dotMesh;
    dotMesh.name = 'planet-dots';
    dotMesh.count = n;
    dotMesh.frustumCulled = false;
    const c = new Color();
    const glowPos = new Float32Array(Math.max(1, n) * 3);
    const glowCol = new Float32Array(Math.max(1, n) * 3);
    planets = g.orbits.map((o, i): PlanetState => {
      c.set(o.planet.palette.main);
      dotMesh.setColorAt(i, c);
      c.lerp(new Color(o.planet.palette.accent), 0.4);
      glowCol.set([c.r * 0.8, c.g * 0.8, c.b * 0.8], i * 3);
      return { index: i, lod: 'far', pos: new Vector3(), px: 0, mid: null, midLoading: false, shown: null };
    });
    if (dotMesh.instanceColor) dotMesh.instanceColor.needsUpdate = true;
    scene.add(dotMesh);
    glows = spriteCloud(glowPos, glowCol, { size: GALAXY_PLANET_SIZE * 2.6, opacity: 0.7 });
    glows.object.count = n;
    glows.object.name = 'planet-glows';
    scene.add(glows.object);
    const links = g.family ? familyLinks(g.orbits.map((o) => o.planet)) : [];
    if (links.length) {
      // Dark planets get lines light enough to see on the night sky.
      const light = g.orbits.map((o) => {
        const c = new Color(o.planet.palette.accent);
        const { h, s, l } = c.getHSL({ h: 0, s: 0, l: 0 });
        return c.setHSL(h, s, Math.max(0.55, l));
      });
      family = makeFamilyLines(links, light);
      scene.add(family.object);
    }
    dirty = true;
  }

  /** Distance at which the whole galaxy (orbits and dust) fits the view, for its shape. */
  function overviewDistance(): number {
    const R = dustRadius(g) * 0.92;
    const half = Math.tan((FOV * Math.PI) / 360);
    const aspect = camera.aspect > 0 ? camera.aspect : 1;
    // Seen from above at the default tilt the disc is as wide as it is round, and flatter in height.
    return Math.max(R / (half * aspect), (R * 0.62) / half) + 4;
  }

  function teardown(): void {
    queue.length = 0;
    built.clear();
    mids.clear();
    center?.dispose();
    dust?.dispose();
    dust?.stars.removeFromParent();
    if (orbitLines) {
      orbitLines.geometry.dispose();
      (orbitLines.material as Material).dispose();
      orbitLines.removeFromParent();
    }
    if (dots) {
      (dots.material as Material).dispose();
      dots.dispose();
      dots.removeFromParent();
    }
    glows?.dispose();
    family?.dispose();
    family = null;
    center = null;
    dust = null;
    orbitLines = null;
    dots = null;
    glows = null;
    planets = [];
  }

  // --- building -------------------------------------------------------------------------------

  function wantBuild(index: number, level: 'near' | 'focus'): void {
    const key = `${index}:${level}`;
    if (built.has(key) || building === key || queue.some((q) => q.key === key)) return;
    queue.push({ key, index, level });
    // The focused planet first, then bigger on screen first.
    queue.sort(
      (a, b) =>
        (b.level === 'focus' ? 1 : 0) - (a.level === 'focus' ? 1 : 0) ||
        (planets[b.index]?.px ?? 0) - (planets[a.index]?.px ?? 0),
    );
    void pump();
  }

  async function pump(): Promise<void> {
    if (building || disposed) return;
    // Drop requests nobody needs any more (zoomed away while they waited).
    for (let k = queue.length - 1; k >= 0; k--) {
      const q = queue[k]!;
      const p = planets[q.index];
      const need = p && (q.level === 'focus' ? focused === q.index : p.lod === 'near' || p.lod === 'focus');
      if (!need) queue.splice(k, 1);
    }
    const job = queue.shift();
    if (!job) return;
    building = job.key;
    const gen = generation;
    const rel = releases;
    const stale = () => disposed || gen !== generation || rel !== releases;
    let done!: () => void;
    void track(new Promise<void>((res) => (done = res)));
    try {
      const o = g.orbits[job.index]!;
      const d = GALAXY_DETAIL[job.level];
      const b = await buildPlanet(o.planet, {
        materials,
        objectTexture: d.objectTexture,
        hullTexture: d.hullTexture,
        hullSegments: d.hullSegments,
        secretFound: secrets.has(job.index),
        calmEvents: reduced,
        onSecret: (kind) => {
          secrets.add(job.index);
          opts.onSecret?.(job.index, kind);
        },
      });
      if (stale()) {
        b.dispose();
        return;
      }
      b.object.scale.setScalar(planetScale);
      b.object.name = `planet:${job.index}`;
      b.setNight(0);
      // Compile its shaders before it is shown, so the first frame with it does not stall.
      await renderer.compileAsync(b.object, camera, scene);
      if (stale()) {
        b.dispose();
        return;
      }
      built.set(job.key, b, keepKeys());
      dirty = true;
      wake();
    } catch {
      // A planet that cannot be built stays a hull or a dot; the galaxy goes on.
    } finally {
      building = null;
      done();
      if (!disposed) void pump();
    }
  }

  function keepKeys(): Set<string> {
    const keep = new Set<string>();
    for (const p of planets) {
      if (p.lod === 'near' || p.lod === 'focus') keep.add(`${p.index}:near`);
      if (p.lod === 'focus') keep.add(`${p.index}:focus`);
    }
    return keep;
  }

  function wantMid(p: PlanetState): void {
    const cached = mids.get(p.index);
    if (cached) {
      p.mid = cached;
      return;
    }
    if (p.midLoading) return;
    p.midLoading = true;
    const gen = generation;
    const rel = releases;
    const o = g.orbits[p.index]!;
    // Recipes inside a validated galaxy are already validated planets.
    void track(materials(hullRequest(o.planet, GALAXY_DETAIL.mid.hullTexture)))
      .then((mat) => {
        if (disposed || gen !== generation || rel !== releases) {
          freeMaterial(mat);
          return;
        }
        const mesh = midPlanet(o.planet, mat, midGeometry);
        mesh.name = `planet-hull:${p.index}`;
        mesh.scale.setScalar(planetScale);
        mids.set(p.index, mesh, midKeep());
        p.mid = mesh;
        dirty = true;
        wake();
      })
      .catch(() => undefined)
      .finally(() => {
        p.midLoading = false;
      });
  }

  // --- per-frame ------------------------------------------------------------------------------

  const tmp: [number, number, number] = [0, 0, 0];
  const m4 = new Matrix4();
  const q0 = new Quaternion();
  const s0 = new Vector3();
  const zero = new Vector3(0, 0, 0);
  const fwd = new Vector3();
  const v = new Vector3();
  const lodCount = (): Record<Lod, number> => {
    const out: Record<Lod, number> = { far: 0, mid: 0, near: 0, focus: 0 };
    for (const p of planets) out[p.lod]++;
    return out;
  };

  function viewHeight(): number {
    return Math.max(1, container.clientHeight || canvas.clientHeight || 600);
  }

  function placeCamera(dt: number, instant: boolean): boolean {
    if (focused >= 0 && planets[focused]) goal.target.copy(planets[focused]!.pos);
    const k = instant || reduced ? 1 : ease(dt, 3.2);
    const before = dist + az + el + target.x + target.y + target.z;
    target.lerp(goal.target, k);
    dist += (goal.dist - dist) * k;
    az += (goal.az - az) * (instant || reduced ? 1 : ease(dt, 10));
    el += (goal.el - el) * (instant || reduced ? 1 : ease(dt, 10));
    const ce = Math.cos(el);
    camera.position.set(
      target.x + Math.sin(az) * ce * dist,
      target.y + Math.sin(el) * dist,
      target.z + Math.cos(az) * ce * dist,
    );
    camera.near = Math.max(0.02, dist * 0.01);
    camera.far = Math.max(4000, dist * 40);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    const after = dist + az + el + target.x + target.y + target.z;
    return (
      Math.abs(after - before) > 1e-5 ||
      Math.abs(goal.dist - dist) > 1e-4 ||
      target.distanceToSquared(goal.target) > 1e-8
    );
  }

  function step(dt: number): boolean {
    if (!dots || !glows || !center || !dust) return false;
    let moving = false;
    if (playing && timeScale > 0) {
      clock += dt * timeScale;
      moving = true;
    }
    // Planet positions from the clock (exact maths: the same in every browser).
    for (const p of planets) {
      orbitPosition(g, g.orbits[p.index]!, clock, tmp);
      p.pos.set(tmp[0], tmp[1], tmp[2]);
    }
    if (placeCamera(dt, false)) moving = true;

    // Screen sizes → levels.
    camera.getWorldDirection(fwd);
    const H = viewHeight();
    for (const p of planets) {
      v.copy(p.pos).sub(camera.position);
      const d = v.length();
      const ahead = v.dot(fwd) > 0;
      p.px = ahead ? screenDiameter(GALAXY_PLANET_SIZE, d, camera.fov, H) : 0;
    }
    const lods = assignLods(
      planets.map((p) => ({ px: p.px, current: p.lod })),
      focused,
      NEAR_LIMIT,
    );

    // Apply levels.
    const glowArr = glows.positions.array as Float32Array;
    for (const p of planets) {
      p.lod = lods[p.index]!;
      let showDot = p.lod === 'far';
      let showMid = false;
      let showBuilt: BuiltPlanet | null = null;
      if (p.lod === 'mid') {
        wantMid(p);
        showMid = !!p.mid;
        showDot = !showMid;
      } else if (p.lod === 'near' || p.lod === 'focus') {
        const level = p.lod;
        if (level === 'focus') wantBuild(p.index, 'focus');
        wantBuild(p.index, 'near');
        showBuilt =
          (level === 'focus' ? built.get(`${p.index}:focus`) : undefined) ??
          built.get(`${p.index}:near`) ??
          null;
        if (!showBuilt) {
          wantMid(p);
          showMid = !!p.mid;
          showDot = !showMid;
        }
      }
      // Dot
      if (showDot) {
        const s = GALAXY_PLANET_SIZE / 2;
        m4.compose(p.pos, q0, s0.set(s, s, s));
      } else m4.compose(zero, q0, s0.set(0, 0, 0));
      dots.setMatrixAt(p.index, m4);
      glowArr[p.index * 3] = p.pos.x;
      glowArr[p.index * 3 + 1] = p.pos.y;
      glowArr[p.index * 3 + 2] = p.pos.z;
      // Hull only
      if (p.mid) {
        if (showMid) {
          if (!p.mid.parent) scene.add(p.mid);
          p.mid.position.copy(p.pos);
          p.mid.rotation.y = clock * SPIN;
        } else if (p.mid.parent) p.mid.removeFromParent();
      }
      // Full planet
      if (p.shown && p.shown !== showBuilt) {
        p.shown.object.removeFromParent();
        p.shown = null;
      }
      if (showBuilt) {
        if (!showBuilt.object.parent) scene.add(showBuilt.object);
        p.shown = showBuilt;
        showBuilt.object.position.copy(p.pos);
        showBuilt.object.rotation.y = clock * SPIN;
        const live = p.lod === 'focus' || playing;
        if (showBuilt.update(dt, camera, live && !reduced, dt)) moving = true;
        if (showBuilt.showing) moving = true;
      }
    }
    dots.instanceMatrix.needsUpdate = true;
    glows.positions.needsUpdate = true;
    // Glows keep far planets findable: never smaller than a few pixels, whatever the distance.
    glows.setSize(Math.max(GALAXY_PLANET_SIZE * 2.6, dist * 0.016));
    // Keep LRU caches inside their limits, never dropping what is on screen.
    built.trim(keepKeys());
    mids.trim(midKeep());

    family?.update((i) => planets[i]!.pos, camera, clock, focused);
    center.update(clock);
    if (center.tick(dt)) moving = true;
    dust.update(clock);
    // Close up, dust dots would be big soft blobs in front of the planet: thin them out.
    dust.setOpacity(Math.max(0.18, Math.min(1, (dist / overview) * 2.5)));
    dust.stars.position.copy(camera.position);
    if (building || queue.length) moving = true;
    return moving;
  }

  function draw(dt: number): boolean {
    const t0 = performance.now();
    const moving = step(dt);
    updateMs = performance.now() - t0;
    renderer.render(scene, camera);
    frameMs = performance.now() - t0;
    frames++;
    const info = renderer.info.render as unknown as {
      drawCalls?: number;
      calls?: number;
      triangles?: number;
    };
    lastDraw = { calls: info.drawCalls ?? info.calls ?? 0, triangles: info.triangles ?? 0 };
    return moving;
  }

  function loop(t: number): void {
    raf = 0;
    if (disposed) return;
    const dt = last ? Math.min(0.25, Math.max(0, (t - last) / 1000)) : 0;
    last = t;
    dirty = false;
    const moving = draw(dt);
    if (moving || dirty) schedule();
    else last = 0;
  }

  function schedule(): void {
    if (raf || disposed || !onScreen || (typeof document !== 'undefined' && document.hidden)) return;
    raf = requestAnimationFrame(loop);
  }

  function wake(): void {
    dirty = true;
    schedule();
  }

  // --- input ----------------------------------------------------------------------------------

  const pointers = new Map<number, { x: number; y: number }>();
  let downAt = { x: 0, y: 0, t: 0 };
  let pinch = 0;

  const onDown = (e: PointerEvent) => {
    canvas.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = Math.hypot(a!.x - b!.x, a!.y - b!.y);
    }
  };
  const onMove = (e: PointerEvent) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    pointers.set(e.pointerId, cur);
    if (pointers.size === 1) {
      goal.az -= ((cur.x - prev.x) / Math.max(200, canvas.clientWidth)) * Math.PI * 1.4;
      goal.el = clampEl(goal.el + ((cur.y - prev.y) / Math.max(200, canvas.clientHeight)) * Math.PI * 0.9);
      wake();
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      if (pinch > 0 && d > 0) zoomBy(pinch / d);
      pinch = d;
    }
  };
  const onUp = (e: PointerEvent) => {
    const was = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = 0;
    if (!was || pointers.size > 0) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
    if (moved < 6 && performance.now() - downAt.t < 450) tapAt(e.clientX, e.clientY);
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    zoomBy(Math.exp(Math.max(-1, Math.min(1, e.deltaY / 400))));
  };
  const onKey = (e: KeyboardEvent) => {
    const k = e.key;
    let used = true;
    if (k === 'ArrowLeft') goal.az += 0.15;
    else if (k === 'ArrowRight') goal.az -= 0.15;
    else if (k === 'ArrowUp') goal.el = clampEl(goal.el + 0.1);
    else if (k === 'ArrowDown') goal.el = clampEl(goal.el - 0.1);
    else if (k === '+' || k === '=') zoomBy(0.8);
    else if (k === '-' || k === '_') zoomBy(1.25);
    else if (k === 'Escape') view.focus(-1);
    else if (k === 'Enter' || k === ' ') view.poke();
    else if (k === 'Tab' && planets.length) {
      // Step through planets; leave the canvas after the last one.
      const nextIndex = focused + (e.shiftKey ? -1 : 1);
      if (nextIndex < -1 || nextIndex >= planets.length) used = false;
      else view.focus(nextIndex);
    } else used = false;
    if (used) {
      e.preventDefault();
      wake();
    }
  };

  function zoomBy(f: number): void {
    const min = focused >= 0 ? GALAXY_PLANET_SIZE * 1.6 : 4;
    const max = overview * 2.2;
    goal.dist = Math.max(min, Math.min(max, goal.dist * f));
    wake();
  }

  const ray = new Raycaster();
  const ndc = new Vector2();
  function tapAt(clientX: number, clientY: number): void {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    // A tap on the focused planet's own objects (a creature, the secret's keeper) comes first.
    const f = focused >= 0 ? planets[focused] : undefined;
    if (f?.shown) {
      ndc.set((x / rect.width) * 2 - 1, -(y / rect.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      f.shown.object.updateMatrixWorld(true);
      const hit = f.shown.pick(ray);
      if (hit) {
        const what = f.shown.tap(hit.id);
        if (what) {
          opts.onTap?.(focused, what);
          wake();
          return;
        }
        view.poke();
        return;
      }
    }
    let best = -1;
    let bestD = Infinity;
    for (const p of planets) {
      const s = view.planetOnScreen(p.index);
      if (!s) continue;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d <= Math.max(16, s.px / 2 + 8) && d < bestD) {
        best = p.index;
        bestD = d;
      }
    }
    if (best >= 0) {
      if (best === focused) view.poke();
      else view.focus(best);
      return;
    }
    const c = project(zero);
    if (
      c &&
      Math.hypot(c.x - x, c.y - y) <
        Math.max(28, screenDiameter(2.4, camera.position.length(), camera.fov, viewHeight()) / 2)
    ) {
      if (focused >= 0) view.focus(-1);
      pokeCenter();
      return;
    }
    if (focused >= 0) view.focus(-1);
  }

  function project(p: Vector3): { x: number; y: number } | null {
    v.copy(p).project(camera);
    if (v.z < -1 || v.z > 1) return null;
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h };
  }

  function pokeCenter(): number {
    if (!center) return 0;
    opts.onPoke?.(-1);
    const len = center.poke();
    wake();
    return len;
  }

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('keydown', onKey);

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => view.resize()) : null;
  ro?.observe(container);
  const io =
    typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => {
          onScreen = entries.some((e) => e.isIntersecting);
          if (onScreen) wake();
        })
      : null;
  io?.observe(canvas);
  const onVisibility = () => {
    if (!document.hidden) {
      last = 0;
      wake();
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  const view: GalaxyView = {
    canvas,
    get galaxy() {
      return g;
    },
    get time() {
      return clock;
    },
    get playing() {
      return playing;
    },
    get focused() {
      return focused;
    },
    setGalaxy(next) {
      teardown();
      g = validateGalaxy(next).galaxy;
      focused = -1;
      goal.target.set(0, 0, 0);
      setup();
      goal.dist = overview;
      placeCamera(0, true);
      wake();
    },
    focus(index) {
      const i = Number.isInteger(index) && index >= 0 && index < planets.length ? index : -1;
      if (i === focused) return;
      focused = i;
      if (i >= 0) {
        goal.dist = GALAXY_PLANET_SIZE * 4.2;
        goal.el = clampEl(Math.max(0.15, goal.el * 0.6));
        // Look from the centre's side (a little off it), so the planet's day side faces us.
        const p = planets[i]!;
        const toSun = Math.atan2(-p.pos.x, -p.pos.z);
        goal.az = nearestAngle(az, toSun + 0.55);
      } else {
        goal.target.set(0, 0, 0);
        goal.dist = overview;
      }
      opts.onFocus?.(i);
      wake();
    },
    poke() {
      const p = focused >= 0 ? planets[focused] : undefined;
      if (p?.shown && p.shown.showLength > 0) {
        opts.onPoke?.(p.index);
        const len = p.shown.poke();
        wake();
        return len;
      }
      return pokeCenter();
    },
    play(on) {
      playing = on;
      wake();
    },
    seek(t) {
      clock = Number.isFinite(t) ? Math.max(0, t) : 0;
      wake();
    },
    planetPosition(index, out = new Vector3()) {
      const o = g.orbits[index];
      if (!o) return null;
      orbitPosition(g, o, clock, tmp);
      return out.set(tmp[0], tmp[1], tmp[2]);
    },
    planetOnScreen(index) {
      const p = planets[index];
      if (!p) return null;
      const s = project(p.pos);
      return s ? { ...s, px: p.px } : null;
    },
    stats() {
      return {
        drawCalls: lastDraw.calls,
        triangles: lastDraw.triangles,
        lods: lodCount(),
        built: built.size,
        mids: mids.size,
        queued: queue.length + (building ? 1 : 0),
        frameMs,
        updateMs,
        frames,
        running: raf !== 0,
        memory: {
          geometries: (renderer.info.memory as { geometries?: number }).geometries ?? 0,
          textures: (renderer.info.memory as { textures?: number }).textures ?? 0,
        },
        backend: r.backend,
      };
    },
    async releaseCaches() {
      queue.length = 0;
      releases++;
      const keepBuilt = keepKeys();
      for (const k of built.keys()) if (!keepBuilt.has(k)) built.delete(k);
      const keepMid = midKeep();
      for (const k of mids.keys()) if (!keepMid.has(k)) mids.delete(k);
      // Work started before this drops what it made when it ends (see `releases`).
      await Promise.allSettled(inFlight);
      wake();
    },
    frame() {
      draw(0);
    },
    resize() {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const before = overview;
      overview = overviewDistance();
      if (focused < 0 && Math.abs(goal.dist - before) < 1e-6) goal.dist = overview;
      wake();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      ro?.disconnect();
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('keydown', onKey);
      teardown();
      dotGeometry.dispose();
      midGeometry.dispose();
      hemi.dispose();
      sun.dispose();
      void renderer.dispose();
      canvas.remove();
    },
  };

  setup();
  view.resize();
  goal.dist = overview;
  placeCamera(0, true);
  wake();
  return view;
}
