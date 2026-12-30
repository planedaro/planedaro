/** Look of the 0.4 tools: crossing locks, planet of the day, photo and video studio. */
export const toolsCss = `
/* crossing locks */
.inherit { margin: 4px 0 8px; }
.inherit[hidden] { display: none; }
.inherit > summary { gap: 8px; min-height: 40px; }
.inherit > summary::before { content: '▸'; color: var(--pw-muted); }
.inherit[open] > summary::before { content: '▾'; }
.inherit > summary::-webkit-details-marker { display: none; }
.inherit > summary .note { margin: 0; font-weight: 400; }
.heirs { display: grid; gap: 8px; }
.heirs > button { justify-self: start; }
.heirs .note { margin-bottom: 0; }
fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
.heirs fieldset { display: grid; grid-template-columns: 7em minmax(0, 1fr); gap: 6px; align-items: center; }
.heirs legend { float: left; padding: 0; color: var(--pw-muted); font-size: 0.9em; }
.heirs-head { display: grid; grid-template-columns: 1fr 1fr; gap: 3.2em; margin-left: calc(7em * 0.94 + 6px); font-size: 0.9em; }
.heirs-head strong { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; }
.heirs-row { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); border: 1px solid var(--pw-line); border-radius: 8px; }
.same .heirs-row { grid-template-columns: minmax(0, 1fr) auto; }
.heir { position: relative; display: grid; place-items: center; min-height: 40px; padding: 3px 8px; text-align: center;
  font-size: 0.85em; line-height: 1.2; cursor: pointer; border-radius: 7px; overflow-wrap: anywhere; }
.heir + .heir { border-left: 1px solid var(--pw-line); border-radius: 0 7px 7px 0; }
.heir.any:not(:last-child) { border-radius: 0; }
.heir input, .chips input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.heir:hover { color: var(--pw-accent); }
.heir:has(:checked) { background: var(--pw-accent); color: var(--pw-on-accent); }
.heir.any:has(:checked) { background: color-mix(in srgb, var(--pw-ink) 16%, transparent); color: var(--pw-ink); }
.heir:has(:focus-visible), .chips label:has(:focus-visible) { outline: 2px solid var(--pw-accent); outline-offset: 2px; z-index: 1; }
.dots { display: flex; gap: 5px; }
.dot { width: 18px; height: 18px; border-radius: 50%; border: 1px solid #0006; box-shadow: 0 0 0 1px #fff5; }
@container (max-width: 520px) {
  .heirs fieldset { grid-template-columns: minmax(0, 1fr); gap: 2px; }
  .heirs-head { margin-left: 0; }
}
/* planet of the day */
.daily .days { display: inline-flex; gap: 6px; align-items: center; }
input[type=date] { min-height: 36px; font: inherit; color: var(--pw-ink); background: var(--pw-bg); color-scheme: dark;
  border: 1px solid var(--pw-line); border-radius: 8px; padding: 4px 8px; min-width: 0; }
/* photo and video studio */
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.chips legend { padding: 0 0 4px; color: var(--pw-muted); font-size: 0.9em; }
.chips label { position: relative; display: grid; place-items: center; min-height: 40px; padding: 4px 12px; text-align: center;
  line-height: 1.2; border: 1px solid var(--pw-line); border-radius: 8px; cursor: pointer; }
.chips label:hover { border-color: var(--pw-accent); }
.chips label:has(:checked) { background: var(--pw-accent); color: var(--pw-on-accent); border-color: var(--pw-accent); }
.chips small { display: block; font-size: 0.78em; opacity: 0.8; font-variant-numeric: tabular-nums; }
dialog.studio { width: min(96vw, 1060px); height: min(92vh, 800px); overflow: hidden; }
.studio .body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(300px, 380px); gap: 14px; padding: 0 12px 12px; }
.studio .view { min-width: 0; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; container-type: size; }
.studio .shot { width: min(100cqw, (100cqh - 32px) * var(--ratio, 1)); height: auto; border-radius: var(--pw-r); touch-action: none; cursor: grab;
  background: repeating-conic-gradient(#39415c 0 25%, #2a3148 0 50%) 0 0 / 20px 20px; }
.studio .shot:active { cursor: grabbing; }
.studio .view .note { margin: 0; text-align: center; }
.studio .side { min-height: 0; display: flex; flex-direction: column; gap: 10px; }
.studio .controls { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: grid; align-content: start; gap: 8px; padding: 2px; }
.studio .controls[inert] { opacity: 0.45; }
.studio .told { text-align: right; color: var(--pw-muted); font-variant-numeric: tabular-nums; }
.studio .options { display: grid; gap: 10px; }
.studio .field { grid-template-columns: 6.5em minmax(0, 1fr) 3em; }
.studio .field.wide { grid-template-columns: 6.5em minmax(0, 1fr); }
.studio .save { display: grid; gap: 6px; }
.studio .save [hidden] { display: none; }
.studio .save button { min-height: 44px; }
.studio progress { width: 100%; height: 8px; accent-color: var(--pw-accent); }
.studio .sstatus { margin: 0; min-height: 1.45em; color: var(--pw-muted); font-size: 0.9em; overflow-wrap: anywhere; }
@media (max-width: 720px) {
  dialog.studio { width: 100vw; max-width: 100vw; height: 100dvh; max-height: 100dvh; border: 0; border-radius: 0; }
  .studio .body { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 42fr) minmax(0, 58fr); gap: 8px; }
}
`;
