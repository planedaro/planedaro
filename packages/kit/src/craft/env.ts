/**
 * A painted environment map. Metal (copper, brass) is only as good as what it reflects:
 * without an environment it renders almost black. This paints a soft studio sky with a warm
 * key, a cool fill and a dark floor, cheap enough to make at start-up.
 */
import { CanvasTexture, EquirectangularReflectionMapping, SRGBColorSpace } from 'three';

/** Colours of the studio environment: sky top, horizon and ground. */
export interface EnvOptions {
  top?: string;
  horizon?: string;
  bottom?: string;
  /** Warm key light colour. */
  key?: string;
  /** Cool fill light colour. */
  fill?: string;
}

/** A soft studio environment map (canvas texture) for reflections on metal and glass. */
export function studioEnvironment(o: EnvOptions = {}): CanvasTexture {
  const w = 512;
  const h = 256;
  const c =
    typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, o.top ?? '#4a5470');
  g.addColorStop(0.48, o.horizon ?? '#b9b2a6');
  g.addColorStop(0.52, '#5b544c');
  g.addColorStop(1, o.bottom ?? '#15130f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const blob = (x: number, y: number, r: number, color: string, a: number) => {
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, color);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = a;
    ctx.fillStyle = rg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  };
  blob(w * 0.3, h * 0.28, 70, o.key ?? '#fff1d6', 1);
  blob(w * 0.3, h * 0.28, 22, '#ffffff', 1);
  blob(w * 0.78, h * 0.35, 90, o.fill ?? '#9fb8ff', 0.6);
  blob(w * 0.55, h * 0.12, 120, '#ffffff', 0.25);
  const t = new CanvasTexture(c as HTMLCanvasElement);
  t.mapping = EquirectangularReflectionMapping;
  t.colorSpace = SRGBColorSpace;
  return t;
}
