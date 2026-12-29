/**
 * Touch-and-edit gestures on a built planet (K4, shared since K12b by the lab and the workshop).
 *
 * Tap an object to select it; a ring shows its footprint (green: fits, red: does not). Drag it
 * to move it (a ghost follows; the edit is applied on release). The outer ring turns it, the
 * knob on the ring sizes it; on a touch screen two fingers twist and pinch. A small object
 * dropped onto an object with free slots snaps into the nearest one, like a magnet. With
 * `link(family)` the next tap on another object lays a connector to it.
 *
 * The gestures know no DOM: the host feeds them pointer positions (`down`, `move`, `up`,
 * `cancel`) and says how a screen point becomes a ray. Every edit goes back to the host as an
 * `EditOp` (see `@planedaro/kit/edit`), so the editor's rules hold whatever the pointer does,
 * and the host decides what an applied edit means (rebuild, undo history, …).
 */
import {
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Object3D,
} from 'three';
import { toLonLat } from '../core/sphere';
import type { PlanetNode, PlanetRecipe } from '../core/recipe';
import type { EditOp, EditResult } from '../edit/editor';
import { footprintOf, slotsOf, specOf } from '../edit/rules';
import { ROUND_SURFACE } from '../mixer/surface';
import { groundFrame, groundHit } from './stand';
import type { BuiltPlanet, Ghost } from './build';

const TAU = Math.PI * 2;

/** One pointer as the gestures need it (a PointerEvent fits). */
export interface GesturePointer {
  pointerId: number;
  isPrimary: boolean;
  clientX: number;
  clientY: number;
}

/** What the gestures need from the page that shows the planet. */
export interface EditGestureHost {
  /** The planet on show, or null while none is ready. */
  planet(): BuiltPlanet | null;
  /** The recipe the planet was built from. */
  recipe(): PlanetRecipe;
  /** Whether a node (or a new footprint `r`, with `id` null) could stand at `at` (`Editor.canPlace`). */
  canPlace(id: string | null, at: [number, number], r?: number): { ok: boolean };
  /** Points `ray` from the camera through a screen point (client pixels). */
  aim(ray: Raycaster, clientX: number, clientY: number): void;
  /** Where the selection ring, handles and ghosts go: the planet's object, or a group that follows it. */
  overlayParent(): Object3D | null;
  /** Applies an edit (the host rebuilds the planet and keeps its history). */
  apply(op: EditOp): Promise<EditResult>;
  /** True while a gesture owns the pointer: the view must not turn. */
  holdView(on: boolean): void;
  /** A frame is needed (the ring or a ghost moved). */
  redraw(): void;
  /** The selection changed (null: nothing selected). */
  selected?(id: string | null): void;
  /** A tap that selected nothing and laid no connector, on empty ground or on an object. */
  tapped?(id: string | null): void;
}

/** Touch-and-edit gestures (see the module comment). */
export interface EditGestures {
  /** On or off; off lets go of the selection and hides the ring. */
  enabled: boolean;
  /** The selected node, or null. */
  readonly selection: string | null;
  /** Selects a node (null: lets go). */
  select(id: string | null): void;
  /** The next tap on another object lays a connector of `family` from the selection (null: stop). */
  link(family: string | null): void;
  /** The connector family waiting for its second end, or null. */
  readonly linking: string | null;
  /** A pointer went down; true when a gesture took it (the view should not turn). */
  down(p: GesturePointer): boolean;
  move(p: GesturePointer): void;
  /** A pointer went up; resolves once its edit (if any) was applied. */
  up(p: GesturePointer): Promise<void>;
  cancel(p: GesturePointer): Promise<void>;
  /** Puts the ring back on the selection (after a rebuild, an undo, …). */
  refresh(): void;
  /** The ground (recipe coordinates) under a screen point, or null when it misses the planet. */
  groundAt(clientX: number, clientY: number): [number, number] | null;
  /** The object under a screen point (its node id), or null. */
  objectAt(clientX: number, clientY: number): string | null;
  /** Milliseconds of each pick, for measurements. */
  readonly pickTimes: number[];
  /** Frees the ring and handle geometry. */
  dispose(): void;
}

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

