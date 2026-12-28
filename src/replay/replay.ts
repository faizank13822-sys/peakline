/** Runs are stored as their inputs and played again through the simulation. Ghosts are stored as positions. */
import { DT, SIM_VERSION } from '../config';
import { airPose } from '../sim/air';
import { qApply, qFrame, quat, v3 } from '../sim/math';
import { createState, step, type World } from '../sim/sim';
import type { InputFrame, SimOptions, SimState } from '../sim/types';
import type { Outfit } from '../rider/wardrobe';

export const SNAP = 1200, CHECK = 120, GHOST = 6, GW = 10;
export interface ReplayData {
  id: string; v: number; park: string; mode: string; date: number; opt: SimOptions; outfit: Outfit;
  ticks: number; score: number; medal: number; bestTrick: string;
  /** Flat list of [tick, steer, buttons], written only when something changes. */
  inputs: number[];
  /** Flat list of x, y, z once per second. */
  checks: number[];
  snaps: SimState[];
  /** Flat list of GW numbers, 20 times per second. */
  ghost: Float32Array;
}
const MODES = ['gate', 'ground', 'air', 'rail', 'crash', 'hike', 'reset'];
const q = quat(), a = v3(), b = v3();

export class Recorder {
  inputs: number[] = []; checks: number[] = []; snaps: SimState[] = []; private g = new Float32Array(GW * 2400); private gn = 0; ticks = 0; private ls = 999; private lb = -1;
  constructor(first: SimState) { this.snaps.push(structuredClone(first)); this.sample(first); }
  /** Call with the input before stepping, then after() with the new state. */
  before(i: InputFrame): void { if (i.steer !== this.ls || i.btn !== this.lb) { this.inputs.push(this.ticks, i.steer, i.btn); this.ls = i.steer; this.lb = i.btn; } }
  after(s: SimState): void {
    this.ticks++;
    if (this.ticks % CHECK === 0) this.checks.push(s.p.x, s.p.y, s.p.z);
    if (this.ticks % SNAP === 0) this.snaps.push(structuredClone(s));
    if (this.ticks % GHOST === 0) this.sample(s);
  }
  private sample(s: SimState): void {
    if (this.gn + GW > this.g.length) { const n = new Float32Array(this.g.length * 2); n.set(this.g); this.g = n; }
    let { x, y, z } = s.p;
    if (s.mode === 'air') { airPose(q, s); qApply(a, q, 0, 0.82, 0); x += s.air.up.x * 0.82 - a.x; y += s.air.up.y * 0.82 - a.y; z += s.air.up.z * 0.82 - a.z; }
    else { b.x = s.n.x; b.y = s.n.y; b.z = s.n.z; qFrame(q, s.f, b); }
    const back = s.v.x * s.f.x + s.v.y * s.f.y + s.v.z * s.f.z < 0 ? -1 : 1;
    this.g.set([x, y, z, q.x, q.y, q.z, q.w, MODES.indexOf(s.mode), s.mode === 'ground' ? -s.slip * back * 3 : s.mode === 'air' ? s.air.landT : s.rail.turn, s.mode === 'air' ? s.air.grab : s.tuck > 0.5 ? 1 : 0], this.gn);
    this.gn += GW;
  }
  ghost(): Float32Array { return this.g.slice(0, this.gn); }
}

export class Player {
  state: SimState; tick = 0; readonly input: InputFrame = { steer: 0, btn: 0 }; drift = false; private i = 0;
  readonly stale: boolean;
  constructor(readonly data: ReplayData, readonly world: World) { this.stale = data.v !== SIM_VERSION; this.state = structuredClone(data.snaps[0]) ?? createState(world); }
  private find(): void { const l = this.data.inputs; while (this.i + 3 < l.length && l[this.i + 3] <= this.tick) this.i += 3; if (l.length && l[this.i] <= this.tick) { this.input.steer = l[this.i + 1]; this.input.btn = l[this.i + 2]; } }
  get done(): boolean { return this.tick >= this.data.ticks; }
  step(): SimState {
    if (this.done) return this.state;
    this.find(); step(this.world, this.state, this.input); this.tick++;
    if (this.tick % CHECK === 0) { const k = (this.tick / CHECK - 1) * 3, c = this.data.checks, p = this.state.p; if (k + 2 < c.length && Math.hypot(c[k] - p.x, c[k + 1] - p.y, c[k + 2] - p.z) > 0.05) this.drift = true; }
    return this.state;
  }
  /** Jump anywhere: load the snapshot before it, then run forward. */
  seek(t: number): SimState {
    t = Math.max(0, Math.min(this.data.ticks, Math.round(t)));
    const s = Math.min(this.data.snaps.length - 1, Math.floor(t / SNAP));
    if (t < this.tick || s * SNAP > this.tick) { this.state = structuredClone(this.data.snaps[s]); this.tick = s * SNAP; this.i = 0; }
    while (this.tick < t) this.step();
    return this.state;
  }
}
export const seconds = (ticks: number): number => ticks * DT;

/** Read a ghost at a moment in time. Returns false past its end. */
export function ghostAt(g: Float32Array, tick: number, out: Float32Array): boolean {
  const f = tick / GHOST, i = Math.floor(f), n = g.length / GW; if (n < 2) return false;
  const a0 = Math.min(n - 1, i) * GW, b0 = Math.min(n - 1, i + 1) * GW, t = Math.min(1, f - i); let d = 0; for (let k = 3; k < 7; k++) d += g[a0 + k] * g[b0 + k];
  for (let k = 0; k < GW; k++) { const y = k >= 3 && k < 7 && d < 0 ? -g[b0 + k] : g[b0 + k]; out[k] = k >= 7 && k !== 8 ? g[a0 + k] : g[a0 + k] + (y - g[a0 + k]) * t; }
  return i < n - 1;
}
export const ghostMode = (v: number): string => MODES[Math.round(v)] ?? 'ground';
