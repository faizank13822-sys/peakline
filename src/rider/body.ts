/**
 * The rider's body, sculpted in code. Each garment is a distance field turned into a smooth mesh once
 * at load, then skinned to 22 bones. Seams, zips, pockets and cloth are drawn in the shader from the
 * bind-pose position, so they stay sharp at any distance.
 */
import * as THREE from 'three';
import { fbm } from '../sim/math';
import { hook, inject, NOISE_GLSL } from '../render/shared';
import { clothNormal } from '../render/textures';

export const BONES = [
  'hips', 'spine', 'chest', 'neck', 'head', 'clavL', 'armL', 'foreL', 'handL', 'clavR', 'armR', 'foreR', 'handR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'hemF', 'hemB', 'hood',
] as const;
export type BoneName = (typeof BONES)[number];
type P = [number, number, number];

const sA = Math.sin(0.6), cA = Math.cos(0.6);
export const UPPER = 0.285, FORE = 0.265, THIGH = 0.425, SHIN = 0.42;
const shoulder = (s: number): P => [s * 0.178, 1.425, 0.005];
const elbow = (s: number): P => [s * (0.178 + sA * UPPER), 1.425 - cA * UPPER, 0.012];
const wrist = (s: number): P => [s * (0.178 + sA * (UPPER + FORE)), 1.425 - cA * (UPPER + FORE), 0.0];
/** Joint positions in the bind pose. The rider faces -Z, so left is -X. */
export const BIND: Record<BoneName, P> = {
  hips: [0, 0.955, 0.01], spine: [0, 1.08, 0.012], chest: [0, 1.24, 0.012], neck: [0, 1.475, 0.012], head: [0, 1.565, 0],
  clavL: [-0.05, 1.42, 0.005], armL: shoulder(-1), foreL: elbow(-1), handL: wrist(-1),
  clavR: [0.05, 1.42, 0.005], armR: shoulder(1), foreR: elbow(1), handR: wrist(1),
  thighL: [-0.095, 0.92, 0.01], shinL: [-0.105, 0.92 - THIGH, 0], footL: [-0.11, 0.92 - THIGH - SHIN, 0.01],
  thighR: [0.095, 0.92, 0.01], shinR: [0.105, 0.92 - THIGH, 0], footR: [0.11, 0.92 - THIGH - SHIN, 0.01],
  hemF: [0, 1.0, -0.08], hemB: [0, 1.0, 0.1], hood: [0, 1.46, 0.1],
};

// ---- distance field kit ----
const smin = (a: number, b: number, k: number) => { const h = Math.max(0, Math.min(1, 0.5 + 0.5 * (b - a) / k)); return b + (a - b) * h - k * h * (1 - h); };
function capsule(x: number, y: number, z: number, a: P, b: P, ra: number, rb: number, squash = 1): number {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz + 1e-9)));
  return Math.hypot(px - bx * t, py - by * t, (pz - bz * t) * squash) - (ra + (rb - ra) * t);
}
const along = (x: number, y: number, z: number, a: P, b: P) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  return ((x - a[0]) * bx + (y - a[1]) * by + (z - a[2]) * bz) / (bx * bx + by * by + bz * bz);
};
const ell = (x: number, y: number, z: number, c: P, r: P) => {
  const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k = Math.sqrt(a * a + b * b + d * d);
  const g = Math.sqrt((a / r[0]) ** 2 + (b / r[1]) ** 2 + (d / r[2]) ** 2);
  return g < 1e-6 ? -Math.min(...r) : k * (k - 1) / g;
};
const box = (x: number, y: number, z: number, c: P, h: P, r: number) => {
  const a = Math.abs(x - c[0]) - h[0] + r, b = Math.abs(y - c[1]) - h[1] + r, d = Math.abs(z - c[2]) - h[2] + r;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(0, Math.max(a, b, d)) - r;
};
type Field = (x: number, y: number, z: number) => number;

