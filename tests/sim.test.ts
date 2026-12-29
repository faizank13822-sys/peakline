import { describe, expect, test } from 'vitest';
import { KICKERS, type KickerSize } from '../src/config';
import { handsOff, tucker } from '../src/sim/bots';
import { createState, step } from '../src/sim/sim';
import { BTN, type InputFrame } from '../src/sim/types';
import { PARKS } from '../src/parks/index';
import { idle, kickerHill, launch, placeAt, until, world } from './helpers';

describe('kicker speed windows', () => {
  for (const size of Object.keys(KICKERS) as KickerSize[]) {
    const k = KICKERS[size], def = kickerHill(size), w = world(def), lip = w.course.forms[0].d1;
    const run = k.length * Math.cos(k.landing * Math.PI / 180);
    for (const [label, kmh, pop] of [['low', k.window[0], 0], ['ideal', k.window[1], 0], ['ideal with full pop', k.window[1], 2], ['high with full pop', k.window[2], 2]] as const) {
      test(`${size}: ${label}, ${kmh} km/h lands on the slope`, () => {
        const s = launch(w, lip, kmh / 3.6, pop);
        const e = until(w, s, idle, (q) => q.type === 'land');
        const d = -s.p.z - lip;
        expect(d).toBeGreaterThan(k.gap - 0.6);
        expect(d).toBeLessThan(k.gap + run + 2);
        expect(e && e.type === 'land' && e.outcome).not.toBe('crash');
        if (label === 'ideal') {
          expect(e && e.type === 'land' && e.outcome).toBe('clean');
          expect(s.stats.bestAir).toBeGreaterThan({ small: 1.3, medium: 2, large: 2.9, huge: 3.8 }[size]);
          expect(s.stats.bestAir).toBeLessThan({ small: 1.9, medium: 2.6, large: 3.6, huge: 4.6 }[size]);
        }
      });
    }
    test(`${size}: the run-up does not jolt the rider`, () => {
      const s = placeAt(w, lip - 40, k.window[1] / 3.6);
      let worst = 0, last = { ...s.v };
      while (s.mode === 'ground') { step(w, s, idle()); const g = Math.hypot(s.v.x - last.x, s.v.y - last.y, s.v.z - last.z) * 120 / 9.81; last = { ...s.v }; if (s.mode === 'ground') worst = Math.max(worst, g); }
      expect(worst).toBeLessThan(4.2);
    });
  }
});

describe('tricks on purpose', () => {
  const trick = (size: KickerSize, keys: (t: number, landT: number) => InputFrame, board = false) => {
    const w = world(kickerHill(size), board ? { discipline: 'board' } : {}), k = KICKERS[size], lip = w.course.forms[0].d1;
    const s = placeAt(w, lip - 3, k.window[1] / 3.6 + 0.6);
    let t = -1;
    const e = until(w, s, (q) => { if (q.mode === 'air') t = q.air.t; return keys(t, q.air.landT); }, (q) => q.type === 'land', 10);
    if (!e || e.type !== 'land') throw new Error('never landed');
    return e;
  };
  test('a cork 720 with a grab on the medium kicker', () => {
    const e = trick('medium', (t) => ({ steer: t < 1.4 ? -127 : 0, btn: (t < 0.72 ? BTN.brake : 0) | (t > 0.5 && t < 1.7 ? BTN.grab2 : 0) }));
    expect(e.names).toEqual(['CORK 720 LEFT + MUTE']);
    expect(e.outcome).toBe('clean');
  });
  test('a backflip on the small kicker', () => {
    const e = trick('small', (t) => ({ steer: 0, btn: t < 0.75 ? BTN.brake : 0 }));
    expect(e.names).toEqual(['BACKFLIP']);
    expect(e.outcome).toBe('clean');
  });
  test('a frontflip needs a fresh press, a held tuck is just a tuck', () => {
    expect(trick('small', (t) => ({ steer: 0, btn: t < 0.75 ? BTN.tuck : 0 })).names).toEqual(['FRONTFLIP']);
    const w = world(kickerHill('small')), s = createState(w);
    const e = until(w, s, () => ({ steer: 0, btn: BTN.tuck }), (q) => q.type === 'land' && q.scored);
    expect(e && e.type === 'land' && e.names).toEqual(['STRAIGHT AIR']);
  });
  test('a 1080 on the medium and a 1440 on the large are reachable', () => {
    expect(trick('medium', (t) => ({ steer: t < 2.08 ? 127 : 0, btn: 0 })).names[0]).toMatch(/^(900|1080) RIGHT/);
    expect(trick('large', (t) => ({ steer: t < 2.9 ? 127 : 0, btn: 0 })).names[0]).toMatch(/^(1260|1440) RIGHT/);
  });
  test('a spin started late on a plain flip earns no spin', () => {
    const e = trick('medium', (t) => ({ steer: t > 0.4 && t < 1.5 ? 127 : 0, btn: t < 0.72 ? BTN.brake : 0 }));
    expect(e.names).toEqual(['BACKFLIP']);
  });
  test('a flip key pressed late on a plain spin earns no inversion', () => {
    const e = trick('medium', (t) => ({ steer: t < 0.62 ? 127 : 0, btn: t > 0.4 && t < 1.2 ? BTN.brake : 0 }));
    expect(e.names[0]).toMatch(/^\d+ RIGHT$/);
  });
  test('stopping half way through a flip is a crash', () => {
    const e = trick('small', (t) => ({ steer: 0, btn: t < 0.25 ? BTN.brake : BTN.tuck * (t > 0.3 ? 1 : 0) }));
    expect(e.outcome).toBe('crash');
    expect(e.points).toBe(0);
  });
});

