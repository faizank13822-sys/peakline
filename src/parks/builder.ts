/** Turns a park data file into a Course the simulation can ride and the renderer can draw. */
import { DECK_SLOPE, KICKERS, type KickerSize } from '../config';
import { clamp, rng, smooth, v3 } from '../sim/math';
import { Course, STEP, type CourseShape, type Form, type IcePatch, type Rail } from '../sim/surface';
import type { RunSummary } from '../judge/judge';

const RAD = Math.PI / 180;
const tan = (deg: number) => Math.tan(deg * RAD);

export type TrackPiece =
  | { t: 'seg'; len: number; deg: number }
  | { t: 'kick'; size: KickerSize; id: string; name: string; run?: number }
  | { t: 'mark'; name: string };
export const seg = (len: number, deg: number): TrackPiece => ({ t: 'seg', len, deg });
export const kick = (size: KickerSize, id: string, name: string): TrackPiece => ({ t: 'kick', size, id, name });
export const mark = (name: string): TrackPiece => ({ t: 'mark', name });

/** Position down the course: metres, or a mark plus an offset such as "r1+4". */
export type At = number | string;

export interface RailDef {
  t: 'rail'; id: string; name: string; at: At; u?: number; len: number; h?: number;
  look?: Rail['look'];
  /** [fraction of length, height above the snow there] for kinked rails. */
  knots?: [number, number][];
  /** Sideways offset at the far end, for curved rails. */
  curve?: number;
  /** Break in the middle, as fractions of length. */
  gapAt?: [number, number];
  ramp?: boolean;
  half?: number;
}
export interface LipDef {
  t: 'lip'; id: string; name: string; at: At; u?: number; hw: number; h: number; angle: number;
  style: 'natural' | 'cliff' | 'park'; side?: number; radius?: number; gap?: number; landAngle?: number;
}
export interface RoofDef {
  t: 'roof'; id: string; name: string; at: At; u?: number; hw: number; len: number;
  /** [metres from the start, height above the nominal ground at the start]. */
  knots: [number, number][];
  feature?: boolean;
}
export type FeatureDef = RailDef | LipDef | RoofDef;

export interface Goal { id: string; text: string; test: (run: RunSummary) => boolean }

export interface Light {
  /** Sun or moon direction: degrees above the horizon, and degrees clockwise from straight downhill. */
  elevation: number; azimuth: number;
  sun: string; sunPower: number;
  zenith: string; mid: string; horizon: string; glow: string;
  skyFill: string; groundFill: string; fill: number;
  fog: string; fogDensity: number; fogHeight: number;
  exposure: number; stars: number; clouds: number; cloudTint: string;
  gradeShadow: string; gradeHigh: string; contrast: number; saturation: number;
  /** Moving cloud shadow, 0 to 1. */
  cover?: number;
}
export interface Scenery {
  trees: (u: number, d: number) => number;
  treeSpacing: number;
  treeHeight: [number, number];
  rocks: (u: number, d: number) => number;
  rockScale?: number;
  dark: boolean;
  ridge: { height: number; near: number; seed: number; snow: number };
  cloudSea?: number;
  crystals: number; snowfall: number;
  lamps?: { every: number; side: number; from: number; to: number; warm: string; both?: boolean }[];
  village?: boolean; lake?: boolean; lift?: number; startTower?: boolean;
  snowGuns?: At[];
  cliffs?: boolean;
}
export interface ParkDef {
  id: string; name: string; order: number; kind: string; blurb: string; place: string;
  track: TrackPiece[];
  curve?: ([At, number])[];
  shape: Omit<CourseShape, 'seed'>;
  seed: number;
  features: FeatureDef[];
  pipe?: { from: string; to: string; flat: number; radius: number };
  ice?: { from: At; to: At; u0: number; u1: number }[];
  light: Light;
  scenery: Scenery;
  medals: [number, number, number];
  goals: Goal[];
  gondola: { u: number; h: number };
  /** Where the finish line sits. Defaults to just before the end. */
  finishAt?: At;
}

export interface Tree { x: number; y: number; z: number; h: number; kind: number; rot: number; lean: number; snow: number }
export interface Rock { x: number; y: number; z: number; s: number; rot: number; kind: number }
export interface Park { def: ParkDef; course: Course; marks: Map<string, number>; trees: Tree[]; rocks: Rock[]; at: (a: At) => number }

