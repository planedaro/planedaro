/**
 * The workshop's look. Everything sits in the element's shadow root, so a site's own CSS never
 * leaks in; a site changes the look only through these custom properties (set them on
 * `planedaro-workshop` or any parent):
 *
 *   --planedaro-font     text font            --planedaro-ink      text colour
 *   --planedaro-bg       background           --planedaro-muted    quiet text
 *   --planedaro-panel    card background      --planedaro-accent   buttons, focus ring
 *   --planedaro-line     borders              --planedaro-on-accent text on the accent
 *   --planedaro-stage    planet background    --planedaro-radius   corner radius
 */
export const css = `
:host {
  --f: var(--planedaro-font, system-ui, -apple-system, 'Segoe UI', sans-serif);
  --bg: var(--planedaro-bg, #0b0d14);
  --panel: var(--planedaro-panel, #141a2b);
  --ink: var(--planedaro-ink, #ece6d8);
  --muted: var(--planedaro-muted, #a6aec2);
  --accent: var(--planedaro-accent, #ffd27a);
  --on-accent: var(--planedaro-on-accent, #1a1408);
  --line: var(--planedaro-line, #2c3552);
  --stage: var(--planedaro-stage, #10152a);
  --r: var(--planedaro-radius, 12px);
  display: block;
  container-type: inline-size;
  color: var(--ink);
  background: var(--bg);
  font: 15px/1.45 var(--f);
  border-radius: var(--r);
}
:host([hidden]) { display: none; }
* { box-sizing: border-box; }
.wrap { padding: 14px; display: grid; gap: 14px; }
h2[hidden] { display: none; }
h2 { margin: 0; font-size: 1.25em; font-weight: 600; letter-spacing: 0.01em; }
.main { display: grid; gap: 14px; grid-template-columns: 1fr; }
@container (min-width: 780px) {
  .main { grid-template-columns: minmax(0, 1.25fr) minmax(320px, 1fr); align-items: start; }
  .stage { position: sticky; top: 10px; }
}
.stage { display: grid; gap: 8px; }
planedaro-planet {
  display: block; width: 100%; height: auto; aspect-ratio: 1; max-height: 78vh;
  background: var(--stage); border-radius: var(--r);
}
.bar, .row, .actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.hint { margin: 0; color: var(--muted); font-size: 0.85em; }
.panel { display: grid; gap: 10px; }
.box { background: var(--panel); border: 1px solid var(--line); border-radius: var(--r); padding: 10px 12px; }
.cards { display: grid; gap: 6px; }
.card { display: grid; grid-template-columns: 8.5em minmax(0, 1fr) auto auto; gap: 6px; align-items: center; }
.card > label, .field > label { color: var(--muted); font-size: 0.9em; }
.card.name { grid-template-columns: 8.5em minmax(0, 1fr); }
@container (max-width: 520px) { .card.name { grid-template-columns: minmax(0, 1fr); } }
.colors { display: flex; gap: 6px; align-items: center; min-width: 0; }
select, input[type=text], input:not([type]) {
  width: 100%; min-width: 0; min-height: 36px; font: inherit; color: var(--ink); background: var(--bg);
  border: 1px solid var(--line); border-radius: 8px; padding: 4px 8px;
}
input[type=color] { width: 44px; height: 36px; padding: 2px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); }
input[type=range] { width: 100%; accent-color: var(--accent); min-height: 36px; }
button, .file {
  font: inherit; color: var(--ink); background: transparent; border: 1px solid var(--line);
  border-radius: 8px; min-height: 36px; min-width: 36px; padding: 4px 10px; cursor: pointer;
}
button:hover, .file:hover { border-color: var(--accent); }
button.icon { padding: 0; width: 36px; font-size: 1.05em; line-height: 1; display: inline-grid; place-items: center; }
button.icon svg { display: block; pointer-events: none; }
.i-lock .shut, button[aria-pressed=true] .i-lock .open { display: none; }
button[aria-pressed=true] .i-lock .shut { display: inline; }
button[aria-pressed=true] { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
button.primary { background: var(--accent); color: var(--on-accent); border-color: var(--accent); font-weight: 600; padding: 6px 18px; }
button:disabled { opacity: 0.45; cursor: not-allowed; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.field { display: grid; grid-template-columns: 8.5em minmax(0, 1fr) 2.2em; gap: 6px; align-items: center; }
@container (max-width: 520px) {
  .card { grid-template-columns: minmax(0, 1fr) auto auto; }
  .card > label { grid-column: 1 / -1; margin-bottom: -2px; }
  .card > :nth-child(2) { grid-column: 1; }
  .field { grid-template-columns: 5.5em minmax(0, 1fr) 2.2em; }
}
.field output { text-align: right; color: var(--muted); font-variant-numeric: tabular-nums; }
.seed { color: var(--muted); font-size: 0.85em; font-variant-numeric: tabular-nums; }
details > summary { cursor: pointer; font-weight: 600; min-height: 32px; display: flex; align-items: center; }
details[open] > summary { margin-bottom: 8px; }
.list { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
.list li { display: flex; gap: 6px; align-items: center; }
.list li span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.downloads { display: grid; grid-template-columns: repeat(auto-fill, minmax(11em, 1fr)); gap: 6px; }
.note { margin: 6px 0 0; color: var(--muted); font-size: 0.85em; }
.notes { margin: 0; padding-left: 1.2em; color: var(--muted); font-size: 0.9em; }
.status, .gstatus { margin: 0; min-height: 1.45em; color: var(--muted); }
.file input { position: absolute; width: 1px; height: 1px; opacity: 0; }
.file { position: relative; display: inline-flex; align-items: center; }
.file:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
dialog { width: min(96vw, 1100px); height: min(88vh, 800px); padding: 0; border: 1px solid var(--line);
  border-radius: var(--r); background: var(--bg); color: var(--ink); }
dialog::backdrop { background: #000a; }
dialog[open] { display: flex; flex-direction: column; }
dialog .head { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; gap: 8px; }
dialog .tools { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 12px 6px; }
@container (max-width: 520px) {
  dialog .tools { display: grid; grid-template-columns: 1fr 1fr; }
  dialog .tools button { font-size: 0.85em; padding-inline: 6px; }
  dialog .tools button:last-child { grid-column: 1 / -1; }
}
dialog .gstatus { padding: 0 12px 6px; font-size: 0.9em; }
dialog planedaro-galaxy { display: block; width: 100%; flex: 1; min-height: 0; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
`;
