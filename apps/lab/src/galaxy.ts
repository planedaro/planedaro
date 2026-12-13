/**
 * Planedaro Lab, K9: a galaxy of up to 128 planets (`?n=100` by default) with the four-level
 * view. The 48 fixture planets come first; more are mixed from them with new seeds, some with
 * rings and moons. `?webgl` forces the WebGL 2 backend, `?seed=` picks the galaxy.
 *
 * Tests read `window.galaxyStats()` and drive `window.galaxyView` (see e2e/galaxy.spec.ts).
 */
import { encodeGalaxy, mixGalaxy, type GalaxyRecipe, type PlanetRecipe } from '@planedaro/kit/core';
// Registers <planedaro-galaxy> (the e2e test opens one from a code).
import { defineGalaxyElement } from '@planedaro/kit/element';
import { createGalaxyView, type GalaxyView, type GalaxyViewStats } from '@planedaro/kit/galaxy';
import { createPainter } from '@planedaro/kit/materials';
import { mixPlanet } from '@planedaro/kit/mixer';
import { paintedMaterials } from '@planedaro/kit/planet';
import golden from '../../../fixtures/golden-planets.json';
import topics from '../../../fixtures/topic-planets.json';
import styles from '../../../fixtures/style-planets.json';

declare global {
  interface Window {
    galaxyView: GalaxyView;
    galaxyStats(): GalaxyViewStats & { planets: number; ready: boolean; pokes: number[] };
    galaxyCode(): Promise<string>;
  }
}

const params = new URLSearchParams(location.search);
const $ = (id: string): HTMLElement => document.getElementById(id)!;
const base = [...golden.planets, ...topics.planets, ...styles.planets] as unknown as PlanetRecipe[];

/** `n` planets: the fixtures, then remixes of them (new seed, sometimes rings and moons). */
function planets(n: number): PlanetRecipe[] {
  const out: PlanetRecipe[] = [];
  for (let i = 0; i < n; i++) {
    const b = base[i % base.length]!;
    if (i < base.length) out.push(b);
    else
      out.push(
        mixPlanet({
          seed: (b.seed * 31 + i * 7919) >>> 0,
          mix: b.mix,
          palette: b.palette,
          name: `${b.name} ${Math.floor(i / base.length) + 1}`,
          rings: i % 4 === 0 ? 1 + (i % 3) : 0,
          moons: i % 3 === 0 ? 1 + (i % 4) : 0,
        }).recipe,
      );
  }
  return out;
}

function galaxyFor(n: number, seed: number): GalaxyRecipe {
  return mixGalaxy({ seed, planets: planets(n), name: `Lab ${seed}` });
}

defineGalaxyElement();

async function main() {
  const counts = [1, 10, 48, 100, 128];
  let n = Math.max(1, Math.min(128, Number(params.get('n')) || 100));
  let seed = Number(params.get('seed')) || 20261213;
  const select = $('count') as HTMLSelectElement;
  for (const c of [...new Set([...counts, n])].sort((a, b) => a - b))
    select.add(new Option(String(c), String(c), c === n, c === n));

  const pokes: number[] = [];
  const painter = createPainter(
    Array.from(
      { length: Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) },
      () => new Worker(new URL('./paint.k2.worker.ts', import.meta.url), { type: 'module' }),
    ),
  );
  const view = await createGalaxyView($('sky'), galaxyFor(n, seed), {
    materials: paintedMaterials(painter),
    forceWebGL: params.has('webgl'),
    playing: !params.has('still'),
    onPoke: (i) => pokes.push(i),
    onFocus: (i) => {
      $('name').textContent = i >= 0 ? (view.galaxy.orbits[i]?.planet.name ?? '') : view.galaxy.name;
    },
  });
  window.galaxyView = view;
  window.galaxyStats = () => ({
    ...view.stats(),
    planets: view.galaxy.orbits.length,
    ready: true,
    pokes: [...pokes],
  });
  window.galaxyCode = () => encodeGalaxy(view.galaxy);
  $('name').textContent = view.galaxy.name;

  const play = $('play');
  play.textContent = view.playing ? 'pause' : 'play';
  const on = (id: string, fn: () => void) => $(id).addEventListener('click', fn);
  on('play', () => {
    view.play(!view.playing);
    play.textContent = view.playing ? 'pause' : 'play';
  });
  const count = () => view.galaxy.orbits.length;
  on('prev', () => view.focus(view.focused <= 0 ? count() - 1 : view.focused - 1));
  on('next', () => view.focus((view.focused + 1) % count()));
  on('poke', () => view.poke());
  on('home', () => view.focus(-1));
  on('remix', () => {
    seed = (seed * 1103515245 + 12345) >>> 0;
    view.setGalaxy(galaxyFor(n, seed));
    $('name').textContent = view.galaxy.name;
  });
  select.addEventListener('change', () => {
    n = Number(select.value);
    view.setGalaxy(galaxyFor(n, seed));
  });

  // Stats and the focused planet's label, a few times a second (not every frame).
  const label = $('label');
  setInterval(() => {
    const s = view.stats();
    $('stats').textContent =
      `${s.backend}  ${s.running ? 'running' : 'idle'}\n` +
      `calls ${s.drawCalls}  tris ${s.triangles}\n` +
      `far ${s.lods.far}  mid ${s.lods.mid}  near ${s.lods.near}  focus ${s.lods.focus}\n` +
      `built ${s.built}  hulls ${s.mids}  queued ${s.queued}\n` +
      `frame ${s.frameMs.toFixed(1)} ms  t ${view.time.toFixed(1)} s`;
    const f = view.focused;
    const at = f >= 0 ? view.planetOnScreen(f) : null;
    if (at) {
      label.style.display = 'block';
      label.style.left = `${at.x}px`;
      label.style.top = `${at.y - at.px / 2}px`;
      label.textContent = view.galaxy.orbits[f]!.planet.name;
    } else label.style.display = 'none';
  }, 250);
}

void main();
