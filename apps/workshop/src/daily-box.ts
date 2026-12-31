/**
 * "Planet of the day" (0.4): a planet that comes from a date, the same one for everybody. Today's
 * in one press, any earlier day by its date (a birthday), and the days around it one by one.
 */
import type { PlanetRecipe } from '@planedaro/kit/core';
import { dailyPlanet, dayKey, isDay, shiftDay } from '@planedaro/kit/mixer';
import { el, toolButton } from './dom';
import type { ToolText } from './text-tools';

/** What the box needs from the workshop. */
export interface DailyHost {
  words(): ToolText;
  /** Shows a planet as one undo step and says `message`. */
  open(recipe: PlanetRecipe, message: string): void;
}

/** The first day offered: a date box types a year digit by digit, "0002" is not a wish. */
const FIRST = '1900-01-01';
/** A pause this long (ms) means the date is typed. */
const TYPING = 700;

/** The box on the Mix tab. */
export function dailyBox(host: DailyHost, now: () => Date = () => new Date()): HTMLElement {
  const w = host.words();
  const today = () => dayKey(now());
  const input = el('input', { type: 'date', id: 'day', part: 'field', min: FIRST, max: today() });
  input.value = today();
  const before = toolButton('before', w.dayBefore, { 'data-day': '-1' }, true);
  const after = toolButton('after', w.dayAfter, { 'data-day': '1' }, true);
  const sync = () => {
    // The page may have been open since yesterday.
    input.max = today();
    before.disabled = !isDay(input.value) || input.value <= FIRST;
    after.disabled = !isDay(input.value) || input.value >= input.max;
  };
  const open = (day: string) => {
    if (!isDay(day) || day < FIRST || day > today()) return;
    input.value = day;
    sync();
    const r = dailyPlanet(day);
    host.open(r, day === today() ? w.dayToday(r.name) : w.dayOf(w.dayLong(day), r.name));
  };
  const go = toolButton('day', w.dayOpen, { class: 'primary', 'data-day': '0' });
  go.addEventListener('click', () => open(today()));
  before.addEventListener('click', () => open(shiftDay(input.value, -1)));
  after.addEventListener('click', () => open(shiftDay(input.value, 1)));
  // Typing a date passes through other valid ones: wait for a pause, or for Enter.
  let timer: ReturnType<typeof setTimeout> | undefined;
  input.addEventListener('change', () => {
    sync();
    clearTimeout(timer);
    timer = setTimeout(() => open(input.value), TYPING);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    clearTimeout(timer);
    open(input.value);
  });
  sync();
  return el(
    'div',
    { class: 'box daily' },
    el('h3', {}, w.daily),
    el('p', { class: 'note first' }, w.dailyHint),
    el(
      'div',
      { class: 'row' },
      go,
      el('span', { class: 'days' }, before, el('label', { class: 'sr', for: 'day' }, w.day), input, after),
    ),
  );
}
