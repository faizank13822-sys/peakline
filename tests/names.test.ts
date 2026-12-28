import { expect, test } from 'vitest';
import { readAir } from '../src/judge/names';
import type { AirLink } from '../src/judge/judge';
import type { Axis } from '../src/sim/types';

const n = (axis: Axis, spin: number, flip: number, o: Partial<AirLink> = {}, board = false, goofy = false) =>
  readAir({ kind: 'air', feature: 'kicker', id: 'k', spin, flip, axis, sw: false, onRail: false, offRail: false, air: 2, peak: 3, grabs: [], d: 0, ...o }, board ? 'board' : 'ski', goofy).name;

test('ski names', () => {
  expect(n('cork', 1080, 720, { sw: true, grabs: [{ id: 'Mute', hold: 0.5 }] })).toBe('SWITCH DOUBLE CORK 1080 LEFT + MUTE');
  expect(n('back', 0, 360)).toBe('BACKFLIP');
  expect(n('back', 0, 725)).toBe('DOUBLE BACKFLIP');
  expect(n('front', 0, 350)).toBe('FRONTFLIP');
  expect(n('side', 0, 380)).toBe('SIDEFLIP');
  expect(n('bio', -720, 360)).toBe('BIO 720 RIGHT');
  expect(n('flat', 540, 360)).toBe('FLATSPIN 540 LEFT');
  expect(n('spin', 0, 0)).toBe('STRAIGHT AIR');
  expect(n('spin', 0, 0, { feature: 'snow' })).toBe('HOP');
  expect(n('spin', 200, 0)).toBe('180 LEFT');
  expect(n('spin', -1430, 0)).toBe('1440 RIGHT');
});
test('names describe the body, not the keys', () => {
  expect(n('cork', 720, 100)).toBe('720 LEFT');
  expect(n('cork', 40, 360)).toBe('BACKFLIP');
  expect(n('bio', 0, 355)).toBe('FRONTFLIP');
});
test('rails round to the nearest quarter', () => {
  expect(n('spin', 262, 0, { onRail: true })).toBe('270 ON');
  expect(n('spin', -95, 0, { offRail: true })).toBe('90 OFF');
  expect(n('spin', 20, 0, { onRail: true })).toBe('HOP');
});
test('snowboard names from stance', () => {
  expect(n('spin', 360, 0, {}, true)).toBe('FS 360');
  expect(n('spin', -360, 0, {}, true)).toBe('BS 360');
  expect(n('spin', 360, 0, {}, true, true)).toBe('BS 360');
  expect(n('spin', -540, 0, { sw: true }, true)).toBe('CAB 540');
  expect(n('spin', -180, 0, { sw: true }, true)).toBe('HALF CAB');
  expect(n('spin', 540, 0, { sw: true }, true)).toBe('SWITCH BS 540');
  expect(n('spin', 540, 0, { sw: true }, true, true)).toBe('CAB 540');
  expect(n('cork', -1080, 720, {}, true)).toBe('BS DOUBLE CORK 1080');
  expect(n('back', 0, 360, {}, true)).toBe('WILDCAT');
  expect(n('front', 0, 360, {}, true)).toBe('TAMEDOG');
});
test('no spin, flip and stance combination produces a broken name', () => {
  const axes: Axis[] = ['none', 'spin', 'back', 'front', 'side', 'cork', 'bio', 'flat'];
  for (const axis of axes) for (let spin = -1800; spin <= 1800; spin += 90) for (let flip = 0; flip <= 1440; flip += 180)
    for (const sw of [true, false]) for (const board of [true, false]) for (const goofy of [true, false]) {
      const s = n(axis, spin, flip, { sw }, board, goofy);
      expect(s).toMatch(/^[A-Z0-9 +]+$/);
      expect(s).not.toMatch(/ {2}|UNDEFINED|NAN/);
    }
});