function buildProfile(course: Course, track: TrackPiece[], marks: Map<string, number>) {
  const joints: { d: number; m0: number; m1: number; r: number }[] = [];
  const kicks: { size: KickerSize; id: string; name: string; d: number }[] = [];
  const first = track.find((p) => p.t === 'seg') as { deg: number };
  let d = 0, m = tan(Math.min(first.deg, 9));
  const pieces: { d: number; run: number; m: number; knuckle?: boolean }[] = [];
  const add = (run: number, slope: number, knuckle = false) => { pieces.push({ d, run, m: slope, knuckle }); d += run; };
  for (const p of track) {
    if (p.t === 'mark') marks.set(p.name, d);
    else if (p.t === 'seg') add(p.len * Math.cos(p.deg * RAD), tan(p.deg));
    else {
      const k = KICKERS[p.size];
      kicks.push({ size: p.size, id: p.id, name: p.name, d });
      add(k.gap, tan(DECK_SLOPE));
      add(k.length * Math.cos(k.landing * RAD), tan(k.landing), true);
    }
  }
  let prevRun = 60, wasLanding = false;
  for (const p of pieces) {
    const turn = Math.abs(Math.atan(p.m) - Math.atan(m));
    const radius = p.knuckle ? 14 : p.m > m ? 70 : 46;
    const r = clamp(radius * turn * 0.5, 1.2, Math.min(prevRun, p.run) * 0.42);
    // Landings keep their full slope to the very bottom; the runout curve starts after it.
    joints.push({ d: p.d + (wasLanding ? r * 0.85 : 0), m0: m, m1: p.m, r });
    m = p.m; prevRun = p.run; wasLanding = !!p.knuckle;
  }
  const end = d + 220, n = Math.ceil((end - course.d0) / STEP) + 1;
  course.y = new Float64Array(n); course.m = new Float64Array(n);
  let j = 0, slope = joints[0].m0;
  const slopeAt = (x: number) => {
    let s = joints[0].m0;
    for (let i = Math.max(0, j - 1); i < joints.length; i++) {
      const q = joints[i];
      if (x > q.d + q.r) s = q.m1;
      else if (x > q.d - q.r) { s = q.m0 + (q.m1 - q.m0) * smooth(q.d - q.r, q.d + q.r, x); break; } else { s = q.m0; break; }
    }
    return s;
  };
  let y = 0;
  const start = -course.d0 / STEP;
  for (let i = 0; i < n; i++) {
    const x = course.d0 + i * STEP;
    while (j < joints.length && x > joints[j].d + joints[j].r + 1) j++;
    const s = slopeAt(x);
    if (i > 0) y -= (slope + 4 * slopeAt(x - STEP / 2) + s) / 6 * STEP;
    slope = s;
    course.y[i] = y; course.m[i] = s;
  }
  const y0 = course.y[Math.round(start)];
  for (let i = 0; i < n; i++) course.y[i] -= y0;
  course.length = d;
  return kicks;
}

/** A ramp that curls smoothly from the slope up to the lip, digging a channel when it needs the room. */
function ramp(course: Course, o: {
  id: string; name: string; style: Form['style']; lip: number; u: number; hw: number; side: number;
  height: number; angle: number; radius: number; feature: boolean;
  gap?: number; landing?: number; landAngle?: number; window?: readonly [number, number, number];
}): Form {
  const lipBase = course.nominal(o.u, o.lip);
  const end = o.angle * RAD;
  // Curvature eases in over the first fifth so the legs are not jolted.
  const ease = (t: number) => (t < 0.2 ? (t * t) / 0.4 : t - 0.1) / 0.9;
  let L = 4, dig = -1, heights = new Float64Array(0);
  const from = (x: number) => Math.atan(-course.steep(x));
  L = Math.max(3, o.radius * Math.abs(end - from(o.lip - 6)) / 0.9);
  for (let tries = 0; tries < 200; tries++) {
    const a0 = from(o.lip - L), n = Math.ceil(L / STEP - 1e-6);
    heights = new Float64Array(n + 1);
    let y = 0;
    for (let i = 1; i <= n; i++) {
      const x0 = (i - 1) * STEP, x1 = Math.min(i * STEP, L), xm = (x0 + x1) / 2;
      y += Math.tan(a0 + (end - a0) * ease(xm / L)) * (x1 - x0);
      heights[i] = y;
    }
    dig = course.nominal(o.u, o.lip - L) + y - lipBase - o.height;
    if (dig >= -0.02) break;
    L *= 1.035;
  }
  dig = Math.max(0, dig);
  const top = lipBase + o.height, last = heights[heights.length - 1];
  for (let i = 0; i < heights.length; i++) heights[i] += top - last;
  return {
    id: o.id, name: o.name, style: o.style, d0: o.lip - L, d1: o.lip, u: o.u, hw: o.hw, side: o.side, h: heights,
    dig, digLen: clamp(dig * 16, 14, 55), lipHeight: o.height, lipAngle: o.angle,
    gap: o.gap ?? 0, landing: o.landing ?? 0, landAngle: o.landAngle ?? 0, window: o.window ?? null, feature: o.feature,
  };
}

