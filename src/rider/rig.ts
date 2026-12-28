/** Turns what the simulation is doing into a posed body: springs, then inverse kinematics. */
import * as THREE from 'three';
import type { Discipline, Mode } from '../sim/types';
import { BIND, BONES, buildBody, FORE, SHIN, THIGH, UPPER, type Body, type BoneName, type Outfit } from './body';
import { BOARD, buildBoard, buildPole, buildSki, SKI, type Deck, type Plank, type Pole } from './gear';
import { BOARD_GRABS, BOARD_POSES, CHANNELS, IDX, SKI_GRABS, SKI_POSES, SPEED, type Ch, type GrabPose, type Pose, type PoseName } from './poses';

export interface Look extends Outfit { ski: Deck; board: Deck; pole: string }
/** What the rig needs to know each frame, already smoothed between simulation ticks. */
export interface Motion {
  mode: Mode; modeT: number; speed: number; edge: number; lean: number; slip: number; load: number; tuck: number; braking: boolean; held: boolean;
  poling: boolean; axis: string; spinDir: number; spinRate: number; flipRate: number; airT: number; landT: number; tilt: number;
  grab: string; grabT: number; railTurn: number; balance: number; butter: number; wobble: number; finished: number; style: number; sw: boolean; roll: number;
  /** Where to look, in the rider's own frame: yaw left, pitch up. */
  lookYaw: number; lookPitch: number;
}
export const newMotion = (): Motion => ({
  mode: 'gate', modeT: 0, speed: 0, edge: 0, lean: 0, slip: 0, load: 0, tuck: 0, braking: false, held: false, poling: false, axis: 'none', spinDir: 0, spinRate: 0,
  flipRate: 0, airT: 0, landT: 9, tilt: 0, grab: '', grabT: 0, railTurn: 0, balance: 0, butter: 0, wobble: 0, finished: 0, style: 0, sw: false, roll: 0, lookYaw: 0, lookPitch: 0,
});

const V = THREE.Vector3, Q = THREE.Quaternion;
const X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1);
const N = CHANNELS.length, clamp = THREE.MathUtils.clamp;
const bindV = Object.fromEntries(BONES.map((b) => [b, new V(...BIND[b])])) as Record<BoneName, THREE.Vector3>;
const off = (a: BoneName, b: BoneName) => bindV[a].clone().sub(bindV[b]);
const OFF = {
  spine: off('spine', 'hips'), chest: off('chest', 'spine'), neck: off('neck', 'chest'), head: off('head', 'neck'), hemF: off('hemF', 'hips'), hemB: off('hemB', 'hips'), hood: off('hood', 'chest'),
  clavL: off('clavL', 'chest'), clavR: off('clavR', 'chest'), armL: off('armL', 'chest'), armR: off('armR', 'chest'), thighL: off('thighL', 'hips'), thighR: off('thighR', 'hips'),
};

/** Basis from a limb direction and the side its hinge faces, for turning bind bones into posed ones. */
const m4 = new THREE.Matrix4(), bx = new V(), by = new V(), bz = new V();
function basis(out: THREE.Quaternion, dir: THREE.Vector3, bend: THREE.Vector3): THREE.Quaternion {
  by.copy(dir).normalize(); bx.crossVectors(bend, by);
  if (bx.lengthSq() < 1e-8) bx.set(1, 0, 0).addScaledVector(by, -by.x);
  bx.normalize(); bz.crossVectors(bx, by);
  return out.setFromRotationMatrix(m4.makeBasis(bx, by, bz));
}
const bindInv = (a: BoneName, b: BoneName, bend: THREE.Vector3) => basis(new Q(), bindV[b].clone().sub(bindV[a]), bend).invert();
const BACK = new V(0, 0, 1), FRONT = new V(0, 0, -1);
const LIMB = {
  armL: bindInv('armL', 'foreL', BACK), foreL: bindInv('foreL', 'handL', BACK), armR: bindInv('armR', 'foreR', BACK), foreR: bindInv('foreR', 'handR', BACK),
  thighL: bindInv('thighL', 'shinL', FRONT), shinL: bindInv('shinL', 'footL', FRONT), thighR: bindInv('thighR', 'shinR', FRONT), shinR: bindInv('shinR', 'footR', FRONT),
};
const eul = (o: THREE.Quaternion, pitch: number, yaw: number, roll: number) => {
  // pitch leans forward, yaw turns left, roll tips to the right
  return o.setFromEuler(E.set(-pitch, yaw, -roll, 'YXZ'));
};
const E = new THREE.Euler();