/** Starts touch-and-edit gestures for a host (see {@link EditGestureHost}). */
export function createEditGestures(host: EditGestureHost): EditGestures {
  let enabled = false;
  let selected: string | null = null;
  let linking: string | null = null;
  let linkFrom: string | null = null;
  const ray = new Raycaster();
  const pickTimes: number[] = [];

  // ------------------------------------------------------------ overlays in planet space

  const ringMat = new MeshBasicMaterial({
    color: '#7dffb0',
    transparent: true,
    opacity: 0.85,
    depthTest: false,
  });
  const handleMat = new MeshBasicMaterial({
    color: '#ffd27a',
    transparent: true,
    opacity: 0.9,
    depthTest: false,
  });
  const overlay = new Group();
  overlay.name = 'edit-overlay';
  overlay.renderOrder = 10;
  const foot = new Mesh(new RingGeometry(0.96, 1, 48).rotateX(-Math.PI / 2), ringMat);
  const turnRing = new Mesh(new TorusGeometry(1, 0.035, 6, 64).rotateX(Math.PI / 2), handleMat);
  turnRing.name = 'handle:turn';
  const knob = new Mesh(new SphereGeometry(0.11, 12, 8), handleMat);
  knob.name = 'handle:size';
  knob.position.set(1, 0, 0);
  const handleGroup = new Group();
  handleGroup.add(turnRing, knob);
  overlay.add(foot, handleGroup);
  for (const m of [foot, turnRing, knob]) m.renderOrder = 10;
  overlay.visible = false;

  /** Frame on the ground of the planet on show. */
  const groundMatrix = (at: readonly [number, number], rot = 0, lift = 0) =>
    groundFrame(host.planet()?.surface ?? ROUND_SURFACE, at, rot, lift);

  const node = (id: string | null): PlanetNode | undefined =>
    id ? host.recipe().nodes.find((n) => n.id === id) : undefined;
  /** The surface object a node finally stands on. */
  const rootOf = (id: string): string => {
    for (const n of host.recipe().nodes)
      for (const k of Object.keys(n.slots)) if ((n.slots[k] ?? []).includes(id)) return rootOf(n.id);
    return id;
  };

  function placeOverlay(at: readonly [number, number], radius: number, rot: number, ok = true) {
    const parent = host.overlayParent();
    if (!parent) return;
    if (overlay.parent !== parent) parent.add(overlay);
    const r = Math.max(0.012, radius);
    groundMatrix(at, rot, 0.004).decompose(overlay.position, overlay.quaternion, overlay.scale);
    foot.scale.setScalar(r);
    handleGroup.scale.setScalar(r * 1.35);
    ringMat.color.set(ok ? '#7dffb0' : '#ff6b6b');
    overlay.visible = true;
    host.redraw();
  }

  function refresh() {
    const n = node(selected);
    if (!enabled || !n) {
      overlay.visible = false;
      host.redraw();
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

  const aim = (p: { clientX: number; clientY: number }) => host.aim(ray, p.clientX, p.clientY);

  /** Where the ray meets the planet's ground sphere, as recipe coordinates (null: misses). */
  function groundAt(): [number, number] | null {
    const p = host.planet();
    if (!p) return null;
    const inv = new Matrix4().copy(p.object.matrixWorld).invert();
    const local = ray.ray.clone().applyMatrix4(inv);
    const hit = groundHit(local, p.surface);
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

  let drag: Drag | null = null;
  let down: { x: number; y: number; id: string | null; handle: string | null; pointer: number } | null = null;
  const pointers = new Map<number, { x: number; y: number }>();

  function startGhost(id: string): Ghost | null {
    const p = host.planet();
    const parent = host.overlayParent();
    const g = p?.ghost(id) ?? null;
    if (!p || !g || !parent) {
      g?.dispose();
      return null;
    }
    parent.add(g.object);
    p.hide([id]);
    return g;
  }

  function endGhost(g: Ghost) {
    g.dispose();
    host.planet()?.hide(null);
    host.redraw();
  }

  /** Angle and distance of the pointer around the object's centre, in its own ground frame. */
  function aroundCentre(at: readonly [number, number]): { a: number; d: number } | null {
    const g = groundAt();
    if (!host.planet() || !g) return null;
    // The pointer's ground point in the object's own frame (y up, before its turn).
    const frame = groundMatrix(at).invert();
    const v = new Vector3().setFromMatrixPosition(groundMatrix(g));
    v.applyMatrix4(frame);
    return { a: Math.atan2(-v.z, v.x), d: Math.hypot(v.x, v.z) };
  }

  /** The nearest free slot of an object at `at` that fits `id`, for the magnet. */
  function magnet(id: string, at: readonly [number, number]): { parent: string; slot: string } | null {
    const moving = node(id);
    if (!moving || !specOf(moving)?.small) return null;
    const p = host.planet();
    if (!p) return null;
    rayFromGround(at);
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
  function rayFromGround(at: readonly [number, number]) {
    const p = host.planet()!;
    const m = groundMatrix(at).premultiply(p.object.matrixWorld);
    const c = new Vector3().setFromMatrixPosition(m);
    const out = c.clone().sub(new Vector3().setFromMatrixPosition(p.object.matrixWorld)).normalize();
    ray.set(c.clone().addScaledVector(out, 1), out.negate());
  }

  function onDown(e: GesturePointer): boolean {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!enabled) return false;
    if (pointers.size === 2 && selected && !drag) return startPinch();
    if (!e.isPrimary) return false;
    aim(e);
    let handle: string | null = null;
    if (overlay.visible && handleGroup.visible && overlay.parent) {
      overlay.updateMatrixWorld(true);
      const h = ray.intersectObjects([turnRing, knob], false)[0];
      if (h) handle = h.object.name;
    }
    const id = handle ? selected : pick();
    down = { x: e.clientX, y: e.clientY, id, handle, pointer: e.pointerId };
    // Pressing on the selected object (or a handle) drags it; anywhere else turns the view.
    const owns = handle !== null || (id !== null && id === selected);
    if (owns) host.holdView(true);
    return owns;
  }

  let held = false;
  const hold = (on: boolean) => {
    held = on;
    host.holdView(on);
  };

  function onMove(e: GesturePointer) {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (drag?.kind === 'pinch') return movePinch();
    if (!down || down.pointer !== e.pointerId) return;
    const n = node(down.id);
    if (!n || !selected || !(down.handle !== null || down.id === selected)) return;
    aim(e);
    if (!drag && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) {
      const g = startGhost(selected);
      if (!g) return;
      held = true;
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
      aim(e);
      const slotted = node(drag.id)!.at === undefined;
      const check = drag.slot ? { ok: true } : host.canPlace(slotted ? null : drag.id, at, footprintOf(n));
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
      placeOverlay(r.at!, radius, drag.rot, host.canPlace(n.id, r.at!, radius).ok);
    }
    host.redraw();
  }

  async function finish(e: GesturePointer, cancelled: boolean): Promise<void> {
    pointers.delete(e.pointerId);
    if (drag?.kind === 'pinch') {
      if (pointers.size < 2) await endPinch(cancelled);
      return;
    }
    const d = down;
    if (d && d.pointer !== e.pointerId) return;
    down = null;
    hold(false);
    held = false;
    if (!enabled || !d) return;
    const current = drag;
    drag = null;
    if (current) {
      endGhost(current.ghost);
      if (cancelled) return refresh();
      if (current.kind === 'move') {
        if (current.slot)
          await host.apply({
            op: 'slot',
            id: current.id,
            parent: current.slot.parent,
            slot: current.slot.slot,
          });
        else if (current.at) {
          const slotted = node(current.id)!.at === undefined;
          await host.apply(
            slotted
              ? { op: 'unslot', id: current.id, at: current.at }
              : { op: 'move', id: current.id, at: current.at },
          );
        }
      } else if (current.kind === 'turn')
        await host.apply({ op: 'rotate', id: current.id, rot: current.rot });
      else if (current.kind === 'size')
        await host.apply({ op: 'scale', id: current.id, scale: current.scale });
      refresh();
      return;
    }
    // A tap: link, select or let go.
    if (cancelled || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return;
    if (linkFrom && linking && d.id && d.id !== linkFrom) {
      const a = linkFrom;
      const family = linking;
      linkFrom = linking = null;
      await host.apply({ op: 'link', a, b: d.id, family });
      return;
    }
    host.tapped?.(d.id);
    select(d.id);
  }

  function pinchState() {
    const [a, b] = [...pointers.values()];
    return { a: Math.atan2(b!.y - a!.y, b!.x - a!.x), d: Math.max(1, Math.hypot(b!.x - a!.x, b!.y - a!.y)) };
  }
  function startPinch(): boolean {
    const n = node(selected);
    if (!n || !n.at) return false;
    down = null;
    const g = startGhost(n.id);
    if (!g) return false;
    hold(true);
    const s = pinchState();
    drag = { kind: 'pinch', id: n.id, ghost: g, rot: n.rot, scale: n.scale, a0: s.a, d0: s.d };
    return true;
  }
  function movePinch() {
    if (drag?.kind !== 'pinch' || pointers.size < 2) return;
    const n = node(drag.id)!;
    const s = pinchState();
    drag.rot = n.rot - (s.a - drag.a0) / TAU;
    drag.scale = Math.min(2, Math.max(0.5, (n.scale * s.d) / drag.d0));
    drag.ghost.place(n.at!, drag.rot, drag.scale);
    const radius = (footprintOf(n) / n.scale) * drag.scale;
    placeOverlay(n.at!, radius, drag.rot, host.canPlace(n.id, n.at!, radius).ok);
    host.redraw();
  }
  async function endPinch(cancelled: boolean) {
    if (drag?.kind !== 'pinch') return;
    const d = drag;
    drag = null;
    hold(false);
    endGhost(d.ghost);
    const n = node(d.id)!;
    if (!cancelled) {
      if (d.rot !== n.rot) await host.apply({ op: 'rotate', id: d.id, rot: d.rot });
      if (d.scale !== node(d.id)!.scale) await host.apply({ op: 'scale', id: d.id, scale: d.scale });
    }
    refresh();
  }

  function select(id: string | null) {
    selected = id;
    if (!id) linkFrom = linking = null;
    host.selected?.(id);
    refresh();
  }

  return {
    get enabled() {
      return enabled;
    },
    set enabled(v: boolean) {
      if (v === enabled) return;
      enabled = v;
      if (!v) {
        if (drag) endGhost(drag.ghost);
        drag = null;
        down = null;
        pointers.clear();
        if (held) hold(false);
        select(null);
      } else refresh();
    },
    get selection() {
      return selected;
    },
    get linking() {
      return linking;
    },
    select,
    link(family) {
      linking = family && selected ? family : null;
      linkFrom = linking ? selected : null;
    },
    down: onDown,
    move: onMove,
    up: (p) => finish(p, false),
    cancel: (p) => finish(p, true),
    refresh,
    groundAt(clientX, clientY) {
      host.aim(ray, clientX, clientY);
      return groundAt();
    },
    objectAt(clientX, clientY) {
      host.aim(ray, clientX, clientY);
      return pick();
    },
    pickTimes,
    dispose() {
      overlay.removeFromParent();
      for (const m of [foot, turnRing, knob]) m.geometry.dispose();
      ringMat.dispose();
      handleMat.dispose();
    },
  };
}
