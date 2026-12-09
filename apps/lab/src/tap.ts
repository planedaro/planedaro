import * as THREE from 'three/webgpu';

/**
 * Calls `onTap` when the user clicks or taps `target` without dragging.
 *
 * A press counts as a tap only when the pointer moves less than 6 px and is
 * released within 400 ms, so turning the view with OrbitControls never
 * triggers it.
 */
export function onTap(
  canvas: HTMLCanvasElement,
  camera: THREE.Camera,
  target: () => THREE.Object3D,
  handler: () => void,
): void {
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let down: { x: number; y: number; t: number; id: number } | null = null;

  canvas.addEventListener('pointerdown', (e) => {
    down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId } : null;
  });
  canvas.addEventListener('pointerup', (e) => {
    const d = down;
    down = null;
    if (!d || d.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 || performance.now() - d.t > 400) return;
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    if (ray.intersectObject(target(), true).length > 0) handler();
  });
}
