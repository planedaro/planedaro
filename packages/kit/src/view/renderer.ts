/**
 * One hidden renderer for the whole page (K8). Browsers allow only a handful of live WebGL or
 * WebGPU contexts (Chrome: 16); a page with 40 `<planedaro-planet>` elements would lose the
 * oldest ones. So every view draws its scene with this one renderer and copies the picture
 * into its own 2D canvas in the same task (`drawInto`). A 2D canvas keeps its picture, so a
 * planet that does not move costs nothing after its first frame.
 */
import { BoxGeometry, Mesh, PerspectiveCamera, Scene, type Camera } from 'three';
import { cameraWorldMatrix, screenSize, vec4 } from 'three/tsl';
import { MeshBasicNodeMaterial, WebGPURenderer } from 'three/webgpu';
import { drew, forgetFrames, type Fence } from './pace';
import { setupRenderer } from './stage';

/** The page's one renderer and its canvas, shared by every planet element. */
export interface SharedRenderer {
  renderer: WebGPURenderer;
  canvas: HTMLCanvasElement;
  backend: 'webgpu' | 'webgl2';
  /** Largest picture side this device can draw (a bigger PNG is refused, never cut). */
  maxSize: number;
}

let shared: Promise<SharedRenderer> | null = null;
let users = 0;
/** GPU work in flight on the shared renderer (shader compiles); see `sharedRendererWork()`. */
const inFlight = new Set<Promise<unknown>>();

/** Largest render size of a renderer: the device texture limit, at most 8192. */
export function maxRenderSize(renderer: WebGPURenderer): number {
  const backend = renderer.backend as unknown as {
    device?: { limits?: { maxTextureDimension2D?: number } };
    gl?: WebGL2RenderingContext;
  };
  let max = 4096;
  const lim = backend.device?.limits?.maxTextureDimension2D;
  if (typeof lim === 'number') max = lim;
  else if (backend.gl) {
    const gl = backend.gl;
    const dims = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array | null;
    max = Math.min(
      gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number,
      dims ? Math.min(dims[0]!, dims[1]!) : max,
    );
  }
  return Math.max(256, Math.min(8192, max));
}

/**
 * three.js writes a shader's uniforms in the order in which they were made, and makes these two (one
 * for the whole page) only when a shader first asks: after the lights of the first stage, but before
 * those of every later one. So the same planet got other shaders on its second stage (a studio, a
 * PNG, the next element) and all of them were compiled again. Made here, before any light, they stand
 * in the same place for everybody.
 */
async function sameOrderForAll(renderer: WebGPURenderer): Promise<void> {
  const material = new MeshBasicNodeMaterial();
  material.colorNode = vec4(screenSize, 0, 1).add(cameraWorldMatrix.mul(vec4(0, 0, 0, 1)));
  const box = new Mesh(new BoxGeometry(), material);
  const scene = new Scene();
  scene.add(box);
  await renderer.compileAsync(scene, new PerspectiveCamera());
  box.geometry.dispose();
  material.dispose();
}

/** Makes a renderer on its own (hidden) canvas, set up like the stage expects. */
export async function createRenderer(
  opts: { forceWebGL?: boolean; antialias?: boolean } = {},
): Promise<SharedRenderer> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const renderer = new WebGPURenderer({
    canvas,
    antialias: opts.antialias ?? true,
    alpha: true,
    forceWebGL: opts.forceWebGL === true,
  });
  renderer.setPixelRatio(1);
  setupRenderer(renderer);
  await renderer.init();
  await sameOrderForAll(renderer);
  const isGpu = (renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
  return { renderer, canvas, backend: isGpu ? 'webgpu' : 'webgl2', maxSize: maxRenderSize(renderer) };
}

/**
 * The page's shared renderer, made on first use. Call `releaseSharedRenderer()` once for each
 * call when you no longer need it: the last release disposes it.
 */
export function sharedRenderer(opts: { forceWebGL?: boolean } = {}): Promise<SharedRenderer> {
  users++;
  if (!shared) {
    shared = createRenderer(opts);
    // A failed start must not stay cached: the next caller tries again.
    shared.catch(() => {
      shared = null;
      users = 0;
    });
  }
  return shared;
}

/** Gives back one use of the shared renderer; the last one to give it back frees it. */
export function releaseSharedRenderer(): void {
  if (users <= 0) return;
  users--;
  if (users === 0 && shared) {
    const s = shared;
    shared = null;
    forgetFrames();
    // Freed only after the work still running on it (a compile started before the last user
    // left) has finished: freeing a renderer under a running compile makes the compile start over.
    const pending = [...inFlight];
    void Promise.allSettled(pending)
      .then(() => s)
      .then((r) => r.renderer.dispose())
      .catch(() => undefined);
  }
}

/**
 * Runs GPU work (for example `renderer.compileAsync(...)`) on the shared renderer and keeps
 * the renderer alive until it has finished, even if every user gives it back meanwhile.
 */
export function sharedRendererWork<T>(work: Promise<T>): Promise<T> {
  inFlight.add(work);
  const done = () => inFlight.delete(work);
  work.then(done, done);
  return work;
}

/** How many users hold the shared renderer (tests and the lab show it). */
export function sharedRendererUsers(): number {
  return users;
}

const drawnOnce = new WeakSet<SharedRenderer>();

/**
 * True until something was drawn with this renderer. Its first picture is by far the slowest: the
 * graphics card gets every shader ready for it, which takes seconds without a GPU.
 */
export function rendererIsCold(r: SharedRenderer): boolean {
  return !drawnOnce.has(r);
}

/** A fence behind all the work given to the graphics card so far. */
function fenceOf(r: SharedRenderer): Fence {
  const { gl, device } = r.renderer.backend as unknown as {
    gl?: WebGL2RenderingContext;
    device?: { queue: { onSubmittedWorkDone(): Promise<unknown> } };
  };
  if (gl) {
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) return () => true;
    let over = false;
    return () => {
      if (over) return true;
      // Anything but "not yet" ends the wait: a lost context answers with a failure.
      if (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) return false;
      gl.deleteSync(sync);
      return (over = true);
    };
  }
  let over = !device;
  const end = () => (over = true);
  device?.queue.onSubmittedWorkDone().then(end, end);
  return () => over;
}

/**
 * Draws `scene` at `width` × `height` with the shared renderer and copies it into `ctx`.
 * Synchronous on purpose: the renderer's drawing buffer is only guaranteed until the task ends.
 * Call `await renderer.compileAsync(scene, camera)` once before the first frame of a new planet,
 * so the first frame does not stall while shaders compile.
 */
export function drawInto(
  r: SharedRenderer,
  scene: Scene,
  camera: Camera,
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  const w = Math.max(1, Math.min(r.maxSize, Math.round(width)));
  const h = Math.max(1, Math.min(r.maxSize, Math.round(height)));
  if (r.canvas.width !== w || r.canvas.height !== h) r.renderer.setSize(w, h, false);
  r.renderer.render(scene, camera);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.drawImage(r.canvas, 0, 0, w, h, 0, 0, ctx.canvas.width, ctx.canvas.height);
  drawnOnce.add(r);
  drew(() => fenceOf(r));
}
