/**
 * Planedaro Lab, milestone K4: touch and edit.
 *
 * Tap an object to select it; a ring shows its footprint (green: fits, red: does not). Drag
 * it to move it (a ghost follows, the planet rebuilds on release). The outer ring turns it,
 * the knob on the ring sizes it; on a touch screen two fingers twist and pinch. A small object
 * dropped onto an object with free slots snaps into the nearest one, like a magnet.
 *
 * Keys: Delete removes, R turns 15°, +/- sizes, D duplicates, Ctrl+Z / Ctrl+Y undo and redo,
 * Esc lets go. Everything goes through `@planedaro/kit/edit`, so every rule (no overlaps,
 * three per cell, slots, pipes, triangle budget) holds whatever the pointer does.
 */
import * as THREE from 'three/webgpu';
import { BODY_MATERIALS, MOTIONS, freshSeed, type PlanetRecipe } from '@planedaro/kit/core';
import { createEditor, type EditOp, type EditResult, type Editor } from '@planedaro/kit/edit';
import { availableFamilies, familySpec, showActions } from '@planedaro/kit/mixer';
import { createEditGestures, type BuiltPlanet } from '@planedaro/kit/planet';

export interface EditHost {
  canvas: HTMLCanvasElement;
  camera: THREE.PerspectiveCamera;
  controls: { enabled: boolean };
  planet(): BuiltPlanet | null;
  /** Builds and shows a recipe (the current planet stays until the new one is ready). */
  show(recipe: PlanetRecipe): Promise<void>;
  requestRender(): void;
  note(text: string): void;
}

const $ = (id: string): HTMLElement => document.getElementById(id)!;

