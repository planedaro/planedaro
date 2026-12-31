/**
 * Keeps the page from running ahead of the graphics card (0.4). Asking for a picture returns at
 * once; the drawing happens later. A device that needs 300 ms for a picture but is asked for one
 * every 16 ms collects seconds of old pictures, and whatever comes next (a click's answer, another
 * planet, the photo window) waits behind them all. So whoever draws again and again marks the end
 * of each frame and draws the next one only when the card has kept up.
 *
 * No three.js here: `gpuBusy()` is asked once per animation frame.
 */

/** Answers whether the work asked for before it was made is finished. */
export type Fence = () => boolean;

/** Frames that may be on their way at once on a device that keeps up (it stays smooth that way). */
const AHEAD = 2;
/** A frame that takes longer than this (ms) is slow: the next one waits until it is finished. */
const SLOW_MS = 50;
/** A frame never finished after this long (ms) is given up: a lost context must not stop the page. */
const GIVE_UP_MS = 20_000;

/** Slow frames in a row before the device itself counts as slow: one alone may be a planet's first. */
const SLOW_RUN = 2;
/** A frame that takes this long (ms) counts for all of them: no planet's first picture is that heavy. */
const VERY_SLOW_MS = 500;

/** `seen` is when a frame was last found unfinished, `by` who drew it (the frame loop: undefined). */
let ahead: { done: Fence; at: number; seen: number; by?: object }[] = [];
let slowRun = 0;
let makeFence: (() => Fence) | null = null;

/** Tells that something was drawn; `fence` makes the fence behind it when the frame ends. */
export function drew(fence: () => Fence): void {
  makeFence = fence;
}

/** The end of a frame: everything drawn since the last one is finished together. */
export function frameEnds(now: number, by?: object): void {
  if (!makeFence) return;
  ahead.push({ done: makeFence(), at: now, seen: now, by });
  makeFence = null;
}

/** Frames asked for that the graphics card has not finished; with `by` only the ones it drew. */
export function framesAhead(now: number, by?: object): number {
  while (ahead.length) {
    const first = ahead[0]!;
    if (!first.done() && now - first.at < GIVE_UP_MS) {
      first.seen = now;
      break;
    }
    // It finished somewhere between the last look and this one. A long pause between the two (nothing
    // moved, nobody asked) says nothing about the device.
    if (now - first.at <= SLOW_MS) slowRun = 0;
    else if (first.seen - first.at > VERY_SLOW_MS) slowRun = SLOW_RUN;
    else if (first.seen - first.at > SLOW_MS) slowRun++;
    ahead.shift();
  }
  return by ? ahead.filter((f) => f.by === by).length : ahead.length;
}

/** True while the graphics card is still busy with earlier frames: whoever draws all the time waits. */
export function gpuBusy(now: number): boolean {
  if (!framesAhead(now)) return false;
  const first = ahead[0]!;
  return slowRun > 0 || ahead.length >= AHEAD || now - first.at > SLOW_MS;
}

/** True when the device has needed long for each of its last few frames: a smaller picture helps. */
export function gpuSlow(now: number): boolean {
  framesAhead(now);
  return slowRun >= SLOW_RUN;
}

/** Resolves when the graphics card has finished every frame asked for until now (not later ones). */
export async function gpuCaughtUp(): Promise<void> {
  const last = ahead.at(-1);
  while (last && framesAhead(performance.now()) && ahead.includes(last))
    await new Promise((ok) => setTimeout(ok, 8));
}

/** Forgets the frames on their way (their renderer is gone). */
export function forgetFrames(): void {
  ahead = [];
  slowRun = 0;
  makeFence = null;
}
