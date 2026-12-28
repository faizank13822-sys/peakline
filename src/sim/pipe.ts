import { DT, PIPE } from '../config';
import { addScaled, dot, len, v3 } from './math';
import type { World } from './sim';
import type { SimState } from './types';

const dir = v3();

/** Angle of the wall under the rider: 0 on the flat bottom, 86 degrees at the lip. */
export function wallAngle(w: World, s: SimState): number {
  const p = w.course.pipes[0];
  if (!p) return 0;
  return Math.acos(Math.max(-1, Math.min(1, s.n.y * p.cos - s.n.z * p.sin)));
}

/** Riders pump the transitions. Legs loaded through the curve add a little more. */
export function pump(w: World, s: SimState): void {
  const a = wallAngle(w, s), sp = len(s.v);
  if (a < 0.16 || a > 1.35 || sp < 3 || sp > 21) return;
  dir.x = s.v.x / sp; dir.y = s.v.y / sp; dir.z = s.v.z / sp;
  // Only motion across the wall can be pumped, not a straight run down the bottom.
  const across = Math.sqrt(Math.max(0, 1 - dir.z * dir.z - 0.0));
  addScaled(s.v, dir, PIPE.pump * (1 + 0.8 * s.load) * across * DT);
}

/** Popping at the lip pushes up the wall, not out into the middle of the pipe. */
export function pipePop(w: World, s: SimState, amount: number): boolean {
  if (wallAngle(w, s) < 0.7) return false;
  const sp = len(s.v);
  if (sp < 1) return false;
  dir.x = s.v.x / sp; dir.y = s.v.y / sp; dir.z = s.v.z / sp;
  addScaled(s.v, dir, amount * 0.75);
  addScaled(s.v, s.n, amount * 0.12);
  return dot(s.v, s.n) > 0;
}
