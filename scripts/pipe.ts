import { buildPark } from '../src/parks/builder';
import { emberPipe } from '../src/parks/ember-pipe';
import { createState, step } from '../src/sim/sim';
import { piper } from '../src/sim/bots';
const park = buildPark(emberPipe), w = { course: park.course, opt: { seed: 1, help: 'normal' as const, discipline: 'ski' as const, goofy: false, grabs: ['Safety', 'Mute', 'Japan'] as [string, string, string] } };
for (const [n, spin] of [['straight', 0], ['spin', 1]] as const) {
  const s = createState(w), bot = piper((t) => ({ steer: spin && t < 0.62 ? -127 * s.air.pipeSide : 0, btn: 0 }));
  console.log('---', n);
  for (let i = 0; i < 120 * 90 && !s.finished; i++) {
    step(w, s, bot(w, s)); const x = s.p.x - w.course.pipes[0].x;
    for (const e of s.events) {
      if (e.type === 'takeoff') console.log((s.tick / 120).toFixed(1), 'takeoff', e.kind, 'd', (-s.p.z).toFixed(0), 'x', x.toFixed(1), 'v', [s.v.x, s.v.y, s.v.z].map((q) => q.toFixed(1)).join(), 'pop', e.pop.toFixed(2), 'side', s.air.pipeSide, 'sw', s.air.sw);
      if (e.type === 'land') console.log((s.tick / 120).toFixed(1), 'land', e.outcome, 'x', x.toFixed(2), 'imp', e.impact.toFixed(1), 'off', e.off.toFixed(0), 't', s.air.t.toFixed(2), 'peak', s.air.peak.toFixed(1), e.names.join(), e.points);
      if (e.type === 'crash') console.log('crash', e.reason);
    }
  }
  console.log('score', s.judge.score, 'crashes', s.stats.crashes);
}
