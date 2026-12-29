/** What the player sees while riding. Small, at the edges, and only written to when something changes. */
import type { Course, Form } from '../sim/surface';
import type { SimState } from '../sim/types';
import { fmt, h } from './dom';

export interface Tag { word: string; cls: string; points: string; notes: string }
export class Hud {
  readonly el: HTMLElement;
  private score = h('div', { class: 'hud-score num' }, '0'); private sub = h('div', { class: 'hud-sub' });
  private styleBar = h('i'); private styleBox = h('div', { class: 'hud-style', title: 'Style' }, h('span', {}, 'Style'), h('b', {}, this.styleBar));
  private speed = h('div', { class: 'hud-speed num' }); private unit = h('span', { class: 'hud-unit' });
  private dot = h('i', { class: 'hud-dot' }); private ghostDot = h('i', { class: 'hud-dot ghost' }); private rail = h('div', { class: 'hud-course' });
  private name = h('div', { class: 'hud-name' }); private line = h('div', { class: 'hud-line num' }); private flash = h('div', { class: 'hud-flash' }); private note = h('div', { class: 'hud-note' });
  private gauge = h('div', { class: 'hud-gauge' }); private gName = h('span', { class: 'g-name' }); private gRange = h('span', { class: 'g-range num' }); private gNeedle = h('i', { class: 'g-needle' }); private gBand = h('i', { class: 'g-band' }); private gIdeal = h('i', { class: 'g-ideal' });
  private arc = h('div', { class: 'hud-arc', html: '<svg viewBox="-60 -62 120 40" aria-hidden="true"><path d="M-46 -30 A55 55 0 0 1 46 -30" /><path class="ok" d="M-17 -52.3 A55 55 0 0 1 17 -52.3" /><circle r="4" cx="0" cy="-55"/></svg>' }); private arcDot: SVGCircleElement;
  readonly hint = h('div', { class: 'hud-hint' }); readonly corner = h('div', { class: 'hud-corner' });
  private memo = new Map<string, string>(); private shown = 0; private flashT = 0; private form: Form | null = null;
  unitName: 'kmh' | 'mph' = 'kmh';
  constructor() {
    this.arcDot = this.arc.querySelector('circle')!;
    this.gauge.append(h('div', { class: 'g-head' }, this.gName, this.gRange), h('div', { class: 'g-bar' }, this.gBand, this.gIdeal, this.gNeedle));
    this.el = h('div', { class: 'hud', 'aria-hidden': 'true' },
      h('div', { class: 'hud-tl' }, this.score, this.sub, this.styleBox), h('div', { class: 'hud-tr' }, this.speed, this.unit), this.rail, this.gauge,
      h('div', { class: 'hud-low' }, this.arc, this.flash, this.name, this.note, this.line), this.hint, this.corner);
    this.rail.append(this.ghostDot, this.dot);
  }
  private text(e: HTMLElement, k: string, v: string): void { if (this.memo.get(k) !== v) { this.memo.set(k, v); e.textContent = v; } }
  private cls(e: HTMLElement, k: string, c: string, on: boolean): void { const v = on ? '1' : '0'; if (this.memo.get(k) !== v) { this.memo.set(k, v); e.classList.toggle(c, on); } }
  private css(e: HTMLElement, k: string, p: string, v: string): void { if (this.memo.get(k) !== v) { this.memo.set(k, v); e.style.setProperty(p, v); } }

