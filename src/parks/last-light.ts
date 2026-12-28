import { kick, mark, seg, type ParkDef } from './builder';

export const lastLight: ParkDef = {
  id: 'last-light', order: 1, name: 'Last Light', kind: 'Slopestyle', place: 'Upper bowl',
  blurb: 'Three kickers and two rails above a sea of cloud. Start here.',
  track: [
    seg(55, 16), seg(15, 8), kick('small', 'k1', 'First Kicker'),
    seg(95, 7), mark('r1'), seg(20, 7),
    seg(120, 9), kick('medium', 'k2', 'Ridge Kicker'),
    seg(130, 7), mark('r2'), seg(28, 7),
    seg(150, 13), kick('large', 'k3', 'Cloud Kicker'),
    seg(150, 6),
  ],
  shape: { half: () => 17, bowl: 0.9, left: { slope: -0.34, rough: 5 }, right: { slope: 0.36, rough: 9 }, bound: 42, ripple: 0.05 },
  seed: 11,
  features: [
    { t: 'rail', id: 'rail1', name: 'Flat Rail', at: 'r1', len: 20 },
    { t: 'rail', id: 'rail2', name: 'Down Rail', at: 'r2', len: 28, knots: [[0, 0.75], [1, 0.4]] },
    { t: 'rail', id: 'box1', name: 'Side Box', at: 'k1+75', u: 9.5, len: 11, look: 'box', h: 0.5 },
    { t: 'rail', id: 'kink1', name: 'Kinked Rail', at: 'r1+52', u: -9.5, len: 18, knots: [[0, 0.6], [0.35, 0.95], [0.68, 0.55], [1, 0.75]] },
    { t: 'lip', id: 'hip1', name: 'West Hip', at: 'r1+44', u: 11, hw: 3.4, h: 1.5, angle: 17, style: 'park', radius: 14 },
    { t: 'lip', id: 'roll1', name: 'Side Roller', at: 'r2+64', u: -10.5, hw: 3.2, h: 1.3, angle: 14, style: 'natural', side: 0.8, radius: 14 },
    { t: 'rail', id: 'box2', name: 'Long Box', at: 'r2+58', u: 9.5, len: 16, look: 'box', h: 0.55 },
  ],
  light: {
    elevation: 6, azimuth: -50, sun: '#ffc792', sunPower: 8.2,
    zenith: '#123e63', mid: '#4f8aa6', horizon: '#ffd0a0', glow: '#ffa757',
    skyFill: '#5f9fc0', groundFill: '#7f8ea0', fill: 0.92, fog: '#a9a6b0', fogDensity: 0.00021, fogHeight: 120,
    exposure: 1.12, stars: 0.06, clouds: 0.5, cloudTint: '#ffb98c',
    gradeShadow: '#0f4c60', gradeHigh: '#ffc68c', contrast: 1.1, saturation: 1.02,
  },
  scenery: {
    trees: (u, d) => {
      const a = Math.abs(u);
      if (a < 21) return 0;
      return u > 0 ? (a > 24 ? 0.16 + 0.3 * Math.min(1, (a - 24) / 60) : 0.05) * (0.5 + 0.5 * Math.sin(d * 0.021 + 1) ** 2) : a < 48 ? 0.09 : 0.03;
    },
    treeSpacing: 7, treeHeight: [5, 15], rocks: (u) => (Math.abs(u) > 30 ? 0.012 : 0),
    dark: false, ridge: { height: 1.25, near: 900, seed: 3, snow: 0.85 }, cloudSea: -110, crystals: 1, snowfall: 0, lift: 44,
    snowGuns: ['k1+30', 'k2+80'],
  },
  medals: [15000, 40000, 90000],
  goals: [
    { id: 'cork720', text: 'Land a clean Cork 720', test: (r) => r.tricks.some((t) => t.family === 'cork' && t.spin >= 720 && t.outcome === 'clean') },
    { id: 'sw540', text: 'Land a clean Switch 540', test: (r) => r.tricks.some((t) => t.sw && t.spin >= 540 && t.air > 0 && t.outcome === 'clean') },
    { id: 'line3', text: 'Link three features or tricks in one line', test: (r) => r.lines.some((l) => l.links >= 3 && l.outcome !== 'crash') },
    { id: 'rails2', text: 'Slide both centre rails in one run', test: (r) => ['rail1', 'rail2'].every((id) => r.tricks.some((t) => t.id === id && t.seconds > 0.5)) },
    { id: 'flawless', text: 'Finish with five clean landings and no crash', test: (r) => r.finished && r.crashes === 0 && r.lines.filter((l) => l.outcome === 'clean').length >= 5 },
  ],
  gondola: { u: 46, h: 14 },
};
