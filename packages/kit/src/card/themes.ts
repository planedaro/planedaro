/** Card colours. Three sky times like a sky atlas plate; a site may pass its own colours. */
export interface CardTheme {
  /** Background. */
  bg: string;
  /** Second background colour for the soft glow behind the planet. */
  glow: string;
  /** Lines and text. */
  ink: string;
  /** Labels and quiet text. */
  muted: string;
  /** The one accent colour: lead star, rules. */
  accent: string;
  /** Background stars, 0 = none. */
  stars: number;
}

/** Background of a card: a starry `night`, a `dusk` or a pale `day` sky. */
export type CardSky = 'night' | 'dusk' | 'day';

/** Colours of the three card skies. Override single colours with `BirthCardOptions.theme`. */
export const CARD_THEMES: Record<CardSky, CardTheme> = {
  night: { bg: '#0b0d17', glow: '#1a1f3a', ink: '#f3f1ff', muted: '#a7a6c4', accent: '#a9b0f5', stars: 90 },
  dusk: { bg: '#1e2a4c', glow: '#3a3f6b', ink: '#f7efe8', muted: '#c5bfd0', accent: '#f4b393', stars: 55 },
  day: { bg: '#d6e7f6', glow: '#f2f7fc', ink: '#1c1b2e', muted: '#4f5a73', accent: '#2a4f8f', stars: 0 },
};

const HEX = /^#[0-9a-fA-F]{6}$/;

/** A theme from a sky plus optional overrides. Overrides that are not "#rrggbb" are ignored. */
export function cardTheme(sky: CardSky = 'night', over: Partial<CardTheme> = {}): CardTheme {
  const base = CARD_THEMES[sky] ?? CARD_THEMES.night;
  const t: CardTheme = { ...base };
  for (const k of ['bg', 'glow', 'ink', 'muted', 'accent'] as const) {
    const v = over[k];
    if (typeof v === 'string' && HEX.test(v)) t[k] = v;
  }
  if (typeof over.stars === 'number' && Number.isFinite(over.stars))
    t.stars = Math.max(0, Math.min(200, Math.round(over.stars)));
  return t;
}