export class Rig {
  readonly root = new THREE.Group();
  readonly body: Body = buildBody();
  readonly skis: [Plank, Plank] = [buildSki(), buildSki()];
  readonly board: Plank = buildBoard();
  readonly poles: [Pole, Pole] = [buildPole(), buildPole()];
  discipline: Discipline = 'ski';
  goofy = false;
  /** Eye position and head turn for the first-person camera, in the root frame. */
  readonly eye = new V(); readonly gaze = new Q();
  /** Foot-of-ski frames in the root frame, for spray and tracks. */
  readonly feet = [new THREE.Matrix4(), new THREE.Matrix4()];
  readonly handGap = [0, 0];
  private x = new Float64Array(N); private v = new Float64Array(N); private t = new Float64Array(N);
  private grabW = 0; private lastGrab = ''; private headYaw = 0; private headPitch = 0; private lagY = 0; private lagV = 0; private clock = 0;
  private bone: Record<BoneName, THREE.Bone>;
  private P = new V(); private RP = new Q(); private R1 = new Q(); private R2 = new Q(); private RH = new Q(); private RN = new Q();
  private q1 = new Q(); private q2 = new Q(); private a = new V(); private b = new V(); private c = new V(); private d = new V(); private e = new V();
  private footP = [new V(), new V()]; private footQ = [new Q(), new Q()]; private hands = [new V(), new V()]; private palms = [new Q(), new Q()];
  private twitch = 0;

