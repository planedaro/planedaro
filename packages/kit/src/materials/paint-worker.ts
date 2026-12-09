/**
 * Worker entry for material painting. Create it from your app, for example with Vite:
 *
 *   const worker = new Worker(new URL('@planedaro/kit/paint-worker', import.meta.url), { type: 'module' });
 *   const painter = createPainter(worker); // PaintClient
 *
 * Messages: { id, req: PaintRequest } in, { id, result } or { id, error } out.
 */
import { paintMaterial, transferables, type PaintRequest } from './paint';

interface WorkerScope {
  addEventListener(type: 'message', fn: (e: MessageEvent<{ id: number; req: PaintRequest }>) => void): void;
  postMessage(msg: unknown, transfer?: Transferable[]): void;
}
const scope = self as unknown as WorkerScope;

scope.addEventListener('message', (e) => {
  const { id, req } = e.data;
  try {
    const result = paintMaterial(req);
    scope.postMessage({ id, result }, transferables(result));
  } catch (err) {
    scope.postMessage({ id, error: String(err) });
  }
});
