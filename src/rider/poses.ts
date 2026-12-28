/**
 * Named poses. Each is a small set of numbers (hip height, spine bend, where the hands are) that the
 * rig chases with springs, so any pose can flow into any other. No canned clips.
 */
export const CHANNELS = [
  'px', 'py', 'pz', // hips relative to the feet
  'pp', 'pw', 'pr', // hips pitch forward, yaw left, roll
  'sp', 'sw', 'sr', // spine
  'lx', 'ly', 'lz', 'rx', 'ry', 'rz', // hands, relative to the chest
  'le', 're', // elbows: 0 tucked in, 1 out wide
  'pl', // poles: 0 straight down, 1 straight back
  'fx', 'fz', // stance half width, left foot lead
  'yl', 'yr', // foot lift
  'rl', 'rr', // edge roll
  'wl', 'wr', // ski yaw
  'il', 'ir', // ski pitch, nose up positive
  'nose', 'tail', // plank flex
] as const;
export type Ch = (typeof CHANNELS)[number];
export type Pose = Partial<Record<Ch, number>>;
export const IDX = Object.fromEntries(CHANNELS.map((c, i) => [c, i])) as Record<Ch, number>;
/** Spring speed per channel. Feet are quick, the spine is slower, hands float. */
export const SPEED = CHANNELS.map((c) => (/^[fyrwi][lrxz]$/.test(c) && !/^r[xyz]$/.test(c) ? 20 : c[0] === 'p' && c !== 'pl' ? 15 : c[0] === 's' ? 12 : c === 'nose' || c === 'tail' ? 18 : 13));

export type PoseName =
  | 'neutral' | 'tuck' | 'brake' | 'load' | 'pop' | 'windup' | 'tight' | 'open' | 'spot' | 'absorb' | 'rail' | 'railSide' | 'butter'
  | 'tumble' | 'down' | 'cheer' | 'hike' | 'gate' | 'pole' | 'air' | 'layout';

