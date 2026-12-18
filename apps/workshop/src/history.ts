/**
 * Undo and redo for the workshop. Kept apart from the element so it can be tested in Node
 * (test/history.test.ts).
 *
 * The history holds whole snapshots of what was on show before each step, not the steps
 * themselves: undoing a mix, a card, a colour or an opened planet is then the same thing (put
 * the old snapshot back). K12b's editor will push its edits into the same history, so one undo
 * button walks back through cards and hand-placed objects in the order they were made.
 */

/** Undo steps kept, as many as the kit's editor keeps. */
export const HISTORY_MAX = 100;

/** Changes of one control within this many milliseconds count as one step (a slider drag, typing a name). */
export const GROUP_MS = 1000;

export interface HistoryOptions<T> {
  /** Steps kept; the oldest go first. Default {@link HISTORY_MAX}. */
  max?: number;
  /** Two snapshots that show the same planet: a step between them is not recorded. */
  same?: (a: T, b: T) => boolean;
}

/** Undo and redo over snapshots of type `T`. */
export class History<T> {
  #past: T[] = [];
  #future: T[] = [];
  #max: number;
  #same: (a: T, b: T) => boolean;
  #group: string | null = null;
  #groupAt = -Infinity;

  constructor(options: HistoryOptions<T> = {}) {
    this.#max = Math.max(1, Math.floor(options.max ?? HISTORY_MAX));
    this.#same = options.same ?? ((a, b) => a === b);
  }

  get canUndo(): boolean {
    return this.#past.length > 0;
  }

  get canRedo(): boolean {
    return this.#future.length > 0;
  }

  /** Steps that can be undone now. */
  get size(): number {
    return this.#past.length;
  }

  /**
   * Records a step: `before` is what was on show, `after` what is on show now. A step that
   * changed nothing is left out. With `group`, further steps of the same group within
   * {@link GROUP_MS} join this one (only the first `before` is kept). A new step drops the
   * steps that could be redone.
   */
  record(before: T, after: T, group: string | null = null, now = Date.now()): boolean {
    if (this.#same(before, after)) return false;
    const joins = group !== null && group === this.#group && now - this.#groupAt <= GROUP_MS;
    this.#group = group;
    this.#groupAt = now;
    this.#future = [];
    if (joins && this.#past.length) return true;
    this.#past.push(before);
    if (this.#past.length > this.#max) this.#past.splice(0, this.#past.length - this.#max);
    return true;
  }

  /** The snapshot to show instead of `current`, or null when there is nothing to undo. */
  undo(current: T): T | null {
    const prev = this.#past.pop();
    if (prev === undefined) return null;
    this.#future.push(current);
    this.#group = null;
    return prev;
  }

  /** The snapshot to show instead of `current`, or null when there is nothing to redo. */
  redo(current: T): T | null {
    const next = this.#future.pop();
    if (next === undefined) return null;
    this.#past.push(current);
    this.#group = null;
    return next;
  }

  /** Forgets every step. */
  clear(): void {
    this.#past = [];
    this.#future = [];
    this.#group = null;
  }
}
