/**
 * The whole run, one tick at a time: step(world, state, input) => state.
 * Same park, seed and inputs always give the same run and the same score.
 */
import { DT, RIDE } from '../config';
import { newJudge, settle, type RunSummary } from '../judge/judge';
import { newAir, stepAir } from './air';
import { crash, stepCrash } from './crash';
import { stepGround, stepHike } from './ground';
import { copy, flatten, len, norm, scale, set, v3 } from './math';
import { newRail, stepRail } from './rail';
import type { Course } from './surface';
import { BTN, type InputFrame, type SimOptions, type SimState } from './types';

export interface World { course: Course; opt: SimOptions }

const contact = { dist: 0, n: v3(0, 1, 0), snow: 0 as 0 | 1 | 2, form: -1, pipe: -1 };
export const NO_INPUT: InputFrame = { steer: 0, btn: 0 };

/** A fresh run in the start gate, or at another point down the park for lessons. */
export function createState(w: World, from?: number): SimState {
  const c = w.course, d = from ?? c.startD, x = c.centre(d);
  const s: SimState = {
    tick: 0, rand: w.opt.seed | 0, mode: 'gate', modeT: 0,
    p: v3(x, c.height(x, -d), -d), v: v3(), f: v3(0, 0, -1), n: v3(0, 1, 0),
    edge: 0, slip: 0, load: 0, loose: 0, snow: 0, tuck: 0, braking: false, held: false, form: -1, feature: '', onLip: false, inPipe: false,
    butter: 0, butterT: 0, butterYaw: 0,
    last: { l: -9999, r: -9999, w: -9999, s: -9999, al: -9999, ar: -9999 }, since: { w: -9999, s: -9999 }, prevBtn: 0,
    air: newAir(), rail: newRail(), railCool: 0, crashV: v3(), wobble: 0,
    safe: { p: v3(), f: v3(0, 0, -1) }, safeT: 0, bestD: d,
    line: [], judge: newJudge(), crossing: false, finished: false, finishT: 0,
    stats: { airtime: 0, topSpeed: 0, distance: 0, crashes: 0, bestAir: 0, moving: 0 },
    events: [],
  };
  c.probe(s.p.x, s.p.y, s.p.z, contact);
  copy(s.n, contact.n); s.snow = contact.snow;
  flatten(s.f, s.n); norm(s.f);
  copy(s.safe.p, s.p); copy(s.safe.f, s.f);
  return s;
}

export function step(w: World, s: SimState, raw: InputFrame): SimState {
  if (s.events.length) s.events.length = 0;
  const inp = s.finished ? NO_INPUT : raw;
  const c = w.course, t = s.tick, b = inp.btn, k = s.last;
  if (inp.steer < -25) k.l = t;
  if (inp.steer > 25) k.r = t;
  if (b & BTN.tuck) { if (k.w < t - 1) s.since.w = t; k.w = t; }
  if (b & BTN.brake) { if (k.s < t - 1) s.since.s = t; k.s = t; }
  if (b & BTN.flipL) k.al = t;
  if (b & BTN.flipR) k.ar = t;
  if (s.railCool > 0) s.railCool -= DT;
  if (s.wobble > 0) s.wobble = Math.max(0, s.wobble - DT);

  const ox = s.p.x, oy = s.p.y, oz = s.p.z;
  switch (s.mode) {
    case 'gate':
      s.modeT += DT;
      if (Math.abs(inp.steer) > 40 || b & (BTN.tuck | BTN.pop | BTN.brake)) {
        s.mode = 'ground'; s.modeT = 0;
        copy(s.v, s.f); scale(s.v, w.opt.drop ?? RIDE.dropSpeed);
        s.events.push({ type: 'drop' });
      }
      break;
    case 'ground': stepGround(w, s, inp); break;
    case 'air': stepAir(w, s, inp); break;
    case 'rail': stepRail(w, s, inp); break;
    case 'crash': stepCrash(w, s); break;
    case 'hike': stepHike(w, s, inp); break;
    case 'reset': stepReset(w, s); break;
  }
  s.prevBtn = b;
  s.tick++;

  const d = -s.p.z, sp = len(s.v);
  if (d > s.bestD) s.bestD = d;
  if (s.mode !== 'gate' && s.mode !== 'reset') {
    s.stats.distance += Math.sqrt((s.p.x - ox) ** 2 + (s.p.y - oy) ** 2 + (s.p.z - oz) ** 2);
    if (sp > s.stats.topSpeed) s.stats.topSpeed = sp;
    s.stats.moving += ((sp > 3 ? 1 : 0) - s.stats.moving) / Math.min(s.tick, 14400);
  }

  if (!s.finished && s.mode !== 'reset') {
    guard(w, s, d);
    if (d >= c.finish) {
      // In the air or on a rail, let them land and bank it first.
      if (s.mode === 'air' || s.mode === 'rail') s.crossing = true;
      else if (s.mode === 'ground' || s.mode === 'crash') {
        s.finished = true; s.finishT = 0; s.crossing = false;
        s.events.push({ type: 'finish' });
      }
    }
  } else if (s.finished) s.finishT += DT;
  return s;
}

