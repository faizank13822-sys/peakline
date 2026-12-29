/** Follows a simulation state and shows it as a rider: blends ticks, aims the head, drives the rig. */
import * as THREE from 'three';
import { RIDE, SNOW } from '../config';
import { airPose } from '../sim/air';
import { gripCurve } from '../sim/ground';
import { qFrame, quat, v3 } from '../sim/math';
import type { World } from '../sim/sim';
import { BTN, type InputFrame, type Mode, type SimState } from '../sim/types';
import { newMotion, Rig } from './rig';

const TYPES = [SNOW.groomed, SNOW.powder, SNOW.ice];
const Q = THREE.Quaternion, V = THREE.Vector3;
const sq = quat(), fwd = v3(), up = v3();

export class Avatar {
  readonly rig = new Rig();
  readonly pos = new V(); readonly quat = new Q();
  /** Blended travel velocity and body centre, used by the camera. */
  readonly vel = new V(); readonly centre = new V(); readonly normal = new V(0, 1, 0);
  readonly motion = newMotion();
  private p0 = new V(); private p1 = new V(); private q0 = new Q(); private q1 = new Q(); private n0 = new V(0, 1, 0); private n1 = new V(0, 1, 0); private v1 = new V();
  private mode: Mode = 'gate'; private errQ = new Q(); private errP = new V(); private shown = new Q(); private shownP = new V();
  private lean = 0; private crashAxis = new V(1, 0, 0); private impact = 0; private first = true; private inv = new Q(); private a = new V(); private b = new V(); private qa = new Q();
  private standing = false; private lastBtn = 0;

  /** Call after every simulation tick. */
  capture(s: SimState, inp: InputFrame): void {
    this.p0.copy(this.p1); this.q0.copy(this.q1); this.n0.copy(this.n1);
    this.lastBtn = inp.btn;
    this.p1.set(s.p.x, s.p.y, s.p.z); this.v1.set(s.v.x, s.v.y, s.v.z);
    if (s.mode === 'air') { airPose(sq, s); this.n1.set(s.air.up.x, s.air.up.y, s.air.up.z); }
    else if (s.mode === 'hike') {
      up.x = s.n.x * 0.15; up.y = 1; up.z = s.n.z * 0.15; const l = Math.hypot(up.x, up.y, up.z); up.x /= l; up.y /= l; up.z /= l;
      const d = s.f.x * up.x + s.f.y * up.y + s.f.z * up.z; fwd.x = s.f.x - up.x * d; fwd.y = s.f.y - up.y * d; fwd.z = s.f.z - up.z * d; const k = Math.hypot(fwd.x, fwd.y, fwd.z) || 1; fwd.x /= k; fwd.y /= k; fwd.z /= k;
      qFrame(sq, fwd, up); this.n1.set(up.x, up.y, up.z);
    } else { qFrame(sq, s.f, s.n); this.n1.set(s.n.x, s.n.y, s.n.z); }
    this.q1.set(sq.x, sq.y, sq.z, sq.w);
    if (this.q0.dot(this.q1) < 0) this.q0.set(-this.q0.x, -this.q0.y, -this.q0.z, -this.q0.w);
    for (const e of s.events) {
      if (e.type === 'land') this.impact = Math.max(this.impact, Math.min(12, e.impact));
      if (e.type === 'railOn') this.impact = Math.max(this.impact, 2);
      if (e.type === 'crash') { this.crashAxis.set(-s.v.z, 0, s.v.x).normalize().negate(); if (this.crashAxis.lengthSq() < 0.5) this.crashAxis.set(1, 0, 0); this.standing = false; }
      if (e.type === 'up') this.standing = true;
      if (e.type === 'respawn') { this.p0.copy(this.p1); this.q0.copy(this.q1); this.first = true; }
    }
    if (s.mode !== 'ground') this.standing = s.mode === 'crash' ? false : this.standing && s.mode === 'air';
    if (s.mode === 'ground' && s.modeT > 0.7) this.standing = false;
  }
  reset(s: SimState): void {
    this.capture(s, { steer: 0, btn: 0 }); this.p0.copy(this.p1); this.q0.copy(this.q1); this.n0.copy(this.n1);
    this.first = true; this.lean = 0; this.impact = 0; this.mode = s.mode; this.standing = false; this.errQ.identity(); this.errP.set(0, 0, 0);
    this.frame(null, s, 1, 0.016);
    this.rig.snap(this.motion);
  }

