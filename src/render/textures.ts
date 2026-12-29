/** Every texture in the game is drawn here, at load, from a seed. */
import * as THREE from 'three';
import { rng } from '../sim/math';

type Ctx = CanvasRenderingContext2D;
export function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: false })!];
}
const cache = new Map<string, THREE.Texture>();
function once<T extends THREE.Texture>(key: string, make: () => T): T {
  let t = cache.get(key) as T | undefined;
  if (!t) { t = make(); cache.set(key, t); }
  return t;
}
export function asTexture(c: HTMLCanvasElement, color: boolean, wrap = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Tileable noise on a grid that wraps. */
function tileNoise(size: number, cells: number, seed: number): Float32Array {
  const r = rng(seed), g = new Float32Array(cells * cells), out = new Float32Array(size * size);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  for (let y = 0; y < size; y++) {
    const gy = y / size * cells, y0 = Math.floor(gy), fy = f(gy - y0), a = (y0 % cells) * cells, b = ((y0 + 1) % cells) * cells;
    for (let x = 0; x < size; x++) {
      const gx = x / size * cells, x0 = Math.floor(gx), fx = f(gx - x0), c0 = x0 % cells, c1 = (x0 + 1) % cells;
      const p = g[a + c0] + (g[a + c1] - g[a + c0]) * fx, q = g[b + c0] + (g[b + c1] - g[b + c0]) * fx;
      out[y * size + x] = p + (q - p) * fy;
    }
  }
  return out;
}
export function tileFbm(size: number, cells: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(size * size);
  let a = 0.5;
  for (let o = 0; o < octaves; o++) {
    const n = tileNoise(size, cells << o, seed + o * 31);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * a;
    a *= 0.5;
  }
  return out;
}
/** Height field to tangent-space normal, with the height itself kept in alpha. */
export function normalFromHeight(h: Float32Array, size: number, strength: number): THREE.DataTexture {
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const l = h[y * size + (x + size - 1) % size], r = h[y * size + (x + 1) % size];
    const u = h[((y + size - 1) % size) * size + x], b = h[((y + 1) % size) * size + x];
    let nx = (l - r) * strength, ny = (u - b) * strength;
    const k = 1 / Math.sqrt(nx * nx + ny * ny + 1);
    nx *= k; ny *= k;
    const i = (y * size + x) * 4;
    d[i] = nx * 127 + 128; d[i + 1] = ny * 127 + 128; d[i + 2] = k * 127 + 128; d[i + 3] = Math.max(0, Math.min(255, h[y * size + x] * 255));
  }
  const t = new THREE.DataTexture(d, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 6; t.needsUpdate = true;
  return t;
}

/** Soft cloudy noise, sixteen lumps to a tile. Reading it is far cheaper than working it out per pixel. */
export const noiseMap = () => once('noise', () => {
  const n = 512, f = tileFbm(n, 16, 4, 91), d = new Uint8Array(n * n); for (let i = 0; i < d.length; i++) d[i] = f[i] * 255;
  const t = new THREE.DataTexture(d, n, n, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
});
/** Wind ripples and soft lumps. One tile is 6 m. */
export const powderMap = () => once('powder', () => {
  const n = 512, a = tileFbm(n, 5, 5, 3), b = tileFbm(n, 9, 3, 9), h = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, warp = (b[i] - 0.45) * 2.6;
    const ripple = 0.5 + 0.5 * Math.sin((y / n * 26 + warp * 1.6) * Math.PI * 2 / 1);
    h[i] = a[i] * 0.86 + Math.pow(ripple, 2) * 0.045 * Math.max(0, Math.min(1, b[i] * 3 - 0.9));
  }
  return normalFromHeight(h, n, 13);
});
/** Groomer corduroy. One tile is 1.4 m across the run by 2.8 m along it. */
export const corduroyMap = () => once('corduroy', () => {
  const n = 512, a = tileFbm(n, 8, 5, 21), h = new Float32Array(n * n), r = rng(5);
  const ridges = 24, tall = Float32Array.from({ length: ridges }, () => 0.75 + r() * 0.4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, u = x / n * ridges, k = Math.floor(u), f = u - k;
    const ridge = Math.pow(Math.sin(f * Math.PI), 0.75) * tall[k];
    h[i] = ridge * (0.42 + (a[i] - 0.5) * 0.55) + a[i] * 0.42;
  }
  return normalFromHeight(h, n, 5);
});
/** Scraped, chattered ice. One tile is 5 m. */
export const iceMap = () => once('ice', () => {
  const n = 512, a = tileFbm(n, 6, 5, 41), h = new Float32Array(n * n), r = rng(77);
  for (let i = 0; i < h.length; i++) h[i] = a[i] * 0.5;
  for (let s = 0; s < 260; s++) {
    let x = r() * n, y = r() * n;
    const dir = Math.PI / 2 + (r() - 0.5) * 0.9, l = 60 + r() * 260, depth = 0.03 + r() * 0.08;
    for (let t = 0; t < l; t++) {
      x += Math.cos(dir + t * 0.0012); y += Math.sin(dir + t * 0.0012);
      const i = ((Math.floor(y) % n + n) % n) * n + ((Math.floor(x) % n + n) % n);
      h[i] -= depth; h[(i + 1) % h.length] -= depth * 0.5;
    }
  }
  return normalFromHeight(h, n, 7);
});
/** Very fine grain used for sparkle: random facet direction per texel. */
export const grainMap = () => once('grain', () => {
  const n = 256, r = rng(123), d = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { d[i * 4] = r() * 255; d[i * 4 + 1] = r() * 255; d[i * 4 + 2] = r() * 255; d[i * 4 + 3] = r() * 255; }
  const t = new THREE.DataTexture(d, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
});

export const rockNormal = () => once('rockN', () => {
  const n = 512, a = tileFbm(n, 4, 7, 51), b = tileFbm(n, 11, 4, 57), h = new Float32Array(n * n);
  for (let i = 0; i < h.length; i++) h[i] = Math.abs(a[i] - 0.48) * 1.6 + b[i] * 0.3;
  return normalFromHeight(h, n, 9);
});
export const rockColor = () => once('rockC', () => {
  const n = 256, a = tileFbm(n, 4, 6, 61), [c, g] = canvas(n, n), im = g.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const v = 0.35 + a[i] * 0.65;
    im.data[i * 4] = 96 * v; im.data[i * 4 + 1] = 98 * v; im.data[i * 4 + 2] = 106 * v; im.data[i * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return asTexture(c, true);
});

export const woodMap = () => once('wood', () => {
  const n = 512, [c, g] = canvas(n, n), r = rng(9);
  g.fillStyle = '#5b4030'; g.fillRect(0, 0, n, n);
  for (let p = 0; p < 8; p++) {
    const y = p * n / 8, tone = 0.72 + r() * 0.5;
    g.fillStyle = `rgb(${88 * tone},${62 * tone},${45 * tone})`; g.fillRect(0, y, n, n / 8);
    for (let k = 0; k < 90; k++) {
      g.strokeStyle = `rgba(${r() < 0.5 ? '25,15,10' : '150,112,82'},${0.05 + r() * 0.16})`; g.lineWidth = 0.5 + r() * 1.6;
      const yy = y + r() * n / 8; g.beginPath(); g.moveTo(0, yy);
      for (let x = 0; x <= n; x += 32) g.lineTo(x, yy + Math.sin(x * 0.02 + k) * 2.4);
      g.stroke();
    }
    g.fillStyle = 'rgba(10,6,4,.85)'; g.fillRect(0, y, n, 3);
    g.fillStyle = 'rgba(200,160,120,.14)'; g.fillRect(0, y + 3, n, 2);
  }
  return asTexture(c, true);
});
export const metalRough = () => once('metalR', () => {
  const n = 256, [c, g] = canvas(n, n), r = rng(19), a = tileFbm(n, 6, 4, 19), im = g.createImageData(n, n);
  for (let i = 0; i < n * n; i++) { const v = 90 + a[i] * 110; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
  g.putImageData(im, 0, 0);
  for (let k = 0; k < 240; k++) {
    g.strokeStyle = `rgba(${r() < 0.6 ? '20,20,20' : '230,230,230'},${0.1 + r() * 0.3})`; g.lineWidth = 0.4 + r();
    const x = r() * n, y = r() * n; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 90, y + (r() - 0.5) * 14); g.stroke();
  }
  return asTexture(c, false);
});
/** Plain weave for jackets, trousers and gloves. */
export const clothNormal = () => once('cloth', () => {
  const n = 256, a = tileFbm(n, 8, 3, 29), h = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const w = Math.sin(x / n * Math.PI * 2 * 32) * Math.sin(y / n * Math.PI * 2 * 32);
    h[y * n + x] = 0.5 + w * 0.12 + (a[y * n + x] - 0.5) * 0.7;
  }
  return normalFromHeight(h, n, 2.2);
});

/** Four snow-laden boughs in one sheet: colour and cut-out. The stem runs along +x of each cell. */
export const boughMap = () => once('bough', () => {
  const W = 1024, H = 1024, [, g] = canvas(W, H), r = rng(33);
  for (let v = 0; v < 4; v++) {
    const ox = (v % 2) * 512, oy = Math.floor(v / 2) * 512, load = [0.35, 0.65, 0.9, 1.1][v];
    g.save(); g.beginPath(); g.rect(ox + 2, oy + 2, 508, 508); g.clip(); g.translate(ox, oy + 256);
    g.strokeStyle = '#241c18'; g.lineWidth = 7; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(260, -10, 500, 6); g.stroke();
    const twigs: [number, number, number, number][] = [];
    for (let i = 0; i < 46; i++) {
      const t = i / 46, x = 14 + t * 470, side = i % 2 ? 1 : -1;
      const l = (Math.sin(Math.min(1, t * 1.25 + 0.18) * Math.PI) * 0.75 + 0.25) * 225 * (0.8 + r() * 0.35) * (1 - t * 0.42);
      const a = side * (0.95 - t * 0.35 + (r() - 0.5) * 0.25);
      twigs.push([x, 0, l, a]);
    }
    const needle = (x: number, y: number, a: number, l: number, col: string, w: number) => {
      g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    };
    for (const pass of [0, 1]) for (const [x, y, l, a] of twigs) {
      const steps = Math.floor(l / 4.2);
      if (!pass) needle(x, y, a, l * 0.94, '#2a211b', 3);
      for (let s = 0; s < steps; s++) {
        const t = s / steps, px = x + Math.cos(a) * l * t, py = y + Math.sin(a) * l * t;
        for (const k of [-1, 1]) {
          const tone = pass ? 0.85 + r() * 0.6 : 0.5 + r() * 0.35;
          needle(px, py, a + k * (0.62 + r() * 0.35), 13 + r() * 13 * (1 - t * 0.5), `rgb(${28 * tone},${56 * tone},${50 * tone})`, 2.1);
        }
      }
    }
    // Snow sits in clumps along the twigs and heaps over the stem.
    for (const [x, y, l, a] of twigs) for (let s = 0; s < 9; s++) {
      if (r() > load * 0.62) continue;
      const t = 0.08 + r() * 0.8, px = x + Math.cos(a) * l * t, py = y + Math.sin(a) * l * t, q = (6 + r() * 15) * (0.6 + load * 0.5);
      const e = g.createRadialGradient(px, py - q * 0.25, q * 0.1, px, py, q);
      e.addColorStop(0, 'rgba(246,250,255,1)'); e.addColorStop(0.62, 'rgba(218,230,242,.98)'); e.addColorStop(0.9, 'rgba(176,198,218,.7)'); e.addColorStop(1, 'rgba(160,185,210,0)');
      g.fillStyle = e; g.beginPath(); g.ellipse(px, py, q * 1.35, q * 0.85, a, 0, 7); g.fill();
    }
    for (let s = 0; s < 60 * load; s++) {
      const px = 20 + r() * 430, q = 9 + r() * 14;
      g.fillStyle = `rgba(${232 + r() * 18},${240 + r() * 12},250,.9)`; g.beginPath(); g.ellipse(px, (r() - 0.5) * 18, q * 1.3, q * 0.7, 0, 0, 7); g.fill();
    }
    g.restore();
  }
  // Bleed dark green into the empty texels so mipmaps do not halo.
  const im = g.getImageData(0, 0, W, H), d = im.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 10) { d[i] = 44; d[i + 1] = 66; d[i + 2] = 66; }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer), W, H);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4; t.flipY = false; t.needsUpdate = true;
  return t;
});

export const softDot = () => once('dot', () => {
  const [c, g] = canvas(64, 64), e = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  e.addColorStop(0, 'rgba(255,255,255,1)'); e.addColorStop(0.35, 'rgba(255,255,255,.55)'); e.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = e; g.fillRect(0, 0, 64, 64);
  return asTexture(c, false, false);
});
/** Lumpy puff for spray and mist. */
export const puffMap = () => once('puff', () => {
  const n = 128, a = tileFbm(n, 5, 4, 71), d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = x / n * 2 - 1, dy = y / n * 2 - 1, r = Math.sqrt(dx * dx + dy * dy);
    const v = Math.max(0, 1 - r) * Math.max(0, Math.min(1, a[y * n + x] * 2.6 - 0.55 - r * 0.5));
    const i = (y * n + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = Math.min(255, v * 420);
  }
  const t = new THREE.DataTexture(d, n, n); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
});
