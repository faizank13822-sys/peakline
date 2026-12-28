/** One path-based rail for everything that slides: bars, boxes, balconies, roof edges and logs. */
import { DT, G, RAIL, RIDE } from '../config';
import type { RailLink } from '../judge/judge';
import { airLink, startAir } from './air';
import { addScaled, approach, clamp, copy, cross, dot, hash2, len, norm, rotate, scale, set, signedAngle, v3, type V3 } from './math';
import type { World } from './sim';
import type { Rail } from './surface';
import { BTN, type InputFrame, type RailState, type SimState } from './types';

const HALF = Math.PI / 2;
const t = v3(), pt = v3(), up = v3(), side = v3(), rel = v3(), fw = v3();

export const newRail = (): RailState => ({
  index: -1, id: '', s: 0, speed: 0, t: 0, turn: 0, turnTo: 0, start: 0, quarters: 0, balance: 0, balV: 0, hold: 0, dir: 0, sw: false, off: v3(),
});

/** Point and direction at distance s along a rail. */
export function railPoint(r: Rail, s: number, point: V3, tangent: V3): void {
  let i = 1;
  while (i < r.cum.length - 1 && r.cum[i] < s) i++;
  const a = r.pts[i - 1], b = r.pts[i], l = r.cum[i] - r.cum[i - 1], k = clamp((s - r.cum[i - 1]) / l, 0, 1);
  set(point, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
  set(tangent, (b.x - a.x) / l, (b.y - a.y) / l, (b.z - a.z) / l);
}

export function tryRail(w: World, s: SimState): boolean {
  const rails = w.course.rails;
  for (let i = 0; i < rails.length; i++) {
    const r = rails[i], a0 = r.pts[0], a1 = r.pts[r.pts.length - 1];
    if (s.p.z > a0.z + 1 || s.p.z < a1.z - 1) continue;
    for (let k = 1; k < r.pts.length; k++) {
      const a = r.pts[k - 1], b = r.pts[k], l = r.cum[k] - r.cum[k - 1];
      set(t, (b.x - a.x) / l, (b.y - a.y) / l, (b.z - a.z) / l);
      set(rel, s.p.x - a.x, s.p.y - a.y, s.p.z - a.z);
      const along = dot(rel, t);
      if (along < -0.3 || along > l) continue;
      addScaled(rel, t, -along);
      const reach = Math.max(0, len(rel) - r.half);
      if (reach > RAIL.snap || rel.y < -0.22) continue;
      const speed = dot(s.v, t);
      const vy = s.v.y - t.y * speed;
      if (vy > 0.45) continue;
      const hv = Math.sqrt(s.v.x * s.v.x + s.v.z * s.v.z), ht = Math.sqrt(t.x * t.x + t.z * t.z);
      if (hv < 1 || (s.v.x * t.x + s.v.z * t.z) / (hv * ht) < Math.cos(RAIL.angle)) continue;
      mount(w, s, i, r.cum[k - 1] + Math.max(0, along), speed);
      return true;
    }
  }
  return false;
}

function mount(w: World, s: SimState, index: number, at: number, speed: number): void {
  const r = w.course.rails[index], o = s.air;
  s.line.push(airLink(w, s, true, r.id));
  s.stats.bestAir = Math.max(s.stats.bestAir, o.t);
  const g = s.rail = newRail();
  g.index = index; g.id = r.id; g.s = at; g.speed = speed;
  railPoint(r, at, pt, t);
  set(g.off, s.p.x - pt.x, s.p.y - pt.y, s.p.z - pt.z);
  const yaw = o.yaw0 + o.spin + (o.sw ? Math.PI : 0), q = Math.round(yaw / HALF);
  g.turnTo = q; g.start = q; g.turn = yaw / HALF;
  g.sw = ((q % 4) + 4) % 4 === 2;
  cross(side, t, set(up, 0, 1, 0)); norm(side, 1, 0, 0);
  g.balance = clamp(dot(s.v, side) * 0.06 + (yaw / HALF - q) * 0.35 + (hash2(s.tick, index, s.rand) - 0.5) * 0.16, -0.5, 0.5);
  s.mode = 'rail'; s.modeT = 0; s.load = 0;
  s.events.push({ type: 'railOn', id: r.id });
}

export function railLink(s: SimState): RailLink {
  const g = s.rail;
  return { kind: 'rail', id: g.id, seconds: g.t, quarters: g.quarters, sideways: Math.abs(g.start) % 2 === 1, sw: g.sw, d: -s.p.z };
}

export function stepRail(w: World, s: SimState, inp: InputFrame): void {
  const g = s.rail, r = w.course.rails[g.index];
  s.modeT += DT; g.t += DT;
  railPoint(r, g.s, pt, t);
  g.speed += (-G * t.y - RAIL.friction * G) * DT;
  g.s += g.speed * DT;
  const over = g.s >= r.total;
  railPoint(r, Math.min(g.s, r.total), pt, t);
  cross(side, t, set(up, 0, 1, 0)); norm(side, 1, 0, 0);
  cross(up, side, t); norm(up);

  // Short taps shift balance. Holding on turns the slide by a quarter.
  const steer = inp.steer / 127, dir = Math.abs(steer) > 0.4 ? Math.sign(steer) : 0;
  if (dir !== 0) {
    if (g.hold === 0) g.balV += dir * RAIL.nudge * 1.9;
    g.hold += DT;
    if (g.hold > RAIL.tap && Math.abs(g.turnTo - g.turn) < 0.12) {
      g.turnTo -= dir; g.quarters++; g.dir = -dir;
      g.balV += (hash2(s.tick, 7, s.rand) - 0.5) * 0.7;
      g.hold = RAIL.tap - 0.14;
    }
  } else g.hold = 0;
  g.turn = approach(g.turn, g.turnTo, DT / RAIL.quarter);
  const wide = r.half > 0.2 ? 0.45 : 1;
  const sway = Math.sin(g.t * 2.3 + (s.rand % 7)) * RAIL.noise * 0.35;
  g.balV += (g.balance * RAIL.drift * 2.4 + sway) * wide * DT;
  g.balV *= Math.exp(-2.4 * DT);
  g.balance += g.balV * DT;

  scale(g.off, Math.exp(-16 * DT));
  s.p.x = pt.x + g.off.x; s.p.y = pt.y + g.off.y; s.p.z = pt.z + g.off.z;
  copy(s.v, t); scale(s.v, g.speed);
  copy(s.n, up);
  copy(s.f, t); rotate(s.f, up, g.turn * HALF);

  if ((inp.btn & BTN.pop) !== 0) s.load = Math.min(1, s.load + DT / 0.35);
  const popped = (inp.btn & BTN.pop) === 0 && (s.prevBtn & BTN.pop) !== 0;
  const fell = Math.abs(g.balance) > 1;
  if (over || popped || fell || g.speed < 0.6) leave(w, s, popped, fell);
}

function leave(w: World, s: SimState, popped: boolean, fell: boolean): void {
  const g = s.rail;
  s.line.push(railLink(s));
  const boost = popped ? RIDE.railPop * (0.55 + 0.45 * s.load) : 0;
  addScaled(s.v, up, boost);
  if (fell) addScaled(s.v, side, Math.sign(g.balance) * 1.5);
  s.railCool = fell ? 0.6 : 0.25;
  s.events.push({ type: 'railOff', id: g.id, fell });
  copy(fw, t); rotate(fw, up, g.turn * HALF);
  let yaw = signedAngle(t, fw, up);
  if (Math.abs(Math.abs(yaw) - HALF) < 0.2) yaw = Math.sign(yaw) * HALF;
  startAir(w, s, 'rail', g.id, true, yaw);
}
