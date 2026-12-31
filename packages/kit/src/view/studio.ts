/**
 * A photo and film studio for one built planet (0.4): it holds the planet still in time, looks at it
 * from any side, puts a background behind it, and makes a PNG of any size and ratio or a short film
 * (a full turn that loops, or the poke show). The preview, the photo and the film are drawn by the
 * same few lines, so what one sees is what one gets.
 *
 * The studio borrows the planet: while it is open nobody else draws it. `close()` gives it back as
 * it was. `<planedaro-planet>` does all this with `element.studio()`.
 */
import { Vector3, type Texture } from 'three';
import { encodePlanet } from '../core/codec';
import { PNG_KEY, pngWithText } from '../core/png';
import type { PlanetRecipe } from '../core/recipe';
import type { BuiltPlanet } from '../planet/build';
import { HULL_RADIUS } from '../mixer/mix';
import { paintBackdrop, type Backdrop, type PlanetSpot } from './backdrop';
import { PictureTooLargeError } from './image';
import { frameEnds, framesAhead, gpuBusy, gpuCaughtUp, gpuSlow } from './pace';
import { drawInto, sharedRendererWork, type SharedRenderer } from './renderer';
import { createStage, STAGE_CAMERA } from './stage';
import { encodeFilm, type Film } from './video/encode';

/** How a planet is looked at. Everything but the backdrop is optional. */
export interface Shot {
  /** Closer (> 1) or further (< 1) than the standard view, which holds the whole planet. */
  zoom?: number;
  /** Turn of the planet round its axis, in radians. */
  turn?: number;
  /** The camera's climb over (or, negative, under) the standard view, in radians. */
  tilt?: number;
  /** Moves the planet up (or, negative, down) in the picture, as a share of its height. */
  lift?: number;
  backdrop: Backdrop;
}

/** Limits of a shot; a value outside is moved to the nearest end. */
export const SHOT_LIMITS = {
  zoom: [0.4, 3],
  tilt: [-0.7, 1.15],
  lift: [-0.4, 0.4],
} as const;

/** What a film shows: one full turn that starts again without a jump, or the planet's poke show. */
export type FilmScene = 'spin' | 'show';

/** Options of `PlanetStudio.film()`. */
export interface FilmOptions {
  shot: Shot;
  width: number;
  height: number;
  scene: FilmScene;
  /** Length of a turn (default 8, at most 30); the show has its own length. */
  seconds?: number;
  /** Pictures per second (default 30). */
  fps?: number;
  /** Stops the film; the promise is then rejected with the signal's reason. */
  signal?: AbortSignal;
  /** 0..1 while the film is made. */
  onProgress?: (done: number) => void;
}

/** A planet's photo and film studio (see `createStudio()`). */
export interface PlanetStudio {
  /** The longest picture side this device can draw. */
  readonly maxSize: number;
  /** True after `close()`, or when the planet went away. */
  readonly closed: boolean;
  /**
   * True while the graphics card is still busy with earlier pictures. A preview that draws again and
   * again skips a frame then, so it never falls behind what the visitor does.
   */
  readonly busy: boolean;
  /** This studio's pictures that the graphics card has not finished yet. */
  readonly pending: number;
  /** True on a device that needs long for each picture: a smaller preview answers sooner there. */
  readonly slow: boolean;
  /** Length of the poke show in seconds, 0 when the planet has none. */
  readonly showSeconds: number;
  /** Draws a shot over the whole canvas, at the canvas's own size. */
  draw(ctx: CanvasRenderingContext2D, shot: Shot): void;
  /** Lets time pass for a preview: creatures walk, lamps flicker, a running show goes on. */
  step(seconds: number): void;
  /** Starts the poke show for a preview; `false` stops it. */
  show(on: boolean): void;
  /** A PNG of the shot with the planet's share code inside (`readPlanet()` opens the planet from it). */
  photo(shot: Shot, width: number, height: number): Promise<Uint8Array>;
  /** Makes a film. Throws a `NoVideoError` when the browser has no encoder for it. */
  film(opts: FilmOptions): Promise<Film>;
  /** Gives the planet back. */
  close(): void;
}

/** What a studio works with. */
export interface StudioOptions {
  recipe: PlanetRecipe;
  renderer: SharedRenderer;
  /** Mood whose light to use (default the recipe's). */
  mood?: string;
  /**
   * The `scene.environment` of the stage the planet comes from. With it the studio opens much faster:
   * the renderer has filtered that light already. The stage must outlive the studio.
   */
  environment?: Texture | null;
  /** Called once, after `close()` has given the planet back. */
  onClose?: () => void;
}

const clamp = (v: number | undefined, [min, max]: readonly [number, number], or: number) =>
  Number.isFinite(v) ? Math.max(min, Math.min(max, v as number)) : or;

/** Seconds over which the end of a turn fades into its beginning. */
const FADE = 0.6;
/** Seconds a film goes on after the show, so it does not end on its last beat. */
const AFTER = 0.6;
/** Turn per second while the show plays, as slow as a spinning planet on a page. */
const DRIFT = (Math.PI * 2) / 60;

