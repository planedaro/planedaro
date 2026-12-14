/**
 * Soft round dots in one draw call (dust, belts, star fields).
 *
 * Why not `Points`: WebGPU draws point primitives 1 pixel wide whatever size you ask for, so a
 * dust cloud that looked right in the WebGL fallback turned into a faint pixel haze on WebGPU.
 * Instead one `Sprite` is drawn `count` times (instancing) with `PointsNodeMaterial`, which
 * honours the size on both backends. Each dot reads its position and colour from instanced
 * attributes.
 */
import { AdditiveBlending, InstancedBufferAttribute, PointsNodeMaterial, Sprite } from 'three/webgpu';
import { instancedBufferAttribute, texture, uniform, uv, vec3, vec4 } from 'three/tsl';
import type { DataTexture } from 'three';
import { glowTexture } from './glow';

/** Many glowing dots drawn as one sprite: positions, colours and dispose. */
export interface SpriteCloud {
  object: Sprite;
  /** Positions (xyz per dot): change them and set `needsUpdate` to move dots. */
  positions: InstancedBufferAttribute;
  colors: InstancedBufferAttribute;
  /** Size of a dot (world units at distance 1 with size attenuation, like PointsMaterial). */
  setSize(size: number): void;
  setOpacity(opacity: number): void;
  readonly count: number;
  dispose(): void;
}

/** Options of `spriteCloud()`: dot size, opacity, colour, texture. */
export interface SpriteCloudOptions {
  size: number;
  opacity?: number;
  map?: DataTexture;
  /** Additive (glowing, default) or normal blending (dark dust lanes). */
  additive?: boolean;
}

/** `positions` and `colors` are xyz / rgb triples of the same length. */
export function spriteCloud(
  positions: Float32Array,
  colors: Float32Array,
  opts: SpriteCloudOptions,
): SpriteCloud {
  const count = Math.floor(Math.min(positions.length, colors.length) / 3);
  const pa = new InstancedBufferAttribute(positions, 3);
  const ca = new InstancedBufferAttribute(colors, 3);
  const opacity = uniform(opts.opacity ?? 1);
  const mat = new PointsNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: opts.additive === false ? undefined : AdditiveBlending,
    sizeAttenuation: true,
    size: opts.size,
  });
  // The typings return an untyped node for instanced attributes; they are vec3 here.
  mat.positionNode = instancedBufferAttribute(pa) as unknown as ReturnType<typeof vec3>;
  const tint = instancedBufferAttribute(ca) as unknown as ReturnType<typeof vec3>;
  const tex = texture(opts.map ?? glowTexture(), uv());
  mat.colorNode = vec4(tint.mul(tex.rgb), tex.a.mul(opacity));
  const object = new Sprite(mat);
  object.count = count;
  // The sprite's own bounds are one quad at the origin: never cull the whole cloud by them.
  object.frustumCulled = false;
  return {
    object,
    positions: pa,
    colors: ca,
    count,
    setSize(size) {
      mat.size = size;
    },
    setOpacity(o) {
      opacity.value = o;
    },
    dispose() {
      mat.dispose();
      object.geometry.dispose();
      object.removeFromParent();
    },
  };
}
