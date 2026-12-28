import { describe, expect, test } from 'vitest';
import { bank, newJudge, scoreLine, settle, type AirLink, type Link, type RailLink } from '../src/judge/judge';
import { grade } from '../src/sim/landing';

const who = { discipline: 'ski' as const, goofy: false };
const air = (o: Partial<AirLink>): AirLink => ({ kind: 'air', feature: 'kicker', id: 'k', spin: 0, flip: 0, axis: 'spin', sw: false, onRail: false, offRail: false, air: 1.6, peak: 2.7, grabs: [], d: 0, ...o });
const cork = air({ spin: 720, flip: 360, axis: 'cork', air: 2.3, peak: 5.2, grabs: [{ id: 'Mute', hold: 1.2 }] });
const one = (l: Link[], outcome: 'clean' | 'sketchy' | 'crash' = 'clean', q = 0, run = newJudge()) => bank(scoreLine(run, l, who).total, outcome, q);

describe('every scoring example in the spec', () => {
  test('360', () => expect(one([air({ spin: 360 })])).toBe(3772));
  test('360 with a 0.2 s grab', () => expect(one([air({ spin: 360, grabs: [{ id: 'Mute', hold: 0.2 }] })])).toBe(3772));
  test('backflip', () => expect(one([air({ flip: 360, axis: 'back' })])).toBe(4186));
  test('cork 720 with a 1.2 s grab', () => expect(one([cork])).toBe(13794));
  test('cork 720 landed 45 degrees off', () => {
    const g = grade(45, 0, 5);
    expect(g.outcome).toBe('sketchy');
    expect(one([cork], g.outcome, g.q)).toBe(7514);
  });
  test('cork 720 third time in a row', () => {
    const run = newJudge();
    const id = (i: string) => ({ ...cork, id: i });
    settle(run, [id('a')], 'clean', 0, who); run.style = 0;
    settle(run, [id('b')], 'clean', 0, who); run.style = 0;
    expect(settle(run, [id('c')], 'clean', 0, who).points).toBe(5818);
  });
  test('crash', () => expect(one([cork], 'crash', 2)).toBe(0));
  test('switch double cork 1080, two grabs, style 60', () => {
    const run = newJudge(); run.style = 60;
    expect(one([air({ spin: 1080, flip: 720, axis: 'cork', sw: true, air: 3.3, peak: 9.5, grabs: [{ id: 'Mute', hold: 1.2 }, { id: 'Safety', hold: 0.6 }] })], 'clean', 0, run)).toBe(44676);
  });
  test('270 on, rail, 270 off', () => {
    const rail: RailLink = { kind: 'rail', id: 'r', seconds: 2, quarters: 1, sideways: true, sw: false, d: 5 };
    const line = [air({ spin: 270, air: 0.7, peak: 1.0, onRail: true, id: 'r', feature: 'snow' }), rail, air({ spin: 270, air: 0.7, peak: 0.8, offRail: true, id: 'r', feature: 'rail' })];
    expect(one(line)).toBe(10399);
  });
});

