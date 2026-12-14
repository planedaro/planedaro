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
import {
  createEditor,
  footprintOf,
  slotsOf,
  specOf,
  type EditOp,
  type EditResult,
  type Editor,
} from '@planedaro/kit/edit';
import { HULL_RADIUS, availableFamilies, familySpec, showActions, toLonLat } from '@planedaro/kit/mixer';
import { surfaceMatrix } from '@planedaro/kit/craft';
import type { BuiltPlanet, Ghost } from '@planedaro/kit/planet';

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
const TAU = Math.PI * 2;

export function editUI(host: EditHost, start: PlanetRecipe) {
  let editor: Editor = createEditor(start);
  let on = false;
  let selected: string | null = null;
  let linking: string | null = null;
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const pickTimes: number[] = [];

  // ------------------------------------------------------------ overlays in planet space

  const ringMat = new THREE.MeshBasicMaterial({
    color: '#7dffb0',
    transparent: true,
    opacity: 0.85,
    depthTest: false,
  });
  const handleMat = new THREE.MeshBasicMaterial({
    color: '#ffd27a',
    transparent: true,
    opacity: 0.9,
    depthTest: false,
  });
  const overlay = new THREE.Group();
  overlay.name = 'edit-overlay';
  overlay.renderOrder = 10;
  const foot = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 48).rotateX(-Math.PI / 2), ringMat);
  const turnRing = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 6, 64).rotateX(Math.PI / 2), handleMat);
  turnRing.name = 'handle:turn';
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), handleMat);
  knob.name = 'handle:size';
  knob.position.set(1, 0, 0);
  const handleGroup = new THREE.Group();
  handleGroup.add(turnRing, knob);
  overlay.add(foot, handleGroup);
  for (const m of [foot, turnRing, knob]) m.renderOrder = 10;
  overlay.visible = false;

  const node = (id: string | null) => (id ? editor.recipe.nodes.find((n) => n.id === id) : undefined);
  /** The surface object a node finally stands on. */
  const rootOf = (id: string): string => {
    for (const n of editor.recipe.nodes)
      for (const k of Object.keys(n.slots)) if ((n.slots[k] ?? []).includes(id)) return rootOf(n.id);
    return id;
  };

  function placeOverlay(at: readonly [number, number], radius: number, rot: number, ok = true) {
    const p = host.planet();
    if (!p) return;
    if (overlay.parent !== p.object) p.object.add(overlay);
    const r = Math.max(0.012, radius);
    surfaceMatrix(at[0], at[1], HULL_RADIUS, rot, 0.004, 1).decompose(
      overlay.position,
      overlay.quaternion,
      overlay.scale,
    );
    foot.scale.setScalar(r);
    handleGroup.scale.setScalar(r * 1.35);
    ringMat.color.set(ok ? '#7dffb0' : '#ff6b6b');
    overlay.visible = true;
    host.requestRender();
  }

  function refreshOverlay() {
    const n = node(selected);
    if (!on || !n) {
      overlay.visible = false;
      host.requestRender();
      return;
    }
    const r = node(rootOf(n.id))!;
    if (!r.at) {
      overlay.visible = false;
      return;
    }
    placeOverlay(r.at, footprintOf(r), r.rot);
    handleGroup.visible = n.id === r.id && !n.link;
  }

  // ------------------------------------------------------------ pointer → planet

  function setRay(e: { clientX: number; clientY: number }) {
    const r = host.canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, host.camera);
  }

  /** Where a ray meets the planet's ground sphere, as recipe coordinates (null: misses). */
  function groundAt(): [number, number] | null {
    const p = host.planet();
    if (!p) return null;
    const inv = new THREE.Matrix4().copy(p.object.matrixWorld).invert();
    const local = ray.ray.clone().applyMatrix4(inv);
    const hit = local.intersectSphere(
      new THREE.Sphere(new THREE.Vector3(), HULL_RADIUS),
      new THREE.Vector3(),
    );
    if (!hit) return null;
    const v = hit.normalize();
    return toLonLat([v.x, v.y, v.z]);
  }

  function pick(): string | null {
    const p = host.planet();
    if (!p) return null;
    const t = performance.now();
    const hit = p.pick(ray);
    pickTimes.push(performance.now() - t);
    return hit?.id ?? null;
  }

  // ------------------------------------------------------------ drag, handles, pinch

  type Drag =
    | {
        kind: 'move';
        id: string;
        ghost: Ghost;
        at: [number, number] | null;
        slot: { parent: string; slot: string } | null;
      }
    | { kind: 'turn' | 'size'; id: string; ghost: Ghost; rot: number; scale: number; a0: number; d0: number }
    | { kind: 'pinch'; id: string; ghost: Ghost; rot: number; scale: number; a0: number; d0: number };
  let drag: Drag | null = null;
  let down: { x: number; y: number; id: string | null; handle: string | null; pointer: number } | null = null;
  const pointers = new Map<number, { x: number; y: number }>();

  function startGhost(id: string): Ghost | null {
    const p = host.planet();
    const g = p?.ghost(id) ?? null;
    if (!p || !g) return null;
    p.object.add(g.object);
    p.hide([id]);
    return g;
  }

  function endGhost(g: Ghost) {
    g.dispose();
    host.planet()?.hide(null);
    host.requestRender();
  }

  /** Angle and distance of the pointer around the object's centre, in its own ground frame. */
  function aroundCentre(at: readonly [number, number]): { a: number; d: number } | null {
    const p = host.planet();
    const g = groundAt();
    if (!p || !g) return null;
    // The pointer's ground point in the object's own frame (y up, before its turn).
    const frame = surfaceMatrix(at[0], at[1], HULL_RADIUS, 0, 0, 1).invert();
    const v = new THREE.Vector3().setFromMatrixPosition(surfaceMatrix(g[0], g[1], HULL_RADIUS, 0, 0, 1));
    v.applyMatrix4(frame);
    return { a: Math.atan2(-v.z, v.x), d: Math.hypot(v.x, v.z) };
  }

  /** The nearest free slot of an object at `at` that fits `id`, for the magnet. */
  function magnet(id: string, at: readonly [number, number]): { parent: string; slot: string } | null {
    const moving = node(id);
    if (!moving || !specOf(moving)?.small) return null;
    const p = host.planet();
    if (!p) return null;
    setRayFromGround(at);
    const hit = p.pick(ray);
    if (!hit || hit.id === id) return null;
    const target = node(hit.id);
    if (!target) return null;
    for (const s of slotsOf(target)) {
      const used = (target.slots[s.name] ?? []).filter((c) => c !== id).length;
      if (used < s.capacity && footprintOf(moving) <= s.maxFootprint)
        return { parent: target.id, slot: s.name };
    }
    return null;
  }

  /** Points the ray straight down at a ground position (for the magnet test under the ghost). */
  function setRayFromGround(at: readonly [number, number]) {
    const p = host.planet()!;
    const m = surfaceMatrix(at[0], at[1], HULL_RADIUS, 0, 0, 1).premultiply(p.object.matrixWorld);
    const c = new THREE.Vector3().setFromMatrixPosition(m);
    const out = c.clone().sub(new THREE.Vector3().setFromMatrixPosition(p.object.matrixWorld)).normalize();
    ray.set(c.clone().addScaledVector(out, 1), out.negate());
  }

  host.canvas.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!on) return;
    if (pointers.size === 2 && selected && !drag) {
      startPinch();
      return;
    }
    if (!e.isPrimary) return;
    setRay(e);
    let handle: string | null = null;
    if (overlay.visible && handleGroup.visible) {
      const h = ray.intersectObjects([turnRing, knob], false)[0];
      if (h) handle = h.object.name;
    }
    const id = handle ? selected : pick();
    down = { x: e.clientX, y: e.clientY, id, handle, pointer: e.pointerId };
    // Pressing on the selected object (or a handle) drags it; anywhere else turns the view.
    if (handle || (id && id === selected)) host.controls.enabled = false;
  });

  host.canvas.addEventListener('pointermove', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (drag?.kind === 'pinch') return movePinch();
    if (!down || down.pointer !== e.pointerId || host.controls.enabled) return;
    setRay(e);
    const n = node(down.id);
    if (!n || !selected) return;
    if (!drag && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) {
      const g = startGhost(selected);
      if (!g) return;
      const r = node(rootOf(selected))!;
      const around = r.at ? aroundCentre(r.at) : null;
      if (down.handle && around)
        drag = {
          kind: down.handle === 'handle:turn' ? 'turn' : 'size',
          id: selected,
          ghost: g,
          rot: n.rot,
          scale: n.scale,
          a0: around.a,
          d0: Math.max(1e-4, around.d),
        };
      else drag = { kind: 'move', id: selected, ghost: g, at: null, slot: null };
    }
    if (!drag) return;
    if (drag.kind === 'move') {
      const at = groundAt();
      if (!at) return;
      drag.at = at;
      drag.slot = magnet(drag.id, at);
      setRay(e);
      const slotted = node(drag.id)!.at === undefined;
      const check = drag.slot ? { ok: true } : editor.canPlace(slotted ? null : drag.id, at, footprintOf(n));
      drag.ghost.place(at);
      placeOverlay(at, footprintOf(n), n.rot, check.ok);
      handleGroup.visible = false;
    } else if (drag.kind === 'turn' || drag.kind === 'size') {
      const r = node(rootOf(drag.id))!;
      const around = aroundCentre(r.at!);
      if (!around) return;
      if (drag.kind === 'turn') drag.rot = n.rot + (around.a - drag.a0) / TAU;
      else drag.scale = Math.min(2, Math.max(0.5, (n.scale * around.d) / drag.d0));
      drag.ghost.place(r.at!, drag.rot, drag.scale);
      const radius = (footprintOf(n) / n.scale) * drag.scale;
      placeOverlay(r.at!, radius, drag.rot, editor.canPlace(n.id, r.at!, radius).ok);
    }
    host.requestRender();
  });

  const finish = async (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (drag?.kind === 'pinch') {
      if (pointers.size < 2) await endPinch();
      return;
    }
    const d = down;
    down = null;
    host.controls.enabled = true;
    if (!on || !d || d.pointer !== e.pointerId) return;
    const current = drag;
    drag = null;
    if (current) {
      endGhost(current.ghost);
      if (current.kind === 'move') {
        if (current.slot)
          await run({ op: 'slot', id: current.id, parent: current.slot.parent, slot: current.slot.slot });
        else if (current.at) {
          const slotted = node(current.id)!.at === undefined;
          await run(
            slotted
              ? { op: 'unslot', id: current.id, at: current.at }
              : { op: 'move', id: current.id, at: current.at },
          );
        }
      } else if (current.kind === 'turn') await run({ op: 'rotate', id: current.id, rot: current.rot });
      else if (current.kind === 'size') await run({ op: 'scale', id: current.id, scale: current.scale });
      refreshOverlay();
      return;
    }
    // A tap: link, select or let go.
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return;
    if (linking && d.id && d.id !== linking) {
      const a = linking;
      linking = null;
      await run({ op: 'link', a, b: d.id, family: linkAs.value });
      return;
    }
    select(d.id);
  };
  host.canvas.addEventListener('pointerup', (e) => void finish(e));
  host.canvas.addEventListener('pointercancel', (e) => void finish(e));

  function pinchState() {
    const [a, b] = [...pointers.values()];
    return { a: Math.atan2(b!.y - a!.y, b!.x - a!.x), d: Math.max(1, Math.hypot(b!.x - a!.x, b!.y - a!.y)) };
  }
  function startPinch() {
    const n = node(selected);
    if (!n || !n.at) return;
    down = null;
    host.controls.enabled = false;
    const g = startGhost(n.id);
    if (!g) return;
    const s = pinchState();
    drag = { kind: 'pinch', id: n.id, ghost: g, rot: n.rot, scale: n.scale, a0: s.a, d0: s.d };
  }
  function movePinch() {
    if (drag?.kind !== 'pinch' || pointers.size < 2) return;
    const n = node(drag.id)!;
    const s = pinchState();
    drag.rot = n.rot - (s.a - drag.a0) / TAU;
    drag.scale = Math.min(2, Math.max(0.5, (n.scale * s.d) / drag.d0));
    drag.ghost.place(n.at!, drag.rot, drag.scale);
    const radius = (footprintOf(n) / n.scale) * drag.scale;
    placeOverlay(n.at!, radius, drag.rot, editor.canPlace(n.id, n.at!, radius).ok);
    host.requestRender();
  }
  async function endPinch() {
    if (drag?.kind !== 'pinch') return;
    const d = drag;
    drag = null;
    host.controls.enabled = true;
    endGhost(d.ghost);
    const n = node(d.id)!;
    if (d.rot !== n.rot) await run({ op: 'rotate', id: d.id, rot: d.rot });
    if (d.scale !== n.scale) await run({ op: 'scale', id: d.id, scale: d.scale });
    refreshOverlay();
  }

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
    if (r.id && (op.op === 'add' || op.op === 'duplicate')) selected = r.id;
    if (selected && !node(selected)) selected = null;
    await host.show(editor.recipe);
    syncPanel();
    refreshOverlay();
    return r;
  }

  async function step(back: boolean) {
    if (!(back ? editor.undo() : editor.redo())) return;
    if (selected && !node(selected)) selected = null;
    await host.show(editor.recipe);
    syncPanel();
    refreshOverlay();
  }

  function select(id: string | null) {
    selected = id;
    syncPanel();
    refreshOverlay();
  }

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
      setRay({
        clientX:
          host.canvas.getBoundingClientRect().left + host.canvas.clientWidth * (innerWidth > 900 ? 0.6 : 0.5),
        clientY: host.canvas.getBoundingClientRect().top + host.canvas.clientHeight * 0.45,
      });
      const at = groundAt() ?? [0.5, 0.5];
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
    selected = r.id!;
    host.note('');
    await host.show(editor.recipe);
    syncPanel();
    refreshOverlay();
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
      const op = selected ? fn() : null;
      if (op) void run(op);
    });
  act('ed-reroll', () => ({ op: 'reroll', id: selected!, seed: freshSeed() }));
  act('ed-left', () => ({ op: 'rotate', id: selected!, rot: node(selected)!.rot - 1 / 24 }));
  act('ed-right', () => ({ op: 'rotate', id: selected!, rot: node(selected)!.rot + 1 / 24 }));
  act('ed-smaller', () => ({ op: 'scale', id: selected!, scale: node(selected)!.scale - 0.1 }));
  act('ed-bigger', () => ({ op: 'scale', id: selected!, scale: node(selected)!.scale + 0.1 }));
  act('ed-dup', () => ({ op: 'duplicate', id: selected! }));
  act('ed-del', () => ({ op: 'remove', id: selected! }));
  const linkAs = $('ed-link-as') as HTMLSelectElement;
  // The pipe stays the default, so a plain ⌇ tap does what it did before.
  for (const f of ['pipe', ...availableFamilies().filter((x) => x !== 'pipe' && familySpec(x)?.span)])
    linkAs.add(new Option(f, f));
  $('ed-link').addEventListener('click', () => {
    if (!selected) return;
    linking = selected;
    host.note(`Tap the object the ${linkAs.value} should go to.`);
  });
  ($('ed-color') as HTMLInputElement).addEventListener('change', (e) => {
    if (selected)
      void run({
        op: 'color',
        id: selected,
        slot: 'main',
        color: (e.target as HTMLInputElement).value as `#${string}`,
      });
  });
  materialSel.addEventListener('change', () => {
    if (selected) void run({ op: 'material', id: selected, material: materialSel.value || null });
  });
  motionSel.addEventListener('change', () => {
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
    if (selected && actionSel.value)
      void run({ op: 'cue-add', cue: { t: Number(scrub.value), node: selected, do: actionSel.value } });
  });

  function syncPanel() {
    const n = node(selected);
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
      if (!v) select(null);
      host.requestRender();
    },
    get editor() {
      return editor;
    },
    /** A new planet from the mixer: editing starts again on it (undo can go back to the old one). */
    replace(recipe: PlanetRecipe) {
      editor.replace(recipe);
      if (selected && !node(selected)) selected = null;
      syncPanel();
      refreshOverlay();
    },
    reset(recipe: PlanetRecipe) {
      editor = createEditor(recipe);
      selected = null;
      syncPanel();
      refreshOverlay();
    },
    select,
    run,
    syncPanel,
    pickTimes,
  };
}
