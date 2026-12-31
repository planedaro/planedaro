/**
 * `<planedaro-planet>`: a planet on any web page in one line (K8).
 *
 *   <planedaro-planet code="p2.…" spin></planedaro-planet>
 *   <planedaro-planet src="/planets/lantern.planet.json" living lang="en"></planedaro-planet>
 *
 * Attributes
 *   code     share code or link (wins over src)
 *   src      URL of a .planet.json, a planet PNG or a GLB made by the kit
 *   spin     turns slowly (one turn a minute); off when the visitor asks for reduced motion
 *   living   plays the planet's clock: dwellers walk, lamps flicker (also off for reduced motion)
 *   lang     "tr" or "en" (default: the page's lang, else en): label, status and card language
 *   mood     overrides the recipe's mood (e.g. "night-lamp"); `night` is short for night-lamp
 *   detail   "low", "medium" or "high" texture detail; default picks by page and size
 *   editing  hands the pointer to an editor (K12b): a tap no longer pokes, and every pointer
 *            down / move / up / cancel on the planet is sent as an `edit-pointer` event first.
 *            A listener that calls `preventDefault()` on a "down" owns that pointer: the planet
 *            does not turn while it moves. Pair it with `rayAt()`, `overlay` and `redraw()`, or
 *            with `createEditGestures()` from `@planedaro/kit/planet`.
 *   zoomable lets the visitor come closer (0.2.1): mouse wheel, two fingers, + / − keys, 0 back.
 *            Off by default, so a planet in a page never takes the page's scroll.
 *
 * Events: `ready` {name, triangles, warnings}, `poke` {length}, `secret` {kind}, `failed` {message}
 * (not "error": that name is taken by the DOM's ErrorEvent, which would mistype listeners),
 * `edit-pointer` {phase, pointerId, isPrimary, clientX, clientY} with `editing` only.
 * Methods: poke(), toPng(opts), toGlb(), cardSvg(opts), cardPng(opts), rayAt(x, y), groundAt(x, y),
 * redraw(), studio();
 * properties recipe, built, overlay, zoom.
 *
 * Every element draws with the page's one shared renderer (see view/renderer.ts) and the shared
 * frame loop (view/loop.ts): 40 planets on a page use one GPU context, at most six move at once.
 * A planet is built only when it first comes near the screen.
 */
import { Group, Matrix4, Raycaster, Vector2 } from 'three';
import { toLonLat } from '../core/sphere';
import { groundHit } from '../planet/stand';
import { derive } from '../core/derive';
import { readPlanet, planetFileNames } from '../core/file';
import { encodePlanet } from '../core/codec';
import type { PlanetRecipe } from '../core/recipe';
import { en, tr, type Locale } from '../locales/index';
import { birthCardSvg, type BirthCardOptions } from '../card/index';
import { buildPlanet, type BuiltPlanet } from '../planet/build';
import { toGlb, type GlbStats } from '../export/glb';
import { createStage, type Stage } from '../view/stage';
import {
  drawInto,
  releaseSharedRenderer,
  rendererIsCold,
  sharedRenderer,
  sharedRendererWork,
  type SharedRenderer,
} from '../view/renderer';
import { createStudio, type PlanetStudio } from '../view/studio';
import { addView, removeView, wake, type LoopView } from '../view/loop';
import { frameEnds, gpuCaughtUp } from '../view/pace';
import { cardPng, planetPng, pngDataUrl, type PlanetPngOptions } from '../view/image';
import { elementMaterials } from './painter';

/** Texture detail of a planet element: low, medium or high. */
export type Detail = 'low' | 'medium' | 'high';

/** Texture sizes and shadow size per detail level. */
export const DETAIL: Record<
  Detail,
  { objectTexture: number; hullTexture: number; shadow: number; hullSegments: number }
> = {
  low: { objectTexture: 128, hullTexture: 256, shadow: 1024, hullSegments: 64 },
  medium: { objectTexture: 256, hullTexture: 512, shadow: 1024, hullSegments: 96 },
  high: { objectTexture: 512, hullTexture: 1024, shadow: 2048, hullSegments: 128 },
};

const TEXT = {
  tr: { loading: 'gezegen hazırlanıyor…', failed: 'gezegen açılamadı', empty: 'gezegen yok' },
  en: { loading: 'preparing the planet…', failed: 'the planet could not be opened', empty: 'no planet' },
} as const;

const OBSERVED = [
  'code',
  'src',
  'spin',
  'living',
  'lang',
  'mood',
  'night',
  'detail',
  'editing',
  'zoomable',
] as const;

