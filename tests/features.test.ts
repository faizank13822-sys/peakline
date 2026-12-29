import { describe, expect, test } from 'vitest';
import { PARKS } from '../src/parks/index';
import { follow } from '../src/sim/bots';
import { park, placeAt, until, world } from './helpers';

/** Ride at one feature from a run-up at a few speeds and report the best thing that happened. */
function tryFeature(def: (typeof PARKS)[number], id: string, d: number, u: number, rail: boolean): { reached: boolean; clean: boolean } {
  let reached = false, clean = false;
  for (const kmh of [38, 46, 54, 62, 72]) for (const back of [34, 48]) {
    if (clean) break;
    const w = world(def), s = placeAt(w, Math.max(3, d - back), kmh / 3.6, u), bot = follow(() => u); let on = false;
    until(w, s, (q) => bot(w, q), (e) => {
      if (rail && e.type === 'railOn' && e.id === id) on = true;
      if (!rail && e.type === 'takeoff' && s.air.feature === id) on = true;
      if (on) reached = true;
      if (e.type === 'land' && on) { if (e.outcome !== 'crash') clean = true; return true; }
      return e.type === 'crash' || -s.p.z > d + 160;
    }, 16);
  }
  return { reached, clean };
}

describe('every feature can be hit and ridden away from', () => {
  for (const def of PARKS) {
    const c = park(def).course;
    for (const r of new Map(c.rails.map((q) => [q.id, q]).reverse() as [string, (typeof c.rails)[number]][]).values()) {
      const d = -r.pts[0].z, u = r.pts[0].x - c.centre(d);
      test(`${def.name}: ${r.name}`, () => expect(tryFeature(def, r.id, d, u, true)).toEqual({ reached: true, clean: true }));
    }
    for (const f of c.forms) {
      if (!f.feature || f.style === 'roof' && f.h[0] - c.nominal(f.u, f.d0) > 1) continue;
      test(`${def.name}: ${f.name}`, () => expect(tryFeature(def, f.id, f.style === 'roof' ? f.d0 : f.d1, f.u, false)).toEqual({ reached: true, clean: true }));
    }
  }
  test('Lantern Row: roof to roof', () => {
    const def = PARKS.find((p) => p.id === 'lantern-row')!, c = park(def).course;
    for (const [a, b] of [['roof1', 'roof2'], ['roof3', 'roof4'], ['roof4', 'roof5'], ['roof6', 'roof7']]) {
      const f = c.forms.find((q) => q.id === a)!; let made = false;
      for (const kmh of [40, 46, 52, 58, 64]) for (const hop of [false, true]) {
        const w = world(def), s = placeAt(w, a === 'roof4' ? f.d0 + 1 : f.d0 - 22, kmh / 3.6, f.u), bot = follow(() => f.u);
        until(w, s, (q) => { const i = bot(w, q), d = -q.p.z; return { ...i, btn: hop && d > f.d1 - 12 && d < f.d1 - 0.5 ? 16 : 0 }; }, (e) => { if (e.type === 'land' && s.feature !== b && c.forms[c.layer(s.p.x - c.centre(-s.p.z), -s.p.z)]?.id === b && e.outcome !== 'crash') made = true; return made || e.type === 'crash' || -s.p.z > f.d1 + 30; }, 10);
      }
      expect(made, `${a} to ${b}`).toBe(true);
    }
  });
});
