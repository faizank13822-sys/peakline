// npx tsx scripts/medals.ts   What a park pays for easy, decent and strong runs, next to its medal scores.
import { PARKS } from '../src/parks/index';
import { buildPark } from '../src/parks/builder';
import { createState, step, summary, type World } from '../src/sim/sim';
import { follow, piper } from '../src/sim/bots';
import { BTN, type InputFrame, type SimState } from '../src/sim/types';

type Trick = (t: number, n: number, s: SimState) => InputFrame;
const L = -127, R = 127;
/** Tricks a player of each level would pick, cycled so nothing repeats too soon. */
const LEVELS: Record<string, Trick[]> = {
  easy: [(t) => ({ steer: t < 0.35 ? L : 0, btn: 0 }), (t) => ({ steer: 0, btn: t > 0.4 && t < 1.1 ? BTN.grab1 : 0 }), (t) => ({ steer: t < 0.35 ? R : 0, btn: 0 })],
  decent: [(t) => ({ steer: t < 0.7 ? L : 0, btn: t > 0.4 && t < 1.2 ? BTN.grab1 : 0 }), (t) => ({ steer: 0, btn: (t < 0.55 ? BTN.brake : 0) | (t > 0.6 && t < 1.2 ? BTN.grab2 : 0) }), (t) => ({ steer: t < 0.7 ? R : 0, btn: t > 0.4 && t < 1.2 ? BTN.grab3 : 0 }), (t) => ({ steer: 0, btn: t < 0.55 ? BTN.tuck : 0 })],
  strong: [(t) => ({ steer: t < 1.15 ? L : 0, btn: (t < 0.1 ? BTN.brake : 0) | (t > 0.35 && t < 1.4 ? BTN.grab1 : 0) }), (t) => ({ steer: t < 1.2 ? R : 0, btn: t > 0.35 && t < 1.4 ? BTN.grab2 : 0 }), (t) => ({ steer: 0, btn: (t < 1.1 ? BTN.brake : 0) | (t > 0.4 && t < 1.4 ? BTN.grab3 : 0) }), (t) => ({ steer: t < 1.15 ? R : 0, btn: (t < 0.1 ? BTN.tuck : 0) | (t > 0.35 && t < 1.4 ? BTN.grab1 : 0) }), (t) => ({ steer: t < 1.2 ? L : 0, btn: t > 0.35 && t < 1.4 ? BTN.grab3 : 0 })],
};
/** Someone who knows every trick: before each lip, try many tricks ahead of time and keep the best one that lands. */
function expert(w: World, share: number): number {
  let s = createState(w), plan: ((t: number) => InputFrame) | null = null, t0 = 0, done = ''; const c = w.course, base = follow(() => 0), k = [BTN.grab1, BTN.grab2, BTN.grab3]; let turn = 0;
  for (let i = 0; i < 120 * 240 && !s.finished; i++) {
    const d = -s.p.z, f = c.nextKicker(d, s.p.x - c.centre(d), 3.2);
    if (f && f.id !== done && s.mode === 'ground' && f.d1 - d < 2.6) {
      done = f.id; let best = -1; const from = i; turn++;
      for (const steer of [L, R]) for (const pre of [0, BTN.brake, BTN.tuck]) for (const hold of [0.35, 0.6, 0.85, 1.1, 1.35, 1.6]) for (const spin of [0, 1]) {
        if (!spin && !pre) continue; const g = k[(turn + (steer > 0 ? 1 : 0)) % 3];
        const p = (t: number): InputFrame => ({ steer: spin && t < hold ? steer : 0, btn: (t < (spin ? 0.12 : hold) ? pre : 0) | (t > 0.45 && t < 1.15 * share + 0.35 ? g : 0) });
        const q = structuredClone(s); let ok = false, flew = false; for (let j = 0; j < 600; j++) { step(w, q, q.mode === 'air' || !flew ? p(j / 120) : base(w, q)); if (q.mode === 'air') flew = true; if (q.events.some((e) => e.type === 'land')) { ok = q.events.some((e) => e.type === 'land' && e.outcome === 'clean'); break; } if (q.mode === 'crash') break; }
        if (!ok) continue; for (let j = 0; j < 150; j++) step(w, q, base(w, q)); const pts = summary(q).score; if (pts > best) { best = pts; plan = p; t0 = from; }
      }
    }
    const use = plan && (s.mode === 'air' || i - t0 < 60) ? plan((i - t0) / 120) : base(w, s); step(w, s, use); if (plan && i - t0 > 60 && s.mode !== 'air') plan = null;
  }
  return summary(s).score;
}
for (const def of PARKS) {
  const park = buildPark(def), row: string[] = [];
  for (const [name, set] of Object.entries(LEVELS)) {
    const w: World = { course: park.course, opt: { seed: 1, help: 'normal', discipline: 'ski', goofy: false, grabs: ['Safety', 'Mute', 'Japan'] } }, s = createState(w); let n = 0, was = '';
    const ride = park.course.pipes.length ? piper((t) => { const k = set[n % set.length](t, n, s); return { steer: k.steer ? -Math.abs(k.steer) * s.air.pipeSide : 0, btn: k.btn }; }) : follow(() => 0);
    let crashes = 0;
    for (let i = 0; i < 120 * 240 && !s.finished; i++) {
      const flying = s.mode === 'air' && s.air.kind !== 'snow'; if (was === 'air' && s.mode !== 'air') n++; was = flying ? 'air' : s.mode === 'air' ? was : s.mode;
      const long = flying && s.air.t + s.air.landT > 0.9, base = ride(w, s); step(w, s, long && !park.course.pipes.length ? set[n % set.length](s.air.t, n, s) : base);
      for (const e of s.events) if (e.type === 'land' && e.outcome === 'crash') crashes++;
    }
    row.push(`${name} ${Math.round(summary(s).score / 100) / 10}k${crashes ? ` (${crashes} crash)` : ''}${s.finished ? '' : ' UNFINISHED'}`);
  }
  if (!park.course.pipes.length) row.push(`expert ${Math.round(expert({ course: park.course, opt: { seed: 1, help: 'normal', discipline: 'ski', goofy: false, grabs: ['Safety', 'Mute', 'Japan'] } }, 1) / 100) / 10}k`);
  console.log(def.id.padEnd(13), row.join('  ').padEnd(64), 'medals', def.medals.map((m) => m / 1000 + 'k').join(' / '));
}