/**
 * How close `zoomable` lets the camera come: 1 is the standard view (the whole planet), 2 halves
 * the distance: the ground fills the view and buildings show their windows. Closer than that the
 * camera looks straight down onto the roofs and tall objects leave the picture.
 */
export const PLANET_ZOOM = { min: 1, max: 2 } as const;

/** Detail of the `edit-pointer` event (`editing` only): one pointer on the planet, in client pixels. */
export interface EditPointerDetail {
  phase: 'down' | 'move' | 'up' | 'cancel';
  pointerId: number;
  isPrimary: boolean;
  clientX: number;
  clientY: number;
}

const css = `
:host { display: inline-block; position: relative; width: 320px; height: 320px; contain: content; outline: none; }
:host([hidden]) { display: none; }
canvas { display: block; width: 100%; height: 100%; touch-action: pan-y; cursor: grab; border-radius: inherit; }
canvas.drag { cursor: grabbing; }
:host([editing]) canvas { touch-action: none; cursor: default; }
:host(:focus-visible) canvas { outline: 2px solid #ffd27a; outline-offset: 2px; }
[part=status] { position: absolute; inset: 0; display: grid; place-items: center; font: 14px/1.4 system-ui, sans-serif;
  color: #c9d2e8; text-align: center; padding: 1em; pointer-events: none; }
[part=status]:empty { display: none; }
`;

const reducedMotion = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

let instances = 0;

/**
 * At most two planets build at the same time. Building is mostly painting (CPU); with forty
 * elements all starting together every planet would appear only at the very end. A queue lets
 * the first ones (the first to come on screen) appear in seconds while the rest follow.
 */
const BUILD_SLOTS = 2;
let building = 0;
const waiting: (() => void)[] = [];
async function buildSlot<T>(job: () => Promise<T>): Promise<T> {
  if (building >= BUILD_SLOTS) await new Promise<void>((ok) => waiting.push(ok));
  building++;
  try {
    return await job();
  } finally {
    building--;
    waiting.shift()?.();
  }
}

/** Page-wide settings for every `<planedaro-planet>`; call before the first element is built. */
export interface ElementConfig {
  /** Draw with WebGL 2 even where WebGPU exists (tests, or a site that saw WebGPU trouble). */
  forceWebGL?: boolean;
}
const config: ElementConfig = {};

/** Settings for every planet and galaxy element on the page (e.g. `forceWebGL`). Call before the first element is built. */
export function configurePlanetElements(c: ElementConfig): void {
  Object.assign(config, c);
}

/** The configured backend choice (shared with `<planedaro-galaxy>`). */
export function configuredForceWebGL(): boolean {
  return config.forceWebGL === true;
}

/** The `<planedaro-planet>` element: a planet from a share code, link or file, drawn with the page's shared renderer. */
export class PlanedaroPlanet extends HTMLElement {
  static get observedAttributes(): readonly string[] {
    return OBSERVED;
  }

