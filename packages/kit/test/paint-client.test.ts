/**
 * K8 hardening: a paint worker that fails (blocked by a page's Content Security Policy, missing
 * script, crash) used to leave its paint waiting for ever. Now its requests fail at once and
 * later paints go to the remaining workers, or to the main thread when none is left.
 */
import { describe, expect, it } from 'vitest';
import { createPainter } from '../src/materials/client';
import type { PaintRequest } from '../src/materials/paint';

/** A stand-in Worker: answers like paint-worker, or fails on demand. */
class FakeWorker extends EventTarget {
  terminated = false;
  constructor(private readonly mode: 'ok' | 'error' | 'silent') {
    super();
  }
  postMessage(msg: { id: number; req: PaintRequest }): void {
    queueMicrotask(() => {
      if (this.mode === 'error') this.dispatchEvent(new Event('error'));
      else if (this.mode === 'ok')
        this.dispatchEvent(
          new MessageEvent('message', {
            data: {
              id: msg.id,
              result: {
                width: 1,
                height: 1,
                color: new Uint8ClampedArray(4),
                normal: new Uint8ClampedArray(4),
                orm: new Uint8ClampedArray(4),
                emissive: null,
                ms: 0,
              },
            },
          }),
        );
    });
  }
  terminate(): void {
    this.terminated = true;
  }
}

const req = (seed: number): PaintRequest => ({
  material: 'rock',
  main: '#806040',
  accent: '#203040',
  wear: 0.3,
  seed,
  width: 16,
  height: 16,
});

describe('createPainter with failing workers', () => {
  it('fails the request of a broken worker at once and drops the worker', async () => {
    const bad = new FakeWorker('error');
    const good = new FakeWorker('ok');
    const workers = [bad, good] as unknown as Worker[];
    const p = createPainter(workers);
    await expect(p.paint(req(1))).rejects.toThrow('paint worker failed');
    expect(bad.terminated).toBe(true);
    expect(workers).toHaveLength(2); // the caller's array is not changed
    // Every later paint goes to the good worker.
    for (let s = 2; s < 6; s++) await expect(p.paint(req(s))).resolves.toMatchObject({ width: 1 });
    p.dispose();
    expect(good.terminated).toBe(true);
  });

  it('paints on the main thread once no worker is left', async () => {
    const p = createPainter([new FakeWorker('error')] as unknown as Worker[]);
    await expect(p.paint(req(1))).rejects.toThrow();
    const r = await p.paint(req(2));
    expect(r.width).toBe(16); // painted for real (the fake would say 1)
    p.dispose();
  });

  it('dispose fails what is still waiting', async () => {
    const p = createPainter([new FakeWorker('silent')] as unknown as Worker[]);
    const waiting = p.paint(req(1));
    p.dispose();
    await expect(waiting).rejects.toThrow('painter disposed');
  });
});
