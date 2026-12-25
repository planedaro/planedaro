/**
 * @planedaro/kit/element — `<planedaro-planet>` and `<planedaro-galaxy>`. Importing this entry
 * registers both (unless the names are taken); call `definePlanetElement('my-tag')` or
 * `defineGalaxyElement('my-tag')` for other names. It also offers the kit's own content pack
 * (`cute`), which loads only when a planet or `loadPacks(['cute'])` asks for it. Single-file build for a plain <script> tag:
 * dist/planedaro-element.js.
 */
import { offerPack } from '../planet/packs';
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

// A planet that uses the cute pack opens anywhere: the pack is fetched when a code asks for it.
offerPack('cute', () => import('../packs/cute/index'));

definePlanetElement();
defineGalaxyElement();
