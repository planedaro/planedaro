/**
 * The workshop's Edit tab (K12b): the kit's touch-and-edit gestures on the planet, and a panel
 * with the selected object's tools, the list of objects, "add an object", and the poke show.
 *
 * Every edit goes through the kit's editor (`@planedaro/kit/edit`) by way of the host, so the
 * placement rules hold, and every applied edit is one step of the workshop's own undo history
 * (cards and hand edits share one undo button). The tab never changes a recipe by itself.
 *
 * K12c: the "Roads and rivers" box. With "Draw" on, a drag on the planet draws a road, trail or
 * river: the line is tidied by the kit (`tidyStroke`) and an end let go next to an object is tied
 * to it. With "Eraser" on, a drag rubs out the pieces of paths under it (one undo step per drag).
 */
import { BufferGeometry, Float32BufferAttribute, Line, LineBasicMaterial } from 'three';
import {
  EVENTS,
  LIMITS,
  MOTIONS,
  PATH_KINDS,
  ACCESSORY_PLACES,
  RING_STYLES,
  PATH_WIDTH,
  ids,
  angle,
  freshSeed,
  toVec,
  type PlanetNode,
  type PlanetRecipe,
} from '@planedaro/kit/core';
import { familiesOn, footprintOf, type EditOp, type EditResult, type Editor } from '@planedaro/kit/edit';
import type { EditPointerDetail, PlanedaroPlanet } from '@planedaro/kit/element';
import type { Locale } from '@planedaro/kit/locales';
import { HULL_RADIUS, availableFamilies, familySpec, showActions, tidyStroke } from '@planedaro/kit/mixer';
import { ACCESSORY_COLORS, createEditGestures, eventSeconds, type EditGestures } from '@planedaro/kit/planet';
import { icon, type IconName } from './icons';
import type { WorkshopText } from './text';

/** What the Edit tab needs from the workshop. */
export interface EditHost {
  text(): WorkshopText;
  locale(): Locale;
  planet(): PlanedaroPlanet | null;
  recipe(): PlanetRecipe;
  /** An editor on the recipe on show, for checks only (`canPlace`); edits go through `apply`. */
  editor(): Editor;
  /**
   * Applies an edit to the recipe on show: on success it is one undo step (or joins `group`)
   * and the planet is rebuilt. Says nothing; the tab tells the user why an edit was refused.
   */
  apply(op: EditOp, group?: string | null): EditResult;
  /** Closes an undo group (a colour picker closed, an arrow key let go). */
  endGroup(group: string): void;
  say(text: string): void;
  /** Turns on the planet's "living" button (so a motion just given can be seen). */
  living(): void;
}

/** Recipe steps the arrow keys move a selected object (about a third of a tree). */
const NUDGE = 0.004;
/** K12c: how close to an object (planet units, beyond its footprint) a drawn end is tied to it. */
const TIE_REACH = 0.014;
/** K12c: the eraser's radius (radians). */
const ERASE_RADIUS = 0.035;

type PathTool = 'draw' | 'erase' | null;

const reducedMotion = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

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

function iconButton(
  name: IconName,
  label: string,
  props: Partial<Record<string, string>> = {},
): HTMLButtonElement {
  return el(
    'button',
    { type: 'button', part: 'button', class: 'icon', 'aria-label': label, title: label, ...props },
    icon(name),
    el('span', { class: 'lbl' }, label),
  );
}

const isFormField = (t: EventTarget | undefined) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName));

/** The Edit tab: gestures on the planet plus its panel. */
export class EditTab {
  #host: EditHost;
  #gestures: EditGestures;
  #active = false;
  #snap = false;
  #panel: HTMLElement | null = null;
  #bound: PlanedaroPlanet | null = null;
  // K12c: the path tools
  #tool: PathTool = null;
  #kind: string = 'road';
  #width: number | null = null;
  /** The line being drawn: its pointer, the ground under it, the object it started on. */
  #stroke: { pointerId: number; raw: [number, number][]; from: string | null } | null = null;
  #preview: Line | null = null;

