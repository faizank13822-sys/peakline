/**
 * The judge. Pure functions: same links in, same points out.
 * Five things count: difficulty, amplitude, execution, variety and flow.
 */
import type { Axis, Discipline, FeatureType, Outcome } from '../sim/types';
import { readAir, readRail, type Reading } from './names';

export interface Grab { id: string; hold: number }
export interface AirLink {
  kind: 'air';
  feature: FeatureType;
  id: string;
  /** Signed degrees, left positive, as the body turned. */
  spin: number;
  flip: number;
  axis: Axis;
  sw: boolean;
  onRail: boolean; offRail: boolean;
  air: number; peak: number;
  grabs: Grab[];
  d: number;
}
export interface RailLink { kind: 'rail'; id: string; seconds: number; quarters: number; sideways: boolean; sw: boolean; d: number }
export type Link = AirLink | RailLink;

export interface Featured { label: string; family: string; spin: number; inversions: number; sw: boolean }

export interface TrickRecord {
  name: string; key: string; family: string; points: number; outcome: Outcome;
  spin: number; inversions: number; sw: boolean; dir: number; air: number; peak: number;
  grabs: string[]; grabHold: number; feature: FeatureType; id: string; line: number;
  difficulty: number; amplitude: number; quarters: number; seconds: number; onRail: boolean; offRail: boolean;
}
export interface LineRecord { points: number; links: number; outcome: Outcome; names: string[] }

export interface JudgeState {
  score: number;
  style: number;
  memory: string[];
  hits: Record<string, number>;
  spots: { type: string; d: number }[];
  butters: number;
  tricks: TrickRecord[];
  lines: LineRecord[];
  crashes: number;
  featuredDone: boolean;
}
export interface RunSummary extends JudgeState {
  topSpeed: number; bestAir: number; airtime: number; distance: number; finished: boolean; moving: number;
}

export const newJudge = (): JudgeState => ({
  score: 0, style: 0, memory: [], hits: {}, spots: [], butters: 0, tricks: [], lines: [], crashes: 0, featuredDone: false,
});

export const REPEAT = [1, 0.65, 0.4, 0.25];
export const HITS = [1, 0.5, 0.25, 0];
export const LINE = [0, 1, 1.3, 1.6, 1.9, 2.2];
export const BUTTER_PAY = [1, 0.7, 0.45, 0.25];
export const GRAB_MIN = 0.3;
export const SPOT_GAP = 15;

export const lineMult = (links: number) => LINE[Math.min(links, 5)];
export const countedGrabs = (grabs: Grab[]) => grabs.filter((g) => g.hold >= GRAB_MIN - 1e-6);
export const grabHold = (s: number) => 1 + 0.3 * Math.min(1, Math.max(0, (s - 0.3) / 0.9));

export interface AirValue { difficulty: number; amplitude: number; total: number }
export function airValue(o: {
  spin: number; flips: number; inversions: number; sw: boolean; grabs: Grab[]; air: number; peak: number; style: number;
}): AirValue {
  const t = Math.max(o.spin / 360, o.flips);
  const rotation = 1200 * t * t + 600 * t;
  const difficulty = rotation * (1 + 0.2 * Math.min(3, o.inversions)) * (o.sw ? 1.2 : 1);
  const grabs = countedGrabs(o.grabs);
  const hold = grabs.length ? grabHold(Math.max(...grabs.map((g) => g.hold))) : 1;
  const count = [1, 1, 1.2, 1.3][Math.min(3, grabs.length)];
  const amplitude = (400 * o.air + 150 * o.peak) * (1 + o.style / 100);
  return { difficulty, amplitude, total: difficulty * hold * count + 500 * grabs.length + amplitude };
}
export const railValue = (seconds: number, quarters: number) => 900 * seconds + 500 * quarters;

/** Exact banking rule. Rounds once, here. */
export function bank(line: number, outcome: Outcome, q = 0): number {
  if (outcome === 'crash' || line <= 0) return 0;
  return Math.round(outcome === 'clean' ? line * 1.15 + 500 : line * (0.85 - 0.4 * q));
}