describe('repeat rules', () => {
  test('repeat memory pays 100, 65, 40, 25 percent and forgets after three other tricks', () => {
    const run = newJudge();
    const t = (i: number, o: Partial<AirLink> = {}) => air({ spin: 360, id: `k${i}`, ...o });
    const rep = (l: AirLink) => { const r = scoreLine(run, [l], who).links[0].repeat; settle(run, [l], 'clean', 0, who); return r; };
    expect([rep(t(1)), rep(t(2)), rep(t(3)), rep(t(4)), rep(t(5))]).toEqual([1, 0.65, 0.4, 0.25, 0.25]);
    rep(t(6, { spin: -360 })); rep(t(7, { flip: 360, spin: 0, axis: 'back' })); rep(t(8, { sw: true }));
    expect(rep(t(9))).toBe(1);
  });
  test('more degrees or another grab is still the same trick, other changes are not', () => {
    const key = (o: Partial<AirLink>) => scoreLine(newJudge(), [air(o)], who).links[0].reading.key;
    const base = key({ spin: 360 });
    expect(key({ spin: 720 })).toBe(base);
    expect(key({ spin: 360, grabs: [{ id: 'Mute', hold: 1 }] })).toBe(base);
    expect(key({ spin: -360 })).not.toBe(base);
    expect(key({ spin: 360, sw: true })).not.toBe(base);
    expect(key({ spin: 360, feature: 'natural' })).not.toBe(base);
    expect(key({ spin: 360, flip: 360, axis: 'cork' })).not.toBe(base);
  });
  test('one kicker hit four times pays 100, 50, 25 and 0 percent', () => {
    const run = newJudge(), hits: number[] = [];
    for (let i = 0; i < 4; i++) {
      const s = scoreLine(run, [cork], who);
      hits.push(s.links[0].hit);
      const r = settle(run, [cork], 'clean', 0, who);
      if (i === 3) expect(r.points).toBe(0);
    }
    expect(hits).toEqual([1, 0.5, 0.25, 0]);
  });
  test('a crash does not use up a hit or enter the repeat memory', () => {
    const run = newJudge();
    settle(run, [cork], 'crash', 2, who);
    const s = scoreLine(run, [cork], who).links[0];
    expect([s.hit, s.repeat]).toEqual([1, 1]);
  });
  test('plain hops need air and height, and a fresh patch of snow', () => {
    const run = newJudge();
    const hop = (d: number, o: Partial<AirLink> = {}) => air({ feature: 'snow', id: '', spin: 360, air: 1, peak: 1.2, d, ...o });
    expect(settle(run, [hop(100, { air: 0.8 })], 'clean', 0, who).points).toBe(0);
    expect(settle(run, [hop(100, { peak: 0.9 })], 'clean', 0, who).points).toBe(0);
    expect(settle(run, [hop(100)], 'clean', 0, who).points).toBeGreaterThan(0);
    expect(settle(run, [hop(110)], 'clean', 0, who).points).toBe(0);
    expect(settle(run, [hop(116)], 'clean', 0, who).points).toBeGreaterThan(0);
  });
});

test('style meter: +25 clean and new, +12 sketchy, -15 repeat, halved by a crash', () => {
  const run = newJudge();
  settle(run, [air({ spin: 360, id: 'a' })], 'clean', 0, who); expect(run.style).toBe(25);
  settle(run, [air({ spin: -360, id: 'b' })], 'sketchy', 0.3, who); expect(run.style).toBe(37);
  settle(run, [air({ spin: 360, id: 'c' })], 'clean', 0, who); expect(run.style).toBe(22);
  settle(run, [cork], 'crash', 2, who); expect(run.style).toBe(11);
});

test('the featured trick doubles once, and only when clean', () => {
  const f = { ...who, featured: { label: 'CORK 720', family: 'cork', spin: 720, inversions: 1, sw: false } };
  const run = newJudge();
  settle(run, [cork], 'sketchy', 0.2, f); expect(run.featuredDone).toBe(false);
  const fresh = newJudge();
  const r = settle(fresh, [cork], 'clean', 0, f);
  expect(r.points).toBe(Math.round(11560 * 2 * 1.15 + 500));
  expect(settle(fresh, [{ ...cork, id: 'z' }], 'clean', 0, f).doubled).toBe(false);
});

test('landing limits', () => {
  expect(grade(15, 25, 15).outcome).toBe('clean');
  expect(grade(15.1, 0, 0).outcome).toBe('sketchy');
  expect(grade(0, 25.1, 0).outcome).toBe('sketchy');
  expect(grade(0, 0, 15.1).outcome).toBe('sketchy');
  expect(grade(75, 55, 20).outcome).toBe('sketchy');
  expect(grade(75.1, 0, 0).outcome).toBe('crash');
  expect(grade(0, 55.1, 0).outcome).toBe('crash');
  expect(grade(0, 0, 20.1).outcome).toBe('crash');
  expect(grade(45, 0, 0).q).toBeCloseTo(0.5);
});
