/** window.__peakline: only in development and test builds. Lets a test load a park, feed inputs and read the state. */
import * as THREE from 'three';
import type { Game, RideMode } from './game';
import { newMotion, type Motion } from './rider/rig';
import { follow, handsOff, piper, tucker } from './sim/bots';
import type { InputFrame, SimState } from './sim/types';

export function attach(game: Game): void {
  const api = {
    game, THREE,
    /** Stop the clock so the test drives every tick. */
    async load(park: string, mode: RideMode = 'free'): Promise<void> { game.stepMode = true; await game.play(park, mode, false); game.setCamera('chase'); },
    realtime(): void { game.stepMode = false; },
    step(seconds: number, input: InputFrame): void { game.advance(seconds, input); },
    bot(name: 'handsOff' | 'tucker', seconds: number): void { const b = name === 'handsOff' ? handsOff : tucker; game.advance(seconds, (s) => b(game.world!, s)); },
    /** Keep feeding this input while drawing. Pass null to hand back control. */
    hold(i: InputFrame | null): void { game.input.scripted = i; },
    /** Hold a line u metres right of centre until a test passes. */
    line(u: number, test: (s: SimState) => boolean, max = 40, btn: (s: SimState) => number = () => 0): boolean { const b = follow(() => u); for (let i = 0; i < max * 60; i++) { game.advance(1 / 60, (s) => ({ ...b(game.world!, s), ...(s.mode === 'gate' ? {} : { btn: btn(s) }) })); if (test(game.state!)) return true; } return false; },
    /** Ride the pipe wall to wall, holding a trick in the air. */
    pipe(seconds: number, o: { spinFor?: number; btn?: number; btnFor?: number; grab?: number } = {}): void { const b = piper((t) => ({ steer: t < (o.spinFor ?? 0) ? -127 * game.state!.air.pipeSide : 0, btn: (t < (o.btnFor ?? 0) ? o.btn ?? 0 : 0) | (t > 0.35 && t < 1.2 ? o.grab ?? 0 : 0) })); game.advance(seconds, (s) => b(game.world!, s)); },
    until(input: InputFrame, test: (s: SimState) => boolean, max = 60): boolean { for (let i = 0; i < max * 60; i++) { game.advance(1 / 60, input); if (test(game.state!)) return true; } return false; },
    /** Ride hands off to a kicker, then hold keys at the lip. Stops stopAt seconds into the air, or on landing. */
    trick(id: string, o: { steer?: number; spinFor?: number; btn?: number; btnFor?: number; grab?: number; grabFrom?: number; grabTo?: number; stopAt?: number }): string[] {
      const f = game.park!.course.forms.find((q) => q.id === id)!, names: string[] = [];
      for (let i = 0; i < 120 * 120; i++) {
        const s = game.state!, d = -s.p.z, t = s.mode === 'air' && s.air.feature === id ? s.air.t : -1, near = d > f.d1 - 2.6 && d <= f.d1 + 0.2 || t >= 0;
        const input = { steer: near && t < (o.spinFor ?? 0) ? o.steer ?? 0 : 0, btn: (near && t < (o.btnFor ?? 0) ? o.btn ?? 0 : 0) | (t > (o.grabFrom ?? 0.4) && t < (o.grabTo ?? 0) ? o.grab ?? 0 : 0) | (s.mode === 'gate' ? 16 : 0) };
        game.advance(1 / 60, input);
        for (const e of game.state!.events) if (e.type === 'land' && e.scored) names.push(...e.names, e.outcome, String(e.points));
        if (t >= 0 && o.stopAt !== undefined && t >= o.stopAt) break;
        if (d > f.d1 + 3 && game.state!.mode !== 'air') break;
      }
      return names;
    },
    draw(dt = 1 / 60): void { game.update(dt); },
    state: () => ({ mode: game.state?.mode, d: game.state ? -game.state.p.z : 0, score: game.state?.judge.score ?? 0, finished: game.state?.finished, phase: game.phase, screen: game.screens.current, speed: game.state ? Math.hypot(game.state.v.x, game.state.v.y, game.state.v.z) * 3.6 : 0 }),
    /** Hold a pose in front of the camera, for checking the rider up close. */
    pose(over: Partial<Motion>, cam: [number, number, number], aim = 0.9, up = 0, d = 46): number[] {
      const c = game.park!.course, rig = game.avatar.rig, x = c.centre(d), y = c.height(x, -d), m = { ...newMotion(), ...over }, k = game.stage.camera; rig.root.position.set(x, y + up, -d); rig.root.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, up ? 0 : -c.steep(d)).normalize());
      rig.snap(m); for (let i = 0; i < 70; i++) rig.update(m, 0.016); rig.root.updateMatrixWorld(true); k.position.set(x + cam[0], y + up + cam[1], -d + cam[2]); k.fov = 40; k.up.set(0, 1, 0); k.lookAt(x, y + up + aim, -d); game.stage.render(0.016, new THREE.Vector3(x, y + up + 1, -d)); return rig.handGap;
    },
    look(p: [number, number, number], at: [number, number, number], fov = 55): void { const c = game.park!.course, k = game.stage.camera, y = (d: number, u: number) => c.height(c.centre(d) + u, -d); k.position.set(c.centre(p[0]) + p[1], y(p[0], p[1]) + p[2], -p[0]); k.up.set(0, 1, 0); k.lookAt(c.centre(at[0]) + at[1], y(at[0], at[1]) + at[2], -at[0]); k.fov = fov; game.stage.render(0.016, game.avatar.centre); },
  };
  (window as unknown as { __peakline: typeof api }).__peakline = api;
  document.body.dataset.ready = '1';
}
export type TestApi = Parameters<typeof attach>[0];
