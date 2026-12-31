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
 *   packs      content packs to load at the start (`cute`); `none` leaves the packs box out (a
 *              planet that uses a pack still opens)
 *   tab        the section to show: `mix` (default), `edit`, `share` or `shelf`
 *
 * Layout: the planet with a small tool bar (undo, redo, spin, living, poke), and the sections
 * as tabs beside it on a wide element, below it on a middle one; on a narrow one (a phone) the
 * planet fills the element and the tabs sit in a panel that slides up from its bottom, inside
 * the element (the page around it keeps its own scrolling).
 *
 * Edit (K12b): tap an object on the planet to select it, drag it to move it, turn and size it
 * with the ring (two fingers on a phone), and the panel's tools: mix this one again, duplicate,
 * delete, join two objects (pipe, fence, bridge), colour, material, motion, add any of the
 * standing families, and the poke show's steps. Every edit goes through the kit's editor, so the
 * placement rules hold. Objects edited by hand stay when a card changes or the planet is mixed
 * again (the town grows around them); Sample replaces everything.
 *
 * Undo and redo: every step that changes the planet (mix, sample, a card, a colour, rings,
 * moons, the name, an edit, a planet opened from a code, a file or the shelf) can be undone, up to 100
 * steps; locks and view buttons are not steps. Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y (Cmd on a Mac)
 * while the focus is in the workshop and not in a text box; `undo()`, `redo()`, `canUndo`,
 * `canRedo` and the `history` event for a page's own buttons.
 *
 * Theme: the `--planedaro-*` custom properties (see style.ts), set on the element itself or on
 * any parent, and these parts for `planedaro-workshop::part(…)`: root, stage, toolbar, tabs, tab,
 * sheet, handle, actions, panel, card, field, button, button-primary, status, dialog; the planet inside
 * exports planet-canvas and planet-status.
 *
 * The galaxy window saves the galaxy on show (card PNG/SVG, a picture of the view, the galaxy
 * file) and puts its planets on the shelf. "Open" in the share box takes a galaxy too: a `g1.`
 * code or link, a `.galaxy.json`, or a galaxy card or picture PNG opens in the galaxy window.
 *
 * Built only on the kit's public entries. The planet itself is a `<planedaro-planet>`, so
 * painting, the shared renderer, dragging and poking work exactly as documented there.
 * Events: `planet` {recipe} after every change, `share` {link} after a link was copied,
 * `history` {canUndo, canRedo} after every undo step recorded, undone or redone;
 * `ready`, `poke` and `failed` bubble up from the planet (and from the galaxy dialog while it is open).
 */