export function editUI(host: EditHost, start: PlanetRecipe) {
  let editor: Editor = createEditor(start);
  let on = false;

  const node = (id: string | null) => (id ? editor.recipe.nodes.find((n) => n.id === id) : undefined);

  // The pointer side (selection ring, handles, ghost drag, pinch, magnet) is the kit's, shared
  // with the workshop since K12b; this page adds the panel and keys around it.
  const gestures = createEditGestures({
    planet: () => host.planet(),
    recipe: () => editor.recipe,
    canPlace: (id, at, r) => editor.canPlace(id, at, r),
    aim(ray, clientX, clientY) {
      const r = host.canvas.getBoundingClientRect();
      ray.setFromCamera(
        new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1),
        host.camera,
      );
    },
    overlayParent: () => host.planet()?.object ?? null,
    apply: (op) => run(op),
    holdView: (hold) => (host.controls.enabled = !hold),
    redraw: () => host.requestRender(),
    selected: () => syncPanel(),
  });
  const pickTimes = gestures.pickTimes;
  const selection = () => gestures.selection;

  host.canvas.addEventListener('pointerdown', (e) => void gestures.down(e));
  host.canvas.addEventListener('pointermove', (e) => gestures.move(e));
  host.canvas.addEventListener('pointerup', (e) => void gestures.up(e));
  host.canvas.addEventListener('pointercancel', (e) => void gestures.cancel(e));

  // ------------------------------------------------------------ operations

  const REASONS: Record<string, string> = {
    overlap: 'Something is in the way.',
    'cell-full': 'Three objects already stand here.',
    budget: 'The planet is at its triangle budget.',
    limit: 'A limit is reached (objects, links or moving objects).',
    'not-small': 'Only small objects go into slots.',
    'slot-full': 'That slot is full.',
    'too-big': 'Too big for that slot.',
    'too-deep': 'Stacks go four levels deep at most.',
    'no-space': 'No free spot nearby.',
    'pipe-too-long': 'Too far apart for a pipe.',
    'pipe-blocked': 'Something stands in the pipe’s way.',
    'not-allowed': 'That cannot be done here.',
  };

  async function run(op: EditOp): Promise<EditResult> {
    const r = editor.apply(op);
    if (!r.ok) {
      host.note(REASONS[r.reason ?? ''] ?? `Refused: ${r.reason}`);
      host.requestRender();
      return r;
    }
    host.note(r.notes.join('\n'));
    await host.show(editor.recipe);
    if (r.id && (op.op === 'add' || op.op === 'duplicate')) gestures.select(r.id);
    else dropGone();
    syncPanel();
    gestures.refresh();
    return r;
  }

  async function step(back: boolean) {
    if (!(back ? editor.undo() : editor.redo())) return;
    await host.show(editor.recipe);
    dropGone();
    syncPanel();
    gestures.refresh();
  }

  /** Lets go of a selection whose node is gone (removed, undone). */
  function dropGone() {
    const id = selection();
    if (id && !node(id)) gestures.select(null);
  }

  const select = (id: string | null) => gestures.select(id);

  // ------------------------------------------------------------ panel

  const panel = $('edit');
  const add = $('add');
  // Everything that stands on its own; connectors (pipe, fence, bridge) are laid with ⌇ instead.
  for (const f of availableFamilies().filter((x) => !familySpec(x)?.span)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = f;
    b.dataset.family = f;
    b.addEventListener('click', () => {
      // In the middle of the view, or the nearest free spot to it.
      const at = gestures.groundAt(
        host.canvas.getBoundingClientRect().left + host.canvas.clientWidth * (innerWidth > 900 ? 0.6 : 0.5),
        host.canvas.getBoundingClientRect().top + host.canvas.clientHeight * 0.45,
      ) ?? [0.5, 0.5];
      void addNear(f, at);
    });
    add.appendChild(b);
  }

  async function addNear(family: string, at: [number, number]) {
    const seed = freshSeed();
    let r = editor.apply({ op: 'add', family, at, seed });
    if (!r.ok && (r.reason === 'overlap' || r.reason === 'cell-full')) {
      // Try a little further out before giving up.
      for (let k = 1; k <= 24 && !r.ok; k++) {
        const ang = k * 2.399963;
        const d = 0.012 * Math.sqrt(k);
        const lat = Math.min(0.98, Math.max(0.02, at[1] + d * Math.sin(ang)));
        r = editor.apply({ op: 'add', family, at: [(at[0] + d * Math.cos(ang) + 1) % 1, lat], seed });
      }
    }
    if (!r.ok) return host.note(REASONS[r.reason ?? ''] ?? `Refused: ${r.reason}`);
    host.note('');
    await host.show(editor.recipe);
    gestures.select(r.id!);
  }

  const materialSel = $('ed-material') as HTMLSelectElement;
  const motionSel = $('ed-motion') as HTMLSelectElement;
  for (const m of ['', ...MOTIONS]) {
    const o = document.createElement('option');
    o.value = m;
    o.textContent = m || 'still';
    motionSel.appendChild(o);
  }
  for (const m of ['', ...BODY_MATERIALS]) {
    const o = document.createElement('option');
    o.value = m;
    o.textContent = m || 'style default';
    materialSel.appendChild(o);
  }

  const act = (id: string, fn: () => EditOp | null) =>
    $(id).addEventListener('click', () => {
      const op = selection() ? fn() : null;
      if (op) void run(op);
    });
  act('ed-reroll', () => ({ op: 'reroll', id: selection()!, seed: freshSeed() }));
  act('ed-left', () => ({ op: 'rotate', id: selection()!, rot: node(selection())!.rot - 1 / 24 }));
  act('ed-right', () => ({ op: 'rotate', id: selection()!, rot: node(selection())!.rot + 1 / 24 }));
  act('ed-smaller', () => ({ op: 'scale', id: selection()!, scale: node(selection())!.scale - 0.1 }));
  act('ed-bigger', () => ({ op: 'scale', id: selection()!, scale: node(selection())!.scale + 0.1 }));
  act('ed-dup', () => ({ op: 'duplicate', id: selection()! }));
  act('ed-del', () => ({ op: 'remove', id: selection()! }));
  const linkAs = $('ed-link-as') as HTMLSelectElement;
  // The pipe stays the default, so a plain ⌇ tap does what it did before.
  for (const f of ['pipe', ...availableFamilies().filter((x) => x !== 'pipe' && familySpec(x)?.span)])
    linkAs.add(new Option(f, f));
  $('ed-link').addEventListener('click', () => {
    if (!selection()) return;
    gestures.link(linkAs.value);
    host.note(`Tap the object the ${linkAs.value} should go to.`);
  });
  ($('ed-color') as HTMLInputElement).addEventListener('change', (e) => {
    const selected = selection();
    if (selected)
      void run({
        op: 'color',
        id: selected,
        slot: 'main',
        color: (e.target as HTMLInputElement).value as `#${string}`,
      });
  });
  materialSel.addEventListener('change', () => {
    const selected = selection();
    if (selected) void run({ op: 'material', id: selected, material: materialSel.value || null });
  });
  motionSel.addEventListener('change', () => {
    const selected = selection();
    if (selected) void run({ op: 'motion', id: selected, motion: motionSel.value ? [motionSel.value] : [] });
  });
  $('undo').addEventListener('click', () => void step(true));
  $('redo').addEventListener('click', () => void step(false));
  ($('snap') as HTMLInputElement).addEventListener('change', (e) => {
    editor.snap = (e.target as HTMLInputElement).checked;
  });

  // The poke show: play, scrub, add and remove cues.
  const scrub = $('show-t') as HTMLInputElement;
  const actionSel = $('show-do') as HTMLSelectElement;
  $('poke').addEventListener('click', () => {
    host.planet()?.poke();
    host.requestRender();
  });
  scrub.addEventListener('input', () => {
    host.planet()?.seek({ show: Number(scrub.value) });
    host.requestRender();
  });
  $('show-add').addEventListener('click', () => {
    const selected = selection();
    if (selected && actionSel.value)
      void run({ op: 'cue-add', cue: { t: Number(scrub.value), node: selected, do: actionSel.value } });
  });

  function syncPanel() {
    const n = node(selection());
    panel.dataset.selected = n?.id ?? '';
    $('ed-name').textContent = n ? `${n.family} · ${n.id}${n.at ? '' : ' (in a slot)'}` : 'Tap an object';
    for (const b of panel.querySelectorAll<HTMLButtonElement | HTMLSelectElement | HTMLInputElement>(
      '[data-needs]',
    ))
      b.disabled = !n;
    if (n) {
      motionSel.value = n.motion[0] ?? '';
      materialSel.value = n.material ?? '';
      ($('ed-color') as HTMLInputElement).value = n.colors.main ?? editor.recipe.palette.main;
    }
    actionSel.replaceChildren(
      ...showActions(n?.family).map((a) =>
        Object.assign(document.createElement('option'), { value: a, textContent: a }),
      ),
    );
    ($('undo') as HTMLButtonElement).disabled = !editor.canUndo;
    ($('redo') as HTMLButtonElement).disabled = !editor.canRedo;
    const len = host.planet()?.showLength ?? 0;
    scrub.max = String(Math.max(0.1, len));
    const list = $('cues');
    list.replaceChildren(
      ...editor.recipe.show.map((c, i) => {
        const li = document.createElement('li');
        const t = document.createElement('input');
        t.type = 'number';
        t.step = '0.05';
        t.min = '0';
        t.max = '12';
        t.value = String(c.t);
        t.setAttribute('aria-label', `cue ${i + 1} time`);
        t.addEventListener('change', () => void run({ op: 'cue-move', index: i, t: Number(t.value) }));
        const label = document.createElement('span');
        label.textContent = `${c.node} ${c.do}`;
        const x = document.createElement('button');
        x.type = 'button';
        x.textContent = '×';
        x.title = 'Remove cue';
        x.addEventListener('click', () => void run({ op: 'cue-remove', index: i }));
        li.append(t, label, x);
        return li;
      }),
    );
  }

  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (!on || (e.target as HTMLElement).closest('input, select, textarea')) return;
    const mod = e.ctrlKey || e.metaKey;
    const selected = selection();
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      void step(!e.shiftKey);
    } else if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      void step(false);
    } else if (e.key === 'Escape') select(null);
    else if (!selected) return;
    else if (e.key === 'Delete' || e.key === 'Backspace') void run({ op: 'remove', id: selected });
    else if (e.key === 'r' || e.key === 'R')
      void run({ op: 'rotate', id: selected, rot: node(selected)!.rot + (e.shiftKey ? -1 : 1) / 24 });
    else if (e.key === '+' || e.key === '=')
      void run({ op: 'scale', id: selected, scale: node(selected)!.scale + 0.1 });
    else if (e.key === '-') void run({ op: 'scale', id: selected, scale: node(selected)!.scale - 0.1 });
    else if (e.key === 'd' || e.key === 'D') void run({ op: 'duplicate', id: selected });
  });

  syncPanel();

  return {
    get on() {
      return on;
    },
    set on(v: boolean) {
      on = v;
      panel.hidden = !v;
      gestures.enabled = v;
      host.requestRender();
    },
    get editor() {
      return editor;
    },
    /** A new planet from the mixer: editing starts again on it (undo can go back to the old one). */
    replace(recipe: PlanetRecipe) {
      editor.replace(recipe);
      dropGone();
      syncPanel();
      gestures.refresh();
    },
    reset(recipe: PlanetRecipe) {
      editor = createEditor(recipe);
      gestures.select(null);
      syncPanel();
    },
    select,
    run,
    syncPanel,
    pickTimes,
  };
}
