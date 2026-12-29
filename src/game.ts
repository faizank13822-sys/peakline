/** Runs the show: loads parks, steps the simulation, and hands each frame to the camera, sound and screens. */
import * as THREE from 'three';
import { Audio } from './audio/audio';
import { CAM_MODES, CAM_NAMES, RideCamera, type CamMode } from './camera/camera';
import { BUTTER, DT, QUALITY, SIM_VERSION, TICK_RATE, type Quality } from './config';
import { Input } from './input/input';
import { breakdown, lineMult, scoreLine, type Featured } from './judge/judge';
import { readAir } from './judge/names';
import { buildPark, type Park } from './parks/builder';
import { PARKS } from './parks/index';
import { Marks } from './render/marks';
import { Spray } from './render/spray';
import { Stage } from './render/stage';
import { Tracks } from './render/tracks';
import { Player, Recorder, type ReplayData } from './replay/replay';
import { bestId, ReplayStore } from './replay/store';
import { Avatar } from './rider/avatar';
import { GhostRider } from './rider/ghost';
import { BOARDS, GOGGLES, HELMETS, JACKETS, lookOf, POLES, SKIS } from './rider/wardrobe';
import { dailyFor, today } from './save/daily';
import { Store } from './save/save';
import { LESSONS, type LessonMemo } from './school';
import { airLink } from './sim/air';
import { v3 } from './sim/math';
import { railLink } from './sim/rail';
import { createState, step, summary, type World } from './sim/sim';
import type { InputFrame, SimEvent, SimOptions, SimState } from './sim/types';
import { h, fmt } from './ui/dom';
import { Hud } from './ui/hud';
import { Screens } from './ui/screens';
import { TouchPad } from './ui/touch';

export type RideMode = 'free' | 'contest' | 'daily' | 'school';
type Phase = 'menu' | 'loading' | 'gondola' | 'ride' | 'results' | 'replay' | 'locker';
const V = THREE.Vector3;
const probe = { dist: 0, n: v3(0, 1, 0), snow: 0 as 0 | 1 | 2, form: -1, pipe: -1 };

export class Game {
  readonly store = new Store(); readonly replays = new ReplayStore(); readonly input = new Input(); readonly audio = new Audio();
  readonly stage: Stage; readonly camera = new RideCamera(); readonly hud = new Hud(); readonly screens: Screens; readonly touch: TouchPad;
  readonly avatar = new Avatar(); private ghost: GhostRider | null = null; readonly tracks = new Tracks(); private spray: Spray; private marks = new Marks();
  phase: Phase = 'menu'; paused = false; mode: RideMode = 'free'; replaying = false;
  park: Park | null = null; world: World | null = null; state: SimState | null = null; rec: Recorder | null = null;
  private acc = 0; private last = 0; private slow = 1; private phaseT = 0; private contest: number[] = []; private lessonI = 0; private memo: LessonMemo = { a: 0, b: 0, c: 0 }; private lessonT = 0; private lessonDone = 0;
  private featured: Featured | undefined; private saved = false; private lastReplay: ReplayData | null = null; private live = { name: '', line: '' };
  private overlay = h('div', { class: 'veil' }); private loader = h('div', { class: 'loader' }); private cabin = h('div', { class: 'cabin' }); private debugEl: HTMLElement | null = null;
  private player: Player | null = null; private bar: { set: (t: number) => void; idle: (hide: boolean) => void } | null = null; private wake = 0; private rp = { on: true, speed: 1, view: 'auto', acc: 0, shot: 'chase' as string, shotT: 0, n: 0, spot: new V() }; private media: MediaRecorder | null = null;
  private free = { pos: new V(), yaw: 0, pitch: -0.2, keys: new Set<string>() }; private frames: number[] = []; private autoLevel = 0; private autoWait = 0; private lockerPose = { grab: '', t: 0 }; private fadeTo = 0;
  private a = new V(); private b = new V(); private n = new V(); private sprayAcc = 0; stepMode = false; ready = false;

  constructor(private ui: HTMLElement, canvas: HTMLCanvasElement) {
    this.stage = new Stage(canvas); this.screens = new Screens(this); this.touch = new TouchPad(this.input);
    this.spray = new Spray(QUALITY[this.quality()].particles);
    this.stage.actors.add(this.avatar.rig.root, this.tracks.mesh, this.spray.mesh, this.marks.group);
    ui.append(this.hud.el, this.touch.el, this.cabin, this.overlay, this.screens.el, this.loader);
    this.input.keys = this.store.data.settings.keys; this.input.onAny = () => this.audio.start(); this.input.onBlur = () => { if (this.phase === 'ride' && !this.paused && !this.stepMode) this.pause(); };
    this.input.onDevice = () => { this.touch.show(this.input.device === 'touch' && this.phase === 'ride'); this.hint(); };
    this.input.on((p) => this.press(p));
    // Replay controls slide away while you watch, and come back at the first touch.
    for (const e of ['pointermove', 'pointerdown', 'keydown'] as const) window.addEventListener(e, () => { this.wake = 0; }, { passive: true });
    this.audio.onTrack = (t) => { this.toast(`${t.title}${t.artist ? `, ${t.artist}` : ''}`); };
    this.redress(); this.applySettings(); this.freeCamInput(canvas);
    if (new URLSearchParams(location.search).get('debug') === '1') this.debug();
    this.home();
  }

