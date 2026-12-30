/**
 * The workshop's line icons, drawn by hand for Planedaro (no icon library). They are drawn with
 * the text colour (`currentColor`), so a site's theme colours them too, and built with DOM calls
 * (no `innerHTML`). The lock shows its shackle open, and closed once its button is pressed
 * (see style.ts).
 */
type Shape = readonly [tag: string, attrs: Readonly<Record<string, string>>];
const PIP = { r: '1.1', fill: 'currentColor', stroke: 'none' } as const;
const p = (d: string, extra: Record<string, string> = {}): Shape => ['path', { d, ...extra }];

const ICONS = {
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
    p('M8 11V8a4 4 0 0 1 8 0v3', { class: 'shut' }),
    p('M8 11V8a4 4 0 0 1 7.6-1.7', { class: 'open' }),
    p('M12 15v2.5'),
  ],
  undo: [p('M9 14 4 9l5-5'), p('M4 9h10.5a5.5 5.5 0 0 1 0 11H11')],
  redo: [p('M15 14l5-5-5-5'), p('M20 9H9.5a5.5 5.5 0 0 0 0 11H13')],
  spin: [p('M20 12a8 8 0 1 1-2.34-5.66'), p('M20 4v4h-4')],
  living: [
    p('M12 21v-9'),
    p('M12 12c0-4 3-6.5 7.5-6.5 0 4.2-3 6.5-7.5 6.5z'),
    p('M12 15c0-3.2-2.4-5.2-6.2-5.2 0 3.3 2.4 5.2 6.2 5.2z'),
  ],
  poke: [
    ['circle', { cx: '12', cy: '12', r: '2.4' }],
    p('M7.4 7.4a6.5 6.5 0 0 0 0 9.2'),
    p('M16.6 7.4a6.5 6.5 0 0 1 0 9.2'),
    p('M4.6 4.6a10.4 10.4 0 0 0 0 14.8'),
    p('M19.4 4.6a10.4 10.4 0 0 1 0 14.8'),
  ],
  mix: [
    p('M3 7h3.5c2 0 3.2 1 4.3 2.6l2.4 4.8C14.3 16 15.5 17 17.5 17H21'),
    p('M3 17h3.5c1.4 0 2.4-.5 3.2-1.4'),
    p('M14.3 8.4C15.1 7.5 16.1 7 17.5 7H21'),
    p('M18 4l3 3-3 3'),
    p('M18 14l3 3-3 3'),
  ],
  planet: [
    ['circle', { cx: '12', cy: '12', r: '5.5' }],
    p('M6.6 13.6C3.4 15.4 2 17 2.6 18c1 1.7 6.4.2 12-3.1s9.5-7.4 8.5-9.1c-.6-1-2.6-.8-5.5.3'),
  ],
  link: [
    p('M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1'),
    p('M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1'),
  ],
  open: [p('M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z')],
  file: [p('M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z'), p('M14 3v5h5')],
  download: [p('M12 4v11'), p('M7 10l5 5 5-5'), p('M5 20h14')],
  share: [
    ['circle', { cx: '18', cy: '5.5', r: '2.3' }],
    ['circle', { cx: '6', cy: '12', r: '2.3' }],
    ['circle', { cx: '18', cy: '18.5', r: '2.3' }],
    p('M8 10.9l8-4.3'),
    p('M8 13.1l8 4.3'),
  ],
  shelf: [p('M3 20.5h18'), p('M5 20.5V8h3v12.5'), p('M10 20.5V5h3v15.5'), p('M15.4 20.3 17 9l3 .4-1.6 11')],
  galaxy: [
    p('M12 12c3-2.2 6.5-.4 6.5 2.8S14.4 21 10 20'),
    p('M12 12c-3 2.2-6.5.4-6.5-2.8S9.6 3 14 4'),
    ['circle', { cx: '12', cy: '12', r: '1.2', fill: 'currentColor', stroke: 'none' }],
  ],
  close: [p('M6 6l12 12'), p('M18 6 6 18')],
  // K12b: the Edit tab
  edit: [p('M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z'), p('M13.5 6.5l4 4')],
  turnLeft: [p('M4 12a8 8 0 1 0 2.34-5.66'), p('M4 4v4h4')],
  turnRight: [p('M20 12a8 8 0 1 1-2.34-5.66'), p('M20 4v4h-4')],
  smaller: [['circle', { cx: '12', cy: '12', r: '8' }], p('M8.5 12h7')],
  bigger: [['circle', { cx: '12', cy: '12', r: '8' }], p('M8.5 12h7'), p('M12 8.5v7')],
  duplicate: [
    ['rect', { x: '8', y: '8', width: '12', height: '12', rx: '2.5' }],
    p('M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2'),
  ],
  trash: [p('M4 7h16'), p('M9 7V4.5h6V7'), p('M6.5 7l1 13h9l1-13'), p('M10 11v5.5'), p('M14 11v5.5')],
  join: [
    ['circle', { cx: '5.5', cy: '17', r: '2.3' }],
    ['circle', { cx: '18.5', cy: '7', r: '2.3' }],
    p('M7.6 15.6c3-1 3.4-4.6 6.3-6.3 1-.6 1.6-.9 2.5-1.2'),
  ],
  add: [p('M12 5v14'), p('M5 12h14')],
  // K16: two planets overlapping (cross two planets from the shelf).
  cross: [
    ['circle', { cx: '9', cy: '12', r: '5.5' }],
    ['circle', { cx: '15', cy: '12', r: '5.5' }],
  ],
  // K14: a hat over a planet (the accessories).
  wear: [
    p('M7 10V6.5a1.5 1.5 0 0 1 1.5-1.5h7A1.5 1.5 0 0 1 17 6.5V10'),
    p('M4 10.5h16'),
    p('M6.5 13.5a6 6 0 0 0 11 0'),
  ],
  // K17: a face (the planet's own), and a pack that is loaded.
  face: [
    ['circle', { cx: '12', cy: '12', r: '8.5' }],
    p('M9 9.2v1.6'),
    p('M15 9.2v1.6'),
    p('M8.6 14.2a4.2 4.2 0 0 0 6.8 0'),
  ],
  check: [p('M5 12.5l4.5 4.5L19 7.5')],
  play: [p('M8 5.5v13l10.5-6.5z')],
  // K12c: a winding road between two dots, and an eraser
  road: [
    p('M5 19c3-1 4-4 7-5s5-2 6-6'),
    ['circle', { cx: '5', cy: '19', r: '1.6' }],
    ['circle', { cx: '18', cy: '8', r: '1.6' }],
  ],
  eraser: [
    p('M8.5 19.5 3.8 14.8a1.8 1.8 0 0 1 0-2.6l8.4-8.4a1.8 1.8 0 0 1 2.6 0l5 5a1.8 1.8 0 0 1 0 2.6l-8.3 8.1'),
    p('M8 9.5l6.5 6.5'),
    p('M8.5 19.5H20'),
  ],
  // 0.4: planet of the day (and the days around it), family tree, photo and video studio, stop
  day: [
    ['rect', { x: '4', y: '5.5', width: '16', height: '14.5', rx: '2.5' }],
    p('M4 10h16'),
    p('M8.5 3.5v3.5'),
    p('M15.5 3.5v3.5'),
    ['circle', { cx: '12', cy: '15', r: '2' }],
  ],
  before: [p('M14.5 6l-6 6 6 6')],
  after: [p('M9.5 6l6 6-6 6')],
  family: [
    ['circle', { cx: '6', cy: '6', r: '2.6' }],
    ['circle', { cx: '18', cy: '6', r: '2.6' }],
    ['circle', { cx: '12', cy: '18', r: '2.6' }],
    p('M7 8.4c.8 3 2.3 5 4 7'),
    p('M17 8.4c-.8 3-2.3 5-4 7'),
  ],
  camera: [
    p('M4 8.5a2 2 0 0 1 2-2h2l1.5-2.5h5L16 6.5h2a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z'),
    ['circle', { cx: '12', cy: '12.5', r: '3.5' }],
  ],
  film: [
    ['rect', { x: '3', y: '6', width: '12.5', height: '12', rx: '2.5' }],
    p('M15.5 10.5 21 7.5v9l-5.5-3'),
  ],
  stop: [['rect', { x: '6.5', y: '6.5', width: '11', height: '11', rx: '1.5' }]],
} satisfies Record<string, readonly Shape[]>;

export type IconName = keyof typeof ICONS;

const SVG_NS = 'http://www.w3.org/2000/svg';
function svgEl(tag: string, attrs: Readonly<Record<string, string>>): SVGElement {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

/** One icon, 20 px, hidden from screen readers (the button around it carries the name). */
export function icon(name: IconName): SVGElement {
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