/** Naive surface nets: one vertex per crossed cell, pulled onto the surface. */
export function meshField(f: Field, lo: P, hi: P, cell: number): THREE.BufferGeometry {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / cell) + 1), [nx, ny, nz] = n;
  const v = new Float32Array(nx * ny * nz), id = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  // Coarse pass first: far from the surface the field is smooth enough to interpolate.
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[id(i, j, k)] = f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  const cellId = new Int32Array(nx * ny * nz).fill(-1), pos: number[] = [], idx: number[] = [];
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  const c = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let q = 0; q < 8; q++) { c[q] = v[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; if (c[q] < 0) mask |= 1 << q; }
    if (mask === 0 || mask === 255) continue;
    let x = 0, y = 0, z = 0, m = 0;
    for (const [a, b] of E) {
      if ((c[a] < 0) === (c[b] < 0)) continue;
      const t = c[a] / (c[a] - c[b]);
      x += (a & 1) + ((b & 1) - (a & 1)) * t; y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; m++;
    }
    cellId[id(i, j, k)] = pos.length / 3;
    pos.push(lo[0] + (i + x / m) * cell, lo[1] + (j + y / m) * cell, lo[2] + (k + z / m) * cell);
  }
  const quad = (a: number, b: number, d: number, e: number, flip: boolean) => { if (a < 0 || b < 0 || d < 0 || e < 0) return; if (flip) idx.push(a, d, b, b, d, e); else idx.push(a, b, d, b, e, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = v[id(i, j, k)] < 0;
    if (s !== v[id(i + 1, j, k)] < 0) quad(cellId[id(i, j - 1, k - 1)], cellId[id(i, j, k - 1)], cellId[id(i, j - 1, k)], cellId[id(i, j, k)], !s);
    if (s !== v[id(i, j + 1, k)] < 0) quad(cellId[id(i - 1, j, k - 1)], cellId[id(i, j, k - 1)], cellId[id(i - 1, j, k)], cellId[id(i, j, k)], s);
    if (s !== v[id(i, j, k + 1)] < 0) quad(cellId[id(i - 1, j - 1, k)], cellId[id(i, j - 1, k)], cellId[id(i - 1, j, k)], cellId[id(i, j, k)], !s);
  }
  const e = cell * 0.35, nor = new Float32Array(pos.length);
  for (let q = 0; q < pos.length; q += 3) {
    let x = pos[q], y = pos[q + 1], z = pos[q + 2];
    let gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
    const d = Math.max(-cell, Math.min(cell, f(x, y, z)));
    x -= gx * d; y -= gy * d; z -= gz * d;
    pos[q] = x; pos[q + 1] = y; pos[q + 2] = z; nor[q] = gx; nor[q + 1] = gy; nor[q + 2] = gz;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}

// ---- garments ----
const L = (s: number, k: 'arm' | 'fore' | 'hand' | 'thigh' | 'shin' | 'foot'): P => BIND[(k + (s < 0 ? 'L' : 'R')) as BoneName];
const fold = (x: number, y: number, z: number, f: number, seed: number) => fbm(x * f + seed, y * f * 1.0 + z * f * 0.8 + seed * 2, 3, seed);

const jacket: Field = (x, y, z) => {
  const ax = Math.abs(x), s = x < 0 ? -1 : 1;
  let d = ell(ax, y, z, [0.055, 1.335, 0.012], [0.135, 0.165, 0.128]);
  d = smin(d, box(x, y, z, [0, 1.13, 0.012], [0.178, 0.24, 0.124], 0.1), 0.07);
  // Long, loose hem.
  const hem = box(x, y, z, [0, 0.9, 0.012], [0.212, 0.15, 0.158], 0.13);
  d = smin(d, hem, 0.11);
  d = smin(d, capsule(ax, y, z, [0.05, 1.43, 0.008], [0.165, 1.42, 0.008], 0.07, 0.078), 0.05);
  const a = L(s, 'arm'), b = L(s, 'fore'), c = L(s, 'hand');
  const up = capsule(x, y, z, a, b, 0.081, 0.071), lo = capsule(x, y, z, b, c, 0.071, 0.06);
  let arm = smin(up, lo, 0.03);
  const ta = along(x, y, z, a, c);
  // Sleeves bunch at the elbow and stack at the cuff.
  if (Math.abs(arm) < 0.04) {
    const near = Math.exp(-(((ta - 0.52) / 0.16) ** 2)), cuff = Math.exp(-(((ta - 0.9) / 0.1) ** 2));
    arm += Math.sin(ta * 62 + Math.sin(z * 60 + x * 20) * 1.6) * 0.0042 * (near + cuff * 0.8) + fold(x, y, z, 14, 3) * 0.011;
  }
  d = smin(d, arm, 0.045);
  // Collar and hood.
  const cr = Math.hypot(x, z - 0.012);
  d = smin(d, Math.max(Math.abs(cr - 0.082 - (y - 1.5) * 0.12) - 0.014, Math.abs(y - 1.5) - 0.05), 0.02);
  const hood = Math.max(ell(x, y, z, [0, 1.45, 0.125], [0.125, 0.085, 0.066]), -ell(x, y, z, [0, 1.5, 0.095], [0.085, 0.06, 0.05]));
  d = smin(d, hood, 0.03);
  if (Math.abs(d) < 0.04 && ax < 0.24) {
    const low = Math.max(0, Math.min(1, (1.3 - y) / 0.35));
    d += fold(x * 1.3, y * 0.75, z, 9, 11) * 0.02 * (0.45 + low);
    d += Math.sin(y * 74 + Math.sin(x * 21 + 1) * 2.2 + z * 9) * 0.0026 * Math.exp(-(((y - 1.06) / 0.09) ** 2));
  }
  // Hollow below the hem and inside the cuffs and collar.
  d = Math.max(d, 0.8 + 0.012 * Math.cos(x * 9) - y);
  d = Math.max(d, -box(x, y, z, [0, 0.8, 0.012], [0.19, 0.08, 0.136], 0.11));
  if (ta > 0.9 && ax > 0.3) d = Math.max(d, (ta - 1.0) * 0.55);
  return d;
};
const pants: Field = (x, y, z) => {
  const s = x < 0 ? -1 : 1, ax = Math.abs(x);
  let d = box(x, y, z, [0, 0.95, 0.012], [0.168, 0.12, 0.118], 0.1);
  const a = L(s, 'thigh'), b = L(s, 'shin'), c = L(s, 'foot');
  let leg = smin(capsule(x, y, z, a, b, 0.112, 0.094), capsule(x, y, z, b, [c[0], c[1] + 0.03, c[2] + 0.012], 0.094, 0.104), 0.03);
  if (Math.abs(leg) < 0.05) {
    const t = (0.92 - y) / 0.86;
    const knee = Math.exp(-(((t - 0.5) / 0.1) ** 2)), stack = Math.exp(-(((t - 0.92) / 0.09) ** 2));
    leg += Math.sin(y * 88 + Math.sin(x * 40 + z * 30) * 1.7) * 0.0048 * (knee * 0.8 + stack) + fold(x, y * 0.7, z, 11, 7) * 0.022;
  }
  d = smin(d, leg, 0.05);
  // Keep daylight between the legs.
  d = Math.max(d, y < 0.84 ? 0.012 - ax : -1);
  d = Math.max(d, 0.03 + 0.006 * Math.sin(z * 40) - y, y - 1.03);
  return Math.max(d, -capsule(ax, y, z, [0.11, -0.05, 0.02], [0.11, 0.12, 0.02], 0.088, 0.08));
};
const gloves: Field = (x, y, z) => {
  const s = x < 0 ? -1 : 1, w = L(s, 'hand'), dx = s * sA, dy = -cA;
  const at = (t: number, side: number, depth: number): P => [w[0] + dx * t + dy * -s * side * 0, w[1] + dy * t, w[2] + side + depth * 0];
  let d = capsule(x, y, z, at(-0.05, 0, 0), at(0.02, 0, 0), 0.047, 0.041);
  d = smin(d, ell(x, y, z, [w[0] + dx * 0.062, w[1] + dy * 0.062, w[2]], [0.044, 0.052, 0.052]), 0.02);
  // Four curled fingers and a thumb, as if holding a grip.
  for (let f = 0; f < 4; f++) {
    const zz = w[2] - 0.034 + f * 0.0225, k: P = [w[0] + dx * 0.095, w[1] + dy * 0.095, zz], m: P = [w[0] + dx * 0.122 - s * cA * 0.034, w[1] + dy * 0.122 - sA * 0.034, zz], e: P = [w[0] + dx * 0.085 - s * cA * 0.055, w[1] + dy * 0.085 - sA * 0.055, zz];
    d = smin(d, Math.min(capsule(x, y, z, k, m, 0.0155, 0.0145), capsule(x, y, z, m, e, 0.0145, 0.013)), 0.006);
  }
  return smin(d, capsule(x, y, z, [w[0] + dx * 0.045, w[1] + dy * 0.045, w[2] - 0.045], [w[0] + dx * 0.095 - s * cA * 0.04, w[1] + dy * 0.095 - sA * 0.04, w[2] - 0.052], 0.017, 0.0145), 0.01);
};
const boots: Field = (x, y, z) => {
  const s = x < 0 ? -1 : 1, f = L(s, 'foot'), X = x - f[0], Y = y - f[1];
  let d = box(X, Y, z, [0, -0.045, -0.035], [0.053, 0.04, 0.152], 0.036);
  d = smin(d, capsule(X, Y, z, [0, -0.01, 0.045], [0, 0.17, 0.012], 0.062, 0.064, 1.0), 0.03);
  d = Math.min(d, box(X, Y, z, [0, -0.083, -0.03], [0.05, 0.012, 0.158], 0.006));
  // Buckle ledges across the shell.
  for (const [yy, zz, w] of [[-0.012, -0.105, 0.05], [0.012, -0.055, 0.056], [0.075, -0.045, 0.062], [0.13, -0.038, 0.064]] as const) d = Math.min(d, box(X, Y, z, [s * 0.014, yy, zz], [w * 0.72, 0.0065, 0.017], 0.004));
  return d;
};
const helmet: Field = (x, y, z) => {
  let d = ell(x, y, z, [0, 1.665, 0.012], [0.112, 0.126, 0.138]);
  d = Math.max(d, 1.6 - y + Math.max(0, z) * -0.35 + (z < -0.02 ? 0.045 : 0));
  d = smin(d, ell(Math.abs(x), y, z, [0.093, 1.592, 0.03], [0.026, 0.052, 0.047]), 0.02);
  d = Math.min(d, Math.max(ell(x, y, z, [0, 1.688, -0.03], [0.112, 0.028, 0.142]), z + 0.055));
  // Vents.
  for (const vx of [0.03, 0.068]) d = Math.max(d, -box(Math.abs(x), y, z, [vx, 1.782 - vx * 0.55, 0.02], [0.008, 0.03, 0.045], 0.006));
  return d;
};
/** Neck warmer pulled up over the nose, so the face is covered the way park riders wear it. */
const buff: Field = (x, y, z) => {
  let d = ell(x, y, z, [0, 1.605, -0.012], [0.084, 0.088, 0.1]);
  d = smin(d, capsule(x, y, z, [0, 1.47, 0.012], [0, 1.57, 0.0], 0.072, 0.074), 0.03);
  if (Math.abs(d) < 0.03) d += Math.sin(y * 150 + Math.sin(x * 30) * 1.4) * 0.0017 * Math.max(0, Math.min(1, (1.6 - y) / 0.06)) + fold(x, y, z, 22, 5) * 0.004;
  return Math.max(d, y - 1.665);
};

function lens(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), pos: number[] = [], uv: number[] = [], idx: number[] = [], W = 28, H = 12;
  for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) {
    const u = i / W * 2 - 1, v = j / H * 2 - 1, a = u * 1.12, taper = 1 - Math.pow(Math.abs(u), 5) * 0.55;
    const h = v * 0.041 * taper + (Math.abs(u) < 0.22 && v < 0 ? 0.012 * (1 - Math.abs(u) / 0.22) * -v : 0);
    const r = 0.107 + 0.006 * (1 - v * v);
    pos.push(Math.sin(a) * r * 0.98, 1.643 + h, 0.0 - Math.cos(a) * r - 0.0135); uv.push(i / W, j / H);
  }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const a = j * (W + 1) + i; idx.push(a, a + W + 1, a + 1, a + 1, a + W + 1, a + W + 2); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const goggleFrame: Field = (x, y, z) => {
  const a = Math.atan2(x, -(z - 0.0)), r = Math.hypot(x, z), u = Math.abs(a) / 1.18, taper = 1 - Math.pow(Math.min(1, u), 5) * 0.5;
  const h = Math.abs(y - 1.643) - 0.047 * taper, rad = Math.abs(r - 0.114) - 0.011;
  let d = Math.max(h, rad, (Math.abs(a) - 1.2) * 0.11);
  d = Math.max(d, -Math.max(Math.abs(y - 1.643) - 0.0395 * taper, 0.108 - r, (Math.abs(a) - 1.1) * 0.11));
  // Strap round the back of the helmet.
  const sx = x / 0.119, sz = (z - 0.012) / 0.145, q = Math.hypot(sx, sz);
  return Math.min(d, Math.max(Math.abs(q - 1) * 0.125 - 0.004, Math.abs(y - 1.65) - 0.018, -z - 0.03));
};

