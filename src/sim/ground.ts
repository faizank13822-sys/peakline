/** Riding on snow: gravity, edges, brakes, and the moment the ground falls away. */
import { DT, G, PIPE, RIDE, SNOW } from '../config';
import { startAir } from './air';
import { stepButter } from './butter';
import { crash } from './crash';
import { addScaled, approach, clamp, copy, cross, dot, flatten, len, norm, rotate, scale, set, signedAngle, smooth, v3 } from './math';
import { pipePop, pump, wallAngle } from './pipe';
import type { World } from './sim';
import { BTN, type FeatureType, type InputFrame, type SimState } from './types';

const contact = { dist: 0, n: v3(0, 1, 0), snow: 0 as 0 | 1 | 2, form: -1, pipe: -1 };
const dir = v3(), line = v3(), side = v3(), want = v3(), old = v3();
const TYPES = [SNOW.groomed, SNOW.powder, SNOW.ice];

/** Sideways bite of the edge: strong at small angles, slipping at large ones. */
export function gripCurve(slip: number): number {
  if (slip < RIDE.gripPeak) return slip / RIDE.gripPeak;
  if (slip < RIDE.gripHold) return 1;
  return 1 + (RIDE.gripSlip - 1) * smooth(RIDE.gripHold, 1.1, slip);
}