export function buildPark(def: ParkDef): Park {
  const course = new Course();
  const marks = new Map<string, number>();
  course.shape = { ...def.shape, seed: def.seed };
  const kicks = buildProfile(course, def.track, marks);
  course.finish = course.length - 22;
  for (const k of kicks) marks.set(k.id, k.d);
  marks.set('end', course.length); marks.set('finish', course.finish);

  const at = (a: At): number => {
    if (typeof a === 'number' || /^\d+$/.test(a)) return Number(a);
    const m = /^([a-z0-9]+)([+-][\d.]+)?$/i.exec(a);
    const base = m && marks.get(m[1]);
    if (base === undefined || base === null) throw new Error(`${def.id}: unknown mark "${a}"`);
    return base + (m![2] ? parseFloat(m![2]) : 0);
  };
  if (def.finishAt !== undefined) { course.finish = at(def.finishAt); marks.set('finish', course.finish); }
  if (def.curve) course.curve = def.curve.map(([a, x]): [number, number] => [at(a), x]).sort((a, b) => a[0] - b[0]);

  if (def.pipe) {
    const d0 = at(def.pipe.from), d1 = at(def.pipe.to), slope = Math.atan(course.steep((d0 + d1) / 2));
    const max = 86 * RAD, { flat, radius: r } = def.pipe;
    course.pipes.push({
      id: `${def.id}-pipe`, d0, d1, x: course.centre(d0), y0: course.profile(d0), slope, sin: Math.sin(slope), cos: Math.cos(slope),
      flat, r, max, half: flat + r * Math.sin(max), lip: r * (1 - Math.cos(max)),
    });
  }

  for (const k of kicks) {
    const c = KICKERS[k.size];
    course.forms.push(ramp(course, {
      id: k.id, name: k.name, style: 'park', lip: k.d, u: 0, hw: c.hw, side: 1.5, height: c.height, angle: c.angle,
      radius: c.radius, feature: true, gap: c.gap, landing: c.length, landAngle: c.landing, window: c.window,
    }));
  }
  for (const f of def.features) {
    const d = at(f.at), u = f.u ?? 0;
    if (f.t === 'lip') {
      course.forms.push(ramp(course, {
        id: f.id, name: f.name, style: f.style, lip: d, u, hw: f.hw, side: f.side ?? (f.style === 'park' ? 1.5 : 0.55),
        height: f.h, angle: f.angle, radius: f.radius ?? 16, feature: true, gap: f.gap, landAngle: f.landAngle,
      }));
    } else if (f.t === 'roof') {
      const base = course.nominal(u, d), n = Math.ceil(f.len / STEP - 1e-6), h = new Float64Array(n + 1);
      for (let i = 0; i <= n; i++) {
        const x = Math.min(i * STEP, f.len);
        let k = 1;
        while (k < f.knots.length - 1 && f.knots[k][0] < x) k++;
        const [xa, ya] = f.knots[k - 1], [xb, yb] = f.knots[k];
        h[i] = base + ya + (yb - ya) * clamp((x - xa) / (xb - xa), 0, 1);
      }
      course.forms.push({
        id: f.id, name: f.name, style: 'roof', d0: d, d1: d + f.len, u, hw: f.hw, side: 40, h, dig: 0, digLen: 0,
        lipHeight: f.knots[f.knots.length - 1][1], lipAngle: 0, gap: 0, landing: 0, landAngle: 0, window: null, feature: f.feature ?? true,
      });
    }
  }
  course.index();
  for (const f of def.features) {
    if (f.t !== 'rail') continue;
    const d = at(f.at), u = f.u ?? 0, h = f.h ?? 0.55, knots = f.knots ?? [[0, h], [1, h]];
    const point = (t: number) => {
      const dd = d + t * f.len, uu = u + (f.curve ?? 0) * t * t;
      let k = 1;
      while (k < knots.length - 1 && knots[k][0] < t) k++;
      const [ta, ha] = knots[k - 1], [tb, hb] = knots[k];
      const da = d + ta * f.len, db = d + tb * f.len;
      const ya = course.nominal(u + (f.curve ?? 0) * ta * ta, da) + ha, yb = course.nominal(u + (f.curve ?? 0) * tb * tb, db) + hb;
      return v3(course.centre(dd) + uu, ya + (yb - ya) * clamp((t - ta) / (tb - ta), 0, 1), -dd);
    };
    const parts: [number, number][] = f.gapAt ? [[0, f.gapAt[0]], [f.gapAt[1], 1]] : [[0, 1]];
    for (const [a, b] of parts) {
      const stops = new Set<number>([a, b]);
      for (const [t] of knots) if (t > a && t < b) stops.add(t);
      if (f.curve || def.curve) for (let i = 1; i < 16; i++) stops.add(a + (b - a) * i / 16);
      const pts = [...stops].sort((x, y) => x - y).map(point), cum = [0];
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i], q = pts[i - 1];
        cum.push(cum[i - 1] + Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z));
      }
      const look = f.look ?? 'rail';
      course.rails.push({ id: f.id, name: f.name, look, pts, cum, total: cum[cum.length - 1], half: f.half ?? (look === 'box' ? 0.3 : 0.05), posts: look === 'rail' || look === 'box' });
    }
    if (f.ramp !== false) {
      // A short S-shaped step that lifts the rider level with the bar and leaves them running along it.
      const lip = d - 0.8, rise = knots[0][1] + 0.03, L = 6 + rise * 9, n = Math.ceil(L / STEP - 1e-6), h2 = new Float64Array(n + 1);
      for (let i = 0; i <= n; i++) { const x = Math.min(i * STEP, L); h2[i] = course.nominal(u, lip - L + x) + rise * smooth(0, 1, x / L) + 0.004; }
      course.forms.push({
        id: f.id, name: f.name, style: 'rail', d0: lip - L, d1: lip, u, hw: look(f) === 'box' ? 1.75 : 1.5, side: 1.3, h: h2, dig: 0, digLen: 0,
        lipHeight: rise, lipAngle: 0, gap: 0, landing: 0, landAngle: 0, window: null, feature: false,
      });
    }
  }
  for (const i of def.ice ?? []) course.ice.push({ d0: at(i.from), d1: at(i.to), u0: i.u0, u1: i.u1 } satisfies IcePatch);
  course.index();
  const park: Park = { def, course, marks, trees: [], rocks: [], at };
  scatter(park);
  course.index();
  return park;
}
const look = (f: RailDef) => f.look ?? 'rail';

