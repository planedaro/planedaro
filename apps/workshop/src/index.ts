/**
 * @planedaro/workshop — the no-code planet maker as one element. Importing this module
 * registers `<planedaro-workshop>` (and the kit's `<planedaro-planet>` and `<planedaro-galaxy>`
 * it uses). Single-file build for any site: `pnpm build:embed` → dist-embed/planedaro-workshop.js.
 */
import { defineWorkshopElement } from './workshop';

export { PlanedaroWorkshop, defineWorkshopElement } from './workshop';
export { TEXT, pickText, type WorkshopText } from './text';

defineWorkshopElement();
