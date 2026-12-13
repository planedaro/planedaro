/**
 * Planedaro Lab, K8: forty `<planedaro-planet>` elements on one page (the 20 golden and 20 topic
 * planets). They share one renderer and one frame loop; each is built when it first comes near
 * the screen; at most six move at once. `?webgl` forces the WebGL 2 backend.
 *
 * Tests read `window.elementStats()` and count GPU contexts (see e2e/element.spec.ts).
 */
import { encodePlanet, type PlanetRecipe } from '@planedaro/kit/core';
import { configurePlanetElements } from '@planedaro/kit/element';
import { loopStats, sharedRendererUsers } from '@planedaro/kit/view';
import golden from '../../../fixtures/golden-planets.json';
import topics from '../../../fixtures/topic-planets.json';

const params = new URLSearchParams(location.search);
configurePlanetElements({ forceWebGL: params.has('webgl') });

declare global {
  interface Window {
    elementStats(): {
      elements: number;
      ready: number;
      errors: string[];
      rendererUsers: number;
      loop: { views: number; live: number; running: boolean };
    };
  }
}

const $ = (id: string): HTMLElement => document.getElementById(id)!;
const recipes = [...golden.planets, ...topics.planets] as unknown as PlanetRecipe[];
let ready = 0;
const errors: string[] = [];

async function main() {
  const grid = $('grid');
  for (const [i, r] of recipes.entries()) {
    const el = document.createElement('planedaro-planet');
    el.setAttribute('code', (await encodePlanet(r)).code);
    // A few move, the rest stand still: spin on every third, the clock on every fifth.
    if (i % 3 === 0) el.setAttribute('spin', '');
    if (i % 5 === 0) el.setAttribute('living', '');
    el.addEventListener('ready', () => {
      ready++;
      $('ready').textContent = String(ready);
    });
    el.addEventListener('failed', (e) => errors.push((e as CustomEvent<{ message: string }>).detail.message));
    grid.append(el);
  }
  window.elementStats = () => ({
    elements: grid.children.length,
    ready,
    errors: [...errors],
    rendererUsers: sharedRendererUsers(),
    loop: loopStats(),
  });
  setInterval(() => ($('live').textContent = String(loopStats().live)), 500);
  $('status').dataset.state = 'ready';
  $('status').textContent = 'ready';
}

main().catch((err) => {
  console.error(err);
  $('status').dataset.state = 'error';
  $('status').textContent = String(err).slice(0, 120);
});