/** Tiny hops, straight steps onto rails, and re-hits of the same patch of snow do not score. */
export function eligible(l: Link, r: Reading, spots: JudgeState['spots']): boolean {
  if (l.kind === 'rail') return l.seconds >= 0.15;
  if (l.onRail || l.offRail) return r.spin >= 90 || r.inversions > 0 || (l.air >= 0.9 && l.peak >= 1);
  if (l.feature === 'snow' && (l.air < 0.9 || l.peak < 1)) return false;
  if (l.feature === 'pipe' && l.air < 0.5) return false;
  if (l.feature === 'snow' || l.feature === 'pipe') return !spots.some((s) => s.type === l.feature && Math.abs(s.d - l.d) < SPOT_GAP);
  return l.air >= 0.5 || r.spin >= 180 || r.inversions > 0;
}

export interface ScoredLink { link: Link; reading: Reading; value: number; base: number; difficulty: number; amplitude: number; repeat: number; seen: number; hit: number; hitNo: number; doubled: boolean }
export interface LineScore { links: ScoredLink[]; sum: number; mult: number; total: number; memory: string[] }

/** Score a line against the run so far without changing the run. */
export function scoreLine(run: JudgeState, links: Link[], who: { discipline: Discipline; goofy: boolean; featured?: Featured }): LineScore {
  const memory = run.memory.slice();
  const spots = run.spots.slice();
  const out: ScoredLink[] = [];
  let sum = 0, doubled = run.featuredDone;
  for (const link of links) {
    const reading = link.kind === 'air' ? readAir(link, who.discipline, who.goofy) : readRail(link);
    if (!eligible(link, reading, spots)) continue;
    const seen = memory.reduce((n, k) => n + (k === reading.key ? 1 : 0), 0);
    const repeat = REPEAT[Math.min(3, seen)];
    const hitNo = link.id ? run.hits[link.id] ?? 0 : 0;
    const hit = HITS[Math.min(3, hitNo)];
    let value = 0, difficulty = 0, amplitude = 0, base = 0;
    if (link.kind === 'air') {
      const v = airValue({ spin: reading.spin, flips: reading.inversions, inversions: reading.inversions, sw: link.sw, grabs: link.grabs, air: link.air, peak: link.peak, style: run.style });
      base = v.total; difficulty = v.difficulty; amplitude = v.amplitude;
      if (link.feature === 'snow' || link.feature === 'pipe') spots.push({ type: link.feature, d: link.d });
    } else base = railValue(link.seconds, link.quarters);
    value = base * repeat * hit;
    const f = who.featured;
    const isFeatured = !doubled && !!f && reading.family === f.family && reading.spin >= f.spin && reading.inversions >= f.inversions && (!f.sw || (link.kind === 'air' && link.sw));
    if (isFeatured) { value *= 2; doubled = true; }
    sum += value;
    out.push({ link, reading, value, base, difficulty, amplitude, repeat, seen, hit, hitNo, doubled: isFeatured });
    memory.push(reading.key);
    if (memory.length > 3) memory.shift();
  }
  const mult = lineMult(out.length);
  return { links: out, sum, mult, total: sum * mult, memory };
}

export interface BankResult { points: number; score: LineScore; newTrick: boolean; scored: boolean; doubled: boolean }

