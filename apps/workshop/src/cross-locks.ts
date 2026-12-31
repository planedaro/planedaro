/**
 * "What comes from whom" (0.4): the locks of the shelf's Cross button. Once two parents are picked,
 * each card and part of the child has a row: the first parent's, chance, or the second parent's
 * ("the style from its mother"). A row is a native radio group, so the arrow keys work in it.
 *
 * The choices last while the same two parents are picked, so one can press Cross again and again
 * and only the free rows change.
 */
import type { PlanetRecipe } from '@planedaro/kit/core';
import type { Locale } from '@planedaro/kit/locales';
import { CROSS_CARDS, CROSS_PARTS, type CrossOptions } from '@planedaro/kit/mixer';
import { el, toolButton } from './dom';
import type { WorkshopText } from './text';
import type { ToolText } from './text-tools';

type Locks = NonNullable<CrossOptions['locks']>;
type Row = keyof Locks;

/** What the locks need from the workshop. */
export interface CrossHost {
  words(): ToolText;
  text(): WorkshopText;
  locale(): Locale;
}

/** A parent's own value of a row, in words. */
export function parentValue(row: Row, r: PlanetRecipe, locale: Locale, words: ToolText): string {
  const n = locale.names;
  const name = (list: Record<string, string>, id: string) => list[id] ?? id;
  switch (row) {
    case 'topic':
      return name(n.topics, r.mix.topic);
    case 'style':
      return name(n.styles, r.mix.style);
    case 'dweller':
      return name(n.dwellers, r.mix.dweller);
    case 'action':
      return name(n.actions, r.mix.action);
    case 'mood':
      return name(n.moods, r.mix.mood);
    case 'climate':
      return name(n.climates, r.mix.climate);
    case 'secret':
      return name(n.secrets, r.mix.secret);
    case 'palette':
      return `${r.palette.main} ${r.palette.accent}`;
    case 'land':
      return `${name(n.forms, r.form?.kind ?? 'round')}, ${name(n.terrains, r.terrain?.kind ?? 'smooth')}`;
    case 'sky':
      return words.crossSky(r.rings.length, r.moons.length);
    case 'wear':
      return r.accessories?.length
        ? r.accessories.map((a) => name(n.accessories, a.kind)).join(', ')
        : words.crossNone;
    case 'event':
      return r.event ? name(n.events, r.event) : words.crossNone;
  }
}

/** Whether both parents have the same in a row, so there is nothing to choose between. */
export function sameIn(row: Row, a: PlanetRecipe, b: PlanetRecipe): boolean {
  const own = (r: PlanetRecipe): unknown => {
    switch (row) {
      case 'palette':
        return r.palette;
      case 'land':
        return [r.form, r.terrain];
      case 'sky':
        return [r.rings.length, r.moons.length];
      case 'wear':
        return r.accessories ?? [];
      case 'event':
        return r.event;
      default:
        return r.mix[row];
    }
  };
  return JSON.stringify(own(a)) === JSON.stringify(own(b));
}

/** The rows of locks under the shelf. */
export class CrossLocks {
  #host: CrossHost;
  #locks: Locks = {};
  /** The two parents the rows stand for. */
  #pair = '';
  #box: HTMLDetailsElement | null = null;
  #count: HTMLElement | null = null;

  constructor(host: CrossHost) {
    this.#host = host;
  }

  /** The locks for `crossPlanets()`. */
  get locks(): Locks {
    return { ...this.#locks };
  }

  /** The (closed, and at first hidden) box; made again with every language switch. */
  box(): HTMLElement {
    const w = this.#host.words();
    this.#pair = '';
    this.#count = el('span', { class: 'note', 'data-locks': '' });
    this.#box = el(
      'details',
      { class: 'inherit', hidden: '' },
      el('summary', {}, el('span', {}, w.crossLocks), this.#count),
      el('div', { class: 'heirs' }),
    );
    return this.#box;
  }

  /** Shows the rows for two parents (in the order they were picked), or hides them. */
  show(pair: readonly [PlanetRecipe, PlanetRecipe] | null): void {
    const box = this.#box;
    if (!box) return;
    box.hidden = !pair;
    if (!pair) {
      this.#pair = '';
      this.#locks = {};
      return;
    }
    const key = JSON.stringify(pair);
    if (key === this.#pair) return;
    // The same two parents again after a redraw keep their locks; other parents start free.
    if (this.#pair) this.#locks = {};
    this.#pair = key;
    const w = this.#host.words();
    const list = box.querySelector('.heirs')!;
    const reset = toolButton('dice', w.crossFree);
    reset.addEventListener('click', () => {
      this.#locks = {};
      for (const i of list.querySelectorAll<HTMLInputElement>('input[value=""]')) i.checked = true;
      this.#told();
    });
    list.replaceChildren(
      el('p', { class: 'note first' }, w.crossLocksHint),
      el(
        'div',
        { class: 'heirs-head', 'aria-hidden': 'true' },
        ...pair.map((r) => el('strong', {}, r.name || this.#host.text().unnamed)),
      ),
      ...[...CROSS_CARDS, ...CROSS_PARTS].map((row) => this.#row(row, pair)),
      reset,
    );
    this.#told();
  }

  #told(): void {
    if (this.#count)
      this.#count.textContent = this.#host.words().crossLocked(Object.keys(this.#locks).length);
  }

  #row(row: Row, pair: readonly [PlanetRecipe, PlanetRecipe]): HTMLElement {
    const w = this.#host.words();
    const same = sameIn(row, ...pair);
    const label = row in w.crossParts ? w.crossParts[row as keyof ToolText['crossParts']] : '';
    const title = label || this.#host.text().cards[row as 'topic'];
    const option = (side: 'a' | '' | 'b', what: Node | string, who: string) => {
      const input = el('input', { type: 'radio', name: `heir-${row}`, value: side });
      input.checked = (this.#locks[row] ?? '') === side;
      input.addEventListener('change', () => {
        if (side) this.#locks[row] = side;
        else delete this.#locks[row];
        this.#told();
      });
      return el('label', { class: side ? 'heir' : 'heir any', title: who }, input, el('span', {}, what));
    };
    const value = (side: 'a' | 'b') => {
      const r = pair[side === 'a' ? 0 : 1];
      const who = same ? w.crossBoth : r.name || this.#host.text().unnamed;
      const text = parentValue(row, r, this.#host.locale(), w);
      const from = el('span', { class: 'sr' }, `${who}: `);
      if (row !== 'palette') return option(side, el('span', {}, from, text), `${who}: ${text}`);
      const dots = [r.palette.main, r.palette.accent].map((c) => {
        const dot = el('i', { class: 'dot' });
        dot.style.background = c;
        return dot;
      });
      return option(
        side,
        el('span', { class: 'dots' }, from, ...dots, el('span', { class: 'sr' }, text)),
        who,
      );
    };
    return el(
      'fieldset',
      { 'data-row': row, class: same ? 'same' : '' },
      el('legend', {}, title),
      el(
        'div',
        { class: 'heirs-row' },
        value('a'),
        option('', w.crossChance, w.crossChance),
        ...(same ? [] : [value('b')]),
      ),
    );
  }
}