function canvasOf(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('planedaro: no 2D canvas');
  return [c, ctx];
}

/** Opens a studio for a built planet; the first picture is ready to draw when the promise resolves. */
export async function createStudio(built: BuiltPlanet, opts: StudioOptions): Promise<PlanetStudio> {
  const { recipe, renderer: r } = opts;
  const mood = opts.mood ?? recipe.mix.mood;
  const stage = createStage({ shadowSize: 2048, environment: opts.environment });
  // Shadows are drawn again only when the planet moved, not when just the camera did.
  stage.key.shadow.autoUpdate = false;
  const home = built.object.parent;
  const was = { turn: built.object.rotation.y, clock: built.clock };
  stage.showPlanet(built, mood);
  stage.setTransparent(true);
  const target = new Vector3(...STAGE_CAMERA.target);
  const away = new Vector3();
  const side = new Vector3(1, 0, 0);
  const centre = new Vector3();
  let closed = false;
  let busy = false;

  /** Points the camera for a shot; answers where the planet stands in the picture. */
  const aim = (shot: Shot, width: number, height: number): PlanetSpot => {
    const { camera } = stage;
    camera.clearViewOffset();
    // An upright picture gets a little air at its sides: the standard view fills its whole width.
    const air = width < height ? 0.9 : 1;
    stage.frame(width / height, clamp(shot.zoom, SHOT_LIMITS.zoom, 1) * air);
    const tilt = clamp(shot.tilt, SHOT_LIMITS.tilt, 0);
    if (tilt) {
      away.subVectors(camera.position, target).applyAxisAngle(side, -tilt);
      camera.position.addVectors(target, away);
      camera.lookAt(target);
    }
    const lift = clamp(shot.lift, SHOT_LIMITS.lift, 0);
    if (lift) camera.setViewOffset(width, height, 0, lift * height, width, height);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    const p = centre.set(0, 0, 0).project(camera);
    const far = camera.position.length();
    // The angle the ball fills, against the whole height of the view.
    const r = Math.tan(Math.asin(Math.min(0.99, HULL_RADIUS / far))) / Math.tan((camera.fov * Math.PI) / 360);
    return { x: ((p.x + 1) / 2) * width, y: ((1 - p.y) / 2) * height, r: (r * height) / 2 };
  };

  /** The backdrop painted last: it does not change between two pictures of a film. */
  let painted: { key: string; canvas: HTMLCanvasElement } | null = null;
  const backdrop = (shot: Shot, width: number, height: number, spot: PlanetSpot): HTMLCanvasElement => {
    const near = [spot.x, spot.y, spot.r].map((v) => Math.round((v / height) * 200));
    // Only a glow and stars depend on where the planet is.
    const placed = shot.backdrop.kind === 'glow' || shot.backdrop.kind === 'stars';
    const key = [width, height, shot.backdrop.kind, shot.backdrop.color, ...(placed ? near : [])].join();
    if (painted?.key !== key) {
      const canvas = painted?.canvas ?? canvasOf(width, height)[0];
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      paintBackdrop(canvas.getContext('2d')!, shot.backdrop, recipe, mood, spot);
      painted = { key, canvas };
    }
    return painted.canvas;
  };

  /**
   * The planet alone, as large as this device draws it. The only place that touches the renderer: a
   * different way to render (a film look, another hour of the day) goes in here.
   */
  let layer: [HTMLCanvasElement, CanvasRenderingContext2D] | null = null;
  /** The planet's own time went on (or back) since the last picture. */
  let moved = true;
  let lastTurn = NaN;
  /** What the layer shows; another backdrop alone needs no new picture of the planet. */
  let shownAs = '';
  const planetLayer = (width: number, height: number): void => {
    layer ??= canvasOf(width, height);
    const [canvas, ctx] = layer;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    drawInto(r, stage.scene, stage.camera, ctx, width, height);
  };

  const draw = (ctx: CanvasRenderingContext2D, shot: Shot): void => {
    if (closed) return;
    const { width, height } = ctx.canvas;
    const spot = aim(shot, width, height);
    const turn = shot.turn ?? 0;
    const view = [width, height, shot.zoom, turn, shot.tilt, shot.lift].join();
    if (moved || view !== shownAs || !layer) {
      built.object.rotation.y = turn;
      // Nothing moves here, but halos and faces turn to this camera.
      built.update(0, stage.camera, false, 0);
      stage.relight();
      if (moved || turn !== lastTurn) stage.key.shadow.needsUpdate = true;
      planetLayer(width, height);
      frameEnds(performance.now(), stage);
      moved = false;
      lastTurn = turn;
      shownAs = view;
    }
    const planet = layer![0];
    ctx.clearRect(0, 0, width, height);
    if (shot.backdrop.kind !== 'none') {
      ctx.drawImage(backdrop(shot, width, height, spot), 0, 0);
      // An eclipse in the show darkens the sky with the planet.
      const dark = Math.max(0, built.night - (stage.light?.night ?? 0));
      if (dark > 0) {
        ctx.fillStyle = `rgba(0,0,0,${(0.7 * dark).toFixed(3)})`;
        ctx.fillRect(0, 0, width, height);
      }
    }
    ctx.drawImage(planet, 0, 0);
  };

  const checkSize = (width: number, height: number) => {
    if (closed) throw new Error('planedaro: the studio is closed');
    if (busy) throw new Error('planedaro: the studio is making another picture');
    const small = Math.min(width, height);
    if (!Number.isInteger(width) || !Number.isInteger(height) || small < 16)
      throw new RangeError('planedaro: a picture needs whole sides of at least 16 px');
    const large = Math.max(width, height);
    if (large > r.maxSize) throw new PictureTooLargeError(large, r.maxSize);
  };

  aim({ backdrop: { kind: 'none' } }, 1, 1);
  built.update(0, stage.camera, false, 0);
  try {
    await sharedRendererWork(r.renderer.compileAsync(stage.scene, stage.camera));
    // A page's very first picture can take a slow device seconds. The studio opens behind it, not
    // with an empty preview that stands still until then.
    await gpuCaughtUp();
  } catch (err) {
    home?.add(built.object);
    stage.showPlanet(null);
    stage.dispose();
    throw err;
  }

  return {
    maxSize: r.maxSize,
    get closed() {
      return closed;
    },
    get busy() {
      return gpuBusy(performance.now());
    },
    get pending() {
      return framesAhead(performance.now(), stage);
    },
    get slow() {
      return gpuSlow(performance.now());
    },
    showSeconds: built.showLength,
    draw,
    step(seconds) {
      if (closed || busy) return;
      moved = true;
      built.update(seconds, stage.camera, true, seconds);
    },
    show(on) {
      if (closed || busy) return;
      moved = true;
      if (on) built.poke();
      else built.seek({ show: -1 });
    },
    async photo(shot, width, height) {
      checkSize(width, height);
      const [canvas, ctx] = canvasOf(width, height);
      draw(ctx, shot);
      const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'));
      if (!blob) throw new Error('planedaro: the picture could not be turned into a PNG');
      const { code } = await encodePlanet(recipe);
      const bytes = pngWithText(new Uint8Array(await blob.arrayBuffer()), code, PNG_KEY);
      if (!bytes) throw new Error('planedaro: the share code could not be stored in the PNG');
      return bytes;
    },
    async film(o) {
      checkSize(o.width, o.height);
      if (o.width % 2 || o.height % 2) throw new RangeError('planedaro: a film needs even sides');
      const fps = Math.round(clamp(o.fps, [10, 60], 30));
      const show = o.scene === 'show';
      if (show && !built.showLength) throw new Error('planedaro: this planet has no show');
      const seconds = show ? built.showLength + AFTER : clamp(o.seconds, [1, 30], 8);
      const pictures = Math.round(seconds * fps);
      const [canvas, ctx] = canvasOf(o.width, o.height);
      // Without transparency in a video file, "nothing" behind the planet is black.
      const shot: Shot = {
        ...o.shot,
        ...(o.shot.backdrop.kind === 'none'
          ? { backdrop: { kind: 'plain', color: '#000000' } as const }
          : {}),
      };
      const turn = shot.turn ?? 0;
      const begin = built.clock;
      // A turn begins a little later, so there is a moment before its first picture to fade into.
      const start = begin + FADE * 4;
      busy = true;
      let tick = 0;
      let second: [HTMLCanvasElement, CanvasRenderingContext2D] | null = null;
      const fade = Math.round(Math.min(FADE, seconds / 4) * fps);
      try {
        built.seek({ show: -1 });
        if (show) built.poke();
        return await encodeFilm(canvas, {
          fps,
          pictures,
          signal: o.signal,
          onProgress: o.onProgress,
          draw(i) {
            if (closed) throw new Error('planedaro: the studio was closed');
            moved = true;
            if (i) {
              const before = built.clock;
              built.update(1 / fps, stage.camera, true, 1 / fps);
              tick = built.clock - before;
            } else if (!show) built.seek({ clock: start });
            if (show) {
              draw(ctx, { ...shot, turn: turn + (i / fps) * DRIFT });
              return;
            }
            const at = { ...shot, turn: turn + (i / pictures) * Math.PI * 2 };
            draw(ctx, at);
            // The planet's turn meets its beginning by itself; what walks on it does not. So the
            // last moments fade into the moments just before the first picture.
            const left = pictures - i;
            if (left > fade || !tick) return;
            const now = built.clock;
            second ??= canvasOf(o.width, o.height);
            moved = true;
            built.seek({ clock: start - left * tick });
            draw(second[1], at);
            built.seek({ clock: now });
            ctx.globalAlpha = 1 - left / (fade + 1);
            ctx.drawImage(second[0], 0, 0);
            ctx.globalAlpha = 1;
          },
        });
      } finally {
        busy = false;
        moved = true;
        if (!closed) built.seek({ show: -1, clock: begin });
      }
    },
    close() {
      if (closed) return;
      closed = true;
      built.seek({ show: -1, clock: was.clock });
      built.object.rotation.y = was.turn;
      stage.showPlanet(null);
      home?.add(built.object);
      stage.dispose();
      layer = painted = null;
      opts.onClose?.();
    },
  };
}
