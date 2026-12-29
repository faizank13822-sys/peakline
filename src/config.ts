/** Every number worth tuning lives here. The five to play with first are marked with a star. */

export const TITLE = 'PEAKLINE';
/** Bump when physics or judging change, so old replays are flagged instead of drifting. */
export const SIM_VERSION = 4;

export const TICK_RATE = 120;
export const DT = 1 / TICK_RATE;
export const G = 9.81;

const D = Math.PI / 180;

export const RIDE = {
  friction: 0.05,
  /** * Air drag standing up. Lower means a faster mountain. */
  dragStand: 0.0043,
  dragTuck: 0.0023,
  maxSpeed: 130 / 3.6,
  poleBelow: 6,
  poleAccel: 3.2,
  dropSpeed: 2.4,
  /** * How quickly the skis swing when you steer (rad/s at a standstill, and added floor at speed). */
  turnSlow: 1.75,
  turnFloor: 1.0,
  turnFade: 14,
  /** * Sideways pull of a clean edge, in m/s². Higher bites harder. */
  gripAccel: 13.5,
  gripPeak: 0.16,
  gripHold: 0.36,
  gripSlip: 0.42,
  align: 3.4,
  skidLoss: 13.5,
  brakeDecel: 8.6,
  brakeSwing: 5.2,
  loadTime: 0.6,
  /** * Extra lift-off speed from a fully loaded pop, in m/s. */
  pop: 2.0,
  railPop: 2.7,
  lineAssist: 0.55,
  /** How far a held turn can swing away from straight downhill. */
  acrossHill: 76 * D,
  hikeSpeed: 4,
  crashTime: 1.2,
  getUpTime: 0.7,
};

export const SNOW = {
  groomed: { friction: 0.05, grip: 1, drag: 0 },
  powder: { friction: 0.075, grip: 0.86, drag: 0.0016 },
  ice: { friction: 0.032, grip: 0.42, drag: 0 },
};

export const AIR = {
  drag: 0.0008,
  /** * Top spin speed in radians per second. */
  spin: 480 * D,
  flip: 360 * D,
  rampTime: 0.2,
  open: 0.3,
  preLip: 0.12,
  postLip: 0.08,
  tilt: 35 * D,
  lateFactor: 0.8,
  helpTime: 0.35,
  help: {
    off: { flip: 0, spin: 0, held: false },
    normal: { flip: 60 * D, spin: 35 * D, held: false },
    high: { flip: 85 * D, spin: 60 * D, held: true },
  },
  grabMin: 0.3,
};

export const LANDING = { off: 15, offRange: 60, lean: 25, leanRange: 30, impact: 15, impactRange: 5 };

export const RAIL = { snap: 0.6, angle: 35 * D, friction: 0.035, quarter: 0.2, tap: 0.16, drift: 0.55, noise: 0.5, nudge: 0.62 };

export const PIPE = { pump: 1.0, homing: 0.42, drag: 0.0052 };

export const BUTTER = { spin: 210 * D, minTime: 0.35, minSpeed: 2.5 };

/** Lip angle and height, gap, landing slope and length, and speed window in km/h. */
export const KICKERS = {
  small: { angle: 20, height: 1.4, gap: 8, landing: 24, length: 32, window: [31, 41, 56], hw: 3.6, radius: 13 },
  medium: { angle: 24, height: 2.2, gap: 18, landing: 28, length: 50, window: [46, 56, 71], hw: 4.2, radius: 16 },
  large: { angle: 28, height: 3.2, gap: 32, landing: 32, length: 75, window: [61, 72, 88], hw: 4.8, radius: 19 },
  huge: { angle: 31, height: 4.2, gap: 48, landing: 35, length: 105, window: [75, 86, 104], hw: 5.4, radius: 23 },
} as const;
export const DECK_SLOPE = 6;
export type KickerSize = keyof typeof KICKERS;

export type Quality = 'low' | 'medium' | 'high';
export const QUALITY: Record<Quality, {
  /** Sharpest scale allowed, and the most pixels to draw per frame in millions (1080p is 2.07). */
  pixelRatio: number; pixels: number; shadow: number; staticShadow: number; reflection: number; bloom: number; shafts: boolean;
  trees: number; treeNear: number; particles: number; snowfall: number; msaa: number; detail: number; trim: number; lamps: number;
}> = {
  low: { pixelRatio: 1.5, pixels: 0.95, shadow: 512, staticShadow: 2048, reflection: 0.25, bloom: 0.25, shafts: false, trees: 0.55, treeNear: 45, particles: 350, snowfall: 900, msaa: 0, detail: 0, trim: 70, lamps: 1 },
  medium: { pixelRatio: 1.5, pixels: 2.1, shadow: 1024, staticShadow: 4096, reflection: 0.5, bloom: 0.5, shafts: true, trees: 0.85, treeNear: 62, particles: 900, snowfall: 2200, msaa: 4, detail: 1, trim: 120, lamps: 2 },
  high: { pixelRatio: 2, pixels: 8.4, shadow: 2048, staticShadow: 8192, reflection: 0.5, bloom: 0.5, shafts: true, trees: 1, treeNear: 130, particles: 1600, snowfall: 4500, msaa: 4, detail: 1, trim: 170, lamps: 4 },
};
