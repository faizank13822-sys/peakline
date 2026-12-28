/**
 * Rotation in the air. Two counters, flip and spin, build the pose:
 * takeoff frame, then the flip about an axis fixed at the lip, then the spin about the body.
 */
import { AIR, DT, G, PIPE, RIDE } from '../config';
import type { AirLink } from '../judge/judge';
import {
  addScaled, approach, clamp, copy, flatten, len, norm, qAxis, qFrame, qMul, quat, rotate, scale, set, signedAngle, v3,
  type Quat,
} from './math';
import { touchdown } from './landing';
import { tryRail } from './rail';
import type { World } from './sim';
import { crash } from './crash';
import { BTN, type AirState, type Axis, type FeatureType, type InputFrame, type SimState } from './types';

const PI2 = Math.PI * 2, DEG = 180 / Math.PI;
const a = v3(), b = v3();
const q1 = quat(), q2 = quat(), q3 = quat();
const contact = { dist: 0, n: v3(0, 1, 0), snow: 0 as 0 | 1 | 2, form: -1, pipe: -1 };

export const newAir = (): AirState => ({
  t: 0, axis: 'none', locked: false, late: false, dir: 0, spin: 0, spinRate: 0, flip: 0, flipRate: 0, ax: v3(1, 0, 0), up: v3(0, 1, 0),
  yaw0: 0, sw: false, kind: 'snow', feature: '', fromRail: false, peak: 0, apexY: 0, grabT: [0, 0, 0], grabBest: [0, 0, 0], grab: -1,
  tilt: 0, help: 0, helpSpin: 0, helpFlip: 0, takeoffD: 0, pipeSide: 0, landT: 1, landX: 0, landY: 0, landZ: 0, landN: v3(0, 1, 0),
});

/** Leave the snow or a rail. v already holds the launch velocity. */
export function startAir(w: World, s: SimState, kind: FeatureType, feature: string, fromRail: boolean, yawFromRail = 0): void {
  const o = s.air = newAir();
  s.mode = 'air'; s.modeT = 0;
  s.butter = 0;
  o.kind = kind; o.feature = feature; o.fromRail = fromRail;
  o.takeoffD = -s.p.z;
  copy(o.up, s.n);
  copy(a, s.v); flatten(a, s.n);
  if (len(a) < 0.5) copy(a, s.f); else norm(a);
  const yaw = fromRail ? yawFromRail : signedAngle(a, s.f, s.n);
  o.sw = Math.abs(yaw) > Math.PI / 2 + 0.05;
  o.yaw0 = o.sw ? yaw - Math.sign(yaw) * Math.PI : yaw;
  if (kind === 'pipe') { o.pipeSide = s.n.x < 0 ? 1 : -1; copy(s.f, a); if (o.sw) scale(s.f, -1); }
  o.apexY = s.p.y;
  lockAxis(s, true);
  predict(w, s);
  s.events.push({ type: 'takeoff', kind, pop: s.load });
  s.load = 0;
}

/** Decide the axis from the keys held around the lip. */
function lockAxis(s: SimState, atLip: boolean): void {
  const o = s.air, now = s.tick, back = Math.round(AIR.preLip / DT);
  const since = atLip ? now - back : now - Math.round(AIR.postLip / DT) - back;
  const l = s.last;
  const on = (t: number) => t >= since;
  // A tuck or brake held since long before the lip is riding, not a trick. A fresh press is a flip.
  const fresh = (t0: number) => t0 >= now - Math.round(0.6 / DT) - Math.round(o.t / DT);
  const left = on(l.l) && l.l >= l.r, right = on(l.r) && !left;
  const back2 = on(l.s) && fresh(s.since.s), front = on(l.w) && fresh(s.since.w) && !back2;
  const al = on(l.al), ar = on(l.ar) && !al;
  const spin = left ? 1 : right ? -1 : 0;
  let axis: Axis = 'none';
  if (al || ar) axis = spin ? 'flat' : 'side';
  else if (back2) axis = spin ? 'cork' : 'back';
  else if (front) axis = spin ? 'bio' : 'front';
  else if (spin) axis = 'spin';
  if (axis === 'none') return;
  setAxis(o, axis, spin, al ? 1 : ar ? -1 : 0);
}

