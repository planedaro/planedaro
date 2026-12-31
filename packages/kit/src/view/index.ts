/**
 * @planedaro/kit/view — showing and picturing planets in a browser: the standard stage (lights,
 * camera, mood), the page's one shared renderer, planet PNG and birth card PNG, and the
 * photo and film studio (0.4).
 */
export * from './stage';
export * from './renderer';
export * from './image';
export * from './loop';
export * from './backdrop';
export * from './studio';
export { canFilm, NoVideoError, type Film } from './video/encode';