describe('riding', () => {
  test('top speeds on a 14 degree slope', () => {
    const w = world(kickerHill('small'));
    w.course.profile = ((d: number) => -d * Math.tan(14 * Math.PI / 180)) as never;
    const f = w.course.forms; w.course.forms = []; w.course.index();
    const go = (btn: number) => { const s = placeAt(w, 0, 10); s.v = { x: 0, y: 0, z: -10 }; for (let i = 0; i < 120 * 60; i++) { step(w, s, { steer: 0, btn }); s.p.z = -10; s.p.x = 0; s.p.y = w.course.height(0, -10); } return Math.hypot(s.v.x, s.v.y, s.v.z) * 3.6; };
    const stand = go(0), tuck = go(BTN.tuck);
    w.course.forms = f; delete (w.course as { profile?: unknown }).profile; w.course.index();
    expect(stand).toBeGreaterThan(71); expect(stand).toBeLessThan(81);
    expect(tuck).toBeGreaterThan(97); expect(tuck).toBeLessThan(108);
  });
  test('braking stops the rider, and they stay stopped until asked', () => {
    const w = world(), s = placeAt(w, 20, 14);
    for (let i = 0; i < 120 * 5; i++) step(w, s, { steer: 0, btn: BTN.brake });
    expect(s.held).toBe(true);
    const at = { ...s.p };
    for (let i = 0; i < 120 * 60; i++) step(w, s, idle());
    expect(s.p).toEqual(at);
    for (let i = 0; i < 120 * 4; i++) step(w, s, { steer: 0, btn: BTN.tuck });
    expect(-s.p.z).toBeGreaterThan(-at.z + 5);
  });
  test('carving turns the way the key says', () => {
    const w = world(), s = placeAt(w, 420, 16);
    for (let i = 0; i < 90; i++) step(w, s, { steer: 127, btn: 0 });
    expect(s.p.x).toBeGreaterThan(0.5);
    const l = placeAt(w, 420, 16);
    for (let i = 0; i < 90; i++) step(w, l, { steer: -127, btn: 0 });
    expect(l.p.x).toBeLessThan(-0.5);
  });
  test('hiking carries the rider back above a kicker, never above the gate', () => {
    const w = world(), s = placeAt(w, 100, 0.2, 9);
    s.held = true;
    for (let i = 0; i < 120 * 12; i++) step(w, s, { steer: 0, btn: BTN.hike });
    expect(s.mode).toBe('hike');
    expect(-s.p.z).toBeLessThan(62);
    for (let i = 0; i < 120 * 60; i++) step(w, s, { steer: 0, btn: BTN.hike });
    expect(-s.p.z).toBeGreaterThanOrEqual(w.course.startD - 0.01);
    step(w, s, idle());
    expect(s.mode).toBe('ground'); expect(s.held).toBe(true);
  });
  test('leaving the park resets to safe ground and the run goes on', () => {
    const w = world(), s = placeAt(w, 420, 18, 30);
    s.v.x = 14; s.f = { x: 0.8, y: -0.1, z: -0.6 };
    const e = until(w, s, idle, (q) => q.type === 'bounds', 30);
    expect(e).not.toBeNull();
    for (let i = 0; i < 400; i++) step(w, s, idle());
    expect(s.mode).toBe('ground'); expect(s.finished).toBe(false);
  });
  test('a crash is about 1.2 s down, then the rider carries on', () => {
    const w = world(kickerHill('medium')), s = launch(w, w.course.forms[0].d1, 56 / 3.6);
    let down = 0;
    for (let i = 0; i < 120 * 8; i++) { step(w, s, { steer: 0, btn: s.mode === 'air' && s.air.t < 0.12 ? BTN.brake : 0 }); if (s.mode === 'crash') down++; }
    expect(s.stats.crashes).toBeGreaterThan(0);
    expect(down / 120).toBeGreaterThan(1.1); expect(down / 120).toBeLessThan(2);
    expect(s.finished).toBe(false);
    expect(Math.hypot(s.v.x, s.v.z)).toBeGreaterThan(3);
  });
});

