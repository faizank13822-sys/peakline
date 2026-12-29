import { mark, seg, type FeatureDef, type ParkDef } from './builder';

const cliff = (id: string, name: string, at: string, u: number, hw: number, h: number, angle: number): FeatureDef => ({ t: 'lip', id, name, at, u, hw, h, angle, style: 'cliff', side: 0.7, radius: 60 });
const wind = (id: string, name: string, at: string, u: number, hw: number, h: number, angle: number): FeatureDef => ({ t: 'lip', id, name, at, u, hw, h, angle, style: 'natural', side: 0.6, radius: 18 });

export const stormglass: ParkDef = {
  id: 'stormglass', order: 5, name: 'Stormglass', kind: 'Big mountain', place: 'The west face',
  blurb: 'Three kilometres of cliffs and powder, down to a frozen lake. Pick your own line.',
  track: [
    seg(90, 24), seg(170, 31), mark('a'), seg(260, 24), mark('b'), seg(230, 32), mark('c'), seg(280, 21), mark('d'), seg(240, 30), mark('e'), seg(300, 22),
    mark('f'), seg(230, 32), mark('g'), seg(300, 20), mark('h'), seg(260, 27), mark('i'), seg(280, 17), mark('j'), seg(200, 9), seg(60, 3), mark('lake'), seg(190, 0.4),
  ],
  curve: [[0, 0], ['a', 18], ['b', -14], ['c', -40], ['d', -22], ['e', 14], ['f', 30], ['g', 4], ['h', -20], ['i', 0], ['j', 10]],
  shape: { half: () => 34, bowl: 3.4, left: { slope: 0.32, rough: 17 }, right: { slope: 0.3, rough: 17 }, bound: 74, ripple: 0.5, powderAll: true },
  seed: 53,
  features: [
    wind('s1', 'Cornice', 'a-40', 0, 7, 1.4, -8), cliff('c1', 'Anvil Rock', 'a+40', -20, 6, 5.5, -8), wind('s2', 'Wind Lip', 'a+110', 9, 5, 1.8, 6), cliff('c2', 'The Step', 'b-20', 18, 7, 4.2, -10),
    cliff('c3', 'Tall Glass', 'b+110', -17, 6, 8.5, -10), wind('s3', 'Spine Lip', 'b+150', 4, 5, 1.6, -4), cliff('c4', 'Twin Drop', 'c-10', 19, 6, 6, -8), wind('s4', 'Long Roll', 'c+110', -5, 6, 2, 8), wind('s5', 'Gully Lip', 'c+200', 14, 4.5, 1.7, 8),
    cliff('c5', 'Broken Tooth', 'd+70', -16, 6, 7, -9), wind('s6', 'Mid Lip', 'd+130', 5, 5, 1.7, -2), cliff('c6', 'Shelf', 'e-6', 16, 7, 5, -8), wind('s7', 'Drift', 'e+130', -4, 5.5, 2, 8), wind('s8', 'East Drift', 'e+220', 13, 5, 1.8, 7),
    cliff('c7', 'Stormwall', 'f+90', 15, 7, 9.5, -10), cliff('c8', 'Little Storm', 'f+100', -14, 6, 4.5, -8), wind('s9', 'Runout Lip', 'g+90', 0, 6, 2.1, 9), wind('s10', 'Moraine', 'g+210', -13, 5, 1.9, 9), wind('s11', 'Glacier Lip', 'h+90', 7, 5, 1.9, 3), cliff('c9', 'Last Step', 'h+150', -13, 6, 5, -8), wind('s12', 'Shoreline', 'i+130', 0, 6, 2.2, 11),
  ],
  light: {
    elevation: 13, azimuth: -42, sun: '#fff4e6', sunPower: 10.5,
    zenith: '#1d3144', mid: '#45627a', horizon: '#aebcc4', glow: '#f3dcb4', skyFill: '#5a90c0', groundFill: '#5c6f82', fill: 0.7,
    fog: '#6f8aa2', fogDensity: 0.00034, fogHeight: 190, exposure: 1.05, stars: 0, clouds: 0.98, cloudTint: '#c4ccd0',
    gradeShadow: '#17506e', gradeHigh: '#ffe3bd', contrast: 1.2, saturation: 0.95, cover: 0.68,
  },
  scenery: {
    trees: (u, d) => { const a = Math.abs(u); return d < 1500 ? 0 : (a < 26 ? 0 : 0.02 + 0.2 * Math.min(1, (a - 26) / 60)) * Math.min(1, (d - 1500) / 700) * (0.4 + 0.6 * Math.sin(u * 0.05 + d * 0.013) ** 2); },
    treeSpacing: 7, treeHeight: [5, 15], rocks: (u, d) => (Math.abs(u) > 16 && d > 30 ? 0.035 + 0.05 * Math.max(0, Math.sin(d * 0.012 + u * 0.03)) : 0), rockScale: 2.1,
    dark: false, ridge: { height: 1.9, near: 520, seed: 9, snow: 0.45 }, crystals: 0, snowfall: 0.5, lake: true, snowGuns: [],
  },
  medals: [25000, 70000, 150000],
  goals: [
    { id: 'cliffs3', text: 'Land three different cliffs in one run', test: (r) => new Set(r.tricks.filter((t) => t.id.startsWith('c') && t.feature === 'natural').map((t) => t.id)).size >= 3 },
    { id: 'wall', text: 'Drop Stormwall and ride away', test: (r) => r.tricks.some((t) => t.id === 'c7') },
    { id: 'air3', text: 'Stay in the air for two and a half seconds', test: (r) => r.tricks.some((t) => t.air >= 2.5) },
    { id: 'invert', text: 'Land a flip off a cliff', test: (r) => r.tricks.some((t) => t.id.startsWith('c') && t.inversions >= 1) },
    { id: 'clean', text: 'Reach the lake without a crash and with 40,000 points', test: (r) => r.finished && r.crashes === 0 && r.score >= 40000 },
  ],
  finishAt: 'lake+40',
  ice: [{ from: 'lake+6', to: 'end+150', u0: -70, u1: 70 }],
  gondola: { u: -30, h: 26 },
};
