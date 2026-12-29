/** The mountain, printed as a trail map: a relief drawing in dusk inks with contour lines, runs and lifts. */
import { fbm, hash2, noise2, smooth } from '../sim/math';

export const MAP_W = 1500, MAP_H = 860;
const N = 520;
function relief(x: number, y: number): number {
  // x 0..1 left to right, y 0..1 from the back ridge to the valley.
  const peak = (cx: number, cy: number, r: number, hh: number) => { const d = Math.hypot((x - cx) * 1.25, y - cy) / r; return hh * Math.exp(-Math.pow(d, 1.35) * 1.6); };
  let h = peak(0.5, 0.2, 0.42, 1) + peak(0.27, 0.27, 0.24, 0.46) + peak(0.75, 0.26, 0.26, 0.52) + peak(0.93, 0.13, 0.2, 0.4) + peak(0.08, 0.13, 0.2, 0.34);
  let r = 0, a = 1, f = 5.2, p = 1; for (let i = 0; i < 5; i++) { let n = 1 - Math.abs(noise2(x * f + 3.3, y * f * 0.8 + 1.7, 40 + i)); n *= n; r += n * a * p; p = n; a *= 0.5; f *= 2.1; }
  h *= 0.7 + 0.3 * r; h += 0.045 * fbm(x * 9, y * 9, 4, 5) * (1 - smooth(0.7, 1, y));
  return h * (1 - 0.72 * smooth(0.55, 1.02, y));
}
const lift = 372, top = 352, span = 540;
export const project = (x: number, y: number): [number, number] => [x * MAP_W, top + y * span - relief(x, y) * lift];

export interface MapRun { id: string; pts: [number, number][]; sign: [number, number]; shape: 'circle' | 'square' | 'diamond' }
export const MAP_RUNS: MapRun[] = [
  { id: 'last-light', pts: [[0.505, 0.25], [0.49, 0.34], [0.505, 0.44], [0.48, 0.54], [0.49, 0.64]], sign: [0.497, 0.42], shape: 'circle' },
  { id: 'ember-pipe', pts: [[0.61, 0.4], [0.622, 0.48], [0.636, 0.58], [0.638, 0.67]], sign: [0.63, 0.54], shape: 'square' },
  { id: 'longshadow', pts: [[0.745, 0.27], [0.765, 0.36], [0.785, 0.46], [0.81, 0.56], [0.82, 0.66]], sign: [0.785, 0.46], shape: 'square' },
  { id: 'hollow-pines', pts: [[0.365, 0.36], [0.345, 0.45], [0.365, 0.54], [0.33, 0.63], [0.35, 0.72], [0.31, 0.83]], sign: [0.348, 0.6], shape: 'square' },
  { id: 'stormglass', pts: [[0.25, 0.27], [0.21, 0.36], [0.225, 0.46], [0.17, 0.56], [0.18, 0.68], [0.13, 0.82]], sign: [0.2, 0.5], shape: 'diamond' },
  { id: 'lantern-row', pts: [[0.6, 0.74], [0.63, 0.8], [0.69, 0.84], [0.75, 0.92]], sign: [0.668, 0.82], shape: 'circle' },
];
const LIFTS: [number, number, number, number][] = [[0.55, 0.68, 0.525, 0.27], [0.42, 0.78, 0.315, 0.31], [0.87, 0.68, 0.765, 0.27]];