  // ---- settings ----
  private quality(): Quality { const q = this.store.data.settings.quality; return q !== 'auto' ? q : matchMedia('(pointer: coarse)').matches ? 'low' : 'medium'; }
  applySettings(): void {
    const s = this.store.data.settings; this.stage.setQuality(this.quality(), s.scale); this.autoLevel = 0; this.degrade();
    Object.assign(this.audio.volumes, { master: s.master, effects: s.effects, ambience: s.ambience, music: s.music }); this.audio.apply();
    Object.assign(this.camera.settings, { shake: s.shake, fov: s.fov, motion: s.motion, reduced: s.reduced }); this.camera.mode = s.camera;
    this.hud.el.classList.toggle('off', !s.hud); this.hud.el.style.setProperty('--hud', String(s.hudScale)); this.hud.unitName = s.speedUnit; document.body.classList.toggle('safe', s.safeColors); document.body.classList.toggle('calm', s.reduced);
  }
  setCamera(m: CamMode): void { this.camera.mode = m; this.store.data.settings.camera = m; this.store.write(); this.camera.cut(); }
  redress(): void { const d = this.store.data; this.avatar.rig.dress(lookOf(d.outfit)); this.avatar.rig.setGear(d.discipline, d.goofy); }
  erase(): void { try { localStorage.removeItem('peakline.save'); } catch { /* storage is blocked anyway */ } this.store.data = new Store(null).data; this.store.write(); this.input.keys = this.store.data.settings.keys; this.applySettings(); this.redress(); }
  download(b: Blob, name: string): void { const u = URL.createObjectURL(b), a = h('a', { href: u, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
  private toast(t: string): void { const e = h('div', { class: 'toast', role: 'status' }, t); this.ui.append(e); setTimeout(() => e.remove(), 2600); }

  // ---- moving between screens ----
  private setPhase(p: Phase): void {
    this.phase = p; this.phaseT = 0; this.input.live = p === 'ride' || p === 'gondola'; this.input.release();
    this.hud.el.classList.toggle('on', p === 'ride'); this.cabin.classList.toggle('on', p === 'gondola'); this.touch.show(p === 'ride' && this.input.device === 'touch'); this.stage.canvas.classList.toggle('hide', p === 'menu' || p === 'loading');
    this.avatar.rig.body.hideHead(false);
  }
  home(): void { this.paused = false; this.replaying = false; this.player = null; this.setPhase('menu'); this.screens.home(); }
  /** Build a park and hand it to the renderer. Does nothing if it is already loaded. */
  async load(id: string): Promise<void> {
    if (this.park?.def.id === id && this.loadedQ === this.quality()) return;
    const def = PARKS.find((p) => p.id === id) ?? PARKS[0]; this.setPhase('loading'); this.screens.close();
    this.loader.replaceChildren(h('b', {}, def.name), h('span', {}, 'Grooming the run')); this.loader.classList.add('on');
    await new Promise<void>((r) => { if (this.stepMode) r(); else requestAnimationFrame(() => setTimeout(r, 30)); });
    const p = buildPark(def), k = QUALITY[this.quality()]; this.park = p; this.loadedQ = this.quality();
    this.stage.actors.remove(this.spray.mesh); this.spray.mesh.geometry.dispose(); (this.spray.mesh.material as THREE.Material).dispose(); this.spray = new Spray(k.particles); this.stage.actors.add(this.spray.mesh);
    this.stage.setPark(p); this.tracks.clear(); this.hud.course(p.course); await this.stage.warm(); this.loader.classList.remove('on');
  }
  private loadedQ = '';
  private options(): SimOptions {
    const d = this.store.data; return { seed: this.mode === 'daily' ? dailyFor(today(), PARKS).seed : (Date.now() >>> 4) % 1000003, help: d.settings.help, discipline: d.discipline, goofy: d.goofy, grabs: [...d.grabs[d.discipline]] as [string, string, string], featured: this.featured };
  }
  async play(id: string, mode: RideMode, gondola = true): Promise<void> {
    this.mode = mode; this.store.data.park = id; this.store.write(); this.contest = []; this.featured = mode === 'daily' ? dailyFor(today(), PARKS).featured : undefined;
    await this.load(id); this.screens.close(); this.tracks.clear(); this.begin();
    if (gondola && !this.stepMode) { this.setPhase('gondola'); this.hint(); }
  }
  async lesson(i: number): Promise<void> { this.lessonI = i; this.mode = 'school'; this.featured = undefined; await this.load('last-light'); this.screens.close(); this.tracks.clear(); this.begin(); }
  /** Put the rider in the gate. Fast enough to feel instant. */
  begin(): void {
    if (!this.park) return;
    const opt = this.options(); if (this.mode === 'school') opt.drop = LESSONS[this.lessonI].drop;
    this.world = { course: this.park.course, opt }; this.state = createState(this.world, this.mode === 'school' ? this.park.at(LESSONS[this.lessonI].at) : undefined);
    this.rec = new Recorder(this.state); this.saved = false; this.acc = 0; this.slow = 1; this.paused = false; this.replaying = false; this.player = null; this.memo = { a: 0, b: 0, c: 0 }; this.lessonDone = 0; this.lessonT = 0;
    this.avatar.reset(this.state); this.camera.mode = this.store.data.settings.camera; this.camera.cut(); this.spray.clear(); this.tracks.lift(0); this.tracks.lift(1); this.hud.reset(); this.setPhase('ride'); this.fadeTo = 0; this.screens.close(); this.hint(); void this.loadGhost();
  }
  private async loadGhost(): Promise<void> {
    const d = this.store.data; if (!d.settings.ghost || this.mode === 'school') { this.ghost?.set(null, 'ski', false); return; }
    const s = this.state, r = await this.replays.get(bestId(this.park!.def.id, d.discipline)); if (s !== this.state) return;
    if (!this.ghost) { this.ghost = new GhostRider(); this.stage.actors.add(this.ghost.rig.root); }
    this.ghost.set(r?.ghost ?? null, r?.opt.discipline ?? 'ski', r?.opt.goofy ?? false);
  }
  restart(): void { if (this.replaying) return; this.begin(); }
  again(): void { if (this.mode === 'contest' && this.contest.length >= 3) this.contest = []; this.begin(); }
  quit(): void { if (this.media) this.media.stop(); this.fadeTo = 0; if (this.replaying) { this.redress(); } this.home(); }
  pause(): void { if (this.phase !== 'ride' || this.paused) return; this.paused = true; this.input.live = false; this.input.release(); this.touch.show(false); this.audio.frame(null, null, 1, 0, 0); this.screens.pause(); }
  resume(): void { this.paused = false; this.screens.close(); this.input.live = true; this.input.release(); this.touch.show(this.input.device === 'touch'); this.last = performance.now(); }
  async openLocker(): Promise<void> { await this.load(this.park?.def.id ?? 'last-light'); this.world = { course: this.park!.course, opt: this.options() }; this.state = createState(this.world, 17); this.avatar.reset(this.state); this.setPhase('locker'); this.input.live = false; this.lockerPose = { grab: '', t: 0 }; this.screens.locker(); }
  closeLocker(): void { this.home(); }
  showGrab(g: string): void { this.lockerPose = { grab: g, t: 0 }; }

  private press(p: string): void {
    const s = this.screens; this.wake = 0;
    if (this.phase === 'gondola' && (p === 'skip' || p === 'pause' || p === 'ok')) { this.setPhase('ride'); this.camera.cut(); this.hint(); return; }
    if (this.phase === 'ride' && !this.paused) {
      if (p === 'pause') this.pause(); else if (p === 'restart') this.begin();
      else if (p === 'camera') { const m = CAM_MODES[(CAM_MODES.indexOf(this.camera.mode) + 1) % CAM_MODES.length]; this.setCamera(m); this.toast(`${CAM_NAMES[m]} camera`); }
      return;
    }
    if (this.input.live) return;
    if (this.phase === 'replay' && this.rp.view === 'free' && ['up', 'down', 'left', 'right', 'tabL', 'tabR'].includes(p)) return;
    if (p === 'up') s.nav.move(0, -1); else if (p === 'down') s.nav.move(0, 1); else if (p === 'left') s.nav.move(-1, 0); else if (p === 'right') s.nav.move(1, 0);
    else if (p === 'ok') { if (document.activeElement?.tagName !== 'BUTTON' || this.input.device === 'gamepad') s.nav.ok(); } else if (p === 'back') s.nav.back(); else if (p === 'pause' && this.paused) this.resume(); else if (p === 'tabL') s.tab(-1); else if (p === 'tabR') s.tab(1);
    else if (p === 'restart' && this.phase === 'results') this.again();
  }

  // ---- hints ----
  private keyed(t: string): Node[] { return t.split(/(\{\w+\})/).filter(Boolean).map((p) => { const m = /^\{(\w+)\}$/.exec(p); return m ? h('kbd', {}, this.input.label(m[1] as 'pop')) : document.createTextNode(p); }); }
  private hint(): void {
    const e = this.hud.hint, c = this.hud.corner; if (this.phase === 'gondola') { c.replaceChildren(); this.cabin.replaceChildren(h('p', {}, h('b', {}, this.park!.def.name), h('span', {}, ...this.keyed('{skip} to skip the ride up')))); return; }
    if (this.mode === 'school') { const l = LESSONS[this.lessonI]; e.replaceChildren(h('b', {}, l.name), ...l.steps.map((s) => h('p', {}, ...this.keyed(s))), h('u', {}, h('i'))); e.className = 'hud-hint lesson on'; c.replaceChildren(...this.keyed('{restart} to try again')); return; }
    const early = this.store.data.runs < 3; e.className = `hud-hint ${this.state?.mode === 'gate' ? 'on' : ''}`;
    e.replaceChildren(h('p', {}, ...this.keyed('{pop} to drop in')), ...(early ? [h('p', {}, ...this.keyed('{left} {right} carve and spin, {tuck} tucks, {brake} brakes, hold {pop} and let go to pop'))] : []));
    c.textContent = this.mode === 'contest' ? `Run ${this.contest.length + 1} of 3` : this.mode === 'daily' ? `Featured: ${this.featured!.label}, pays double` : '';
  }

  // ---- main loop ----
  start(): void { const f = (t: number) => { requestAnimationFrame(f); if (!this.stepMode) this.frame(t); }; this.last = performance.now(); requestAnimationFrame(f); this.ready = true; }
  frame(now: number): void {
    const raw = (now - this.last) / 1000; this.last = now;
    // After a stall the lost time is dropped, never caught up.
    const dt = Math.min(0.1, Math.max(0, raw)); this.input.poll(dt); this.phaseT += dt;
    this.update(dt); if (raw > 0 && raw < 0.25) this.watchSpeed(raw);
  }
  update(dt: number): void {
    switch (this.phase) {
      case 'menu': case 'loading': this.audio.frame(null, null, 1, 0, this.phase === 'menu' ? 0.25 : 0); return;
      case 'gondola': this.rideUp(dt); break;
      case 'ride': case 'results': if (!this.paused) this.ride(dt); else return; break;
      case 'locker': this.lockerView(dt); break;
      case 'replay': this.replayFrame(dt); break;
    }
    const f = this.stage.post; f.fade += (this.fadeTo - f.fade) * Math.min(1, dt * (this.fadeTo ? 9 : 5)); if (f.fade < 0.004) f.fade = 0;
    this.stage.render(dt, this.avatar.centre);
    this.tracks.flushed();
    if (this.debugEl) this.debugText(dt);
  }

  private ride(dt: number): void {
    const s = this.state!, w = this.world!, wants = this.input.slow && s.mode === 'air' ? 0.5 : 1; this.slow += (wants - this.slow) * Math.min(1, dt * 12); if (Math.abs(this.slow - wants) < 0.01) this.slow = wants;
    this.acc += dt * this.slow; let n = 0;
    while (this.acc >= DT && n < 14) { this.tick(this.input.sample()); this.acc -= DT; n++; }
    if (n >= 14) this.acc = 0;
    this.view(s, w, this.acc / DT, dt * this.slow, dt);
    this.camera.update(this.stage.camera, this.avatar, s, w.course, dt * (0.35 + 0.65 * this.slow)); this.firstPerson(this.camera.mode, s);
    this.audio.frame(s, this.avatar, this.slow, 0, 0.3);
    this.liveText(s, w); this.hud.frame(s, w.course, dt, this.live, this.ghost?.data ? this.ghost.at : -1);
    if (this.mode === 'school') this.teach(s, dt);
    if (s.finished && s.finishT > 2.4 && this.phase === 'ride') { if (this.mode === 'school') { this.toast('Back up for another go'); this.begin(); } else this.finish(); }
    if (s.mode !== 'gate' && this.hud.hint.classList.contains('on') && this.mode !== 'school') this.hud.hint.classList.remove('on');
  }
  /** One simulation tick, plus everything that has to hear about it. */
  tick(i: InputFrame): void {
    const s = this.state!, w = this.world!; if (!s.finished) this.rec!.before(i);
    step(w, s, i); if (!s.finished || s.finishT === 0) this.rec!.after(s);
    this.avatar.capture(s, i);
    for (const e of s.events) this.happened(e, s);
    if (this.mode === 'school' && !this.lessonDone) { const l = LESSONS[this.lessonI], p = l.check(s, s.events, this.memo, DT); this.lessonT = Math.max(p, p === 0 ? 0 : this.lessonT * 0.999); if (p >= 1) this.passLesson(l.id); }
  }
  private happened(e: SimEvent, s: SimState): void {
    this.audio.event(e);
    if (e.type === 'land') {
      if (e.outcome === 'crash') { this.camera.knock(0.8); this.hud.tag({ word: 'CRASH', cls: 'crash', points: '', notes: '' }); this.puff(s, 70, 5); if (e.names.length) this.live.name = ''; }
      else { this.camera.knock(Math.min(0.55, Math.max(0, (e.impact - 5) * 0.05))); if (e.impact > 2) this.puff(s, Math.round(8 + e.impact * 5), 1.6 + e.impact * 0.22); if (e.scored) this.hud.tag({ word: e.outcome === 'clean' ? 'CLEAN' : 'SKETCHY', cls: e.outcome, points: e.points ? `+${fmt(e.points)}` : '0', notes: [e.names.join(', ') + (e.names.length > 1 ? ` x${e.mult}` : ''), ...e.notes, ...(e.doubled ? ['FEATURED TRICK, PAID DOUBLE'] : [])].filter(Boolean).join(' · ') }); }
    }
    if (e.type === 'butter') this.hud.tag({ word: e.name, cls: 'clean', points: `+${fmt(e.points)}`, notes: '' });
    if (e.type === 'bounds') { this.fadeTo = 1; if (!this.stepMode) this.toast('Out of bounds'); } if (e.type === 'respawn') { this.fadeTo = 0; this.camera.cut(); this.tracks.lift(0); this.tracks.lift(1); }
    if (e.type === 'finish' && this.mode !== 'school') this.bank();
  }

  private liveText(s: SimState, w: World): void {
    const l = this.live; if (s.mode !== 'air' && s.mode !== 'rail' && !s.line.length) { l.line = ''; l.name = s.butter ? (Math.abs(s.butterYaw) > 2.7 ? 'BUTTER 180' : s.butterT > BUTTER.minTime ? (s.butter > 0 ? 'NOSE BUTTER' : 'TAIL BUTTER') : '') : ''; return; }
    const links = s.line.slice(); let name = '';
    if (s.mode === 'air' && s.air.t > 0.12) { const a = airLink(w, s, false); links.push(a); const r = readAir(a, w.opt.discipline, w.opt.goofy); name = s.air.t < 0.4 && r.family === 'air' ? '' : r.name; }
    if (s.mode === 'rail') { links.push(railLink(s)); name = 'RAIL'; }
    const sc = scoreLine(s.judge, links, w.opt); const done = sc.links.length; l.name = done > 1 ? sc.links.map((q) => q.reading.name).join('  +  ') : name || (sc.links[0]?.reading.name ?? '');
    l.line = sc.sum > 0 ? `${fmt(sc.sum)}${done > 1 ? ` x ${lineMult(done)}` : ''}` : '';
  }

  // ---- what the rider leaves behind ----
  private view(s: SimState, w: World, alpha: number, dt: number, real: number): void {
    const av = this.avatar, c = w.course; av.frame(w, s, alpha, Math.max(1e-4, dt)); const root = av.rig.root, p = av.pos;
    const gh = c.height(p.x, p.z), clear = Math.max(0, p.y - gh); c.probe(p.x, s.inPipe ? p.y : gh, p.z, probe); this.n.set(probe.n.x, probe.n.y, probe.n.z); this.marks.shadow(p.x, s.inPipe && s.mode === 'ground' ? p.y : gh, p.z, this.n, clear);
    const o = s.air, flying = s.mode === 'air' && o.landT < 8 && o.t > 0.18 && (o.peak > 0.8 || o.landT > 0.5); this.n.set(o.landN.x, o.landN.y, o.landN.z); this.marks.landing(flying ? Math.min(1, (o.t - 0.18) * 4) * Math.min(1, o.landT * 6) : 0, o.landX, o.landY, o.landZ, this.n, o.landT);
    const board = w.opt.discipline === 'board', on = s.mode === 'ground' && s.loose < 0.05 && !s.held;
    this.tracks.glow(p, s.judge.style / 100);
    for (const k of [0, 1] as const) {
      if (!on || (board && k === 1)) { this.tracks.lift(k); continue; }
      const m = this.b.setFromMatrixPosition(av.rig.feet[k]); m.y = 0; m.applyQuaternion(root.quaternion).add(p); c.probe(m.x, m.y + 0.2, m.z, probe); this.n.set(probe.n.x, probe.n.y, probe.n.z); m.addScaledVector(this.n, -(probe.dist - 0.2 * probe.n.y)); this.tracks.add(k, m, this.n, (board ? 0.15 : 0.062) * (1 + Math.min(2.2, Math.abs(s.slip) * 3)), s.snow === 1 ? 1 : 0.8);
    }
    if (on && av.vel.lengthSq() > 9) this.throwSnow(s, dt);
    if (s.mode === 'crash' && s.modeT < 0.9) { this.sprayAcc += dt * 90; while (this.sprayAcc > 1) { this.sprayAcc--; this.spray.emit(p.x, p.y + 0.3, p.z, s.v.x * 0.5, 1.5, s.v.z * 0.5, 4, 0.4, 0.9, Math.random() < 0.3 ? 1 : 0); } }
    this.spray.update(dt); if (this.ghost?.data) this.ghost.frame(this.player ? this.player.tick : this.rec ? this.rec.ticks : 0, real, av.centre, this.store.data.grabs[this.store.data.discipline]);
  }
  /** Snow comes off the edges on the outside of the turn, and off the tails in powder. */
  private throwSnow(s: SimState, dt: number): void {
    const v = this.avatar.vel, sp = v.length(), slip = Math.abs(s.slip), powder = s.snow === 1, rate = Math.min(1, sp / 16) * (slip * 420 + Math.abs(s.edge) * 40 + (powder ? 130 : 4)) * (s.snow === 2 ? 0.35 : 1); this.sprayAcc += rate * dt * (QUALITY[this.quality()].particles / 900); if (this.sprayAcc > 40) this.sprayAcc = 40;
    const side = this.a.set(s.n.y * s.v.z - s.n.z * s.v.y, s.n.z * s.v.x - s.n.x * s.v.z, s.n.x * s.v.y - s.n.y * s.v.x).normalize().multiplyScalar(s.slip >= 0 ? -1 : 1), p = this.avatar.pos, k = Math.min(1, slip * 1.6);
    while (this.sprayAcc > 1) {
      this.sprayAcc--; const r = Math.random(), along = (Math.random() - 0.35) * 1.5, out = powder && slip < 0.1 ? (Math.random() - 0.5) * 2 : 0.5 + Math.random(), grit = Math.random() < 0.28 ? 1 : 0, f = 1 / (sp || 1);
      this.spray.emit(p.x - v.x * f * along + side.x * 0.18 * out, p.y + 0.06, p.z - v.z * f * along + side.z * 0.18 * out, v.x * (0.62 - r * 0.25) + side.x * out * (1.5 + 5 * k), v.y * 0.6 + 0.9 + k * 3.4 * r + (powder ? 1.1 : 0), v.z * (0.62 - r * 0.25) + side.z * out * (1.5 + 5 * k), 1.4 + k * 1.6, grit ? 0.045 : 0.24 + k * 0.3 + (powder ? 0.16 : 0), grit ? 0.7 : 0.55 + k * 0.4, grit);
    }
  }
  private puff(s: SimState, n: number, force: number): void { const p = s.p; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + Math.random(), f = force * (0.5 + Math.random()), g = Math.random() < 0.3 ? 1 : 0; this.spray.emit(p.x + Math.cos(a) * 0.3, p.y + 0.08, p.z + Math.sin(a) * 0.3, s.v.x * 0.5 + Math.cos(a) * f, 0.7 + Math.random() * force * 0.6, s.v.z * 0.5 + Math.sin(a) * f, 1, g ? 0.05 : 0.45, g ? 0.8 : 0.85, g); } }

  // ---- end of a run ----
  private bank(): void { if (this.saved) return; this.saved = true; this.store.data.runs++; }
  private finish(): void {
    const s = this.state!, d = this.store.data, def = this.park!.def, run = summary(s), k = `${def.id}:${d.discipline}`, before = this.store.earned(), score = run.score, medal = score >= def.medals[2] ? 3 : score >= def.medals[1] ? 2 : score >= def.medals[0] ? 1 : 0;
    const top = [...run.tricks].sort((a, b) => b.points - a.points)[0]; const r: ReplayData = { id: '', v: SIM_VERSION, park: def.id, mode: this.mode, date: Date.now(), opt: this.world!.opt, outfit: { ...d.outfit }, ticks: this.rec!.ticks, score, medal, bestTrick: top?.name ?? '', inputs: this.rec!.inputs, checks: this.rec!.checks, snaps: this.rec!.snaps, ghost: this.rec!.ghost() };
    this.lastReplay = r; void this.replays.addRecent(r);
    const old = d.bests[k]?.score ?? 0; let newBest = false, newGoals: string[] = [], daily; let contest;
    if (this.mode === 'daily') { const t = today(); if (d.daily.date !== t) d.daily = { date: t, best: 0, done: false, days: d.daily.days + 1 }; newBest = score > d.daily.best; d.daily.best = Math.max(d.daily.best, score); d.daily.done ||= run.featuredDone; daily = { label: this.featured!.label, done: run.featuredDone, best: d.daily.best }; }
    else {
      newBest = score > old; if (newBest) { d.bests[k] = { score, help: this.world!.opt.help, date: today() }; void this.replays.put({ ...r, id: bestId(def.id, d.discipline) }); }
      d.medals[def.id] = Math.max(d.medals[def.id] ?? 0, medal); const fresh = def.goals.filter((g) => !d.goals.includes(`${def.id}:${g.id}`) && g.test(run)); newGoals = fresh.map((g) => g.text); d.goals.push(...fresh.map((g) => `${def.id}:${g.id}`));
      if (this.mode === 'contest') { this.contest.push(score); const best = Math.max(...this.contest); if (this.contest.length === 3) d.contest[k] = Math.max(d.contest[k] ?? 0, best); contest = { scores: [...this.contest], index: this.contest.length - 1, best }; }
    }
    const after = this.store.earned(), unlocked = [...JACKETS, ...HELMETS, ...GOGGLES, ...SKIS, ...BOARDS, ...POLES].filter((i) => i.need > before && i.need <= after).map((i) => i.name); this.store.write();
    this.setPhase('results'); this.screens.results({ park: def, mode: this.mode, run, medal, best: this.mode === 'daily' ? d.daily.best : Math.max(old, score), newBest, parts: breakdown(run), newGoals, unlocked, contest, daily, saved: !this.store.problem });
  }
  private passLesson(id: string): void { this.lessonDone = 1; this.lessonT = 1; const d = this.store.data; if (!d.school.includes(id)) { d.school.push(id); this.store.write(); } this.audio.event({ type: 'finish' }); this.hud.hint.classList.add('passed'); }
  private teach(s: SimState, dt: number): void {
    const bar = this.hud.hint.querySelector<HTMLElement>('u i'); if (bar) bar.style.width = `${Math.round(this.lessonT * 100)}%`; if (!this.lessonDone) return;
    this.lessonDone += dt; if (this.lessonDone < 3 || s.mode === 'air') return;
    if (this.lessonI + 1 < LESSONS.length) { this.lessonI++; this.begin(); } else { this.home(); this.screens.school(); }
  }

  // ---- shots without a player ----
  private rideUp(dt: number): void {
    const g = this.park!.def.gondola, c = this.park!.course, T = 7.5, t = this.phaseT / T; if (t >= 1) { this.setPhase('ride'); this.camera.cut(); this.hint(); return; }
    const e = t * t * (3 - 2 * t), d = Math.min(c.length * 0.42, 420) * (1 - e) + 6, x = c.centre(d) + g.u, y = c.height(x, -d) + g.h + Math.sin(this.phaseT * 1.3) * 0.12, cam = this.stage.camera; cam.position.set(x, y, -d); const f = d + 34 + 26 * e; this.a.set(c.centre(f) * 1 + g.u * 0.1, c.height(c.centre(f), -f) + 5, -f); cam.up.set(Math.sin(this.phaseT * 0.9) * 0.012, 1, 0); cam.lookAt(this.a); cam.fov = 52;
    this.fadeTo = t > 0.93 ? 1 : 0; this.avatar.frame(this.world, this.state!, 1, dt); this.audio.frame(null, null, 1, 1, 1);
  }
  private firstPerson(m: string, s: SimState): void { const on = m === 'first' && s.mode !== 'crash'; this.avatar.rig.body.hideHead(on); }
  private lockerView(dt: number): void {
    const l = this.lockerPose, s = this.state!, av = this.avatar, m = av.motion; l.t += dt; av.frame(this.world, s, 1, dt); const p = av.pos, y0 = p.y;
    if (l.grab && l.t < 3.4) { const up = Math.sin(Math.min(1, l.t / 3.4) * Math.PI); m.mode = 'air'; m.axis = 'none'; m.airT = l.t + 0.3; m.landT = 3.4 - l.t; m.grab = l.grab; m.grabT = l.t; av.rig.update(m, dt); av.rig.root.position.y = y0 + up * 0.9; av.rig.root.updateMatrixWorld(true); }
    const a = 0.62 + Math.sin(this.phaseT * 0.22) * 0.5, cam = this.stage.camera, r = 3.5, wide = cam.aspect > 1.2; cam.position.set(p.x + Math.sin(a) * r, y0 + 1.35, p.z - Math.cos(a) * r); cam.up.set(0, 1, 0); this.a.set(p.x, y0 + 0.98 + (l.grab && l.t < 3.4 ? 0.25 : 0), p.z); cam.lookAt(this.a);
    // Slide the view so the rider stands clear of the panel.
    if (wide) cam.translateX(-0.95); cam.fov = 40; const gh = this.world!.course.height(p.x, p.z); this.n.set(0, 1, 0); this.marks.shadow(p.x, gh, p.z, this.n, av.rig.root.position.y - gh); this.marks.landing(0); this.spray.update(dt); this.audio.frame(null, null, 1, 0, 0.3);
  }

  // ---- replays ----
  watchLast(): void { if (this.lastReplay) void this.watch(this.lastReplay); }
  async watch(r: ReplayData): Promise<void> {
    await this.load(r.park); this.world = { course: this.park!.course, opt: r.opt }; const p = this.player = new Player(r, this.world); this.state = p.state; this.replaying = true; this.ghost?.set(null, 'ski', false);
    this.avatar.rig.dress(lookOf(r.outfit)); this.avatar.rig.setGear(r.opt.discipline, r.opt.goofy); this.avatar.reset(p.state); this.tracks.clear(); this.spray.clear(); this.setPhase('replay'); this.input.live = false; Object.assign(this.rp, { on: true, speed: 1, view: 'auto', acc: 0, shot: 'chase', shotT: 0, n: 0 }); this.camera.mode = 'chase'; this.camera.cut(); this.fadeTo = 0;
    this.bar = this.screens.replayBar({ ticks: r.ticks, warn: p.stale ? 'This run was recorded with older physics, so it may not match what really happened.' : '' }, {
      play: () => { if (!this.rp.on && p.done) { p.seek(0); this.jumped(); } this.rp.on = !this.rp.on; return this.rp.on; }, seek: (f) => { p.seek(f * r.ticks); this.jumped(); }, speed: (n) => { this.rp.speed = n; }, view: (v) => { this.rp.view = v; if (v !== 'auto' && v !== 'free') this.camera.mode = v as CamMode; if (v === 'free') { this.free.pos.copy(this.stage.camera.position); const d = this.stage.camera.getWorldDirection(this.a); this.free.yaw = Math.atan2(-d.x, -d.z); this.free.pitch = Math.asin(d.y); } this.screens.el.firstElementChild?.setAttribute('data-view', v); this.camera.cut(); }, clip: () => this.clip(), close: () => this.quit(),
    });
  }
  private jumped(): void { const p = this.player!; this.state = p.state; this.avatar.reset(p.state); this.tracks.lift(0); this.tracks.lift(1); this.spray.clear(); this.camera.cut(); this.rp.shotT = 9; }
  private replayFrame(dt: number): void {
    const p = this.player!, r = this.rp, slow = r.on ? r.speed : 0; r.acc += dt * slow; let n = 0;
    while (r.acc >= DT && n < 40 && !p.done) { p.step(); this.state = p.state; this.avatar.capture(p.state, p.input); for (const e of p.state.events) { this.audio.event(e); if (e.type === 'land' && e.impact > 2) this.puff(p.state, 30, 2.6); if (e.type === 'respawn') this.camera.cut(); } r.acc -= DT; n++; }
    if (p.done || n >= 40) r.acc = 0; const s = p.state, w = this.world!; this.view(s, w, r.on ? r.acc / DT : 1, dt * slow, dt); const cam = this.stage.camera;
    if (p.drift && !this.screens.el.querySelector('.drifted')) this.screens.el.querySelector('.player')?.prepend(h('p', { class: 'warn drifted' }, 'This replay has drifted from the original run, so what you see from here may be wrong.'));
    if (r.view === 'free') { const f = this.free, k = f.keys, sp = dt * (k.has('ShiftLeft') ? 30 : 12); this.a.set((k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0), (k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0), (k.has('KeyS') ? 1 : 0) - (k.has('KeyW') ? 1 : 0)).multiplyScalar(sp); cam.quaternion.setFromEuler(new THREE.Euler(f.pitch, f.yaw, 0, 'YXZ')); f.pos.add(this.a.applyQuaternion(cam.quaternion)); f.pos.y = Math.max(f.pos.y, w.course.height(f.pos.x, f.pos.z) + 0.4); cam.position.copy(f.pos); cam.fov = 58; this.firstPerson('free', s); }
    else if (r.view === 'auto') this.direct(cam, s, w, dt); else { this.camera.update(cam, this.avatar, s, w.course, dt); this.firstPerson(this.camera.mode, s); }
    this.audio.frame(r.on && !p.done ? s : null, this.avatar, Math.min(1, slow), 0, 0.3); this.bar?.set(p.tick); this.wake += dt; this.bar?.idle(r.on && !p.done && r.view !== 'free' && this.wake > 3);
  }
  /** The automatic edit: ride along on snow, then cut to a new angle for each jump. */
  private direct(cam: THREE.PerspectiveCamera, s: SimState, w: World, dt: number): void {
    const r = this.rp, c = w.course, d = -s.p.z, was = r.shot; r.shotT += dt; const big = s.mode === 'air' && s.air.kind !== 'snow' && s.air.t + s.air.landT > 1.1, soon = s.mode === 'ground' ? c.nextKicker(d, s.p.x - c.centre(d), 24) : null;
    if ((big || soon) && !['stand', 'trick'].includes(r.shot) && r.shotT > 1) { r.shot = r.n++ % 2 === 0 ? 'stand' : 'trick'; const l = soon ? { d: soon.d1 + soon.gap * 0.75, u: soon.u + soon.hw + 6.5 } : { d: -s.air.landZ - 6, u: s.air.landX - c.centre(-s.air.landZ) + 8 }; const sd = U_SIDE(this.stage) * Math.abs(l.u), x = c.centre(l.d) + sd; r.spot.set(x, c.height(x, -l.d) + 1.7, -l.d); }
    else if (s.mode === 'rail' && r.shot !== 'close' && r.shotT > 0.4) r.shot = 'close'; else if (['stand', 'trick', 'close'].includes(r.shot) && s.mode === 'ground' && !soon && s.modeT > (r.shot === 'close' ? 0.8 : 0.55)) r.shot = r.n % 3 === 2 ? 'close2' : 'chase'; else if (r.shot === 'close2' && r.shotT > 5) r.shot = 'chase';
    if (r.shot !== was) { r.shotT = 0; this.camera.cut(); }
    if (r.shot === 'stand') { const p = this.avatar.centre; cam.position.copy(r.spot); cam.up.set(0, 1, 0); const l = r.spot.distanceTo(p); this.a.copy(p); if (r.shotT === 0) this.b.copy(this.a); cam.lookAt(this.a); cam.fov = THREE.MathUtils.clamp(2 * Math.atan(4.6 / Math.max(4, l)) * 57.3, 16, 62); }
    else { this.camera.mode = r.shot === 'trick' ? 'trick' : r.shot.startsWith('close') ? 'close' : 'chase'; this.camera.update(cam, this.avatar, s, c, dt); }
    this.avatar.rig.body.hideHead(false);
  }
  /** Record what is on screen with the browser's own recorder. */
  private clip(): boolean {
    if (this.media) { this.media.stop(); return false; }
    const types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'], type = typeof MediaRecorder === 'undefined' ? undefined : types.find((t) => MediaRecorder.isTypeSupported(t)); if (!type || !this.stage.canvas.captureStream) { this.toast('This browser cannot record clips'); return false; }
    const film = this.stage.canvas.captureStream(60), sound = this.audio.record(); if (sound) film.addTrack(sound.track);
    const m = this.media = new MediaRecorder(film, { mimeType: type, videoBitsPerSecond: 14e6 }), parts: Blob[] = []; m.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); }; m.onstop = () => { this.media = null; sound?.stop(); for (const t of film.getTracks()) t.stop(); this.download(new Blob(parts, { type }), `peakline-${this.park?.def.id ?? 'clip'}.${type.includes('mp4') ? 'mp4' : 'webm'}`); }; m.start(500); return true;
  }
  private freeCamInput(c: HTMLCanvasElement): void {
    let drag = false; const on = () => this.phase === 'replay' && this.rp.view === 'free'; c.addEventListener('pointerdown', (e) => { if (on()) { drag = true; c.setPointerCapture(e.pointerId); } }); c.addEventListener('pointerup', () => { drag = false; }); c.addEventListener('pointermove', (e) => { if (drag) { this.free.yaw -= e.movementX * 0.004; this.free.pitch = Math.max(-1.5, Math.min(1.5, this.free.pitch - e.movementY * 0.004)); } });
    addEventListener('keydown', (e) => { if (on()) this.free.keys.add(e.code); }); addEventListener('keyup', (e) => this.free.keys.delete(e.code));
  }

