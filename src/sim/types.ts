import type { V3 } from './math';
import type { Featured, JudgeState, Link } from '../judge/judge';

export type SnowType = 0 | 1 | 2;
export const GROOMED = 0, POWDER = 1, ICE = 2;

/** One tick of input. steer is -127 (left) to 127 (right); btn is a set of the bits below. */
export interface InputFrame { steer: number; btn: number }
export const BTN = {
  tuck: 1, brake: 2, flipL: 4, flipR: 8, pop: 16, grab1: 32, grab2: 64, grab3: 128, butter: 256, hike: 512,
} as const;

export type Mode = 'gate' | 'ground' | 'air' | 'rail' | 'crash' | 'hike' | 'reset';
export type Axis = 'none' | 'spin' | 'back' | 'front' | 'side' | 'cork' | 'bio' | 'flat';
export type Outcome = 'clean' | 'sketchy' | 'crash';
export type Help = 'off' | 'normal' | 'high';
export type Discipline = 'ski' | 'board';
export type FeatureType = 'kicker' | 'rail' | 'pipe' | 'natural' | 'snow';

export interface SimOptions {
  seed: number;
  help: Help;
  discipline: Discipline;
  goofy: boolean;
  /** Grab ids assigned to the three grab keys. */
  grabs: [string, string, string];
  /** Featured trick for the Daily Run. */
  featured?: Featured;
  /** Rolling start for lessons, in m/s. */
  drop?: number;
}

export type SimEvent =
  | { type: 'drop' }
  | { type: 'takeoff'; kind: FeatureType; pop: number }
  | { type: 'land'; outcome: Outcome; q: number; impact: number; off: number; points: number; names: string[]; notes: string[]; mult: number; newTrick: boolean; scored: boolean; doubled: boolean }
  | { type: 'crash'; reason: string; impact: number }
  | { type: 'railOn'; id: string }
  | { type: 'railOff'; id: string; fell: boolean }
  | { type: 'butter'; name: string; points: number }
  | { type: 'up' }
  | { type: 'bounds' }
  | { type: 'respawn' }
  | { type: 'finish' };

export interface AirState {
  t: number;
  axis: Axis;
  locked: boolean;
  late: boolean;
  dir: number;
  spin: number; spinRate: number;
  flip: number; flipRate: number;
  ax: V3;
  up: V3;
  yaw0: number;
  sw: boolean;
  kind: FeatureType;
  feature: string;
  fromRail: boolean;
  peak: number;
  apexY: number;
  grabT: [number, number, number];
  grabBest: [number, number, number];
  grab: number;
  tilt: number;
  help: number;
  helpSpin: number; helpFlip: number;
  takeoffD: number;
  pipeSide: number;
  landT: number; landX: number; landY: number; landZ: number; landN: V3;
}

export interface RailState {
  index: number; id: string;
  s: number; speed: number;
  t: number;
  turn: number; turnTo: number; start: number; quarters: number;
  balance: number; balV: number;
  hold: number; dir: number;
  sw: boolean;
  off: V3;
}

export interface SimState {
  tick: number;
  rand: number;
  mode: Mode;
  modeT: number;
  p: V3; v: V3;
  /** Where the skis point, in the plane of n. */
  f: V3;
  n: V3;
  edge: number;
  slip: number;
  load: number;
  loose: number;
  snow: SnowType;
  tuck: number;
  braking: boolean;
  held: boolean;
  /** Kicker, ramp or roof underfoot: its index in the course, and its id. */
  form: number;
  feature: string;
  onLip: boolean;
  inPipe: boolean;
  butter: number; butterT: number; butterYaw: number;
  /** Tick at which each input was last down, and since when it has been held. */
  last: { l: number; r: number; w: number; s: number; al: number; ar: number };
  since: { w: number; s: number };
  prevBtn: number;
  air: AirState;
  rail: RailState;
  railCool: number;
  crashV: V3;
  wobble: number;
  safe: { p: V3; f: V3 };
  safeT: number;
  bestD: number;
  line: Link[];
  judge: JudgeState;
  crossing: boolean;
  finished: boolean;
  finishT: number;
  stats: { airtime: number; topSpeed: number; distance: number; crashes: number; bestAir: number; moving: number };
  events: SimEvent[];
}