  constructor() {
    this.root.add(this.body.group, this.skis[0].root, this.skis[1].root, this.board.root, this.poles[0].root, this.poles[1].root);
    this.bone = Object.fromEntries(this.body.bones.map((b) => [b.name, b])) as Record<BoneName, THREE.Bone>;
    this.setGear('ski', false);
    this.snap(newMotion());
  }
  setGear(d: Discipline, goofy: boolean): void {
    this.discipline = d; this.goofy = goofy;
    const ski = d === 'ski';
    this.skis[0].root.visible = this.skis[1].root.visible = ski; this.poles[0].root.visible = this.poles[1].root.visible = ski;
    this.board.root.visible = !ski;
    this.board.root.scale.set(goofy ? -1 : 1, 1, 1);
  }
  dress(l: Look): void {
    this.body.dress(l);
    this.skis[0].paint(l.ski); this.skis[1].paint(l.ski); this.board.paint(l.board);
    for (const p of this.poles) p.shaft.color.set(l.pole);
  }
  ghost(): void {
    this.body.setGhost();
    let mat: THREE.Material | null = null;
    this.body.group.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) mat = (o as THREE.SkinnedMesh).material as THREE.Material; });
    for (const g of [this.skis[0].root, this.skis[1].root, this.board.root, this.poles[0].root, this.poles[1].root]) g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { (o as THREE.Mesh).material = mat!; o.castShadow = false; } });
  }
  /** A knock through the legs, in m/s. */
  bump(impact: number): void { this.v[IDX.py] -= impact * 0.42; this.v[IDX.pp] += impact * 0.12; this.v[IDX.ly] -= impact * 0.1; this.v[IDX.ry] -= impact * 0.1; }
  snap(m: Motion): void { this.target(m, 0.016); this.x.set(this.t); this.v.fill(0); this.grabW = 0; this.headYaw = this.headPitch = 0; this.solve(m, 0.016); }

  private blend(p: Pose, w: number): void { if (w <= 0) return; for (const k in p) { const i = IDX[k as Ch]; this.t[i] += (p[k as Ch]! - this.t[i]) * w; } }
  private add(k: Ch, v: number): void { this.t[IDX[k]] += v; }

  private target(m: Motion, dt: number): GrabPose | null {
    const set = this.discipline === 'ski' ? SKI_POSES : BOARD_POSES, use = (n: PoseName, w: number) => this.blend(set[n], clamp(w, 0, 1)), side = this.goofy ? -1 : 1, board = this.discipline === 'board';
    this.t.fill(0);
    this.blend(SKI_POSES.neutral, 1); use('neutral', 1);
    let grab: GrabPose | null = null;
    const life = Math.sin(this.clock * 1.7) * 0.006;
    this.add('py', life);
    switch (m.mode) {
      case 'gate': use('gate', 1); this.add('sp', Math.sin(this.clock * 1.7) * 0.02); break;
      case 'reset':
      case 'ground': {
        const up = m.modeT < 0.7 && m.wobble < 0 ? 1 - m.modeT / 0.7 : 0; // standing up after a fall
        if (m.poling) {
          const s = this.clock * 5.2, k = 0.5 + 0.5 * Math.sin(s);
          use('pole', 1); this.add('sp', 0.35 * (1 - k)); this.add('lz', 0.42 * (1 - k)); this.add('rz', 0.42 * (1 - k)); this.add('ly', -0.22 * (1 - k)); this.add('ry', -0.22 * (1 - k)); this.add('pl', 0.55 * (1 - k));
        } else use('tuck', m.tuck);
        if (m.held) use('gate', 0.7);
        if (m.braking && m.speed > 0.6) use('brake', 1);
        use('load', m.load * 1.05);
        // Settle a little lower as speed builds.
        this.add('py', -Math.min(0.07, m.speed * 0.0022) * (1 - m.tuck));
        const l = clamp(m.lean, -0.95, 0.95), h = this.t[IDX.py];
        this.add('px', Math.sin(l) * h); this.t[IDX.py] = h * Math.cos(l) + Math.abs(l) * 0.03;
        this.add('pr', l * 0.62); this.add('sr', -l * 0.42); this.add('sw', -m.edge * 0.2);
        this.add('fx', Math.abs(l) * 0.07); this.add('fz', -l * 0.12);
        const roll = clamp(l * 1.05 + m.edge * 0.08, -0.92, 0.92);
        this.add('rl', roll); this.add('rr', roll);
        // Inside hand drops toward the snow, outside hand comes across.
        if (l > 0) { this.add('ry', -0.2 * l); this.add('rx', 0.16 * l); this.add('ly', 0.12 * l); this.add('lz', -0.1 * l); } else { this.add('ly', 0.2 * l); this.add('lx', 0.16 * l); this.add('ry', -0.12 * l); this.add('rz', 0.1 * l); }
        if (m.braking) { const s = clamp(m.slip, -1, 1); this.add('rl', -s * 0.35); this.add('rr', -s * 0.35); this.add('sw', -s * 0.55); }
        if (m.butter !== 0) {
          use('butter', 1);
          // Weight goes over the pressed end and the other end lifts.
          this.add('pz', -m.butter * 0.27); this.add('il', -m.butter * 0.3); this.add('ir', -m.butter * 0.3); this.add('yl', 0.1); this.add('yr', 0.1);
          this.add('nose', m.butter > 0 ? 0.3 : 0); this.add('tail', m.butter < 0 ? 0.3 : 0); this.add('sw', m.edge * -0.5);
        }
        if (m.wobble > 0) { const w = m.wobble; this.add('pr', Math.sin(this.clock * 17) * 0.2 * w); this.add('ly', 0.4 * w * Math.sin(this.clock * 13)); this.add('ry', 0.4 * w * Math.cos(this.clock * 12)); this.add('lx', -0.14 * w); this.add('rx', 0.14 * w); this.add('py', -0.1 * w); }
        if (up > 0) use('down', up * up * 1.1);
        if (m.finished > 0.9 && m.speed < 5) use('cheer', smooth(0.9, 1.5, m.finished) * (1 - smooth(4.5, 5.4, m.finished)));
        break;
      }
      case 'air': {
        const turning = clamp(Math.abs(m.spinRate) / 7, 0, 1), flipping = clamp(m.flipRate / 5.5, 0, 1), tight = Math.max(turning, flipping);
        use('air', 1);
        use('pop', 1 - smooth(0.05, 0.3, m.airT));
        use('open', (1 - tight) * smooth(0.25, 0.6, m.airT) * (m.axis === 'none' ? 0.35 : 1));
        use('tight', smooth(0.25, 0.95, tight));
        this.add('sw', m.spinDir * turning * 0.42); this.add('sr', m.spinDir * turning * -0.12);
        if (m.spinDir > 0) { this.add('lx', 0.05 * turning); this.add('lz', 0.16 * turning); } else if (m.spinDir < 0) { this.add('rx', -0.05 * turning); this.add('rz', 0.16 * turning); }
        this.add('pr', m.tilt * 0.3); this.add('sr', m.tilt * -0.2);
        if (m.grab) {
          grab = (board ? BOARD_GRABS : SKI_GRABS)[m.grab] ?? null;
          if (grab) { const w = smooth(0, 0.16, m.grabT) * smooth(0.02, 0.2, m.landT); this.blend(board && side < 0 ? mirror(grab.pose) : grab.pose, w); }
        }
        use('spot', (1 - smooth(0.12, 0.42, m.landT)) * (m.grab ? 0.6 : 0.95));
        break;
      }
      case 'rail': {
        const q = Math.abs(Math.sin(m.railTurn * Math.PI / 2));
        use('rail', 1); use('railSide', q);
        const b = m.balance;
        this.add('px', b * 0.16 * (1 - q)); this.add('pz', b * 0.1 * q); this.add('pr', b * 0.38); this.add('sr', -b * 0.62);
        this.add('ly', -b * 0.3); this.add('ry', b * 0.3); this.add('py', -Math.abs(b) * 0.05);
        // Hips turn with the skis while the chest keeps looking down the rail.
        this.add('sw', -Math.sin(m.railTurn * Math.PI / 2) * (board ? 0.35 : 0.62));
        use('load', m.load * 0.8);
        break;
      }
      case 'crash': {
        const k = 1 - smooth(0.85, 1.2, m.modeT);
        use('tumble', 1); use('down', 1 - k);
        const f = this.clock * 11;
        this.add('lx', Math.sin(f) * 0.22 * k); this.add('ly', Math.cos(f * 1.3) * 0.3 * k); this.add('rx', Math.sin(f * 0.9 + 2) * 0.22 * k); this.add('ry', Math.cos(f * 1.1 + 1) * 0.3 * k);
        this.add('wl', Math.sin(f * 0.7) * 0.3 * k); this.add('wr', Math.cos(f * 0.8) * 0.3 * k); this.add('il', Math.sin(f * 0.6 + 1) * 0.35 * k); this.add('ir', Math.cos(f * 0.65) * 0.35 * k);
        break;
      }
      case 'hike': {
        use('hike', 1);
        const s = this.clock * 9.5, on = clamp(m.speed / 3, 0, 1);
        this.add('fz', -Math.sin(s) * 0.27 * on); this.add('yl', Math.max(0, Math.cos(s)) * 0.17 * on); this.add('yr', Math.max(0, -Math.cos(s)) * 0.17 * on);
        this.add('py', -Math.abs(Math.sin(s)) * 0.035 * on - 0.04); this.add('sw', Math.sin(s) * 0.13 * on); this.add('lz', Math.sin(s) * 0.2 * on); this.add('pp', 0.12 * on);
        break;
      }
    }
    if (board) this.boardStance(m, side);
    void dt;
    return grab;
  }
  private boardStance(m: Motion, side: number): void {
    const t = this.t, toe = clamp(m.lean, -1, 1) * side;
    if (m.mode === 'ground' && m.butter === 0) { if (toe > 0) { t[IDX.pp] -= toe * 0.42; t[IDX.sp] -= toe * 0.12; } else { t[IDX.pp] += -toe * 0.5; t[IDX.sp] += -toe * 0.16; t[IDX.py] += toe * 0.06; } }
    // px was written for a regular rider's toe side.
    if (side < 0) { const w = t[IDX.sw]; t[IDX.sw] = -w; if (m.mode !== 'ground') t[IDX.px] = -t[IDX.px]; }
    if (m.mode !== 'hike') t[IDX.pw] -= side * Math.PI / 2;
    t[IDX.rr] = t[IDX.rl]; t[IDX.ir] = t[IDX.il]; t[IDX.yr] = m.mode === 'hike' ? t[IDX.yr] : t[IDX.yl]; t[IDX.wr] = t[IDX.wl];
  }

  update(m: Motion, dt: number): void {
    this.clock += dt;
    const grab = this.target(m, dt);
    const n = Math.max(1, Math.ceil(dt / 0.009)), h = dt / n;
    for (let s = 0; s < n; s++) for (let i = 0; i < N; i++) { const w = SPEED[i]; this.v[i] += (w * w * (this.t[i] - this.x[i]) - 1.75 * w * this.v[i]) * h; this.x[i] += this.v[i] * h; }
    this.x[IDX.py] = clamp(this.x[IDX.py], 0.28, 1.02);
    if (grab && m.grab !== this.lastGrab) { this.lastGrab = m.grab; this.grabW = 0; }
    const want = grab && m.landT > 0.1 ? 1 : 0;
    this.grabW += (want - this.grabW) * Math.min(1, dt * (want ? 15 : 12));
    this.solve(m, dt);
  }

  private solve(m: Motion, dt: number): void {
    const x = this.x, g = (c: Ch) => x[IDX[c]], B = this.bone, board = this.discipline === 'board', side = this.goofy ? -1 : 1, hike = m.mode === 'hike';
    const { P, RP, R1, R2, RH, RN, q1, a, b, c, d, e } = this;

    // Feet first: they are fixed to the skis, and the skis are fixed to the snow.
    for (let k = 0; k < 2; k++) {
      const s = k === 0 ? -1 : 1, roll = k ? g('rr') : g('rl'), yaw = k ? g('wr') : g('wl'), pitch = k ? g('ir') : g('il'), lift = k ? g('yr') : g('yl');
      if (board) {
        this.footP[k].set(0, lift, 0);
        if (hike) this.footP[k].set(s * 0.1, lift, s * g('fz'));
      } else this.footP[k].set(s * g('fx'), lift, s * g('fz'));
      this.footQ[k].setFromEuler(E.set(pitch, yaw, -roll, 'YXZ'));
      // An edged ski rolls about its edge, not its middle, so it cuts in instead of sinking.
      this.footP[k].y += Math.abs(Math.sin(roll)) * (board ? 0.12 : 0.045);
    }

    P.set(g('px'), g('py') + (board ? 0.0 : 0.0), g('pz'));
    eul(RP, g('pp'), g('pw'), g('pr'));
    const grab = this.grabW > 0.01 && this.lastGrab ? (board ? BOARD_GRABS : SKI_GRABS)[this.lastGrab] : null;
    for (let pass = 0; pass < (grab ? 3 : 1); pass++) {
      this.torso(g);
      if (!grab) break;
      // If a hand cannot reach the ski, bring the hips to it. In the air nothing holds them back.
      e.set(0, 0, 0);
      for (const hold of grab.holds) {
        const h = this.holdPoint(hold, a, side), left = (hold.hand === 'L') !== (board && side < 0);
        b.copy(left ? OFF.armL : OFF.armR).applyQuaternion(R2).add(this.c);
        const reach = (UPPER + FORE + 0.075) * 0.97, dist = h.distanceTo(b);
        if (dist > reach) e.addScaledVector(d.copy(h).sub(b), (dist - reach) / dist / grab.holds.length);
      }
      P.addScaledVector(e, this.grabW * 1.02);
    }
    const chest = this.c;
    B.hips.position.copy(P); B.hips.quaternion.copy(RP);
    B.spine.position.copy(OFF.spine).applyQuaternion(RP).add(P); B.spine.quaternion.copy(R1);
    B.chest.position.copy(chest); B.chest.quaternion.copy(R2);

    // Head: turn toward the look target as far as a neck allows, before the body gets there.
    const cy = Math.atan2(-a.set(0, 0, -1).applyQuaternion(R2).x, -a.z);
    let rel = wrap(m.lookYaw - cy); rel = clamp(rel, -1.35, 1.35);
    const kh = Math.min(1, dt * 11);
    this.headYaw += (rel - this.headYaw) * kh; this.headPitch += (clamp(m.lookPitch, -1.0, 0.7) - this.headPitch) * kh;
    eul(RH, -this.headPitch, cy + this.headYaw, g('pr') * 0.3 + g('sr') * 0.35);
    RN.copy(R2).slerp(RH, 0.5);
    B.neck.position.copy(OFF.neck).applyQuaternion(R2).add(chest); B.neck.quaternion.copy(RN);
    B.head.position.copy(OFF.head).applyQuaternion(RN).add(B.neck.position); B.head.quaternion.copy(RH);
    this.eye.set(0, 0.085, -0.14).applyQuaternion(RH).add(B.head.position); this.gaze.copy(RH);

    // Loose cloth lags behind the hips.
    this.lagV += ((this.v[IDX.py] * 0.12 - this.lagY) * 210 - this.lagV * 17) * dt; this.lagY = clamp(this.lagY + this.lagV * dt, -0.6, 0.6);
    const flap = Math.sin(this.clock * 21) * 0.02 * clamp(m.speed / 25, 0, 1);

    // Arms.
    for (let k = 0; k < 2; k++) {
      const s = k === 0 ? -1 : 1, L = k === 0, el = L ? g('le') : g('re');
      const sh = a.copy(L ? OFF.armL : OFF.armR).applyQuaternion(R2).add(chest);
      const hand = this.hands[k].set(L ? g('lx') : g('rx'), L ? g('ly') : g('ry'), L ? g('lz') : g('rz')).addScaledVector(Y, 0.12).applyQuaternion(R2).add(chest);
      let holding = 0;
      if (grab) for (const hold of grab.holds) {
        const left = (hold.hand === 'L') !== (board && side < 0);
        if (left !== L) continue;
        const h = this.holdPoint(hold, b, side);
        // The wrist stops a hand's length short, on the shoulder side of the ski.
        d.copy(sh).sub(h).normalize(); h.addScaledVector(d, 0.082);
        hand.lerp(h, this.grabW); holding = this.grabW;
        this.handGap[k] = 0;
      }
      d.copy(hand).sub(sh); const max = (UPPER + FORE) * 0.995, dist = d.length();
      if (dist > max) { hand.copy(sh).addScaledVector(d, max / dist); if (holding > 0.95) this.handGap[k] = dist - max; }
      // Shoulders rise and reach with the arm.
      const cl = L ? B.clavL : B.clavR; cl.position.copy(L ? OFF.clavL : OFF.clavR).applyQuaternion(R2).add(chest); cl.quaternion.copy(R2);
      const elbow = this.d.set(s * (0.25 + el * 0.9), -0.75 + el * 0.35, 0.65).applyQuaternion(R2).normalize();
      this.limb(sh, hand, UPPER, FORE, elbow, L ? B.armL : B.armR, L ? B.foreL : B.foreR, L ? LIMB.armL : LIMB.armR, L ? LIMB.foreL : LIMB.foreR);
      const hb = L ? B.handL : B.handR; hb.position.copy(hand); hb.quaternion.copy((L ? B.foreL : B.foreR).quaternion);
      this.palms[k].copy(hb.quaternion);
      if (!board) {
        // Poles hang from the fist. They swing out of the way when the hand is on a ski.
        const pole = this.poles[k].root, ang = g('pl') * Math.PI / 2 + holding * 0.25;
        e.set(s * (0.12 + 0.1 * el), -Math.cos(ang), Math.sin(ang)).normalize().applyQuaternion(q1.copy(R2).slerp(RP, 0.3));
        if (m.mode === 'gate' || m.held || m.poling) e.lerp(b.set(s * 0.12, -1, m.poling ? 0.35 : 0.08).normalize(), 0.75).normalize();
        c.set(s * 0.35, -0.94, 0).applyQuaternion(hb.quaternion); // along the hand
        pole.position.copy(hand).addScaledVector(d.copy(c).normalize(), 0.075);
        pole.quaternion.setFromUnitVectors(d.set(0, -1, 0), e);
        pole.visible = !hike || k === 0;
      }
      this.c.copy(B.chest.position);
    }

    // Legs.
    for (let k = 0; k < 2; k++) {
      const L = k === 0, s = L ? -1 : 1, hip = a.copy(L ? OFF.thighL : OFF.thighR).applyQuaternion(RP).add(P);
      const fp = this.footP[k], fq = this.footQ[k], ankle = b, toe = this.e;
      if (board && !hike) {
        // Front foot is the left for a regular rider.
        const front = L === (side > 0), zz = front ? -BOARD.stance : BOARD.stance;
        ankle.set(-0.035 * side, BOARD.ankle, zz).applyQuaternion(fq).add(fp);
        const duck = front ? 0.26 : -0.16;
        q1.setFromAxisAngle(Y, -side * (Math.PI / 2 - duck)); this.q2.copy(fq).multiply(q1);
        toe.set(0, 0.15, -1).applyQuaternion(this.q2); toe.z += (front ? -0.35 : 0.35);
      } else {
        ankle.set(0, hike ? 0.085 : SKI.ankle, 0.035).applyQuaternion(fq).add(fp);
        this.q2.copy(fq); toe.set(s * 0.12, 0.25, -1).applyQuaternion(fq);
        if (this.lastGrab === 'Octo') toe.x += s * 0.55 * this.grabW;
      }
      d.copy(ankle).sub(hip); const max = (THIGH + SHIN) * 0.998, dist = d.length();
      if (dist > max) ankle.copy(hip).addScaledVector(d, max / dist);
      this.limb(hip, ankle, THIGH, SHIN, toe.normalize(), L ? B.thighL : B.thighR, L ? B.shinL : B.shinR, L ? LIMB.thighL : LIMB.thighR, L ? LIMB.shinL : LIMB.shinR);
      const fb = L ? B.footL : B.footR; fb.position.copy(ankle); fb.quaternion.copy(this.q2);
      this.feet[k].compose(fp, fq, d.set(1, 1, 1));
      if (!board) {
        const ski = this.skis[k].root; ski.position.copy(fp); ski.quaternion.copy(fq);
        this.skis[k].flex.value.set(g('nose') - g('tail') * 0.25, g('tail') - g('nose') * 0.25);
      }
    }
    if (board) {
      this.board.root.position.copy(this.footP[0]); this.board.root.quaternion.copy(this.footQ[0]);
      this.board.flex.value.set(g('nose') - g('tail') * 0.25, g('tail') - g('nose') * 0.25);
    }
    if (hike) this.shoulderGear(board);

    // The hem rides up with the thighs in front and swings behind.
    q1.copy(RP).slerp(this.q2.copy(B.thighL.quaternion).slerp(B.thighR.quaternion, 0.5), 0.34);
    B.hemF.position.copy(OFF.hemF).applyQuaternion(RP).add(P); B.hemF.quaternion.copy(q1).multiply(this.q2.setFromAxisAngle(X, -this.lagY * 0.5 + flap));
    B.hemB.position.copy(OFF.hemB).applyQuaternion(RP).add(P); B.hemB.quaternion.copy(RP).slerp(R1, -0.25).multiply(this.q2.setFromAxisAngle(X, this.lagY + flap * 1.6));
    B.hood.position.copy(OFF.hood).applyQuaternion(R2).add(chest); B.hood.quaternion.copy(R2).multiply(this.q2.setFromAxisAngle(X, this.lagY * 0.5 + flap));
    void Z; void this.twitch;
  }

  private torso(g: (c: Ch) => number): void {
    const { P, RP, R1, R2, q1, c } = this;
    R1.copy(RP).multiply(eul(q1, g('sp') * 0.45, g('sw') * 0.4, g('sr') * 0.45));
    R2.copy(RP).multiply(eul(q1, g('sp'), g('sw'), g('sr')));
    c.copy(OFF.spine).applyQuaternion(RP).add(P);
    c.add(this.d.copy(OFF.chest).applyQuaternion(R1));
  }
  /** Grab point on a ski or board, in the root frame. */
  private holdPoint(h: { ski: 'L' | 'R'; x: number; z: number }, out: THREE.Vector3, side: number): THREE.Vector3 {
    const board = this.discipline === 'board', k = board ? 0 : h.ski === 'L' ? 0 : 1, plank = board ? this.board : this.skis[k];
    const f = plank.flex.value, lift = Math.max(0, (Math.abs(h.z) / (board ? BOARD.half : SKI.half) - 0.72) / 0.28) ** 1.8 * (board ? 0.075 : 0.085);
    out.set(h.x * (board ? side : 1), 0.012 + lift + (h.z < 0 ? f.x : f.y) * Math.max(0, Math.abs(h.z) - 0.12) ** 2, h.z);
    return out.applyQuaternion(this.footQ[k]).add(this.footP[k]);
  }
  private n = new V(); private kn = new V();
  /** Two-bone reach: root to tip with the joint pushed toward `bend`. */
  private limb(from: THREE.Vector3, to: THREE.Vector3, l1: number, l2: number, bend: THREE.Vector3, b1: THREE.Bone, b2: THREE.Bone, i1: THREE.Quaternion, i2: THREE.Quaternion): void {
    const n = this.n.copy(to).sub(from), dist = clamp(n.length(), Math.abs(l1 - l2) + 0.02, l1 + l2 - 1e-4); n.normalize();
    const k = this.kn.copy(bend).addScaledVector(n, -bend.dot(n)); if (k.lengthSq() < 1e-6) k.set(0, 0, 1).addScaledVector(n, -n.z); k.normalize();
    const ca = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1), sa = Math.sqrt(1 - ca * ca);
    b2.position.copy(from).addScaledVector(n, ca * l1).addScaledVector(k, sa * l1);
    b1.position.copy(from);
    basis(b1.quaternion, this.n2.copy(b2.position).sub(from), k).multiply(i1);
    basis(b2.quaternion, this.n2.copy(to).sub(b2.position), k).multiply(i2);
  }
  private n2 = new V();
  private shoulderGear(board: boolean): void {
    const B = this.bone, p = board ? [this.board] : this.skis;
    p.forEach((s, i) => {
      s.root.position.set(0.17 + i * 0.03, 0.235, 0.05 + i * 0.05).applyQuaternion(this.R2).add(B.chest.position);
      s.root.quaternion.copy(this.R2).multiply(this.q1.setFromEuler(E.set(-0.42, 0.06, Math.PI / 2 - i * Math.PI, 'YXZ')));
    });
  }
  dispose(): void { this.root.removeFromParent(); }
}

const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function mirror(p: Pose): Pose {
  const o: Pose = { ...p };
  const swap = (a: Ch, b: Ch, s: number) => { const x = p[a], y = p[b]; delete o[a]; delete o[b]; if (y !== undefined) o[a] = y * s; if (x !== undefined) o[b] = x * s; };
  swap('lx', 'rx', -1); swap('ly', 'ry', 1); swap('lz', 'rz', 1); swap('le', 're', 1);
  for (const k of ['sr', 'pr', 'rl', 'wl'] as Ch[]) if (o[k] !== undefined) o[k] = -o[k]!;
  return o;
}