  // ---- keeping it smooth ----
  private watchSpeed(raw: number): void {
    if (this.store.data.settings.quality !== 'auto' || (this.phase !== 'ride' && this.phase !== 'gondola') || this.paused || this.stepMode) { this.frames.length = 0; return; }
    this.frames.push(raw); if (this.frames.length < 100) return; const avg = this.frames.reduce((a, b) => a + b) / this.frames.length; this.frames.length = 0; this.autoWait--;
    if (avg > 1 / 52 && this.autoLevel < 7) { this.autoLevel++; this.autoWait = 14; this.degrade(); } else if (avg < 1 / 59 && this.autoLevel > 0 && this.autoWait <= 0) { this.autoLevel--; this.autoWait = 20; this.degrade(); }
  }
  /** Give things up in a fixed order: shafts, reflections, bloom, shadow, then sharpness. */
  private degrade(): void { const l = this.autoLevel, o = this.stage.limits; o.shafts = l < 1; o.reflection = l < 2 ? 1 : 0.5; o.bloom = l < 3 ? 1 : 0.5; o.shadow = l < 4 ? 1 : 0.5; o.ratio = l < 5 ? 1 : l === 5 ? 0.85 : l === 6 ? 0.7 : 0.55; this.stage.applyLimits(); }

  private debug(): void {
    this.debugEl = h('pre', { class: 'debug' }); this.ui.append(this.debugEl); addEventListener('keydown', (e) => { const m = /^Digit([1-6])$/.exec(e.code); if (m) { const i = Number(m[1]) - 1; this.stage.layers[i] = !this.stage.layers[i]; } });
  }
  private debugText(dt: number): void {
    const i = this.stage.renderer.info, s = this.state, names = ['1 Instancing', '2 Materials', '3 Reflections', '4 Bloom', '5 Air', '6 Grade'];
    this.debugEl!.textContent = `${names.map((n, k) => `${this.stage.layers[k] ? 'on ' : 'off'} ${n}`).join('\n')}\n${(1 / Math.max(dt, 1e-3)).toFixed(0)} fps  ${i.render.calls} draws  ${(i.render.triangles / 1000).toFixed(0)}k tris\n${this.quality()} -${this.autoLevel}  ${i.memory.geometries} geo ${i.memory.textures} tex\n${s ? `${s.mode} d=${(-s.p.z).toFixed(0)} ${(Math.hypot(s.v.x, s.v.y, s.v.z) * 3.6).toFixed(0)} km/h slip ${(s.slip * 57.3).toFixed(0)}` : ''}`;
  }
  /** Used by tests and tools: run ticks without waiting for the clock. */
  advance(seconds: number, input: InputFrame | ((s: SimState) => InputFrame)): void {
    const n = Math.round(seconds * TICK_RATE); for (let i = 0; i < n && this.state; i++) { this.tick(typeof input === 'function' ? input(this.state) : input); if (i % 2 === 1 && i > n - 90) { this.view(this.state, this.world!, 1, DT * 2, DT * 2); this.camera.update(this.stage.camera, this.avatar, this.state, this.world!.course, DT * 2); this.firstPerson(this.camera.mode, this.state); } }
  }
}
/** Stand on the sunny side of the jump. */
const U_SIDE = (s: Stage): number => (s.park && s.park.def.light.azimuth < 0 ? 1 : -1);
