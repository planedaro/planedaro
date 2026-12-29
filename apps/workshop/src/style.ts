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
 *   --planedaro-sheet    phone panel background
 *   --planedaro-tab      the chosen tab's mark (default: the accent)
 *   --planedaro-height   the element's height on a phone (default: the screen, at most 860 px)
 *
 * Internal names start with `--pw-`, so a site may set `--planedaro-accent: var(--accent)` on
 * the element itself without its own `--accent` being shadowed. Parts (`::part(…)`) are listed
 * in workshop.ts.
 */
export const css = `
:host {
  --pw-f: var(--planedaro-font, system-ui, -apple-system, 'Segoe UI', sans-serif);
  --pw-bg: var(--planedaro-bg, #0b0d14);
  --pw-panel: var(--planedaro-panel, #141a2b);
  --pw-ink: var(--planedaro-ink, #ece6d8);
  --pw-muted: var(--planedaro-muted, #a6aec2);
  --pw-accent: var(--planedaro-accent, #ffd27a);
  --pw-on-accent: var(--planedaro-on-accent, #1a1408);
  --pw-line: var(--planedaro-line, #2c3552);
  --pw-stage: var(--planedaro-stage, #10152a);
  --pw-r: var(--planedaro-radius, 12px);
  --pw-sheet: var(--planedaro-sheet, var(--pw-panel));
  --pw-tab: var(--planedaro-tab, var(--pw-accent));
  --pw-height: var(--planedaro-height, min(100svh, 860px));
  display: block;
  container-type: inline-size;
  color: var(--pw-ink);
  background: var(--pw-bg);
  font: 15px/1.45 var(--pw-f);
  border-radius: var(--pw-r);
}
:host([hidden]) { display: none; }
* { box-sizing: border-box; }
.wrap { padding: 14px; display: grid; gap: 14px; }
h2[hidden] { display: none; }
h2 { margin: 0; font-size: 1.25em; font-weight: 600; letter-spacing: 0.01em; }
.main { display: grid; gap: 14px; grid-template-columns: 1fr; }
.stage { display: grid; gap: 8px; position: relative; }
/* after .stage: the same specificity, so the later rule wins (it was overridden before) */
@container (min-width: 780px) {
  .main { grid-template-columns: minmax(0, 1.25fr) minmax(320px, 1fr); align-items: start; }
  .stage { position: sticky; top: 10px; }
}
planedaro-planet {
  display: block; width: 100%; height: auto; aspect-ratio: 1; max-height: 78vh;
  background: var(--pw-stage); border-radius: var(--pw-r);
}
.toolbar { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; }
.toolbar .group { display: flex; gap: 6px; }
.row, .actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.hint { margin: 0; color: var(--pw-muted); font-size: 0.85em; }
.actions { padding: 2px 0; }
.note.first { margin: 0 0 8px; }
h3 { margin: 0 0 8px; font-size: 1em; font-weight: 600; }
h4 { margin: 0 0 6px; font-size: .95em; font-weight: 600; }
.on-it { margin-top: 10px; }
.on-it[hidden] { display: none; }
.box + .box { margin-top: 10px; }
/* tabs */
.sheet { display: grid; gap: 10px; align-content: start; min-width: 0; }
.sheet > button.handle { display: none; }
.tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--pw-line); overflow-x: auto; scrollbar-width: none; }
/* A narrow panel (a window about 1000 px wide) has no room for every tab on one line: a long name
   wraps onto a second line instead of being cut off at the end of the row. */
[role=tab] {
  display: inline-flex; gap: 6px; align-items: center; white-space: normal; text-wrap: balance;
  flex: 0 1 auto; min-width: 0; line-height: 1.2; text-align: left; border: 0;
  border-bottom: 2px solid transparent; border-radius: 8px 8px 0 0; color: var(--pw-muted); padding: 6px 10px;
}
[role=tab]:hover { color: var(--pw-ink); border-color: transparent; border-bottom-color: var(--pw-line); }
[role=tab][aria-selected=true] { color: var(--pw-ink); border-bottom-color: var(--pw-tab); }
[role=tab] svg { flex: none; }
.tabpanel[hidden] { display: none; }
button svg, .file svg { flex: none; pointer-events: none; }
button:not(.icon), .file { display: inline-flex; gap: 6px; align-items: center; justify-content: center; }
.lbl { min-width: 0; }
/* a phone: the planet fills the element, the sections slide up from its bottom */
@container (max-width: 639px) {
  .wrap { --pw-closed: 140px; padding: 6px; gap: 6px; height: var(--pw-height); display: flex; flex-direction: column; }
  .main {
    position: relative; display: block; flex: 1; min-height: 0; overflow: hidden;
    border-radius: var(--pw-r); background: var(--pw-stage);
  }
  .stage { position: absolute; inset: 0 0 var(--pw-closed); display: block; transition: bottom 0.22s ease; }
  /* the planet stays in the part the panel leaves free (a full panel covers it, half shows it) */
  .main:has(.sheet:not([data-sheet=closed])) .stage { bottom: 50%; }
  planedaro-planet { width: 100%; height: 100%; max-height: none; aspect-ratio: auto; border-radius: 0; }
  .toolbar { position: absolute; top: 6px; left: 6px; right: 6px; z-index: 1; pointer-events: none; }
  .toolbar > * { pointer-events: auto; }
  .toolbar button { background: color-mix(in srgb, var(--pw-bg) 72%, transparent); }
  .toolbar .lbl { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .toolbar button:not(.icon) { padding: 0; width: 36px; }
  .hint { display: none; }
  .status {
    position: absolute; top: 48px; left: 8px; right: 8px; z-index: 1; font-size: 0.85em; text-align: center;
    pointer-events: none; text-shadow: 0 1px 3px #000;
  }
  .sheet {
    --pw-stop: 50%;
    position: absolute; left: 0; right: 0; bottom: 0; z-index: 2; gap: 0;
    height: var(--pw-drag, var(--pw-stop)); min-height: var(--pw-closed); max-height: calc(100% - 52px);
    display: grid; grid-template-rows: auto auto auto minmax(0, 1fr);
    background: var(--pw-sheet); border-top: 1px solid var(--pw-line);
    border-radius: var(--pw-r) var(--pw-r) 0 0; box-shadow: 0 -8px 24px #0006;
    transition: height 0.22s ease;
  }
  .sheet[data-sheet=closed] { --pw-stop: var(--pw-closed); }
  .actions { padding: 0 8px 6px; gap: 6px; flex-wrap: nowrap; }
  .actions .seed { margin-left: auto; white-space: nowrap; }
  .actions button:not(.primary) .lbl { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .actions button:not(.primary) { padding: 0; width: 40px; }
  .sheet[data-sheet=full] { --pw-stop: 90%; }
  .sheet[style*='--pw-drag'] { transition: none; }
  .sheet > button.handle {
    display: grid; place-items: center; width: 100%; min-height: 36px; border: 0; border-radius: 0;
    padding: 0; touch-action: none; cursor: grab;
  }
  .handle::before { content: ''; width: 44px; height: 5px; border-radius: 3px; background: var(--pw-line); }
  .handle:hover::before, .handle:focus-visible::before { background: var(--pw-accent); }
  .tabs { padding: 0 6px; }
  [role=tab] {
    flex: 1 1 0; flex-direction: column; gap: 2px; justify-content: center; padding: 4px 2px;
    font-size: 0.75em; line-height: 1.2; white-space: normal; text-align: center; min-width: 0;
  }
  .panels { overflow-y: auto; overscroll-behavior: contain; padding: 8px 6px 12px; }
  .sheet[data-sheet=closed] .panels { visibility: hidden; }
}
.box { background: var(--pw-panel); border: 1px solid var(--pw-line); border-radius: var(--pw-r); padding: 10px 12px; }
.cards { display: grid; gap: 6px; }
.card { display: grid; grid-template-columns: 8.5em minmax(0, 1fr) auto auto; gap: 6px; align-items: center; }
.card > label, .field > label { color: var(--pw-muted); font-size: 0.9em; }
.card.name { grid-template-columns: 8.5em minmax(0, 1fr); }
@container (max-width: 520px) { .card.name { grid-template-columns: minmax(0, 1fr); } }
.colors { display: flex; gap: 6px; align-items: center; min-width: 0; }
select, input[type=text], input:not([type]) {
  width: 100%; min-width: 0; min-height: 36px; font: inherit; color: var(--pw-ink); background: var(--pw-bg);
  border: 1px solid var(--pw-line); border-radius: 8px; padding: 4px 8px;
}
input[type=color] { width: 44px; height: 36px; padding: 2px; border: 1px solid var(--pw-line); border-radius: 8px; background: var(--pw-bg); }
input[type=range] { width: 100%; accent-color: var(--pw-accent); min-height: 36px; }
button, .file {
  font: inherit; color: var(--pw-ink); background: transparent; border: 1px solid var(--pw-line);
  border-radius: 8px; min-height: 36px; min-width: 36px; padding: 4px 10px; cursor: pointer;
}
button:hover, .file:hover { border-color: var(--pw-accent); }
button.icon { padding: 0; width: 36px; font-size: 1.05em; line-height: 1; display: inline-grid; place-items: center; }
button.icon svg { display: block; pointer-events: none; }
button.icon .lbl { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
button.icon { position: relative; }
.i-lock .shut, button[aria-pressed=true] .i-lock .open { display: none; }
button[aria-pressed=true] .i-lock .shut { display: inline; }
button[aria-pressed=true] { background: var(--pw-accent); color: var(--pw-on-accent); border-color: var(--pw-accent); }
button.primary { background: var(--pw-accent); color: var(--pw-on-accent); border-color: var(--pw-accent); font-weight: 600; padding: 6px 18px; }
button:disabled { opacity: 0.45; cursor: not-allowed; }
:focus-visible { outline: 2px solid var(--pw-accent); outline-offset: 2px; }
.field { display: grid; grid-template-columns: 8.5em minmax(0, 1fr) 2.2em; gap: 6px; align-items: center; }
@container (max-width: 520px) {
  .card { grid-template-columns: minmax(0, 1fr) auto auto; }
  .card > label { grid-column: 1 / -1; margin-bottom: -2px; }
  .card > :nth-child(2) { grid-column: 1; }
  .field { grid-template-columns: 5.5em minmax(0, 1fr) 2.2em; }
}
.field[hidden] { display: none; }
.field output { text-align: right; color: var(--pw-muted); font-variant-numeric: tabular-nums; }
.seed { color: var(--pw-muted); font-size: 0.85em; font-variant-numeric: tabular-nums; }
details > summary { cursor: pointer; font-weight: 600; min-height: 32px; display: flex; align-items: center; }
details[open] > summary { margin-bottom: 8px; }
.list { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
.list li { display: flex; gap: 6px; align-items: center; }
.list li span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.worn li span { flex: 0 1 auto; min-width: 5.5em; }
.worn li input[type=range] { flex: 1; min-width: 4em; }
.downloads { display: grid; grid-template-columns: repeat(auto-fill, minmax(11em, 1fr)); gap: 6px; }
.note { margin: 6px 0 0; color: var(--pw-muted); font-size: 0.85em; }
.notes { margin: 0; padding-left: 1.2em; color: var(--pw-muted); font-size: 0.9em; }
.status, .gstatus { margin: 0; min-height: 1.45em; color: var(--pw-muted); }
.file input { position: absolute; width: 1px; height: 1px; opacity: 0; }
.file { position: relative; display: inline-flex; align-items: center; }
.file:focus-within { outline: 2px solid var(--pw-accent); outline-offset: 2px; }
dialog { width: min(96vw, 1100px); height: min(88vh, 800px); padding: 0; border: 1px solid var(--pw-line);
  border-radius: var(--pw-r); background: var(--pw-bg); color: var(--pw-ink); }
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
/* the Edit tab (K12b) */
.edit .sel { margin: 4px 0 8px; font-weight: 600; min-height: 1.45em; }
.edit .tools { margin: 8px 0; gap: 6px; }
.edit .cards { margin: 8px 0; }
.edit .check { display: inline-flex; gap: 8px; align-items: center; min-height: 36px; cursor: pointer; }
.edit .check input { width: 20px; height: 20px; accent-color: var(--pw-accent); }
.edit input[type=search] { width: 100%; min-height: 36px; font: inherit; color: var(--pw-ink); background: var(--pw-bg);
  border: 1px solid var(--pw-line); border-radius: 8px; padding: 4px 8px; margin-bottom: 8px; }
.edit input[type=number] { width: 5.5em; min-height: 36px; font: inherit; color: var(--pw-ink); background: var(--pw-bg);
  border: 1px solid var(--pw-line); border-radius: 8px; padding: 4px 6px; }
.families, .fits { display: grid; grid-template-columns: repeat(auto-fill, minmax(9.5em, 1fr)); gap: 6px;
  max-height: 16em; overflow-y: auto; overscroll-behavior: contain; padding: 2px; }
.families button, .fits button { justify-content: flex-start; text-align: left; }
.families button[hidden] { display: none; }
.families .lbl, .fits .lbl { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cues li span { white-space: normal; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
`;
