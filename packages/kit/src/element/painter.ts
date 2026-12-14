/**
 * The element's material painting: one PaintClient for the whole page (its cache is shared, so
 * 40 planets of one style paint each material once). It paints in an inline Web Worker; where
 * a page's Content Security Policy forbids blob: workers, or a worker fails, painting falls
 * back to the main thread for good (slower, never broken).
 *
 * Honest note: painting is shared, GPU textures are not. Each built planet owns its textures,
 * because `BuiltPlanet.dispose()` and night light change its materials (see the planet element guide in apps/docs).
 */
import { createPainter, type PaintClient } from '../materials/client';
import { makeMaterial } from '../materials/material';
import type { PaintRequest, PaintResult } from '../materials/paint';
import type { MaterialSource } from '../planet/build';
// Vite turns this import into a Worker class with the worker's code inlined (no extra file);
// oxlint cannot see the default export Vite makes for `?worker` imports.
// oxlint-disable-next-line import/default
import PaintWorker from '../materials/paint-worker?worker&inline';

let client: PaintClient | null = null;

function workers(): Worker[] {
  const n = Math.max(
    1,
    Math.min(3, ((typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 2) - 1),
  );
  const out: Worker[] = [];
  try {
    for (let i = 0; i < n; i++) out.push(new PaintWorker());
  } catch {
    for (const w of out) w.terminate();
    return [];
  }
  return out;
}

/** The page's painter: workers first, main thread after the first worker failure. */
export function elementPainter(): PaintClient {
  if (client) return client;
  let viaWorkers: PaintClient | null = null;
  const pool = workers();
  if (pool.length) viaWorkers = createPainter(pool, 96);
  const main = createPainter(undefined, 96);
  client = {
    async paint(req: PaintRequest): Promise<PaintResult> {
      if (viaWorkers) {
        try {
          return await viaWorkers.paint(req);
        } catch {
          viaWorkers.dispose();
          viaWorkers = null;
        }
      }
      return main.paint(req);
    },
    dispose() {
      viaWorkers?.dispose();
      main.dispose();
      client = null;
    },
  };
  return client;
}

/** Material source for planets built by the element. */
export function elementMaterials(): MaterialSource {
  const p = elementPainter();
  return async (req) => makeMaterial(await p.paint(req.paint), { wrapX: true, repeat: req.repeat });
}