/** Flip axis in the body frame: x right, y up, z behind. Positive turns the head the named way. */
function setAxis(o: AirState, axis: Axis, spin: number, side: number): void {
  const k = AIR.tilt, sn = Math.sin(k), cs = Math.cos(k);
  o.axis = axis;
  if (spin) o.dir = spin;
  if (o.sw) side = -side;
  if (axis === 'back') set(o.ax, 1, 0, 0);
  else if (axis === 'front') set(o.ax, -1, 0, 0);
  else if (axis === 'cork') set(o.ax, cs, 0, spin * sn);
  else if (axis === 'bio') set(o.ax, -cs, 0, spin * sn);
  else if (axis === 'side') set(o.ax, 0, 0, side);
  else if (axis === 'flat') set(o.ax, 0, spin * sn, side * cs);
}
const hasFlip = (x: Axis) => x !== 'spin' && x !== 'none';
const hasSpin = (x: Axis) => x === 'spin' || x === 'cork' || x === 'bio' || x === 'flat';

/** World orientation of the rider in the air. */
export function airPose(out: Quat, s: SimState): Quat {
  const o = s.air;
  copy(a, s.v);
  if (o.kind !== 'pipe') a.y = 0;
  flatten(a, o.up);
  if (len(a) < 0.2) { copy(a, s.f); flatten(a, o.up); }
  norm(a, 0, 0, -1);
  if (o.sw) scale(a, -1);
  if (o.kind === 'pipe') copy(a, s.f);
  qFrame(q1, a, o.up);
  qAxis(q2, o.ax.x, o.ax.y, o.ax.z, hasFlip(o.axis) ? o.flip : 0);
  qAxis(q3, 0, 1, 0, o.yaw0 + o.spin);
  qMul(out, q1, q2);
  return qMul(out, out, q3);
}

const near = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
/** Fly the rider's arc forward to find where and when they touch down. */
export function predict(w: World, s: SimState): void {
  const o = s.air, h = 1 / 30;
  near.x = s.p.x; near.y = s.p.y; near.z = s.p.z; near.vx = s.v.x; near.vy = s.v.y; near.vz = s.v.z;
  let t = 0, prev = 1;
  for (let i = 0; i < 270; i++) {
    const px = near.x, py = near.y, pz = near.z;
    const drag = AIR.drag * Math.sqrt(near.vx * near.vx + near.vy * near.vy + near.vz * near.vz);
    near.vx -= near.vx * drag * h; near.vy -= (G + near.vy * drag) * h; near.vz -= near.vz * drag * h;
    near.x += near.vx * h; near.y += (near.vy + G * h * 0.5) * h; near.z += near.vz * h;
    t += h;
    w.course.probe(near.x, near.y, near.z, contact);
    if (contact.dist <= 0 && t > 0.06) {
      const k = prev / Math.max(1e-6, prev - contact.dist);
      o.landT = Math.max(0.02, t - h + h * k);
      o.landX = px + (near.x - px) * k; o.landY = py + (near.y - py) * k; o.landZ = pz + (near.z - pz) * k;
      copy(o.landN, contact.n);
      return;
    }
    prev = Math.max(contact.dist, 1e-3);
  }
  o.landT = 9; set(o.landN, 0, 1, 0);
}