  constructor(host: EditHost) {
    this.#host = host;
    this.#gestures = createEditGestures({
      planet: () => host.planet()?.built ?? null,
      recipe: () => host.recipe(),
      canPlace: (id, at, r) => {
        const ed = host.editor();
        ed.snap = this.#snap;
        return ed.canPlace(id, at, r);
      },
      aim: (ray, x, y) => void host.planet()?.rayAt(x, y, ray),
      overlayParent: () => host.planet()?.overlay ?? null,
      apply: async (op) => this.run(op),
      // The planet element stops turning itself for a pointer the gestures take (edit-pointer).
      holdView: () => {},
      redraw: () => host.planet()?.redraw(),
      selected: () => this.sync(),
    });
  }

  /** The selected object's id, or null. */
  get selection(): string | null {
    return this.#gestures.selection;
  }

  /** Selects an object (null: lets go). */
  select(id: string | null): void {
    this.#gestures.select(id);
  }

  /** Milliseconds of each pick on the planet (for measurements). */
  get pickTimes(): readonly number[] {
    return this.#gestures.pickTimes;
  }

  /** On while the Edit tab is open: the planet hands its pointer to the gestures. */
  set active(on: boolean) {
    this.#active = on;
    if (!on) this.#setTool(null);
    const p = this.#host.planet();
    if (p) this.#bind(p);
    p?.toggleAttribute('editing', on);
    this.#gestures.enabled = on;
    this.sync();
  }

  get active(): boolean {
    return this.#active;
  }

  /** Applies an edit and tells the user why it was refused, if it was. */
  run(op: EditOp, group: string | null = null): EditResult {
    const r = this.#host.apply({ ...op }, group);
    const t = this.#host.text().edit;
    if (!r.ok) this.#host.say(t.reasons[r.reason ?? ''] ?? t.refused);
    else if (r.notes.length) this.#host.say(r.notes.map((n) => this.#note(n)).join(' '));
    if (r.ok && r.id && (op.op === 'add' || op.op === 'duplicate')) this.#gestures.select(r.id);
    else this.#dropGone();
    this.sync();
    this.#gestures.refresh();
    return r;
  }

  /** K15: seconds of the event at the start of the show (what the planet on show plays). */
  #eventLength(): number {
    return eventSeconds(this.#host.recipe().event, reducedMotion());
  }

  /** The recipe on show changed (undo, a card, an opened planet): selection and panel follow. */
  changed(): void {
    this.#dropGone();
    this.sync();
    this.#gestures.refresh();
  }

  /** The planet was rebuilt: the ring goes back on the selection. */
  rebuilt(): void {
    this.#gestures.refresh();
  }

  #dropGone(): void {
    const id = this.#gestures.selection;
    if (id && !this.#node(id)) this.#gestures.select(null);
  }

  /** The object whose slot holds `id`, or undefined. */
  #parentOf(id: string): PlanetNode | undefined {
    return this.#host.recipe().nodes.find((n) => Object.values(n.slots).some((ids) => ids.includes(id)));
  }

  #node(id: string | null): PlanetNode | undefined {
    return id ? this.#host.recipe().nodes.find((n) => n.id === id) : undefined;
  }

  #name(n: PlanetNode): string {
    const f = n.family ?? 'sketch';
    return this.#host.locale().names.families[f] ?? f;
  }

  /** Translates the editor's side-effect notes (written in English for logs). */
  #note(n: string): string {
    const t = this.#host.text().edit;
    const pipe = /^pipe (\S+) removed/.exec(n);
    if (pipe) return t.pipeRemoved(pipe[1]!);
    const more = /^(\d+) more removed with it/.exec(n);
    if (more) return t.moreRemoved(Number(more[1]));
    const over = /^path (\S+) runs over (\S+)/.exec(n);
    if (over) return t.pathOver(over[1]!, this.#label(over[2]!));
    const on = /^(\S+) stands on path (\S+)/.exec(n);
    if (on) return t.standsOnPath(this.#label(on[1]!), on[2]!);
    return n;
  }

  /** A node's name and id, for notes ("House · n3"). */
  #label(id: string): string {
    const n = this.#node(id);
    return n ? `${this.#name(n)} · ${n.id}` : id;
  }

  #bind(p: PlanedaroPlanet): void {
    if (this.#bound === p) return;
    this.#bound = p;
    p.addEventListener('edit-pointer', (e) => {
      const ev = e as CustomEvent<EditPointerDetail>;
      const d = ev.detail;
      // K12c: with a path tool on, the pointer draws or erases instead of picking.
      if (this.#tool) {
        if (this.#pathPointer(d) && d.phase === 'down') ev.preventDefault();
        return;
      }
      if (d.phase === 'down') {
        if (this.#gestures.down(d)) ev.preventDefault();
      } else if (d.phase === 'move') this.#gestures.move(d);
      else if (d.phase === 'up') void this.#gestures.up(d);
      else void this.#gestures.cancel(d);
    });
    // Before the planet's own keys (arrows turn it): the edit keys win while the tab is open.
    p.addEventListener('keydown', (e) => this.key(e), { capture: true });
    p.addEventListener('keyup', (e) => {
      const id = this.#gestures.selection;
      if (id && e.key.startsWith('Arrow')) this.#host.endGroup(`nudge:${id}`);
    });
  }

  /** The edit keys (see `edit.keys`); arrows only when the planet itself has the focus. */
  key(e: KeyboardEvent): void {
    if (!this.#active || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.composedPath()[0];
    if (isFormField(target)) return;
    const id = this.#gestures.selection;
    const n = this.#node(id);
    let op: EditOp | null = null;
    let group: string | null = null;
    if (e.key === 'Escape' && this.#tool) {
      this.#setTool(null);
      this.#host.say('');
      e.preventDefault();
      return;
    }
    if (e.key === 'Escape') {
      if (!id) return;
      if (this.#gestures.linking) this.#gestures.link(null);
      else this.#gestures.select(null);
      this.#host.say('');
      e.preventDefault();
      return;
    }
    if (!id || !n) return;
    if (e.key === 'Delete' || e.key === 'Backspace') op = { op: 'remove', id };
    else if (e.key === 'r' || e.key === 'R')
      op = { op: 'rotate', id, rot: n.rot + (e.shiftKey ? -1 : 1) / 24 };
    else if (e.key === '+' || e.key === '=') op = { op: 'scale', id, scale: n.scale + 0.1 };
    else if (e.key === '-') op = { op: 'scale', id, scale: n.scale - 0.1 };
    else if (e.key === 'd' || e.key === 'D') op = { op: 'duplicate', id };
    else if (e.key.startsWith('Arrow') && n.at && target === this.#host.planet()) {
      const [lon, lat] = n.at;
      const step =
        e.key === 'ArrowLeft'
          ? [-NUDGE, 0]
          : e.key === 'ArrowRight'
            ? [NUDGE, 0]
            : e.key === 'ArrowUp'
              ? [0, NUDGE]
              : e.key === 'ArrowDown'
                ? [0, -NUDGE]
                : null;
      if (!step) return;
      op = { op: 'move', id, at: [(lon + step[0]! + 1) % 1, Math.min(1, Math.max(0, lat + step[1]!))] };
      group = `nudge:${id}`;
    }
    if (!op) return;
    e.preventDefault();
    this.run(op, group);
  }

  // --- the panel ---------------------------------------------------------------------------------

  /** Builds the tab's panel (again after a language switch). */
  panel(): HTMLElement[] {
    const t = this.#host.text().edit;
    const loc = this.#host.locale();

    const name = el('p', { class: 'sel', 'data-sel': '' }, t.none);
    const objects = el('select', { id: 'ed-objects', part: 'field', 'aria-label': t.objects });
    objects.addEventListener('change', () => this.#gestures.select(objects.value || null));

    const act = (
      iconName: IconName,
      label: string,
      make: (id: string, n: PlanetNode) => EditOp,
      key: string,
    ) => {
      const b = iconButton(iconName, label, { 'data-needs': '', 'data-act': key });
      b.addEventListener('click', () => {
        const id = this.#gestures.selection;
        const n = this.#node(id);
        if (id && n) this.run(make(id, n));
      });
      return b;
    };
    const tools = el(
      'div',
      { class: 'row tools', role: 'group', 'aria-label': t.objects },
      act('dice', t.reroll, (id) => ({ op: 'reroll', id, seed: freshSeed() }), 'reroll'),
      act('turnLeft', t.turnLeft, (id, n) => ({ op: 'rotate', id, rot: n.rot - 1 / 24 }), 'left'),
      act('turnRight', t.turnRight, (id, n) => ({ op: 'rotate', id, rot: n.rot + 1 / 24 }), 'right'),
      act('smaller', t.smaller, (id, n) => ({ op: 'scale', id, scale: n.scale - 0.1 }), 'smaller'),
      act('bigger', t.bigger, (id, n) => ({ op: 'scale', id, scale: n.scale + 0.1 }), 'bigger'),
      act('duplicate', t.duplicate, (id) => ({ op: 'duplicate', id }), 'duplicate'),
      act('trash', t.remove, (id) => ({ op: 'remove', id }), 'remove'),
    );

    const joinAs = el('select', {
      id: 'ed-join-as',
      part: 'field',
      'aria-label': t.joinAs,
      'data-needs': '',
    });
    const connectors = ['pipe', ...availableFamilies().filter((f) => f !== 'pipe' && familySpec(f)?.span)];
    for (const f of connectors) joinAs.append(el('option', { value: f }, loc.names.families[f] ?? f));
    const join = el(
      'button',
      { type: 'button', part: 'button', 'data-needs': '', 'data-act': 'join' },
      icon('join'),
      el('span', { class: 'lbl' }, t.join),
    );
    join.addEventListener('click', () => {
      if (!this.#gestures.selection) return;
      this.#gestures.link(joinAs.value);
      this.#host.say(t.joinHint(loc.names.families[joinAs.value] ?? joinAs.value));
    });

    const color = el('input', { type: 'color', id: 'ed-color', part: 'field', 'data-needs': '' });
    color.addEventListener('input', () => {
      const id = this.#gestures.selection;
      if (id) this.run({ op: 'color', id, slot: 'main', color: color.value as `#${string}` }, `color:${id}`);
    });
    color.addEventListener('change', () => {
      const id = this.#gestures.selection;
      if (id) this.#host.endGroup(`color:${id}`);
    });
    const material = el('select', { id: 'ed-material', part: 'field', 'data-needs': '' });
    material.append(el('option', { value: '' }, t.materialDefault));
    for (const m of ids('bodyMaterials'))
      material.append(el('option', { value: m }, loc.names.bodyMaterials[m] ?? m));
    material.addEventListener('change', () => {
      const id = this.#gestures.selection;
      if (id) this.run({ op: 'material', id, material: material.value || null });
    });
    const motion = el('select', { id: 'ed-motion', part: 'field', 'data-needs': '' });
    motion.append(el('option', { value: '' }, t.still));
    for (const m of MOTIONS) motion.append(el('option', { value: m }, loc.names.motions[m] ?? m));
    motion.addEventListener('change', () => {
      const id = this.#gestures.selection;
      if (!id) return;
      const r = this.run({ op: 'motion', id, motion: motion.value ? [motion.value] : [] });
      if (r.ok && motion.value) {
        if (reducedMotion()) this.#host.say(t.motionReduced);
        else this.#host.living();
      }
    });
    const row = (label: string, control: HTMLElement) =>
      el('div', { class: 'card', part: 'card' }, el('label', { for: control.id }, label), control);

    const align = el('input', { type: 'checkbox', id: 'ed-align' });
    align.checked = this.#snap;
    align.addEventListener('change', () => (this.#snap = align.checked));

    const editBox = el(
      'div',
      { class: 'box edit-box' },
      el('p', { class: 'note first' }, t.hint),
      name,
      row(t.objects, objects),
      tools,
      el(
        'div',
        { class: 'on-it', hidden: '' },
        el('h4', {}, t.onIt),
        el('div', { class: 'fits', role: 'group', 'aria-label': t.onIt }),
      ),
      el('div', { class: 'row' }, el('div', { style: 'flex:1;min-width:9em' }, joinAs), join),
      el('div', { class: 'cards' }, row(t.color, color), row(t.material, material), row(t.motion, motion)),
      el('label', { class: 'check' }, align, el('span', {}, t.align)),
      el('p', { class: 'note' }, t.keys),
    );

    // add an object: every family that stands on its own (connectors come with "Join")
    const filter = el('input', {
      type: 'search',
      id: 'ed-filter',
      part: 'field',
      placeholder: t.addFilter,
      'aria-label': t.addFilter,
      autocomplete: 'off',
    });
    const families = availableFamilies()
      .filter((f) => !familySpec(f)?.span)
      .map((f) => ({ f, label: loc.names.families[f] ?? f }))
      .sort((a, b) => a.label.localeCompare(b.label, loc.code));
    const list = el('div', { class: 'families', role: 'group', 'aria-label': t.add });
    for (const { f, label } of families) {
      const b = el(
        'button',
        { type: 'button', part: 'button', 'data-family': f, title: label },
        icon('add'),
        el('span', { class: 'lbl' }, label),
      );
      b.addEventListener('click', () => this.#add(f));
      list.append(b);
    }
    const none = el('p', { class: 'note', hidden: '' }, t.addNone);
    filter.addEventListener('input', () => {
      const q = filter.value.trim().toLocaleLowerCase(loc.code);
      let shown = 0;
      for (const b of list.querySelectorAll<HTMLButtonElement>('button')) {
        const hit = !q || b.title.toLocaleLowerCase(loc.code).includes(q) || b.dataset.family!.includes(q);
        b.hidden = !hit;
        if (hit) shown++;
      }
      none.hidden = shown > 0;
    });
    const addBox = el('div', { class: 'box' }, el('h3', {}, t.add), filter, list, none);

    // the poke show
    const play = el(
      'button',
      { type: 'button', part: 'button', 'data-act': 'show-play' },
      icon('play'),
      el('span', { class: 'lbl' }, t.showPlay),
    );
    play.addEventListener('click', () => this.#host.planet()?.poke());
    const scrub = el('input', {
      type: 'range',
      id: 'ed-show-t',
      min: '0',
      max: String(LIMITS.showSeconds),
      step: '0.05',
      value: '0',
      part: 'field',
      'aria-label': t.showTime,
    });
    const at = el('output', { for: 'ed-show-t' }, '0.00');
    scrub.addEventListener('input', () => {
      at.textContent = Number(scrub.value).toFixed(2);
      const p = this.#host.planet();
      p?.built?.seek({ show: Number(scrub.value) });
      p?.redraw();
    });
    const action = el('select', {
      id: 'ed-show-do',
      part: 'field',
      'aria-label': t.showAction,
      'data-needs': '',
    });
    const addCue = el(
      'button',
      { type: 'button', part: 'button', 'data-needs': '', 'data-act': 'show-add' },
      icon('add'),
      el('span', { class: 'lbl' }, t.showAdd),
    );
    addCue.addEventListener('click', () => {
      const id = this.#gestures.selection;
      if (id && action.value)
        this.run({
          op: 'cue-add',
          // The slider runs over the whole show, the event first; a cue's time starts after it.
          cue: { t: Math.max(0, Number(scrub.value) - this.#eventLength()), node: id, do: action.value },
        });
    });
    const cues = el('ol', { class: 'list cues', 'data-cues': '' });
    // K15: the event the whole planet plays first when poked.
    const event = el('select', { id: 'ed-event', part: 'field', 'aria-label': t.event });
    event.append(el('option', { value: '' }, t.eventNone));
    for (const e of EVENTS) event.append(el('option', { value: e }, loc.names.events[e] ?? e));
    event.addEventListener('change', () => {
      const p = this.#host.planet();
      if (!this.run({ op: 'event', event: event.value || null }).ok || !event.value || !p) return;
      // Show it at once: the planet is rebuilt first, so poke it when it is ready.
      p.addEventListener('ready', () => p.poke(), { once: true });
    });
    const showBox = el(
      'div',
      { class: 'box' },
      el('h3', {}, t.show),
      el('p', { class: 'note first' }, t.showHint),
      el('div', { class: 'field' }, el('label', { for: 'ed-event' }, t.event), event),
      el('div', { class: 'row' }, play),
      el('div', { class: 'field' }, el('label', { for: 'ed-show-t' }, t.showTime), scrub, at),
      el('div', { class: 'row' }, el('div', { style: 'flex:1;min-width:9em' }, action), addCue),
      cues,
    );

    this.#panel = el(
      'div',
      { class: 'edit' },
      editBox,
      addBox,
      showBox,
      this.#pathsBox(),
      this.#wearBox(),
      this.#lightBox(),
    );
    this.sync();
    return [this.#panel];
  }

  /** Puts the selection and the recipe on the panel. */
  sync(): void {
    const panel = this.#panel;
    if (!panel) return;
    const t = this.#host.text().edit;
    const recipe = this.#host.recipe();
    const id = this.#gestures.selection;
    const n = this.#node(id);
    panel.dataset.selected = n?.id ?? '';
    const q = (sel: string) => panel.querySelector(sel)!;
    q('[data-sel]').textContent = n ? `${this.#name(n)} · ${n.id}${n.at ? '' : ` (${t.inSlot})`}` : t.none;
    for (const c of panel.querySelectorAll<HTMLButtonElement | HTMLSelectElement | HTMLInputElement>(
      '[data-needs]',
    ))
      c.disabled = !n;

    const objects = q('#ed-objects') as HTMLSelectElement;
    const listed = recipe.nodes.filter((x) => !x.link);
    objects.replaceChildren(
      el('option', { value: '' }, t.pickNone),
      ...listed.map((x) => el('option', { value: x.id }, `${this.#name(x)} · ${x.id}`)),
    );
    objects.value = n?.id ?? '';

    if (n) {
      (q('#ed-color') as HTMLInputElement).value = n.colors.main ?? recipe.palette.main;
      (q('#ed-material') as HTMLSelectElement).value = n.material ?? '';
      (q('#ed-motion') as HTMLSelectElement).value = n.motion[0] ?? '';
    }
    this.#syncOnIt(recipe, n?.id ?? '');
    this.#syncPaths(recipe);
    this.#syncWear(recipe);
    this.#syncLight(recipe);
    (q('#ed-event') as HTMLSelectElement).value = recipe.event ?? '';
    (q('#ed-show-t') as HTMLInputElement).max = String(
      LIMITS.showSeconds + eventSeconds(recipe.event, reducedMotion()),
    );
    const action = q('#ed-show-do') as HTMLSelectElement;
    action.replaceChildren(
      ...showActions(n?.family).map((a) => el('option', { value: a }, t.actions[a] ?? a)),
    );
    action.disabled = !n || action.options.length === 0;
    (q('[data-act=show-add]') as HTMLButtonElement).disabled = action.disabled;

    const name = (nodeId: string) => {
      const x = this.#node(nodeId);
      return x ? `${this.#name(x)} · ${x.id}` : nodeId;
    };
    const cues = q('[data-cues]');
    cues.replaceChildren(
      ...(recipe.show.length
        ? recipe.show.map((c, i) => {
            const time = el('input', {
              type: 'number',
              step: '0.05',
              min: '0',
              max: String(LIMITS.showSeconds),
              part: 'field',
              'aria-label': t.cueTime(i + 1),
            });
            time.value = String(c.t);
            time.addEventListener(
              'change',
              () => void this.run({ op: 'cue-move', index: i, t: Number(time.value) }),
            );
            const remove = iconButton('close', t.cueRemove(i + 1));
            remove.addEventListener('click', () => void this.run({ op: 'cue-remove', index: i }));
            return el('li', {}, time, el('span', {}, `${name(c.node)} · ${t.actions[c.do] ?? c.do}`), remove);
          })
        : [el('li', { class: 'note' }, t.showEmpty)]),
    );
  }

  // --- K14b: glow, polar lights and ring styles ---------------------------------------------------

  /** The "Light and rings" box. */
  #lightBox(): HTMLElement {
    const t = this.#host.text().edit;
    const color = el('input', { type: 'color', id: 'ed-glow-color', part: 'field' });
    color.addEventListener('change', () => void this.run({ op: 'air', tint: color.value as `#${string}` }));
    const auto = el(
      'button',
      { type: 'button', part: 'button', 'data-act': 'glow-auto' },
      icon('mix'),
      el('span', { class: 'lbl' }, t.glowAuto),
    );
    auto.addEventListener('click', () => void this.run({ op: 'air', tint: null }));
    const strength = el('input', {
      type: 'range',
      id: 'ed-glow',
      min: '0',
      max: '1',
      step: '0.05',
      part: 'field',
    });
    strength.addEventListener('change', () => void this.run({ op: 'air', glow: Number(strength.value) }));
    const aurora = el('input', {
      type: 'range',
      id: 'ed-aurora',
      min: '0',
      max: '1',
      step: '0.05',
      part: 'field',
    });
    aurora.addEventListener('change', () => void this.run({ op: 'air', aurora: Number(aurora.value) }));
    const row = (label: string, ...controls: HTMLElement[]) =>
      el('div', { class: 'card', part: 'card' }, el('label', { for: controls[0]!.id }, label), ...controls);
    return el(
      'div',
      { class: 'box', 'data-light-box': '' },
      el('h3', {}, t.light),
      el('p', { class: 'note first' }, t.lightHint),
      el(
        'div',
        { class: 'cards' },
        row(t.glowColor, color, auto),
        row(t.glowStrength, strength),
        row(t.aurora, aurora),
      ),
      el('div', { class: 'cards', 'data-rings': '' }),
    );
  }

  #syncLight(recipe: PlanetRecipe): void {
    const panel = this.#panel;
    if (!panel) return;
    const t = this.#host.text().edit;
    const names = this.#host.locale().names.ringStyles;
    const a = recipe.atmosphere;
    (panel.querySelector('#ed-glow-color') as HTMLInputElement).value = a.tint ?? recipe.palette.accent;
    (panel.querySelector('#ed-glow') as HTMLInputElement).value = String(a.glow);
    (panel.querySelector('#ed-aurora') as HTMLInputElement).value = String(a.aurora ?? 0);
    panel.querySelector('[data-rings]')?.replaceChildren(
      ...(recipe.rings.length
        ? recipe.rings.map((ring, i) => {
            const style = el('select', {
              id: `ed-ring-${i}`,
              part: 'field',
              'aria-label': t.ringStyle(i + 1),
            });
            for (const s of RING_STYLES) style.append(el('option', { value: s }, names[s] ?? s));
            style.value = ring.style;
            style.addEventListener(
              'change',
              () => void this.run({ op: 'ring', index: i, style: style.value }),
            );
            const color = el('input', { type: 'color', part: 'field', 'aria-label': t.ringColor(i + 1) });
            color.value = ring.color ?? recipe.palette.accent;
            color.addEventListener(
              'change',
              () => void this.run({ op: 'ring', index: i, color: color.value as `#${string}` }),
            );
            return el(
              'div',
              { class: 'card', part: 'card' },
              el('label', { for: style.id }, t.ringStyle(i + 1)),
              style,
              color,
            );
          })
        : [el('p', { class: 'note' }, t.noRings)]),
    );
  }

  // --- K14: accessories ---------------------------------------------------------------------------

  /** The "Accessories" box: one toggle per accessory and the list of what the planet wears. */
  #wearBox(): HTMLElement {
    const t = this.#host.text().edit;
    const names = this.#host.locale().names.accessories;
    const toggles = ids('accessories').map((k) => {
      const b = el(
        'button',
        { type: 'button', part: 'button', 'data-wear': k, 'aria-pressed': 'false' },
        icon(ACCESSORY_PLACES[k]?.includes('features') ? 'face' : 'wear'),
        el('span', { class: 'lbl' }, names[k] ?? k),
      );
      b.addEventListener('click', () => {
        const on = this.#host.recipe().accessories?.some((a) => a.kind === k) === true;
        this.run(on ? { op: 'accessory-remove', kind: k } : { op: 'accessory-add', kind: k });
      });
      return b;
    });
    return el(
      'div',
      { class: 'box', 'data-wear-box': '' },
      el('h3', {}, t.wear),
      el('p', { class: 'note first' }, t.wearHint),
      el('div', { class: 'row wear' }, ...toggles),
      el('ol', { class: 'list worn', 'data-worn': '' }),
    );
  }

  #syncWear(recipe: PlanetRecipe): void {
    const panel = this.#panel;
    if (!panel) return;
    const t = this.#host.text().edit;
    const names = this.#host.locale().names.accessories;
    const worn = recipe.accessories ?? [];
    panel.querySelectorAll<HTMLButtonElement>('[data-wear]').forEach((b) => {
      b.setAttribute('aria-pressed', String(worn.some((a) => a.kind === b.dataset.wear)));
    });
    panel.querySelector('[data-worn]')?.replaceChildren(
      ...(worn.length
        ? worn.map((a) => {
            const name = names[a.kind] ?? a.kind;
            const color = el('input', { type: 'color', part: 'field', 'aria-label': t.wearColor(name) });
            color.value = a.color ?? ACCESSORY_COLORS[a.kind] ?? '#888888';
            color.addEventListener(
              'change',
              () => void this.run({ op: 'accessory-set', kind: a.kind, color: color.value as `#${string}` }),
            );
            const tilt = el('input', {
              type: 'range',
              min: String(-LIMITS.accessoryTilt),
              max: String(LIMITS.accessoryTilt),
              step: '0.005',
              part: 'field',
              'aria-label': t.wearTilt(name),
            });
            tilt.value = String(a.tilt);
            tilt.addEventListener(
              'change',
              () => void this.run({ op: 'accessory-set', kind: a.kind, tilt: Number(tilt.value) }),
            );
            const remove = iconButton('close', t.wearRemove(name));
            remove.addEventListener('click', () => void this.run({ op: 'accessory-remove', kind: a.kind }));
            return el('li', { 'data-worn-kind': a.kind }, el('span', {}, name), color, tilt, remove);
          })
        : [el('li', { class: 'note' }, t.wearEmpty)]),
    );
  }

  // --- K12c: roads, trails and rivers --------------------------------------------------------------

  /** The "Roads and rivers" box: kind, width, Draw, Eraser and the list of paths. */
  #pathsBox(): HTMLElement {
    const t = this.#host.text().edit;
    const loc = this.#host.locale();
    const kind = el('select', { id: 'ed-path-kind', part: 'field' });
    for (const k of PATH_KINDS) kind.append(el('option', { value: k }, loc.names.pathKinds[k] ?? k));
    kind.value = this.#kind;
    const width = el('input', {
      type: 'range',
      id: 'ed-path-width',
      min: String(LIMITS.pathWidthMin),
      max: String(LIMITS.pathWidthMax),
      step: '0.001',
      part: 'field',
    });
    width.value = String(this.#width ?? PATH_WIDTH[this.#kind] ?? 0.012);
    kind.addEventListener('change', () => {
      this.#kind = kind.value;
      // A new kind starts at its own width until the slider is moved.
      this.#width = null;
      width.value = String(PATH_WIDTH[this.#kind] ?? 0.012);
    });
    width.addEventListener('input', () => (this.#width = Number(width.value)));
    const tool = (name: 'draw' | 'erase', iconName: IconName, label: string) => {
      const b = el(
        'button',
        { type: 'button', part: 'button', 'data-tool': name, 'aria-pressed': 'false' },
        icon(iconName),
        el('span', { class: 'lbl' }, label),
      );
      b.addEventListener('click', () => {
        this.#setTool(this.#tool === name ? null : name);
        this.#host.say(this.#tool === 'draw' ? t.drawing : this.#tool === 'erase' ? t.erasing : '');
      });
      return b;
    };
    const row = (label: string, control: HTMLElement) =>
      el('div', { class: 'card', part: 'card' }, el('label', { for: control.id }, label), control);
    return el(
      'div',
      { class: 'box', 'data-paths-box': '' },
      el('h3', {}, t.paths),
      el('p', { class: 'note first' }, t.pathsHint),
      el('div', { class: 'cards' }, row(t.pathKind, kind), row(t.pathWidth, width)),
      el('div', { class: 'row tools' }, tool('draw', 'road', t.draw), tool('erase', 'eraser', t.erase)),
      el('ol', { class: 'list paths', 'data-paths': '' }),
    );
  }

  /** Turns a path tool on or off (only one at a time). */
  #setTool(tool: PathTool): void {
    this.#tool = tool;
    if (!tool) this.#endStroke();
    this.#panel?.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.tool === tool));
    });
    if (tool) {
      this.#gestures.select(null);
      // The tool buttons sit low in a long panel: bring the planet back into view to draw on.
      this.#host.planet()?.scrollIntoView?.({ block: 'nearest' });
    }
  }

  /** The path tool currently on ('draw', 'erase'), or null. */
  get tool(): PathTool {
    return this.#tool;
  }

  #syncPaths(recipe: PlanetRecipe): void {
    const list = this.#panel?.querySelector('[data-paths]');
    if (!list) return;
    const t = this.#host.text().edit;
    const names = this.#host.locale().names.pathKinds;
    const paths = recipe.paths ?? [];
    list.replaceChildren(
      ...(paths.length
        ? paths.map((p) => {
            const label = `${names[p.kind] ?? p.kind} · ${p.id}`;
            const remove = iconButton('close', t.pathRemove(label));
            remove.addEventListener('click', () => void this.run({ op: 'path-remove', id: p.id }));
            const tied = p.ends && (p.ends[0] || p.ends[1]) ? ` (${t.pathTied})` : '';
            return el('li', { 'data-path': p.id }, el('span', {}, label + tied), remove);
          })
        : [el('li', { class: 'note' }, t.pathsEmpty)]),
    );
  }

  /** A pointer on the planet while a path tool is on; true when the tool took it. */
  #pathPointer(d: EditPointerDetail): boolean {
    if (d.phase === 'down') {
      if (!d.isPrimary || this.#stroke) return false;
      const at = this.#host.planet()?.groundAt(d.clientX, d.clientY) ?? null;
      if (!at) return false; // off the planet: the view turns as usual
      this.#stroke = {
        pointerId: d.pointerId,
        raw: [at],
        from: this.#gestures.objectAt(d.clientX, d.clientY),
      };
      if (this.#tool === 'erase') this.#erase(at);
      else this.#drawPreview();
      return true;
    }
    const s = this.#stroke;
    if (!s || d.pointerId !== s.pointerId) return false;
    if (d.phase === 'move') {
      const at = this.#host.planet()?.groundAt(d.clientX, d.clientY) ?? null;
      if (!at) return true;
      s.raw.push(at);
      if (this.#tool === 'erase') this.#erase(at);
      else this.#drawPreview();
      return true;
    }
    if (d.phase === 'up' && this.#tool === 'draw')
      this.#finishStroke(s.raw, s.from, this.#gestures.objectAt(d.clientX, d.clientY));
    if (this.#tool === 'erase') this.#host.endGroup('path-erase');
    this.#endStroke();
    return true;
  }

  #erase(at: [number, number]): void {
    // Rubbing over bare ground changes nothing and says nothing.
    const r = this.#host.apply({ op: 'path-erase', at, radius: ERASE_RADIUS }, 'path-erase');
    if (r.ok) {
      this.sync();
      this.#gestures.refresh();
    }
  }

  /** The object a drawn end was let go next to (the nearest whose ground it is near), or null. */
  #tieAt(at: [number, number], on: string | null): string | null {
    // An end drawn on an object itself ties to it (or to what it stands on).
    let n = on ? this.#node(on) : undefined;
    while (n && !n.at) n = n.link ? undefined : this.#parentOf(n.id);
    if (n?.at && !n.link) return n.id;
    const v = toVec(at[0], at[1]);
    let best: string | null = null;
    let bestD = Infinity;
    for (const n of this.#host.recipe().nodes) {
      if (!n.at || n.link) continue;
      const d = angle(v, toVec(n.at[0], n.at[1])) * HULL_RADIUS;
      if (d < footprintOf(n) + TIE_REACH && d < bestD) {
        bestD = d;
        best = n.id;
      }
    }
    return best;
  }

  #finishStroke(raw: [number, number][], from: string | null, to: string | null): void {
    const t = this.#host.text().edit;
    const pts = tidyStroke(raw);
    if (!pts.length) {
      this.#host.say(t.reasons['too-short'] ?? t.refused);
      return;
    }
    const a = this.#tieAt(raw[0]!, from);
    const b = this.#tieAt(raw[raw.length - 1]!, to);
    const op: EditOp = {
      op: 'path-add',
      kind: this.#kind,
      pts,
      width: this.#width ?? PATH_WIDTH[this.#kind] ?? 0.012,
      ends: a === b ? [a, null] : [a, b],
    };
    const r = this.run(op);
    if (r.ok && !r.notes.length)
      this.#host.say(t.pathAdded(this.#host.locale().names.pathKinds[this.#kind] ?? this.#kind));
  }

  /** The line under the finger while drawing (a thin line over the planet, gone when the path is laid). */
  #drawPreview(): void {
    const parent = this.#host.planet()?.overlay;
    const s = this.#stroke;
    if (!parent || !s) return;
    const lift = HULL_RADIUS + 0.008;
    const pos: number[] = [];
    for (const [lon, lat] of s.raw) {
      const v = toVec(lon, lat);
      pos.push(v[0] * lift, v[1] * lift, v[2] * lift);
    }
    if (!this.#preview) {
      this.#preview = new Line(
        new BufferGeometry(),
        new LineBasicMaterial({ color: '#7dffb0', depthTest: false, transparent: true }),
      );
      this.#preview.name = 'path-preview';
      this.#preview.renderOrder = 11;
      parent.add(this.#preview);
    }
    const g = this.#preview.geometry;
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.computeBoundingSphere();
    this.#host.planet()?.redraw();
  }

  #endStroke(): void {
    this.#stroke = null;
    if (this.#preview) {
      this.#preview.removeFromParent();
      this.#preview.geometry.dispose();
      (this.#preview.material as LineBasicMaterial).dispose();
      this.#preview = null;
      this.#host.planet()?.redraw();
    }
  }

  /** Adds an object in the middle of the view, or at the nearest free spot to it. */
  /** K13: what would fit on the selected object now, one button each; hidden when nothing would. */
  #syncOnIt(recipe: PlanetRecipe, id: string): void {
    const box = this.#panel?.querySelector<HTMLElement>('.on-it');
    const list = box?.querySelector('.fits');
    if (!box || !list) return;
    const names = this.#host.locale().names.families;
    const fits = id ? familiesOn(recipe.nodes, id) : [];
    box.hidden = fits.length === 0;
    list.replaceChildren(
      ...fits.map((f) => {
        const label = names[f] ?? f;
        const b = el(
          'button',
          { type: 'button', part: 'button', 'data-on': f, title: label },
          icon('add'),
          el('span', { class: 'lbl' }, label),
        );
        b.addEventListener('click', () => this.#put(f, id));
        return b;
      }),
    );
  }

  /** Puts a new object on `parent`, which stays selected: a table is set one thing after another. */
  #put(family: string, parent: string): void {
    const t = this.#host.text().edit;
    const r = this.#host.apply({ op: 'put', family, parent, seed: freshSeed() });
    if (!r.ok) {
      this.#host.say(t.reasons[r.reason ?? ''] ?? t.refused);
      return;
    }
    this.#host.say(t.added(this.#host.locale().names.families[family] ?? family));
    this.#gestures.refresh();
  }

  #add(family: string): void {
    const t = this.#host.text().edit;
    const p = this.#host.planet();
    const rect = p?.getBoundingClientRect();
    const at =
      (rect && this.#gestures.groundAt(rect.left + rect.width * 0.5, rect.top + rect.height * 0.45)) ??
      ([0.5, 0.5] as [number, number]);
    const seed = freshSeed();
    let r = this.#host.apply({ op: 'add', family, at, seed });
    // Try a little further out before giving up (as in the lab).
    for (let k = 1; k <= 24 && !r.ok && (r.reason === 'overlap' || r.reason === 'cell-full'); k++) {
      const ang = k * 2.399963;
      const d = 0.012 * Math.sqrt(k);
      const lat = Math.min(0.98, Math.max(0.02, at[1] + d * Math.sin(ang)));
      r = this.#host.apply({ op: 'add', family, at: [(at[0] + d * Math.cos(ang) + 1) % 1, lat], seed });
    }
    if (!r.ok) {
      this.#host.say(t.reasons[r.reason ?? ''] ?? t.refused);
      return;
    }
    this.#gestures.select(r.id!);
    this.#host.say(t.added(this.#host.locale().names.families[family] ?? family));
    this.#gestures.refresh();
  }
}