let done: HTMLCanvasElement | null = null;
export function drawMap(): HTMLCanvasElement {
  if (done) return done;
  const c = document.createElement('canvas'); c.width = MAP_W; c.height = MAP_H; const g = c.getContext('2d')!;
  // Sky, printed in flat bands.
  const bands = ['#3A2E4F', '#4b3a5a', '#6a4a60', '#94605c', '#c17a50', '#e3954a', '#f0aa5c']; bands.forEach((b, i) => { g.fillStyle = b; g.fillRect(0, i === 0 ? 0 : 46 + i * 40, MAP_W, MAP_H); });
  g.fillStyle = '#FFE9D2'; g.beginPath(); g.arc(236, 168, 40, 0, 7); g.fill();
  g.strokeStyle = 'rgba(10,27,34,.16)'; g.lineWidth = 1; for (let y = 24; y < 420; y += 7) { g.beginPath(); for (let x = 0; x <= MAP_W; x += 20) g.lineTo(x, y + fbm(x * 0.002, y * 0.05, 2, 3) * 12); g.stroke(); }
  const im = g.getImageData(0, 0, MAP_W, MAP_H), d = im.data, inks = [[58, 46, 79], [34, 62, 80], [47, 98, 110], [95, 163, 168], [186, 196, 184], [255, 233, 210]], tone = (v: number): number[] => inks[Math.max(0, Math.min(5, Math.floor(v)))];
  const wood = (x: number, y: number, h: number) => smooth(0.42, 0.56, fbm(x * 7 + 2, y * 6, 3, 21) + 0.5 + (0.36 - h) * 0.9) * smooth(0.34, 0.5, y) * (1 - smooth(0.92, 1, y));
  for (let px = 0; px < MAP_W; px++) {
    const x = px / MAP_W; let floor = MAP_H, prevLevel = -1;
    // Walk from the valley to the summit so nearer ground hides what is behind it.
    for (let k = N; k >= 0; k--) {
      const y = k / N, h = relief(x, y), sy = Math.round(top + y * span - h * lift); const level = Math.floor(h * 34), edge = level !== prevLevel && prevLevel >= 0; prevLevel = level;
      if (sy >= floor) continue;
      const e = 0.0032, sx = (relief(x + e, y) - relief(x - e, y)) / (2 * e), sz = (relief(x, y + e) - relief(x, y - e)) / (2 * e), lit = (-sx * 0.62 + sz * -0.36) * 0.62 + 0.52;
      const grain = (hash2(px, sy, 9) - 0.5) * 0.5, w = wood(x, y, h); let [r, gg, b] = tone(1.2 + lit * 4.2 + grain - w * 1.5);
      if (edge) { r = r * 0.72 + 10 * 0.28; gg = gg * 0.72 + 27 * 0.28; b = b * 0.72 + 34 * 0.28; }
      for (let q = Math.max(0, sy); q < floor; q++) { const i = (q * MAP_W + px) * 4; if (q > sy + 1 && edge) { [r, gg, b] = tone(1.2 + lit * 4.2 + grain - w * 1.5); } d[i] = r; d[i + 1] = gg; d[i + 2] = b; }
      floor = Math.max(0, sy); if (floor === 0) break;
    }
  }
  g.putImageData(im, 0, 0);
  // Pines, drawn one by one.
  for (let i = 0; i < 5200; i++) {
    const x = hash2(i, 1, 5), y = 0.33 + hash2(i, 2, 5) * 0.62, h = relief(x, y); if (hash2(i, 3, 5) > wood(x, y, h) * 0.95) continue;
    if (MAP_RUNS.some((r) => near(r.pts, x, y) < 0.012)) continue;
    const [sx, sy] = project(x, y), s = 6 + y * 9; g.fillStyle = hash2(i, 4, 5) < 0.5 ? '#0A1B22' : '#0E2A33'; g.beginPath(); g.moveTo(sx, sy - s); g.lineTo(sx + s * 0.32, sy); g.lineTo(sx - s * 0.32, sy); g.fill();
    g.strokeStyle = 'rgba(255,233,210,.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(sx - 0.5, sy - s + 1); g.lineTo(sx - s * 0.26, sy - 2); g.stroke();
  }
  g.lineCap = g.lineJoin = 'round';
  for (const [x0, y0, x1, y1] of LIFTS) { const a = project(x0, y0), b = project(x1, y1); g.strokeStyle = '#0A1B22'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(a[0], a[1] - 9); g.lineTo(b[0], b[1] - 9); g.stroke(); for (let t = 0; t <= 1.001; t += 0.1) { const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t - 9; g.fillStyle = '#0A1B22'; g.fillRect(x - 1, y, 2, 7); if (t > 0.04 && t < 0.96) { g.fillStyle = '#E4572E'; g.fillRect(x + 7, y + 2, 5, 5); } } }
  for (const r of MAP_RUNS) {
    const pts = path(r.pts); const draw = (w: number, s: string) => { g.strokeStyle = s; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
    draw(8, 'rgba(10,27,34,.8)'); draw(5, '#FFE9D2');
  }
  // The village: a scatter of roofs with lit windows.
  for (let i = 0; i < 46; i++) { const x = 0.57 + hash2(i, 7, 2) * 0.23, y = 0.75 + hash2(i, 8, 2) * 0.17; if (near(MAP_RUNS[5].pts, x, y) < 0.012) continue; const [sx, sy] = project(x, y), w = 9 + y * 4; g.fillStyle = '#0A1B22'; g.fillRect(sx - w / 2, sy - 6, w, 7); g.fillStyle = '#FFE9D2'; g.beginPath(); g.moveTo(sx - w * 0.68, sy - 5); g.lineTo(sx, sy - 13); g.lineTo(sx + w * 0.68, sy - 5); g.fill(); g.fillStyle = '#FF9A3C'; g.fillRect(sx - 3, sy - 4, 2, 3); g.fillRect(sx + 1.5, sy - 4, 2, 3); }
  return done = c;
}
function near(p: [number, number][], x: number, y: number): number { let m = 9; for (let i = 1; i < p.length; i++) { const [ax, ay] = p[i - 1], [bx, by] = p[i], t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2))); m = Math.min(m, Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t)); } return m; }
function path(p: [number, number][]): [number, number][] {
  const out: [number, number][] = []; const at = (i: number) => p[Math.max(0, Math.min(p.length - 1, i))];
  for (let i = 0; i < p.length - 1; i++) for (let k = 0; k < 14; k++) { const t = k / 14, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], q = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3); out.push(project(q(0), q(1))); }
  out.push(project(...p[p.length - 1])); return out;
}