export const SKI_POSES: Record<PoseName, Pose> = {
  neutral: { px: 0, py: 0.86, pz: 0.075, pp: 0.42, pw: 0, pr: 0, sp: 0.32, sw: 0, sr: 0, lx: -0.31, ly: -0.27, lz: -0.31, rx: 0.31, ry: -0.27, rz: -0.31, le: 0.55, re: 0.55, pl: 0.62, fx: 0.115, fz: 0.03, yl: 0, yr: 0, rl: 0, rr: 0, wl: 0, wr: 0, il: 0, ir: 0, nose: 0, tail: 0 },
  tuck: { py: 0.66, pz: 0.15, pp: 0.98, sp: 0.62, lx: -0.1, ly: -0.13, lz: -0.42, rx: 0.1, ry: -0.13, rz: -0.42, le: 0.32, re: 0.32, pl: 1.02 },
  brake: { py: 0.74, pz: 0.06, pp: 0.45, sp: 0.35, lx: -0.42, ly: -0.2, lz: -0.28, rx: 0.42, ry: -0.2, rz: -0.28, le: 0.9, re: 0.9, fx: 0.15 },
  load: { py: 0.63, pz: 0.12, pp: 0.72, sp: 0.42, lx: -0.33, ly: -0.36, lz: 0.05, rx: 0.33, ry: -0.36, rz: 0.05, le: 0.6, re: 0.6, pl: 0.95 },
  pop: { py: 0.97, pz: 0.02, pp: 0.1, sp: 0.08, lx: -0.33, ly: 0.02, lz: -0.4, rx: 0.33, ry: 0.02, rz: -0.4, le: 0.7, re: 0.7, pl: 0.7 },
  windup: { py: 0.76, pz: 0.08, pp: 0.5, sp: 0.3, lx: -0.36, ly: -0.16, lz: -0.22, rx: 0.36, ry: -0.16, rz: -0.22, le: 0.9, re: 0.9 },
  tight: { py: 0.665, pz: 0.09, pp: 0.62, sp: 0.55, lx: -0.13, ly: -0.24, lz: -0.27, rx: 0.13, ry: -0.24, rz: -0.27, le: 0.5, re: 0.5, pl: 1.0, fx: 0.1 },
  open: { py: 0.83, pz: 0.05, pp: 0.3, sp: 0.2, lx: -0.5, ly: -0.05, lz: -0.12, rx: 0.5, ry: -0.05, rz: -0.12, le: 0.9, re: 0.9, pl: 0.75, fx: 0.13 },
  air: { py: 0.74, pz: 0.09, pp: 0.52, sp: 0.38, lx: -0.4, ly: -0.16, lz: -0.27, rx: 0.4, ry: -0.16, rz: -0.27, le: 0.85, re: 0.85, pl: 0.8, il: 0.05, ir: 0.05 },
  layout: { py: 0.93, pz: -0.02, pp: 0.02, sp: -0.16, lx: -0.55, ly: -0.02, lz: 0.02, rx: 0.55, ry: -0.02, rz: 0.02, le: 0.8, re: 0.8, pl: 0.7 },
  spot: { py: 0.9, pz: 0.03, pp: 0.34, sp: 0.24, lx: -0.42, ly: -0.14, lz: -0.33, rx: 0.42, ry: -0.14, rz: -0.33, le: 0.85, re: 0.85, pl: 0.72, fx: 0.13 },
  absorb: { py: 0.6, pz: 0.12, pp: 0.8, sp: 0.46, lx: -0.4, ly: -0.22, lz: -0.34, rx: 0.4, ry: -0.22, rz: -0.34, le: 0.85, re: 0.85, fx: 0.15 },
  rail: { py: 0.77, pz: 0.06, pp: 0.45, sp: 0.3, lx: -0.48, ly: -0.06, lz: -0.2, rx: 0.48, ry: -0.06, rz: -0.2, le: 0.95, re: 0.95, fx: 0.105 },
  railSide: { py: 0.72, pz: 0.05, pp: 0.5, sp: 0.3, lx: -0.5, ly: -0.04, lz: -0.16, rx: 0.5, ry: -0.04, rz: -0.16, le: 0.95, re: 0.95, fx: 0.24 },
  butter: { py: 0.8, pp: 0.3, sp: 0.22, lx: -0.48, ly: -0.05, lz: -0.2, rx: 0.48, ry: -0.05, rz: -0.2, le: 0.9, re: 0.9, fx: 0.12 },
  tumble: { py: 0.55, pz: 0.1, pp: 0.8, sp: 0.7, lx: -0.36, ly: 0.05, lz: -0.3, rx: 0.42, ry: -0.1, rz: -0.12, le: 1, re: 1, fx: 0.2, wl: 0.35, wr: -0.3, rl: 0.3, rr: -0.35, pl: 0.4 },
  down: { py: 0.34, pz: 0.3, pp: 0.7, sp: 0.6, lx: -0.36, ly: -0.36, lz: 0.02, rx: 0.36, ry: -0.36, rz: 0.02, le: 0.7, re: 0.7, fx: 0.16, pl: 0.9 },
  cheer: { py: 0.94, pz: 0.01, pp: 0.06, sp: -0.12, lx: -0.3, ly: 0.52, lz: -0.12, rx: 0.3, ry: 0.52, rz: -0.12, le: 0.95, re: 0.95, pl: 0.1 },
  hike: { py: 0.93, pz: 0.0, pp: 0.26, sp: 0.18, lx: -0.24, ly: -0.3, lz: -0.2, rx: 0.17, ry: 0.0, rz: -0.24, le: 0.3, re: 0.2, pl: 0.35, fx: 0.09, fz: 0 },
  gate: { py: 0.89, pz: 0.06, pp: 0.34, sp: 0.3, lx: -0.33, ly: -0.2, lz: -0.4, rx: 0.33, ry: -0.2, rz: -0.4, le: 0.6, re: 0.6, pl: 0.12 },
  pole: { py: 0.84, pz: 0.07, pp: 0.5, sp: 0.45, lx: -0.29, ly: -0.12, lz: -0.46, rx: 0.29, ry: -0.12, rz: -0.46, le: 0.5, re: 0.5, pl: 0.3 },
};

