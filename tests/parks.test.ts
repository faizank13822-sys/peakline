import { describe, expect, test } from 'vitest';
import { PARKS } from '../src/parks/index';
import { handsOff, piper, tucker, type Bot } from '../src/sim/bots';
import { createState, step } from '../src/sim/sim';
import { ICE } from '../src/sim/types';
import { park, until, world } from './helpers';

const ride = (def: (typeof PARKS)[number], bot: Bot, max = 400) => {
  const w = world(def), s = createState(w), crashes: string[] = []; let still = 0, longest = 0;
  until(w, s, (q) => { still = Math.hypot(q.v.x, q.v.z) < 0.3 && q.mode === 'ground' ? still + 1 : 0; longest = Math.max(longest, still); return bot(w, q); }, (e) => { if (e.type === 'crash') crashes.push(`${e.reason} at ${(-s.p.z).toFixed(0)}`); return e.type === 'finish'; }, max);
  return { s, crashes, stuck: longest / 120 };
};

test('there are six parks, each complete', () => {
  expect(PARKS).toHaveLength(6);
  for (const p of PARKS) {
    expect(p.goals).toHaveLength(5);
    expect(p.medals[0]).toBeLessThan(p.medals[1]); expect(p.medals[1]).toBeLessThan(p.medals[2]);
    expect(new Set(p.goals.map((g) => g.id)).size).toBe(5);
  }
  expect(new Set(PARKS.map((p) => p.id)).size).toBe(6);
});

describe('every park', () => {
  for (const def of PARKS) {
    const kicks = def.track.filter((t) => t.t === 'kick').map((t) => (t as { id: string }).id);
    test(`${def.name}: hands off reaches the finish and lands every main jump`, () => {
      const { s, crashes, stuck } = ride(def, handsOff);
      expect(s.finished).toBe(true); expect(stuck).toBeLessThan(1);
      expect(crashes).toEqual([]);
      for (const id of kicks) expect(s.judge.hits[id], id).toBe(1);
    });
    test(`${def.name}: tucking the whole way reaches the finish`, () => {
      const { s, stuck } = ride(def, tucker);
      expect(s.finished).toBe(true); expect(stuck).toBeLessThan(1);
    });
    test(`${def.name}: ids are unique, features sit on the snow, nothing grows in the way`, () => {
      const c = park(def).course, ids = [...c.forms.filter((f) => f.feature).map((f) => f.id), ...new Set(c.rails.map((r) => r.id))];
      expect(new Set(ids).size).toBe(ids.length);
      for (const r of c.rails) for (const p of r.pts) { const h = p.y - c.height(p.x, p.z); expect(h, r.id).toBeGreaterThan(0.1); expect(h, r.id).toBeLessThan(3); }
      for (const f of c.forms) for (const o of c.obstacles) { const d = -o.z; if (d > f.d0 && d < f.d1 + f.gap + 8) expect(Math.abs(o.x - c.centre(d) - f.u), `${o.kind} by ${f.id}`).toBeGreaterThan(f.hw + 1); }
    });
  }
});

test('Longshadow punishes a rider who never brakes', () => {
  const def = PARKS.find((p) => p.id === 'longshadow')!, w = world(def), s = createState(w); let far = 0;
  until(w, s, (q) => tucker(w, q), (e) => { if (e.type === 'takeoff' && s.air.feature === 'b2') far = 1; if (e.type === 'land' && far === 1) { far = -s.p.z; return true; } return false; }, 120);
  const f = w.course.forms.find((q) => q.id === 'b2')!;
  expect(far - f.d1).toBeGreaterThan(f.gap + f.landing * Math.cos(f.landAngle * Math.PI / 180));
});

test('the pipe carries speed from wall to wall and airs come back to the wall', () => {
  const def = PARKS.find((p) => p.id === 'ember-pipe')!, w = world(def), s = createState(w), p = w.course.pipes[0], bot = piper(() => ({ steer: 0, btn: 0 }));
  const lands: number[] = [], sides: number[] = [], peaks: number[] = [];
  until(w, s, (q) => { const i = bot(w, q); return i; }, (e) => { if (e.type === 'takeoff' && e.kind === 'pipe') sides.push(s.air.pipeSide); if (e.type === 'land' && e.scored && -s.p.z < p.d1 - 4) { lands.push(Math.abs(s.p.x - p.x)); peaks.push(s.stats.bestAir); } return e.type === 'finish'; }, 120);
  expect(lands.length).toBeGreaterThanOrEqual(4);
  for (const x of lands) { expect(x).toBeGreaterThan(p.half - 1.4); expect(x).toBeLessThanOrEqual(p.half); }
  for (let i = 1; i < 4; i++) expect(sides[i]).toBe(-sides[i - 1]);
  expect(s.judge.tricks.filter((t) => t.feature === 'pipe').length).toBeGreaterThanOrEqual(4);
});
test('pipe walls reach 86 degrees', () => {
  const p = park(PARKS.find((q) => q.id === 'ember-pipe')!).course.pipes[0];
  expect(p.max * 180 / Math.PI).toBeCloseTo(86);
});

test('ice is where the parks say it is', () => {
  const c = park(PARKS.find((q) => q.id === 'lantern-row')!).course, i = c.ice[0], d = (i.d0 + i.d1) / 2;
  expect(c.snowAt(0, d, -1)).toBe(ICE);
});
test('hitting a tree at speed is a crash, and the run goes on', () => {
  const def = PARKS.find((q) => q.id === 'hollow-pines')!, w = world(def), o = w.course.obstacles.find((q) => q.kind === 'tree' && -q.z > 900 && Math.abs(q.x - w.course.centre(-q.z)) < 22)!;
  const s = createState(w); s.mode = 'ground'; s.p = { x: o.x, y: w.course.height(o.x, o.z + 5), z: o.z + 5 }; s.v = { x: 0, y: -1, z: -12 };
  let hit = ''; for (let i = 0; i < 400; i++) { step(w, s, { steer: 0, btn: 0 }); for (const e of s.events) if (e.type === 'crash') hit = e.reason; }
  expect(hit).toBe('tree'); expect(s.finished).toBe(false); expect(['ground', 'air']).toContain(s.mode);
});
