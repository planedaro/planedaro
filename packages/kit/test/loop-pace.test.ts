/**
 * How far a moving view goes in one frame: in real time also on a device whose every frame is slow
 * (a five-second event once took a minute there), but without a jump after a hidden tab.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_STEP, SLOW_STEP, addView, removeView, type LoopView } from '../src/view/loop';

let clock = 0;
/** How much later than asked the browser gives a frame (it is still busy drawing the last one). */
let late = 0;
let next: { cb: () => void; ms: number }[] = [];
let shown: LoopView | null = null;

beforeEach(() => {
  clock = 0;
  late = 0;
  next = [];
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => next.push({ cb, ms: 16 }));
  vi.stubGlobal('cancelAnimationFrame', () => (next = []));
  vi.stubGlobal('setTimeout', (cb: () => void, ms: number) => next.push({ cb, ms }));
  vi.stubGlobal('clearTimeout', () => (next = []));
});
afterEach(() => {
  if (shown) removeView(shown);
  shown = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Runs the next frame or rest of the loop; the clock moves on by the wait. */
function step(): void {
  const n = next.shift()!;
  clock += n.ms + late;
  n.cb();
}

/** A moving view whose frames cost `cost` ms; `dts` are the steps it was given. */
function moving(cost: number): number[] {
  const dts: number[] = [];
  shown = {
    dirty: true,
    visible: () => true,
    wantsMotion: () => true,
    priority: () => 0,
    frame(dt) {
      dts.push(dt);
      clock += cost;
    },
  };
  addView(shown);
  return dts;
}

describe('the step of a moving view', () => {
  /** Runs `frames` frames; the played part of the clock, from the second step on. */
  const playedPart = (cost: number, frames: number) => {
    const dts = moving(cost);
    while (dts.length < 2) step();
    const from = clock;
    while (dts.length < frames) step();
    return (dts.slice(2).reduce((a, b) => a + b, 0) * 1000) / (clock - from);
  };

  it('follows the clock on a device whose frames are always slow', () => {
    expect(playedPart(400, 8)).toBeCloseTo(1, 6);
  });

  it('follows the clock when the browser draws later and gives frames seldom', () => {
    late = 900;
    expect(playedPart(1, 8)).toBeCloseTo(1, 6);
  });

  it('is never longer than SLOW_STEP, however slow the device', () => {
    const dts = moving(3000);
    while (dts.length < 5) step();
    expect(Math.max(...dts)).toBe(SLOW_STEP);
  });

  it('does not jump after a hidden tab on a quick device', () => {
    const dts = moving(4);
    while (dts.length < 5) step();
    clock += 60_000;
    step();
    expect(dts.at(-1)).toBe(MAX_STEP);
  });
});
