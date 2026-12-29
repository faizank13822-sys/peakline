import { kick, mark, seg, type FeatureDef, type ParkDef } from './builder';

const wood = (id: string, name: string, at: string, u: number, len: number, more: Partial<Extract<FeatureDef, { t: 'rail' }>> = {}): FeatureDef => ({ t: 'rail', id, name, at, u, len, ...more });
const lip = (id: string, name: string, at: string, u: number, h: number, angle: number, hw = 2.6): FeatureDef => ({ t: 'lip', id, name, at, u, hw, h, angle, style: 'natural', side: 0.75, radius: 13 });

export const hollowPines: ParkDef = {
  id: 'hollow-pines', order: 4, name: 'Hollow Pines', kind: 'Tree run', place: 'West woods',
  blurb: 'Two kilometres of old forest after sundown. Logs, lips and rails, lit by work lamps.',
  track: [
    seg(70, 15), seg(14, 8), kick('small', 'h1', 'Sawmill Kicker'),
    seg(95, 9), mark('a'), seg(150, 11), seg(16, 8), kick('small', 'h2', 'Hollow Kicker'),
    seg(80, 8), mark('b'), seg(170, 12), mark('b2'), seg(60, 9), kick('medium', 'h3', 'Old Growth'),
    seg(110, 7), mark('c'), seg(170, 11), seg(14, 8), kick('small', 'h4', 'Lamp Kicker'),
    seg(90, 8), mark('e'), seg(180, 12), seg(60, 9), kick('medium', 'h5', 'Split Pine'),
    seg(120, 7), mark('f'), seg(170, 11), seg(16, 8), kick('small', 'h6', 'Last Lantern'),
    seg(150, 7), mark('g'), seg(90, 5),
  ],
  curve: [[0, 0], ['h1', 0], ['a+60', 16], ['h2', 22], ['b+90', 2], ['h3', -12], ['c+70', -34], ['h4', -30], ['e+80', -8], ['h5', 6], ['f+80', 26], ['h6', 20], ['g', 8]],
  shape: { half: (d) => 10.5 + 2.5 * Math.sin(d * 0.013), bowl: 1.1, left: { slope: 0.2, rough: 7 }, right: { slope: 0.17, rough: 7 }, bound: 36, ripple: 0.07 },
  seed: 41,
  features: [
    wood('w1', 'Fallen Log', 'a+6', 0, 13, { look: 'log', h: 0.55, half: 0.12 }), lip('l1', 'Stump Lip', 'a+70', -5, 1.2, 14), wood('w2', 'Mill Rail', 'a+92', 4.5, 16),
    lip('l2', 'Root Roll', 'b+8', 4.2, 1.1, 13), wood('w3', 'Creek Box', 'b+46', 0, 14, { look: 'box', h: 0.5 }), lip('l3', 'Deer Lip', 'b+112', -4.5, 1.4, 15), wood('w4', 'Kinked Log', 'b2+4', 4.2, 18, { knots: [[0, 0.55], [0.4, 1.0], [0.7, 0.6], [1, 0.7]] }),
    wood('w5', 'Split Rail', 'c+6', 0, 24, { gapAt: [0.44, 0.56] }), lip('l4', 'Owl Lip', 'c+72', 5, 1.3, 15), lip('l5', 'Hollow Lip', 'c+112', -4.6, 1.5, 16),
    wood('w6', 'Bent Log', 'e+4', 0, 18, { look: 'log', curve: 2.2, half: 0.12 }), lip('l6', 'Ridge Root', 'e+66', -5, 1.3, 15), wood('w7', 'Lamp Rail', 'e+96', 4.6, 20, { knots: [[0, 0.8], [1, 0.4]] }), lip('l7', 'Boulder Lip', 'e+140', -3.8, 1.5, 16),
    wood('w8', 'Woodpile Box', 'f+6', 0, 16, { look: 'box', h: 0.6 }), lip('l8', 'Last Root', 'f+88', 4.6, 1.4, 15), wood('w9', 'Exit Log', 'g-46', 3.8, 14, { look: 'log', half: 0.12 }),
  ],
  light: {
    elevation: 34, azimuth: -42, sun: '#7fa6e0', sunPower: 0.95,
    zenith: '#0b1c3a', mid: '#234a72', horizon: '#6d8fae', glow: '#8fb0cc', skyFill: '#3f6ea2', groundFill: '#1e3148', fill: 0.62,
    fog: '#33567c', fogDensity: 0.0024, fogHeight: 60, exposure: 1.7, stars: 0.25, clouds: 0.5, cloudTint: '#5b7ea2',
    gradeShadow: '#123f63', gradeHigh: '#ffc183', contrast: 1.1, saturation: 1.08,
  },
  scenery: {
    trees: (u, d) => { const a = Math.abs(u), w = 13.5 + 2.5 * Math.sin(d * 0.013); return a < w ? 0 : 0.34 + 0.3 * Math.min(1, (a - w) / 14); },
    treeSpacing: 5.6, treeHeight: [8, 23], rocks: (u) => (Math.abs(u) > 14 ? 0.012 : 0),
    dark: true, ridge: { height: 0.9, near: 1000, seed: 5, snow: 0.85 }, crystals: 0, snowfall: 1,
    lamps: [{ every: 34, side: 12.6, from: 16, to: 2300, warm: '#ffb265' }], snowGuns: [],
  },
  medals: [25000, 70000, 150000],
  goals: [
    { id: 'rails4', text: 'Slide four different rails or logs', test: (r) => new Set(r.tricks.filter((t) => t.feature === 'rail' && t.seconds > 0.4).map((t) => t.id)).size >= 4 },
    { id: 'natural5', text: 'Score off five natural lips', test: (r) => new Set(r.tricks.filter((t) => t.feature === 'natural').map((t) => t.id)).size >= 5 },
    { id: 'line4', text: 'Link four tricks in one line', test: (r) => r.lines.some((l) => l.links >= 4 && l.outcome !== 'crash') },
    { id: 'notree', text: 'Finish without a crash', test: (r) => r.finished && r.crashes === 0 },
    { id: 'eight', text: 'Land eight different tricks', test: (r) => new Set(r.tricks.map((t) => t.key)).size >= 8 },
  ],
  gondola: { u: 14, h: 19 },
};