/** Distance to the nearest thing the player needs a clear path around. */
function clearOf(course: Course, u: number, d: number, margin: number): boolean {
  for (const f of course.forms) {
    if (d > f.d0 - 6 && d < f.d1 + f.gap + 14 && Math.abs(u - f.u) < f.hw + margin) return false;
  }
  for (const r of course.rails) {
    for (const p of r.pts) if (Math.abs(-p.z - d) < 7 && Math.abs(p.x - course.centre(d) - u) < 3.5) return false;
  }
  return true;
}

function scatter(park: Park): void {
  const { def, course } = park, s = def.scenery, r = rng(def.seed * 7919 + 13), c = s.treeSpacing;
  const reach = 250;
  for (let d = -70; d < course.length + 170; d += c) {
    for (let u = -reach; u < reach; u += c) {
      const uu = u + (r() - 0.5) * c * 0.95, dd = d + (r() - 0.5) * c * 0.95, roll = r();
      const size = r(), kind = r(), rot = r(), lean = r(), snow = r();
      const thin = Math.abs(uu) > 120 ? 0.75 : 1;
      if (roll < s.trees(uu, dd) * thin && clearOf(course, uu, dd, 2.6)) {
        const x = course.centre(dd) + uu, y = course.height(x, -dd);
        const h = s.treeHeight[0] + (s.treeHeight[1] - s.treeHeight[0]) * (size * size * 0.7 + 0.3 * size);
        park.trees.push({ x, y: y - 0.25, z: -dd, h, kind: Math.floor(kind * 5), rot: rot * Math.PI * 2, lean: (lean - 0.5) * 0.09, snow });
        if (Math.abs(uu) < course.shape.bound + 6) course.obstacles.push({ x, z: -dd, r: 0.16 + h * 0.012, top: y + h * 0.9, kind: 'tree' });
      } else if (roll > 1 - s.rocks(uu, dd) && clearOf(course, uu, dd, 3)) {
        const x = course.centre(dd) + uu, y = course.height(x, -dd), size2 = (0.7 + size * size * 2.6) * (s.rockScale ?? 1);
        park.rocks.push({ x, y, z: -dd, s: size2, rot: rot * Math.PI * 2, kind: Math.floor(kind * 4) });
        if (Math.abs(uu) < course.shape.bound + 6) course.obstacles.push({ x, z: -dd, r: size2 * 0.62, top: y + size2 * 0.55, kind: 'rock' });
      }
    }
  }
}
