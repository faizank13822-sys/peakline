import { describe, expect, test } from 'vitest';
import { SIM_VERSION } from '../src/config';
import { lastLight } from '../src/parks/last-light';
import { PARKS } from '../src/parks/index';
import { ghostAt, GW, Player, Recorder, type ReplayData } from '../src/replay/replay';
import { dailyFor, today } from '../src/save/daily';
import { defaults, merge, parse, SAVE_VERSION, Store } from '../src/save/save';
import { clashes, DEFAULT_KEYS } from '../src/input/input';
import { DEFAULT_OUTFIT, lookOf } from '../src/rider/wardrobe';
import { createState, step } from '../src/sim/sim';
import { BTN, type InputFrame } from '../src/sim/types';
import { world } from './helpers';

function record(): { data: ReplayData; end: string } {
  const w = world(lastLight), s = createState(w), rec = new Recorder(s); let r = 77, inp: InputFrame = { steer: 0, btn: BTN.pop };
  while (!s.finished && rec.ticks < 120 * 200) {
    if (rec.ticks > 0 && rec.ticks % 40 === 0) { r = (Math.imul(r, 1103515245) + 12345) >>> 0; const flying = s.mode === 'air' || s.onLip; inp = { steer: flying ? ((r >>> 8) % 255) - 127 : 0, btn: flying ? (r >>> 16) & 0x7f & ~BTN.pop : 0 }; }
    rec.before(inp); step(w, s, inp); rec.after(s);
  }
  return { end: JSON.stringify(s), data: { id: 'x', v: SIM_VERSION, park: 'last-light', mode: 'free', date: 0, opt: w.opt, outfit: DEFAULT_OUTFIT, ticks: rec.ticks, score: s.judge.score, medal: 0, bestTrick: '', inputs: rec.inputs, checks: rec.checks, snaps: rec.snaps, ghost: rec.ghost() } };
}

describe('replays', () => {
  const { data, end } = record();
  test('playing the inputs back gives the same run', () => {
    const p = new Player(structuredClone(data), world(lastLight)); while (!p.done) p.step();
    expect(JSON.stringify(p.state)).toBe(end); expect(p.drift).toBe(false); expect(p.stale).toBe(false);
  });
  test('scrubbing anywhere matches riding there', () => {
    const a = new Player(data, world(lastLight)), b = new Player(data, world(lastLight));
    for (let i = 0; i < 3000; i++) a.step();
    b.seek(data.ticks); b.seek(3000);
    expect(JSON.stringify(b.state)).toBe(JSON.stringify(a.state));
    while (!b.done) b.step(); expect(JSON.stringify(b.state)).toBe(end);
  });
  test('a replay that no longer matches says so', () => {
    const bad = structuredClone(data); for (let i = 1; i < bad.inputs.length; i += 3) bad.inputs[i] = -bad.inputs[i];
    const p = new Player(bad, world(lastLight)); while (!p.done) p.step(); expect(p.drift).toBe(true);
    expect(new Player({ ...data, v: SIM_VERSION - 1 }, world(lastLight)).stale).toBe(true);
  });
  test('inputs are stored only when they change', () => expect(data.inputs.length / 3).toBeLessThan(data.ticks / 30));
  test('ghosts read back as positions', () => {
    const out = new Float32Array(GW); expect(ghostAt(data.ghost, 0, out)).toBe(true); expect(out[2]).toBeCloseTo(0, 0);
    ghostAt(data.ghost, data.ticks - 7, out); expect(-out[2]).toBeGreaterThan(800); expect(Math.hypot(out[3], out[4], out[5], out[6])).toBeGreaterThan(0.95);
  });
});

describe('saves', () => {
  const fake = (o: Partial<Storage> = {}): Storage => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0, ...o } as Storage; };
  test('round trip through export and import', () => {
    const a = new Store(fake()); a.data.bests['last-light:ski'] = { score: 41000, help: 'normal', date: '2026-12-28' }; a.data.medals['last-light'] = 2; a.data.goals.push('last-light:cork720'); a.write();
    const b = new Store(fake()); b.import(a.export()); expect(b.data).toEqual(a.data); expect(b.earned()).toBe(3);
  });
  test('blocked or full storage never crashes the game', () => {
    const blocked = new Store(null); blocked.data.runs = 3; blocked.write(); expect(blocked.problem).not.toBe('');
    const full = new Store(fake({ setItem: () => { throw new DOMException('full', 'QuotaExceededError'); } })); full.write(); expect(full.problem).toContain('full');
  });
  test('damaged and foreign files are refused or repaired', () => {
    expect(new Store(fake({ getItem: () => '{oops' })).problem).not.toBe('');
    expect(() => parse('{"hello":1}')).toThrow(); expect(() => parse(JSON.stringify({ v: SAVE_VERSION + 1 }))).toThrow();
    const d = parse(JSON.stringify({ v: 1, settings: { master: 'loud', fov: 1.1 }, runs: null })); expect(d.settings.master).toBe(defaults().settings.master); expect(d.settings.fov).toBe(1.1); expect(d.runs).toBe(0); expect(d.outfits).toHaveLength(3);
    expect(merge({ a: 1 }, { a: NaN, b: 2 })).toEqual({ a: 1 });
  });
  test('unknown choices and wild numbers are swapped for safe ones', () => {
    const d = parse(JSON.stringify({ v: 1, settings: { help: 'expert', quality: 'ultra', camera: 'drone', scale: 40, fov: -3 }, discipline: 'sled', grabs: { ski: ['Nope', 'Mute'], board: 'none' } }));
    expect([d.settings.help, d.settings.quality, d.settings.camera, d.settings.scale, d.settings.fov, d.discipline]).toEqual(['normal', 'auto', 'chase', 1, 0.8, 'ski']);
    expect(d.grabs.ski).toEqual(['Safety', 'Mute', 'Japan']); expect(d.grabs.board).toEqual(['Indy', 'Method', 'Melon']);
  });
  test('remapping spots two actions on one key', () => {
    expect(clashes(DEFAULT_KEYS).size).toBe(0); const k = structuredClone(DEFAULT_KEYS); k.butter = ['KeyA']; expect([...clashes(k).values()][0]).toEqual(['left', 'butter']);
  });
  test('every outfit resolves', () => expect(lookOf({ ...DEFAULT_OUTFIT, jacket: 'gone' }).jacketA).toMatch(/^#/));
});

test('the daily run is the same all day and changes with the date', () => {
  const a = dailyFor('2026-12-28', PARKS), b = dailyFor('2026-12-28', PARKS); expect([a.park.id, a.featured, a.seed]).toEqual([b.park.id, b.featured, b.seed]);
  const many = Array.from({ length: 60 }, (_, i) => dailyFor(`2027-0${1 + Math.floor(i / 28)}-${String(i % 28 + 1).padStart(2, '0')}`, PARKS)); expect(new Set(many.map((d) => d.park.id)).size).toBe(6); expect(new Set(many.map((d) => d.featured.label)).size).toBeGreaterThan(6);
  expect(today(new Date(2027, 0, 5))).toBe('2027-01-05');
});
