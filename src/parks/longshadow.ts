import { kick, seg, type ParkDef } from './builder';

export const longshadow: ParkDef = {
  id: 'longshadow', order: 3, name: 'Longshadow', kind: 'Big air', place: 'North ridge',
  blurb: 'Three huge kickers off a bare ridge. Tuck the whole way and you will fly too far.',
  track: [seg(110, 30), seg(20, 12), kick('huge', 'b1', 'First Shadow'), seg(150, 12), kick('huge', 'b2', 'Second Shadow'), seg(150, 12), kick('huge', 'b3', 'Last Shadow'), seg(140, 5)],
  shape: { half: () => 19, bowl: 1.1, left: { slope: -0.4, rough: 7 }, right: { slope: -0.3, rough: 7 }, bound: 40, ripple: 0.05 },
  seed: 37,
  features: [],
  light: {
    elevation: 8.5, azimuth: 60, sun: '#ffc07a', sunPower: 10.5,
    zenith: '#1a4f86', mid: '#6ea3bd', horizon: '#ffd3a2', glow: '#ffb765', skyFill: '#6aa0cc', groundFill: '#8d8a92', fill: 0.85,
    fog: '#a4b6c8', fogDensity: 0.00009, fogHeight: 140, exposure: 1.22, stars: 0, clouds: 0.34, cloudTint: '#ffdcae',
    gradeShadow: '#15506e', gradeHigh: '#ffcf86', contrast: 1.12, saturation: 1.06,
  },
  scenery: {
    trees: (u, d) => { const a = Math.abs(u); return a < 46 ? 0 : 0.07 * Math.min(1, d / 400); },
    treeSpacing: 8, treeHeight: [4, 11], rocks: (u) => (Math.abs(u) > 24 ? 0.05 : 0),
    dark: false, ridge: { height: 1.5, near: 620, seed: 14, snow: 0.6 }, crystals: 0.7, snowfall: 0, lift: -34, startTower: true, snowGuns: [],
  },
  medals: [22000, 60000, 125000],
  goals: [
    { id: 'three', text: 'Land all three kickers in one run', test: (r) => ['b1', 'b2', 'b3'].every((id) => r.tricks.some((t) => t.id === id)) },
    { id: 'dub', text: 'Land a double inversion', test: (r) => r.tricks.some((t) => t.inversions >= 2) },
    { id: 'spin1440', text: 'Spin a 1440 or more', test: (r) => r.tricks.some((t) => t.spin >= 1440) },
    { id: 'longgrab', text: 'Hold one grab for two seconds', test: (r) => r.tricks.some((t) => t.grabHold >= 2) },
    { id: 'swbig', text: 'Take off switch and land it clean', test: (r) => r.tricks.some((t) => t.sw && t.feature === 'kicker' && t.outcome === 'clean') },
  ],
  gondola: { u: -36, h: 15 },
};
