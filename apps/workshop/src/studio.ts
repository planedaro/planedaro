/**
 * The "Photo and video" window (0.4): a preview of the planet as the file will show it, the shot
 * (size, background, closeness, turn, tilt, height), and one button that saves a PNG or a video.
 *
 * The kit's studio (`element.studio()`) does the drawing. The window stands in the page only while
 * it is open; closing it stops a video in the making and gives the planet back.
 */
import { planetSlug, type Hex, type PlanetRecipe } from '@planedaro/kit/core';
import type { PlanedaroPlanet } from '@planedaro/kit/element';
import {
  BACKDROPS,
  canFilm,
  downloadBytes,
  NoVideoError,
  type BackdropKind,
  type FilmScene,
  type PlanetStudio,
  type Shot,
} from '@planedaro/kit/view';
import { el, toolButton } from './dom';
import type { StudioText } from './text-tools';

/** What the window needs from the workshop. */
export interface StudioHost {
  words(): StudioText;
  lang(): string;
  planet(): PlanedaroPlanet | null;
  /** The recipe on show with its birth time, or null while the planet of it is not built yet. */
  recipe(): PlanetRecipe | null;
  /** Where the window goes (the workshop's root box). */
  place(): HTMLElement;
  /** Words for the workshop's own status line. */
  say(text: string): void;
}

type Mode = 'photo' | 'video';
type Shape = keyof StudioText['shapes'];

/** Sizes in pixels; `screen` is this device's own. */
const SHAPES: Record<Mode, Partial<Record<Shape, readonly [number, number]>>> = {
  photo: {
    square: [2048, 2048],
    story: [1080, 1920],
    phone: [1440, 3120],
    desktop: [3840, 2160],
    screen: [0, 0],
  },
  video: { square: [1080, 1080], story: [1080, 1920], wide: [1920, 1080] },
};
const SECONDS = [4, 6, 8, 12] as const;
/** Longest side of the preview's canvas. */
const PREVIEW = 960;
/** The same on a device that needs long for a picture: a rougher preview that answers sooner. */
const PREVIEW_SLOW = 480;
const DEG = Math.PI / 180;

/** A size this device can draw, in the same ratio. */
export function sizeFor(
  mode: Mode,
  shape: Shape,
  maxSide: number,
  screen: readonly [number, number],
): [number, number] {
  const [w, h] = shape === 'screen' ? screen : (SHAPES[mode][shape] ?? SHAPES[mode].square!);
  const k = Math.min(1, maxSide / Math.max(w, h));
  // Even sides: a video needs them, and a picture does not mind.
  const even = (v: number) => Math.max(16, Math.round((v * k) / 2) * 2);
  return [even(w), even(h)];
}

/** "3.4 MB", in the numbers of the language. */
export function fileSize(bytes: number, lang: string): string {
  const mb = bytes / 1e6;
  return `${new Intl.NumberFormat(lang, { maximumFractionDigits: mb < 10 ? 1 : 0, minimumFractionDigits: 0 }).format(Math.max(0.1, mb))} MB`;
}

const reducedMotion = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The photo and video window. */
export class StudioWindow {
  #host: StudioHost;
  #open: { close(): void } | null = null;
  /** Kept from one opening to the next while the page is open. */
  #mode: Mode = 'photo';
  #shape: Record<Mode, Shape> = { photo: 'square', video: 'story' };
  #backdrop: BackdropKind = 'stars';
  #color: Hex = '#1b2440';
  #scene: FilmScene = 'spin';
  #seconds = 8;

  constructor(host: StudioHost) {
    this.#host = host;
  }

  /** Closes the window if it is open (the workshop is drawn again or goes away). */
  close(): void {
    this.#open?.close();
  }

