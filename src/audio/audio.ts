/** Every sound is synthesised. Continuous layers follow the ride; short ones fire on events. */
import type { Avatar } from '../rider/avatar';
import type { SimEvent, SimState } from '../sim/types';

export interface Volumes { master: number; effects: number; ambience: number; music: number }
type Loop = { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode; f2?: BiquadFilterNode };
interface Track { file: string; title: string; artist?: string; licence?: string }

export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode; private fx!: GainNode; private amb!: GainNode; private mus!: GainNode;
  private noise!: AudioBuffer; private loops: Record<string, Loop> = {};
  volumes: Volumes = { master: 0.8, effects: 1, ambience: 0.8, music: 0.6 };
  private rate = 1; private grind: { osc: OscillatorNode[]; gain: GainNode } | null = null; private ringT = 0; private gond: GainNode | null = null; private el: HTMLAudioElement | null = null; private tracks: Track[] = []; private ti = 0;
  onTrack: ((t: Track) => void) | null = null;

  /** Browsers only allow sound after a key press or click. */
  start(): void {
    if (this.ctx) { if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume(); return; }
    const C = window.AudioContext; if (!C) return;
    const c = this.ctx = new C(), g = (to: AudioNode) => { const n = c.createGain(); n.connect(to); return n; };
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3.5; comp.connect(c.destination);
    this.master = g(comp); this.fx = g(this.master); this.amb = g(this.master); this.mus = g(this.master);
    const n = c.sampleRate * 3, b = this.noise = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let p0 = 0, p1 = 0, p2 = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; p0 = 0.99765 * p0 + w * 0.099; p1 = 0.963 * p1 + w * 0.2965; p2 = 0.57 * p2 + w * 1.0526; d[i] = (p0 + p1 + p2 + w * 0.1848) * 0.16; }
    const loop = (name: string, type: BiquadFilterType, f: number, q: number, to: AudioNode, rate = 1) => {
      const src = c.createBufferSource(); src.buffer = b; src.loop = true; src.playbackRate.value = rate; const filter = c.createBiquadFilter(); filter.type = type; filter.frequency.value = f; filter.Q.value = q; const gain = c.createGain(); gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(to); src.start(0, Math.random() * 2); this.loops[name] = { src, filter, gain };
    };
    loop('wind', 'bandpass', 420, 0.55, this.fx); loop('hollow', 'bandpass', 250, 3.2, this.fx, 0.7); loop('glide', 'lowpass', 700, 0.4, this.fx); loop('edge', 'bandpass', 2600, 0.8, this.fx, 1.2); loop('scrape', 'highpass', 3400, 0.5, this.fx, 1.3);
    loop('grind', 'bandpass', 1900, 2.2, this.fx, 1.1); loop('breeze', 'lowpass', 340, 0.3, this.amb, 0.6); loop('lift', 'bandpass', 118, 7, this.amb, 0.5);
    // A rail rings at a few unrelated pitches.
    const gg = c.createGain(); gg.gain.value = 0; gg.connect(this.fx); const osc = [412, 655, 1093, 1571].map((f, i) => { const o = c.createOscillator(); o.type = i > 1 ? 'sine' : 'triangle'; o.frequency.value = f; const k = c.createGain(); k.gain.value = [0.3, 0.22, 0.12, 0.08][i]; o.connect(k).connect(gg); o.start(); return o; }); this.grind = { osc, gain: gg };
    this.gond = c.createGain(); this.gond.gain.value = 0; this.gond.connect(this.amb); for (const [f, v] of [[58, 0.5], [87.5, 0.25], [174, 0.08]]) { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f; const k = c.createGain(); k.gain.value = v; o.connect(k).connect(this.gond); o.start(); }
    this.apply(); void this.loadMusic();
  }
  apply(): void { if (!this.ctx) return; const v = this.volumes; this.master.gain.value = v.master; this.fx.gain.value = v.effects; this.amb.gain.value = v.ambience; this.mus.gain.value = v.music; if (this.el) this.el.volume = v.master * v.music; }
  suspend(on: boolean): void { if (!this.ctx) return; if (on) void this.ctx.suspend(); else if (!document.hidden) void this.ctx.resume(); if (this.el) { if (on) this.el.pause(); else void this.el.play().catch(() => {}); } }

  /** A copy of everything you hear, for recording clips. */
  record(): { track: MediaStreamTrack; stop: () => void } | null {
    if (!this.ctx) return null; const out = this.ctx.createMediaStreamDestination(), track = out.stream.getAudioTracks()[0]; if (!track) return null;
    this.master.connect(out); return { track, stop: () => { this.master.disconnect(out); track.stop(); } };
  }

  /** Optional tracks listed in public/music/tracks.json. The game ships with none. */
  private async loadMusic(): Promise<void> {
    try { const r = await fetch('./music/tracks.json'); if (!r.ok) return; const j = await r.json() as { tracks?: Track[] }; this.tracks = (j.tracks ?? []).filter((t) => t.file); if (this.tracks.length) this.play(Math.floor(Math.random() * this.tracks.length)); } catch { /* no music is fine */ }
  }
  private play(i: number): void { this.ti = i % this.tracks.length; const t = this.tracks[this.ti]; this.el ??= new window.Audio(); this.el.src = `./music/${encodeURIComponent(t.file)}`; this.el.volume = this.volumes.master * this.volumes.music; this.el.onended = () => this.play(this.ti + 1); void this.el.play().catch(() => {}); this.onTrack?.(t); }

  private set(n: string, gain: number, f?: number, dt = 0.05): void { const l = this.loops[n], t = this.ctx!.currentTime; l.gain.gain.setTargetAtTime(Math.max(0, gain), t, dt); if (f) l.filter.frequency.setTargetAtTime(f, t, dt); }
  /** Follow the ride. slow is the time scale: everything drops in pitch with it. */
  frame(s: SimState | null, who: Avatar | null, slow: number, gondola: number, lift: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (Math.abs(slow - this.rate) > 0.01) { this.rate = slow; const k = 0.55 + 0.45 * slow; for (const n in this.loops) this.loops[n].src.playbackRate.setTargetAtTime(k * (n === 'edge' ? 1.2 : n === 'scrape' ? 1.3 : n === 'hollow' ? 0.7 : n === 'breeze' ? 0.6 : n === 'lift' ? 0.5 : 1), t, 0.06); this.grind?.osc.forEach((o, i) => o.frequency.setTargetAtTime([412, 655, 1093, 1571][i] * k, t, 0.06)); }
    this.gond!.gain.setTargetAtTime(gondola * 0.16, t, 0.3);
    this.set('breeze', 0.16, 340, 0.4); this.set('lift', lift * 0.5, 118, 0.4);
    if (!s || !who) { for (const n of ['wind', 'hollow', 'glide', 'edge', 'scrape', 'grind']) this.set(n, 0, undefined, 0.15); this.grind!.gain.gain.setTargetAtTime(0, t, 0.05); return; }
    const v = Math.min(1, who.vel.length() / 34), air = s.mode === 'air', ground = s.mode === 'ground' && !s.held, rail = s.mode === 'rail', p = slow;
    this.set('wind', Math.pow(v, 1.7) * (air ? 0.75 : 1.15), (300 + v * 1000) * (0.6 + 0.4 * p)); this.set('hollow', air ? 0.25 + v * 0.7 : 0, (190 + v * 170) * (0.6 + 0.4 * p), 0.12);
    const slip = Math.min(1, Math.abs(s.slip) / 0.7), snow = [1, 0.75, 1.15][s.snow], hiss = [2300, 1200, 4200][s.snow];
    this.set('glide', ground ? Math.min(1, v * 2) * 0.34 * snow : 0, [820, 420, 1500][s.snow] + v * 700, 0.04);
    this.set('edge', ground ? Math.min(1, v * 1.8) * (Math.abs(s.edge) * 0.22 + slip * 0.55) * snow : 0, hiss + slip * 700, 0.035);
    this.set('scrape', ground ? (s.braking ? 0.32 : 0) * Math.min(1, v * 3) + (s.snow === 2 ? slip * 0.35 : 0) : s.mode === 'crash' ? v * 0.4 : 0, 3000, 0.03);
    this.set('grind', rail ? 0.32 + v * 0.4 : 0, 1500 + v * 900, 0.015); this.ringT = rail ? 0.05 + v * 0.05 : this.ringT * 0.9; this.grind!.gain.gain.setTargetAtTime(rail ? this.ringT : 0, t, rail ? 0.02 : 0.25);
  }

  private burst(f: number, q: number, len: number, vol: number, type: BiquadFilterType = 'bandpass', to = f, delay = 0): void {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay, k = 0.55 + 0.45 * this.rate, s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = k; const b = c.createBiquadFilter(); b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f * k, t); b.frequency.exponentialRampToValueAtTime(Math.max(30, to * k), t + len); const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    s.connect(b).connect(g).connect(this.fx); s.start(t, Math.random() * 2); s.stop(t + len + 0.05);
  }
  private tone(f: number, to: number, len: number, vol: number, type: OscillatorType = 'sine', delay = 0, attack = 0.005): void {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay, k = 0.55 + 0.45 * this.rate, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f * k, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to * k), t + len); const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0006, t + len); o.connect(g).connect(this.fx); o.start(t); o.stop(t + len + 0.05);
  }
  event(e: SimEvent): void {
    if (!this.ctx) return;
    switch (e.type) {
      case 'drop': this.burst(900, 0.6, 0.35, 0.5, 'bandpass', 300); break;
      case 'takeoff': if (e.pop > 0.1) { this.tone(150, 70, 0.14, 0.45); this.burst(1700, 0.8, 0.12, 0.45); } else if (e.kind !== 'snow') this.burst(1300, 0.7, 0.14, 0.35); break;
      case 'land': {
        const i = Math.min(1, e.impact / 13);
        if (e.outcome !== 'crash') { this.tone(110 - i * 25, 42, 0.16 + i * 0.16, 0.25 + i * 0.75); this.burst(700, 0.5, 0.2 + i * 0.25, 0.25 + i * 0.6, 'lowpass', 200); }
        if (e.scored && e.outcome === 'clean') { this.tone(293.7, 293.7, 0.75, 0.1, 'sine', 0.05, 0.03); this.tone(440, 440, 0.8, 0.075, 'sine', 0.1, 0.04); this.tone(587.3, 587.3, 0.9, 0.045, 'sine', 0.15, 0.05); }
        if (e.outcome === 'sketchy') this.burst(2600, 1.2, 0.3, 0.4, 'bandpass', 1300);
        break;
      }
      case 'crash': this.tone(90, 32, 0.35, 0.9); this.burst(600, 0.4, 0.7, 0.9, 'lowpass', 120); for (let i = 0; i < 4; i++) { this.burst(1500 - i * 200, 0.6, 0.16, 0.4, 'bandpass', 500, 0.16 + i * 0.17); this.tone(240 - i * 20, 90, 0.07, 0.25, 'square', 0.12 + i * 0.19); } if (e.reason === 'tree') { this.tone(190, 70, 0.12, 0.6, 'triangle'); } break;
      case 'railOn': this.tone(820, 780, 0.35, 0.16, 'triangle'); this.tone(1310, 1290, 0.5, 0.09); this.burst(3200, 1.5, 0.1, 0.5); break;
      case 'railOff': this.tone(655, 640, 0.4, 0.07, 'triangle'); break;
      case 'butter': this.tone(330, 330, 0.3, 0.06, 'sine', 0, 0.03); break;
      case 'finish': [392, 493.9, 587.3, 784].forEach((f, i) => this.tone(f, f, 1.1, 0.07, 'sine', i * 0.09, 0.03)); break;
      default: break;
    }
  }
  /** Small paper-and-wood clicks for menus. */
  ui(kind: 'move' | 'ok' | 'back'): void { if (kind === 'move') this.burst(2400, 2, 0.03, 0.1); else if (kind === 'ok') { this.burst(1500, 1.5, 0.05, 0.22); this.tone(420, 380, 0.09, 0.06, 'triangle'); } else { this.burst(900, 1.5, 0.05, 0.18); this.tone(300, 240, 0.09, 0.05, 'triangle'); } }
}
