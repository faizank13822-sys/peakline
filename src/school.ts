/** Short lessons on Last Light. Each one watches what the rider does and passes only when it really happened. */
import type { Action } from './input/input';
import type { SimEvent, SimState } from './sim/types';

export interface LessonMemo { a: number; b: number; c: number }
export interface Lesson {
  id: string; name: string; about: string;
  /** Mark on Last Light where the lesson starts. */
  at: string;
  /** Speed out of the gate in m/s, so short run-ups still reach the kicker's window. */
  drop?: number;
  /** Plain steps. {action} becomes the current key or button. */
  steps: string[];
  check: (s: SimState, events: SimEvent[], m: LessonMemo, dt: number) => number;
}
export const key = (a: Action) => `{${a}}`;
const landed = (ev: SimEvent[]) => ev.find((e) => e.type === 'land' && e.outcome !== 'crash' && e.scored) as Extract<SimEvent, { type: 'land' }> | undefined;
const last = (s: SimState) => s.judge.tricks[s.judge.tricks.length - 1];

/** check returns progress from 0 to 1. Reaching 1 passes the lesson. */
export const LESSONS: Lesson[] = [
  { id: 'carve', name: 'Carving', about: 'Turn both ways and feel the edge bite', at: '4', steps: [`Press ${key('pop')} to drop in.`, `Hold ${key('left')} to carve left, then ${key('right')} to carve right. Short, smooth turns keep your speed.`],
    check: (s, _e, m, dt) => { if (s.mode === 'ground' && Math.hypot(s.v.x, s.v.z) > 5 && Math.abs(s.slip) > 0.03 && !s.braking) { if (s.edge < -0.6) m.a += dt; if (s.edge > 0.6) m.b += dt; } return Math.min(1, m.a / 0.9) * 0.5 + Math.min(1, m.b / 0.9) * 0.5; } },
  { id: 'pop', name: 'Popping', about: 'Load the legs, let go at the lip', at: 'k1-52', drop: 4, steps: [`Hold ${key('pop')} on the way up the kicker to load your legs.`, 'Let go right at the lip for extra height, and land it.'],
    check: (_s, e, m) => { for (const x of e) { if (x.type === 'takeoff' && x.pop > 0.55 && x.kind === 'kicker') m.a = 1; if (x.type === 'crash') m.a = 0; } return m.a ? (landed(e) ? 1 : 0.5) : 0; } },
  { id: 'spin', name: 'Spinning', about: 'Land a clean 360', at: 'k1-52', drop: 4, steps: [`Hold ${key('left')} or ${key('right')} as you leave the lip. The keys you hold there choose the trick.`, 'Let go to open up and slow down, so you finish facing forward.'],
    check: (s, e) => (landed(e) && last(s)?.spin >= 360 && last(s).outcome === 'clean' ? 1 : 0) },
  { id: 'grab', name: 'Grabbing', about: 'Hold a grab for half a second', at: 'k2-70', drop: 14.5, steps: [`In the air, hold ${key('grab1')}, ${key('grab2')} or ${key('grab3')}.`, 'Keep hold for at least half a second, let go before you land.'],
    check: (s, e) => (landed(e) && (last(s)?.grabHold ?? 0) >= 0.5 ? 1 : s.mode === 'air' ? Math.min(0.9, Math.max(...s.air.grabBest) / 0.5 * 0.9) : 0) },
  { id: 'cork', name: 'Corks', about: 'Tip a spin off its axis', at: 'k2-70', drop: 14.5, steps: [`Hold ${key('brake')} together with ${key('left')} or ${key('right')} at the lip.`, `Let go of ${key('brake')} after about half a second, then the spin once you see the landing.`],
    check: (s, e) => (landed(e) && last(s)?.family === 'cork' ? 1 : 0) },
  { id: 'rail', name: 'Rails', about: 'Slide a rail for a second and keep your balance', at: 'r1-60', drop: 9, steps: ['Ride straight up the little ramp and onto the rail.', `Tap ${key('left')} or ${key('right')} to stay balanced. Hold one to turn the slide. ${key('pop')} hops off.`],
    check: (s, e, m) => { if (s.mode === 'rail') m.a = Math.max(m.a, s.rail.t); return m.a >= 1 && landed(e) ? 1 : Math.min(0.9, m.a * 0.9); } },
  { id: 'switch', name: 'Switch', about: 'Land backward and ride it out', at: 'k1-52', drop: 4, steps: [`Tap ${key('left')} or ${key('right')} at the lip for a 180, so you land riding backward.`, 'Stay backward for two seconds. Tricks started this way pay more.'],
    check: (s, _e, m, dt) => { const v = Math.hypot(s.v.x, s.v.z), back = s.mode === 'ground' && v > 3 && s.v.x * s.f.x + s.v.y * s.f.y + s.v.z * s.f.z < -v * 0.7; m.a = back ? m.a + dt : s.mode === 'air' ? m.a : 0; return Math.min(1, m.a / 2); } },
];
