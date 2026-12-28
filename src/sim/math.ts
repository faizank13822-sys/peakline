/** Small deterministic maths kit. No Three.js, no Math.random. */
export interface V3 { x: number; y: number; z: number }
export interface Quat { x: number; y: number; z: number; w: number }

export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const set = (o: V3, x: number, y: number, z: number): V3 => { o.x = x; o.y = y; o.z = z; return o; };
export const copy = (o: V3, a: V3): V3 => { o.x = a.x; o.y = a.y; o.z = a.z; return o; };
export const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
export const len = (a: V3) => Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
export const addScaled = (o: V3, a: V3, s: number): V3 => { o.x += a.x * s; o.y += a.y * s; o.z += a.z * s; return o; };
export const scale = (o: V3, s: number): V3 => { o.x *= s; o.y *= s; o.z *= s; return o; };
export function norm(o: V3, fx = 0, fy = 1, fz = 0): V3 {
  const l = len(o);
  return l > 1e-9 ? scale(o, 1 / l) : set(o, fx, fy, fz);
}
export function cross(o: V3, a: V3, b: V3): V3 {
  return set(o, a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}
/** Remove the part of o that points along unit n. */
export const flatten = (o: V3, n: V3): V3 => addScaled(o, n, -dot(o, n));
/** Rotate o around unit axis k. */
export function rotate(o: V3, k: V3, a: number): V3 {
  const c = Math.cos(a), s = Math.sin(a), d = dot(o, k) * (1 - c);
  return set(o,
    o.x * c + (k.y * o.z - k.z * o.y) * s + k.x * d,
    o.y * c + (k.z * o.x - k.x * o.z) * s + k.y * d,
    o.z * c + (k.x * o.y - k.y * o.x) * s + k.z * d);
}
/** Signed angle that turns a into b around unit n (both already in the plane of n). */
export function signedAngle(a: V3, b: V3, n: V3): number {
  const cx = a.y * b.z - a.z * b.y, cy = a.z * b.x - a.x * b.z, cz = a.x * b.y - a.y * b.x;
  return Math.atan2(cx * n.x + cy * n.y + cz * n.z, dot(a, b));
}

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const approach = (x: number, to: number, step: number) => (x < to ? Math.min(to, x + step) : Math.max(to, x - step));

export const quat = (x = 0, y = 0, z = 0, w = 1): Quat => ({ x, y, z, w });
export function qAxis(o: Quat, x: number, y: number, z: number, a: number): Quat {
  const s = Math.sin(a / 2);
  o.x = x * s; o.y = y * s; o.z = z * s; o.w = Math.cos(a / 2);
  return o;
}
export function qMul(o: Quat, a: Quat, b: Quat): Quat {
  const x = a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y;
  const y = a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x;
  const z = a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w;
  const w = a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z;
  o.x = x; o.y = y; o.z = z; o.w = w;
  return o;
}
export function qApply(o: V3, q: Quat, x: number, y: number, z: number): V3 {
  const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
  return set(o, x + q.w * tx + q.y * tz - q.z * ty, y + q.w * ty + q.z * tx - q.x * tz, z + q.w * tz + q.x * ty - q.y * tx);
}
/** Quaternion for a body whose local -Z faces f and local +Y faces u (orthonormal). */
export function qFrame(o: Quat, f: V3, u: V3): Quat {
  const zx = -f.x, zy = -f.y, zz = -f.z;
  const xx = u.y * zz - u.z * zy, xy = u.z * zx - u.x * zz, xz = u.x * zy - u.y * zx;
  const t = xx + u.y + zz;
  if (t > 0) {
    const s = 0.5 / Math.sqrt(t + 1);
    o.w = 0.25 / s; o.x = (u.z - zy) * s; o.y = (zx - xz) * s; o.z = (xy - u.x) * s;
  } else if (xx > u.y && xx > zz) {
    const s = 2 * Math.sqrt(1 + xx - u.y - zz);
    o.w = (u.z - zy) / s; o.x = 0.25 * s; o.y = (u.x + xy) / s; o.z = (zx + xz) / s;
  } else if (u.y > zz) {
    const s = 2 * Math.sqrt(1 + u.y - xx - zz);
    o.w = (zx - xz) / s; o.x = (u.x + xy) / s; o.y = 0.25 * s; o.z = (zy + u.z) / s;
  } else {
    const s = 2 * Math.sqrt(1 + zz - xx - u.y);
    o.w = (xy - u.x) / s; o.x = (zx + xz) / s; o.y = (zy + u.z) / s; o.z = 0.25 * s;
  }
  return o;
}

/** Seeded generator (mulberry32). Returns 0..1. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash2(x: number, y: number, seed = 0): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth value noise, -1..1. */
export function noise2(x: number, y: number, seed = 0): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed), c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy) * 2 - 1;
}
export function fbm(x: number, y: number, octaves: number, seed = 0): number {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < octaves; i++) { s += a * noise2(x * f, y * f, seed + i * 17); a *= 0.5; f *= 2.03; }
  return s;
}
