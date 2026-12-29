/** On-screen controls for phones: a steering stick on the left, tricks on the right. */
import { touch, type Input } from '../input/input';
import { BTN } from '../sim/types';
import { h } from './dom';

export class TouchPad {
  readonly el: HTMLElement; private knob = h('i'); private stick: HTMLElement; private id = -1; private cx = 0; private cy = 0;
  constructor(input: Input) {
    this.stick = h('div', { class: 't-stick' }, this.knob);
    const hold = (label: string, cls: string, bits: number, slow = false) => { const b = h('button', { class: `t-btn ${cls}`, type: 'button', tabindex: -1 }, label), set = (on: boolean) => (e: Event) => { e.preventDefault(); if (on) { touch.btn |= bits; if (slow) touch.slow = true; b.classList.add('on'); } else { touch.btn &= ~bits; if (slow) touch.slow = false; b.classList.remove('on'); } }; b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); set(true)(e); }); for (const k of ['pointerup', 'pointercancel']) b.addEventListener(k, set(false)); return b; };
    const tap = (label: string, cls: string, key: string) => { const b = h('button', { class: `t-btn mini ${cls}`, type: 'button', tabindex: -1 }, label); b.addEventListener('pointerdown', (e) => { e.preventDefault(); dispatchEvent(new KeyboardEvent('keydown', { code: input.keys[key as 'pause'][0] })); dispatchEvent(new KeyboardEvent('keyup', { code: input.keys[key as 'pause'][0] })); }); return b; };
    this.el = h('div', { class: 'touch' }, h('div', { class: 't-left' }, this.stick), h('div', { class: 't-right' }, hold('Grab', 'g1', BTN.grab1), hold('Grab', 'g2', BTN.grab2), hold('Flip back', 'fb', BTN.brake), hold('Flip front', 'ff', BTN.tuck), hold('Pop', 'pop', BTN.pop), hold('Slow', 'slow', 0, true), hold('Hike', 'hike', BTN.hike)), h('div', { class: 't-top' }, tap('Restart', 'r', 'restart'), tap('Pause', 'p', 'pause')));
    const left = this.el.firstElementChild as HTMLElement;
    left.addEventListener('pointerdown', (e) => { e.preventDefault(); this.id = e.pointerId; left.setPointerCapture(e.pointerId); const r = left.getBoundingClientRect(); this.cx = e.clientX; this.cy = e.clientY; this.stick.style.left = `${e.clientX - r.left}px`; this.stick.style.top = `${e.clientY - r.top}px`; this.stick.classList.add('on'); });
    left.addEventListener('pointermove', (e) => { if (e.pointerId !== this.id) return; const R = 56, dx = Math.max(-R, Math.min(R, e.clientX - this.cx)), dy = Math.max(-R, Math.min(R, e.clientY - this.cy)); this.knob.style.transform = `translate(${dx}px,${dy}px)`; const x = dx / R; touch.x = Math.abs(x) < 0.12 ? 0 : x; const y = dy / R; touch.btn = (touch.btn & ~(BTN.tuck | BTN.brake)) | (y < -0.6 ? BTN.tuck : 0) | (y > 0.6 ? BTN.brake : 0); });
    const end = (e: PointerEvent) => { if (e.pointerId !== this.id) return; this.id = -1; touch.x = 0; touch.btn &= ~(BTN.tuck | BTN.brake); this.knob.style.transform = ''; this.stick.classList.remove('on'); }; left.addEventListener('pointerup', end); left.addEventListener('pointercancel', end);
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  show(on: boolean): void { this.el.classList.toggle('on', on); document.body.classList.toggle('touching', on); }
}
