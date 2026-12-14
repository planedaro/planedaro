/**
 * `<planedaro-galaxy>`: a whole galaxy on a web page in one line (K9).
 *
 *   <planedaro-galaxy code="g1.…" style="height: 70vh"></planedaro-galaxy>
 *   <planedaro-galaxy src="/winter-garden.galaxy.json" still></planedaro-galaxy>
 *
 * Attributes
 *   code    galaxy share code or link (wins over src)
 *   src     URL of a .galaxy.json or a galaxy card PNG made by the kit
 *   still   the clock starts paused (it also starts paused for visitors who ask for reduced motion)
 *   lang    "tr" or "en" for the status text (default: the page's lang, else en)
 *
 * Events: `ready` {name, planets}, `focus` {index, name}, `poke` {index}, `secret` {index, kind},
 * `failed` {message}. Methods: focusPlanet(i), poke(), play(on); property `view` (the GalaxyView).
 *
 * The galaxy has its own renderer (a galaxy fills a large part of the page; planets elsewhere on
 * the page keep the shared one). Give the element a height: it is a block that fills its box.
 */
import { readGalaxy } from '../core/file';
import { createGalaxyView, type GalaxyView } from '../galaxy/view';
import { elementMaterials } from './painter';
import { configuredForceWebGL } from './planet-element';

const TEXT = {
  tr: { loading: 'galaksi hazırlanıyor…', failed: 'galaksi açılamadı', empty: 'galaksi yok' },
  en: { loading: 'preparing the galaxy…', failed: 'the galaxy could not be opened', empty: 'no galaxy' },
} as const;

/** The `<planedaro-galaxy>` element: a whole galaxy from a code or a file, with four levels of detail. */
export class PlanedaroGalaxy extends HTMLElement {
  static get observedAttributes(): readonly string[] {
    return ['code', 'src', 'still', 'lang'];
  }

  #view: GalaxyView | null = null;
  #status: HTMLDivElement | null = null;
  #loadId = 0;

  get view(): GalaxyView | null {
    return this.#view;
  }

  connectedCallback(): void {
    if (!this.style.display) this.style.display = 'block';
    if (!this.style.position) this.style.position = 'relative';
    if (!this.#status) {
      const s = document.createElement('div');
      s.setAttribute('aria-live', 'polite');
      s.style.cssText =
        'position:absolute;inset:auto 0 0.6em 0;text-align:center;font:0.85em system-ui,sans-serif;color:#c9d2f0;pointer-events:none';
      this.#status = s;
    }
    this.appendChild(this.#status);
    void this.#load();
  }

  disconnectedCallback(): void {
    this.#loadId++;
    this.#view?.dispose();
    this.#view = null;
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (old === value || !this.isConnected) return;
    if (name === 'code' || name === 'src') void this.#load();
    else if (name === 'still') this.#view?.play(value === null);
  }

  /** Flies to planet `index` (-1: back to the overview). Not `focus()`: that is the DOM's. */
  focusPlanet(index: number): void {
    this.#view?.focus(index);
  }

  poke(): number {
    return this.#view?.poke() ?? 0;
  }

  play(on: boolean): void {
    this.#view?.play(on);
  }

  #text() {
    const l = (this.getAttribute('lang') || document.documentElement.lang || 'en').slice(0, 2).toLowerCase();
    return l === 'tr' ? TEXT.tr : TEXT.en;
  }

  #setStatus(t: string): void {
    if (this.#status) this.#status.textContent = t;
  }

  #emit(type: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }

  async #load(): Promise<void> {
    const id = ++this.#loadId;
    const code = this.getAttribute('code');
    const src = this.getAttribute('src');
    if (!code && !src) {
      this.#view?.dispose();
      this.#view = null;
      this.#setStatus(this.#text().empty);
      return;
    }
    this.#setStatus(this.#text().loading);
    try {
      let r = null;
      if (code) r = await readGalaxy(code);
      else if (src) {
        const res = await fetch(src, { credentials: 'same-origin' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        r = await readGalaxy(await res.blob());
      }
      if (id !== this.#loadId) return;
      if (!r) throw new Error('no galaxy in the given code or file');
      const g = r.galaxy;
      if (this.#view) this.#view.setGalaxy(g);
      else {
        const view = await createGalaxyView(this, g, {
          materials: elementMaterials(),
          forceWebGL: configuredForceWebGL(),
          playing: this.hasAttribute('still') ? false : undefined,
          onFocus: (index) =>
            this.#emit('focus', { index, name: index >= 0 ? (g.orbits[index]?.planet.name ?? '') : '' }),
          onPoke: (index) => this.#emit('poke', { index }),
          onSecret: (index, kind) => this.#emit('secret', { index, kind }),
        });
        if (id !== this.#loadId || !this.isConnected) {
          view.dispose();
          return;
        }
        this.#view = view;
        if (this.#status) this.appendChild(this.#status);
      }
      this.#setStatus('');
      this.#emit('ready', { name: g.name, planets: g.orbits.length });
    } catch (err) {
      if (id !== this.#loadId) return;
      this.#setStatus(this.#text().failed);
      this.#emit('failed', { message: err instanceof Error ? err.message : String(err) });
    }
  }
}

/** Registers `<planedaro-galaxy>` (or another tag name) unless the name is taken. */
export function defineGalaxyElement(tag = 'planedaro-galaxy'): void {
  if (typeof customElements === 'undefined' || customElements.get(tag)) return;
  customElements.define(tag, tag === 'planedaro-galaxy' ? PlanedaroGalaxy : class extends PlanedaroGalaxy {});
}

declare global {
  interface HTMLElementTagNameMap {
    'planedaro-galaxy': PlanedaroGalaxy;
  }
}
