import { expect, test } from 'vitest';
import { lastLight } from '../src/parks/last-light';
import { LESSONS } from '../src/school';
import { createState, step } from '../src/sim/sim';
import { BTN, type InputFrame, type SimState } from '../src/sim/types';
import { park, world } from './helpers';

/** Ride a lesson with a plan and report whether it passed. */
function attempt(id: string, plan: (s: SimState, t: number) => InputFrame, max = 25): boolean {
  const l = LESSONS.find((q) => q.id === id)!, w = world(lastLight, { drop: l.drop }), s = createState(w, park(lastLight).at(l.at)), m = { a: 0, b: 0, c: 0 };
  for (let i = 0; i < max * 120; i++) { step(w, s, s.mode === 'gate' ? { steer: 0, btn: BTN.pop } : plan(s, i / 120)); if (l.check(s, s.events, m, 1 / 120) >= 1) return true; }
  return false;
}
const idle: InputFrame = { steer: 0, btn: 0 };
const near = (s: SimState, lip: number) => -s.p.z > lip - 2.4 && s.mode === 'ground' || s.mode === 'air';
const at = (id: string) => park(lastLight).course.forms.find((f) => f.id === id)!.d1;

test('every lesson can be passed by doing what it says', () => {
  expect(attempt('carve', (_s, t) => ({ steer: Math.sin(t * 1.6) > 0 ? 127 : -127, btn: 0 }))).toBe(true);
  expect(attempt('pop', (s) => ({ steer: 0, btn: s.mode === 'ground' && -s.p.z > at('k1') - 14 && -s.p.z < at('k1') - 0.35 ? BTN.pop : 0 }))).toBe(true);
  expect(attempt('spin', (s) => ({ steer: near(s, at('k1')) && s.air.t < 0.42 ? -127 : 0, btn: 0 }))).toBe(true);
  expect(attempt('grab', (s) => ({ steer: 0, btn: s.mode === 'air' && s.air.t > 0.3 && s.air.t < 1.3 ? BTN.grab1 : 0 }))).toBe(true);
  expect(attempt('cork', (s) => { const go = near(s, at('k2')); return { steer: go && s.air.t < 1.3 ? -127 : 0, btn: go && s.air.t < 0.66 ? BTN.brake : 0 }; })).toBe(true);
  expect(attempt('rail', () => idle)).toBe(true);
  expect(attempt('switch', (s) => ({ steer: near(s, at('k1')) && s.air.t < 0.09 ? -127 : 0, btn: 0 }))).toBe(true);
});
test('doing nothing passes none of the trick lessons', () => { for (const id of ['pop', 'spin', 'grab', 'cork', 'switch']) expect(attempt(id, () => idle), id).toBe(false); });
