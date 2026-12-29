/**
 * The mountain as the simulation sees it: height, slope and snow type at any point.
 *
 * A park runs downhill along `d` (metres from the top, world -Z) with `u` metres to the right of
 * a gently curving centre line. On top of that ground sit "forms" (kickers, cliffs, roofs, rail
 * ramps), each an extruded profile with a hard lip, and sometimes a halfpipe, which is a true
 * swept surface because a height map cannot hold a near-vertical wall.
 */
import { clamp, fbm, noise2, smooth, type V3 } from './math';
import { GROOMED, ICE, POWDER, type SnowType } from './types';

export interface Form {
  id: string;
  name: string;
  style: 'park' | 'natural' | 'cliff' | 'rail' | 'roof';
  d0: number; d1: number;
  u: number; hw: number;
  /** Sideways fall of the flanks, as rise over run. */
  side: number;
  /** Absolute heights every STEP metres from d0; the last entry sits exactly on d1. */
  h: Float64Array;
  dig: number; digLen: number;
  lipHeight: number; lipAngle: number;
  gap: number; landing: number; landAngle: number;
  window: readonly [number, number, number] | null;
  feature: boolean;
}
export interface Rail {
  id: string; name: string;
  look: 'rail' | 'box' | 'balcony' | 'edge' | 'log';
  pts: V3[]; cum: number[]; total: number;
  half: number; posts: boolean;
}
export interface Pipe {
  id: string;
  d0: number; d1: number; x: number; y0: number;
  slope: number; sin: number; cos: number;
  flat: number; r: number; max: number;
  half: number; lip: number;
}
export interface Obstacle { x: number; z: number; r: number; top: number; kind: 'tree' | 'rock' | 'post' }
export interface IcePatch { d0: number; d1: number; u0: number; u1: number }

export interface Contact { dist: number; n: V3; snow: SnowType; form: number; pipe: number }

export const STEP = 0.25;

export interface SideShape { slope: number; rough: number }
export interface CourseShape {
  half: (d: number) => number;
  bowl: number;
  left: SideShape; right: SideShape;
  bound: number;
  ripple: number;
  seed: number;
  groomedAll?: boolean;
  powderAll?: boolean;
  iceAll?: boolean;
  /** House fronts: riders are turned back here instead of leaving the park. */
  wall?: number;
}

export class Course {
  /** Nominal centre-line height and slope. */
  y!: Float64Array; m!: Float64Array;
  d0 = -80;
  curve: [number, number][] = [[0, 0]];
  shape!: CourseShape;
  forms: Form[] = [];
  rails: Rail[] = [];
  pipes: Pipe[] = [];
  ice: IcePatch[] = [];
  obstacles: Obstacle[] = [];
  finish = 0;
  length = 0;
  startD = 0;
  private formAt: number[][] = [];
  private digAt: number[][] = [];
  private obsAt: number[][] = [];

  index(): void {
    const put = (map: number[][], a: number, b: number, i: number) => {
      for (let k = Math.floor((a - this.d0) / 8); k <= Math.floor((b - this.d0) / 8); k++) (map[k] ??= []).push(i);
    };
    this.formAt = []; this.digAt = []; this.obsAt = [];
    this.forms.forEach((f, i) => {
      put(this.formAt, f.d0 - 1, f.d1 + 1, i);
      if (f.dig > 0.01) put(this.digAt, f.d0 - f.digLen, f.d1 + 1, i);
    });
    this.obstacles.forEach((o, i) => put(this.obsAt, -o.z - 2, -o.z + 2, i));
  }

  centre(d: number): number {
    const c = this.curve;
    if (d <= c[0][0]) return c[0][1];
    for (let i = 1; i < c.length; i++) {
      if (d < c[i][0]) return c[i - 1][1] + (c[i][1] - c[i - 1][1]) * smooth(c[i - 1][0], c[i][0], d);
    }
    return c[c.length - 1][1];
  }
  /** Sideways drift of the centre line per metre downhill. */
  bend(d: number): number { return (this.centre(d + 0.5) - this.centre(d - 0.5)); }

