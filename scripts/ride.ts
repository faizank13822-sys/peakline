import { buildPark } from '../src/parks/builder';
import { createState, step } from '../src/sim/sim';
import { handsOff, tucker } from '../src/sim/bots';
import type { SimOptions } from '../src/sim/types';
const id = process.argv[2] ?? 'last-light';
const { PARKS } = await import('../src/parks/index');
const def = PARKS.find((p) => p.id === id)!;
let t0 = performance.now();
const park = buildPark(def);
console.log(id, 'built in', (performance.now() - t0).toFixed(0), 'ms; length', park.course.length.toFixed(0), 'finish', park.course.finish.toFixed(0), 'trees', park.trees.length, 'rocks', park.rocks.length, 'obst', park.course.obstacles.length);
for (const f of park.course.forms) console.log('  form', f.id, f.style, f.d0.toFixed(1), '→', f.d1.toFixed(1), 'dig', f.dig.toFixed(2), 'h', (f.h[f.h.length - 1] - park.course.ground(f.u, f.d1 + 0.05)).toFixed(2));
const opt: SimOptions = { seed: 1, help: 'normal', discipline: 'ski', goofy: false, grabs: ['Safety', 'Mute', 'Japan'] };
for (const [name, bot] of [['hands off', handsOff], ['tuck', tucker]] as const) {
  const w = { course: park.course, opt }, s = createState(w);
  console.log('---', name);
  t0 = performance.now();
  let lastD = 0, air = 0;
  for (let i = 0; i < 120 * 400 && !s.finished; i++) {
    step(w, s, bot(w, s));
    const d = -s.p.z, kmh = Math.hypot(s.v.x, s.v.y, s.v.z) * 3.6;
    for (const e of s.events) {
      if (e.type === 'takeoff' && e.kind !== 'snow') { console.log(`${(s.tick / 120).toFixed(1)}s d=${d.toFixed(1)} u=${(s.p.x - park.course.centre(d)).toFixed(2)} takeoff ${e.kind} ${s.air.feature} ${kmh.toFixed(0)} km/h, predicted ${s.air.landT.toFixed(2)}s`); air = d; }
      else if (e.type === 'land' && (e.scored || e.outcome !== 'clean')) console.log(`${(s.tick / 120).toFixed(1)}s d=${d.toFixed(1)} land ${e.outcome} q=${e.q.toFixed(2)} impact ${e.impact.toFixed(1)} off ${e.off.toFixed(0)} air ${s.air.t.toFixed(2)}s dist ${(d - air).toFixed(1)} pts ${e.points} ${e.names.join(' / ')} slope ${(Math.atan(park.course.steep(d)) * 57.3).toFixed(0)}`);
      else if (['railOn', 'railOff', 'crash', 'bounds', 'finish'].includes(e.type)) console.log(`${(s.tick / 120).toFixed(1)}s d=${d.toFixed(1)} ${JSON.stringify(e)} ${kmh.toFixed(0)} km/h`);
    }
    if (process.argv[3] && d > lastD + +process.argv[3]) { lastD = d; console.log(`    d=${d.toFixed(0)} u=${(s.p.x - park.course.centre(d)).toFixed(2)} ${kmh.toFixed(0)}km/h ${s.mode} slip ${(s.slip * 57).toFixed(1)}`); }
  }
  console.log(name, s.finished ? 'finished' : 'DID NOT FINISH', (s.tick / 120).toFixed(1), 's score', s.judge.score, 'top', (s.stats.topSpeed * 3.6).toFixed(0), `(${((performance.now() - t0) * 1000 / s.tick).toFixed(1)} µs/tick)`);
}
