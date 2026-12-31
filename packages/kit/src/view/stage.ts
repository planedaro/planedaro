/**
 * A ready scene for one planet: the lights, camera and background every Planedaro viewer uses
 * (the lab pages, `<planedaro-planet>`, `planetPng`). Before K8 each lab page set these up by
 * hand with the same numbers; they now live here, so a planet looks the same everywhere.
 *
 * The planet does not own the scene (a site may have its own); `showPlanet` only adds it and
 * applies the mood's light (see `moodLight`).
 */
import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  Vector3,
  type InstancedMesh,
  type Mesh,
  type Object3D,
  type Texture,
  type ToneMapping,
} from 'three';
import { studioEnvironment } from '../craft/index';
import { moodLight, type MoodLight } from '../planet/mood';
import { REACH_BASE, type BuiltPlanet } from '../planet/build';
import { HULL_RADIUS } from '../mixer/mix';

/** The renderer settings a stage expects (works for WebGPURenderer and WebGLRenderer). */
export interface StageRenderer {
  toneMapping: ToneMapping;
  toneMappingExposure: number;
  shadowMap: { enabled: boolean };
}

/** The standard stage for a planet: scene, camera, lights and mood. */
export interface Stage {
  scene: Scene;
  camera: PerspectiveCamera;
  key: DirectionalLight;
  hemi: HemisphereLight;
  rim: DirectionalLight;
  /** The planet on the stage, or null. */
  readonly planet: BuiltPlanet | null;
  /** Light of the planet's mood (null before a planet is shown). */
  readonly light: MoodLight | null;
  /**
   * Puts a planet on the stage (the previous one is taken off, not disposed: it belongs to
   * whoever built it) and lights it for `mood`. Shadows are switched on for its meshes.
   */
  showPlanet(planet: BuiltPlanet | null, mood?: string): void;
  /**
   * Lights the scene for the planet's night of this moment (an eclipse darkens it, see
   * `BuiltPlanet.night`). Call it after `planet.update()`; it does nothing while nothing changed.
   */
  relight(): void;
  /** Camera for a width / height ratio, looking at the planet from the standard angle. */
  frame(aspect: number, zoom?: number): void;
  /** Transparent background (for a PNG with alpha) or the mood's colour. */
  setTransparent(on: boolean): void;
  dispose(): void;
}

/** The standard view (same numbers as the lab's golden pictures). */
export const STAGE_CAMERA = { fov: 32, position: [0.4, 1.55, 4.2] as const, target: [0, 0.22, 0] as const };

/** Half the width of the key light's shadow on a plain ball and its town (planet units). */
const SHADOW_REACH = 1.4;
const BLACK = new Color('#000000');
const DAY = new Color();

/** Tone mapping and shadows as the stage was tuned for. */
export function setupRenderer(renderer: StageRenderer): void {
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
}

/** Options of `createStage()`. */
export interface StageOptions {
  /** Shadow map size of the key light (default 2048; 1024 is plenty for small views). */
  shadowSize?: number;
  /**
   * 0.4: the room light of another stage (its `scene.environment`) to use here too. A renderer
   * filters each new one before its first picture, which takes seconds without a GPU. It stays the
   * other stage's own: this one does not dispose it, and must be gone before that one is.
   */
  environment?: Texture | null;
}

