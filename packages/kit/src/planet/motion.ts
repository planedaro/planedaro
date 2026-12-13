/**
 * Motion as a function of time. Every moving object's pose is computed from the clock, never
 * accumulated frame by frame, so the same moment looks the same on every device and the poke
 * show can be scrubbed back and forth.
 *
 * A pose is an offset from where the object stands: lifted along its own up axis, turned
 * around it, tilted, and scaled (with an optional squash).
 */
import { ACTION_SECONDS } from '../mixer/show';
import { ORBIT_MOTION } from '../core/catalog';

export interface Pose {
  /** Along the object's up axis, in its own units (before its scale). */
  lift: number;
  /** Around its up axis, radians. */
  turn: number;
  /** Tilts around its own x and z axes, radians. */
  tiltX: number;
  tiltZ: number;
  /** Uniform scale factor and an extra height factor (squash < 1, stretch > 1). */
  scale: number;
  squash: number;
  /** K9: sideways offset along the object's own x and z axes, in its own units (before its scale). */
  sideX: number;
  sideZ: number;
}

export const restPose = (): Pose => ({
  lift: 0,
  turn: 0,
  tiltX: 0,
  tiltZ: 0,
  scale: 1,
  squash: 1,
  sideX: 0,
  sideZ: 0,
});

/**
 * Motions played on a whole object. 'steam' is the steam vents and 'smoke' / 'sparkle' are
 * particles (K7); 'orbit' (K9) circles the object slowly around its own spot.
 */
export const PLAYED_MOTIONS = [
  'spin',
  'sway',
  'bob',
  'blink',
  'pulse',
  'wave',
  'swing',
  'flap',
  'orbit',
] as const;
export { ORBIT_MOTION };

const TAU = Math.PI * 2;

/**
 * Adds the looping motions of an object at time `t` (seconds) to `out`. `phase` (0..1) offsets
 * each object so a row of swaying trees does not move in lockstep. `ownSpin` is true when the
 * object has its own spinning parts (clock hands, gears): then 'spin' turns those, not the
 * whole object.
 */
export function addMotion(
  motions: readonly string[],
  t: number,
  phase: number,
  ownSpin: boolean,
  out: Pose,
): Pose {
  const w = (period: number) => TAU * (t / period + phase);
  for (const m of motions) {
    switch (m) {
      case 'spin':
        if (!ownSpin) out.turn += TAU * (t / 8 + phase);
        break;
      case 'sway':
        out.tiltZ += 0.07 * Math.sin(w(3.2));
        break;
      case 'swing':
        out.tiltX += 0.12 * Math.sin(w(2.4));
        break;
      case 'wave':
        out.tiltX += 0.05 * Math.sin(w(2));
        out.tiltZ += 0.05 * Math.cos(w(2));
        break;
      case 'bob':
        out.lift += 0.006 * (0.5 + 0.5 * Math.sin(w(2.6)));
        break;
      case 'pulse':
        out.scale *= 1 + 0.05 * (0.5 + 0.5 * Math.sin(w(1.8)));
        break;
      case 'blink':
        // A quick swell twice per period, like a light switching on.
        out.scale *= 1 + 0.07 * Math.max(0, Math.sin(w(1.4))) ** 8;
        break;
      case 'flap':
        out.squash *= 1 + 0.06 * Math.sin(w(0.9));
        break;
      case 'orbit':
        // A slow circle around the spot, facing the way it goes (a little bird, a drone, a boat).
        out.sideX += ORBIT_MOTION.radius * Math.cos(w(ORBIT_MOTION.seconds));
        out.sideZ += ORBIT_MOTION.radius * Math.sin(w(ORBIT_MOTION.seconds));
        out.turn -= w(ORBIT_MOTION.seconds);
        break;
    }
  }
  return out;
}

/** Eases 0..1 in and out. */
const ease = (u: number) => u * u * (3 - 2 * u);
/** A bump that rises and falls over 0..1. */
const bump = (u: number) => Math.sin(Math.PI * Math.min(1, Math.max(0, u)));
/** A wobble that dies out over 0..1. */
const ring = (u: number, turns: number) => Math.sin(TAU * turns * u) * (1 - u);

/**
 * Adds one show action at `u` = time since the cue / `ACTION_SECONDS` (0..1; outside that the
 * action is over and adds nothing). Family actions are poses too in this version: a house
 * puffs (squashes and springs back), a clock chimes (a quick shiver), a lantern blinks and a
 * tower beacons (swell), a tree shakes.
 */
export function addAction(action: string, u: number, out: Pose): Pose {
  if (u < 0 || u > 1) return out;
  switch (action) {
    case 'jump':
      // Crouch, hop, land.
      out.squash *=
        1 - 0.12 * (bump(u / 0.2) * (u < 0.2 ? 1 : 0) + bump((u - 0.8) / 0.2) * (u > 0.8 ? 1 : 0));
      out.lift += 0.03 * bump((u - 0.2) / 0.6);
      break;
    case 'spin':
      out.turn += TAU * ease(u);
      break;
    case 'flash':
    case 'blink':
    case 'beacon':
      out.scale *= 1 + (action === 'blink' ? 0.12 : 0.18) * bump(u * (action === 'blink' ? 3 : 1));
      break;
    case 'wobble':
      out.tiltZ += 0.18 * ring(u, 3);
      break;
    case 'chime':
      out.tiltZ += 0.06 * ring(u, 7);
      out.scale *= 1 + 0.04 * bump(u);
      break;
    case 'shake':
      out.tiltZ += 0.12 * ring(u, 5);
      out.tiltX += 0.06 * ring(u, 4);
      break;
    case 'puff':
      // Squeezes down, then springs back with a little overshoot.
      out.squash *= u < 0.4 ? 1 - 0.14 * bump(u / 0.4) : 1 + 0.08 * ring((u - 0.4) / 0.6, 1.5);
      break;
  }
  return out;
}

export const actionU = (t: number, cueT: number) => (t - cueT) / ACTION_SECONDS;
