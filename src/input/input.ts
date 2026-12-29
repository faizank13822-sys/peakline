/** Keyboard, gamepad and touch, boiled down to one small record per simulation tick. */
import { BTN, type InputFrame } from '../sim/types';

export const ACTIONS = [
  ['left', 'Carve or spin left'], ['right', 'Carve or spin right'], ['tuck', 'Tuck, pole, frontflip'], ['brake', 'Brake, backflip'],
  ['flipL', 'Sideflip left'], ['flipR', 'Sideflip right'], ['slow', 'Slow motion in the air'], ['pop', 'Load and pop, hop off rails'],
  ['grab1', 'Grab one'], ['grab2', 'Grab two'], ['grab3', 'Grab three'], ['butter', 'Butter'], ['hike', 'Hike uphill'],
  ['skip', 'Skip the gondola'], ['camera', 'Change camera'], ['restart', 'Restart'], ['pause', 'Pause'],
] as const;
export type Action = (typeof ACTIONS)[number][0];
export type Keys = Record<Action, string[]>;
export const DEFAULT_KEYS: Keys = {
  left: ['KeyA'], right: ['KeyD'], tuck: ['KeyW'], brake: ['KeyS'], flipL: ['ArrowLeft'], flipR: ['ArrowRight'], slow: ['ArrowDown'], pop: ['Space'],
  grab1: ['KeyQ'], grab2: ['KeyE'], grab3: ['KeyC'], butter: ['KeyB'], hike: ['KeyH'], skip: ['KeyF'], camera: ['KeyV'], restart: ['KeyR'], pause: ['Escape', 'KeyP'],
};
/** Actions that make sense only in the air may share a key with ones that do not. Everything else clashes. */
export function clashes(k: Keys): Map<string, Action[]> {
  const by = new Map<string, Action[]>();
  for (const [a] of ACTIONS) for (const c of k[a]) by.set(c, [...(by.get(c) ?? []), a]);
  for (const [c, list] of by) if (list.length < 2) by.delete(c);
  return by;
}
const NAMES: Record<string, string> = { Space: 'Space', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc', Enter: 'Enter', Tab: 'Tab', Backspace: 'Bksp', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\' };
export const keyName = (c: string) => NAMES[c] ?? c.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');

export type Device = 'keyboard' | 'gamepad' | 'touch';
const PAD: Record<Action, string> = {
  left: 'L-stick', right: 'L-stick', tuck: 'RT', brake: 'LT', flipL: 'R-stick', flipR: 'R-stick', slow: 'RB', pop: 'A', grab1: 'X', grab2: 'Y', grab3: 'B',
  butter: 'LB', hike: 'D-up', skip: 'A', camera: 'D-right', restart: 'View', pause: 'Menu',
};
const TOUCH: Partial<Record<Action, string>> = { left: 'Stick', right: 'Stick', tuck: 'Stick up', brake: 'Stick down', pop: 'Pop', grab1: 'Grab', grab2: 'Grab', grab3: 'Grab', flipL: 'Flip', flipR: 'Flip' };

/** What the touch overlay writes into. */
export const touch = { x: 0, y: 0, active: false, btn: 0, slow: false };

type Press = 'skip' | 'camera' | 'restart' | 'pause' | 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'tabL' | 'tabR';

export class Input {
  keys: Keys = structuredClone(DEFAULT_KEYS);
  device: Device = 'keyboard';
  readonly frame: InputFrame = { steer: 0, btn: 0 };
  slow = false;
  /** Riding input is ignored while menus are open. */
  live = false;
  private down = new Set<string>();
  private padWas: boolean[] = []; private padHeld = new Map<string, number>();
  private listeners: ((p: Press) => void)[] = [];
  /** When set, the next key goes here instead (used for remapping). */
  capture: ((code: string) => void) | null = null;
  onBlur: (() => void) | null = null; onAny: (() => void) | null = null; onDevice: (() => void) | null = null;
  /** Inputs fed in by the test handle. */
  scripted: InputFrame | null = null;

  constructor() {
    addEventListener('keydown', (e) => this.key(e, true)); addEventListener('keyup', (e) => this.key(e, false));
    addEventListener('blur', () => { this.release(); this.onBlur?.(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.release(); this.onBlur?.(); } });
    addEventListener('pointerdown', (e) => { this.onAny?.(); if (e.pointerType === 'touch') this.setDevice('touch'); });
  }
  on(f: (p: Press) => void): void { this.listeners.push(f); }
  private fire(p: Press): void { for (const f of this.listeners) f(p); }
  private setDevice(d: Device): void { if (d !== this.device) { this.device = d; this.onDevice?.(); } }
  release(): void { this.down.clear(); touch.x = touch.y = 0; touch.btn = 0; touch.slow = false; }
  private is(a: Action): boolean { for (const c of this.keys[a]) if (this.down.has(c)) return true; return false; }

  private key(e: KeyboardEvent, on: boolean): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target as HTMLElement | null, typing = !!el && (el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'text');
    if (typing) return;
    if (on) this.onAny?.();
    if (this.capture && on) { e.preventDefault(); const f = this.capture; this.capture = null; f(e.code); return; }
    // Arrows and Space must never scroll the page.
    if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
    if (on && e.repeat) { if (!this.live) this.menuKey(e.code, true); return; }
    this.setDevice('keyboard');
    if (on) this.down.add(e.code); else { this.down.delete(e.code); return; }
    // Decide once whether this press belongs to the ride or to a menu, so one key never does both.
    const riding = this.live;
    for (const a of ['skip', 'camera', 'restart', 'pause'] as const) if (this.keys[a].includes(e.code) && (riding || e.code !== 'Escape')) this.fire(a);
    if (!riding) this.menuKey(e.code, false);
  }
  private menuKey(c: string, repeat: boolean): void {
    const m: Record<string, Press> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };
    if (m[c]) this.fire(m[c]);
    else if (!repeat && (c === 'Enter' || c === 'Space')) this.fire('ok');
    else if (!repeat && (c === 'Escape' || c === 'Backspace')) this.fire('back');
    else if (!repeat && c === 'KeyQ') this.fire('tabL'); else if (!repeat && c === 'KeyE') this.fire('tabR');
  }

  private pad(): Gamepad | null { const l = navigator.getGamepads?.() ?? []; for (const g of l) if (g && g.connected && g.mapping === 'standard') return g; return null; }
  private padSteer = 0; private padBtn = 0; private padSlow = false;
  /** Read the gamepad once per drawn frame. */
  poll(dt: number): void {
    const g = this.pad(); this.padSteer = 0; this.padBtn = 0; this.padSlow = false;
    if (!g) return;
    const b = (i: number) => g.buttons[i]?.pressed ?? false, val = (i: number) => g.buttons[i]?.value ?? 0, dead = (x: number) => (Math.abs(x) < 0.14 ? 0 : (x - Math.sign(x) * 0.14) / 0.86), x = dead(g.axes[0] ?? 0), y = dead(g.axes[1] ?? 0), rx = dead(g.axes[2] ?? 0), ry = dead(g.axes[3] ?? 0);
    const now = g.buttons.map((q) => q.pressed);
    if (now.some(Boolean) || Math.abs(x) + Math.abs(y) + Math.abs(rx) + Math.abs(ry) > 0.3) { this.setDevice('gamepad'); if (now.some((q, i) => q && !this.padWas[i])) this.onAny?.(); }
    const hit = (i: number) => now[i] && !this.padWas[i];
    if (this.live) { if (hit(15)) this.fire('camera'); if (hit(8)) this.fire('restart'); if (hit(9)) this.fire('pause'); if (hit(0)) this.fire('skip'); }
    else {
      if (hit(0)) this.fire('ok'); if (hit(1)) this.fire('back'); if (hit(9)) this.fire('pause'); if (hit(4)) this.fire('tabL'); if (hit(5)) this.fire('tabR'); if (hit(0)) this.fire('skip');
      for (const [n, on] of [['up', b(12) || y < -0.55], ['down', b(13) || y > 0.55], ['left', b(14) || x < -0.55], ['right', b(15) || x > 0.55]] as [Press, boolean][]) {
        const t = this.padHeld.get(n) ?? 0; if (!on) { this.padHeld.set(n, 0); continue; }
        if (t === 0 || t > 0.42) { this.fire(n); this.padHeld.set(n, t === 0 ? 0.01 : 0.3); } else this.padHeld.set(n, t + dt);
      }
    }
    this.padWas = now;
    this.padSteer = Math.sign(x) * Math.pow(Math.abs(x), 1.35);
    this.padBtn = (b(0) ? BTN.pop : 0) | (val(7) > 0.35 || ry < -0.6 ? BTN.tuck : 0) | (val(6) > 0.35 || ry > 0.6 ? BTN.brake : 0) | (rx < -0.6 ? BTN.flipL : 0) | (rx > 0.6 ? BTN.flipR : 0)
      | (b(2) ? BTN.grab1 : 0) | (b(3) ? BTN.grab2 : 0) | (b(1) ? BTN.grab3 : 0) | (b(4) ? BTN.butter : 0) | (b(12) ? BTN.hike : 0);
    this.padSlow = b(5);
  }
  /** One tick of riding input. The same object is reused every time. */
  sample(): InputFrame {
    const f = this.frame;
    if (this.scripted) { f.steer = this.scripted.steer; f.btn = this.scripted.btn; return f; }
    if (!this.live) { f.steer = 0; f.btn = 0; this.slow = false; return f; }
    let s = (this.is('right') ? 1 : 0) - (this.is('left') ? 1 : 0) + this.padSteer + touch.x; s = Math.max(-1, Math.min(1, s));
    f.steer = Math.round(s * 127);
    f.btn = this.padBtn | touch.btn | (this.is('tuck') ? BTN.tuck : 0) | (this.is('brake') ? BTN.brake : 0) | (this.is('flipL') ? BTN.flipL : 0) | (this.is('flipR') ? BTN.flipR : 0) | (this.is('pop') ? BTN.pop : 0)
      | (this.is('grab1') ? BTN.grab1 : 0) | (this.is('grab2') ? BTN.grab2 : 0) | (this.is('grab3') ? BTN.grab3 : 0) | (this.is('butter') ? BTN.butter : 0) | (this.is('hike') ? BTN.hike : 0);
    this.slow = this.is('slow') || this.padSlow || touch.slow;
    return f;
  }
  /** Prompt text for whichever device was used last. */
  label(a: Action): string { return this.device === 'gamepad' ? PAD[a] : this.device === 'touch' ? TOUCH[a] ?? keyName(this.keys[a][0] ?? '') : keyName(this.keys[a][0] ?? '?'); }
}
