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
