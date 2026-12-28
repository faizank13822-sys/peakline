/** A see-through copy of your best run, played from stored positions so it survives physics changes. */
import * as THREE from 'three';
import { GW, ghostAt, ghostMode } from '../replay/replay';
import type { Discipline, Mode } from '../sim/types';
import { newMotion, Rig } from './rig';

export class GhostRider {
  readonly rig = new Rig();
  private d = new Float32Array(GW); private m = newMotion(); data: Float32Array | null = null; at = -1; private last = new THREE.Vector3();
  constructor() { this.rig.ghost(); this.rig.root.visible = false; }
  set(data: Float32Array | null, disc: Discipline, goofy: boolean): void { this.data = data; this.rig.root.visible = !!data; this.at = -1; if (data) this.rig.setGear(disc, goofy); }
  frame(tick: number, dt: number, near: THREE.Vector3, grabs: string[]): void {
    if (!this.data) return;
    const on = ghostAt(this.data, tick, this.d), d = this.d, m = this.m, r = this.rig.root;
    const sp = Math.min(40, this.last.distanceTo(r.position) / Math.max(dt, 1e-3)); this.last.copy(r.position);
    r.position.set(d[0], d[1], d[2]); r.quaternion.set(d[3], d[4], d[5], d[6]).normalize();
    m.mode = ghostMode(d[7]) as Mode; m.modeT += dt; m.speed = sp; m.lean = m.mode === 'ground' ? THREE.MathUtils.clamp(d[8], -0.8, 0.8) : 0; m.landT = m.mode === 'air' ? d[8] : 9; m.railTurn = m.mode === 'rail' ? d[8] : 0; m.tuck = m.mode === 'ground' ? d[9] : 0; m.airT = m.mode === 'air' ? m.airT + dt : 0; m.axis = m.mode === 'air' ? 'spin' : 'none';
    m.grab = m.mode === 'air' && d[9] >= 0 ? grabs[Math.round(d[9])] ?? '' : ''; m.grabT = m.grab ? m.grabT + dt : 0;
    this.rig.update(m, Math.min(dt, 0.05)); this.at = -d[2];
    // Step aside when the ghost would fill the screen.
    r.visible = on && r.position.distanceTo(near) > 1.3;
  }
}