/** Snowboard overrides. The hips face the toe edge; the rig turns them. */
export const BOARD_POSES: Record<PoseName, Pose> = {
  ...SKI_POSES,
  neutral: { ...SKI_POSES.neutral, py: 0.79, pz: 0, px: -0.03, pp: 0.32, sp: 0.24, sw: 0.4, lx: -0.44, ly: -0.24, lz: -0.14, rx: 0.42, ry: -0.27, rz: -0.12, le: 0.6, re: 0.6 },
  tuck: { py: 0.6, pz: -0.02, pp: 0.75, sp: 0.5, lx: -0.3, ly: -0.22, lz: -0.25, rx: 0.26, ry: -0.3, rz: 0.1, le: 0.4, re: 0.4 },
  brake: { py: 0.66, pp: 0.55, sp: 0.2, lx: -0.5, ly: -0.1, lz: -0.2, rx: 0.5, ry: -0.1, rz: -0.2, le: 0.9, re: 0.9 },
  load: { py: 0.57, pp: 0.62, sp: 0.4, lx: -0.42, ly: -0.36, lz: -0.05, rx: 0.42, ry: -0.36, rz: -0.05 },
  pop: { py: 0.92, pp: 0.05, sp: 0.05, lx: -0.5, ly: 0.06, lz: -0.15, rx: 0.5, ry: 0.06, rz: -0.15 },
  windup: { py: 0.66, pp: 0.42, sp: 0.3, lx: -0.48, ly: -0.1, lz: -0.1, rx: 0.48, ry: -0.1, rz: -0.1 },
  tight: { py: 0.56, pz: 0, pp: 0.6, sp: 0.55, lx: -0.2, ly: -0.26, lz: -0.24, rx: 0.2, ry: -0.26, rz: -0.24, le: 0.5, re: 0.5 },
  open: { py: 0.74, pz: 0, pp: 0.28, sp: 0.18, lx: -0.55, ly: 0, lz: -0.08, rx: 0.55, ry: 0, rz: -0.08, le: 0.9, re: 0.9 },
  air: { py: 0.63, pz: 0, pp: 0.45, sp: 0.35, lx: -0.48, ly: -0.12, lz: -0.14, rx: 0.48, ry: -0.12, rz: -0.14, le: 0.9, re: 0.9 },
  spot: { py: 0.82, pz: 0, pp: 0.26, sp: 0.2, lx: -0.5, ly: -0.12, lz: -0.14, rx: 0.5, ry: -0.12, rz: -0.14 },
  absorb: { py: 0.5, pz: 0, pp: 0.7, sp: 0.4, lx: -0.48, ly: -0.18, lz: -0.2, rx: 0.48, ry: -0.18, rz: -0.2 },
  rail: { py: 0.68, pz: 0, pp: 0.35, sp: 0.25, lx: -0.55, ly: -0.02, lz: -0.08, rx: 0.55, ry: -0.02, rz: -0.08 },
  railSide: { py: 0.66, pz: 0, pp: 0.4, sp: 0.25, lx: -0.55, ly: -0.02, lz: -0.1, rx: 0.55, ry: -0.02, rz: -0.1 },
  butter: { py: 0.72, pp: 0.25, sp: 0.2, lx: -0.55, ly: 0, lz: -0.05, rx: 0.55, ry: 0, rz: -0.05 },
  tumble: { ...SKI_POSES.tumble, wl: 0, wr: 0, rl: 0, rr: 0, py: 0.5 },
  down: { py: 0.3, px: -0.32, pz: 0, pp: 0.4, sp: 0.6, lx: -0.36, ly: -0.36, lz: 0.02, rx: 0.36, ry: -0.36, rz: 0.02 },
  gate: { py: 0.82, pz: 0, pp: 0.22, sp: 0.2, sw: 0.5, lx: -0.36, ly: -0.36, lz: -0.12, rx: 0.36, ry: -0.36, rz: -0.12 },
  pole: { py: 0.74, pz: -0.03, pp: 0.42, sp: 0.35, sw: 0.5, lx: -0.44, ly: -0.2, lz: -0.2, rx: 0.44, ry: -0.3, rz: 0.0 },
};

