/**
 * `<planedaro-workshop>`: the no-code planet maker as one element.
 *
 *   <planedaro-workshop lang="tr"></planedaro-workshop>
 *
 * Attributes:
 *   lang       `tr` or `en` (else the page's `lang`, else English)
 *   no-hash    do not read the planet from, or write it to, the address (`#p2.…`)
 *   share-url  base address for share links (default: this page)
 *   shelf-key  localStorage key of the shelf (default `planedaro-shelf`)
 *   webgl      draw with WebGL 2 even where WebGPU exists
 *   perf       adds a "100 planets" galaxy test with live frame numbers (also `?perf` in the address)
 *   hide-title leaves out the element's own "Planet workshop" heading (for a page that has its own)
 *
 * The galaxy window saves the galaxy on show (card PNG/SVG, a picture of the view, the galaxy
 * file) and puts its planets on the shelf. "Open" in the share box takes a galaxy too: a `g1.`
 * code or link, a `.galaxy.json`, or a galaxy card or picture PNG opens in the galaxy window.
 *
 * Built only on the kit's public entries. The planet itself is a `<planedaro-planet>`, so
 * painting, the shared renderer, dragging and poking work exactly as documented there.
 * Events: `planet` {recipe} after every change, `share` {link} after a link was copied;
 * `ready`, `poke` and `failed` bubble up from the planet (and from the galaxy dialog while it is open).
 */
import {
  decodePlanet,
  encodePlanet,
  freshSeed,
  mixGalaxy,
  encodeGalaxy,
  galaxyFileNames,
  planetFileNames,
  pngWithText,
  readGalaxy,
  readPlanet,
  toGalaxyJson,
  toPlanetJson,
  type GalaxyRecipe,
  type PlanetRecipe,
} from '@planedaro/kit/core';
import { birthCardSvg, galaxyCardSvg } from '@planedaro/kit/card';
import {
  definePlanetElement,
  defineGalaxyElement,
  configurePlanetElements,
  type PlanedaroPlanet,
} from '@planedaro/kit/element';
import { toGlb } from '@planedaro/kit/export';
import type { GalaxyView, GalaxyViewStats } from '@planedaro/kit/galaxy';
import { en, tr, type Locale } from '@planedaro/kit/locales';
import { CARDS, PALETTES, cardChoices, type CardName } from '@planedaro/kit/mixer';
import { cardPng, downloadBytes, galaxyCardPng, planetPng, pngDataUrl } from '@planedaro/kit/view';
import { css } from './style';
import { pickText, type WorkshopText } from './text';
import {
  MAX_MOONS,
  MAX_RINGS,
  SHELF_MAX,
  addToShelf,
  born,
  make,
  mixAgain,
  readShelf,
  removeFromShelf,
  rollOne,
  sampleState,
  setCard,
  shapeKey,
  shareLink,
  stateOf,
  toggleLock,
  writeShelf,
  type Made,
  type ShelfItem,
  type WorkshopState,
} from './state';

type ListName = 'topics' | 'styles' | 'climates' | 'moods' | 'dwellers' | 'actions' | 'secrets';
const LIST_OF: Partial<Record<CardName, ListName>> = {
  topic: 'topics',
  style: 'styles',
  climate: 'climates',
  mood: 'moods',
  dweller: 'dwellers',
  action: 'actions',
  secret: 'secrets',
};

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Record<string, string>> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (v !== undefined) e.setAttribute(k, v);
  e.append(...children);
  return e;
}

/**
 * Line icons drawn with the text colour (`currentColor`), so a site's theme colours them too.
 * The lock shows its shackle open, and closed once the button is pressed (see style.ts).
 */
type Shape = readonly [tag: string, attrs: Readonly<Record<string, string>>];
const PIP = { r: '1.1', fill: 'currentColor', stroke: 'none' } as const;
const ICONS: Record<'dice' | 'lock', readonly Shape[]> = {
  dice: [
    ['rect', { x: '4', y: '4', width: '16', height: '16', rx: '3.5' }],
    ['circle', { cx: '9', cy: '9', ...PIP }],
    ['circle', { cx: '15', cy: '15', ...PIP }],
    ['circle', { cx: '15', cy: '9', ...PIP }],
    ['circle', { cx: '9', cy: '15', ...PIP }],
    ['circle', { cx: '12', cy: '12', ...PIP }],
  ],
  lock: [
    ['rect', { x: '5', y: '11', width: '14', height: '10', rx: '2.5' }],
    ['path', { class: 'shut', d: 'M8 11V8a4 4 0 0 1 8 0v3' }],
    ['path', { class: 'open', d: 'M8 11V8a4 4 0 0 1 7.6-1.7' }],
    ['path', { d: 'M12 15v2.5' }],
  ],
};