export function stepGround(w: World, s: SimState, inp: InputFrame): void {
  const c = w.course, snow = TYPES[s.snow];
  s.modeT += DT;
  // The skis run straight out of the hut, so nobody clips its posts.
  const steer = inp.steer / 127 * Math.min(1, 0.1 + Math.max(0, -s.p.z - 2) / 8), tuck = (inp.btn & BTN.tuck) !== 0;
  let speed = len(s.v);
  const wall = s.inPipe ? wallAngle(w, s) : 0;
  const wind = s.onLip || wall > 0.6;
  const d = -s.p.z;

  if (s.held) {
    set(s.v, 0, 0, 0);
    s.edge = approach(s.edge, steer * 0.4, DT * 3);
    s.load = 0;
    set(want, c.bend(d), 0, -1); flatten(want, s.n); norm(want);
    if ((inp.btn & BTN.hike) !== 0) { s.mode = 'hike'; s.modeT = 0; s.held = false; return; }
    if (tuck) { s.held = false; s.braking = false; }
    else if (Math.abs(steer) > 0.2) {
      rotate(s.f, s.n, -steer * 1.9 * DT);
      s.braking = false;
      if (dot(s.f, want) > 0.42) s.held = false;
      return;
    } else return;
  }
  if ((inp.btn & BTN.hike) !== 0 && speed < 1) { s.mode = 'hike'; s.modeT = 0; return; }

  // Which end of the skis is leading?
  copy(dir, s.v); flatten(dir, s.n);
  if (speed > 0.4) norm(dir); else copy(dir, s.f);
  const back = dot(dir, s.f) < 0 && speed > 0.4;
  copy(line, s.f); if (back) scale(line, -1);
  let slip = speed > 0.4 ? signedAngle(dir, line, s.n) : 0;

  const pressing = stepButter(s, inp, speed, !wind && !s.finished);
  const brake = (inp.btn & BTN.brake) !== 0 && !pressing && (inp.btn & BTN.butter) === 0 && !wind;
  s.braking = brake || s.finished;
  s.tuck = approach(s.tuck, tuck && !brake && !pressing ? 1 : 0, DT * 5);
  s.edge = approach(s.edge, pressing ? 0 : steer, DT * (Math.abs(steer) > Math.abs(s.edge) ? 5.5 : 7));

  // Steer the skis.
  if (!pressing) {
    let yaw = -s.edge * (RIDE.turnFloor + RIDE.turnSlow * Math.exp(-speed / RIDE.turnFade));
    yaw *= (1 - 0.3 * s.tuck) * (s.onLip ? 0.22 : 1) * (s.inPipe ? 1.25 : 1);
    if (!s.inPipe && !brake && speed > 0.4) {
      // A held turn runs out across the hill. It never swings round to face back up, which would only stall the rider.
      set(want, c.bend(d), 0, -1); flatten(want, s.n); norm(want);
      const a = signedAngle(dir, want, s.n); if (a * yaw < 0) yaw *= clamp((RIDE.acrossHill - Math.abs(a)) / 0.35, 0, 1);
    }
    if (s.braking && speed > 0.5) {
      const way = Math.abs(steer) > 0.2 ? -Math.sign(steer) : slip >= 0 ? 1 : -1;
      const swing = way * 1.36 - slip;
      rotate(s.f, s.n, clamp(swing * 6, -RIDE.brakeSwing, RIDE.brakeSwing) * DT);
    } else {
      yaw -= RIDE.align * slip * clamp(speed / 2.5, 0, 1);
      if (Math.abs(steer) < 0.1 && !s.inPipe && speed > 2.5) {
        // With no input the rider relaxes toward the fall line of the run.
        // On a rail ramp that means the middle of the ramp.
        const u = s.p.x - c.centre(d), form = s.form >= 0 ? c.forms[s.form] : null;
        const pull = !form ? clamp(u * 0.03, -0.2, 0.2) : form.style === 'rail' ? clamp((u - form.u) * 0.09, -0.2, 0.2) : 0;
        set(want, c.bend(d) - (d < c.finish ? pull : 0), 0, -1);
        flatten(want, s.n); norm(want);
        const a = signedAngle(dir, want, s.n);
        if (Math.abs(a) < 1.2) yaw += clamp(a, -0.35, 0.35) * RIDE.lineAssist * 2.6;
      } else if (Math.abs(steer) < 0.1 && speed < 1.2 && wall < 0.3 && s.modeT > 0.8) {
        // Nearly stopped across the hill with no keys down: let the tips drift round until the slope takes over.
        set(want, c.bend(d), 0, -1); flatten(want, s.n); norm(want);
        const a = signedAngle(s.f, want, s.n); yaw += clamp(Math.abs(a) > Math.PI / 2 ? a - Math.sign(a) * Math.PI : a, -0.7, 0.7);
      }
      rotate(s.f, s.n, yaw * DT);
    }
    if (speed < 1.6 && tuck) {
      // Step the skis round and push off down the run.
      set(want, c.bend(d), 0, -1); flatten(want, s.n); norm(want);
      rotate(s.f, s.n, clamp(signedAngle(s.f, want, s.n) * 5, -3.2, 3.2) * DT);
    }
    flatten(s.f, s.n); norm(s.f);
  }

  // Edge pull and skid.
  copy(line, s.f); if (back) scale(line, -1);
  slip = speed > 0.4 ? signedAngle(dir, line, s.n) : 0;
  s.slip = slip;
  const touching = s.loose < 0.05;
  if (touching && speed > 0.3 && !pressing) {
    const bite = RIDE.gripAccel * snow.grip * gripCurve(Math.abs(slip)) * (s.inPipe ? 1.5 : 1) * (s.braking ? 0.22 : 1);
    const turn = Math.min(Math.abs(slip), bite / Math.max(speed, 1.5) * DT);
    rotate(s.v, s.n, Math.sign(slip) * turn);
    const sin = Math.sin(slip);
    let loss = RIDE.skidLoss * sin * sin * Math.min(1, speed / 3) * snow.grip;
    if (s.braking) loss = RIDE.brakeDecel * (0.3 + 0.7 * Math.abs(sin)) * (0.35 + 0.65 * snow.grip) + (s.finished ? 1.5 : 0);
    speed = len(s.v);
    if (speed > 1e-4) scale(s.v, Math.max(0, speed - loss * DT) / speed);
  }

  // Gravity, sliding friction and air.
  s.v.y -= G * DT;
  const drag = RIDE.dragStand + (RIDE.dragTuck - RIDE.dragStand) * s.tuck + snow.drag + (s.inPipe ? PIPE.drag : 0);
  speed = len(s.v);
  if (speed > 1e-4) {
    const f = ((touching ? snow.friction * G * Math.max(0, s.n.y) : 0) + drag * speed * speed) * DT;
    scale(s.v, Math.max(0, speed - f) / speed);
  }
  if (s.inPipe) pump(w, s);
  const poling = tuck && touching && speed < RIDE.poleBelow && !s.finished;
  if (poling) addScaled(s.v, s.f, (back ? -1 : 1) * RIDE.poleAccel * DT);
  if (speed < 1.6 && touching) {
    // Edges hold a near-stationary rider across the hill.
    cross(side, s.n, s.f);
    addScaled(s.v, side, -dot(s.v, side) * Math.min(1, 14 * DT));
  }
  speed = len(s.v);
  if (speed > RIDE.maxSpeed) scale(s.v, RIDE.maxSpeed / speed);

  // Load the legs, then pop.
  const load = (inp.btn & BTN.pop) !== 0;
  if (load && !s.finished) s.load = Math.min(1, s.load + DT / RIDE.loadTime);
  const popped = !load && s.load > 0.05 && (s.prevBtn & BTN.pop) !== 0;
  if (popped) {
    const lift = RIDE.pop * (0.35 + 0.65 * s.load);
    if (!(s.inPipe && pipePop(w, s, lift))) addScaled(s.v, s.n, lift);
  } else if (!load) s.load = Math.max(0, s.load - DT * 4);

  if (s.braking && len(s.v) < 0.5) {
    set(s.v, 0, 0, 0);
    s.held = true;
    return;
  }

  // Move, then meet the snow again, or not.
  copy(old, s.n);
  addScaled(s.p, s.v, DT);
  c.probe(s.p.x, s.p.y, s.p.z, contact);
  let vn = dot(s.v, contact.n);
  if (contact.dist < -0.55) {
    s.p.x -= s.v.x * DT * 2; s.p.z -= s.v.z * DT * 2;
    crash(w, s, 'wall', len(s.v), null);
    return;
  }
  const kind = lipKind(w, s);
  if (contact.dist > 0.12 || (popped && contact.dist > -0.02 && vn > 0.3)) {
    copy(s.n, old);
    startAir(w, s, kind.type, kind.id, false);
    return;
  }
  if (contact.dist <= 0) {
    addScaled(s.p, contact.n, -contact.dist);
    if (vn < 0) {
      addScaled(s.v, contact.n, -vn);
      if (vn < (contact.form >= 0 && (c.forms[contact.form].style === 'park' || c.forms[contact.form].style === 'roof') ? -5.5 : -13) && s.modeT > 0.1) { copy(s.n, contact.n); crash(w, s, 'side', -vn, null); return; }
    }
    s.loose = 0;
  } else s.loose += DT;
  vn = 0;
  // Carry the ski direction over to the new slope.
  copy(s.n, contact.n);
  flatten(s.f, s.n); norm(s.f);
  s.snow = contact.snow;
  s.inPipe = contact.pipe >= 0;
  const form = contact.form >= 0 ? c.forms[contact.form] : null;
  s.form = contact.form;
  s.onLip = !!form && form.style !== 'cliff' && d > (form.style === 'rail' ? form.d1 - 2.8 : form.d0 + 1);
  s.feature = form ? form.id : '';

  const o = c.hit(s.p.x, s.p.y, s.p.z, 0.32);
  if (o) {
    speed = len(s.v);
    if (speed > 3.2) crash(w, s, o.kind, speed, o);
    else {
      const dx = s.p.x - o.x, dz = s.p.z - o.z, l = Math.sqrt(dx * dx + dz * dz) || 1;
      s.p.x = o.x + dx / l * (o.r + 0.33); s.p.z = o.z + dz / l * (o.r + 0.33);
      const into = (s.v.x * dx + s.v.z * dz) / l;
      if (into < 0) {
        s.v.x -= into * dx / l; s.v.z -= into * dz / l;
        // Resting nose-first against something: slide round whichever side is nearer.
        if (speed < 1.5) { const way = s.v.x * -dz + s.v.z * dx + (dx || 1) * -1e-3 >= 0 ? 1 : -1; s.v.x += way * -dz / l * 5 * DT; s.v.z += way * dx / l * 5 * DT; }
      }
    }
  }
}