test('the same inputs always give the same run and score', () => {
  const w = world();
  const play = () => {
    const s = createState(w); let r = 12345;
    let inp: InputFrame = { steer: 0, btn: BTN.pop };
    for (let i = 0; i < 120 * 70; i++) {
      if (i % 23 === 0) { r = (Math.imul(r, 1103515245) + 12345) >>> 0; inp = { steer: ((r >>> 8) % 255) - 127, btn: (r >>> 16) & 511 & ~BTN.brake }; }
      step(w, s, inp);
    }
    return s;
  };
  const a = play(), b = play();
  expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  expect(a.tick).toBe(8400);
});

test('standing still for 30 minutes does not end the run', () => {
  const w = world(), s = placeAt(w, 30, 8);
  for (let i = 0; i < 360; i++) step(w, s, { steer: 0, btn: BTN.brake });
  for (let i = 0; i < 120 * 60 * 30; i++) step(w, s, idle());
  expect(s.finished).toBe(false); expect(s.held).toBe(true); expect(s.mode).toBe('ground');
});

test('one kicker ridden four times in a real run pays 100, 50, 25 and 0 percent', () => {
  const w = world(kickerHill('small')), lip = w.course.forms[0].d1, s = createState(w), paid: number[] = [], notes: string[] = [];
  for (let i = 0; i < 4; i++) {
    const q = launch(w, lip, 41 / 3.6);
    q.judge = s.judge; q.judge.memory = []; q.judge.style = 0;
    const e = until(w, q, idle, (x) => x.type === 'land');
    if (e?.type === 'land') { paid.push(e.points); notes.push(e.notes.join()); }
  }
  const full = paid[0] - 500;
  expect(paid[1] - 500).toBeCloseTo(full * 0.5, -1);
  expect(paid[2] - 500).toBeCloseTo(full * 0.25, -1);
  expect(paid[3]).toBe(0);
  expect(notes).toEqual(['', '2ND HIT, 50%', '3RD HIT, 25%', 'FEATURE SPENT, 0%']);
});

test('crossing the line in the air banks the line before the run ends', () => {
  const w = world(), s = placeAt(w, w.course.finish - 6, 16);
  s.v.y += 6;
  s.p.y += 0.3; s.loose = 1;
  let landedFirst = false, landed = false;
  until(w, s, idle, (e) => { if (e.type === 'land') landed = true; if (e.type === 'finish') { landedFirst = landed; return true; } return false; }, 10);
  expect(s.finished).toBe(true); expect(landedFirst).toBe(true);
});

test('bots finish Last Light and land every jump', () => {
  for (const bot of [handsOff, tucker]) {
    const w = world(), s = createState(w); let crashes = 0;
    until(w, s, (q) => bot(w, q), (e) => { if (e.type === 'crash') crashes++; return e.type === 'finish'; }, 180);
    expect(s.finished).toBe(true); expect(crashes).toBe(0);
    expect(['k1', 'k2', 'k3'].every((id) => s.judge.hits[id] === 1)).toBe(true);
  }
});

describe('kind to new players', () => {
  const lastLight = PARKS.find((p) => p.id === 'last-light')!;
  test('holding a turn runs across the hill, never back up it', () => {
    for (const steer of [-127, 127]) for (const kmh of [12, 30, 60]) {
      const w = world(lastLight), s = placeAt(w, 470, kmh / 3.6); let worst = 0;
      for (let i = 0; i < 120 * 3 && s.mode === 'ground'; i++) { step(w, s, { steer, btn: 0 }); if (Math.hypot(s.v.x, s.v.z) > 1) worst = Math.max(worst, Math.abs(Math.atan2(s.v.x, -s.v.z))); }
      expect(worst).toBeLessThan(1.5);
    }
  });
  test('leaving the park puts you down level with where you left, already rolling', () => {
    const w = world(lastLight), s = placeAt(w, 470, 14); let left = 0;
    for (let i = 0; i < 120 * 30; i++) { step(w, s, { steer: -127, btn: 0 }); if (s.events.some((e) => e.type === 'bounds')) left = -s.p.z; if (s.events.some((e) => e.type === 'respawn')) break; }
    expect(left).toBeGreaterThan(0); expect(left + s.p.z).toBeLessThan(25);
    until(w, s, idle, (_e, q) => q.mode === 'ground', 2); for (let i = 0; i < 120; i++) step(w, s, idle()); expect(Math.hypot(s.v.x, s.v.z)).toBeGreaterThan(4);
  });
});