  #canvas: HTMLCanvasElement;
  #ctx: CanvasRenderingContext2D | null;
  #status: HTMLElement;
  #recipe: PlanetRecipe | null = null;
  #built: BuiltPlanet | null = null;
  /**
   * The planet drawn last, off the stage but not disposed until its successor is drawn. The
   * renderer drops a shader program with its last user, so disposing first made every small edit
   * compile and link the same programs again.
   */
  #previous: BuiltPlanet | null = null;
  /** True once the planet of the current recipe is compiled and `ready` was sent; `built` is null until then. */
  #ready = false;
  #stage: Stage | null = null;
  #renderer: SharedRenderer | null = null;
  #holdsRenderer = false;
  /** Stops the build in progress (the element was removed or got a new planet). */
  #abort: AbortController | null = null;
  /** The renderer this element is waiting for (one request, however many builds ask). */
  #rendererReady: Promise<SharedRenderer> | null = null;
  /** True from the first connection until the element has left the page for good (see `#leave`). */
  #alive = false;
  /** Attributes changed while the element was off the page in the middle of a move. */
  #missed = new Set<string>();
  #onScreen = false;
  #wantBuild = false;
  #loadId = 0;
  #observer: IntersectionObserver | null = null;
  #resize: ResizeObserver | null = null;
  #turn = 0;
  #drag: { x: number; y: number; t: number; turn: number; moved: boolean } | null = null;
  #hover = false;
  #zoom: number = PLANET_ZOOM.min;
  /** Pointers on the planet that no editor took, for a two-finger pinch (`zoomable`). */
  #touches = new Map<number, { x: number; y: number }>();
  /** Finger distance at the last pinch step, 0 when no pinch is going on. */
  #pinch = 0;
  /**
   * Seconds of the poke show (or a creature's hop) still to play. Counted in played time, not on
   * the clock: on a slow device, or after a hidden tab, the show goes on to its end instead of
   * stopping in the middle of an event.
   */
  #pokeLeft = 0;
  #secretFound = false;
  #view: LoopView;
  /** 0.4: set while a studio has the planet (from the moment it is asked for). */
  #held: { built: BuiltPlanet } | null = null;
  #studio: PlanetStudio | null = null;
  /** Drawn over the planet and turned with it; never part of a picture or a model. */
  #overlay = new Group();

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = css;
    this.#canvas = document.createElement('canvas');
    this.#canvas.setAttribute('part', 'canvas');
    this.#ctx = this.#canvas.getContext('2d');
    this.#status = document.createElement('div');
    this.#status.setAttribute('part', 'status');
    this.#status.setAttribute('aria-hidden', 'true');
    root.append(style, this.#canvas, this.#status);
    this.#overlay.name = 'planet-overlay';
    this.#overlay.matrixAutoUpdate = false;
    // Arrow functions keep `this` (the element), so the loop can call them as plain functions.
    this.#view = {
      dirty: true,
      visible: () =>
        this.#onScreen &&
        this.#built !== null &&
        !this.#held &&
        (typeof document === 'undefined' || !document.hidden),
      wantsMotion: () => this.#wantsMotion(),
      priority: () => (this.#pokeLeft > 0 ? 2 : this.#hover || this.#drag ? 1 : 0),
      frame: (dt, live) => {
        // Not while its shaders are still being compiled: drawing then would hold the page up for them.
        if (this.#ready) this.#frame(dt, live);
      },
    };
    this.#bindInput();
  }

  // --- public API -------------------------------------------------------------------------

  /**
   * How close the camera is: 1 is the standard view, up to `PLANET_ZOOM.max`. The visitor
   * changes it with `zoomable`; a page can set it either way (it is clamped, and kept when
   * another planet is shown).
   */
  get zoom(): number {
    return this.#zoom;
  }
  set zoom(value: number) {
    this.#setZoom(value);
  }

  /** The planet's recipe once loaded (validated), else null. */
  get recipe(): PlanetRecipe | null {
    return this.#recipe;
  }

  /** The built planet (three.js object and controls) once ready, else null. */
  get built(): BuiltPlanet | null {
    return this.#ready ? this.#built : null;
  }

  /**
   * A group drawn over the planet that turns with it, in the planet's own space (an editor's
   * selection ring, a dragged ghost). It is kept across rebuilds and is never part of `toPng()`,
   * `toGlb()` or the cards. What you add stays yours to dispose.
   */
  get overlay(): Group {
    return this.#overlay;
  }

  /**
   * A ray from the camera through a point of the page (client pixels), for picking with
   * `built.pick()`; null before the planet is ready. The planet's pose is brought up to date first.
   */
  rayAt(clientX: number, clientY: number, target = new Raycaster()): Raycaster | null {
    const built = this.built;
    const stage = this.#stage;
    if (!built || !stage) return null;
    const rect = this.#canvas.getBoundingClientRect();
    built.object.rotation.y = this.#turn;
    built.object.updateMatrixWorld(true);
    target.setFromCamera(
      new Vector2(
        ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
        -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1,
      ),
      stage.camera,
    );
    return target;
  }

  /**
   * The ground (recipe coordinates [lon, lat]) under a point of the page (client pixels), or null
   * when it misses the planet. Unlike `rayAt()` it answers while a changed recipe is being built:
   * the ground sphere and the turn stay the same, so a line drawn on the planet still on show
   * lands where the visitor sees it.
   */
  groundAt(clientX: number, clientY: number): [number, number] | null {
    const built = this.#built;
    const stage = this.#stage;
    if (!built || !stage) return null;
    const rect = this.#canvas.getBoundingClientRect();
    built.object.rotation.y = this.#turn;
    built.object.updateMatrixWorld(true);
    const ray = new Raycaster();
    ray.setFromCamera(
      new Vector2(
        ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
        -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1,
      ),
      stage.camera,
    );
    const local = ray.ray.clone().applyMatrix4(new Matrix4().copy(built.object.matrixWorld).invert());
    const hit = groundHit(local, built.surface);
    if (!hit) return null;
    hit.normalize();
    return toLonLat([hit.x, hit.y, hit.z]);
  }

  /** Asks for one new frame (after changing `overlay` or the built planet by hand). */
  redraw(): void {
    this.#view.dirty = true;
    wake();
  }

  /** Shows a recipe directly (instead of the code / src attributes). */
  async show(recipe: PlanetRecipe): Promise<void> {
    const r = await readPlanet(JSON.stringify(recipe));
    if (!r) throw new Error('planedaro: not a planet recipe');
    await this.#use(r.recipe, r.warnings, ++this.#loadId);
  }

  /** Starts the planet's poke show; returns its length in seconds (0 if not ready). */
  poke(): number {
    if (!this.#built || this.#held) return 0;
    const length = this.#built.poke();
    this.#pokeLeft = length + 0.3;
    this.#emit('poke', { length });
    this.#view.dirty = true;
    wake();
    return length;
  }

  /** Planet picture (PNG bytes with the share code inside). */
  async toPng(opts: Omit<PlanetPngOptions, 'recipe' | 'renderer'> = {}): Promise<Uint8Array> {
    const built = this.#need();
    try {
      return await planetPng(built, { recipe: this.#recipe!, mood: this.#mood(), ...opts });
    } finally {
      this.#view.dirty = true;
      wake();
    }
  }

  /**
   * A photo and film studio for this planet (0.4): any size and ratio, a background, a looping turn
   * or the poke show as a video. The element stands still until the studio is closed; showing
   * another planet, or removing the element, closes it. Opening a second one closes the first.
   */
  async studio(): Promise<PlanetStudio> {
    const built = this.#need();
    this.#studio?.close();
    if (this.#held) throw new Error('planedaro: a studio for this planet is already opening');
    const renderer = this.#renderer!;
    // Held from this moment: the element must not draw a planet that stands on another stage.
    const hold = { built };
    this.#held = hold;
    let studio: PlanetStudio;
    try {
      studio = await createStudio(built, {
        recipe: this.#recipe!,
        renderer,
        mood: this.#mood(),
        environment: this.#stage!.scene.environment,
        onClose: () => {
          this.#studio = null;
          if (this.#held === hold) this.#release();
        },
      });
    } catch (err) {
      if (this.#held === hold) this.#release();
      throw err;
    }
    if (this.#held !== hold) {
      studio.close();
      // Given back to a stage that already shows another planet.
      built.object.removeFromParent();
      throw new Error('planedaro: the planet changed while its studio opened');
    }
    this.#studio = studio;
    return studio;
  }

  /** The element draws its planet again after a studio. */
  #release(): void {
    this.#held = null;
    if (!this.#built || !this.#stage) return;
    this.#stage.showPlanet(this.#built, this.#mood());
    this.#built.object.rotation.y = this.#turn;
    this.#fit();
  }

  /** GLB model (bytes with the share code inside) and its stats. */
  async toGlb(): Promise<{ bytes: Uint8Array; stats: GlbStats; name: string }> {
    const built = this.#need();
    const code = (await encodePlanet(this.#recipe!)).code;
    const saved = built.object.rotation.y;
    // The model starts from the planet's rest pose, not from wherever the visitor turned it.
    built.object.rotation.y = 0;
    try {
      const out = toGlb(built.object, { code, name: this.#recipe!.name || 'planet' });
      return { ...out, name: planetFileNames(this.#recipe!).glb };
    } finally {
      built.object.rotation.y = saved;
    }
  }

  /** Birth card SVG with this planet's picture on it. */
  async cardSvg(opts: Partial<BirthCardOptions> = {}): Promise<string> {
    this.#need();
    const image = opts.image ?? pngDataUrl(await this.toPng({ size: 768, transparent: true }));
    return birthCardSvg(this.#recipe!, { locale: this.#locale(), ...opts, image });
  }

  /** Birth card PNG (fonts embedded; the font entry is loaded on first use). */
  async cardPng(opts: Partial<BirthCardOptions> & { scale?: number } = {}): Promise<Uint8Array> {
    this.#need();
    const { CARD_FONT_FACES } = await import('../card/font');
    const image = opts.image ?? pngDataUrl(await this.toPng({ size: 768, transparent: true }));
    return cardPng(this.#recipe!, { locale: this.#locale(), embedFonts: CARD_FONT_FACES, ...opts, image });
  }

  // --- lifecycle --------------------------------------------------------------------------

  connectedCallback(): void {
    instances++;
    if (!this.hasAttribute('tabindex')) this.tabIndex = 0;
    if (!this.hasAttribute('role')) this.setAttribute('role', 'img');
    this.#observer = new IntersectionObserver(
      (entries) => {
        const on = entries.some((e) => e.isIntersecting);
        this.#onScreen = on;
        if (on && this.#wantBuild) void this.#buildNow(this.#loadId);
        if (on) {
          this.#view.dirty = true;
          wake();
        }
      },
      { rootMargin: '200px' },
    );
    this.#observer.observe(this);
    this.#resize = new ResizeObserver(() => this.#fit());
    this.#resize.observe(this);
    addView(this.#view);
    document.addEventListener('visibilitychange', this.#onVisibility);
    if (!this.#alive) {
      this.#alive = true;
      void this.#load();
      return;
    }
    // Moved to another place on the page: the planet, its stage and the renderer are still here.
    const missed = [...this.#missed];
    this.#missed.clear();
    for (const name of missed) this.#applyAttribute(name, this.getAttribute(name));
    this.#view.dirty = true;
    wake();
  }

  disconnectedCallback(): void {
    instances--;
    this.#observer?.disconnect();
    this.#resize?.disconnect();
    this.#observer = this.#resize = null;
    removeView(this.#view);
    document.removeEventListener('visibilitychange', this.#onVisibility);
    // Moving an element (a list sorted again, a page part drawn again around it) also removes it
    // for a moment. Letting go right here made the page start a new renderer and compile every
    // shader again: seconds of a frozen page without a graphics card. So first see if it is back.
    queueMicrotask(() => {
      if (!this.isConnected) this.#leave();
    });
  }

  /** The element is off the page and did not come back: frees everything it holds. */
  #leave(): void {
    this.#alive = false;
    this.#missed.clear();
    this.#loadId++;
    this.#abort?.abort();
    this.#abort = null;
    // The renderer goes back first and whatever happens below: a page that removes its planets
    // must never keep the shared renderer alive.
    this.#releaseRenderer();
    this.#teardown();
  }

  /** Gives back this element's hold on the shared renderer (at most one hold per element). */
  #releaseRenderer(): void {
    this.#rendererReady = null;
    this.#renderer = null;
    if (!this.#holdsRenderer) return;
    this.#holdsRenderer = false;
    releaseSharedRenderer();
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (old === value) return;
    if (this.isConnected) this.#applyAttribute(name, value);
    else if (this.#alive) this.#missed.add(name);
  }

  #applyAttribute(name: string, value: string | null): void {
    if (name === 'code' || name === 'src') void this.#load();
    else if (name === 'detail') {
      if (this.#recipe) void this.#use(this.#recipe, [], ++this.#loadId);
    } else if (name === 'mood' || name === 'night') {
      if (this.#built && this.#stage && !this.#held) this.#stage.showPlanet(this.#built, this.#mood());
      this.#reframe();
    } else if (name === 'lang') this.#label();
    else if (name === 'zoomable' && value === null) this.#setZoom(PLANET_ZOOM.min);
    else wake();
  }

  // --- loading and building ---------------------------------------------------------------

  async #load(): Promise<void> {
    const id = ++this.#loadId;
    this.#abort?.abort();
    this.#abort = null;
    const code = this.getAttribute('code');
    const src = this.getAttribute('src');
    if (!code && !src) {
      this.#teardown();
      this.#setStatus(this.#text().empty);
      return;
    }
    this.#setStatus(this.#text().loading);
    try {
      let r = null;
      if (code) r = await readPlanet(code);
      else if (src) {
        const res = await fetch(src, { credentials: 'same-origin' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        r = await readPlanet(await res.blob());
      }
      if (id !== this.#loadId) return;
      if (!r) throw new Error('no planet in the given code or file');
      await this.#use(r.recipe, r.warnings, id);
    } catch (err) {
      if (id === this.#loadId) this.#fail(err);
    }
  }

  async #use(recipe: PlanetRecipe, warnings: string[], id: number): Promise<void> {
    // The planet on show (if any) no longer matches the recipe: `built` waits for the new `ready`.
    this.#ready = false;
    this.#recipe = recipe;
    this.#label();
    this.#pendingWarnings = warnings;
    this.#wantBuild = true;
    if (this.#onScreen) await this.#buildNow(id);
  }

  #pendingWarnings: string[] = [];

  async #buildNow(id: number): Promise<void> {
    if (!this.isConnected || !this.#wantBuild || !this.#recipe) return;
    this.#wantBuild = false;
    const recipe = this.#recipe;
    this.#setStatus(this.#text().loading);
    try {
      if (!this.#renderer) {
        if (!this.#rendererReady) {
          this.#holdsRenderer = true;
          this.#rendererReady = sharedRenderer({ forceWebGL: config.forceWebGL === true });
        }
        const ready = this.#rendererReady;
        const r = await ready.catch((err: unknown) => {
          // A renderer that failed to start is not held; a later build asks again.
          if (ready === this.#rendererReady) {
            this.#rendererReady = null;
            this.#holdsRenderer = false;
          }
          throw err;
        });
        // Removed (or replaced) while the renderer started: its hold is already given back.
        if (ready !== this.#rendererReady || id !== this.#loadId) return;
        this.#renderer = r;
      }
      const d = DETAIL[this.#detail()];
      this.#abort?.abort();
      const abort = new AbortController();
      this.#abort = abort;
      const built = await buildSlot(() => {
        // Gone or replaced while waiting in the queue: give the slot to the next planet.
        if (id !== this.#loadId || !this.isConnected) return Promise.resolve(null);
        return buildPlanet(recipe, {
          materials: elementMaterials(),
          objectTexture: d.objectTexture,
          hullTexture: d.hullTexture,
          hullSegments: d.hullSegments,
          secretFound: this.#secretFound,
          signal: abort.signal,
          calmEvents: reducedMotion(),
          onSecret: (kind) => {
            this.#secretFound = true;
            this.#emit('secret', { kind });
          },
        });
      });
      if (!built) return;
      if (id !== this.#loadId || !this.isConnected) {
        built.dispose();
        return;
      }
      this.#setAside();
      // The stage stays for the next planet: its studio light (an environment map the renderer
      // filters in many passes) and its shadow map cost more than a small planet's own frame.
      if (this.#stage && this.#stage.key.shadow.mapSize.x !== d.shadow) this.#dropStage();
      const stage = (this.#stage ??= createStage({ shadowSize: d.shadow }));
      this.#built = built;
      built.object.rotation.y = this.#turn;
      stage.showPlanet(built, this.#mood());
      stage.scene.add(this.#overlay);
      this.#fit();
      built.update(0, stage.camera, false, 0);
      await sharedRendererWork(this.#renderer.renderer.compileAsync(stage.scene, stage.camera));
      if (id !== this.#loadId) return;
      if (rendererIsCold(this.#renderer)) {
        // The page's first planet is ready when its picture is there, not seconds before.
        this.#frame(0, false);
        frameEnds(performance.now());
        await gpuCaughtUp();
        if (id !== this.#loadId) return;
      }
      this.#setStatus('');
      this.#view.dirty = true;
      wake();
      this.#ready = true;
      this.#emit('ready', {
        name: recipe.name,
        triangles: built.stats.triangles,
        warnings: this.#pendingWarnings,
      });
    } catch (err) {
      if (id === this.#loadId) this.#fail(err);
    }
  }

  /** Takes the planet off the stage; the one drawn last waits in `#previous` for its successor. */
  #setAside(): void {
    this.#ready = false;
    this.#pokeLeft = 0;
    // The planet goes away: so does its studio (or the one just being opened).
    this.#held = null;
    this.#studio?.close();
    this.#overlay.removeFromParent();
    this.#stage?.showPlanet(null);
    if (this.#previous) this.#built?.dispose();
    else this.#previous = this.#built;
    this.#built = null;
  }

  #dropPrevious(): void {
    this.#previous?.dispose();
    this.#previous = null;
  }

  #dropStage(): void {
    this.#stage?.dispose();
    this.#stage = null;
  }

  #teardown(): void {
    this.#setAside();
    this.#dropPrevious();
    this.#dropStage();
    this.#recipe = null;
  }

  #fail(err: unknown): void {
    const message = err instanceof Error ? err.message : String(err);
    this.#setStatus(this.#text().failed);
    this.#emit('failed', { message });
  }

  // --- drawing ------------------------------------------------------------------------------

  #wantsMotion(): boolean {
    if (!this.#built) return false;
    if (this.#pokeLeft > 0 || this.#drag) return true;
    if (reducedMotion()) return false;
    return this.hasAttribute('spin') || this.hasAttribute('living');
  }

  #frame(dt: number, live: boolean): void {
    const built = this.#built;
    const stage = this.#stage;
    const r = this.#renderer;
    if (!built || !stage || !r || !this.#ctx) return;
    if (live) {
      this.#pokeLeft = Math.max(0, this.#pokeLeft - dt);
      const motionOk = !reducedMotion();
      if (motionOk && this.hasAttribute('spin') && !this.#drag) this.#turn += (dt * Math.PI * 2) / 60;
      built.object.rotation.y = this.#turn;
      const living = motionOk && this.hasAttribute('living');
      built.update(dt, stage.camera, living, dt);
    } else built.update(0, stage.camera, false, 0);
    stage.relight();
    if (this.#overlay.children.length) {
      built.object.updateMatrixWorld(true);
      this.#overlay.matrix.copy(built.object.matrixWorld);
      this.#overlay.matrixWorldNeedsUpdate = true;
    }
    drawInto(r, stage.scene, stage.camera, this.#ctx, this.#canvas.width, this.#canvas.height);
    // The new planet now holds every program it needs: the old one can go.
    this.#dropPrevious();
  }

  #fit(): void {
    // A new canvas size clears the picture, and there is no new one until the studio closes.
    if (this.#held) return;
    const rect = this.getBoundingClientRect();
    const dpr = Math.min(2, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1);
    const max = this.#renderer?.maxSize ?? 4096;
    const w = Math.max(1, Math.min(max, Math.round(rect.width * dpr)));
    const h = Math.max(1, Math.min(max, Math.round(rect.height * dpr)));
    if (this.#canvas.width !== w || this.#canvas.height !== h) {
      this.#canvas.width = w;
      this.#canvas.height = h;
    }
    this.#reframe();
  }

  /** Points the camera again (size, zoom or planet changed) and asks for a frame. */
  #reframe(): void {
    const c = this.#canvas;
    this.#stage?.frame(c.width / c.height, this.#zoom);
    this.#view.dirty = true;
    wake();
  }

  #setZoom(value: number): void {
    const z = Number.isFinite(value)
      ? Math.max(PLANET_ZOOM.min, Math.min(PLANET_ZOOM.max, value))
      : this.#zoom;
    if (z === this.#zoom) return;
    this.#zoom = z;
    this.#reframe();
  }

  #onVisibility = () => {
    if (!document.hidden) {
      this.#view.dirty = true;
      wake();
    }
  };

  // --- input: drag turns the planet, a tap pokes or taps a creature / the secret keeper ---

  #bindInput(): void {
    const c = this.#canvas;
    c.addEventListener('pointerdown', (e) => {
      if (!this.#built) return;
      c.setPointerCapture?.(e.pointerId);
      if (this.#editPointer('down', e)) {
        // An editor owns this pointer (a drag, or the second finger of a pinch): no turning.
        if (this.#drag) this.#turn = this.#drag.turn;
        this.#drag = null;
        c.classList.remove('drag');
        wake();
        return;
      }
      this.#touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.#touches.size >= 2) {
        // A second finger: a pinch zooms (with `zoomable`) and never turns or pokes.
        this.#drag = null;
        c.classList.remove('drag');
        this.#pinch = this.hasAttribute('zoomable') ? this.#fingerGap() : 0;
        wake();
        return;
      }
      this.#drag = { x: e.clientX, y: e.clientY, t: performance.now(), turn: this.#turn, moved: false };
      wake();
    });
    c.addEventListener('pointermove', (e) => {
      this.#editPointer('move', e);
      if (this.#touches.has(e.pointerId)) this.#touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.#pinch > 0 && this.#touches.size >= 2) {
        const gap = this.#fingerGap();
        this.#setZoom((this.#zoom * gap) / this.#pinch);
        this.#pinch = gap;
        return;
      }
      const d = this.#drag;
      if (!d) return;
      const dx = e.clientX - d.x;
      if (Math.abs(dx) > 6 || Math.abs(e.clientY - d.y) > 6) d.moved = true;
      if (d.moved) {
        c.classList.add('drag');
        this.#turn = d.turn + (dx / Math.max(80, this.clientWidth)) * Math.PI * 1.5;
      }
    });
    const end = (e: PointerEvent, cancelled: boolean) => {
      this.#editPointer(cancelled ? 'cancel' : 'up', e);
      this.#touches.delete(e.pointerId);
      if (this.#touches.size < 2) this.#pinch = 0;
      const d = this.#drag;
      this.#drag = null;
      c.classList.remove('drag');
      this.#view.dirty = true;
      wake();
      // While editing, a tap belongs to the editor (it selects): no poke, no hop.
      if (!d || cancelled || d.moved || performance.now() - d.t > 450 || this.hasAttribute('editing')) return;
      this.#tapAt(e.clientX, e.clientY);
    };
    c.addEventListener('pointerup', (e) => end(e, false));
    c.addEventListener('pointercancel', (e) => end(e, true));
    this.addEventListener('pointerenter', () => (this.#hover = true));
    this.addEventListener('pointerleave', () => (this.#hover = false));
    c.addEventListener(
      'wheel',
      (e) => {
        if (!this.#built || !this.hasAttribute('zoomable')) return;
        const f = Math.exp(Math.max(-1, Math.min(1, -e.deltaY / 400)));
        const before = this.#zoom;
        this.#setZoom(before * f);
        // At the end of the range the wheel scrolls the page again.
        if (this.#zoom !== before) e.preventDefault();
      },
      { passive: false },
    );
    this.addEventListener('keydown', (e) => {
      // A page listener that handled the key first (e.g. an editor's arrow keys) wins.
      if (!this.#built || e.defaultPrevented) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.poke();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        this.#turn += (e.key === 'ArrowLeft' ? -1 : 1) * (Math.PI / 12);
        this.#view.dirty = true;
        wake();
      } else if (this.hasAttribute('zoomable') && ['+', '=', '-', '_', '0'].includes(e.key)) {
        e.preventDefault();
        const z = this.#zoom;
        this.#setZoom(e.key === '0' ? PLANET_ZOOM.min : e.key === '+' || e.key === '=' ? z * 1.25 : z / 1.25);
      }
    });
  }

  /** Distance between the first two pointers in `#touches` (at least 1 px). */
  #fingerGap(): number {
    const [a, b] = [...this.#touches.values()];
    return a && b ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : 1;
  }

  /** Sends `edit-pointer` (with `editing` only); true when a listener took the pointer. */
  #editPointer(phase: EditPointerDetail['phase'], e: PointerEvent): boolean {
    if (!this.hasAttribute('editing')) return false;
    const detail: EditPointerDetail = {
      phase,
      pointerId: e.pointerId,
      isPrimary: e.isPrimary,
      clientX: e.clientX,
      clientY: e.clientY,
    };
    const ev = new CustomEvent('edit-pointer', {
      detail,
      bubbles: true,
      composed: true,
      cancelable: phase === 'down',
    });
    this.dispatchEvent(ev);
    return ev.defaultPrevented;
  }

  #tapAt(x: number, y: number): void {
    const built = this.#built;
    const stage = this.#stage;
    if (!built || !stage) return;
    const rect = this.#canvas.getBoundingClientRect();
    const rc = new Raycaster();
    rc.setFromCamera(
      new Vector2(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1),
      stage.camera,
    );
    built.object.updateMatrixWorld(true);
    const hit = built.pick(rc);
    const what = hit ? built.tap(hit.id) : null;
    // A tap on a creature makes it hop, on the keeper opens the secret; anywhere else: poke.
    if (!what) this.poke();
    else {
      this.#pokeLeft = Math.max(this.#pokeLeft, 1.5);
      wake();
    }
  }

  // --- helpers -----------------------------------------------------------------------------

  #need(): BuiltPlanet {
    if (!this.#ready || !this.#built || !this.#recipe)
      throw new Error('planedaro: the planet is not ready yet (wait for the ready event)');
    return this.#built;
  }

  #mood(): string {
    if (this.hasAttribute('night')) return 'night-lamp';
    return this.getAttribute('mood') || this.#recipe?.mix.mood || 'calm-morning';
  }

  #detail(): Detail {
    const d = this.getAttribute('detail');
    if (d === 'low' || d === 'medium' || d === 'high') return d;
    // Many planets on one page, or a small one: lighter textures (GPU memory is per planet).
    if (instances > 6 || Math.max(this.clientWidth, this.clientHeight) < 220) return 'low';
    return 'medium';
  }

  #lang(): 'tr' | 'en' {
    const l = (this.getAttribute('lang') || document.documentElement.lang || 'en').toLowerCase();
    return l.startsWith('tr') ? 'tr' : 'en';
  }

  #locale(): Locale {
    return this.#lang() === 'tr' ? tr : en;
  }

  #text() {
    return TEXT[this.#lang()];
  }

  #label(): void {
    if (!this.#recipe) {
      this.removeAttribute('aria-label');
      return;
    }
    try {
      this.setAttribute('aria-label', derive(this.#recipe, this.#locale()).description);
    } catch {
      this.setAttribute('aria-label', this.#recipe.name || this.#locale().labels.unnamed);
    }
  }

  #setStatus(text: string): void {
    this.#status.textContent = text;
    this.toggleAttribute('busy', text === this.#text().loading);
  }

  #emit(type: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }
}

/** Registers the element (default tag `planedaro-planet`); safe to call more than once. */
export function definePlanetElement(tag = 'planedaro-planet'): void {
  if (typeof customElements === 'undefined' || customElements.get(tag)) return;
  // A fresh subclass per tag: one constructor cannot be registered under two names.
  customElements.define(tag, tag === 'planedaro-planet' ? PlanedaroPlanet : class extends PlanedaroPlanet {});
}

declare global {
  interface HTMLElementTagNameMap {
    'planedaro-planet': PlanedaroPlanet;
  }
}
