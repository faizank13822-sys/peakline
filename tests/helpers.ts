import { buildPark, seg, kick, type Park, type ParkDef } from '../src/parks/builder';
import { lastLight } from '../src/parks/last-light';
import { createState, step, type World } from '../src/sim/sim';
import type { KickerSize } from '../src/config';
import type { InputFrame, SimEvent, SimOptions, SimState } from '../src/sim/types';

export const OPT: SimOptions = { seed: 1, help: 'normal', discipline: 'ski', goofy: false, grabs: ['Safety', 'Mute', 'Japan'] };
const cache = new Map<string, Park>();
export function park(def: ParkDef): Park {
  let p = cache.get(def.id);
  if (!p) cache.set(def.id, p = buildPark(def));
  return p;
}
export const world = (def: ParkDef = lastLight, opt: Partial<SimOptions> = {}): World => ({ course: park(def).course, opt: { ...OPT, ...opt } });

/** A straight test hill with one kicker of the given size. */
export function kickerHill(size: KickerSize): ParkDef {
  return {
    ...lastLight, id: `test-${size}`, track: [seg(120, 12), seg(20, 8), kick(size, 'k', 'Test'), seg(220, 7)], features: [],
    scenery: { ...lastLight.scenery, trees: () => 0, rocks: () => 0 },
  };
}

/** Put a rider on the snow at d with a given speed. */
export function placeAt(w: World, d: number, speed: number, u = 0): SimState {
  const s = createState(w), c = w.course, x = c.centre(d) + u;
  s.mode = 'ground';
  s.p = { x, y: c.height(x, -d), z: -d };
  const hit = c.probe(s.p.x, s.p.y, s.p.z, { dist: 0, n: { x: 0, y: 1, z: 0 }, snow: 0, form: -1, pipe: -1 });
  const k = Math.hypot(hit.n.y, hit.n.z);
  s.n = { ...hit.n };
  s.f = { x: 0, y: hit.n.z / k, z: -hit.n.y / k };
  s.v = { x: 0, y: s.f.y * speed, z: s.f.z * speed };
  return s;
}
/** Launch a rider from a kicker lip at an exact speed. */
export function launch(w: World, lip: number, speed: number, pop = 0): SimState {
  const s = placeAt(w, lip - 0.05, speed), f = w.course.forms.find((q) => Math.abs(q.d1 - lip) < 0.6)!;
  const a = f.lipAngle * Math.PI / 180;
  s.p.y = f.h[f.h.length - 1];
  s.f = { x: 0, y: Math.sin(a), z: -Math.cos(a) };
  s.n = { x: 0, y: Math.cos(a), z: Math.sin(a) };
  s.v = { x: 0, y: Math.sin(a) * speed + s.n.y * pop, z: -Math.cos(a) * speed + s.n.z * pop };
  s.form = w.course.forms.indexOf(f); s.feature = f.id; s.onLip = true;
  return s;
}
export function until(w: World, s: SimState, input: (s: SimState, t: number) => InputFrame, stop: (e: SimEvent, s: SimState) => boolean, maxT = 60): SimEvent | null {
  for (let i = 0; i < maxT * 120; i++) {
    step(w, s, input(s, i / 120));
    for (const e of s.events) if (stop(e, s)) return e;
  }
  return null;
}
export const idle = (): InputFrame => ({ steer: 0, btn: 0 });