const out: { type: FeatureType; id: string } = { type: 'snow', id: '' };
function lipKind(w: World, s: SimState) {
  out.type = 'snow'; out.id = '';
  if (s.inPipe) { if (wallAngle(w, s) > 0.8) { out.type = 'pipe'; } return out; }
  if (s.form >= 0) {
    const f = w.course.forms[s.form];
    if (f.feature) { out.type = f.style === 'park' ? 'kicker' : 'natural'; out.id = f.id; }
  }
  return out;
}

/** Boots on, skis on the shoulder, back up the hill for another go. */
export function stepHike(w: World, s: SimState, inp: InputFrame): void {
  const c = w.course, d = -s.p.z;
  if (s.modeT === 0) { set(s.f, -c.bend(d), 0, 1); }
  s.modeT += DT;
  if ((inp.btn & BTN.hike) === 0) {
    s.mode = 'ground'; s.modeT = 0; s.held = true;
    set(s.v, 0, 0, 0);
    // Skis go back on across the slope, ready to turn down it.
    set(s.f, s.f.z >= 0 ? 1 : -1, 0, -0.25); flatten(s.f, s.n); norm(s.f);
    return;
  }
  rotate(s.f, set(side, 0, 1, 0), -inp.steer / 127 * 2.2 * DT);
  s.f.y = 0; norm(s.f);
  const go = RIDE.hikeSpeed * smooth(0.25, 0.6, s.modeT);
  let nx = s.p.x + s.f.x * go * DT, nz = s.p.z + s.f.z * go * DT;
  if (-nz < c.startD) nz = -c.startD;
  const bound = c.shape.bound - 1.5, u = nx - c.centre(-nz);
  if (Math.abs(u) > bound) nx = c.centre(-nz) + Math.sign(u) * bound;
  c.probe(nx, s.p.y, nz, contact);
  const y = c.height(nx, nz);
  const inPipe = contact.pipe >= 0 && Math.acos(clamp(contact.n.y, -1, 1)) > 0.85;
  if (y - s.p.y > 0.12 || inPipe || c.hit(nx, y, nz, 0.3)) { set(s.v, 0, 0, 0); return; }
  set(s.v, (nx - s.p.x) / DT, 0, (nz - s.p.z) / DT);
  s.p.x = nx; s.p.z = nz;
  s.p.y = y < s.p.y - 0.12 ? s.p.y - 0.06 : y;
  copy(s.n, contact.n);
}
