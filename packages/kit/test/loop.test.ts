/**
 * The shared frame loop keeps every frame short: past FRAME_BUDGET_MS the remaining views wait
 * for the next frame, the ones left out go first next time, and nothing is drawn twice while
 * another view still waits. After a frame that drew longer than the budget the loop rests as long
 * as it drew, so the page keeps at least half of the main thread. (A CI run once froze the page for seconds: every planet's picture
 * was copied in one frame, and without a GPU each copy is slow.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FRAME_BUDGET_MS, LIVE_LIMIT, addView, loopStats, removeView, type LoopView } from '../src/view/loop';

let clock = 0;
let frames: FrameRequestCallback[] = [];
/** Rest timers the loop set after slow frames (fake: they run when `step()` finds no frame). */
let timers: { cb: () => void; ms: number }[] = [];
const added: LoopView[] = [];

beforeEach(() => {
  clock = 0;
  frames = [];
  timers = [];
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
  vi.stubGlobal('setTimeout', (cb: () => void, ms: number) => timers.push({ cb, ms }));
  vi.stubGlobal('clearTimeout', () => (timers = []));
});
afterEach(() => {
  for (const v of added.splice(0)) removeView(v);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/**
 * Runs the next animation frame; returns false when the loop asked for none. When the loop is
 * resting after a slow frame, the rest passes first (the clock moves on by it).
 */
function step(): boolean {
  if (frames.length === 0 && timers.length > 0) {
    const t = timers.shift()!;
    clock += t.ms;
    t.cb();
  }
  const cb = frames.shift();
  if (!cb) return false;
  cb(clock);
  return true;
}

/** A view whose every frame costs `cost` ms of the (fake) clock and is logged. */
function view(name: string, cost: number, opts: { moving?: boolean } = {}) {
  const log: { name: string; dt: number; live: boolean }[] = [];
  const v: LoopView & { log: typeof log } = {
    log,
    dirty: true,
    visible: () => true,
    wantsMotion: () => opts.moving === true,
    priority: () => 0,
    frame(dt, live) {
      log.push({ name, dt, live });
      clock += cost;
    },
  };
  added.push(v);
  return v;
}

describe('frame loop budget', () => {
  it('draws still views a few per frame, every one once, then stops', () => {
    const vs = Array.from({ length: 10 }, (_, i) => view(`s${i}`, 5));
    for (const v of vs) addView(v);
    const per: number[] = [];
    while (step()) {
      const before = per.reduce((a, b) => a + b, 0);
      per.push(vs.reduce((n, v) => n + v.log.length, 0) - before);
      clock += 16;
    }
    // 5 ms each with a 12 ms budget: three per frame (0, 5, 10 ms), never more.
    expect(FRAME_BUDGET_MS).toBe(12);
    expect(per).toEqual([3, 3, 3, 1]);
    for (const v of vs) expect(v.log).toHaveLength(1);
    expect(loopStats().running).toBe(false);
  });

  it('always draws at least one view, however slow', () => {
    const vs = Array.from({ length: 3 }, (_, i) => view(`slow${i}`, 500));
    for (const v of vs) addView(v);
    let n = 0;
    while (step()) n++;
    expect(n).toBe(3);
    for (const v of vs) expect(v.log).toHaveLength(1);
  });

  it('moving views take turns: the one waiting longest goes first, its step covers the wait', () => {
    const vs = Array.from({ length: LIVE_LIMIT }, (_, i) => view(`m${i}`, 10, { moving: true }));
    for (const v of vs) addView(v);
    for (let f = 0; f < 9; f++) {
      step();
      clock += 16;
    }
    // Two fit in each frame (0 and 10 ms), so in nine frames each of the six moved three times.
    for (const v of vs) expect(v.log.filter((e) => e.live)).toHaveLength(3);
    // The first frame of a view is a zero step; later steps are the real time since its last frame.
    const later = vs.flatMap((v) => v.log.slice(1).map((e) => e.dt));
    expect(Math.min(...later)).toBeGreaterThan(0.05);
    expect(Math.max(...later)).toBeLessThanOrEqual(0.25);
    expect(loopStats().live).toBe(LIVE_LIMIT);
  });

  it('after a slow frame the page gets at least as much free time as the frame took', () => {
    const slow = view('slow', 300, { moving: true });
    addView(slow);
    const starts: number[] = [];
    for (let f = 0; f < 8; f++) {
      step();
      starts.push(clock - 300);
    }
    // Every frame drew for 300 ms; the next one began no sooner than 300 ms after it ended.
    for (let i = 1; i < starts.length; i++) expect(starts[i]! - starts[i - 1]!).toBeGreaterThanOrEqual(600);
    expect(slow.log).toHaveLength(8);
    expect(loopStats().running).toBe(true);
    removeView(slow);
    expect(loopStats()).toEqual({ views: 0, live: 0, running: false });
    expect(timers).toHaveLength(0);
  });

  it('frames within the budget follow each other with no rest', () => {
    const quick = view('quick', 4, { moving: true });
    addView(quick);
    for (let f = 0; f < 5; f++) {
      step();
      clock += 16;
    }
    expect(quick.log).toHaveLength(5);
    expect(timers).toHaveLength(0);
  });

  it('a removed view is never drawn again and the loop stops when no view is left', () => {
    const a = view('a', 5);
    const b = view('b', 5);
    addView(a);
    addView(b);
    removeView(b);
    while (step()) clock += 16;
    expect(a.log).toHaveLength(1);
    expect(b.log).toHaveLength(0);
    removeView(a);
    expect(loopStats()).toEqual({ views: 0, live: 0, running: false });
  });
});
