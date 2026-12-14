/**
 * A small promise wrapper around the paint worker, with a main-thread fallback and a cache,
 * so the same material with the same colours is only painted once.
 */
import { paintMaterial, type PaintRequest, type PaintResult } from './paint';

/** Paints materials, in workers or on the main thread, with a shared cache. Made by `createPainter()`. */
export interface PaintClient {
  paint(req: PaintRequest): Promise<PaintResult>;
  /** Stops the worker and clears the cache. */
  dispose(): void;
}

const key = (r: PaintRequest) =>
  [
    r.material,
    r.main,
    r.accent,
    r.wear.toFixed(2),
    r.seed >>> 0,
    r.width ?? 1024,
    r.height ?? 512,
    r.wrapX ?? true,
  ].join('|');

/**
 * Pass one or more Workers running `paint-worker` (several paint in parallel); without any,
 * painting runs on the main thread.
 */
export function createPainter(workers?: Worker | Worker[], cacheSize = 32): PaintClient {
  const pool = workers === undefined ? [] : Array.isArray(workers) ? [...workers] : [workers];
  let turn = 0;
  let next = 1;
  const pending = new Map<
    number,
    { ok: (r: PaintResult) => void; fail: (e: Error) => void; worker: Worker }
  >();
  const cache = new Map<string, Promise<PaintResult>>();
  const onMessage = (e: MessageEvent<{ id: number; result?: PaintResult; error?: string }>) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    if (e.data.result) p.ok(e.data.result);
    else p.fail(new Error(e.data.error ?? 'paint failed'));
  };
  // A worker that fails to start (a page's CSP forbids it, the script is missing) or crashes
  // fires "error" and never answers: its requests fail at once, and it leaves the pool, so
  // later paints go to the other workers or, with none left, to the main thread (K8 hardening;
  // before, such a paint waited for ever).
  const onError = (w: Worker) => (e: Event) => {
    e.preventDefault?.();
    const i = pool.indexOf(w);
    if (i >= 0) pool.splice(i, 1);
    w.removeEventListener('message', onMessage);
    w.terminate();
    for (const [id, p] of pending) {
      if (p.worker !== w) continue;
      pending.delete(id);
      p.fail(new Error('paint worker failed'));
    }
  };
  const errorHandlers = new Map<Worker, (e: Event) => void>();
  for (const w of pool) {
    w.addEventListener('message', onMessage);
    const h = onError(w);
    errorHandlers.set(w, h);
    w.addEventListener('error', h);
    w.addEventListener('messageerror', h);
  }

  const run = (req: PaintRequest): Promise<PaintResult> => {
    const worker = pool.length ? pool[turn++ % pool.length]! : null;
    if (!worker) {
      // Yield first so a caller can show a loading state.
      return new Promise((ok, fail) =>
        setTimeout(() => {
          try {
            ok(paintMaterial(req));
          } catch (err) {
            fail(err instanceof Error ? err : new Error(String(err)));
          }
        }, 0),
      );
    }
    const id = next++;
    return new Promise((ok, fail) => {
      pending.set(id, { ok, fail, worker });
      worker.postMessage({ id, req });
    });
  };

  return {
    paint(req) {
      const k = key(req);
      const hit = cache.get(k);
      if (hit) {
        cache.delete(k);
        cache.set(k, hit);
        return hit;
      }
      const p = run(req);
      cache.set(k, p);
      p.catch(() => cache.delete(k));
      while (cache.size > cacheSize) cache.delete(cache.keys().next().value as string);
      return p;
    },
    dispose() {
      for (const w of pool) {
        w.removeEventListener('message', onMessage);
        const h = errorHandlers.get(w);
        if (h) {
          w.removeEventListener('error', h);
          w.removeEventListener('messageerror', h);
        }
        w.terminate();
      }
      for (const p of pending.values()) p.fail(new Error('painter disposed'));
      pending.clear();
      cache.clear();
    },
  };
}