// ---- skinning ----
type Seg = [BoneName, P, P];
const mix3 = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function skin(g: THREE.BufferGeometry, pick: (x: number, y: number, z: number) => Seg[], sharp = 5): void {
  const p = g.attributes.position as THREE.BufferAttribute, n = p.count, si = new Uint8Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const w = pick(x, y, z).map(([b, a, c]) => [BONES.indexOf(b), 1 / Math.pow(Math.max(0.004, capsule(x, y, z, a, c, 0, 0)) + 0.008, sharp)] as [number, number]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const t = w.reduce((q, e) => q + e[1], 0);
    w.forEach(([b, k], q) => { si[i * 4 + q] = b; sw[i * 4 + q] = k / t; });
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
}
const rigid = (g: THREE.BufferGeometry, bone: BoneName | ((x: number) => BoneName)) => {
  const p = g.attributes.position as THREE.BufferAttribute, n = p.count, si = new Uint8Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { si[i * 4] = BONES.indexOf(typeof bone === 'string' ? bone : bone(p.getX(i))); sw[i * 4] = 1; }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
};

export interface Outfit { jacketA: string; jacketB: string; jacketC: string; cut: number; pants: string; pantsB: string; glove: string; boot: string; helmet: string; helmetB: string; frame: string; lens: string; buff: string }
export const shell = {
  uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uC: { value: new THREE.Color() }, uCut: { value: 0 },
  uP: { value: new THREE.Color() }, uPB: { value: new THREE.Color() }, uRim: { value: new THREE.Color(0, 0, 0) }, uSnowy: { value: 0 },
};

/** Cloth material that paints panels, seams, zips and pockets in bind space. kind: 0 jacket, 1 trousers. */
function cloth(kind: 0 | 1, u: typeof shell): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: '#fff', roughness: 0.78, sheen: 0.35, sheenRoughness: 0.6, sheenColor: new THREE.Color('#9fb4c4'), side: THREE.DoubleSide, envMapIntensity: 0.9 });
  hook(m, `cloth-${kind}`, (s) => {
    Object.assign(s.uniforms, u, { uWeave: { value: clothNormal() } });
    s.vertexShader = inject(s.vertexShader, 'fog_pars_vertex', 'varying vec3 vB; varying vec3 vBN;');
    s.vertexShader = inject(s.vertexShader, 'fog_vertex', 'vB = position; vBN = normal;');
    s.fragmentShader = inject(s.fragmentShader, 'fog_pars_fragment', /* glsl */ `
      varying vec3 vB; varying vec3 vBN; uniform vec3 uA, uB, uC, uP, uPB, uRim; uniform float uCut, uSnowy; uniform sampler2D uWeave;
      ${NOISE_GLSL}
      float ln(float d, float w){ return 1.0 - smoothstep(w * 0.55, w, abs(d)); }
      float rbox(vec2 p, vec2 h, float r){ vec2 q = abs(p) - h + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
      float pkH = 0.0; float pkMetal = 0.0; float pkDust;
      vec3 paintJacket(vec3 p){
        float ax = abs(p.x), arm = clamp((ax - 0.178) / 0.31, 0.0, 1.0), front = step(p.z, 0.0);
        vec3 c = uA;
        float yoke = uCut < 0.5 ? 1.27 + ax * 0.32 : uCut < 1.5 ? 1.16 - p.x * 0.55 : uCut < 2.5 ? 1.06 + 0.02 * sin(ax * 40.0) : 1.39;
        float above = p.y - yoke;
        c = mix(c, uB, smoothstep(-0.0015, 0.0015, above));
        if (uCut > 2.5) c = mix(c, uB, step(0.62, fract((p.y + p.x * 0.2) * 9.0)) * step(p.y, 1.3) * step(1.0, p.y) * 0.9);
        float seam = ln(above, 0.004) + ln(ax - 0.168 - (p.y - 1.2) * 0.02, 0.0035) * step(p.y, 1.36);
        seam += ln(p.y - 0.868, 0.0035);
        float cuff = smoothstep(0.86, 0.865, arm); c = mix(c, uC, cuff);
        c = mix(c, uC, smoothstep(1.462, 1.466, p.y) * step(ax, 0.14) * 0.85);
        // Main zip under a storm flap.
        if (p.z < 0.02 && ax < 0.03 && p.y > 0.84) { float t = ln(p.x, 0.0062); c = mix(c, uC * 0.55, t); pkH += ln(p.x - 0.013, 0.005) * 0.6; pkMetal = max(pkMetal, ln(p.x, 0.0022) * step(0.45, fract(p.y * 210.0))); }
        // Chest and hand pockets.
        if (p.z < 0.0) {
          vec2 q = vec2(ax - 0.098, p.y - 1.055); float k = rbox(q, vec2(0.052, 0.062), 0.01); seam += ln(k, 0.003); pkH += (1.0 - smoothstep(-0.004, 0.002, k)) * 0.55; pkH += step(abs(q.y - 0.046), 0.018) * step(k, 0.0) * 0.45;
          vec2 r = vec2(p.x + 0.088, p.y - 1.3); float z = rbox(r, vec2(0.004, 0.046), 0.003); c = mix(c, uC * 0.5, 1.0 - smoothstep(0.0, 0.002, z));
        }
        // Sleeve mark, an abstract ridge line of our own.
        if (p.x < -0.2 && p.z < 0.1) { float rr = abs(fract(arm * 3.1) - 0.5); c = mix(c, uC, step(abs(arm - 0.34 - rr * 0.09), 0.012) * step(0.2, arm) * step(arm, 0.52)); }
        c *= 1.0 - seam * 0.42; pkH -= seam * 0.9;
        return c;
      }
      vec3 paintPants(vec3 p){
        float ax = abs(p.x); vec2 l = vec2(ax - 0.1, p.y);
        vec3 c = uP;
        float seam = ln(p.z - 0.012 - (ax - 0.1) * 0.1, 0.0032) * step(0.1, ax) + ln(p.y - 0.56 - p.z * 0.25, 0.0032) * step(p.z, 0.0) + ln(p.y - 0.4 + p.z * 0.2, 0.0032) * step(p.z, 0.0);
        c = mix(c, uPB, step(p.y, 0.125));
        c = mix(c, uPB, step(p.y, 0.56 + p.z * 0.25) * step(0.4 - p.z * 0.2, p.y) * step(p.z, 0.0));
        // Cargo pocket on the outer thigh.
        if (ax > 0.13) { vec2 q = vec2(p.z - 0.02, p.y - 0.68); float k = rbox(q, vec2(0.066, 0.078), 0.008); seam += ln(k, 0.0032); pkH += (1.0 - smoothstep(-0.004, 0.002, k)) * 0.7 + step(abs(q.y - 0.058), 0.022) * step(k, 0.0) * 0.5; }
        c *= 1.0 - seam * 0.4; pkH -= seam * 0.9;
        return c;
      }`);
    s.fragmentShader = inject(s.fragmentShader, 'color_fragment', /* glsl */ `
      diffuseColor.rgb = ${kind === 0 ? 'paintJacket(vB)' : 'paintPants(vB)'};
      diffuseColor.rgb *= 0.9 + 0.2 * pkFbm(vB.xy * 26.0 + vB.z * 11.0);
      pkDust = smoothstep(0.78 - uSnowy * 0.5, 0.95 - uSnowy * 0.35, pkFbm(vB.xy * 19.0 + vB.zz * 23.0) + (${kind === 1 ? '0.32 * (1.0 - smoothstep(0.05, 0.42, vB.y))' : '0.0'}) + uSnowy * 0.25);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.92, 0.96), pkDust * 0.9);
      if (!gl_FrontFacing) diffuseColor.rgb *= 0.25;`);
    s.fragmentShader = inject(s.fragmentShader, 'roughnessmap_fragment', 'roughnessFactor = mix(0.70 + 0.22 * pkFbm(vB.yx * 31.0), 0.3, pkMetal);');
    s.fragmentShader = inject(s.fragmentShader, 'metalnessmap_fragment', 'metalnessFactor = pkMetal * 0.8;');
    s.fragmentShader = inject(s.fragmentShader, 'normal_fragment_maps', /* glsl */ `
      { vec3 bw = pow(abs(normalize(vBN)), vec3(4.0)); bw /= bw.x + bw.y + bw.z;
        vec4 w0 = texture2D(uWeave, vB.zy * 7.0) * bw.x + texture2D(uWeave, vB.xz * 7.0) * bw.y + texture2D(uWeave, vB.xy * 7.0) * bw.z;
        float hh = pkH * 0.0028 + (w0.a - 0.5) * 0.0022;
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
        vec3 gr = sign(det) * (dFdx(hh) * r1 + dFdy(hh) * r2);
        normal = normalize(abs(det) * normal - gr); }`);
    s.fragmentShader = inject(s.fragmentShader, 'emissivemap_fragment', /* glsl */ `
      { float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0); totalEmissiveRadiance += uRim * rim; }`);
  });
  return m;
}