export function stepAir(w: World, s: SimState, inp: InputFrame): void {
  const o = s.air, opt = w.opt;
  o.t += DT; s.modeT += DT; s.stats.airtime += DT;
  const steer = -inp.steer / 127; // left positive, like the spin counter
  const flipB = (inp.btn & BTN.brake) !== 0, flipF = (inp.btn & BTN.tuck) !== 0;
  const flipL = (inp.btn & BTN.flipL) !== 0, flipR = (inp.btn & BTN.flipR) !== 0;

  // Keep listening just after the lip, then lock.
  if (!o.locked) {
    if (o.t <= AIR.postLip + 1e-6) lockAxis(s, false);
    else {
      if (o.axis !== 'none') o.locked = true;
      else {
        // Nothing chosen at the lip: the first key pressed in the air picks a plain spin or flip.
        const freshF = flipF && s.since.w >= s.tick - 3, freshB = flipB && s.since.s >= s.tick - 3;
        if (freshB || freshF || flipL || flipR) setAxis(o, flipL || flipR ? 'side' : freshB ? 'back' : 'front', 0, flipL ? 1 : -1);
        else if (Math.abs(steer) > 0.35) setAxis(o, 'spin', Math.sign(steer), 0);
        if (o.axis !== 'none') { o.locked = true; o.late = true; }
      }
    }
  }

  const k = o.late ? AIR.lateFactor : 1;
  // Spin counter.
  let target = 0;
  if (hasSpin(o.axis)) {
    const sign = Math.sign(o.spinRate) || o.dir;
    if (Math.abs(steer) > 0.15) target = o.t > 0.25 && Math.sign(steer) !== sign ? sign * AIR.spin * 0.06 : steer * AIR.spin * k;
    else target = sign * Math.min(Math.abs(o.spinRate), AIR.spin * AIR.open);
  } else if (o.fromRail && Math.abs(steer) <= 0.15) {
    // Off a rail sideways with nothing pressed: square up to the nearest way of riding.
    const total = o.yaw0 + o.spin, want = Math.round(total / Math.PI - 0.0001) * Math.PI - total;
    target = clamp(want * 9, -4.6, 4.6);
  }
  o.spinRate = approach(o.spinRate, target, AIR.spin / AIR.rampTime * DT);

  // Flip counter.
  let flipT = 0;
  if (hasFlip(o.axis)) {
    const backish = o.axis === 'back' || o.axis === 'cork', frontish = o.axis === 'front' || o.axis === 'bio';
    const side = flipL || flipR;
    const go = backish ? flipB : frontish ? flipF : side;
    const against = backish ? flipF : frontish ? flipB : false;
    flipT = go ? AIR.flip * k : against ? AIR.flip * 0.04 : Math.min(o.flipRate, AIR.flip * AIR.open);
  }
  o.flipRate = approach(o.flipRate, flipT, AIR.flip / AIR.rampTime * DT);

  // Leaning the body without a real rotation: shown, never scored.
  const lean = hasFlip(o.axis) && !hasSpin(o.axis) ? steer : o.axis === 'spin' ? (flipB ? 1 : flipF ? -1 : 0) : 0;
  o.tilt = approach(o.tilt, lean, DT * 3);

  landingHelp(s, opt.help, Math.abs(steer) > 0.15, flipB || flipF || flipL || flipR);
  o.spin += o.spinRate * DT;
  o.flip += o.flipRate * DT;
  if (!o.fromRail) o.yaw0 *= Math.exp(-3.5 * DT);

  // Grabs: the most recent key wins the hand.
  const g: -1 | 0 | 1 | 2 = inp.btn & BTN.grab1 ? 0 : inp.btn & BTN.grab2 ? 1 : inp.btn & BTN.grab3 ? 2 : -1;
  if (g !== o.grab) { if (o.grab >= 0) o.grabT[o.grab as 0 | 1 | 2] = 0; o.grab = g; }
  if (g !== -1) { o.grabT[g] += DT; if (o.grabT[g] > o.grabBest[g]) o.grabBest[g] = o.grabT[g]; }

  // Flight.
  const sp = len(s.v), drag = AIR.drag * sp;
  s.v.x -= s.v.x * drag * DT; s.v.y -= (G + s.v.y * drag) * DT; s.v.z -= s.v.z * drag * DT;
  if (sp > RIDE.maxSpeed) scale(s.v, RIDE.maxSpeed / sp);
  if (o.kind === 'pipe') homeToWall(w, s);
  addScaled(s.p, s.v, DT);
  if (s.p.y > o.apexY) o.apexY = s.p.y;
  o.peak = Math.max(o.peak, s.p.y - w.course.height(s.p.x, s.p.z));

  if (s.tick % 4 === 0) predict(w, s); else o.landT = Math.max(0.01, o.landT - DT);
  // The whole body turns through the arc so it meets the landing square.
  const turn = Math.min(1, DT / Math.max(0.12, o.landT * 0.62));
  o.up.x += (o.landN.x - o.up.x) * turn; o.up.y += (o.landN.y - o.up.y) * turn; o.up.z += (o.landN.z - o.up.z) * turn;
  norm(o.up);
  if (o.kind === 'pipe') {
    copy(b, s.v); flatten(b, o.up);
    flatten(s.f, o.up); norm(s.f);
    if (len(b) > 0.4) {
      norm(b); if (o.sw) scale(b, -1);
      const ang = signedAngle(s.f, b, o.up);
      rotate(s.f, o.up, clamp(ang, -7 * DT, 7 * DT));
    }
  }

  const tree = w.course.hit(s.p.x, s.p.y - 0.2, s.p.z, 0.3);
  if (tree) { crash(w, s, tree.kind, sp, tree); return; }
  if (s.railCool <= 0 && tryRail(w, s)) return;
  w.course.probe(s.p.x, s.p.y, s.p.z, contact);
  if (contact.dist <= 0) {
    if (contact.dist < -1.1) { crash(w, s, 'wall', sp, null); return; }
    addScaled(s.p, contact.n, -contact.dist);
    touchdown(w, s, contact);
  }
}

