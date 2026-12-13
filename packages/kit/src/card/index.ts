/**
 * @planedaro/kit/card — the birth card as an SVG string. Never imports three.js, so it also
 * runs in Node (for example in a GitHub Action that makes cards for a whole galaxy).
 *
 * Fonts live in a separate entry (`@planedaro/kit/card-font`, ~60 KB) that only the PNG path
 * needs; a plain SVG shown on a web page uses the page's own fonts.
 */
export * from './card';
export * from './themes';
export { measure, fit, wrap, ellipsize, UNKNOWN_EM, type Face, type Fitted } from './fit';
export { esc } from './xml';
export type { CardFontFace } from './font-data';