/** A hand on a ski: which hand, which ski, and where on it (x right, z tail). */
export interface Hold { hand: 'L' | 'R'; ski: 'L' | 'R'; x: number; z: number }
export interface GrabPose { holds: Hold[]; pose: Pose }
export const SKI_GRABS: Record<string, GrabPose> = {
  Safety: { holds: [{ hand: 'R', ski: 'R', x: 0.05, z: 0.03 }], pose: { py: 0.5, pz: 0.05, pp: 0.72, sp: 0.55, sr: -0.3, pr: -0.12, lx: -0.5, ly: 0.12, lz: -0.1, le: 1, yr: 0.05, rr: 0.12, rl: 0.06 } },
  Mute: { holds: [{ hand: 'R', ski: 'L', x: -0.05, z: -0.34 }], pose: { py: 0.52, pz: 0.12, pp: 0.8, sp: 0.62, sw: 0.32, sr: 0.12, lx: -0.52, ly: 0.14, lz: 0.02, le: 1, yl: 0.1, il: 0.18, ir: 0.02, wl: -0.16, wr: 0.12, fx: 0.08 } },
  Japan: { holds: [{ hand: 'R', ski: 'L', x: -0.05, z: 0.36 }], pose: { py: 0.5, pz: -0.03, pp: 0.62, sp: 0.5, sw: 0.1, sr: 0.12, lx: -0.5, ly: 0.2, lz: -0.05, le: 1, yl: 0.16, il: -0.42, ir: -0.1, wl: 0.12, fx: 0.09 } },
  Tail: { holds: [{ hand: 'R', ski: 'R', x: 0.02, z: 0.8 }], pose: { py: 0.63, pz: -0.05, pp: 0.2, sp: 0.1, sw: -0.42, sr: -0.32, lx: -0.5, ly: 0.18, lz: -0.2, le: 1, yr: 0.14, ir: -0.82, il: -0.36, yl: 0.04 } },
  Nose: { holds: [{ hand: 'R', ski: 'R', x: 0.02, z: -0.78 }], pose: { py: 0.6, pz: 0.26, pp: 0.86, sp: 0.6, lx: -0.5, ly: 0.14, lz: 0.02, le: 1, yr: 0.1, ir: 0.5, il: 0.1 } },
  Blunt: { holds: [{ hand: 'L', ski: 'R', x: 0.0, z: 0.76 }], pose: { py: 0.6, pz: 0, pp: 0.36, sp: 0.3, sw: 0.5, sr: 0.2, rx: 0.5, ry: 0.2, rz: -0.12, re: 1, yr: 0.2, ir: -1.0, wr: 0.5, il: -0.2, fx: 0.07 } },
  'Truck Driver': { holds: [{ hand: 'L', ski: 'L', x: -0.02, z: -0.76 }, { hand: 'R', ski: 'R', x: 0.02, z: -0.76 }], pose: { py: 0.6, pz: 0.28, pp: 0.84, sp: 0.56, yl: 0.1, yr: 0.1, il: 0.52, ir: 0.52, fx: 0.14 } },
  Octo: { holds: [{ hand: 'L', ski: 'L', x: 0.05, z: 0.1 }, { hand: 'R', ski: 'R', x: -0.05, z: 0.1 }], pose: { py: 0.52, pz: 0.1, pp: 0.92, sp: 0.72, yl: 0.04, yr: 0.04, fx: 0.22, il: 0.12, ir: 0.12, le: 0, re: 0 } },
};
/** Written for a regular rider: front hand is L, toe edge is +x, nose is -z. */
export const BOARD_GRABS: Record<string, GrabPose> = {
  Indy: { holds: [{ hand: 'R', ski: 'L', x: 0.13, z: 0.02 }], pose: { py: 0.42, pp: 0.6, sp: 0.62, sw: 0.1, lx: -0.55, ly: 0.2, lz: -0.05, le: 1 } },
  Mute: { holds: [{ hand: 'L', ski: 'L', x: 0.13, z: -0.05 }], pose: { py: 0.42, pp: 0.6, sp: 0.62, sw: -0.15, rx: 0.55, ry: 0.22, rz: -0.02, re: 1 } },
  Stalefish: { holds: [{ hand: 'R', ski: 'L', x: -0.13, z: 0.1 }], pose: { py: 0.4, px: 0.03, pp: 0.32, sp: 0.36, sw: -0.35, sr: -0.28, lx: -0.55, ly: 0.24, lz: -0.05, le: 1 } },
  Method: { holds: [{ hand: 'L', ski: 'L', x: -0.13, z: -0.08 }], pose: { py: 0.52, px: 0.12, pp: -0.18, sp: -0.12, sw: 0.4, sr: 0.12, rx: 0.52, ry: 0.36, rz: 0.05, re: 1, rl: -0.75, yl: 0.2 } },
  Melon: { holds: [{ hand: 'L', ski: 'L', x: -0.13, z: -0.02 }], pose: { py: 0.41, px: 0.02, pp: 0.34, sp: 0.4, sw: 0.3, sr: 0.24, rx: 0.55, ry: 0.22, rz: -0.04, re: 1 } },
  Tail: { holds: [{ hand: 'R', ski: 'L', x: 0.05, z: 0.72 }], pose: { py: 0.5, pz: 0.08, pp: 0.36, sp: 0.4, sr: -0.4, lx: -0.55, ly: 0.2, lz: -0.05, le: 1, il: -0.36, yl: 0.06 } },
  Nose: { holds: [{ hand: 'L', ski: 'L', x: 0.05, z: -0.72 }], pose: { py: 0.5, pz: -0.08, pp: 0.36, sp: 0.4, sr: 0.4, rx: 0.55, ry: 0.2, rz: -0.05, re: 1, il: 0.36, yl: 0.06 } },
  Japan: { holds: [{ hand: 'L', ski: 'L', x: 0.13, z: -0.2 }], pose: { py: 0.42, px: 0.14, pp: 0.02, sp: 0.2, sw: -0.1, sr: 0.2, rx: 0.5, ry: 0.34, rz: 0.05, re: 1, rl: -0.6, yl: 0.18 } },
};
export const SKI_GRAB_NAMES = Object.keys(SKI_GRABS);
export const BOARD_GRAB_NAMES = Object.keys(BOARD_GRABS);
