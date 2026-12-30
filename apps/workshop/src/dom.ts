/** Small DOM helpers of the workshop's tools that live in their own files. */
import { icon, type IconName } from './icons';

/** An element with attributes and children. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Record<string, string>> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (v !== undefined) e.setAttribute(k, v);
  e.append(...children);
  return e;
}

/** A button with an icon and its words; `iconOnly` keeps the words for screen readers and the tooltip. */
export function toolButton(
  name: IconName,
  label: string,
  props: Partial<Record<string, string>> = {},
  iconOnly = false,
): HTMLButtonElement {
  return el(
    'button',
    {
      type: 'button',
      part: 'button',
      ...(iconOnly ? { class: 'icon', 'aria-label': label, title: label } : {}),
      ...props,
    },
    icon(name),
    el('span', { class: 'lbl' }, label),
  );
}
