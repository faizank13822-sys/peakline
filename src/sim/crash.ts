import { DT, G, RIDE } from '../config';
import { settle } from '../judge/judge';
import { addScaled, copy, dot, flatten, len, norm, scale, set, v3 } from './math';
import type { World } from './sim';
import type { Obstacle } from './surface';
import type { SimState } from './types';

const contact = { dist: 0, n: v3(0, 1, 0), snow: 0 as 0 | 1 | 2, form: -1, pipe: -1 };

export function crash(w: World, s: SimState, reason: string, impact: number, hit: Obstacle | null): void {
  const r = settle(s.judge, s.line, 'crash', 1, w.opt);
  s.line = [];
  s.stats.crashes++;
  s.events.push({
    type: 'land', outcome: 'crash', q: 1, impact, off: 0, points: 0, names: r.score.links.map((l) => l.reading.name), notes: [],
    mult: r.score.mult, newTrick: false, scored: r.scored, doubled: false,
  });
  s.events.push({ type: 'crash', reason, impact });
  s.mode = 'crash'; s.modeT = 0;
  s.held = false; s.load = 0; s.butter = 0; s.edge = 0; s.braking = false;
  if (hit) {
    const dx = s.p.x - hit.x, dz = s.p.z - hit.z, l = Math.sqrt(dx * dx + dz * dz) || 1;
    const vn = (s.v.x * dx + s.v.z * dz) / l;
    if (vn < 0) { s.v.x -= 1.3 * vn * dx / l; s.v.z -= 1.3 * vn * dz / l; }
    s.p.x = hit.x + dx / l * (hit.r + 0.45); s.p.z = hit.z + dz / l * (hit.r + 0.45);
    scale(s.v, 0.45);
  } else if (reason === 'wall') { s.v.x *= -0.2; s.v.z *= -0.2; s.v.y = Math.min(0, s.v.y); }
  copy(s.crashV, s.v);
}

/** Tumble, slide, stand up, carry on. */
export function stepCrash(w: World, s: SimState): void {
  s.modeT += DT;
  s.v.y -= G * DT;
  addScaled(s.p, s.v, DT);
  const c = w.course;
  c.probe(s.p.x, s.p.y, s.p.z, contact);
  if (contact.dist <= 0) {
    addScaled(s.p, contact.n, -contact.dist);
    const vn = dot(s.v, contact.n);
    if (vn < 0) addScaled(s.v, contact.n, vn < -4 ? -1.25 * vn : -vn);
    copy(s.n, contact.n);
    const sp = len(s.v), drop = (2.5 + sp * 1.5) * DT;
    if (sp > 0) scale(s.v, Math.max(0, sp - drop) / sp);
  }
  const o = c.hit(s.p.x, s.p.y, s.p.z, 0.4);
  if (o) {
    const dx = s.p.x - o.x, dz = s.p.z - o.z, l = Math.sqrt(dx * dx + dz * dz) || 1;
    s.p.x = o.x + dx / l * (o.r + 0.42); s.p.z = o.z + dz / l * (o.r + 0.42);
    scale(s.v, 0.3);
  }
  if (s.modeT >= RIDE.crashTime && contact.dist <= 0.3) {
    s.mode = 'ground'; s.modeT = 0;
    const sp = len(s.v);
    if (sp > 3) scale(s.v, 3 / sp);
    flatten(s.v, s.n);
    const d = -s.p.z;
    set(s.f, c.bend(d), 0, -1);
    if (sp > 1.5) copy(s.f, s.v);
    flatten(s.f, s.n); norm(s.f, 0, 0, -1);
    s.slip = 0; s.loose = 0;
    s.events.push({ type: 'up' });
  }
}
