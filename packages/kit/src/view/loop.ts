/**
 * One frame loop for every view on the page (K8). Views register; each frame the loop asks the
 * visible ones to draw, and lets at most `LIVE_LIMIT` of them move at the same time (spin, walk,
 * poke show). The rest keep the last picture in their own canvas, which costs nothing.
 *
 * A view that does not move is drawn only when something changes (`invalidate()`). The loop
 * stops itself when nothing is left to draw, so an idle page uses no CPU or GPU.
 */

/** How many views may move at once (the K8 proposal: about six live planets on a phone). */
export const LIVE_LIMIT = 6;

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
let raf = 0;
let liveNow: LoopView[] = [];

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function tick(): void {
  raf = 0;
  const t = now();
  const visible = [...views].filter((v) => v.visible());
  const movers = visible.filter((v) => v.wantsMotion());
  // Stable: the higher priority first, then the order of registration.
  const order = [...views];
  movers.sort((a, b) => b.priority() - a.priority() || order.indexOf(a) - order.indexOf(b));
  const live = new Set(movers.slice(0, LIVE_LIMIT));
  liveNow = [...live];
  for (const v of visible) {
    if (live.has(v)) {
      const last = lastTime.get(v) ?? t;
      // Cap the step: after a hidden tab or a long task, motion resumes instead of jumping.
      v.frame(Math.min(0.25, Math.max(0, (t - last) / 1000)), true);
      lastTime.set(v, t);
      v.dirty = false;
    } else {
      lastTime.delete(v);
      if (v.dirty) {
        v.dirty = false;
        v.frame(0, false);
      }
    }
  }
  if (live.size > 0 || visible.some((v) => v.dirty)) schedule();
}

function schedule(): void {
  if (raf || views.size === 0) return;
  raf = typeof requestAnimationFrame !== 'undefined' ? requestAnimationFrame(tick) : 0;
}

export function addView(v: LoopView): void {
  views.add(v);
  schedule();
}

export function removeView(v: LoopView): void {
  views.delete(v);
  lastTime.delete(v);
  liveNow = liveNow.filter((x) => x !== v);
  if (views.size === 0 && raf && typeof cancelAnimationFrame !== 'undefined') {
    cancelAnimationFrame(raf);
    raf = 0;
  }
}

/** Asks for a frame (call after a view became dirty, visible or started to move). */
export function wake(): void {
  schedule();
}

/** Views registered and views that moved in the last frame (for tests and the lab). */
export function loopStats(): { views: number; live: number; running: boolean } {
  return { views: views.size, live: liveNow.length, running: raf !== 0 };
}
