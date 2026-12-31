/**
 * One frame loop for every view on the page (K8). Views register; each frame the loop asks the
 * visible ones to draw, and lets at most `LIVE_LIMIT` of them move at the same time (spin, walk,
 * poke show). The rest keep the last picture in their own canvas, which costs nothing.
 *
 * A view that does not move is drawn only when something changes (`invalidate()`). The loop
 * stops itself when nothing is left to draw, so an idle page uses no CPU or GPU.
 */

import { frameEnds, gpuBusy } from './pace';

/** How many views may move at once (about six live planets is what a phone keeps smooth). */
export const LIVE_LIMIT = 6;

/**
 * Milliseconds of drawing one frame may take. Each view's frame copies the shared renderer's
 * picture into its own canvas, which can be slow without a GPU; past the budget the remaining
 * views wait for the next frame (least recently drawn first), so a page with many planets never
 * blocks the main thread for long. At least one view is drawn every frame.
 *
 * After a frame that drew for longer than the budget, the loop rests for as long as it drew
 * before it asks for the next frame. Without a GPU one planet's frame can take a second, and a
 * spinning planet would then keep the main thread busy all the time: clicks, file reading and
 * other scripts would wait for seconds. With the rest the page always gets at least half of
 * the time. On a device with a GPU frames stay far below the budget and nothing changes.
 *
 * The time measured here is the page's own. The graphics card draws later: `pace.ts` holds the
 * next frame back while the card is still busy with earlier ones.
 */
export const FRAME_BUDGET_MS = 12;

/**
 * The longest step (seconds) a moving view takes in one frame. After a hidden tab or one long task
 * motion goes on where it was instead of jumping. A device whose own frames are slower than that
 * gets steps up to its usual pace (never above `SLOW_STEP`), so a five-second show stays a show of
 * about five seconds there, with fewer pictures, and does not turn into a minute of slow motion.
 */
export const MAX_STEP = 0.25;
/** The longest step on a device that draws slowly all the time. */
export const SLOW_STEP = 1;

/** Something the page's shared frame loop draws: whether it is visible, wants motion, its priority and its frame. */
export interface LoopView {
  /** On screen (IntersectionObserver) and the tab is visible. */
  visible(): boolean;
  /** Wants to move every frame (spinning, living, poke show running, being dragged). */
  wantsMotion(): boolean;
  /** Higher first when live slots are scarce (e.g. 2 = poked, 1 = hovered, 0 = idle). */
  priority(): number;
  /**
   * Draws one frame. `dt` is real seconds since the view's last frame (0 for a still redraw);
   * `live` is false when the view must hold still this frame (no live slot for it).
   */
  frame(dt: number, live: boolean): void;
  /** True when the view needs one more still redraw (set by invalidate). */
  dirty: boolean;
}

const views = new Set<LoopView>();
const lastTime = new WeakMap<LoopView, number>();
/** When each view was last drawn (a running count), so views left out by the budget go first next. */
const lastDrawn = new WeakMap<LoopView, number>();
let drawCount = 0;
let raf = 0;
/** The rest timer after a slow frame (0 when not resting). */
let rest: ReturnType<typeof setTimeout> | 0 = 0;
let liveNow: LoopView[] = [];
/** When the last frame began, and how many seconds after the one before: the device's usual pace. */
let lastTick = 0;
let pace = 0;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function tick(): void {
  raf = 0;
  if (views.size === 0) return;
  const t = now();
  if (gpuBusy(t)) {
    schedule();
    return;
  }
  const visible = [...views].filter((v) => v.visible());
  const movers = visible.filter((v) => v.wantsMotion());
  // Stable: the higher priority first, then the order of registration.
  const order = [...views];
  movers.sort((a, b) => b.priority() - a.priority() || order.indexOf(a) - order.indexOf(b));
  const live = new Set(movers.slice(0, LIVE_LIMIT));
  liveNow = [...live];
  for (const v of visible) if (!live.has(v)) lastTime.delete(v);
  // Live views first (the one waiting longest first), then the still views that need a redraw.
  const todo = [
    ...[...live].sort((a, b) => (lastDrawn.get(a) ?? -1) - (lastDrawn.get(b) ?? -1)),
    ...visible.filter((v) => !live.has(v) && v.dirty),
  ];
  // Measured from frame to frame, not by the time spent here: a browser may draw later, on its own.
  // One long gap (a hidden tab) is not a pace yet; a second one in a row is.
  const longest = Math.min(SLOW_STEP, Math.max(MAX_STEP, pace));
  pace = (t - lastTick) / 1000;
  lastTick = t;
  let left = false;
  for (const [i, v] of todo.entries()) {
    if (i > 0 && now() - t >= FRAME_BUDGET_MS) {
      left = true;
      break;
    }
    if (live.has(v)) {
      const last = lastTime.get(v) ?? t;
      v.frame(Math.min(longest, Math.max(0, (t - last) / 1000)), true);
      lastTime.set(v, t);
    } else v.frame(0, false);
    v.dirty = false;
    lastDrawn.set(v, ++drawCount);
  }
  frameEnds(now());
  if (live.size === 0 && !left) return;
  const spent = now() - t;
  if (spent > FRAME_BUDGET_MS) {
    rest = setTimeout(() => {
      rest = 0;
      schedule();
    }, spent);
  } else schedule();
}

function schedule(): void {
  if (raf || rest || views.size === 0) return;
  raf = typeof requestAnimationFrame !== 'undefined' ? requestAnimationFrame(tick) : 0;
}

/** Adds a view to the shared frame loop. */
export function addView(v: LoopView): void {
  views.add(v);
  schedule();
}

/** Takes a view out of the shared frame loop. */
export function removeView(v: LoopView): void {
  views.delete(v);
  lastTime.delete(v);
  lastDrawn.delete(v);
  liveNow = liveNow.filter((x) => x !== v);
  if (views.size === 0) {
    if (raf && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(raf);
    raf = 0;
    if (rest) clearTimeout(rest);
    rest = 0;
  }
}

/** Asks for a frame (call after a view became dirty, visible or started to move). */
export function wake(): void {
  schedule();
}

/** Views registered and views that moved in the last frame (for tests and the lab). */
export function loopStats(): { views: number; live: number; running: boolean } {
  return { views: views.size, live: liveNow.length, running: raf !== 0 || rest !== 0 };
}
