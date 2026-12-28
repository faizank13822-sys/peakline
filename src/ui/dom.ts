/** Tiny DOM helpers, and menu movement that works the same for keys, gamepad and mouse. */
type Attrs = Record<string, unknown>;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = String(v); else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'html') e.innerHTML = String(v); else if (k === 'style') e.setAttribute('style', String(v)); else if (v === true) e.setAttribute(k, ''); else e.setAttribute(k, String(v));
  }
  for (const c of kids) if (c) e.append(c);
  return e;
}
export const fmt = (n: number): string => Math.round(n).toLocaleString('en-US');

export class Nav {
  root: HTMLElement | null = null;
  onBack: (() => void) | null = null;
  constructor(private sound: (k: 'move' | 'ok' | 'back') => void) {}
  items(): HTMLElement[] { return this.root ? [...this.root.querySelectorAll<HTMLElement>('button, input, select, [data-nav]')].filter((e) => !e.hasAttribute('disabled') && e.offsetParent !== null) : []; }
  open(root: HTMLElement, back: (() => void) | null, first?: HTMLElement | null): void { this.root = root; this.onBack = back; const f = first ?? root.querySelector<HTMLElement>('[data-first]') ?? this.items()[0]; f?.focus({ preventScroll: true }); }
  close(): void { this.root = null; this.onBack = null; (document.activeElement as HTMLElement | null)?.blur(); }
  move(dx: number, dy: number): void {
    const list = this.items(); if (!list.length) return;
    const cur = document.activeElement as HTMLElement | null;
    if (!cur || !list.includes(cur)) { list[0].focus(); return; }
    // Sliders and choosers use left and right themselves.
    if (dx && cur instanceof HTMLInputElement && cur.type === 'range') { const s = Number(cur.step) || 1; cur.value = String(Number(cur.value) + dx * s * (Number(cur.dataset.jump) || 1)); cur.dispatchEvent(new Event('input', { bubbles: true })); this.sound('move'); return; }
    if (dx && cur.dataset.choice !== undefined) { cur.dispatchEvent(new CustomEvent('choose', { detail: dx })); this.sound('move'); return; }
    const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2; let best: HTMLElement | null = null, score = Infinity;
    for (const e of list) {
      if (e === cur) continue;
      const b = e.getBoundingClientRect(), bx = Math.max(b.left, Math.min(ax, b.right)), by = Math.max(b.top, Math.min(ay, b.bottom)), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
      const along = dx ? (cx - ax) * dx : (cy - ay) * dy; if (along <= 2) continue;
      const gap = dx ? Math.max(0, dx > 0 ? b.left - a.right : a.left - b.right) : Math.max(0, dy > 0 ? b.top - a.bottom : a.top - b.bottom), across = dx ? Math.abs(by - ay) : Math.abs(bx - ax);
      const s = gap + across * 2.4 + along * 0.08; if (s < score) { score = s; best = e; }
    }
    if (best) { best.focus(); best.scrollIntoView({ block: 'nearest', behavior: 'auto' }); this.sound('move'); }
  }
  ok(): void { const e = document.activeElement as HTMLElement | null; if (e && this.root?.contains(e)) { this.sound('ok'); e.click(); } }
  back(): void { if (this.onBack) { this.sound('back'); this.onBack(); } }
}
