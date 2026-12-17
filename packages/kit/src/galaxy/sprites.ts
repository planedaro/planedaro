/**
 * Soft round dots in one draw call (dust, belts, star fields), and glow sprites in one draw call
 * (`glowBatch()`, the galaxy centre's puffs, flames and comet heads).
 *
 * Why not `Points`: WebGPU draws point primitives 1 pixel wide whatever size you ask for, so a
 * dust cloud that looked right in the WebGL fallback turned into a faint pixel haze on WebGPU.
 * Instead one `Sprite` is drawn `count` times (instancing) with `PointsNodeMaterial`, which
 * honours the size on both backends. Each dot reads its position and colour from instanced
 * attributes.
 */
import {
  AdditiveBlending,
  InstancedBufferAttribute,
  PointsNodeMaterial,
  Sprite,
  SpriteNodeMaterial,
} from 'three/webgpu';
import { float, instancedBufferAttribute, materialColor, texture, uniform, uv, vec3, vec4 } from 'three/tsl';
import type { Color, DataTexture } from 'three';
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

/** Many glow sprites drawn in one call, each with its own place, size and colour. */
export interface GlowBatch {
  object: Sprite;
  readonly count: number;
  /** Puts glow `i` at (x, y, z) in the batch's space with a world size of `size` (like `Sprite.scale`). */
  set(i: number, x: number, y: number, z: number, size: number): void;
  /** Colour of glow `i` (it tints the glow texture, like `SpriteMaterial.color`). */
  setColor(i: number, color: Color): void;
  /** Sends the changes made with `set()` / `setColor()` to the GPU. */
  commit(): void;
  setOpacity(opacity: number): void;
  dispose(): void;
}

/**
 * `count` glow sprites in one draw call. It draws what `count` separate `Sprite`s with
 * `glowSprite(color, opacity)` would draw: the same world-sized camera-facing quad, the same
 * texture, colour and additive blending. Additive light adds up in any order, so drawing the
 * glows together instead of one by one does not change the picture.
 *
 * Unlike `spriteCloud()` the size is in world units (like `Sprite.scale`), not in point-size units.
 */
export function glowBatch(count: number, opacity = 1): GlowBatch {
  const offsets = new InstancedBufferAttribute(new Float32Array(count * 3), 3);
  const sizes = new InstancedBufferAttribute(new Float32Array(count).fill(1), 1);
  const colors = new InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3);
  const mat = new SpriteNodeMaterial({
    map: glowTexture(),
    opacity,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  // The typings return an untyped node for instanced attributes; they are vec3 / float here.
  mat.positionNode = instancedBufferAttribute(offsets) as unknown as ReturnType<typeof vec3>;
  mat.scaleNode = instancedBufferAttribute(sizes) as unknown as ReturnType<typeof float>;
  // materialColor = colour × texture, as a SpriteMaterial draws; the instance colour tints it.
  const tint = instancedBufferAttribute(colors) as unknown as ReturnType<typeof vec3>;
  mat.colorNode = vec4(tint, 1).mul(materialColor);
  const object = new Sprite(mat);
  object.count = count;
  // The sprite's own bounds are one quad at the origin: never cull the whole batch by them.
  object.frustumCulled = false;
  return {
    object,
    count,
    set(i, x, y, z, size) {
      offsets.setXYZ(i, x, y, z);
      sizes.setX(i, size);
    },
    setColor(i, color) {
      colors.setXYZ(i, color.r, color.g, color.b);
    },
    commit() {
      offsets.needsUpdate = true;
      sizes.needsUpdate = true;
      colors.needsUpdate = true;
    },
    setOpacity(o) {
      mat.opacity = o;
    },
    dispose() {
      mat.dispose();
      object.geometry.dispose();
      object.removeFromParent();
    },
  };
}