/** Remember safe ground, and send riders who leave the park back to it. */
function guard(w: World, s: SimState, d: number): void {
  const c = w.course, u = s.p.x - c.centre(d);
  if (d < c.startD - 0.2 && s.mode === 'ground') {
    s.p.z = -c.startD;
    if (s.v.z > 0) s.v.z = 0;
  }
  const wall = c.shape.wall;
  if (wall && Math.abs(u) > wall && s.mode !== 'gate') {
    const side = Math.sign(u), into = s.v.x * side;
    s.p.x = c.centre(d) + side * wall;
    if (into > 0) {
      if (into > 6.5 && s.mode !== 'crash') crash(w, s, 'wall', into, null);
      s.v.x = -side * Math.min(1.5, into * 0.3);
    }
  }
  const out = Math.abs(u) > c.shape.bound || d > c.length + 190;
  if (out && s.mode !== 'gate') {
    settle(s.judge, s.line, 'crash', 1, w.opt);
    s.judge.crashes--;
    s.line = [];
    s.mode = 'reset'; s.modeT = 0;
    s.events.push({ type: 'bounds' });
    return;
  }
  s.safeT -= DT;
  if (s.mode === 'ground' && s.safeT <= 0 && !s.onLip && !s.inPipe && s.wobble <= 0 && s.n.y > 0.8) {
    // Away from the groomed run, the safe spot is level with the rider but back on the edge of it.
    const lim = Math.max(4, c.shape.half(d) * 0.8), at = Math.max(-lim, Math.min(lim, u)), x = c.centre(d) + at, y = c.height(x, s.p.z);
    s.safeT = 0.5;
    if (at !== u && (c.forms.some((f) => d > f.d0 - 4 && d < f.d1 + 3 && Math.abs(at - f.u) < f.hw + 1.5) || c.hit(x, y + 0.5, s.p.z, 1.4))) return;
    set(s.safe.p, x, at === u ? s.p.y : y, s.p.z);
    set(s.safe.f, c.bend(d), 0, -1);
  }
}

function stepReset(w: World, s: SimState): void {
  s.modeT += DT;
  if (s.modeT < 0.45) { s.p.x += s.v.x * DT * 0.5; s.p.z += s.v.z * DT * 0.5; return; }
  if (s.modeT < 0.5) {
    copy(s.p, s.safe.p); set(s.v, 0, 0, 0);
    w.course.probe(s.p.x, s.p.y, s.p.z, contact);
    copy(s.n, contact.n); copy(s.f, s.safe.f); flatten(s.f, s.n); norm(s.f);
    s.snow = contact.snow; s.inPipe = false; s.form = -1; s.feature = ''; s.onLip = false; s.loose = 0; s.load = 0;
    s.modeT = 0.5;
    s.events.push({ type: 'respawn' });
  }
  // Set down already rolling, so the run carries on.
  if (s.modeT > 0.75) { s.mode = 'ground'; s.modeT = 0; s.held = false; copy(s.v, s.f); s.v.x *= 5; s.v.y *= 5; s.v.z *= 5; }
}

export function summary(s: SimState): RunSummary {
  return {
    ...s.judge, topSpeed: s.stats.topSpeed, bestAir: s.stats.bestAir, airtime: s.stats.airtime,
    distance: s.stats.distance, finished: s.finished, moving: s.stats.moving,
  };
}