export interface Body {
  group: THREE.Group; bones: THREE.Bone[];
  uniforms: typeof shell; dress: (o: Outfit) => void;
  hideHead: (hide: boolean) => void;
  setGhost: () => void;
}
let geos: Record<string, THREE.BufferGeometry> | null = null;
function geometry(): Record<string, THREE.BufferGeometry> {
  if (geos) return geos;
  const j = meshField(jacket, [-0.56, 0.79, -0.18], [0.56, 1.58, 0.23], 0.0135);
  skin(j, (x, y) => {
    const s = x < 0 ? 'L' : 'R', arm = Math.abs(x) > 0.15;
    const list: Seg[] = [['spine', BIND.spine, BIND.chest], ['chest', BIND.chest, [0, 1.42, 0.01]], ['hips', [0, 0.93, 0.01], BIND.spine]];
    if (y < 1.02) list.push(['hemF', [-0.1, 0.86, -0.12], [0.1, 0.86, -0.12]], ['hemB', [-0.1, 0.86, 0.15], [0.1, 0.86, 0.15]]);
    if (y > 1.36 && !arm) list.push(['neck', [0, 1.5, 0.01], [0, 1.55, 0.0]], ['hood', [-0.05, 1.45, 0.15], [0.05, 1.45, 0.15]]);
    if (Math.abs(x) > 0.09 && y > 0.9) {
      const a = BIND[`arm${s}`], b = BIND[`fore${s}`], c = BIND[`hand${s}`];
      list.push([`clav${s}`, mix3(BIND[`clav${s}`], a, 0.3), mix3(BIND[`clav${s}`], a, 0.85)], [`arm${s}`, mix3(a, b, 0.12), b], [`fore${s}`, b, c]);
    }
    return list;
  });
  const p = meshField(pants, [-0.27, 0.01, -0.18], [0.27, 1.05, 0.2], 0.0145);
  skin(p, (x, y) => {
    const s = x < 0 ? 'L' : 'R', a = BIND[`thigh${s}`], b = BIND[`shin${s}`], c = BIND[`foot${s}`];
    const list: Seg[] = [[`thigh${s}`, mix3(a, b, 0.16), b], [`shin${s}`, b, c]];
    if (y > 0.7) list.push(['hips', [-0.05, 0.96, 0.01], [0.05, 0.96, 0.01]]);
    if (y > 0.78 && Math.abs(x) < 0.05) { const o = s === 'L' ? 'R' : 'L'; list.push([`thigh${o}`, mix3(BIND[`thigh${o}`], BIND[`shin${o}`], 0.16), BIND[`shin${o}`]]); }
    return list;
  });
  const g = meshField(gloves, [-0.62, 0.8, -0.1], [0.62, 1.06, 0.1], 0.0075); rigid(g, (x) => (x < 0 ? 'handL' : 'handR'));
  const b = meshField(boots, [-0.2, -0.06, -0.22], [0.2, 0.32, 0.14], 0.0095);
  skin(b, (x, y) => { const s = x < 0 ? 'L' : 'R', f = BIND[`foot${s}`]; return y > 0.12 ? [[`foot${s}`, f, f], [`shin${s}`, [f[0], 0.24, 0.01], [f[0], 0.4, 0]]] : [[`foot${s}`, f, f]]; }, 3);
  const h = meshField(helmet, [-0.15, 1.52, -0.21], [0.15, 1.83, 0.18], 0.0075); rigid(h, 'head');
  const f = meshField(buff, [-0.12, 1.42, -0.14], [0.12, 1.69, 0.12], 0.009); skin(f, () => [['head', [0, 1.6, 0], [0, 1.7, 0]], ['neck', [0, 1.47, 0.01], [0, 1.53, 0.005]]], 3);
  const w = meshField(goggleFrame, [-0.15, 1.57, -0.15], [0.15, 1.71, 0.19], 0.0055); rigid(w, 'head');
  const q = lens(); rigid(q, 'head');
  for (const k of [j, p, g, b, h, f, w, q]) { k.computeBoundingSphere(); }
  return geos = { j, p, g, b, h, f, w, q };
}