const SVG_NS = 'http://www.w3.org/2000/svg';
/**
 * Resolves once the page has painted what was just written: after the next animation frame and
 * the task that follows it. A hidden tab paints no frames, so it resolves after 100 ms at most.
 */
function nextPaint(): Promise<void> {
  return new Promise((done) => {
    const later = setTimeout(done, 100);
    requestAnimationFrame(() =>
      setTimeout(() => {
        clearTimeout(later);
        done();
      }, 0),
    );
  });
}

function svgEl(tag: string, attrs: Readonly<Record<string, string>>): SVGElement {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

function icon(name: keyof typeof ICONS): SVGElement {
  const svg = svgEl('svg', {
    viewBox: '0 0 24 24',
    width: '20',
    height: '20',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.6',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    focusable: 'false',
    class: `i-${name}`,
  });
  svg.append(...ICONS[name].map(([tag, attrs]) => svgEl(tag, attrs)));
  return svg;
}

export class PlanedaroWorkshop extends HTMLElement {
  static get observedAttributes(): readonly string[] {
    return ['lang', 'hide-title'];
  }

  #root: ShadowRoot;
  #t: WorkshopText = pickText('en');
  #made: Made = make(sampleState());
  /** The recipe shown: the mixed one, or a planet opened from a code (may hold hand-placed objects). */
  #recipe: PlanetRecipe = this.#made.recipe;
  #shownKey = '';
  #planet: PlanedaroPlanet | null = null;
  #status: HTMLElement | null = null;
  #galaxyStatus: HTMLElement | null = null;
  /** The galaxy in the galaxy window (made from the shelf, or opened from a file or a code). */
  #galaxy: GalaxyRecipe | null = null;
  #rows = new Map<
    CardName,
    { value: HTMLSelectElement | HTMLInputElement[] | HTMLInputElement; lock: HTMLButtonElement }
  >();
  #shelf: ShelfItem[] = [];
  #shelfList: HTMLUListElement | null = null;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #hashTimer: ReturnType<typeof setTimeout> | null = null;
  #built = false;
  #busy = false;
  #onHash = () => void this.#fromHash();

  constructor() {
    super();
    this.#root = this.attachShadow({ mode: 'open' });
  }

  /** The recipe on show (born once it was shared, saved or shelved). */
  get recipe(): PlanetRecipe {
    return this.#recipe;
  }

  /** Opens a recipe as if it came from a share code. */
  async open(recipe: PlanetRecipe): Promise<void> {
    const r = await readPlanet(JSON.stringify(recipe));
    if (!r) throw new Error('planedaro-workshop: not a planet recipe');
    this.#adopt(r.recipe);
  }

  connectedCallback(): void {
    if (this.hasAttribute('webgl')) configurePlanetElements({ forceWebGL: true });
    definePlanetElement();
    defineGalaxyElement();
    this.#t = pickText(this.getAttribute('lang') || document.documentElement.lang);
    this.#shelf = readShelf(this.#store(), this.#shelfKey());
    this.#render();
    if (!this.hasAttribute('no-hash')) {
      addEventListener('hashchange', this.#onHash);
      if (location.hash.length > 4) {
        void this.#fromHash();
        return;
      }
    }
    this.#show();
  }

  disconnectedCallback(): void {
    removeEventListener('hashchange', this.#onHash);
    if (this.#timer) clearTimeout(this.#timer);
    if (this.#hashTimer) clearTimeout(this.#hashTimer);
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (old === value || !this.#built) return;
    if (name === 'hide-title') {
      const h = this.#root.querySelector('h2');
      if (h) h.hidden = value !== null;
      return;
    }
    if (name !== 'lang') return;
    this.#t = pickText(value || document.documentElement.lang);
    this.#render();
    this.#planet?.setAttribute('lang', this.#t.code);
    this.#shownKey = '';
    this.#show();
  }

  // --- state changes -----------------------------------------------------------------------

  #set(state: WorkshopState, now = false): void {
    this.#made = make(state);
    this.#recipe = this.#made.recipe;
    this.#sync();
    if (this.#timer) clearTimeout(this.#timer);
    if (now) this.#show();
    else this.#timer = setTimeout(() => this.#show(), 180);
  }

  #adopt(r: PlanetRecipe): void {
    this.#made = { state: stateOf(r), recipe: r, notes: [] };
    this.#recipe = r;
    this.#sync();
    this.#show();
    this.#say(this.#t.opened(r.name || this.#t.unnamed));
  }

  async #fromHash(): Promise<void> {
    const code = decodeURIComponent(location.hash.slice(1));
    if (!code.startsWith('p2.')) {
      if (!this.#shownKey) this.#show();
      return;
    }
    if (this.#shownKey && code === (await encodePlanet(this.#recipe)).code) return;
    const r = await decodePlanet(code);
    if (r) this.#adopt(r.recipe);
    else {
      this.#say(this.#t.openFailed);
      if (!this.#shownKey) this.#show();
    }
  }

  /** Builds the planet when its shape changed; name and birth only change the files. */
  #show(): void {
    const p = this.#planet;
    if (!p) return;
    const key = shapeKey(this.#recipe);
    this.#writeHash();
    this.#emit('planet', { recipe: this.#recipe });
    if (key === this.#shownKey) return;
    this.#shownKey = key;
    this.#say(this.#t.building);
    p.show(this.#recipe).catch(() => this.#say(this.#t.failed));
  }

  #writeHash(): void {
    if (this.hasAttribute('no-hash')) return;
    if (this.#hashTimer) clearTimeout(this.#hashTimer);
    this.#hashTimer = setTimeout(() => {
      void encodePlanet(this.#recipe).then(({ code, linkSafe }) => {
        if (!linkSafe) return;
        history.replaceState(history.state, '', `${location.pathname}${location.search}#${code}`);
      });
    }, 400);
  }

  // --- view ----------------------------------------------------------------------------------

  #render(): void {
    const t = this.#t;
    this.#rows.clear();
    const style = el('style');
    style.textContent = css;

    const planet = this.#planet ?? document.createElement('planedaro-planet');
    planet.setAttribute('lang', t.code);
    planet.setAttribute('tabindex', '0');
    if (!this.#planet) {
      planet.setAttribute('spin', '');
      planet.addEventListener('ready', (e) => {
        const d = (e as CustomEvent<{ name: string; triangles: number }>).detail;
        const objects = this.#recipe.nodes.filter((n) => n.at).length;
        this.#say(this.#t.ready(d.name || this.#t.unnamed, objects));
      });
      planet.addEventListener('failed', () => this.#say(this.#t.failed));
      this.#planet = planet;
    }

    const toggle = (label: string, attr: string) => {
      const b = el('button', { type: 'button', 'aria-pressed': String(planet.hasAttribute(attr)) }, label);
      b.addEventListener('click', () => {
        const on = !planet.hasAttribute(attr);
        planet.toggleAttribute(attr, on);
        b.setAttribute('aria-pressed', String(on));
      });
      return b;
    };
    const poke = el('button', { type: 'button' }, t.poke);
    poke.addEventListener('click', () => planet.poke());

    const stage = el(
      'section',
      { class: 'stage', 'aria-label': t.title },
      planet,
      el('div', { class: 'bar' }, toggle(t.spin, 'spin'), toggle(t.living, 'living'), poke),
      el('p', { class: 'hint' }, t.dragHint),
      (this.#status = el('p', { class: 'status', role: 'status', 'aria-live': 'polite' })),
    );

    // name + cards
    const name = el('input', {
      type: 'text',
      id: 'name',
      maxlength: '60',
      placeholder: t.namePlaceholder,
      autocomplete: 'off',
    });
    name.value = this.#made.state.name;
    name.addEventListener('input', () => {
      const state = { ...this.#made.state, name: name.value };
      this.#made = { ...this.#made, state };
      this.#recipe = { ...this.#recipe, name: name.value.slice(0, 60) };
      this.#show();
    });
    const nameRow = el('div', { class: 'card name' }, el('label', { for: 'name' }, t.name), name);

    const cards = el('div', { class: 'cards' }, nameRow, ...CARDS.map((c) => this.#cardRow(c)));
    const rings = this.#rangeRow('rings', t.rings, MAX_RINGS);
    const moons = this.#rangeRow('moons', t.moons, MAX_MOONS);

    const mix = el('button', { type: 'button', class: 'primary' }, t.mix);
    mix.addEventListener('click', () => this.#set(mixAgain(this.#made.state, freshSeed()), true));
    const sample = el('button', { type: 'button' }, t.example);
    sample.addEventListener('click', () => this.#set(sampleState(), true));
    const seed = el('span', { class: 'seed', id: 'seed' });
    const actions = el('div', { class: 'actions' }, mix, sample, seed);

    const panel = el(
      'section',
      { class: 'panel' },
      el('div', { class: 'box' }, cards, rings, moons),
      el('div', { class: 'box' }, actions, el('p', { class: 'note' }, t.mixHint)),
      this.#shareBox(),
      this.#downloadBox(),
      this.#shelfBox(),
      this.#notesBox(),
    );

    const wrap = el(
      'div',
      { class: 'wrap', part: 'root' },
      el('h2', this.hasAttribute('hide-title') ? { hidden: '' } : {}, t.title),
      el('div', { class: 'main' }, stage, panel),
      this.#galaxyDialog(),
    );
    this.#root.replaceChildren(style, wrap);
    this.#built = true;
    this.#sync();
  }

  #locale(): Locale {
    return this.#t.code === 'tr' ? tr : en;
  }

  #cardRow(card: CardName): HTMLElement {
    const t = this.#t;
    const label = t.cards[card];
    const id = `card-${card}`;
    let value: HTMLSelectElement | HTMLInputElement | HTMLInputElement[];
    let control: HTMLElement;
    if (card === 'palette') {
      const main = el('input', { type: 'color', 'aria-label': t.main });
      const accent = el('input', { type: 'color', 'aria-label': t.accent });
      const onColor = () => {
        const s = this.#made.state;
        this.#set({
          ...s,
          cards: {
            ...s.cards,
            palette: {
              ...s.cards.palette,
              main: main.value as `#${string}`,
              accent: accent.value as `#${string}`,
            },
          },
        });
      };
      main.addEventListener('input', onColor);
      accent.addEventListener('input', onColor);
      value = [main, accent];
      control = el('div', { class: 'colors', id }, main, accent);
    } else if (card === 'tempo') {
      const range = el('input', { type: 'range', id, min: '0.25', max: '0.85', step: '0.01' });
      range.addEventListener('input', () => {
        const s = this.#made.state;
        this.#set({ ...s, cards: { ...s.cards, mix: { ...s.cards.mix, tempo: Number(range.value) } } });
      });
      value = range;
      control = range;
    } else {
      const select = el('select', { id });
      const list = LIST_OF[card]!;
      const names = this.#locale().names[list];
      const choices = cardChoices(card);
      for (const v of choices) select.append(el('option', { value: v }, names[v] ?? v));
      select.disabled = choices.length === 0;
      select.addEventListener('change', () =>
        this.#set(setCard(this.#made.state, card as never, select.value), true),
      );
      value = select;
      control = select;
    }
    const roll = el(
      'button',
      { type: 'button', class: 'icon', 'aria-label': t.roll(label), title: t.roll(label) },
      icon('dice'),
    );
    roll.addEventListener('click', () => {
      if (card === 'palette') {
        // The palette dice picks from the kit's hand-made pairs, not from the topic's.
        const p = PALETTES[freshSeed() % PALETTES.length]!;
        const s = this.#made.state;
        this.#set(
          { ...s, cards: { ...s.cards, palette: { main: p.main, accent: p.accent, extra: [] } } },
          true,
        );
      } else this.#set(rollOne(this.#made.state, card, freshSeed()), true);
    });
    const lock = el(
      'button',
      {
        type: 'button',
        class: 'icon',
        'aria-label': t.lock(label),
        title: t.lock(label),
        'aria-pressed': 'false',
      },
      icon('lock'),
    );
    lock.addEventListener('click', () => {
      this.#made = { ...this.#made, state: toggleLock(this.#made.state, card) };
      this.#sync();
    });
    this.#rows.set(card, { value, lock });
    return el(
      'div',
      { class: 'card' },
      el('label', { for: card === 'palette' ? undefined : id }, label),
      control,
      roll,
      lock,
    );
  }

  #rangeRow(key: 'rings' | 'moons', label: string, max: number): HTMLElement {
    const id = `range-${key}`;
    const range = el('input', { type: 'range', id, min: '0', max: String(max), step: '1' });
    const out = el('output', { for: id });
    range.addEventListener('input', () => {
      out.textContent = range.value;
      this.#set({ ...this.#made.state, [key]: Number(range.value) });
    });
    return el('div', { class: 'field', 'data-range': key }, el('label', { for: id }, label), range, out);
  }

  #shareBox(): HTMLElement {
    const t = this.#t;
    const copy = el('button', { type: 'button' }, t.copyLink);
    copy.addEventListener('click', () => void this.#copyLink());
    const code = el('input', {
      type: 'text',
      'aria-label': t.openPlaceholder,
      placeholder: t.openPlaceholder,
      autocomplete: 'off',
      spellcheck: 'false',
    });
    const open = el('button', { type: 'button' }, t.openButton);
    const openCode = async () => {
      const text = code.value.trim();
      const r = await readPlanet(text);
      if (r) {
        code.value = '';
        this.#adopt(r.recipe);
      } else if (await this.#openGalaxyFrom(text)) code.value = '';
      else this.#say(t.openFailed);
    };
    open.addEventListener('click', () => void openCode());
    code.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') void openCode();
    });
    const file = el('input', {
      type: 'file',
      accept: '.json,.png,.glb,application/json,image/png,model/gltf-binary',
    });
    file.addEventListener('change', async () => {
      const f = file.files?.[0];
      file.value = '';
      if (!f) return;
      // Say at once that the file is being read (a card PNG is over 1 MB), and read its bytes only
      // once: they are tried as a planet first, then as a galaxy.
      this.#say(t.working);
      let bytes: Uint8Array;
      try {
        bytes = new Uint8Array(await f.arrayBuffer());
      } catch {
        this.#say(t.openFailed);
        return;
      }
      const r = await readPlanet(bytes);
      if (r) this.#adopt(r.recipe);
      else if (!(await this.#openGalaxyFrom(bytes))) this.#say(t.openFailed);
    });
    return el(
      'details',
      { class: 'box' },
      el('summary', {}, t.share),
      el('div', { class: 'row' }, copy),
      el(
        'div',
        { class: 'row' },
        el('div', { style: 'flex:1;min-width:12em' }, code),
        open,
        el('label', { class: 'file' }, t.openFile, file),
      ),
    );
  }

  #downloadBox(): HTMLElement {
    const t = this.#t;
    const btn = (label: string, run: () => Promise<void>) => {
      const b = el('button', { type: 'button' }, label);
      b.addEventListener('click', () => void this.#work(run));
      return b;
    };
    return el(
      'details',
      { class: 'box' },
      el('summary', {}, t.download),
      el(
        'div',
        { class: 'downloads' },
        btn(t.cardPng, () => this.#saveCard('png')),
        btn(t.cardSvg, () => this.#saveCard('svg')),
        btn(t.planetPng, () => this.#savePicture()),
        btn(t.glb, () => this.#saveGlb()),
        btn(t.json, async () => {
          const r = this.#birth();
          const name = planetFileNames(r).json;
          downloadBytes(new TextEncoder().encode(toPlanetJson(r)), name, 'application/json');
          this.#say(t.saved(name));
        }),
      ),
    );
  }

  #shelfBox(): HTMLElement {
    const t = this.#t;
    const add = el('button', { type: 'button' }, t.shelfAdd);
    add.addEventListener('click', () => void this.#toShelf());
    const galaxy = el('button', { type: 'button' }, t.galaxy);
    galaxy.addEventListener('click', () => void this.#openGalaxy());
    this.#shelfList = el('ul', { class: 'list' });
    return el(
      'details',
      { class: 'box' },
      el('summary', {}, t.shelf),
      el('div', { class: 'row' }, add, galaxy),
      this.#shelfList,
      el('p', { class: 'note' }, t.shelfNote),
    );
  }

  #notesBox(): HTMLElement {
    return el(
      'details',
      { class: 'box', 'data-notes': '' },
      el('summary', {}, this.#t.notes),
      el('ul', { class: 'notes' }),
    );
  }

  #galaxyDialog(): HTMLElement {
    const t = this.#t;
    const close = el('button', { type: 'button' }, t.galaxyClose);
    const btn = (label: string, run: () => Promise<void>) => {
      const b = el('button', { type: 'button' }, label);
      b.addEventListener('click', () => void this.#work(run));
      return b;
    };
    const tools = el(
      'div',
      { class: 'tools', role: 'group', 'aria-label': t.galaxyDownload },
      btn(t.galaxyCardPng, () => this.#saveGalaxyCard('png')),
      btn(t.galaxyCardSvg, () => this.#saveGalaxyCard('svg')),
      btn(t.galaxyPicture, () => this.#saveGalaxyPicture()),
      btn(t.galaxyFile, async () => this.#saveGalaxyFile()),
      btn(t.galaxyToShelf, () => this.#galaxyToShelf()),
    );
    // Not `.status`: that class names the one status line under the planet.
    this.#galaxyStatus = el('p', { class: 'gstatus', role: 'status', 'aria-live': 'polite' });
    const d = el(
      'dialog',
      { 'aria-label': t.galaxy },
      el(
        'div',
        { class: 'head' },
        el('strong', { 'data-galaxy-name': '' }, this.#galaxy?.name || t.galaxyName),
        close,
      ),
      tools,
      this.#galaxyStatus,
    );
    close.addEventListener('click', () => d.close());
    d.addEventListener('close', () => d.querySelector('planedaro-galaxy')?.remove());
    return d;
  }

  /** Puts the state on the controls (after a change from code, a mix or a language switch). */
  #sync(): void {
    if (!this.#built) return;
    const s = this.#made.state;
    for (const [card, row] of this.#rows) {
      row.lock.setAttribute('aria-pressed', String(s.locks.has(card)));
      if (Array.isArray(row.value)) {
        row.value[0]!.value = s.cards.palette.main;
        row.value[1]!.value = s.cards.palette.accent;
      } else if (card === 'tempo') row.value.value = String(s.cards.mix.tempo);
      else {
        const v = s.cards.mix[card as keyof typeof s.cards.mix] as string;
        const sel = row.value as HTMLSelectElement;
        // A value from an opened planet that this version cannot roll still shows.
        if (![...sel.options].some((o) => o.value === v)) {
          const list = LIST_OF[card]!;
          sel.append(el('option', { value: v }, this.#locale().names[list][v] ?? v));
        }
        sel.value = v;
      }
    }
    const q = (sel: string) => this.#root.querySelector(sel);
    for (const key of ['rings', 'moons'] as const) {
      const range = q(`#range-${key}`) as HTMLInputElement | null;
      const out = q(`[data-range=${key}] output`);
      if (range) range.value = String(s[key]);
      if (out) out.textContent = String(s[key]);
    }
    const name = q('#name') as HTMLInputElement | null;
    if (name && name.value !== s.name) name.value = s.name;
    const seed = q('#seed');
    if (seed) seed.textContent = `${this.#t.seed}: ${s.seed}`;
    const notes = q('[data-notes] ul');
    if (notes) notes.replaceChildren(...this.#made.notes.map((n) => el('li', {}, n)));
    const box = q('[data-notes]') as HTMLElement | null;
    if (box) box.hidden = this.#made.notes.length === 0;
    this.#drawShelf();
  }

  #drawShelf(): void {
    const list = this.#shelfList;
    if (!list) return;
    const t = this.#t;
    if (!this.#shelf.length) {
      list.replaceChildren(el('li', {}, el('span', {}, t.shelfEmpty)));
      return;
    }
    list.replaceChildren(
      ...this.#shelf.map((it, i) => {
        const name = it.name || t.unnamed;
        const open = el('button', { type: 'button' }, t.shelfOpen);
        open.addEventListener('click', async () => {
          const r = await decodePlanet(it.code);
          if (r) this.#adopt(r.recipe);
          else this.#say(t.openFailed);
        });
        const rm = el(
          'button',
          { type: 'button', class: 'icon', 'aria-label': t.shelfRemove(name), title: t.shelfRemove(name) },
          '✕',
        );
        rm.addEventListener('click', () => {
          this.#shelf = removeFromShelf(this.#shelf, i);
          writeShelf(this.#store(), this.#shelfKey(), this.#shelf);
          this.#drawShelf();
        });
        return el('li', {}, el('span', {}, name), open, rm);
      }),
    );
  }

  // --- actions -------------------------------------------------------------------------------

  #birth(): PlanetRecipe {
    this.#recipe = born(this.#recipe);
    return this.#recipe;
  }

  async #work(run: () => Promise<void>): Promise<void> {
    if (this.#busy) return;
    this.#busy = true;
    this.#say(this.#t.working);
    try {
      await run();
    } catch {
      this.#say(this.#t.failed);
    } finally {
      this.#busy = false;
    }
  }

  async #picture(size: number): Promise<Uint8Array> {
    const built = this.#planet?.built;
    if (!built || shapeKey(this.#recipe) !== this.#shownKey) throw new Error('not built yet');
    return planetPng(built, { recipe: this.#recipe, size, transparent: true });
  }

  async #saveCard(kind: 'png' | 'svg'): Promise<void> {
    const r = this.#birth();
    const image = pngDataUrl(await this.#picture(768));
    const names = planetFileNames(r);
    if (kind === 'svg') {
      const svg = birthCardSvg(r, { locale: this.#locale(), image });
      downloadBytes(new TextEncoder().encode(svg), names.svg, 'image/svg+xml');
      this.#say(this.#t.saved(names.svg));
    } else {
      // The card font (~80 KB) loads only when someone saves a card picture.
      const { CARD_FONT_FACES } = await import('@planedaro/kit/card-font');
      const bytes = await cardPng(r, { locale: this.#locale(), embedFonts: CARD_FONT_FACES, image });
      downloadBytes(bytes, names.card, 'image/png');
      this.#say(this.#t.saved(names.card));
    }
  }

  async #savePicture(): Promise<void> {
    const r = this.#birth();
    const bytes = await this.#picture(1024);
    const name = planetFileNames(r).png;
    downloadBytes(bytes, name, 'image/png');
    this.#say(this.#t.saved(name));
  }

  async #saveGlb(): Promise<void> {
    const r = this.#birth();
    const built = this.#planet?.built;
    if (!built) throw new Error('not built yet');
    const { code } = await encodePlanet(r);
    const { bytes } = toGlb(built.object, { code, name: r.name || 'planet' });
    const name = planetFileNames(r).glb;
    downloadBytes(bytes, name, 'model/gltf-binary');
    this.#say(this.#t.saved(name));
  }

  async #copyLink(): Promise<void> {
    const r = this.#birth();
    const base = this.getAttribute('share-url') || location.href;
    const link = await shareLink(r, base);
    try {
      await navigator.clipboard.writeText(link);
      this.#say(this.#t.copied);
    } catch {
      this.#say(this.#t.copyFailed);
    }
    this.#emit('share', { link });
  }

  async #toShelf(): Promise<void> {
    const r = this.#birth();
    const { code } = await encodePlanet(r);
    const next = addToShelf(this.#shelf, { name: r.name, code });
    if (!next) {
      this.#say(this.#t.shelfFull(SHELF_MAX));
      return;
    }
    this.#shelf = next;
    writeShelf(this.#store(), this.#shelfKey(), next);
    this.#drawShelf();
    this.#say(this.#t.shelfAdded(r.name || this.#t.unnamed));
  }

  /** `perf` attribute or `?perf` in the address: the galaxy button measures a 100-planet galaxy. */
  #perf(): boolean {
    return this.hasAttribute('perf') || new URLSearchParams(location.search).has('perf');
  }

  async #openGalaxy(): Promise<void> {
    const t = this.#t;
    const perf = this.#perf();
    if (!perf && this.#shelf.length < 2) {
      this.#say(t.galaxyNeeds);
      return;
    }
    const planets: PlanetRecipe[] = [];
    if (perf) {
      // The K9 performance target: 100 planets. Fixed seeds, so every phone measures the same galaxy.
      let s = sampleState();
      for (let i = 1; i <= 100; i++) {
        s = mixAgain(s, i * 2654435761);
        planets.push(make(s).recipe);
      }
    } else
      for (const it of this.#shelf) {
        const r = await decodePlanet(it.code);
        if (r) planets.push(r.recipe);
      }
    const seed = planets.reduce((h, p) => (Math.imul(h, 31) + p.seed) >>> 0, 7);
    const { dialog, element } = await this.#showGalaxy(mixGalaxy({ seed, planets, name: t.galaxyName }));
    if (perf) this.#measure(dialog, element);
  }

  /**
   * Puts a galaxy into the galaxy window and opens it. A message (when given) is shown first and
   * gets one paint before the galaxy is added: without a GPU the galaxy's first frame can keep the
   * page busy for seconds, and the visitor should already read what happened by then.
   */
  async #showGalaxy(
    g: GalaxyRecipe,
    message?: string,
  ): Promise<{ dialog: HTMLDialogElement; element: HTMLElement }> {
    this.#galaxy = g;
    const code = await encodeGalaxy(g);
    const d = this.#root.querySelector('dialog')!;
    d.querySelector('planedaro-galaxy')?.remove();
    const name = d.querySelector('[data-galaxy-name]');
    if (name) name.textContent = g.name || this.#t.galaxyName;
    if (this.#galaxyStatus) this.#galaxyStatus.textContent = '';
    if (!d.open) d.showModal();
    if (message) {
      this.#say(message);
      await nextPaint();
    }
    const element = el('planedaro-galaxy', { code, lang: this.#t.code });
    d.append(element);
    return { dialog: d, element };
  }

  /** Opens a galaxy from a code, a link or a file; false when there is none in it. */
  async #openGalaxyFrom(input: string | Uint8Array): Promise<boolean> {
    const r = await readGalaxy(input);
    if (!r) return false;
    await this.#showGalaxy(r.galaxy, this.#t.galaxyOpened(r.galaxy.name || this.#t.galaxyName));
    return true;
  }

  #shownGalaxy(): GalaxyRecipe {
    if (!this.#galaxy) throw new Error('no galaxy on show');
    return this.#galaxy;
  }

  async #saveGalaxyCard(kind: 'png' | 'svg'): Promise<void> {
    const g = this.#shownGalaxy();
    const names = galaxyFileNames(g);
    if (kind === 'svg') {
      const svg = galaxyCardSvg(g, { locale: this.#locale() });
      downloadBytes(new TextEncoder().encode(svg), names.svg, 'image/svg+xml');
      this.#say(this.#t.saved(names.svg));
    } else {
      const { CARD_FONT_FACES } = await import('@planedaro/kit/card-font');
      const bytes = await galaxyCardPng(g, { locale: this.#locale(), embedFonts: CARD_FONT_FACES });
      downloadBytes(bytes, names.card, 'image/png');
      this.#say(this.#t.saved(names.card));
    }
  }

  /**
   * A PNG of the galaxy as the window shows it now, with the galaxy code inside (the picture
   * opens the galaxy again). The frame is drawn and read in the same task, so the canvas still
   * holds it (the renderer does not keep its drawing buffer between frames).
   */
  async #saveGalaxyPicture(): Promise<void> {
    const g = this.#shownGalaxy();
    const element = this.#root.querySelector('planedaro-galaxy') as
      (HTMLElement & { view: GalaxyView | null }) | null;
    const view = element?.view;
    if (!view) throw new Error('the galaxy is not ready yet');
    view.frame();
    const url = view.canvas.toDataURL('image/png');
    const raw = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
    const bytes = pngWithText(raw, await encodeGalaxy(g));
    if (!bytes) throw new Error('the galaxy code could not be stored in the picture');
    const name = galaxyFileNames(g).card.replace(/-galaxy-card\.png$/, '-galaxy.png');
    downloadBytes(bytes, name, 'image/png');
    this.#say(this.#t.saved(name));
  }

  #saveGalaxyFile(): void {
    const g = this.#shownGalaxy();
    const name = galaxyFileNames(g).json;
    downloadBytes(new TextEncoder().encode(toGalaxyJson(g)), name, 'application/json');
    this.#say(this.#t.saved(name));
  }

  /** Puts the galaxy's planets on the shelf (the ones already there are kept once). */
  async #galaxyToShelf(): Promise<void> {
    const g = this.#shownGalaxy();
    let shelf = this.#shelf;
    let added = 0;
    let full = false;
    for (const o of g.orbits) {
      const { code } = await encodePlanet(o.planet);
      const next = addToShelf(shelf, { name: o.planet.name, code });
      if (!next) {
        full = true;
        break;
      }
      if (next.length > shelf.length) added++;
      shelf = next;
    }
    this.#shelf = shelf;
    writeShelf(this.#store(), this.#shelfKey(), shelf);
    this.#drawShelf();
    this.#say(full ? this.#t.galaxyShelfFull(added, SHELF_MAX) : this.#t.galaxyShelved(added));
  }

  /** Live numbers under the galaxy: frame rate as the browser paints it, draw calls, triangles. */
  #measure(d: HTMLDialogElement, g: HTMLElement): void {
    const line = el('p', { class: 'note', 'data-perf': '' });
    line.style.cssText = 'position:absolute;left:12px;bottom:8px;margin:0;font-variant-numeric:tabular-nums';
    d.append(line);
    const times: number[] = [];
    let last = performance.now();
    const tick = (now: number) => {
      if (!d.open) {
        line.remove();
        return;
      }
      times.push(now - last);
      last = now;
      if (times.length > 120) times.shift();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const show = () => {
      if (!d.open) return;
      const view = (g as unknown as { view: { stats(): GalaxyViewStats } | null }).view;
      const st = view?.stats();
      const sorted = [...times].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
      const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
      line.textContent = st
        ? `${st.backend} · ${median ? (1000 / median).toFixed(0) : '–'} fps · ${median.toFixed(1)} / p95 ${p95.toFixed(1)} ms · JS ${st.frameMs.toFixed(1)} ms · ${st.drawCalls} draw calls · ${st.triangles} △ · ${st.running ? 'run' : 'idle'}`
        : '…';
      setTimeout(show, 500);
    };
    show();
  }

  // --- helpers -------------------------------------------------------------------------------

  /** Status line under the planet, and in the galaxy window while it is open (it covers the page). */
  #say(text: string): void {
    if (this.#status) this.#status.textContent = text;
    if (this.#galaxyStatus) this.#galaxyStatus.textContent = text;
  }

  #emit(type: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }

  #store(): Storage | null {
    try {
      return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
      return null;
    }
  }

  #shelfKey(): string {
    return this.getAttribute('shelf-key') || 'planedaro-shelf';
  }
}

/** Registers `<planedaro-workshop>` (or another name) unless the name is taken. */
export function defineWorkshopElement(name = 'planedaro-workshop'): void {
  if (typeof customElements === 'undefined' || customElements.get(name)) return;
  // One class can back one tag only, so another name gets a subclass of its own.
  const taken = customElements.getName?.(PlanedaroWorkshop) ?? null;
  customElements.define(name, taken ? class extends PlanedaroWorkshop {} : PlanedaroWorkshop);
}
