import { BUTTER, DT } from '../config';
import { butterPoints } from '../judge/judge';
import { rotate } from './math';
import { BTN, type InputFrame, type SimState } from './types';

/** Press onto the nose or tail and spin slowly on the snow. Returns true while pressed. */
export function stepButter(s: SimState, inp: InputFrame, speed: number, canPress: boolean): boolean {
  const down = (inp.btn & BTN.butter) !== 0;
  if (down && canPress && (s.butter !== 0 || speed > BUTTER.minSpeed)) {
    s.butter = inp.btn & BTN.brake ? -1 : 1;
    s.butterT += DT;
    const turn = -inp.steer / 127 * BUTTER.spin * DT * Math.min(1, s.butterT * 5);
    s.butterYaw += turn;
    rotate(s.f, s.n, turn);
    return true;
  }
  if (s.butter !== 0) {
    if (s.butterT >= BUTTER.minTime) {
      const b = butterPoints(s.judge, Math.abs(s.butterYaw) * 180 / Math.PI);
      if (b.points > 0) s.events.push({ type: 'butter', name: b.name, points: b.points });
    }
    s.butter = 0;
  }
  s.butterT = 0; s.butterYaw = 0;
  return false;
}