  course(c: Course): void {
    this.rail.querySelectorAll('.tick').forEach((e) => e.remove());
    for (const f of c.forms) if (f.feature) this.rail.prepend(h('i', { class: `tick ${f.style === 'park' ? 'k' : 'n'}`, style: `top:${(f.d1 / c.finish * 100).toFixed(1)}%` }));
    const seen = new Set<string>(); for (const r of c.rails) if (!seen.has(r.id)) { seen.add(r.id); this.rail.prepend(h('i', { class: 'tick r', style: `top:${(-r.pts[0].z / c.finish * 100).toFixed(1)}%` })); }
    this.reset();
  }
  reset(): void { this.shown = 0; this.flashT = 0; this.flash.className = 'hud-flash'; this.flash.replaceChildren(); this.form = null; this.memo.clear(); this.text(this.name, 'name', ''); this.text(this.line, 'line', ''); this.text(this.note, 'note', ''); }
  tag(t: Tag): void {
    this.flash.className = `hud-flash on ${t.cls}`; this.flash.replaceChildren(h('b', {}, t.word), t.points ? h('span', { class: 'num' }, t.points) : ''); this.flashT = 1.15;
    this.text(this.note, 'note', t.notes);
  }
  frame(s: SimState, c: Course, dt: number, live: { name: string; line: string }, ghostD: number): void {
    const target = s.judge.score; this.shown += (target - this.shown) * Math.min(1, dt * 9); if (Math.abs(target - this.shown) < 1) this.shown = target;
    this.text(this.score, 'score', fmt(this.shown));
    this.css(this.styleBar, 'style', 'width', `${s.judge.style}%`); this.cls(this.styleBox, 'hot', 'hot', s.judge.style >= 75);
    const kmh = Math.hypot(s.v.x, s.v.y, s.v.z) * 3.6; this.text(this.speed, 'speed', String(Math.round(this.unitName === 'mph' ? kmh * 0.6214 : kmh))); this.text(this.unit, 'unit', this.unitName === 'mph' ? 'mph' : 'km/h');
    const d = -s.p.z, pct = (x: number) => `${Math.max(0, Math.min(100, x / c.finish * 100)).toFixed(1)}%`;
    this.css(this.dot, 'dot', 'top', pct(d)); this.css(this.ghostDot, 'gdot', 'top', pct(ghostD)); this.cls(this.ghostDot, 'gon', 'on', ghostD >= 0);
    this.flashT -= dt; if (this.flashT <= 0 && this.flash.classList.contains('on')) { this.flash.classList.remove('on'); this.text(this.note, 'note', ''); }
    this.text(this.name, 'name', this.flashT > 0.25 && s.mode !== 'air' && s.mode !== 'rail' ? '' : live.name); this.text(this.line, 'line', live.line);
    // Speed window for the next kicker.
    const near = s.mode === 'ground' || s.mode === 'rail' ? c.nextKicker(d, s.p.x - c.centre(d), 80) : null; this.cls(this.gauge, 'gauge', 'on', !!near);
    if (near && near !== this.form) { this.form = near; const w = near.window!, k = this.unitName === 'mph' ? 0.6214 : 1; this.text(this.gName, 'gn', near.name); this.text(this.gRange, 'gr', `${Math.round(w[0] * k)} to ${Math.round(w[2] * k)}`); const lo = w[0] - 16, span = w[2] + 16 - lo; this.css(this.gBand, 'gb1', 'left', `${(w[0] - lo) / span * 100}%`); this.css(this.gBand, 'gb2', 'width', `${(w[2] - w[0]) / span * 100}%`); this.css(this.gIdeal, 'gi', 'left', `${(w[1] - lo) / span * 100}%`); }
    if (near) { const w = near.window!, lo = w[0] - 16, span = w[2] + 16 - lo; this.css(this.gNeedle, 'gnl', 'left', `${Math.max(0, Math.min(100, (kmh - lo) / span * 100)).toFixed(1)}%`); this.cls(this.gauge, 'gok', 'ok', kmh >= w[0] && kmh <= w[2]); }
    this.cls(this.arc, 'arc', 'on', s.mode === 'rail');
    if (s.mode === 'rail') { const a = Math.max(-1, Math.min(1, s.rail.balance)) * 0.99; this.arcDot.setAttribute('cx', (Math.sin(a) * 55).toFixed(1)); this.arcDot.setAttribute('cy', (-Math.cos(a) * 55).toFixed(1)); this.cls(this.arc, 'arcbad', 'bad', Math.abs(s.rail.balance) > 0.62); }
  }
}