  /** Pose the rider for this frame. alpha blends the last two ticks. */
  frame(w: World | null, s: SimState, alpha: number, dt: number): void {
    const m = this.motion, pos = this.pos.copy(this.p0).lerp(this.p1, alpha), q = this.quat.copy(this.q0).slerp(this.q1, alpha), n = this.normal.copy(this.n0).lerp(this.n1, alpha).normalize();
    if (this.p0.distanceToSquared(this.p1) > 4) pos.copy(this.p1);
    this.vel.copy(this.v1);
    // The body turns about its middle, not its boots.
    const h = 0.82;
    if (s.mode === 'air') { pos.addScaledVector(n, h).sub(this.a.set(0, h, 0).applyQuaternion(q)); }
    if (s.mode === 'crash') {
      const t = s.modeT, spin = Math.min(1, t / 1.0), turn = (1 - Math.pow(1 - spin, 1.8)) * Math.PI * 2, low = 0.42;
      this.qa.setFromAxisAngle(this.crashAxis, turn);
      const mid = this.b.copy(pos).addScaledVector(n, 0.2 + 0.4 * Math.sin(Math.min(1, t / 0.9) * Math.PI));
      q.premultiply(this.qa);
      pos.copy(mid).sub(this.a.set(0, low * (1 - spin * 0.55), 0).applyQuaternion(q));
      if (pos.y < this.p1.y - 0.25 && spin >= 1) pos.y = this.p1.y - 0.25;
    }
    // When the mode changes, carry the visible difference over and let it fade.
    if (this.first) { this.errQ.identity(); this.errP.set(0, 0, 0); this.first = false; }
    else if (this.mode !== s.mode) { this.errQ.copy(this.shown).multiply(this.inv.copy(q).invert()); this.errP.copy(this.shownP).sub(pos); if (this.errP.lengthSq() > 9) this.errP.set(0, 0, 0); if (s.mode === 'air' && this.mode !== 'crash') this.errQ.identity(); }
    this.mode = s.mode;
    const k = Math.exp(-dt * 11);
    this.errQ.slerp(this.inv.identity(), 1 - k); this.errP.multiplyScalar(Math.exp(-dt * 13));
    q.premultiply(this.errQ); pos.add(this.errP);
    this.shown.copy(q); this.shownP.copy(pos);

    const speed = this.vel.length(), sw = s.mode === 'air' ? s.air.sw : speed > 0.6 && (s.v.x * s.f.x + s.v.y * s.f.y + s.v.z * s.f.z) < 0, flip = sw ? -1 : 1;
    m.mode = s.mode; m.modeT = s.modeT; m.speed = speed; m.edge = s.edge * flip; m.slip = s.slip * flip; m.load = s.load; m.tuck = s.tuck; m.braking = s.braking && !s.held; m.held = s.held; m.sw = sw;
    const bite = RIDE.gripAccel * TYPES[s.snow].grip * gripCurve(Math.abs(s.slip)) * Math.sign(-s.slip) * Math.min(1, speed / 7);
    const want = s.mode === 'ground' && !s.held ? Math.atan(bite / 9.81) * (s.braking ? -0.35 : 0.98) * flip + s.edge * flip * 0.06 : 0;
    this.lean += (want - this.lean) * Math.min(1, dt * 9);
    m.lean = this.lean;
    m.poling = s.mode === 'ground' && !s.held && speed < RIDE.poleBelow && (this.lastBtn & BTN.tuck) !== 0;
    const o = s.air, air = s.mode === 'air';
    m.axis = air ? o.axis : 'none'; m.spinRate = air ? o.spinRate : 0; m.flipRate = air ? o.flipRate : 0; m.spinDir = air ? Math.sign(o.spinRate) : 0; m.airT = o.t; m.landT = air ? o.landT : 9; m.tilt = o.tilt;
    m.grab = air && o.grab >= 0 && w ? w.opt.grabs[o.grab] : ''; m.grabT = air && o.grab >= 0 ? o.grabT[o.grab as 0 | 1 | 2] : 0;
    m.railTurn = s.mode === 'rail' ? s.rail.turn : 0; m.balance = s.mode === 'rail' ? s.rail.balance * (Math.cos(s.rail.turn * Math.PI / 2) < -0.5 ? -1 : 1) : 0;
    m.butter = s.butter; m.wobble = this.standing ? -1 : s.wobble; m.finished = s.finished ? s.finishT : 0; m.style = s.judge.style;

    // Eyes go to the landing in the air and down the line on snow.
    const head = this.a.copy(pos).addScaledVector(n, 1.4);
    if (air) this.b.set(o.landX, o.landY, o.landZ).sub(head); else this.b.copy(this.vel).setY(this.vel.y - 0.12 * speed);
    if (speed < 0.8 && !air) this.b.set(0, -0.12, -1);
    this.b.applyQuaternion(this.inv.copy(q).invert()).normalize();
    m.lookYaw = Math.atan2(-this.b.x, -this.b.z); m.lookPitch = Math.asin(THREE.MathUtils.clamp(this.b.y, -1, 1));
    if (s.mode === 'gate') { m.lookYaw = 0; m.lookPitch = -0.12; }

    if (this.impact > 0) { this.rig.bump(this.impact); this.impact = 0; }
    this.rig.body.uniforms.uRim.value.setRGB(1, 0.5, 0.16).multiplyScalar(0.03 + Math.pow(s.judge.style / 100, 1.4) * 1.5);
    this.rig.body.uniforms.uSnowy.value += ((s.mode === 'crash' ? 0.42 : 0) - this.rig.body.uniforms.uSnowy.value) * Math.min(1, dt * (s.mode === 'crash' ? 3 : 0.16));
    this.rig.update(m, dt);
    this.rig.root.position.copy(pos); this.rig.root.quaternion.copy(q);
    this.rig.root.updateMatrixWorld(true);
    this.centre.copy(pos).add(this.a.set(0, s.mode === 'crash' ? 0.4 : 0.95, 0).applyQuaternion(q));
  }
}
