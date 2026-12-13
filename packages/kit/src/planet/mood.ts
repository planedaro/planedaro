/**
 * Mood card → light. The planet does not own the scene's lights (a site may already have
 * its own), so this returns values the viewer applies: key and fill light, background,
 * environment strength and how far night has fallen (pass it to `BuiltPlanet.setNight`).
 */
export interface MoodLight {
  /** 0 = day, 1 = night (windows and lanterns glow). */
  night: number;
  key: string;
  keyIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  rim: string;
  rimIntensity: number;
  background: string;
  /** Environment map strength (reflections on metal). */
  env: number;
}

const MOODS: Record<string, MoodLight> = {
  'calm-morning': {
    night: 0,
    key: '#ffe6c8',
    keyIntensity: 2.5,
    hemiSky: '#cfdcff',
    hemiGround: '#3a2f25',
    hemiIntensity: 0.65,
    rim: '#9fb8ff',
    rimIntensity: 1.1,
    background: '#0f182b',
    env: 0.95,
  },
  'busy-noon': {
    night: 0,
    key: '#fffaf0',
    keyIntensity: 3,
    hemiSky: '#e2eaff',
    hemiGround: '#40352a',
    hemiIntensity: 0.8,
    rim: '#b8c8ff',
    rimIntensity: 0.9,
    background: '#13223d',
    env: 1,
  },
  'golden-dusk': {
    night: 0.45,
    key: '#ffae66',
    keyIntensity: 2.1,
    hemiSky: '#8d86b8',
    hemiGround: '#2a1a12',
    hemiIntensity: 0.5,
    rim: '#7f8fff',
    rimIntensity: 1.3,
    background: '#160f22',
    env: 0.7,
  },
  'night-lamp': {
    // Moonlit, not black (K6b): dark palettes (deep red sand, violet crystal) still read as
    // shapes, while windows and lamps stay the brightest things on the planet.
    night: 1,
    key: '#aebcff',
    keyIntensity: 1.15,
    hemiSky: '#5c6a9e',
    hemiGround: '#1c1914',
    hemiIntensity: 0.6,
    rim: '#7d93ff',
    rimIntensity: 1.25,
    background: '#05070f',
    env: 0.45,
  },
  rainy: {
    // K7: grey daylight under clouds; windows glow a little, the planet's rain falls (see
    // planet/atmosphere.ts: the planet draws its own rain for this mood).
    night: 0.3,
    key: '#c9d3e0',
    keyIntensity: 1.5,
    hemiSky: '#9aa8bd',
    hemiGround: '#2b2c2e',
    hemiIntensity: 0.85,
    rim: '#8ea2c2',
    rimIntensity: 0.8,
    background: '#1a222e',
    env: 0.6,
  },
  festive: {
    // K7: a warm evening with every light on; the planet sets off fireworks.
    night: 0.75,
    key: '#ffc58a',
    keyIntensity: 1.6,
    hemiSky: '#7d6aa8',
    hemiGround: '#24160f',
    hemiIntensity: 0.6,
    rim: '#c08aff',
    rimIntensity: 1.3,
    background: '#160b26',
    env: 0.55,
  },
};

/** Light for a mood id; moods not built yet fall back to calm morning. */
export function moodLight(mood: string): MoodLight {
  return MOODS[mood] ?? MOODS['calm-morning']!;
}

/** Motion speed multiplier for the tempo card (0..1 → 0.4..1.6). */
export function tempoSpeed(tempo: number): number {
  return 0.4 + Math.min(1, Math.max(0, tempo)) * 1.2;
}