/** Settle a line: update the score, style, memory and hit counts. */
export function settle(run: JudgeState, links: Link[], outcome: Outcome, q: number, who: Parameters<typeof scoreLine>[2]): BankResult {
  const s = scoreLine(run, links, who);
  const scored = s.links.length > 0;
  if (outcome === 'crash') {
    run.crashes++;
    run.style = Math.floor(run.style / 2);
    if (scored) run.lines.push({ points: 0, links: s.links.length, outcome, names: s.links.map((l) => l.reading.name) });
    return { points: 0, score: s, newTrick: false, scored, doubled: false };
  }
  if (!scored) return { points: 0, score: s, newTrick: false, scored, doubled: false };
  // The Daily Run only doubles a clean landing.
  const doubled = s.links.some((l) => l.doubled) && outcome === 'clean';
  let total = s.total;
  if (!doubled) total = s.links.reduce((n, l) => n + (l.doubled ? l.value / 2 : l.value), 0) * s.mult;
  const points = bank(total, outcome, q);
  const newTrick = s.links.some((l) => l.seen === 0 && l.hit > 0);
  run.score += points;
  run.style = Math.max(0, Math.min(100, run.style + (newTrick ? (outcome === 'clean' ? 25 : 12) : -15)));
  run.memory = s.memory;
  for (const id of new Set(s.links.filter((l) => l.value > 0 && l.link.id).map((l) => l.link.id))) run.hits[id] = (run.hits[id] ?? 0) + 1;
  for (const l of s.links) {
    if (l.link.kind === 'air' && (l.link.feature === 'snow' || l.link.feature === 'pipe')) run.spots.push({ type: l.link.feature, d: l.link.d });
    const share = s.sum > 0 ? points * (l.value / s.sum) : 0;
    const a = l.link.kind === 'air' ? l.link : null, r = l.link.kind === 'rail' ? l.link : null;
    run.tricks.push({
      name: l.reading.name, key: l.reading.key, family: l.reading.family, points: Math.round(share), outcome,
      spin: l.reading.spin, inversions: l.reading.inversions, sw: l.link.sw, dir: l.reading.dir, air: a?.air ?? 0, peak: a?.peak ?? 0,
      grabs: a ? countedGrabs(a.grabs).map((g) => g.id) : [], grabHold: a ? Math.max(0, ...a.grabs.map((g) => g.hold)) : 0,
      feature: a ? a.feature : 'rail', id: l.link.id, line: run.lines.length, difficulty: l.difficulty, amplitude: l.amplitude,
      quarters: r?.quarters ?? 0, seconds: r?.seconds ?? 0, onRail: a?.onRail ?? false, offRail: a?.offRail ?? false,
    });
  }
  if (doubled) run.featuredDone = true;
  run.lines.push({ points, links: s.links.length, outcome, names: s.links.map((l) => l.reading.name) });
  return { points, score: s, newTrick, scored, doubled };
}

/** Flat points for a butter. The first four in a run pay less each time. */
export function butterPoints(run: JudgeState, turned: number): { name: string; points: number } {
  const base = turned >= 330 ? 700 : turned >= 155 ? 350 : 150;
  const name = turned >= 330 ? 'BUTTER 360' : turned >= 155 ? 'BUTTER 180' : 'PRESS';
  const points = Math.round(base * (BUTTER_PAY[run.butters] ?? 0));
  run.butters++;
  run.score += points;
  return { name, points };
}

export interface Breakdown { difficulty: number; amplitude: number; execution: number; variety: number; flow: number }
/** The five-part scorecard, each out of 20. Shown to the player; medals use the points. */
export function breakdown(run: RunSummary): Breakdown {
  const airs = run.tricks.filter((t) => t.air > 0 && !t.onRail && !t.offRail);
  const top = (list: number[], n: number) => list.sort((a, b) => b - a).slice(0, n).reduce((a, b) => a + b, 0) / n;
  const curve = (x: number, full: number) => Math.round(200 * Math.min(1, Math.pow(Math.max(0, x) / full, 0.6))) / 10;
  const landed = run.lines.filter((l) => l.outcome === 'clean').length, sketchy = run.lines.filter((l) => l.outcome === 'sketchy').length;
  const tries = landed + sketchy + run.crashes;
  const links = run.lines.filter((l) => l.outcome !== 'crash');
  const avgLinks = links.length ? links.reduce((n, l) => n + l.links, 0) / links.length : 0;
  return {
    difficulty: curve(top(run.tricks.map((t) => t.difficulty), 3), 16000),
    amplitude: curve(top(airs.map((t) => t.amplitude), 3), 3400),
    execution: tries ? Math.round(200 * (landed + 0.5 * sketchy) / tries) / 10 : 0,
    variety: curve(new Set(run.tricks.map((t) => t.key)).size, 9),
    flow: links.length ? Math.round(200 * Math.min(1, 0.25 * Math.min(1, links.length / 5) + 0.35 * Math.min(1, run.moving) + 0.4 * Math.min(1, (avgLinks - 0.6) / 1.4))) / 10 : 0,
  };
}