  profile(d: number): number {
    const t = (d - this.d0) / STEP, last = this.y.length - 1;
    if (t <= 0) return this.y[0] - t * STEP * this.m[0];
    if (t >= last) return this.y[last] - (t - last) * STEP * this.m[last];
    const i = Math.floor(t), f = t - i;
    const a = this.y[i], b = this.y[i + 1], ma = -this.m[i] * STEP, mb = -this.m[i + 1] * STEP;
    const f2 = f * f, f3 = f2 * f;
    return (2 * f3 - 3 * f2 + 1) * a + (f3 - 2 * f2 + f) * ma + (-2 * f3 + 3 * f2) * b + (f3 - f2) * mb;
  }
  /** Tangent of the downhill angle on the centre line. */
  steep(d: number): number {
    const t = clamp((d - this.d0) / STEP, 0, this.m.length - 1.001), i = Math.floor(t);
    return this.m[i] + (this.m[i + 1] - this.m[i]) * (t - i);
  }

  /** Ground without forms or run-in channels. */
  nominal(u: number, d: number): number {
    const s = this.shape, hw = s.half(d), a = Math.abs(u);
    let h = this.profile(d);
    for (let i = 0; i < this.pipes.length; i++) {
      const p = this.pipes[i];
      const k = Math.min(smooth(p.d0 - 46, p.d0 - 6, d), 1 - smooth(p.d1 + 2, p.d1 + 24, d));
      if (k > 0) {
        const deck = p.lip / p.cos;
        if (a >= p.half) h += deck * k;
        else if (d >= p.d0 && d <= p.d1) h += this.pipeRise(p, a) / p.cos;
        else h += deck * k * smooth(p.flat * 0.8, p.half + 1.5, a);
      }
    }
    if (a < hw) h += s.bowl * (a / hw) * (a / hw);
    else {
      const v = a - hw, side = u < 0 ? s.left : s.right;
      h += s.bowl + side.slope * v * v / (v + 14);
      h += side.rough * smooth(0, 26, v) * fbm(u * 0.021 + 7, d * 0.021, 3, s.seed + 5);
    }
    h += s.ripple * noise2(u * 0.055, d * 0.042, s.seed);
    if (s.powderAll) h += s.ripple * 1.8 * noise2(u * 0.028 + 40, d * 0.022, s.seed + 9);
    return h;
  }

  private pipeRise(p: Pipe, a: number): number {
    if (a <= p.flat) return 0;
    const da = Math.min(a - p.flat, p.r * Math.sin(p.max));
    return p.r - Math.sqrt(p.r * p.r - da * da);
  }

  ground(u: number, d: number): number {
    let h = this.nominal(u, d);
    const list = this.digAt[Math.floor((d - this.d0) / 8)];
    if (list) {
      for (let k = 0; k < list.length; k++) {
        const f = this.forms[list[k]];
        if (d >= f.d1) continue;
        const a = Math.abs(u - f.u);
        const w = 1 - smooth(f.hw + 1.5, f.hw + 11, a);
        if (w <= 0) continue;
        const into = smooth(f.d0 - f.digLen, f.d0, d);
        // Beside the ramp the channel fills back in; underneath it stays dug so the ramp is always on top.
        const fill = smooth(f.d0, f.d1, d) * smooth(f.hw, f.hw + 2, a);
        h -= (f.dig + (d > f.d0 ? 0.06 * (1 - smooth(f.hw - 0.2, f.hw + 0.4, a)) : 0)) * w * into * (1 - fill);
      }
    }
    return h;
  }

  /** Height of a form's top at this point, or -Infinity when outside its length. */
  formTop(f: Form, u: number, d: number, loose = false): number {
    if (!loose && (d < f.d0 || d > f.d1)) return -Infinity;
    const n = f.h.length - 1, t = clamp((d - f.d0) / STEP, 0, n), i = Math.min(Math.floor(t), n - 1);
    const span = i === n - 1 ? (f.d1 - f.d0) / STEP - i : 1;
    let y = f.h[i] + (f.h[i + 1] - f.h[i]) * clamp((t - i) / span, 0, 1);
    if (loose && d > f.d1) y += (d - f.d1) * (f.h[n] - f.h[n - 1]) / (span * STEP);
    if (loose && d < f.d0) y -= (f.d0 - d) * (f.h[1] - f.h[0]) / STEP;
    const over = Math.abs(u - f.u) - f.hw;
    if (over <= 0) return y;
    if (f.style !== 'natural' && f.style !== 'cliff') return y - over * f.side;
    // Wind-built shapes melt into the slope on either side.
    const reach = f.lipHeight / f.side * 1.6 + 1.5;
    if (over >= reach) return loose ? this.nominal(u, d) : -Infinity;
    const g = this.nominal(u, d), k = over / reach;
    return y > g ? g + (y - g) * (1 - k * k * (3 - 2 * k)) : y;
  }

