/**
 * @planedaro/kit/element — `<planedaro-planet>` and `<planedaro-galaxy>`. Importing this entry
 * registers both (unless the names are taken); call `definePlanetElement('my-tag')` or
 * `defineGalaxyElement('my-tag')` for other names. Single-file build for a plain <script> tag:
 * dist/planedaro-element.js.
 */
import { definePlanetElement } from './planet-element';
import { defineGalaxyElement } from './galaxy-element';

export {
  PlanedaroPlanet,
  definePlanetElement,
  configurePlanetElements,
  DETAIL,
  PLANET_ZOOM,
  type Detail,
  type ElementConfig,
  type EditPointerDetail,
} from './planet-element';
export { PlanedaroGalaxy, defineGalaxyElement } from './galaxy-element';
export { elementPainter, elementMaterials } from './painter';

definePlanetElement();
defineGalaxyElement();
