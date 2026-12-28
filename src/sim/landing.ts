import { LANDING } from '../config';
import { settle, type LineScore } from '../judge/judge';
import { payNote } from '../judge/names';
import { airLink, airPose } from './air';
import { crash } from './crash';
import { addScaled, copy, dot, flatten, len, norm, qApply, quat, scale, v3 } from './math';
import type { World } from './sim';
import type { Contact } from './surface';
import type { Outcome, SimState } from './types';

const DEG = 180 / Math.PI;
const q = quat(), up = v3(), fwd = v3(), dir = v3();

export interface Grade { outcome: Outcome; q: number }
/** off and lean in degrees, impact in m/s straight into the snow. */
export function grade(off: number, lean: number, impact: number): Grade {
  if (off <= LANDING.off && lean <= LANDING.lean && impact <= LANDING.impact) return { outcome: 'clean', q: 0 };
  const v = Math.max((off - LANDING.off) / LANDING.offRange, (lean - LANDING.lean) / LANDING.leanRange, (impact - LANDING.impact) / LANDING.impactRange);
  return v > 1 ? { outcome: 'crash', q: v } : { outcome: 'sketchy', q: Math.max(0, v) };
}

export function notesFor(score: LineScore): string[] {
  const out: string[] = [];
  for (const l of score.links) for (const n of payNote(l.seen, l.repeat, l.hitNo, l.hit)) if (!out.includes(n)) out.push(n);
  return out;
}

/** The rider has just met the snow. Judge it, bank the line, and carry on riding. */
export function touchdown(w: World, s: SimState, c: Contact): void {
  const o = s.air;
  airPose(q, s);
  qApply(up, q, 0, 1, 0);
  qApply(fwd, q, 0, 0, -1);
  const impact = Math.max(0, -dot(s.v, c.n));
  const lean = Math.acos(Math.min(1, Math.max(-1, dot(up, c.n)))) * DEG;
  copy(dir, s.v); flatten(dir, c.n);
  const speed = len(dir);
  flatten(fwd, c.n);
  if (len(fwd) < 0.05) copy(fwd, s.f);
  norm(fwd);
  let off = 0;
  if (speed > 1) { const a = Math.acos(Math.min(1, Math.abs(dot(dir, fwd)) / speed)) * DEG; off = Math.min(a, 180 - a); }

  const small = o.t < 0.35 && s.line.length === 0 && Math.abs(o.spin) < 0.8 && Math.abs(o.flip) < 0.5;
  const g: Grade = small && impact < LANDING.impact ? { outcome: 'clean', q: 0 } : grade(off, lean, impact);
  s.line.push(airLink(w, s, false));
  s.stats.bestAir = Math.max(s.stats.bestAir, o.t);
  if (g.outcome === 'crash') { copy(s.n, c.n); crash(w, s, 'landing', impact, null); return; }

  const r = settle(s.judge, s.line, g.outcome, g.q, w.opt);
  s.line = [];
  s.events.push({
    type: 'land', outcome: g.outcome, q: g.q, impact, off, points: r.points, names: r.score.links.map((l) => l.reading.name),
    notes: notesFor(r.score), mult: r.score.mult, newTrick: r.newTrick, scored: r.scored, doubled: r.doubled,
  });
  const vn = dot(s.v, c.n);
  if (vn < 0) addScaled(s.v, c.n, -vn);
  if (g.outcome === 'sketchy') { scale(s.v, 1 - 0.22 * g.q); s.wobble = 0.5 + g.q * 0.5; }
  copy(s.n, c.n); copy(s.f, fwd);
  s.snow = c.snow;
  s.mode = 'ground'; s.modeT = 0; s.loose = 0; s.held = false; s.slip = 0;
}
