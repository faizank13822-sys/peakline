/** Very simple riders, used by tests, tuning and the attract mode. */
import type { World } from './sim';
import { BTN, type InputFrame, type SimState } from './types';

export type Bot = (w: World, s: SimState) => InputFrame;
const drop: InputFrame = { steer: 0, btn: BTN.pop };
const none: InputFrame = { steer: 0, btn: 0 };
const tuck: InputFrame = { steer: 0, btn: BTN.tuck };

export const handsOff: Bot = (_w, s) => (s.mode === 'gate' ? drop : none);
export const tucker: Bot = (_w, s) => (s.mode === 'gate' ? drop : tuck);
