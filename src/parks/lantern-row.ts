import { kick, mark, seg, type FeatureDef, type ParkDef } from './builder';

const balcony = (id: string, name: string, at: string, u: number, len: number, more: Partial<Extract<FeatureDef, { t: 'rail' }>> = {}): FeatureDef => ({ t: 'rail', id, name, at, u, len, look: 'balcony', h: 1.15, half: 0.06, ...more });

export const lanternRow: ParkDef = {
  id: 'lantern-row', order: 6, name: 'Lantern Row', kind: 'Street', place: 'The old village',
  blurb: 'The lamplit lanes below the lifts. Roof to roof, along the balconies, over the ice.',
  track: [
    seg(60, 13), mark('a'), seg(130, 9), seg(14, 7), kick('small', 'v1', 'Bakery Step'),
    seg(110, 8), mark('b'), seg(170, 10), seg(14, 7), kick('small', 'v2', 'Bell Lane'),
    seg(120, 8), mark('c'), seg(190, 10), seg(20, 8), kick('medium', 'v3', 'Church Hill'),
    seg(130, 7), mark('e'), seg(180, 10), seg(14, 7), kick('small', 'v4', 'Market Drop'), seg(120, 7), mark('f'), seg(70, 5),
  ],
  curve: [[0, 0], ['a+20', 0], ['v1', 8], ['b+70', 22], ['v2', 14], ['c+90', -8], ['v3', -14], ['e+80', -30], ['v4', -24], ['f', -20]],
  shape: { half: () => 8.6, bowl: 0.45, left: { slope: 0.34, rough: 4 }, right: { slope: 0.34, rough: 4 }, bound: 13, ripple: 0.03, wall: 9.1 },
  seed: 67,
  features: [
    { t: 'roof', id: 'roof1', name: 'Woodshed Roof', at: 'a+14', u: -5.2, hw: 2.7, len: 27, knots: [[0, -0.05], [10, 1.25], [12, 1.3], [27, -0.55]] },
    { t: 'roof', id: 'roof2', name: 'Stable Roof', at: 'a+48', u: -5.2, hw: 2.7, len: 24, knots: [[0, 3.2], [24, 0.7]] },
    balcony('bal1', 'Bakery Balcony', 'a+34', 5.6, 20),
    balcony('bal2', 'Bell Balcony', 'b+4', -5.8, 22), { t: 'roof', id: 'roof3', name: 'Smithy Roof', at: 'b+40', u: 5.2, hw: 2.7, len: 28, knots: [[0, -0.05], [10, 1.2], [12, 1.25], [28, -0.9]] },
    { t: 'roof', id: 'roof4', name: 'Tannery Roof', at: 'b+76', u: 5.2, hw: 2.7, len: 25, knots: [[0, 3.3], [25, 0.5]] }, { t: 'roof', id: 'roof5', name: 'Granary Roof', at: 'b+110', u: 5.2, hw: 2.7, len: 24, knots: [[0, 3.4], [24, 0.8]] }, balcony('bal3', 'Tailor Rail', 'b+100', -5.6, 24, { knots: [[0, 1.3], [1, 0.9]] }),
    balcony('bal4', 'Chapel Rail', 'c+6', 0, 24, { look: 'rail', h: 0.6, half: 0.05 }), { t: 'roof', id: 'roof6', name: 'Schoolhouse Roof', at: 'c+44', u: -5.2, hw: 2.7, len: 28, knots: [[0, -0.05], [10, 1.2], [12, 1.25], [28, -0.9]] },
    { t: 'roof', id: 'roof7', name: 'Post Roof', at: 'c+81', u: -5.2, hw: 2.7, len: 26, knots: [[0, 3.2], [26, 0.4]] }, balcony('bal5', 'Post Balcony', 'c+100', 5.6, 26),
    balcony('bal6', 'Market Balcony', 'e+8', 5.6, 22), balcony('bal7', 'Fountain Rail', 'e+60', 0, 22, { look: 'rail', knots: [[0, 0.6], [0.4, 1], [0.7, 0.6], [1, 0.7]], half: 0.05 }), balcony('bal8', 'Long Balcony', 'e+104', -5.6, 30, { knots: [[0, 1.3], [0.5, 1.5], [1, 1]] }),
  ],
  ice: [{ from: 'a+70', to: 'v1-34', u0: -4.4, u1: 4.6 }, { from: 'b+6', to: 'b+92', u0: -4, u1: 4.2 }, { from: 'c+42', to: 'c+150', u0: -4, u1: 4 }, { from: 'e+92', to: 'v4-40', u0: -3.6, u1: 4.4 }],
  light: {
    elevation: 40, azimuth: -48, sun: '#a9c0ee', sunPower: 0.72,
    zenith: '#070b18', mid: '#141f38', horizon: '#33405c', glow: '#4d5a78', skyFill: '#3a4c70', groundFill: '#4a3526', fill: 0.6,
    fog: '#232c42', fogDensity: 0.0018, fogHeight: 50, exposure: 1.9, stars: 1, clouds: 0.22, cloudTint: '#39466a',
    gradeShadow: '#24365a', gradeHigh: '#ffb469', contrast: 1.08, saturation: 0.96,
  },
  scenery: {
    trees: (u) => { const a = Math.abs(u); return a < 38 ? 0 : 0.2 * Math.min(1, (a - 38) / 40); },
    treeSpacing: 7, treeHeight: [6, 16], rocks: () => 0,
    dark: true, ridge: { height: 1.2, near: 700, seed: 20, snow: 0.8 }, crystals: 0.5, snowfall: 0.22, village: true, snowGuns: [],
  },
  medals: [18000, 55000, 120000],
  goals: [
    { id: 'gap', text: 'Jump a gap from one roof to the next', test: (r) => r.tricks.some((t) => t.id.startsWith('roof') && t.air > 0.6 && t.outcome !== 'crash') },
    { id: 'bal3', text: 'Slide three different balconies', test: (r) => new Set(r.tricks.filter((t) => t.id.startsWith('bal') && t.seconds > 0.5).map((t) => t.id)).size >= 3 },
    { id: 'on270', text: 'Spin 270 onto or off a rail', test: (r) => r.tricks.some((t) => (t.onRail || t.offRail) && t.spin >= 270) },
    { id: 'line3', text: 'Link three tricks in one line', test: (r) => r.lines.some((l) => l.links >= 3 && l.outcome !== 'crash') },
    { id: 'church', text: 'Land a clean Cork 720 off Church Hill', test: (r) => r.tricks.some((t) => t.id === 'v3' && t.family === 'cork' && t.spin >= 720 && t.outcome === 'clean') },
  ],
  gondola: { u: 0, h: 15 },
};
