/**
 * The workshop as a page of its own (index.html). `?lang=tr` or `?lang=en` picks the language
 * (default: the browser's); `?webgl` draws with WebGL 2. Tests read `window.workshop`.
 */
import './index';
import type { PlanedaroWorkshop } from './workshop';

const params = new URLSearchParams(location.search);
const lang = params.get('lang') || (navigator.language.toLowerCase().startsWith('tr') ? 'tr' : 'en');
document.documentElement.lang = lang;
const w = document.createElement('planedaro-workshop') as PlanedaroWorkshop;
w.setAttribute('lang', lang);
if (params.has('webgl')) w.setAttribute('webgl', '');
document.querySelector('main')!.append(w);

declare global {
  interface Window {
    workshop: PlanedaroWorkshop;
  }
}
window.workshop = w;