  /** Index of the form that is the top surface here, or -1 for plain ground. */
  layer(u: number, d: number): number {
    const list = this.formAt[Math.floor((d - this.d0) / 8)];
    if (!list) return -1;
    let best = -1, top = this.ground(u, d);
    for (let k = 0; k < list.length; k++) {
      const h = this.formTop(this.forms[list[k]], u, d);
      if (h > top) { top = h; best = list[k]; }
    }
    return best;
  }
  private layerHeight(layer: number, x: number, d: number): number {
    const u = x - this.centre(d);
    return layer < 0 ? this.ground(u, d) : this.formTop(this.forms[layer], u, d, true);
  }

  height(x: number, z: number): number {
    const d = -z, u = x - this.centre(d);
    const l = this.layer(u, d);
    return l < 0 ? this.ground(u, d) : this.formTop(this.forms[l], u, d);
  }

  snowAt(u: number, d: number, layer: number): SnowType {
    if (layer >= 0) return this.forms[layer].style === 'cliff' || this.forms[layer].style === 'natural' ? POWDER : GROOMED;
    for (let i = 0; i < this.ice.length; i++) {
      const p = this.ice[i];
      if (d > p.d0 && d < p.d1 && u > p.u0 && u < p.u1) return ICE;
    }
    if (this.shape.powderAll) return POWDER;
    if (Math.abs(u) > this.shape.half(d) + 1) return POWDER;
    return this.shape.iceAll ? ICE : GROOMED;
  }

  /** Nearest surface to a point: signed distance above it, its normal, and what it is made of. */
  probe(x: number, y: number, z: number, out: Contact): Contact {
    const d = -z;
    for (let i = 0; i < this.pipes.length; i++) {
      const p = this.pipes[i];
      if (d < p.d0 || d > p.d1) continue;
      const a = x - p.x, aa = Math.abs(a), side = a < 0 ? -1 : 1;
      const b = (y - p.y0) * p.cos - (z + p.d0) * p.sin;
      if (aa <= p.flat) {
        out.dist = b; out.pipe = i; out.form = -1; out.snow = GROOMED;
        out.n.x = 0; out.n.y = p.cos; out.n.z = -p.sin;
        return out;
      }
      const da = aa - p.flat, db = b - p.r, r = Math.sqrt(da * da + db * db) || 1e-6;
      const phi = Math.atan2(da, -db);
      if (phi <= p.max && r < p.r + 1.2) {
        out.dist = p.r - r; out.pipe = i; out.form = -1; out.snow = GROOMED;
        const nb = -db / r;
        out.n.x = -side * da / r; out.n.y = nb * p.cos; out.n.z = -nb * p.sin;
        return out;
      }
      if (aa < p.half + 0.02) {
        out.dist = Math.max(0.2, b - p.lip); out.pipe = i; out.form = -1; out.snow = GROOMED;
        out.n.x = -side * Math.sin(p.max); out.n.y = Math.cos(p.max) * p.cos; out.n.z = -Math.cos(p.max) * p.sin;
        return out;
      }
    }
    const u = x - this.centre(d), l = this.layer(u, d);
    const e = 0.12;
    const h = this.layerHeight(l, x, d);
    const hx = (this.layerHeight(l, x + e, d) - this.layerHeight(l, x - e, d)) / (2 * e);
    const hz = -(this.layerHeight(l, x, d + e) - this.layerHeight(l, x, d - e)) / (2 * e);
    const k = 1 / Math.sqrt(1 + hx * hx + hz * hz);
    out.n.x = -hx * k; out.n.y = k; out.n.z = -hz * k;
    out.dist = (y - h) * k;
    out.form = l; out.pipe = -1;
    out.snow = this.snowAt(u, d, l);
    return out;
  }

  /** First obstacle the rider is touching, or null. */
  hit(x: number, y: number, z: number, r: number): Obstacle | null {
    const list = this.obsAt[Math.floor((-z - this.d0) / 8)];
    if (!list) return null;
    for (let k = 0; k < list.length; k++) {
      const o = this.obstacles[list[k]], dx = x - o.x, dz = z - o.z, rr = o.r + r;
      if (dx * dx + dz * dz < rr * rr && y < o.top) return o;
    }
    return null;
  }

  /** Next kicker ahead of the rider, for the speed gauge. */
  nextKicker(d: number, u: number, range: number): Form | null {
    let best: Form | null = null;
    for (const f of this.forms) {
      if (!f.window || f.d1 < d || f.d1 - d > range || Math.abs(u - f.u) > f.hw + 9) continue;
      if (!best || f.d1 < best.d1) best = f;
    }
    return best;
  }
}