  /** Opens the window for the planet on show. */
  async open(): Promise<void> {
    if (this.#open) return;
    const w = this.#host.words();
    const recipe = this.#host.recipe();
    const planet = this.#host.planet();
    if (!recipe || !planet?.built) {
      this.#host.say(w.notReady);
      return;
    }
    // The window opens on the side the visitor is looking at.
    const turn = planet.built.object.rotation.y;
    let cancelled = false;
    this.#open = { close: () => (cancelled = true) };
    let studio: PlanetStudio;
    try {
      studio = await planet.studio();
    } catch {
      this.#open = null;
      this.#host.say(w.failed);
      return;
    }
    if (cancelled) {
      this.#open = null;
      studio.close();
      return;
    }
    this.#show(studio, recipe, turn);
  }

  #show(studio: PlanetStudio, recipe: PlanetRecipe, turn: number): void {
    const w = this.#host.words();
    const lang = this.#host.lang();
    const view = { zoom: 1, turn, tilt: 0, lift: 0 };
    const canvas = el('canvas', { class: 'shot', role: 'img', 'aria-label': w.preview });
    const ctx = canvas.getContext('2d')!;
    const status = el('p', { class: 'sstatus', role: 'status', 'aria-live': 'polite' });
    const dpr = globalThis.devicePixelRatio || 1;
    const screenSize = [Math.round(screen.width * dpr), Math.round(screen.height * dpr)] as const;
    const size = () => sizeFor(this.#mode, this.#shape[this.#mode], studio.maxSize, screenSize);
    const shot = (): Shot => ({
      ...view,
      backdrop: { kind: this.#backdrop, ...(this.#backdrop === 'plain' ? { color: this.#color } : {}) },
    });

    // --- the preview -------------------------------------------------------------------------
    let playing = this.#mode === 'video' && !reducedMotion();
    let making: AbortController | null = null;
    let frame = 0;
    let last = 0;
    /** Nothing has been drawn yet. */
    let empty = true;
    let longest = PREVIEW;
    /** How far the preview's turn has come (it is not part of the shot). */
    let gone = 0;
    /** Seconds of the show played, −1 when it is not running. */
    let shown = -1;
    const isShow = () => this.#mode === 'video' && this.#scene === 'show';
    const stopShow = () => {
      if (shown >= 0) studio.show(false);
      shown = -1;
    };
    /** Gives the canvas the chosen shape. That empties it, so only right before a new picture. */
    const resize = () => {
      const [a, b] = size();
      // Never back up while the window is open: the picture would jump between the two.
      if (studio.slow) longest = PREVIEW_SLOW;
      const k = Math.min(1, longest / Math.max(a, b));
      const [width, height] = [Math.round(a * k), Math.round(b * k)];
      if (canvas.width === width && canvas.height === height) return;
      canvas.width = width;
      canvas.height = height;
      canvas.style.aspectRatio = `${a} / ${b}`;
      canvas.style.setProperty('--ratio', String(a / b));
    };
    const tick = (now: number) => {
      frame = 0;
      if (studio.closed) {
        finish();
        return;
      }
      if (making) return;
      // While earlier pictures are still being drawn this one waits, and then shows all that changed
      // since. A single change may stand in line behind one other picture, and the first picture never
      // waits, so the window does not open empty.
      if (!empty && (playing ? studio.busy : studio.pending > 1)) {
        paint();
        return;
      }
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = playing ? now : 0;
      if (playing) {
        if (isShow()) {
          if (shown < 0 || shown > studio.showSeconds + 1) {
            studio.show(true);
            shown = 0;
          }
          shown += dt;
          gone += dt * ((Math.PI * 2) / 60);
        } else gone += (dt * Math.PI * 2) / (this.#mode === 'video' ? this.#seconds : 60);
        studio.step(dt);
      }
      const s = shot();
      // A photo is taken as the preview stands, so there its turn is the picture's turn.
      if (this.#mode === 'photo' && gone) {
        view.turn += gone;
        gone = 0;
        range.turn.sync();
      }
      resize();
      studio.draw(ctx, { ...s, turn: view.turn + gone });
      empty = false;
      if (playing) paint();
    };
    const paint = () => {
      frame ||= requestAnimationFrame(tick);
    };
    const play = toolButton('play', w.play, { 'aria-pressed': 'false' });
    const setPlaying = (on: boolean) => {
      playing = on;
      last = 0;
      if (!on) stopShow();
      play.setAttribute('aria-pressed', String(on));
      paint();
    };
    play.addEventListener('click', () => setPlaying(!playing));

    // --- controls ----------------------------------------------------------------------------
    const chips = <T extends string>(
      name: string,
      legend: string,
      list: readonly (readonly [T, string, string?])[],
      now: T,
      pick: (v: T) => void,
    ) =>
      el(
        'fieldset',
        { class: 'chips', 'data-pick': name },
        el('legend', {}, legend),
        ...list.map(([value, label, small]) => {
          const input = el('input', { type: 'radio', name: `studio-${name}`, value });
          input.checked = value === now;
          input.addEventListener('change', () => pick(value));
          return el('label', {}, input, el('span', {}, label, ...(small ? [el('small', {}, small)] : [])));
        }),
      );
    const slider = (
      key: keyof typeof view,
      label: string,
      min: number,
      max: number,
      step: number,
      unit: number,
      suffix: string,
    ) => {
      const id = `studio-${key}`;
      const input = el('input', {
        type: 'range',
        id,
        min: String(min),
        max: String(max),
        step: String(step),
        part: 'field',
      });
      // Not an <output>: that is read aloud at every change, and a playing planet turns all the time.
      const out = el('span', { class: 'told', 'aria-hidden': 'true' });
      const sync = () => {
        let v = view[key] / unit;
        if (key === 'turn') v = ((v % 360) + 360) % 360;
        input.value = String(v);
        const told = `${Math.round(Number(input.value) * (step < 1 ? 100 : 1))}${suffix}`;
        out.textContent = told;
        input.setAttribute('aria-valuetext', told);
      };
      input.addEventListener('input', () => {
        view[key] = Number(input.value) * unit;
        gone = 0;
        sync();
        paint();
      });
      sync();
      return { row: el('div', { class: 'field' }, el('label', { for: id }, label), input, out), sync };
    };
    const range = {
      zoom: slider('zoom', w.zoom, 0.5, 2.5, 0.05, 1, '%'),
      turn: slider('turn', w.turn, 0, 360, 1, DEG, '°'),
      tilt: slider('tilt', w.tilt, -40, 65, 1, DEG, '°'),
      lift: slider('lift', w.height, -35, 35, 1, 0.01, '%'),
    };
    const syncAll = () => Object.values(range).forEach((x) => x.sync());
    const reset = toolButton('undo', w.reset);
    reset.addEventListener('click', () => {
      Object.assign(view, { zoom: 1, turn: 0, tilt: 0, lift: 0 });
      gone = 0;
      syncAll();
      paint();
    });

    const color = el('input', { type: 'color', id: 'studio-color', part: 'field' });
    color.value = this.#color;
    color.addEventListener('input', () => {
      this.#color = color.value as Hex;
      paint();
    });
    const colorRow = el('div', { class: 'field' }, el('label', { for: 'studio-color' }, w.color), color);

    const options = el('div', { class: 'options' });
    const save = toolButton('download', w.savePhoto, { class: 'primary', 'data-act': 'save' });
    const cancel = toolButton('stop', w.cancel, { 'data-act': 'cancel', hidden: '' });
    const bar = el('progress', { max: '1', value: '0', hidden: '', 'aria-label': w.saveVideo });
    /** Null until the browser has answered. */
    let filming: boolean | null = null;
    const syncSave = () => {
      const video = this.#mode === 'video';
      save.querySelector('.lbl')!.textContent = video ? w.saveVideo : w.savePhoto;
      save.disabled = making !== null || (video && filming !== true);
      if (video && filming === false) status.textContent = w.noVideo;
    };
    const drawOptions = () => {
      const mode = this.#mode;
      const shapes = Object.keys(SHAPES[mode]) as Shape[];
      const backdrops = BACKDROPS.filter((b) => mode === 'photo' || b !== 'none');
      if (!backdrops.includes(this.#backdrop)) this.#backdrop = 'stars';
      const scenes: FilmScene[] = studio.showSeconds ? ['spin', 'show'] : ['spin'];
      if (!scenes.includes(this.#scene)) this.#scene = 'spin';
      const seconds = el('select', { id: 'studio-seconds', part: 'field' });
      if (this.#scene === 'show') {
        seconds.append(el('option', {}, w.showLong(Math.ceil(studio.showSeconds))));
        seconds.disabled = true;
      } else {
        for (const n of SECONDS) seconds.append(el('option', { value: String(n) }, w.secondsOf(n)));
        seconds.value = String(this.#seconds);
      }
      seconds.addEventListener('change', () => (this.#seconds = Number(seconds.value)));
      colorRow.hidden = this.#backdrop !== 'plain';
      options.replaceChildren(
        chips(
          'shape',
          w.shape,
          shapes.map(
            (s) => [s, w.shapes[s], sizeFor(mode, s, studio.maxSize, screenSize).join(' × ')] as const,
          ),
          this.#shape[mode],
          (s) => {
            this.#shape[mode] = s;
            paint();
          },
        ),
        ...(mode === 'video'
          ? [
              chips(
                'scene',
                w.scene,
                scenes.map((s) => [s, w.scenes[s]] as const),
                this.#scene,
                (s) => {
                  this.#scene = s;
                  stopShow();
                  gone = 0;
                  drawOptions();
                  options.querySelector<HTMLElement>(`[name=studio-scene][value=${s}]`)?.focus();
                  paint();
                },
              ),
              el('div', { class: 'field wide' }, el('label', { for: 'studio-seconds' }, w.seconds), seconds),
            ]
          : []),
        chips(
          'backdrop',
          w.backdrop,
          backdrops.map((b) => [b, w.backdrops[b]] as const),
          this.#backdrop,
          (b) => {
            this.#backdrop = b;
            colorRow.hidden = b !== 'plain';
            paint();
          },
        ),
        colorRow,
      );
    };
    const modes = chips(
      'mode',
      w.mode,
      [
        ['photo', w.photo],
        ['video', w.video],
      ] as const,
      this.#mode,
      (m) => {
        this.#mode = m;
        stopShow();
        view.turn += gone;
        gone = 0;
        syncAll();
        const calm = m === 'video' && reducedMotion();
        status.textContent = calm ? w.calm : '';
        drawOptions();
        setPlaying(m === 'video' && !calm);
        syncSave();
      },
    );

    // --- saving ------------------------------------------------------------------------------
    const controls = el(
      'div',
      { class: 'controls' },
      modes,
      options,
      range.zoom.row,
      range.turn.row,
      range.tilt.row,
      range.lift.row,
      el('div', { class: 'row' }, play, reset),
    );
    const busy = (on: boolean) => {
      controls.toggleAttribute('inert', on);
      controls.setAttribute('aria-busy', String(on));
    };
    const saved = (bytes: Uint8Array, extension: string, type: string) => {
      const name = `${planetSlug(recipe.name)}-${this.#shape[this.#mode]}.${extension}`;
      downloadBytes(bytes, name, type);
      const told = w.saved(name, fileSize(bytes.length, lang));
      status.textContent = told;
      this.#host.say(told);
    };
    const run = async () => {
      if (making) return;
      const stop = (making = new AbortController());
      const [width, height] = size();
      const video = this.#mode === 'video';
      busy(true);
      syncSave();
      try {
        if (video) {
          stopShow();
          bar.value = 0;
          bar.hidden = cancel.hidden = false;
          save.hidden = true;
          cancel.focus();
          let told = -1;
          const film = await studio.film({
            shot: shot(),
            width,
            height,
            scene: this.#scene,
            seconds: this.#seconds,
            signal: stop.signal,
            onProgress(done) {
              bar.value = done;
              // The bar moves with every picture; a screen reader hears every tenth part.
              const tenth = Math.floor(done * 10) * 10;
              if (tenth !== told) status.textContent = done < 1 ? w.making((told = tenth)) : w.finishing;
            },
          });
          saved(film.bytes, film.extension, film.type);
        } else saved(await studio.photo(shot(), width, height), 'png', 'image/png');
      } catch (err) {
        if (studio.closed) return;
        status.textContent = stop.signal.aborted
          ? w.cancelled
          : err instanceof NoVideoError
            ? w.noVideo
            : w.failed;
      } finally {
        making = null;
        busy(false);
        const back = video && (dialog.getRootNode() as ShadowRoot).activeElement === cancel;
        bar.hidden = cancel.hidden = true;
        save.hidden = false;
        syncSave();
        if (back) save.focus();
        last = 0;
        if (!studio.closed) paint();
      }
    };
    save.addEventListener('click', () => void run());
    cancel.addEventListener('click', () => making?.abort());

    // --- turning by hand ---------------------------------------------------------------------
    let drag: { id: number; x: number; y: number; turn: number; tilt: number } | null = null;
    canvas.addEventListener('pointerdown', (e) => {
      if (drag || making) return;
      canvas.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, turn: view.turn, tilt: view.tilt };
    });
    canvas.addEventListener('pointermove', (e) => {
      if (drag?.id !== e.pointerId) return;
      const across = Math.max(80, canvas.clientWidth);
      view.turn = drag.turn + ((e.clientX - drag.x) / across) * Math.PI * 1.5;
      view.tilt = Math.max(
        -40 * DEG,
        Math.min(65 * DEG, drag.tilt + ((e.clientY - drag.y) / across) * Math.PI),
      );
      syncAll();
      paint();
    });
    const drop = (e: PointerEvent) => {
      if (drag?.id === e.pointerId) drag = null;
    };
    canvas.addEventListener('pointerup', drop);
    canvas.addEventListener('pointercancel', drop);

    // --- the window --------------------------------------------------------------------------
    const shut = toolButton('close', w.close);
    const dialog = el(
      'dialog',
      { class: 'studio', 'aria-label': w.title, part: 'dialog' },
      el('div', { class: 'head' }, el('strong', {}, w.title), shut),
      el(
        'div',
        { class: 'body' },
        el('div', { class: 'view' }, canvas, el('p', { class: 'note' }, w.previewHint)),
        el('div', { class: 'side' }, controls, el('div', { class: 'save' }, save, cancel, bar, status)),
      ),
    );
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      this.#open = null;
      making?.abort();
      if (frame) cancelAnimationFrame(frame);
      studio.close();
      if (dialog.open) dialog.close();
      dialog.remove();
    };
    this.#open = { close: finish };
    // Not left to the dialog's own `close` event: that comes a moment after the window has gone, and
    // until then the planet would be nobody's.
    shut.addEventListener('click', finish);
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      finish();
    });
    dialog.addEventListener('close', finish);
    this.#host.place().append(dialog);
    drawOptions();
    resize();
    dialog.showModal();
    setPlaying(playing);
    if (this.#mode === 'video' && reducedMotion()) status.textContent = w.calm;
    syncSave();
    void canFilm().then((ok) => {
      filming = ok;
      syncSave();
    });
  }
}
