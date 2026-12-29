/** Very simple riders, used by tests, tuning and the attract mode. */
import type { World } from './sim';
import { BTN, type InputFrame, type SimState } from './types';

export type Bot = (w: World, s: SimState) => InputFrame;
const drop: InputFrame = { steer: 0, btn: BTN.pop };
const none: InputFrame = { steer: 0, btn: 0 };
const tuck: InputFrame = { steer: 0, btn: BTN.tuck };

export const handsOff: Bot = (_w, s) => (s.mode === 'gate' ? drop : none);
export const tucker: Bot = (_w, s) => (s.mode === 'gate' ? drop : tuck);

/** Swings from wall to wall down a halfpipe. */
export const piper = (trick: (t: number) => InputFrame): Bot => {
  let side = 1;
  return (w, s) => {
    const p = w.course.pipes[0], d = -s.p.z, x = s.p.x - p.x;
    if (s.mode === 'gate') return drop;
    if (s.mode === 'air') { side = -s.air.pipeSide || side; return trick(s.air.t); }
    if (s.mode !== 'ground' || d < p.d0 + 2 || d > p.d1 - 16) return none;
    // Aim across the pipe at a steady angle, whichever way the skis are facing.
    const ax = s.v.x, az = Math.hypot(s.v.y, s.v.z), want = side * 0.9, have = Math.atan2(Math.abs(x) > p.flat + 2 ? Math.sign(ax) * Math.hypot(ax, s.v.y) : ax, az);
    if (Math.abs(x) > p.flat + 1.5 && Math.sign(x) === side) return { steer: 0, btn: BTN.pop };
    return { steer: Math.max(-127, Math.min(127, Math.round((want - have) * 260))), btn: 0 };
  };
};

/** Steers onto a sideways position on the run and holds it. Used to prove every feature can be reached. */
export const follow = (uAt: (d: number) => number): Bot => (w, s) => {
  if (s.mode === 'gate') return drop;
  if (s.mode !== 'ground' || s.onLip) return none;
  const c = w.course, d = -s.p.z, look = 4 + Math.hypot(s.v.x, s.v.z) * 0.55, u = s.p.x - c.centre(d), want = Math.atan2(c.centre(d + look) + uAt(d + look) - s.p.x, look), have = Math.atan2(s.v.x, -s.v.z);
  void u;
  return { steer: Math.max(-127, Math.min(127, Math.round((want - have) * 520))), btn: 0 };
};
