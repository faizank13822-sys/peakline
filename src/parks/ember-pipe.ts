import { mark, seg, type ParkDef } from './builder';

export const emberPipe: ParkDef = {
  id: 'ember-pipe', order: 2, name: 'Ember Pipe', kind: 'Superpipe', place: 'East shoulder',
  blurb: 'A lamplit superpipe cut into the shoulder. Carry your speed from wall to wall.',
  track: [seg(48, 17), mark('p0'), seg(292, 17.5), mark('p1'), seg(75, 5)],
  shape: { half: () => 24, bowl: 0.2, left: { slope: 0.16, rough: 5 }, right: { slope: 0.2, rough: 6 }, bound: 31, ripple: 0.03 },
  seed: 23,
  features: [],
  pipe: { from: 'p0', to: 'p1', flat: 3.7, radius: 6.7 },
  light: {
    elevation: 4.5, azimuth: -64, sun: '#ff8f78', sunPower: 1.9,
    zenith: '#1c1a44', mid: '#5b4a86', horizon: '#ff9a72', glow: '#ff7a4a', skyFill: '#7f78c4', groundFill: '#5a4a6e', fill: 0.62,
    fog: '#6d5f92', fogDensity: 0.00042, fogHeight: 90, exposure: 1.42, stars: 0.5, clouds: 0.42, cloudTint: '#ff8c78',
    gradeShadow: '#33305f', gradeHigh: '#ffb27a', contrast: 1.12, saturation: 1.05,
  },
  scenery: {
    trees: (u, d) => { const a = Math.abs(u); return a < 34 ? 0 : 0.12 + 0.34 * Math.min(1, (a - 34) / 50) * (0.6 + 0.4 * Math.sin(d * 0.03 + u * 0.02)); },
    treeSpacing: 6.5, treeHeight: [6, 17], rocks: (u) => (Math.abs(u) > 45 ? 0.01 : 0),
    dark: true, ridge: { height: 1.1, near: 800, seed: 8, snow: 0.8 }, crystals: 0.8, snowfall: 0, lift: 52,
    lamps: [{ every: 24, side: 13.4, from: 40, to: 345, warm: '#ffb060', both: true }], snowGuns: [],
  },
  medals: [12000, 38000, 85000],
  goals: [
    { id: 'four', text: 'Score four airs in one run', test: (r) => r.tricks.filter((t) => t.feature === 'pipe').length >= 4 },
    { id: 'p540', text: 'Land a clean 540 in the pipe', test: (r) => r.tricks.some((t) => t.feature === 'pipe' && t.spin >= 540 && t.outcome === 'clean') },
    { id: 'high', text: 'Rise three metres above the lip', test: (r) => r.tricks.some((t) => t.feature === 'pipe' && t.peak >= 3) },
    { id: 'invert', text: 'Land an inverted trick off either wall', test: (r) => r.tricks.some((t) => t.feature === 'pipe' && t.inversions >= 1) },
    { id: 'clean5', text: 'Five clean landings without a crash', test: (r) => r.crashes === 0 && r.lines.filter((l) => l.outcome === 'clean').length >= 5 },
  ],
  gondola: { u: 34, h: 15 },
};
