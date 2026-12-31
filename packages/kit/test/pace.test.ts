/**
 * The page never runs ahead of the graphics card: on a slow one, pictures asked for faster than they
 * are drawn piled up for seconds, and a click's answer waited behind them all.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addView, loopStats, removeView, type LoopView } from '../src/view/loop';
import { drew, forgetFrames, frameEnds, framesAhead, gpuBusy, gpuCaughtUp, gpuSlow } from '../src/view/pace';

/** A graphics card that needs `cost` ms for a frame and draws one after the other. */
function card(cost: number) {
  let free = 0;
  return {
    draw(now: number) {
      free = Math.max(free, now) + cost;
      const mine = free;
      drew(() => () => clock >= mine);
    },
    /** How long the work still waiting would take. */
    backlog: () => Math.max(0, free - clock),
  };
}

let clock = 0;
beforeEach(() => {
  clock = 0;
  forgetFrames();
});

/** Asks for a picture at every animation frame for a while, as a preview does. */
function run(cost: number, ms: number): { frames: number; worst: number } {
  const c = card(cost);
  let frames = 0;
  let worst = 0;
  for (const end = clock + ms; clock < end; clock += 16) {
    if (gpuBusy(clock)) continue;
    c.draw(clock);
    frameEnds(clock);
    frames++;
    worst = Math.max(worst, c.backlog());
  }
  return { frames, worst };
}

describe('gpuBusy', () => {
  it('a card that keeps up gets every frame', () => {
    expect(run(10, 1600).frames).toBe(100);
    expect(run(15, 1600).frames).toBe(100);
  });

  it('a slow card never has more than two pictures waiting, and still draws all the time', () => {
    const { frames, worst } = run(300, 9000);
    expect(worst).toBeLessThanOrEqual(600);
    expect(frames).toBeGreaterThanOrEqual(26);
  });

  it('a frame without a drawing leaves nothing to wait for', () => {
    frameEnds(0);
    expect(gpuBusy(1)).toBe(false);
  });

  it('counts the pictures on their way', () => {
    const c = card(300);
    for (let i = 0; i < 2; i++) {
      c.draw(0);
      frameEnds(0);
    }
    expect(framesAhead(0)).toBe(2);
    const mine = {};
    c.draw(0);
    frameEnds(0, mine);
    expect(framesAhead(0)).toBe(3);
    expect(framesAhead(0, mine)).toBe(1);
    expect(framesAhead((clock = 300))).toBe(2);
    expect(framesAhead((clock = 900))).toBe(0);
  });

  it('knows a slow device after two slow pictures in a row, and a fast one again after one', () => {
    run(200, 100);
    expect(gpuSlow(clock)).toBe(false);
    run(200, 1000);
    expect(gpuSlow(clock)).toBe(true);
    for (const end = clock + 400; clock < end; clock += 16) framesAhead(clock);
    run(10, 100);
    expect(gpuSlow(clock)).toBe(false);
  });

  it('a pause in which nobody asked does not make a device slow', () => {
    for (let i = 0; i < 5; i++) {
      run(10, 16);
      clock += 5000;
      expect(gpuSlow(clock)).toBe(false);
    }
  });

  it('waits for the pictures asked for until now, not for later ones', async () => {
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    let done = 0;
    const first = Promise.resolve().then(gpuCaughtUp);
    await first;
    drew(() => () => done > 0);
    frameEnds(0);
    let caught = false;
    const wait = gpuCaughtUp().then(() => (caught = true));
    await new Promise((ok) => setTimeout(ok, 30));
    expect(caught).toBe(false);
    drew(() => () => false);
    frameEnds(0);
    done = 1;
    await wait;
    expect(framesAhead(0)).toBe(1);
    vi.restoreAllMocks();
  });

  it('gives up on a card that never answers', () => {
    drew(() => () => false);
    frameEnds(0);
    expect(gpuBusy(1000)).toBe(true);
    expect(gpuBusy(30_000)).toBe(false);
  });
});

describe('the frame loop', () => {
  let next: (() => void) | null = null;
  beforeEach(() => {
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => ((next = cb), 1));
    vi.stubGlobal('cancelAnimationFrame', () => (next = null));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('holds a moving view back while the card is busy, and goes on afterwards', () => {
    const c = card(400);
    let frames = 0;
    let worst = 0;
    const view: LoopView = {
      dirty: true,
      visible: () => true,
      wantsMotion: () => true,
      priority: () => 0,
      frame() {
        frames++;
        c.draw(clock);
        worst = Math.max(worst, c.backlog());
      },
    };
    addView(view);
    for (let i = 0; i < 500; i++) {
      clock += 16;
      const cb = next;
      next = null;
      cb?.();
      expect(loopStats().running).toBe(true);
    }
    removeView(view);
    // 8 seconds at 400 ms a picture.
    expect(frames).toBeGreaterThanOrEqual(17);
    expect(frames).toBeLessThanOrEqual(21);
    expect(worst).toBeLessThanOrEqual(800);
  });
});