export function buildBody(): Body {
  const G = geometry(), group = new THREE.Group(), bones = BONES.map((n) => { const b = new THREE.Bone(); b.name = n; b.position.set(...BIND[n]); group.add(b); return b; });
  const inverses = BONES.map((n) => new THREE.Matrix4().makeTranslation(-BIND[n][0], -BIND[n][1], -BIND[n][2]));
  const skeleton = new THREE.Skeleton(bones, inverses);
  const uniforms: typeof shell = { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uC: { value: new THREE.Color() }, uCut: { value: 0 }, uP: { value: new THREE.Color() }, uPB: { value: new THREE.Color() }, uRim: { value: new THREE.Color(0, 0, 0) }, uSnowy: { value: 0 } };
  const soft = (o: THREE.MeshPhysicalMaterialParameters) => { const m = new THREE.MeshPhysicalMaterial(o); return m; };
  const glove = soft({ roughness: 0.72, normalMap: null }), boot = soft({ roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.4 });
  const helm = soft({ roughness: 0.46, clearcoat: 0.55, clearcoatRoughness: 0.28 }), neck = soft({ roughness: 0.95, sheen: 0.5, sheenColor: new THREE.Color('#889') });
  const frame = soft({ roughness: 0.5 });
  const glass = new THREE.MeshPhysicalMaterial({ roughness: 0.06, metalness: 0.92, envMapIntensity: 1.7, clearcoat: 1, clearcoatRoughness: 0.03, iridescence: 0.7, iridescenceIOR: 1.6, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 420, side: THREE.DoubleSide });
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const s = new THREE.SkinnedMesh(g, m); s.bind(skeleton, new THREE.Matrix4()); s.frustumCulled = false; s.castShadow = true; s.receiveShadow = true; group.add(s); return s;
  };
  add(G.j, cloth(0, uniforms)); add(G.p, cloth(1, uniforms)); add(G.g, glove); add(G.b, boot);
  const head = [add(G.h, helm), add(G.f, neck), add(G.w, frame), add(G.q, glass)];
  return {
    group, bones, uniforms,
    dress(o) {
      uniforms.uA.value.set(o.jacketA); uniforms.uB.value.set(o.jacketB); uniforms.uC.value.set(o.jacketC); uniforms.uCut.value = o.cut;
      uniforms.uP.value.set(o.pants); uniforms.uPB.value.set(o.pantsB);
      glove.color.set(o.glove); boot.color.set(o.boot); helm.color.set(o.helmet); neck.color.set(o.buff); frame.color.set(o.frame); glass.color.set(o.lens);
    },
    hideHead(hide) { for (const h of head) h.visible = !hide; },
    setGhost() {
      const m = ghostMaterial();
      group.traverse((c) => { const s = c as THREE.SkinnedMesh; if (s.isSkinnedMesh) { s.material = m; s.castShadow = false; } });
    },
  };
}

/** See-through shell used for the ghost of your best run. */
export function ghostMaterial(): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: '#8fd6de', transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending });
  m.defines = { PK_ADDITIVE: '' };
  hook(m, 'ghost', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <fog_pars_vertex>', '#include <fog_pars_vertex>\nvarying vec3 vGN; varying vec3 vGV;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
      #ifdef USE_SKINNING
        vec3 gn = objectNormal;
      #else
        vec3 gn = normal;
      #endif
      vGN = normalize(normalMatrix * gn); vGV = -mvPosition.xyz;`);
    s.fragmentShader = inject(s.fragmentShader, 'fog_pars_fragment', 'varying vec3 vGN; varying vec3 vGV;');
    s.fragmentShader = inject(s.fragmentShader, 'color_fragment', 'diffuseColor.a = 0.05 + 0.5 * pow(1.0 - abs(dot(normalize(vGN), normalize(vGV))), 2.0);');
  });
  return m;
}
