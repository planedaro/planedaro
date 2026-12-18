import { describe, expect, it } from 'vitest';
import { GROUP_MS, HISTORY_MAX, History } from '../src/history';

describe('History', () => {
  it('undoes and redoes in order', () => {
    const h = new History<string>();
    expect(h.canUndo).toBe(false);
    h.record('a', 'b');
    h.record('b', 'c');
    expect(h.undo('c')).toBe('b');
    expect(h.undo('b')).toBe('a');
    expect(h.undo('a')).toBeNull();
    expect(h.redo('a')).toBe('b');
    expect(h.redo('b')).toBe('c');
    expect(h.redo('c')).toBeNull();
  });

  it('leaves out a step that changed nothing', () => {
    const h = new History<{ k: string }>({ same: (a, b) => a.k === b.k });
    expect(h.record({ k: 'a' }, { k: 'a' })).toBe(false);
    expect(h.canUndo).toBe(false);
  });

  it('a new step drops what could be redone', () => {
    const h = new History<string>();
    h.record('a', 'b');
    h.undo('b');
    expect(h.canRedo).toBe(true);
    h.record('a', 'x');
    expect(h.canRedo).toBe(false);
    expect(h.undo('x')).toBe('a');
  });

  it(`keeps at most ${HISTORY_MAX} steps, dropping the oldest`, () => {
    const h = new History<number>();
    for (let i = 0; i < HISTORY_MAX + 20; i++) h.record(i, i + 1);
    expect(h.size).toBe(HISTORY_MAX);
    let last: number | null = HISTORY_MAX + 20;
    let first = -1;
    while (last !== null) {
      first = last;
      last = h.undo(last);
    }
    expect(first).toBe(20);
  });

  it('joins steps of one control made close together, not further apart', () => {
    const h = new History<string>();
    h.record('a', 'ab', 'name', 0);
    h.record('ab', 'abc', 'name', 400);
    h.record('abc', 'abcd', 'name', 800);
    expect(h.size).toBe(1);
    h.record('abcd', 'abcde', 'name', 800 + GROUP_MS + 1);
    expect(h.size).toBe(2);
    expect(h.undo('abcde')).toBe('abcd');
    expect(h.undo('abcd')).toBe('a');
  });

  it('does not join steps of different controls, or across an undo', () => {
    const h = new History<string>();
    h.record('a', 'b', 'tempo', 0);
    h.record('b', 'c', 'rings', 10);
    expect(h.size).toBe(2);
    h.undo('c');
    h.record('b', 'd', 'rings', 20);
    expect(h.size).toBe(2);
    h.record('d', 'e', null, 30);
    h.record('e', 'f', null, 40);
    expect(h.size).toBe(4);
  });
});