/** A stage with the kit's standard camera, key light, fill and studio environment. */
export function createStage(opts: StageOptions = {}): Stage {
  const scene = new Scene();
  scene.background = new Color('#0c1020');
  const own = opts.environment ? null : studioEnvironment();
  scene.environment = opts.environment ?? own;
  const camera = new PerspectiveCamera(STAGE_CAMERA.fov, 1, 0.01, 100);
  const hemi = new HemisphereLight('#c9d6ff', '#2a1f18', 0.6);
  const key = new DirectionalLight('#fff0dc', 2.6);
  key.position.set(3, 4, 4);
  key.castShadow = true;
  const s = Math.max(256, Math.min(4096, Math.round(opts.shadowSize ?? 2048)));
  key.shadow.mapSize.set(s, s);
  key.shadow.camera.left = key.shadow.camera.bottom = -SHADOW_REACH;
  key.shadow.camera.right = key.shadow.camera.top = SHADOW_REACH;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.01;
  const rim = new DirectionalLight('#8fb0ff', 1.2);
  rim.position.set(-4, 1, -3);
  scene.add(hemi, key, rim);

  let planet: BuiltPlanet | null = null;
  let light: MoodLight | null = null;
  let transparent = false;
  let shownNight = 0;
  const target = new Vector3(...STAGE_CAMERA.target);

  const stage: Stage = {
    scene,
    camera,
    key,
    hemi,
    rim,
    get planet() {
      return planet;
    },
    get light() {
      return light;
    },
    showPlanet(p, mood = 'calm-morning') {
      if (planet && planet !== p) scene.remove(planet.object);
      planet = p;
      if (!p) return;
      p.object.traverse((o: Object3D) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh || o.userData.noExport) return;
        // Instanced repeats (rivets, bricks) are too small to cast a visible shadow.
        o.castShadow = o.userData.castShadow !== false && !(o as InstancedMesh).isInstancedMesh;
        o.receiveShadow = true;
      });
      scene.add(p.object);
      // 0.4: a form or a mountain reaches further out than the ball: its town gets shadows too.
      const half = SHADOW_REACH + Math.max(0, p.surface.max - HULL_RADIUS);
      const cam = key.shadow.camera;
      if (cam.right !== half) {
        cam.left = cam.bottom = -half;
        cam.right = cam.top = half;
        cam.updateProjectionMatrix();
      }
      stage.frame(camera.aspect);
      const m = moodLight(mood);
      light = m;
      key.color.set(m.key);
      key.intensity = m.keyIntensity;
      hemi.color.set(m.hemiSky);
      hemi.groundColor.set(m.hemiGround);
      hemi.intensity = m.hemiIntensity;
      rim.color.set(m.rim);
      rim.intensity = m.rimIntensity;
      scene.environmentIntensity = m.env;
      if (!transparent) (scene.background as Color).set(m.background);
      p.setNight(m.night);
      shownNight = p.night;
    },
    relight() {
      if (!planet || !light || planet.night === shownNight) return;
      shownNight = planet.night;
      const d = planet.night - light.night;
      // Darker: the lights go down to a fifth. Lighter (day comes to a night planet): up to a day's.
      const day = moodLight('busy-noon');
      const to = (own: number, noon: number) => (d >= 0 ? own * (1 - 0.8 * d) : own + (noon - own) * -d);
      key.intensity = to(light.keyIntensity, Math.max(light.keyIntensity, day.keyIntensity));
      hemi.intensity = to(light.hemiIntensity, Math.max(light.hemiIntensity, day.hemiIntensity));
      rim.intensity = to(light.rimIntensity, light.rimIntensity);
      scene.environmentIntensity = to(light.env, Math.max(light.env, day.env));
      if (!transparent && scene.background instanceof Color)
        scene.background
          .set(light.background)
          .lerp(d >= 0 ? BLACK : DAY.set(day.background), 0.7 * Math.abs(d));
    },
    frame(aspect, zoom = 1) {
      camera.aspect = aspect > 0 && Number.isFinite(aspect) ? aspect : 1;
      // A planet with rings or moons reaches further: step back so all of it fits.
      const reach = planet ? planet.reach / (REACH_BASE * HULL_RADIUS) : 1;
      zoom /= Math.max(1, reach);
      // A tall view keeps the whole planet in the picture: widen the vertical angle.
      camera.fov = aspect < 1 ? Math.min(70, STAGE_CAMERA.fov / Math.max(0.35, aspect)) : STAGE_CAMERA.fov;
      const z = Math.max(0.1, Math.min(5, zoom));
      const p = STAGE_CAMERA.position;
      camera.position.set(p[0] / z, p[1] / z, p[2] / z).add(target.clone().multiplyScalar(1 - 1 / z));
      camera.up.set(0, 1, 0);
      camera.lookAt(target);
      camera.updateProjectionMatrix();
    },
    setTransparent(on) {
      transparent = on;
      scene.background = on ? null : new Color(light?.background ?? '#0c1020');
    },
    dispose() {
      if (planet) scene.remove(planet.object);
      planet = null;
      own?.dispose();
      key.shadow.map?.dispose();
      key.dispose();
      rim.dispose();
      hemi.dispose();
    },
  };
  stage.frame(1);
  return stage;
}
