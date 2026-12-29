/** Settings, bests, medals and outfits in localStorage. Survives blocked, full or damaged storage. */
import type { CamMode } from '../camera/camera';
import type { Quality } from '../config';
import { DEFAULT_KEYS, type Keys } from '../input/input';
import { BOARD_GRAB_NAMES, SKI_GRAB_NAMES } from '../rider/poses';
import { DEFAULT_OUTFIT, type Outfit } from '../rider/wardrobe';
import type { Discipline, Help } from '../sim/types';

export const SAVE_VERSION = 1;
export interface Settings {
  quality: Quality | 'auto'; scale: number;
  master: number; effects: number; ambience: number; music: number;
  help: Help; camera: CamMode; shake: number; fov: number; motion: number; reduced: boolean;
  hud: boolean; hudScale: number; safeColors: boolean; ghost: boolean; speedUnit: 'kmh' | 'mph';
  keys: Keys;
}
export interface Best { score: number; help: Help; date: string }
export interface SaveData {
  v: number; settings: Settings;
  discipline: Discipline; goofy: boolean;
  bests: Record<string, Best>;
  medals: Record<string, number>;
  contest: Record<string, number>;
  goals: string[];
  daily: { date: string; best: number; done: boolean; days: number };
  school: string[];
  outfit: Outfit; outfits: (Outfit | null)[];
  grabs: { ski: [string, string, string]; board: [string, string, string] };
  park: string; runs: number;
}
export const defaults = (): SaveData => ({
  v: SAVE_VERSION,
  settings: {
    quality: 'auto', scale: 1, master: 0.8, effects: 1, ambience: 0.8, music: 0.6, help: 'normal', camera: 'chase', shake: 1, fov: 1, motion: 1,
    reduced: typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches,
    hud: true, hudScale: 1, safeColors: false, ghost: false, speedUnit: 'kmh', keys: structuredClone(DEFAULT_KEYS),
  },
  discipline: 'ski', goofy: false, bests: {}, medals: {}, contest: {}, goals: [], daily: { date: '', best: 0, done: false, days: 0 }, school: [],
  outfit: { ...DEFAULT_OUTFIT }, outfits: [null, null, null], grabs: { ski: ['Safety', 'Mute', 'Japan'], board: ['Indy', 'Method', 'Melon'] }, park: 'last-light', runs: 0,
});

/** Keep anything valid from an older or hand-edited file, and fill the rest with defaults. */
export function merge<T>(base: T, from: unknown): T {
  if (from === null || from === undefined) return base;
  if (Array.isArray(base)) return (Array.isArray(from) ? from : base) as T;
  if (typeof base === 'object' && base !== null) {
    if (typeof from !== 'object' || Array.isArray(from)) return base;
    const out = { ...base } as Record<string, unknown>, src = from as Record<string, unknown>, open = Object.keys(base).length === 0;
    for (const k of Object.keys(src)) { if (k === '__proto__') continue; if (k in out) out[k] = merge(out[k], src[k]); else if (open) out[k] = src[k]; }
    return out as T;
  }
  return typeof from === typeof base ? (typeof from === 'number' && !Number.isFinite(from) ? base : (from as T)) : base;
}
export function parse(text: string): SaveData {
  const j = JSON.parse(text) as { v?: unknown };
  if (typeof j !== 'object' || j === null || typeof j.v !== 'number') throw new Error('This is not a PEAKLINE save file.');
  if (j.v > SAVE_VERSION) throw new Error('This save comes from a newer version of the game.');
  const d = merge(defaults(), j); d.v = SAVE_VERSION;
  const base = defaults(), t = d.settings, b = base.settings, pick = <T,>(v: T, ok: readonly T[], or: T): T => (ok.includes(v) ? v : or), span = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  t.quality = pick(t.quality, ['auto', 'low', 'medium', 'high'], b.quality); t.help = pick(t.help, ['off', 'normal', 'high'], b.help); t.camera = pick(t.camera, ['chase', 'close', 'first', 'trick'], b.camera); t.speedUnit = pick(t.speedUnit, ['kmh', 'mph'], b.speedUnit);
  for (const k of ['master', 'effects', 'ambience', 'music'] as const) t[k] = span(t[k], 0, 1);
  t.scale = span(t.scale, 0.5, 1); t.shake = span(t.shake, 0, 1.5); t.motion = span(t.motion, 0, 1.5); t.fov = span(t.fov, 0.8, 1.3); t.hudScale = span(t.hudScale, 0.7, 1.5);
  d.discipline = pick(d.discipline, ['ski', 'board'], 'ski');
  d.grabs.ski = base.grabs.ski.map((g, i) => pick(d.grabs.ski[i], SKI_GRAB_NAMES, g)) as [string, string, string]; d.grabs.board = base.grabs.board.map((g, i) => pick(d.grabs.board[i], BOARD_GRAB_NAMES, g)) as [string, string, string];
  while (d.outfits.length < 3) d.outfits.push(null);
  return d;
}

const KEY = 'peakline.save';
export class Store {
  data: SaveData = defaults();
  /** Set when the browser will not let us save. */
  problem = '';
  constructor(private box: Storage | null = Store.storage()) {
    if (!box) { this.problem = 'This browser is blocking saved data, so progress will be lost when you close the page.'; return; }
    try { const t = box.getItem(KEY); if (t) this.data = parse(t); } catch { try { const t = box.getItem(KEY); if (t) box.setItem(`${KEY}.damaged`, t); } catch { /* nothing more to do */ } this.problem = 'Your saved data could not be read, so the game started fresh. The old file was kept.'; }
  }
  private static storage(): Storage | null { try { const s = window.localStorage; s.setItem('peakline.test', '1'); s.removeItem('peakline.test'); return s; } catch { return null; } }
  write(): void { if (!this.box) return; try { this.box.setItem(KEY, JSON.stringify(this.data)); if (this.problem.startsWith('Storage')) this.problem = ''; } catch { this.problem = 'Storage is full, so the latest progress was not saved. Export a save file from Settings to keep it.'; } }
  export(): string { return JSON.stringify(this.data, null, 1); }
  import(text: string): void { this.data = parse(text); this.write(); }
  /** Medals plus goals. Everything in the locker unlocks from this number. */
  earned(): number { return Object.values(this.data.medals).reduce((a, b) => a + b, 0) + this.data.goals.length; }
}