function landingHelp(s: SimState, level: 'off' | 'normal' | 'high', spinHeld: boolean, flipHeld: boolean): void {
  const o = s.air, h = AIR.help[level];
  if (level === 'off' || o.landT > AIR.helpTime || o.t < 0.1) return;
  const left = Math.max(0.05, o.landT);
  if (hasFlip(o.axis) && (h.held || !flipHeld)) {
    const r = Math.round(o.flip / PI2) * PI2 - o.flip;
    if (Math.abs(r) < h.flip) o.flipRate = approach(o.flipRate, clamp(r / left, -7, 7), 70 * DT);
  }
  if ((hasSpin(o.axis) || o.yaw0 !== 0) && (h.held || !spinHeld)) {
    const total = o.yaw0 + o.spin, r = Math.round(total / Math.PI) * Math.PI - total;
    if (Math.abs(r) < h.spin) o.spinRate = approach(o.spinRate, clamp(r / left, -8, 8), 90 * DT);
  }
}

/** A light pull that brings pipe airs back over the wall instead of onto the deck. */
function homeToWall(w: World, s: SimState): void {
  const p = w.course.pipes[0], o = s.air;
  if (!p) return;
  const inside = (s.p.x - p.x) * o.pipeSide;
  const want = clamp((p.half - PIPE.homing - inside) / Math.max(0.25, o.landT), -3, 3) * o.pipeSide;
  s.v.x = approach(s.v.x, want, 6 * DT);
}

/** Freeze the air so far into a link for the judge. */
export function airLink(w: World, s: SimState, onRail: boolean, railId = ''): AirLink {
  const o = s.air;
  let spin = o.spin * DEG;
  // A pipe air turns through 180 degrees by itself, from riding up the wall to riding down it.
  if (o.kind === 'pipe' && Math.abs(spin) >= 90) spin += o.pipeSide * 180;
  return {
    kind: 'air', feature: o.kind, id: onRail ? railId : o.feature, spin, flip: o.flip * DEG, axis: o.axis, sw: o.sw,
    onRail, offRail: o.fromRail, air: o.t, peak: Math.max(0, o.peak),
    grabs: o.grabBest.map((hold, i) => ({ id: w.opt.grabs[i], hold })).filter((g) => g.hold > 0), d: o.takeoffD,
  };
}

