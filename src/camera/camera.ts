/** Ride cameras. They follow where the rider is going, never which way the body is spinning. */
import * as THREE from 'three';
import type { Avatar } from '../rider/avatar';
import type { Course } from '../sim/surface';
import type { SimState } from '../sim/types';

export type CamMode = 'chase' | 'close' | 'first' | 'trick';
export const CAM_MODES: CamMode[] = ['chase', 'close', 'first', 'trick'];
export const CAM_NAMES: Record<CamMode, string> = { chase: 'Chase', close: 'Close', first: 'First person', trick: 'Trick cam' };
export interface CamSettings { shake: number; fov: number; motion: number; reduced: boolean }
const V = THREE.Vector3, clamp = THREE.MathUtils.clamp;
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class RideCamera {
  mode: CamMode = 'chase';
  settings: CamSettings = { shake: 1, fov: 1, motion: 1, reduced: false };
  private dir = new V(0, 0, -1); private pos = new V(); private aim = new V(); private roll = 0; private fov = 62; private trauma = 0; private t = 0; private fresh = true;
  private a = new V(); private b = new V(); private c = new V(); private air = 0; private side = 1; private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private m = new THREE.Matrix4(); private back = 0;
  knock(x: number): void { this.trauma = Math.min(1, this.trauma + x); }
  cut(): void { this.fresh = true; }

  update(cam: THREE.PerspectiveCamera, who: Avatar, s: SimState, course: Course, dt: number): void {
    const set = this.settings, calm = set.reduced, v = who.vel, speed = v.length(), hs = Math.hypot(v.x, v.z), fresh = this.fresh;
    this.t += dt;
    // Travel direction, eased. In a pipe the camera mostly looks down the pipe.
    const d = -who.centre.z, want = this.a.set(course.bend(d), 0, -1);
    const pipe = course.pipes[0], inPipe = !!pipe && d > pipe.d0 - 8 && d < pipe.d1 + 4;
    if (inPipe) want.set(clamp(v.x * 0.022, -0.32, 0.32), 0, -1);
    else if (hs > 1.2) want.set(v.x / hs, 0, v.z / hs);
    else if (s.mode === 'hike') want.set(s.f.x, 0, s.f.z);
    want.normalize();
    // Stay square to the start hut until the rider is well clear of its posts.
    const hut = (1 - smooth(5, 13, d)) * (1 - smooth(1.6, 3.6, Math.abs(who.centre.x - course.centre(d)))); if (hut > 0) want.lerp(this.c.set(course.bend(d), 0, -1), hut * 0.85).normalize();
    const turn = fresh ? 1 : 1 - Math.exp(-dt * (s.mode === 'hike' ? 2.4 : 2.2 + Math.min(4.5, hs * 0.32)));
    if (this.dir.dot(want) < -0.95) this.dir.x += 0.05;
    this.dir.lerp(want, turn).setY(0).normalize();
    const flying = s.mode === 'air' && s.air.t > 0.12 ? smooth(0.6, 5, s.air.peak + Math.max(0, s.v.y) * 0.4) : 0;
    this.air += (flying - this.air) * (fresh ? 1 : 1 - Math.exp(-dt * (flying > this.air ? 3.4 : 2.2)));
    const slope = clamp(hs > 1 ? v.y / hs : -course.steep(d), -0.9, 0.35), c = who.centre;

    // In first person, skip what is closer than an arm's length, or the jacket fills the view.
    const first = this.mode === 'first' && s.mode !== 'crash'; cam.near = first ? 0.62 : 0.2;
    if (first) { this.first(cam, who, dt, speed); this.fresh = false; return; }
    const close = this.mode === 'close', trick = this.mode === 'trick' && s.mode === 'air';
    const back = (close ? 2.7 : 4.05) + this.air * (close ? 1.0 : 1.75) + (calm ? 0 : Math.min(0.9, speed * 0.02));
    this.back += (back - this.back) * (fresh ? 1 : 1 - Math.exp(-dt * 5));
    const high = (close ? 0.7 : 1.2) + this.air * (close ? 0.6 : 1.45);
    // Sit behind along the slope, so the ground ahead stays in view on steep faces.
    const p = this.b.copy(c).addScaledVector(this.dir, -this.back); p.y += high - Math.min(0.12, slope * 0.72) * this.back * (s.mode === 'air' ? 0.45 : 1);
    if (inPipe) p.x += (pipe.x - p.x) * 0.4;
    if (hut > 0) { const mid = course.centre(d); p.x += (clamp(p.x, mid - 1, mid + 1) - p.x) * hut; }
    if (this.mode === 'trick') {
      if (s.mode !== 'air' || s.air.t < 0.05) this.side = course.centre(d) - c.x > 0.5 ? -1 : 1;
      if (trick) { const k = smooth(0.05, 0.5, s.air.t); this.c.set(-this.dir.z, 0, this.dir.x); const q = this.a.copy(c).addScaledVector(this.dir, 1.4).addScaledVector(this.c, this.side * 5.4); q.y += 0.35; p.lerp(q, k); }
    }
    // Never under the snow or inside a tree.
    const floor = course.height(p.x, p.z) + 0.75; if (p.y < floor) p.y = floor;
    const tree = course.hit(p.x, p.y, p.z, 0.75); if (tree) { const dx = p.x - tree.x, dz = p.z - tree.z, l = Math.hypot(dx, dz) || 1; p.x = tree.x + dx / l * (tree.r + 0.8); p.z = tree.z + dz / l * (tree.r + 0.8); }
    const lag = fresh ? 1 : 1 - Math.exp(-dt * (trick ? 7 : 15));
    if (fresh) this.pos.copy(p); else { this.pos.addScaledVector(v, dt); this.pos.lerp(p, lag); }
    const under = course.height(this.pos.x, this.pos.z) + 0.6; if (this.pos.y < under) this.pos.y = under;

    // Look a little ahead of the rider on snow, and down toward the landing in the air.
    const look = this.a.copy(c).addScaledVector(this.dir, trick ? 0.2 : 2.6); look.y += (close ? 0.2 : 0.35) + slope * (trick ? 0 : 1.6);
    if (s.mode === 'air' && !trick) look.lerp(this.c.set(s.air.landX, s.air.landY + 0.5, s.air.landZ), 0.2 * this.air);
    if (fresh) this.aim.copy(look); else { this.aim.addScaledVector(v, dt); this.aim.lerp(look, 1 - Math.exp(-dt * 11)); }
    // Whatever happens, the rider stays in the frame.
    const roll = calm ? 0 : clamp(-who.motion.lean * (who.motion.sw ? -1 : 1) * 0.085 * set.motion, -0.09, 0.09);
    this.roll += (roll - this.roll) * (1 - Math.exp(-dt * 5));
    const f = (62 + (calm ? 4 : 18 * smooth(5, 33, speed) * set.motion)) * set.fov * (close ? 0.92 : 1) * (trick ? 0.72 : 1);
    this.fov += (f - this.fov) * (fresh ? 1 : 1 - Math.exp(-dt * 3));
    cam.fov = clamp(cam.aspect < 1 ? this.fov * 1.12 : this.fov, 30, 105);
    cam.position.copy(this.pos); cam.up.set(0, 1, 0); cam.lookAt(this.aim);
    this.shake(cam, dt, calm); cam.rotateZ(this.roll);
    this.fresh = false;
  }

  private first(cam: THREE.PerspectiveCamera, who: Avatar, dt: number, speed: number): void {
    const root = who.rig.root, set = this.settings;
    cam.position.copy(who.rig.eye).applyQuaternion(root.quaternion).add(root.position);
    const head = this.q.copy(root.quaternion).multiply(who.rig.gaze);
    if (who.motion.mode !== 'air') {
      // On snow, steady the horizon and look where you are going.
      const v = this.a.copy(who.vel); if (v.lengthSq() < 1) v.copy(this.dir); v.normalize(); v.y -= 0.1; this.m.lookAt(this.b.set(0, 0, 0), v, this.c.set(0, 1, 0));
      head.slerp(this.q2.setFromRotationMatrix(this.m), 0.72);
    }
    if (this.fresh) cam.quaternion.copy(head); else cam.quaternion.slerp(head, 1 - Math.exp(-dt * 16));
    this.fov += ((set.reduced ? 72 : 72 + 14 * smooth(6, 33, speed)) * set.fov - this.fov) * (1 - Math.exp(-dt * 4)); cam.fov = clamp(this.fov, 40, 105);
    this.pos.copy(cam.position); this.aim.copy(who.centre).addScaledVector(this.dir, 3);
    this.shake(cam, dt, set.reduced);
  }
  private shake(cam: THREE.PerspectiveCamera, dt: number, calm: boolean): void {
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    if (calm || this.trauma <= 0) return;
    const k = this.trauma * this.trauma * this.settings.shake, t = this.t * 31;
    cam.position.x += Math.sin(t * 1.1) * 0.12 * k; cam.position.y += Math.sin(t * 1.37 + 1) * 0.12 * k; cam.rotateZ(Math.sin(t * 0.9 + 2) * 0.03 * k); cam.rotateX(Math.sin(t * 1.21) * 0.018 * k);
  }
}