import {
  availablePacks,
  decodePlanet,
  encodePlanet,
  freshSeed,
  MIXED_RING_STYLES,
  mixGalaxy,
  encodeGalaxy,
  galaxyFileNames,
  familyLinks,
  ids,
  LIMITS,
  loadedPacks,
  loadPacks,
  mixFamily,
  packsIn,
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
import {
  CARDS,
  PALETTES,
  WAYS,
  cardChoices,
  crossPlanets,
  type CardName,
  type Ways,
} from '@planedaro/kit/mixer';
import { CrossLocks } from './cross-locks';
import { dailyBox } from './daily-box';
import { createEditor, type EditOp, type EditResult, type Editor } from '@planedaro/kit/edit';
import { EditTab } from './edit';
import { cardPng, downloadBytes, galaxyCardPng, planetPng, pngDataUrl } from '@planedaro/kit/view';
import { History } from './history';
import { icon, type IconName } from './icons';
import { StudioWindow } from './studio';
import { css } from './style';
import { toolsCss } from './style-tools';
import { pickText, type WorkshopText } from './text';
import { TOOL_TEXT } from './text-tools';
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
  rollLandOnly,
  rollOne,
  sampleState,
  setCard,
  setForm,
  setLand,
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

/** 0.4: the sliders of the "Form and land" box. */
type LandRange = 'amount' | 'height' | 'sea';
/** A share (0..1) as the whole number the sliders show next to them. */
const percent = (v: number) => String(Math.round(v * 100));

/** Address writes: this many at once, then one each `LINK_PACE_MS` (see `#writeHash`). */
const LINK_BURST = 8;
const LINK_PACE_MS = 400;

/** The loaded packs as one text, to see that one was added. */
const packsKey = () =>
  loadedPacks()
    .map((p) => `${p.id}@${p.version}`)
    .join(' ');

/** The sections, in tab order. */
const TABS = ['mix', 'edit', 'share', 'shelf'] as const;
type TabName = (typeof TABS)[number];
const TAB_ICON: Record<TabName, IconName> = { mix: 'mix', edit: 'edit', share: 'share', shelf: 'shelf' };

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

/** Stops of the phone panel, from low to high. */
const SHEET = ['closed', 'half', 'full'] as const;
type SheetStop = (typeof SHEET)[number];

/** What one undo step puts back: the state behind the cards and the recipe on show. */
interface Snapshot {
  made: Made;
  recipe: PlanetRecipe;
}
const sameSnapshot = (a: Snapshot, b: Snapshot) =>
  a.recipe.name === b.recipe.name && shapeKey(a.recipe) === shapeKey(b.recipe);

/** A button with an icon and a label (the label also names it for screen readers). */
function iconButton(
  name: IconName,
  label: string,
  props: Partial<Record<string, string>> = {},
): HTMLButtonElement {
  return el(
    'button',
    { type: 'button', part: 'button', ...props },
    icon(name),
    el('span', { class: 'lbl' }, label),
  );
}

export class PlanedaroWorkshop extends HTMLElement {
  static get observedAttributes(): readonly string[] {
    return ['lang', 'hide-title', 'tab'];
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
  /** K16: shelf places picked as parents (at most two). */
  #parents: number[] = [];
  #shelfList: HTMLUListElement | null = null;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #hashTimer: ReturnType<typeof setTimeout> | null = null;
  /** Address writes left before the next one has to wait (see `#writeHash`), and when last counted. */
  #linkCredit = LINK_BURST;
  #linkAt = 0;
  #linkWrite = 0;
  /** The packs the controls were made with: a new one brings new cards, objects and names. */
  #packs = '';
  #built = false;
  #busy = false;
  #onHash = () => void this.#fromHash();
  #history = new History<Snapshot>({ same: sameSnapshot });
  #undoButton: HTMLButtonElement | null = null;
  #redoButton: HTMLButtonElement | null = null;
  #tab: TabName = 'mix';
  #sheet: SheetStop = 'half';
  /** An editor on the recipe on show, for the Edit tab's checks (made again when the recipe changes). */
  #editor: { for: PlanetRecipe; editor: Editor } | null = null;
  /** Said once the planet rebuilt after an edit (instead of the usual "ready" line). */
  #afterBuild: string | null = null;
  /**
   * True while the status line still shows "building": the "ready" line then replaces it. Any
   * other message said meanwhile (a link copied, a planet opened) stays instead of being covered.
   */
  #building = false;
  #editTab = new EditTab({
    text: () => this.#t,
    locale: () => this.#locale(),
    planet: () => this.#planet,
    recipe: () => this.#recipe,
    editor: () => this.#currentEditor(),
    apply: (op, group) => this.#edit(op, group ?? null),
    endGroup: (group) => this.#history.end(group),
    say: (text) => {
      this.#say(text);
      this.#afterBuild = text || null;
    },
    living: () => {
      const b = this.#root.querySelector<HTMLButtonElement>('[data-attr=living]');
      if (b && b.getAttribute('aria-pressed') !== 'true') b.click();
    },
  });

  #crossLocks = new CrossLocks({
    words: () => TOOL_TEXT[this.#t.code],
    text: () => this.#t,
    locale: () => this.#locale(),
  });

  #studio = new StudioWindow({
    words: () => TOOL_TEXT[this.#t.code].studio,
    lang: () => this.#t.code,
    planet: () => this.#planet,
    recipe: () => (this.#planet?.built && shapeKey(this.#recipe) === this.#shownKey ? this.#birth() : null),
    place: () => this.#root.querySelector<HTMLElement>('.wrap')!,
    say: (text) => this.#say(text),
  });

  constructor() {
    super();
    this.#root = this.attachShadow({ mode: 'open' });
    this.#root.addEventListener('keydown', (e) => this.#onKey(e as KeyboardEvent));
  }

  /** The recipe on show (born once it was shared, saved or shelved). */
  get recipe(): PlanetRecipe {
    return this.#recipe;
  }

  /** Whether there is a step to undo. */
  get canUndo(): boolean {
    return this.#history.canUndo;
  }

  /** Whether there is a step to redo. */
  get canRedo(): boolean {
    return this.#history.canRedo;
  }

  /** Undoes the last step that changed the planet; false when there is none. */
  undo(): boolean {
    const prev = this.#history.undo(this.#snapshot());
    if (!prev) return false;
    this.#restore(prev);
    return true;
  }

  /** Redoes the last undone step; false when there is none. */
  redo(): boolean {
    const next = this.#history.redo(this.#snapshot());
    if (!next) return false;
    this.#restore(next);
    return true;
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
    if (!this.hasAttribute('no-hash')) addEventListener('hashchange', this.#onHash);
    const wanted = (this.getAttribute('packs') ?? '').split(/\s+/).filter((id) => id && id !== 'none');
    if (wanted.length === 0) this.#open();
    else
      void loadPacks(wanted).then(() => {
        if (!this.isConnected) return;
        this.#sync();
        this.#open();
      });
  }

  /** The planet the element opens with: the one in the address, or the sample. */
  #open(): void {
    if (!this.hasAttribute('no-hash') && location.hash.length > 4) void this.#fromHash();
    else this.#show();
  }

  disconnectedCallback(): void {
    this.#studio.close();
    removeEventListener('hashchange', this.#onHash);
    if (this.#timer) clearTimeout(this.#timer);
    if (this.#hashTimer) clearTimeout(this.#hashTimer);
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (old === value || !this.#built) return;
    if (name === 'tab') {
      if (isTab(value)) this.#select(value, false);
      return;
    }
    if (name === 'hide-title') {
      const h = this.#root.querySelector('h2');
      if (h) h.hidden = value !== null;
      return;
    }
    if (name !== 'lang') return;
    this.#t = pickText(value || document.documentElement.lang);
    this.#redraw();
    this.#show();
  }

  /** Makes the whole element again (another language, a new pack); `#show()` must follow. */
  #redraw(): void {
    this.#render();
    this.#planet?.setAttribute('lang', this.#t.code);
    this.#shownKey = '';
  }

  // --- state changes -----------------------------------------------------------------------

  /**
   * A new state from a control. `group` names the control when its changes come in a stream (a
   * slider being dragged, a colour being picked): they count as one undo step, until the
   * control's `change` event closes the group (see History.end).
   */
  #set(state: WorkshopState, now = false, group: string | null = null, keepEdits = true): void {
    const before = this.#snapshot();
    // Objects edited by hand stay (the new town grows around them); Sample starts afresh.
    this.#made = make(
      state,
      keepEdits ? this.#recipe.nodes : [],
      keepEdits ? (this.#recipe.paths ?? []) : [],
    );
    // K15: the event is the user's choice, not a card: mixing again keeps it (Sample does not).
    if (keepEdits && this.#recipe.event) this.#made.recipe.event = this.#recipe.event;
    // K16: so are a crossed planet's parents (a new sample has none).
    if (keepEdits && this.#recipe.parents) this.#made.recipe.parents = [...this.#recipe.parents];
    if (keepEdits && this.#recipe.parentIds) this.#made.recipe.parentIds = [...this.#recipe.parentIds];
    // K14b: and the glow colour, polar lights and hand-picked ring styles (the mixer has none of these).
    if (keepEdits) {
      const air = this.#made.recipe.atmosphere;
      if (this.#recipe.atmosphere.tint) air.tint = this.#recipe.atmosphere.tint;
      if (this.#recipe.atmosphere.aurora) air.aurora = this.#recipe.atmosphere.aurora;
      this.#made.recipe.rings.forEach((ring, i) => {
        const old = this.#recipe.rings[i];
        if (old && !(MIXED_RING_STYLES as readonly string[]).includes(old.style)) ring.style = old.style;
      });
    }
    // K14: and what the planet wears.
    if (keepEdits && this.#recipe.accessories?.length)
      this.#made.recipe.accessories = this.#recipe.accessories.map((x) => ({ ...x }));
    // A face from a pack came along, or the last thing from a pack went: name the packs in use.
    const packs = packsIn(this.#made.recipe);
    if (packs.length) this.#made.recipe.packs = packs;
    else delete this.#made.recipe.packs;
    this.#recipe = this.#made.recipe;
    this.#record(before, group);
    this.#sync();
    if (this.#timer) clearTimeout(this.#timer);
    if (now) this.#show();
    else this.#timer = setTimeout(() => this.#show(), 180);
  }

  #adopt(r: PlanetRecipe): void {
    const before = this.#snapshot();
    this.#made = { state: stateOf(r), recipe: r, notes: [] };
    this.#recipe = r;
    // The planet the workshop opens with (from the address) is where its history starts.
    if (this.#shownKey) this.#record(before);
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

  // --- undo and redo -------------------------------------------------------------------------

  #snapshot(): Snapshot {
    return { made: this.#made, recipe: this.#recipe };
  }

  #record(before: Snapshot, group: string | null = null): void {
    if (this.#history.record(before, this.#snapshot(), group)) this.#historyChanged();
  }

  /** The Edit tab's editor, on the recipe on show. */
  #currentEditor(): Editor {
    if (this.#editor?.for !== this.#recipe)
      this.#editor = { for: this.#recipe, editor: createEditor(this.#recipe) };
    return this.#editor.editor;
  }

  /**
   * One edit from the Edit tab, through the kit's editor (every placement rule holds). Applied,
   * it is one undo step (or joins `group`) and the planet is rebuilt; refused, nothing changes.
   */
  #edit(op: EditOp, group: string | null): EditResult {
    const editor = this.#currentEditor();
    const r = editor.apply(op);
    if (!r.ok) return r;
    const before = this.#snapshot();
    this.#recipe = editor.recipe;
    // The editor now holds the recipe on show: the next check needs no new editor.
    this.#editor = { for: this.#recipe, editor };
    this.#record(before, group);
    if (this.#timer) clearTimeout(this.#timer);
    this.#show();
    return r;
  }

  /** Puts a snapshot back. Locks are the user's choice of what to keep, not a step: they stay. */
  #restore(snap: Snapshot): void {
    const locks = this.#made.state.locks;
    this.#made = { ...snap.made, state: { ...snap.made.state, locks } };
    this.#recipe = snap.recipe;
    if (this.#timer) clearTimeout(this.#timer);
    this.#sync();
    this.#show();
    this.#historyChanged();
  }

  #historyChanged(): void {
    if (this.#undoButton) this.#undoButton.disabled = !this.#history.canUndo;
    if (this.#redoButton) this.#redoButton.disabled = !this.#history.canRedo;
    this.#emit('history', { canUndo: this.#history.canUndo, canRedo: this.#history.canRedo });
  }

  /** Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y (Cmd on a Mac), unless a text box or the galaxy window has the keys. */
  #onKey(e: KeyboardEvent): void {
    // The Edit tab's own keys (Delete, R, +, −, D, Esc) when its tab is open.
    if (this.#tab === 'edit') this.#editTab.key(e);
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    const target = e.composedPath()[0];
    if (target instanceof HTMLElement && (target.isContentEditable || isTextBox(target))) return;
    if (this.#root.querySelector('dialog')?.open) return;
    // Handled even with nothing to undo: Ctrl+Y would open the browser's history otherwise.
    e.preventDefault();
    if (key === 'z' && !e.shiftKey) this.undo();
    else this.redo();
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
    this.#building = true;
    p.show(this.#recipe).catch(() => this.#say(this.#t.failed));
  }

  #writeHash(): void {
    if (this.hasAttribute('no-hash')) return;
    if (this.#hashTimer) clearTimeout(this.#hashTimer);
    this.#hashTimer = null;
    // Written at once, so a link copied right after an edit holds that edit. Only a long stream of
    // changes (a held key, a dragged slider) waits: browsers refuse about 100 writes in 30 seconds.
    const now = performance.now();
    this.#linkCredit = Math.min(LINK_BURST, this.#linkCredit + (now - this.#linkAt) / LINK_PACE_MS);
    this.#linkAt = now;
    if (this.#linkCredit < 1) {
      this.#hashTimer = setTimeout(() => this.#writeHash(), LINK_PACE_MS);
      return;
    }
    this.#linkCredit--;
    const write = ++this.#linkWrite;
    void encodePlanet(this.#recipe).then(({ code, linkSafe }) => {
      // A newer link is on the way, or the workshop left the page.
      if (!linkSafe || write !== this.#linkWrite || !this.isConnected) return;
      history.replaceState(history.state, '', `${location.pathname}${location.search}#${code}`);
    });
  }

  // --- view ----------------------------------------------------------------------------------

  #render(): void {
    const t = this.#t;
    this.#studio.close();
    this.#rows.clear();
    const style = el('style');
    style.textContent = css + toolsCss;

    const planet = this.#planet ?? document.createElement('planedaro-planet');
    planet.setAttribute('lang', t.code);
    planet.setAttribute('tabindex', '0');
    planet.setAttribute('exportparts', 'canvas: planet-canvas, status: planet-status');
    if (!this.#planet) {
      planet.setAttribute('spin', '');
      planet.setAttribute('zoomable', '');
      planet.addEventListener('ready', (e) => {
        const d = (e as CustomEvent<{ name: string; triangles: number }>).detail;
        const objects = this.#recipe.nodes.filter((n) => n.at).length;
        if (this.#afterBuild !== null) this.#say(this.#afterBuild);
        else if (this.#building) this.#say(this.#t.ready(d.name || this.#t.unnamed, objects));
        this.#afterBuild = null;
        this.#building = false;
        this.#editTab.rebuilt();
      });
      planet.addEventListener('failed', () => this.#say(this.#t.failed));
      this.#planet = planet;
    }

    // tool bar over the planet: undo, redo, then the view buttons
    const undo = iconButton('undo', t.undo, {
      class: 'icon',
      'aria-label': t.undo,
      title: `${t.undo} (Ctrl+Z)`,
    });
    const redo = iconButton('redo', t.redo, {
      class: 'icon',
      'aria-label': t.redo,
      title: `${t.redo} (Ctrl+Y)`,
    });
    undo.addEventListener('click', () => this.undo());
    redo.addEventListener('click', () => this.redo());
    this.#undoButton = undo;
    this.#redoButton = redo;
    const toggle = (name: IconName, label: string, attr: string) => {
      const b = iconButton(name, label, {
        'data-attr': attr,
        'aria-pressed': String(planet.hasAttribute(attr)),
        'aria-label': label,
        title: label,
      });
      b.addEventListener('click', () => {
        const on = !planet.hasAttribute(attr);
        planet.toggleAttribute(attr, on);
        b.setAttribute('aria-pressed', String(on));
      });
      return b;
    };
    const camera = iconButton('camera', TOOL_TEXT[t.code].studio.title, {
      class: 'icon',
      'aria-label': TOOL_TEXT[t.code].studio.title,
      title: TOOL_TEXT[t.code].studio.title,
      'data-act': 'studio',
    });
    camera.addEventListener('click', () => void this.#studio.open());
    const poke = iconButton('poke', t.poke, { 'aria-label': t.poke, title: t.poke });
    poke.addEventListener('click', () => planet.poke());
    const toolbar = el(
      'div',
      { class: 'toolbar', part: 'toolbar', role: 'toolbar', 'aria-label': t.tools },
      el('div', { class: 'group' }, undo, redo),
      el(
        'div',
        { class: 'group' },
        toggle('spin', t.spin, 'spin'),
        toggle('living', t.living, 'living'),
        poke,
        camera,
      ),
    );

    const stage = el(
      'section',
      { class: 'stage', part: 'stage', 'aria-label': t.title },
      toolbar,
      planet,
      el('p', { class: 'hint' }, t.dragHint),
      (this.#status = el('p', { class: 'status', part: 'status', role: 'status', 'aria-live': 'polite' })),
    );

    // the sections, as tabs
    const want = this.getAttribute('tab');
    if (!this.#built && isTab(want)) this.#tab = want;
    const tablist = el('div', { class: 'tabs', part: 'tabs', role: 'tablist', 'aria-label': t.tabs });
    const label: Record<TabName, string> = {
      mix: t.tabMix,
      edit: t.tabEdit,
      share: t.tabShare,
      shelf: t.tabShelf,
    };
    const body: Record<TabName, () => HTMLElement[]> = {
      mix: () => this.#mixSection(),
      edit: () => this.#editTab.panel(),
      share: () => [this.#shareBox(), this.#downloadBox()],
      shelf: () => [this.#shelfBox()],
    };
    const panels = TABS.map((name) => {
      const tab = el(
        'button',
        {
          type: 'button',
          role: 'tab',
          id: `tab-${name}`,
          'aria-controls': `panel-${name}`,
          'data-tab': name,
          part: 'tab',
        },
        icon(TAB_ICON[name]),
        el('span', {}, label[name]),
      );
      tab.addEventListener('click', () => this.#select(name, true));
      tablist.append(tab);
      return el(
        'div',
        {
          class: 'tabpanel',
          role: 'tabpanel',
          id: `panel-${name}`,
          'aria-labelledby': `tab-${name}`,
          part: 'panel',
        },
        ...body[name](),
      );
    });
    tablist.addEventListener('keydown', (e) => this.#tabKey(e));

    const handle = el('button', {
      type: 'button',
      class: 'handle',
      part: 'handle',
      'aria-label': t.sheet,
      title: t.sheet,
    });
    this.#sheetHandle(handle);

    const sheet = el(
      'section',
      { class: 'sheet', part: 'sheet', 'data-sheet': this.#sheet },
      handle,
      this.#actions(),
      tablist,
      el('div', { class: 'panels' }, ...panels),
    );

    const wrap = el(
      'div',
      { class: 'wrap', part: 'root' },
      el('h2', this.hasAttribute('hide-title') ? { hidden: '' } : {}, t.title),
      el('div', { class: 'main' }, stage, sheet),
      this.#galaxyDialog(),
    );
    this.#root.replaceChildren(style, wrap);
    this.#packs = packsKey();
    this.#built = true;
    this.#select(this.#tab, false);
    this.#historyChanged();
    this.#sync();
  }

  /** The Mix section: name, cards, rings and moons, the mixer's notes. */
  #mixSection(): HTMLElement[] {
    const t = this.#t;
    const name = el('input', {
      type: 'text',
      id: 'name',
      maxlength: '60',
      placeholder: t.namePlaceholder,
      autocomplete: 'off',
      part: 'field',
    });
    name.value = this.#made.state.name;
    name.addEventListener('input', () => {
      const before = this.#snapshot();
      const state = { ...this.#made.state, name: name.value };
      this.#made = { ...this.#made, state };
      this.#recipe = { ...this.#recipe, name: name.value.slice(0, 60) };
      this.#record(before, 'name');
      this.#show();
    });
    // the name box left (or Enter): the typing so far is one step
    name.addEventListener('change', () => this.#history.end('name'));
    const nameRow = el(
      'div',
      { class: 'card name', part: 'card' },
      el('label', { for: 'name' }, t.name),
      name,
    );

    const cards = el('div', { class: 'cards' }, nameRow, ...CARDS.map((c) => this.#cardRow(c)));
    const rings = this.#rangeRow('rings', t.rings, MAX_RINGS);
    const moons = this.#rangeRow('moons', t.moons, MAX_MOONS);
    // K12c: roads and rivers the mixer lays by itself. Mix keeps the choice (it is not rolled).
    const ways = el('select', { id: 'ways', part: 'field' });
    for (const w of WAYS) ways.append(el('option', { value: w }, t.waysNames[w]));
    ways.value = this.#made.state.ways ?? 'none';
    ways.addEventListener('change', () => this.#set({ ...this.#made.state, ways: ways.value as Ways }, true));
    const waysRow = el(
      'div',
      { class: 'card', part: 'card', 'data-ways': '' },
      el('label', { for: 'ways' }, t.ways),
      ways,
    );

    return [
      el('div', { class: 'box' }, el('p', { class: 'note first' }, t.mixHint), cards, rings, moons, waysRow),
      this.#landBox(),
      dailyBox({
        words: () => TOOL_TEXT[this.#t.code],
        open: (recipe, message) => {
          this.#adopt(recipe);
          this.#say(message);
        },
      }),
      ...this.#packsBox(),
      this.#notesBox(),
    ];
  }

  /** 0.4: the "Form and land" box: the body's form, the land, and how strong each is. */
  #landBox(): HTMLElement {
    const t = this.#t;
    const names = this.#locale().names;
    const choice = (key: 'form' | 'land', none: string, list: readonly string[], label: string) => {
      const select = el('select', { id: key, part: 'field' });
      const words: Record<string, string> = key === 'form' ? names.forms : names.terrains;
      for (const v of [none, ...list]) select.append(el('option', { value: v }, words[v] ?? v));
      select.addEventListener('change', () => {
        const kind = select.value === none ? null : select.value;
        const s = this.#made.state;
        this.#set(key === 'form' ? setForm(s, kind) : setLand(s, kind), true);
      });
      return el(
        'div',
        { class: 'card', part: 'card', 'data-land': key },
        el('label', { for: key }, label),
        select,
      );
    };
    const share = (key: LandRange, label: string, min: number, max: number) => {
      const id = `range-${key}`;
      const range = el('input', {
        type: 'range',
        id,
        min: String(min),
        max: String(max),
        step: '0.05',
        part: 'field',
      });
      const out = el('output', { for: id });
      range.addEventListener('input', () => {
        out.textContent = percent(Number(range.value));
        const { form, terrain } = this.#made.state;
        const v = Number(range.value);
        this.#set(
          {
            ...this.#made.state,
            ...(form && key === 'amount' ? { form: { ...form, amount: v } } : {}),
            ...(terrain && key !== 'amount' ? { terrain: { ...terrain, [key]: v } } : {}),
          },
          false,
          key,
        );
      });
      // the slider let go: the values it went through are one step
      range.addEventListener('change', () => this.#history.end(key));
      return el(
        'div',
        { class: 'field', part: 'card', 'data-range': key },
        el('label', { for: id }, label),
        range,
        out,
      );
    };
    const roll = el('button', { type: 'button', part: 'button', 'data-act': 'land-roll' }, icon('dice'));
    roll.append(el('span', { class: 'lbl' }, t.landRoll));
    roll.addEventListener('click', () => this.#set(rollLandOnly(this.#made.state, freshSeed()), true));
    const lock = el(
      'button',
      {
        type: 'button',
        class: 'icon',
        part: 'button',
        'data-act': 'land-lock',
        'aria-label': t.landLock,
        title: t.landLock,
        'aria-pressed': 'false',
      },
      icon('lock'),
    );
    lock.addEventListener('click', () => {
      const state = { ...this.#made.state, landLocked: !this.#made.state.landLocked };
      this.#made = { ...this.#made, state };
      this.#sync();
    });
    return el(
      'div',
      { class: 'box', 'data-box': 'land' },
      el('h3', {}, t.land),
      el('p', { class: 'note first' }, t.landHint),
      el(
        'div',
        { class: 'cards' },
        choice('form', 'round', ids('forms'), t.form),
        share('amount', t.formAmount, 0.05, 1),
        choice('land', 'smooth', ids('terrains'), t.terrain),
        share('height', t.terrainHeight, 0.05, 1),
        share('sea', t.sea, 0, LIMITS.seaMax),
      ),
      el('div', { class: 'row' }, roll, lock),
    );
  }

  /** Shows the form and the land of the planet on the box's controls. */
  #syncLand(): void {
    const s = this.#made.state;
    const q = (sel: string) => this.#root.querySelector(sel);
    const form = q('#form') as HTMLSelectElement | null;
    if (form) form.value = s.form?.kind ?? 'round';
    const land = q('#land') as HTMLSelectElement | null;
    if (land) land.value = s.terrain?.kind ?? 'smooth';
    const values: Record<LandRange, number | undefined> = {
      amount: s.form?.amount,
      height: s.terrain?.height,
      sea: s.terrain?.sea,
    };
    for (const [key, v] of Object.entries(values)) {
      const row = q(`[data-range=${key}]`) as HTMLElement | null;
      if (!row) continue;
      // A ball has no strength and smooth ground no height: those sliders go away.
      row.hidden = v === undefined;
      (row.querySelector('input') as HTMLInputElement).value = String(v ?? 0);
      row.querySelector('output')!.textContent = percent(v ?? 0);
    }
    q('[data-act=land-lock]')?.setAttribute('aria-pressed', String(s.landLocked === true));
  }

  /** K17: one button per content pack this page offers; a loaded pack stays until the page closes. */
  #packsBox(): HTMLElement[] {
    const t = this.#t;
    const offered = availablePacks();
    if (this.getAttribute('packs') === 'none' || offered.length === 0) return [];
    const loaded = new Set(loadedPacks().map((p) => p.id));
    const buttons = offered.map((id) => {
      const on = loaded.has(id);
      const b = el(
        'button',
        { type: 'button', part: 'button', 'data-pack': id, 'aria-pressed': String(on) },
        icon(on ? 'check' : 'add'),
        el('span', { class: 'lbl' }, t.packNames[id] ?? id),
      );
      b.addEventListener('click', () => void this.#loadPack(id));
      return b;
    });
    return [
      el(
        'div',
        { class: 'box', 'data-packs': '' },
        el('h3', {}, t.packs),
        el('p', { class: 'note first' }, t.packsHint),
        el('div', { class: 'row' }, ...buttons),
      ),
    ];
  }

  async #loadPack(id: string): Promise<void> {
    const name = this.#t.packNames[id] ?? id;
    if (loadedPacks().some((p) => p.id === id)) {
      this.#say(this.#t.packReady(name));
      return;
    }
    this.#say(this.#t.packLoading(name));
    const failed = (await loadPacks([id])).length > 0;
    if (failed) {
      this.#say(this.#t.packFailed(name));
      return;
    }
    this.#sync();
    this.#afterBuild = this.#t.packReady(name);
    this.#show();
    this.#root.querySelector<HTMLButtonElement>(`[data-pack="${id}"]`)?.focus();
  }

  /** Mix and Sample stay in reach whichever section is open (on a phone, even with the panel closed). */
  #actions(): HTMLElement {
    const t = this.#t;
    const mix = iconButton('mix', t.mix, { class: 'primary', part: 'button button-primary' });
    mix.addEventListener('click', () => this.#set(mixAgain(this.#made.state, freshSeed()), true));
    const sample = iconButton('planet', t.example);
    sample.addEventListener('click', () => this.#set(sampleState(), true, null, false));
    const seed = el('span', { class: 'seed', id: 'seed' });
    return el('div', { class: 'actions', part: 'actions' }, mix, sample, seed);
  }

  /** Shows one section. `focus`: the user picked it (a tab click or arrow key). */
  #select(name: TabName, focus: boolean): void {
    this.#tab = name;
    for (const tab of this.#root.querySelectorAll<HTMLButtonElement>('[role=tab]')) {
      const on = tab.dataset.tab === name;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      if (on && focus) tab.focus();
    }
    for (const panel of this.#root.querySelectorAll<HTMLElement>('[role=tabpanel]'))
      panel.hidden = panel.id !== `panel-${name}`;
    // The planet hands its pointer to the editor only while the Edit tab is open.
    this.#editTab.active = name === 'edit';
    const hint = this.#root.querySelector('.stage .hint');
    if (hint) hint.textContent = name === 'edit' ? this.#t.edit.dragHint : this.#t.dragHint;
    // On a phone a closed panel opens when a section is picked.
    if (focus && this.#sheet === 'closed') this.#setSheet('half');
  }

  /** Arrow keys, Home and End move between the tabs (the tab pattern of WAI-ARIA). */
  #tabKey(e: KeyboardEvent): void {
    const i = TABS.indexOf(this.#tab);
    const to =
      e.key === 'ArrowRight'
        ? (i + 1) % TABS.length
        : e.key === 'ArrowLeft'
          ? (i + TABS.length - 1) % TABS.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? TABS.length - 1
              : -1;
    if (to < 0) return;
    e.preventDefault();
    this.#select(TABS[to]!, true);
  }

  #setSheet(stop: SheetStop): void {
    this.#sheet = stop;
    const sheet = this.#root.querySelector<HTMLElement>('.sheet');
    if (!sheet) return;
    sheet.dataset.sheet = stop;
    sheet.style.removeProperty('--pw-drag');
  }

  /**
   * The phone panel's handle: drag it to any height and it settles on the nearest stop; a tap
   * (or Enter) opens a closed panel halfway and closes an open one; arrow keys go a stop up or down.
   */
  #sheetHandle(handle: HTMLButtonElement): void {
    let startY = 0;
    let startH = 0;
    let moved = false;
    let dragging = false;
    const sheet = () => this.#root.querySelector<HTMLElement>('.sheet')!;
    const room = () => (this.#root.querySelector('.main') as HTMLElement).clientHeight;
    handle.addEventListener('pointerdown', (e) => {
      dragging = true;
      moved = false;
      startY = e.clientY;
      startH = sheet().getBoundingClientRect().height;
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dy = startY - e.clientY;
      if (Math.abs(dy) > 6) moved = true;
      if (!moved) return;
      const h = Math.max(0, Math.min(room(), startH + dy));
      sheet().style.setProperty('--pw-drag', `${h}px`);
    });
    const end = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      if (handle.hasPointerCapture(e.pointerId)) handle.releasePointerCapture(e.pointerId);
      if (!moved) return;
      const h = sheet().getBoundingClientRect().height / Math.max(1, room());
      // nearest stop: closed is just the tab bar, half is 50 %, full is 90 %
      this.#setSheet(h < 0.28 ? 'closed' : h < 0.7 ? 'half' : 'full');
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    handle.addEventListener('click', (e) => {
      if (moved) {
        moved = false;
        e.preventDefault();
        return;
      }
      this.#setSheet(this.#sheet === 'closed' ? 'half' : 'closed');
    });
    handle.addEventListener('keydown', (e) => {
      const i = SHEET.indexOf(this.#sheet);
      if (e.key === 'ArrowUp' && i < SHEET.length - 1) this.#setSheet(SHEET[i + 1]!);
      else if (e.key === 'ArrowDown' && i > 0) this.#setSheet(SHEET[i - 1]!);
      else return;
      e.preventDefault();
    });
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
      const main = el('input', { type: 'color', 'aria-label': t.main, part: 'field' });
      const accent = el('input', { type: 'color', 'aria-label': t.accent, part: 'field' });
      const onColor = (which: string) => {
        const s = this.#made.state;
        this.#set(
          {
            ...s,
            cards: {
              ...s.cards,
              palette: {
                ...s.cards.palette,
                main: main.value as `#${string}`,
                accent: accent.value as `#${string}`,
              },
            },
          },
          false,
          which,
        );
      };
      main.addEventListener('input', () => onColor('main'));
      accent.addEventListener('input', () => onColor('accent'));
      // the colour picker closed: the colours tried in it are one step
      main.addEventListener('change', () => this.#history.end('main'));
      accent.addEventListener('change', () => this.#history.end('accent'));
      value = [main, accent];
      control = el('div', { class: 'colors', id }, main, accent);
    } else if (card === 'tempo') {
      const range = el('input', { type: 'range', id, min: '0.25', max: '0.85', step: '0.01', part: 'field' });
      range.addEventListener('input', () => {
        const s = this.#made.state;
        this.#set(
          { ...s, cards: { ...s.cards, mix: { ...s.cards.mix, tempo: Number(range.value) } } },
          false,
          'tempo',
        );
      });
      // the slider let go (or moved with a key): the values it went through are one step
      range.addEventListener('change', () => this.#history.end('tempo'));
      value = range;
      control = range;
    } else {
      const select = el('select', { id, part: 'field' });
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
      { type: 'button', class: 'icon', part: 'button', 'aria-label': t.roll(label), title: t.roll(label) },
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
        part: 'button',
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
      { class: 'card', part: 'card' },
      el('label', { for: card === 'palette' ? undefined : id }, label),
      control,
      roll,
      lock,
    );
  }

  #rangeRow(key: 'rings' | 'moons', label: string, max: number): HTMLElement {
    const id = `range-${key}`;
    const range = el('input', { type: 'range', id, min: '0', max: String(max), step: '1', part: 'field' });
    const out = el('output', { for: id });
    range.addEventListener('input', () => {
      out.textContent = range.value;
      this.#set({ ...this.#made.state, [key]: Number(range.value) }, false, key);
    });
    // the slider let go (or moved with a key): the values it went through are one step
    range.addEventListener('change', () => this.#history.end(key));
    return el(
      'div',
      { class: 'field', part: 'card', 'data-range': key },
      el('label', { for: id }, label),
      range,
      out,
    );
  }

  #shareBox(): HTMLElement {
    const t = this.#t;
    const copy = iconButton('link', t.copyLink);
    copy.addEventListener('click', () => void this.#copyLink());
    const code = el('input', {
      type: 'text',
      'aria-label': t.openPlaceholder,
      placeholder: t.openPlaceholder,
      autocomplete: 'off',
      spellcheck: 'false',
      part: 'field',
    });
    const open = iconButton('open', t.openButton);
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
      'div',
      { class: 'box' },
      el('h3', {}, t.share),
      el('div', { class: 'row' }, copy),
      el(
        'div',
        { class: 'row' },
        el('div', { style: 'flex:1;min-width:12em' }, code),
        open,
        el('label', { class: 'file', part: 'button' }, icon('file'), el('span', {}, t.openFile), file),
      ),
    );
  }

  #downloadBox(): HTMLElement {
    const t = this.#t;
    const btn = (label: string, run: () => Promise<void>) => {
      const b = iconButton('download', label);
      b.addEventListener('click', () => void this.#work(run));
      return b;
    };
    const studio = iconButton('camera', TOOL_TEXT[t.code].studio.title);
    studio.addEventListener('click', () => void this.#studio.open());
    return el(
      'div',
      { class: 'box' },
      el('h3', {}, t.download),
      el(
        'div',
        { class: 'downloads' },
        studio,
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
    const add = iconButton('shelf', t.shelfAdd);
    add.addEventListener('click', () => void this.#toShelf());
    const galaxy = iconButton('galaxy', t.galaxy);
    galaxy.addEventListener('click', () => void this.#openGalaxy());
    const family = iconButton('family', TOOL_TEXT[t.code].family);
    family.addEventListener('click', () => void this.#openFamily());
    this.#shelfList = el('ul', { class: 'list' });
    // K16: cross two planets from the shelf.
    const cross = el(
      'button',
      { type: 'button', part: 'button', 'data-act': 'cross', disabled: '' },
      icon('cross'),
      el('span', { class: 'lbl' }, t.cross),
    );
    const mutation = el('input', {
      type: 'range',
      id: 'cross-new',
      min: '0',
      max: '1',
      step: '0.05',
      value: '0.2',
      part: 'field',
      'aria-label': t.crossNew,
    });
    cross.addEventListener('click', () => void this.#cross(Number(mutation.value)));
    return el(
      'div',
      { class: 'box' },
      el('h3', {}, t.shelf),
      el('div', { class: 'row' }, add, galaxy, family),
      this.#shelfList,
      el('p', { class: 'note' }, t.crossHint),
      el('div', { class: 'field' }, el('label', { for: 'cross-new' }, t.crossNew), mutation),
      this.#crossLocks.box(),
      el('div', { class: 'row' }, cross),
      el('p', { class: 'note' }, t.shelfNote),
    );
  }

  #notesBox(): HTMLElement {
    return el(
      'details',
      { class: 'box notes-box', 'data-notes': '' },
      el('summary', {}, this.#t.notes),
      el('ul', { class: 'notes' }),
    );
  }

  #galaxyDialog(): HTMLElement {
    const t = this.#t;
    const close = iconButton('close', t.galaxyClose);
    const btn = (label: string, run: () => Promise<void>) => {
      const b = iconButton('download', label, { part: 'button' });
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
      { 'aria-label': t.galaxy, part: 'dialog' },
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
    if (this.#packs !== packsKey()) {
      this.#redraw(); // comes back here once the new controls stand
      return;
    }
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
    const ways = q('#ways') as HTMLSelectElement | null;
    if (ways) ways.value = s.ways ?? 'none';
    this.#syncLand();
    const name = q('#name') as HTMLInputElement | null;
    if (name && name.value !== s.name) name.value = s.name;
    const seed = q('#seed');
    if (seed) seed.textContent = `${this.#t.seed}: ${s.seed}`;
    const notes = q('[data-notes] ul');
    if (notes) notes.replaceChildren(...this.#made.notes.map((n) => el('li', {}, n)));
    const box = q('[data-notes]') as HTMLElement | null;
    if (box) box.hidden = this.#made.notes.length === 0;
    this.#editTab.changed();
    this.#drawShelf();
  }

  /** K16: "Cross" works with exactly two parents picked. */
  #syncCross(): void {
    const b = this.#root.querySelector('[data-act=cross]') as HTMLButtonElement | null;
    if (b) b.disabled = this.#parents.length !== 2;
    void this.#showLocks();
  }

  /** 0.4: the rows "what comes from whom" for the two parents picked. */
  async #showLocks(): Promise<void> {
    const pick = this.#parents.map((i) => this.#shelf[i]!.code);
    const [a, b] = pick.length === 2 ? await Promise.all(pick.map((c) => decodePlanet(c))) : [];
    // Other parents may have been picked while these were read.
    if (pick.join() !== this.#parents.map((i) => this.#shelf[i]?.code).join()) return;
    this.#crossLocks.show(a && b ? [a.recipe, b.recipe] : null);
  }

  /** K16: a child of the two picked shelf planets becomes the planet on show (one undo step). */
  async #cross(mutation: number): Promise<void> {
    const t = this.#t;
    if (this.#parents.length !== 2) return;
    const [a, b] = await Promise.all(this.#parents.map((i) => decodePlanet(this.#shelf[i]!.code)));
    if (!a || !b) {
      this.#say(t.openFailed);
      return;
    }
    const child = crossPlanets(a.recipe, b.recipe, {
      seed: freshSeed(),
      mutation,
      locks: this.#crossLocks.locks,
    });
    this.#adopt(child.recipe);
    const [pa, pb] = child.recipe.parents!;
    this.#say(t.crossed(pa, pb));
  }

  #drawShelf(): void {
    const list = this.#shelfList;
    if (!list) return;
    const t = this.#t;
    this.#parents = this.#parents.filter((i) => i < this.#shelf.length);
    if (!this.#shelf.length) {
      list.replaceChildren(el('li', {}, el('span', {}, t.shelfEmpty)));
      this.#syncCross();
      return;
    }
    list.replaceChildren(
      ...this.#shelf.map((it, i) => {
        const name = it.name || t.unnamed;
        const open = iconButton('open', t.shelfOpen);
        open.addEventListener('click', async () => {
          const r = await decodePlanet(it.code);
          if (r) this.#adopt(r.recipe);
          else this.#say(t.openFailed);
        });
        const rm = el(
          'button',
          {
            type: 'button',
            class: 'icon',
            part: 'button',
            'aria-label': t.shelfRemove(name),
            title: t.shelfRemove(name),
          },
          icon('close'),
        );
        const pick = el(
          'button',
          {
            type: 'button',
            class: 'icon',
            part: 'button',
            'data-parent': String(i),
            'aria-pressed': String(this.#parents.includes(i)),
            'aria-label': t.crossPick(name),
            title: t.crossPick(name),
          },
          icon('cross'),
        );
        pick.addEventListener('click', () => {
          const at = this.#parents.indexOf(i);
          if (at >= 0) this.#parents.splice(at, 1);
          else {
            this.#parents.push(i);
            // Two parents at most: a third pick lets go of the first.
            if (this.#parents.length > 2) this.#parents.shift();
          }
          this.#drawShelf();
        });
        rm.addEventListener('click', () => {
          this.#parents = [];
          this.#shelf = removeFromShelf(this.#shelf, i);
          writeShelf(this.#store(), this.#shelfKey(), this.#shelf);
          this.#drawShelf();
        });
        return el('li', {}, el('span', {}, name), pick, open, rm);
      }),
    );
    this.#syncCross();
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

  /** 0.4: the shelf as a family tree: crossed planets with lines to their parents. */
  async #openFamily(): Promise<void> {
    const w = TOOL_TEXT[this.#t.code];
    const read = await Promise.all(this.#shelf.map((it) => decodePlanet(it.code)));
    const planets = read.flatMap((r) => (r ? [r.recipe] : []));
    const links = familyLinks(planets);
    if (!links.length) {
      this.#say(w.familyNone);
      return;
    }
    const name = (i: number) => planets[i]!.name || this.#t.unnamed;
    const births = [...new Set(links.map((l) => l.child))].map((child) =>
      w.familyChild(
        name(child),
        links.filter((l) => l.child === child).map((l) => name(l.parent)),
      ),
    );
    const seed = planets.reduce((h, p) => (Math.imul(h, 31) + p.seed) >>> 0, 11);
    await this.#showGalaxy(
      mixFamily({ seed, planets, name: w.familyName }),
      w.familyTold(births.slice(0, 6), Math.max(0, births.length - 6)),
    );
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
    // Behind the window the shelf section opens: closing the window shows where the planets went.
    this.#select('shelf', false);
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
    // An empty line (a selection cleared) does not count as news that "ready" must leave alone.
    if (text) this.#building = false;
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

function isTab(v: string | null): v is TabName {
  return (TABS as readonly string[]).includes(v ?? '');
}

/** A box one types text into: there Ctrl+Z belongs to the text, not to the workshop. */
function isTextBox(e: HTMLElement): boolean {
  if (e instanceof HTMLTextAreaElement) return true;
  if (!(e instanceof HTMLInputElement)) return false;
  return ['text', 'search', 'url', 'email', 'tel', 'password', 'number', ''].includes(e.type);
}

/** Registers `<planedaro-workshop>` (or another name) unless the name is taken. */
export function defineWorkshopElement(name = 'planedaro-workshop'): void {
  if (typeof customElements === 'undefined' || customElements.get(name)) return;
  // One class can back one tag only, so another name gets a subclass of its own.
  const taken = customElements.getName?.(PlanedaroWorkshop) ?? null;
  customElements.define(name, taken ? class extends PlanedaroWorkshop {} : PlanedaroWorkshop);
}
