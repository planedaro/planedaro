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
    // Brighter since 0.2 (Zehra: evening planets read too dark on a page): a stronger warm sun
    // and a lighter violet sky fill; windows still come on (night 0.45).
    night: 0.45,
    key: '#ffb574',
    keyIntensity: 2.8,
    hemiSky: '#a49cc8',
    hemiGround: '#3a2618',
    hemiIntensity: 0.9,
    rim: '#8e9cff',
    rimIntensity: 1.4,
    background: '#160f22',
    env: 0.8,
  },
  'night-lamp': {
    // Moonlit, not black (K6b): dark palettes (deep red sand, violet crystal) still read as
    // shapes, while windows and lamps stay the brightest things on the planet. Since 0.2 the
    // moon is brighter and the sky fill lighter (Zehra: night planets read too dark on a page);
    // the light stays cool and blue, so it still looks like night next to the warm windows.
    night: 1,
    key: '#b8c6ff',
    keyIntensity: 1.95,
    hemiSky: '#7383bd',
    hemiGround: '#26221b',
    hemiIntensity: 1.15,
    rim: '#8aa0ff',
    rimIntensity: 1.45,
    background: '#05070f',
    env: 0.7,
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
    // Brighter since 0.2, like golden dusk.
    night: 0.75,
    key: '#ffc994',
    keyIntensity: 2.25,
    hemiSky: '#9480c0',
    hemiGround: '#32201a',
    hemiIntensity: 1,
    rim: '#c896ff',
    rimIntensity: 1.4,
    background: '#160b26',
    env: 0.65,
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
