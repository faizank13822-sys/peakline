/** Every menu in the game. A printed trail map, a legend beside it, and a judge's scorecard. */
import { TITLE } from '../config';
import type { Game, RideMode } from '../game';
import { ACTIONS, clashes, DEFAULT_KEYS, keyName, type Action } from '../input/input';
import type { Breakdown, RunSummary } from '../judge/judge';
import { PARKS } from '../parks/index';
import type { ParkDef } from '../parks/builder';
import { seconds, type ReplayData } from '../replay/replay';
import { BOARD_GRAB_NAMES, SKI_GRAB_NAMES } from '../rider/poses';
import { BOARDS, GOGGLES, HELMETS, JACKETS, POLES, SKIS, type Item, type Outfit } from '../rider/wardrobe';
import { CAM_MODES, CAM_NAMES } from '../camera/camera';
import { dailyFor, today } from '../save/daily';
import type { Settings } from '../save/save';
import { LESSONS } from '../school';
import { fmt, h, Nav } from './dom';
import { drawMap, MAP_H, MAP_RUNS, MAP_W, project } from './map';

const MEDAL = ['No medal', 'Bronze', 'Silver', 'Gold'];
export interface ResultInfo { park: ParkDef; mode: RideMode; run: RunSummary; medal: number; best: number; newBest: boolean; parts: Breakdown; newGoals: string[]; unlocked: string[]; contest?: { scores: number[]; index: number; best: number }; daily?: { label: string; done: boolean; best: number }; saved: boolean }

export class Screens {
  readonly el = h('div', { class: 'screens' });
  readonly nav: Nav;
  current = '';
  private pick: string; private mode: RideMode = 'free';
  constructor(private g: Game) { this.nav = new Nav((k) => g.audio.ui(k)); this.pick = g.store.data.park; }

  private show(name: string, root: HTMLElement, back: (() => void) | null, first?: HTMLElement | null): void {
    this.current = name; this.el.replaceChildren(root); root.classList.add('screen', `s-${name}`); this.nav.open(root, back, first);
  }
  close(): void { this.current = ''; this.el.replaceChildren(); this.nav.close(); }
  private btn(text: string, on: () => void, cls = 'btn', attrs: Record<string, unknown> = {}): HTMLButtonElement { return h('button', { class: cls, type: 'button', onclick: on, ...attrs }, text); }
  private go(text: string, on: () => void, cls = 'btn', attrs: Record<string, unknown> = {}): HTMLButtonElement { return this.btn(text, () => { this.g.audio.ui('ok'); on(); }, cls, attrs); }

  // ---- trail map ----
  home(): void {
    const d = this.g.store.data, root = h('div'), board = h('div', { class: 'map' }), card = h('div', { class: 'card', 'aria-live': 'polite' });
    const map = drawMap(); map.className = 'map-art'; map.setAttribute('role', 'img'); map.setAttribute('aria-label', 'Trail map of the mountain'); board.append(map);
    const signs = MAP_RUNS.map((r) => {
      const p = PARKS.find((q) => q.id === r.id); if (!p) return null;
      const [x, y] = project(...r.sign), m = d.medals[p.id] ?? 0;
      // On a touch screen the first tap shows the park and the second one rides it.
      let first = false;
      const b = h('button', { class: `sign ${r.shape} m${m}`, type: 'button', style: `left:${x / MAP_W * 100}%;top:${y / MAP_H * 100}%`, 'aria-label': `${p.name}, ${p.kind}. ${MEDAL[m]}`, 'data-park': p.id, onfocus: () => choose(p.id), onmouseenter: () => b.focus(), onpointerdown: (e: PointerEvent) => { first = e.pointerType === 'touch' && this.pick !== p.id; }, onclick: () => { this.g.audio.ui('ok'); if (first) { first = false; choose(p.id); return; } this.g.play(p.id, this.mode); } }, h('i', {}, h('b', { class: 'num' }, String(p.order))), h('span', {}, p.name));
      board.append(b); return b;
    });
    const choose = (id: string) => { this.pick = id; for (const s of signs) s?.classList.toggle('on', s.dataset.park === id); this.card(card, PARKS.find((p) => p.id === id)!); };
    const modes: [RideMode, string, string][] = [['free', 'Free Ride', 'Any park, instant restart'], ['contest', 'Contest', 'Three runs, best one counts']];
    const list = modes.map(([m, t, s]) => { const b = h('button', { class: `row ${this.mode === m ? 'on' : ''}`, type: 'button', 'aria-pressed': this.mode === m, onclick: () => { this.mode = m; for (const e of list) { e.classList.toggle('on', e === b); e.setAttribute('aria-pressed', String(e === b)); } this.card(card, PARKS.find((p) => p.id === this.pick)!); this.g.audio.ui('ok'); } }, h('b', {}, t), h('span', {}, s)); return b; });
    const gear = h('div', { class: 'seg', role: 'group', 'aria-label': 'Equipment' }, ...(['ski', 'board'] as const).map((k) => h('button', { type: 'button', class: d.discipline === k ? 'on' : '', 'aria-pressed': d.discipline === k, onclick: (e: Event) => { d.discipline = k; this.g.store.write(); this.g.redress(); const t = e.currentTarget as HTMLElement; for (const s of t.parentElement!.children) { s.classList.toggle('on', s === t); s.setAttribute('aria-pressed', String(s === t)); } this.card(card, PARKS.find((p) => p.id === this.pick)!); } }, k === 'ski' ? 'Skis' : 'Snowboard')));
    const total = PARKS.length * 3 + PARKS.reduce((n, p) => n + p.goals.length, 0), day = dailyFor(today(), PARKS);
    root.append(
      h('aside', { class: 'legend' }, h('h1', {}, TITLE), h('p', { class: 'lede' }, 'Trail map and park guide'), gear,
        h('nav', { 'aria-label': 'Ways to ride' }, ...list, this.row('Daily Run', `${day.park.name}, ${day.featured.label}`, () => this.daily()), this.row('School', `${d.school.length} of ${LESSONS.length} lessons done`, () => this.school())),
        h('nav', { class: 'minor', 'aria-label': 'More' }, this.row('Locker', '', () => this.g.openLocker()), this.row('Replays', '', () => void this.replays()), this.row('Settings', '', () => this.settings(() => this.home()))),
        h('p', { class: 'earned' }, h('b', { class: 'num' }, `${this.g.store.earned()}`), ` of ${total} medals and goals`), this.g.store.problem ? h('p', { class: 'warn' }, this.g.store.problem) : null),
      board, card);
    this.show('home', root, null, signs.find((s) => s?.dataset.park === this.pick) ?? signs[0]);
    choose(this.pick);
  }
  private row(t: string, s: string, on: () => void): HTMLButtonElement { return h('button', { class: 'row', type: 'button', onclick: () => { this.g.audio.ui('ok'); on(); } }, h('b', {}, t), s ? h('span', {}, s) : null); }
  private card(el: HTMLElement, p: ParkDef): void {
    const d = this.g.store.data, key = `${p.id}:${d.discipline}`, best = d.bests[key]?.score ?? 0, medal = d.medals[p.id] ?? 0;
    el.replaceChildren(h('div', { class: 'about' }, h('span', { class: 'kind' }, `${p.kind}, ${p.place.toLowerCase()}`), h('h2', {}, p.name), h('p', {}, p.blurb)),
      h('div', { class: 'medals' }, ...[0, 1, 2].map((i) => h('div', { class: medal > i ? 'got' : '' }, h('i', { class: `coin c${i + 1}` }), h('span', { class: 'num' }, fmt(p.medals[i])), h('small', {}, MEDAL[i + 1])))),
      h('ul', { class: 'goals' }, ...p.goals.map((g) => h('li', { class: d.goals.includes(`${p.id}:${g.id}`) ? 'done' : '' }, g.text))),
      h('footer', {}, h('div', {}, h('small', {}, 'Your best'), h('b', { class: 'num' }, best ? fmt(best) : 'None yet')), this.go(this.mode === 'contest' ? 'Start contest' : 'Ride', () => this.g.play(p.id, this.mode), 'btn main')));
  }

  // ---- daily and school ----
  daily(): void {
    const d = this.g.store.data, t = today(), { park, featured } = dailyFor(t, PARKS), mine = d.daily.date === t ? d.daily : null;
    const nice = new Date(`${t}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    this.show('sheet', h('div', {}, h('section', { class: 'paper' }, h('span', { class: 'kind' }, nice), h('h2', {}, 'Daily Run'), h('dl', {}, h('dt', {}, 'Park'), h('dd', {}, park.name), h('dt', {}, 'Featured trick'), h('dd', {}, featured.label), h('dt', {}, 'Best today'), h('dd', { class: 'num' }, mine?.best ? fmt(mine.best) : 'Not ridden yet')),
      h('p', {}, `Your first clean ${featured.label} of the run pays double. Daily scores are kept apart from your park records.`), h('div', { class: 'actions' }, this.go('Ride today’s run', () => this.g.play(park.id, 'daily'), 'btn main', { 'data-first': true }), this.go('Back', () => this.home())))), () => this.home());
  }
  school(): void {
    const done = this.g.store.data.school;
    this.show('sheet', h('div', {}, h('section', { class: 'paper wide' }, h('span', { class: 'kind' }, 'Learn by doing'), h('h2', {}, 'School'), h('ol', { class: 'lessons' }, ...LESSONS.map((l, i) => h('li', {}, h('button', { class: `row ${done.includes(l.id) ? 'done' : ''}`, type: 'button', 'data-first': i === Math.min(done.length, LESSONS.length - 1), onclick: () => { this.g.audio.ui('ok'); this.g.lesson(i); } }, h('b', {}, l.name), h('span', {}, done.includes(l.id) ? 'Done' : l.about))))), h('div', { class: 'actions' }, this.go('Back', () => this.home())))), () => this.home());
  }

  // ---- pause and results ----
  pause(): void {
    const g = this.g, cam = this.choice('Camera', CAM_MODES.map((m) => [m, CAM_NAMES[m]]), g.camera.mode, (m) => g.setCamera(m));
    this.show('pause', h('div', {}, h('section', { class: 'paper slim' }, h('h2', {}, 'Paused'), h('div', { class: 'stack' }, this.go('Resume', () => g.resume(), 'btn main', { 'data-first': true }), g.replaying ? null : this.go('Restart', () => g.restart()), cam, this.go('Settings', () => this.settings(() => this.pause())), this.go(g.replaying ? 'Close replay' : 'Quit to map', () => g.quit())), g.replaying ? null : h('p', { class: 'fine' }, 'Restarting or quitting drops this run. Only runs that cross the line are saved.'))), () => g.resume());
  }
  results(r: ResultInfo): void {
    const parts: [string, number][] = [['Difficulty', r.parts.difficulty], ['Amplitude', r.parts.amplitude], ['Execution', r.parts.execution], ['Variety', r.parts.variety], ['Flow', r.parts.flow]], top = [...r.run.tricks].sort((a, b) => b.points - a.points).slice(0, 3), long = r.run.lines.filter((l) => l.outcome !== 'crash').sort((a, b) => b.links - a.links || b.points - a.points)[0], c = r.contest, more = c && c.index < 2;
    const judge = parts.reduce((n, [, v]) => n + v, 0);
    this.show('results', h('div', {}, h('section', { class: 'paper score' },
      h('header', {}, h('div', {}, h('span', { class: 'kind' }, c ? `Contest, run ${c.index + 1} of 3` : r.mode === 'daily' ? 'Daily Run' : 'Free Ride'), h('h2', {}, r.park.name)), h('div', { class: `stamp m${r.medal}` }, MEDAL[r.medal])),
      h('div', { class: 'total' }, h('b', { class: 'num' }, fmt(r.run.score)), h('span', {}, r.newBest ? 'New personal best' : r.best ? `Personal best ${fmt(r.best)}` : 'First run here')),
      c ? h('ol', { class: 'runs num' }, ...[0, 1, 2].map((i) => h('li', { class: c.scores[i] !== undefined && c.scores[i] === c.best ? 'best' : '' }, c.scores[i] === undefined ? 'Run to come' : fmt(c.scores[i])))) : null,
      h('div', { class: 'cols' },
        h('div', {}, h('h3', {}, 'Judges', h('span', { class: 'num' }, `${judge.toFixed(1)} / 100`)), h('table', { class: 'parts' }, ...parts.map(([n, v]) => h('tr', {}, h('th', {}, n), h('td', {}, h('i', { style: `width:${v * 5}%` })), h('td', { class: 'num' }, v.toFixed(1)))))),
        h('div', {}, h('h3', {}, 'Best tricks'), top.length ? h('ol', { class: 'tricks' }, ...top.map((t) => h('li', {}, h('span', {}, t.name), h('b', { class: 'num' }, fmt(t.points))))) : h('p', { class: 'fine' }, 'Nothing landed yet. Hold a direction as you leave a lip to spin.'),
          h('h3', {}, 'Longest line'), long ? h('p', { class: 'long' }, `${long.names.join(', ')}`, h('b', { class: 'num' }, `${long.links} ${long.links === 1 ? 'link' : 'links'}, ${fmt(long.points)}`)) : h('p', { class: 'fine' }, 'No lines yet.'))),
      r.daily ? h('p', { class: 'note' }, r.daily.done ? `Featured ${r.daily.label} landed clean. Paid double.` : `Featured trick still open: a clean ${r.daily.label}.`) : null,
      r.newGoals.length ? h('ul', { class: 'fresh' }, ...r.newGoals.map((t) => h('li', {}, t))) : null, r.unlocked.length ? h('p', { class: 'note' }, `Unlocked in the locker: ${r.unlocked.join(', ')}`) : null,
      !r.saved ? h('p', { class: 'warn' }, this.g.store.problem) : null,
      h('div', { class: 'actions' }, this.go(more ? `Start run ${c.index + 2}` : c ? 'New contest' : 'Ride again', () => this.g.again(), 'btn main', { 'data-first': true }), this.go('Replay', () => this.g.watchLast()), this.go('Park map', () => this.g.quit())))), () => this.g.quit());
  }

  // ---- replays ----
  async replays(): Promise<void> {
    const all = (await this.g.replays.all()).sort((a, b) => b.date - a.date), runs = all.filter((r) => r.id.startsWith('run-')), best = all.filter((r) => r.id.startsWith('best-'));
    const line = (r: ReplayData) => h('li', {}, h('button', { class: 'row', type: 'button', onclick: () => { this.g.audio.ui('ok'); this.g.watch(r); } }, h('b', {}, PARKS.find((p) => p.id === r.park)?.name ?? r.park), h('span', {}, `${fmt(r.score)} points${r.bestTrick ? `, ${r.bestTrick}` : ''}`), h('small', { class: 'num' }, `${clock(seconds(r.ticks))}, ${new Date(r.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`)));
    this.show('sheet', h('div', {}, h('section', { class: 'paper wide' }, h('h2', {}, 'Replays'), all.length ? null : h('p', {}, 'Finish a run and it will appear here. The last five are kept, plus your best in every park.'),
      runs.length ? h('h3', {}, 'Last five runs') : null, runs.length ? h('ul', { class: 'lessons' }, ...runs.map(line)) : null, best.length ? h('h3', {}, 'Best runs') : null, best.length ? h('ul', { class: 'lessons' }, ...best.map(line)) : null, h('div', { class: 'actions' }, this.go('Back', () => this.home(), 'btn')))), () => this.home());
  }
  /** Player controls over a running replay. */
  replayBar(info: { ticks: number; warn: string }, on: { play: () => boolean; seek: (f: number) => void; speed: (n: number) => void; view: (v: string) => void; clip: () => boolean; close: () => void }): { set: (t: number) => void; idle: (hide: boolean) => void } {
    const time = h('span', { class: 'num time' }, '0:00'), bar = h('input', { type: 'range', min: 0, max: 1000, step: 5, value: 0, 'aria-label': 'Position in the run', 'data-jump': 4 }) as HTMLInputElement;
    bar.addEventListener('input', () => on.seek(Number(bar.value) / 1000));
    const play = this.btn('Pause', () => { play.textContent = on.play() ? 'Pause' : 'Play'; }, 'btn', { 'data-first': true }), clip = this.btn('Record clip', () => { clip.textContent = on.clip() ? 'Stop and save' : 'Record clip'; });
    const root = h('div', {}, h('div', { class: 'player' }, info.warn ? h('p', { class: 'warn' }, info.warn) : null, h('div', { class: 'track' }, bar, time), h('div', { class: 'tools' }, play, this.choice('Speed', [['0.25', 'Quarter'], ['0.5', 'Half'], ['1', 'Normal'], ['2', 'Double']], '1', (v) => on.speed(Number(v))), this.choice('View', [['auto', 'Auto edit'], ['chase', 'Chase'], ['close', 'Close'], ['trick', 'Trick cam'], ['first', 'First person'], ['free', 'Free camera']], 'auto', on.view), clip, this.btn('Close', on.close)), h('p', { class: 'fine freehelp' }, 'Free camera: drag to look, W A S D to move, Q and E for down and up.')));
    this.show('replay', root, on.close);
    return { set: (t) => { if (document.activeElement !== bar || !bar.matches(':active')) bar.value = String(Math.round(t / info.ticks * 1000)); time.textContent = `${clock(seconds(t))} / ${clock(seconds(info.ticks))}`; root.dataset.view = root.dataset.view ?? 'auto'; }, idle: (hide) => root.classList.toggle('idle', hide) };
  }

  // ---- locker ----
  locker(): void {
    const d = this.g.store.data, n = this.g.store.earned(), root = h('div'), redraw = (keep: string) => { this.locker(); root.isConnected || this.el.querySelector<HTMLElement>(`[data-key="${keep}"]`)?.focus(); };
    const line = <T>(label: string, key: keyof Outfit, list: Item<T>[]) => {
      const cur = list.findIndex((i) => i.id === d.outfit[key]), it = list[Math.max(0, cur)], next = list.find((i) => i.need > n);
      const e = h('button', { class: 'choose', type: 'button', 'data-choice': '', 'data-key': key }, h('span', {}, label), h('b', {}, it.name), h('small', {}, next ? `${list.filter((i) => i.need <= n).length} of ${list.length} open, next at ${next.need}` : 'All open'));
      const step = (s: number) => { const open = list.filter((i) => i.need <= n), k = open.findIndex((i) => i.id === d.outfit[key]); d.outfit[key] = open[(k + s + open.length) % open.length].id; this.g.store.write(); this.g.redress(); redraw(key); };
      e.addEventListener('choose', (x) => step((x as CustomEvent<number>).detail)); e.addEventListener('click', () => step(1)); return e;
    };
    const ski = d.discipline === 'ski', names = ski ? SKI_GRAB_NAMES : BOARD_GRAB_NAMES, grabs = d.grabs[ski ? 'ski' : 'board'];
    const grab = (i: 0 | 1 | 2) => this.choice(`Grab on ${this.g.input.label((['grab1', 'grab2', 'grab3'] as const)[i])}`, names.map((q) => [q, q]), grabs[i], (v) => { const j = grabs.indexOf(v); if (j >= 0 && j !== i) grabs[j] = grabs[i]; grabs[i] = v; this.g.store.write(); this.g.showGrab(v); redraw(`g${i}`); }, `g${i}`);
    const slots = h('div', { class: 'slots' }, ...[0, 1, 2].map((i) => h('div', {}, h('span', {}, `Outfit ${i + 1}`), this.btn('Wear', () => { const o = d.outfits[i]; if (o) { d.outfit = { ...o }; this.g.store.write(); this.g.redress(); this.locker(); } }, 'btn small', { disabled: !d.outfits[i] }), this.btn('Save', () => { d.outfits[i] = { ...d.outfit }; this.g.store.write(); this.locker(); }, 'btn small'))));
    root.append(h('section', { class: 'paper side' }, h('h2', {}, 'Locker'), h('p', { class: 'fine' }, `${n} medals and goals earned. Every one opens something new.`),
      this.choice('Ride on', [['ski', 'Skis'], ['board', 'Snowboard']], d.discipline, (v) => { d.discipline = v; this.g.store.write(); this.g.redress(); redraw('disc'); }, 'disc'), ski ? null : this.choice('Stance', [['0', 'Regular'], ['1', 'Goofy']], d.goofy ? '1' : '0', (v) => { d.goofy = v === '1'; this.g.store.write(); this.g.redress(); redraw('stance'); }, 'stance'),
      line('Outfit', 'jacket', JACKETS), line('Helmet', 'helmet', HELMETS), line('Goggles', 'goggles', GOGGLES), ski ? line('Skis', 'ski', SKIS) : line('Board', 'board', BOARDS), ski ? line('Poles', 'poles', POLES) : null, h('h3', {}, 'Grabs'), grab(0), grab(1), grab(2), h('h3', {}, 'Saved outfits'), slots, h('div', { class: 'actions' }, this.go('Back to map', () => this.g.closeLocker(), 'btn main'))));
    this.show('locker', root, () => this.g.closeLocker());
  }

  // ---- settings ----
  private choice<T extends string>(label: string, opts: [T, string][], value: T, on: (v: T) => void, key = ''): HTMLButtonElement {
    let i = Math.max(0, opts.findIndex(([v]) => v === value)); const b = h('b', {}, opts[i][1]), e = h('button', { class: 'choose', type: 'button', 'data-choice': '', 'data-key': key, 'aria-label': `${label}: ${opts[i][1]}` }, h('span', {}, label), b);
    const step = (s: number) => { i = (i + s + opts.length) % opts.length; b.textContent = opts[i][1]; e.setAttribute('aria-label', `${label}: ${opts[i][1]}`); on(opts[i][0]); };
    e.addEventListener('choose', (x) => step((x as CustomEvent<number>).detail)); e.addEventListener('click', () => step(1)); return e;
  }
  private slider(label: string, value: number, min: number, max: number, on: (v: number) => void, show: (v: number) => string = (v) => `${Math.round(v * 100)}%`): HTMLElement {
    const out = h('output', { class: 'num' }, show(value)), i = h('input', { type: 'range', min, max, step: 0.05, value, 'aria-label': label }) as HTMLInputElement; i.addEventListener('input', () => { const v = Number(i.value); out.textContent = show(v); on(v); }); return h('label', { class: 'slide' }, h('span', {}, label), i, out);
  }
  settings(back: () => void, tab = 'Ride'): void {
    const g = this.g, s = g.store.data.settings, save = () => { g.store.write(); g.applySettings(); }, yes = (label: string, k: { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings]) => this.choice(label, [['1', 'On'], ['0', 'Off']], s[k] ? '1' : '0', (v) => { (s[k] as boolean) = v === '1'; save(); });
    const tabs = ['Ride', 'Controls', 'Picture', 'Sound', 'Data'], body = h('div', { class: 'body' });
    if (tab === 'Ride') body.append(this.choice('Landing help', [['off', 'Off'], ['normal', 'Normal'], ['high', 'High']], s.help, (v) => { s.help = v; save(); }), this.choice('Camera', CAM_MODES.map((m) => [m, CAM_NAMES[m]]), s.camera, (v) => { s.camera = v; save(); }), yes('Race my best run as a ghost', 'ghost'), yes('Show the HUD', 'hud'), this.slider('HUD size', s.hudScale, 0.7, 1.5, (v) => { s.hudScale = v; save(); }), this.choice('Speed in', [['kmh', 'km/h'], ['mph', 'mph']], s.speedUnit, (v) => { s.speedUnit = v; save(); }), yes('Colour-blind safe landing colours', 'safeColors'), h('p', { class: 'fine' }, 'Landing help eases the last part of a turn into place. A change applies from the next run and is stored with scores and replays.'));
    if (tab === 'Picture') body.append(this.choice('Quality', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], s.quality, (v) => { s.quality = v; save(); }), this.slider('Resolution', s.scale, 0.5, 1, (v) => { s.scale = v; save(); }), this.slider('Field of view', s.fov, 0.8, 1.25, (v) => { s.fov = v; save(); }), this.slider('Camera motion', s.motion, 0, 1.5, (v) => { s.motion = v; save(); }), this.slider('Camera shake', s.shake, 0, 1.5, (v) => { s.shake = v; save(); }), yes('Reduced motion', 'reduced'), h('p', { class: 'fine' }, 'Auto starts at Medium and gives up light shafts, then reflections, glow, shadows and sharpness, only as far as it has to. A new quality level loads with the next park.'));
    if (tab === 'Sound') body.append(this.slider('Everything', s.master, 0, 1, (v) => { s.master = v; save(); }), this.slider('Riding', s.effects, 0, 1, (v) => { s.effects = v; save(); }), this.slider('Mountain', s.ambience, 0, 1, (v) => { s.ambience = v; save(); }), this.slider('Music', s.music, 0, 1, (v) => { s.music = v; save(); }), h('p', { class: 'fine' }, 'The game ships without music. Tracks listed in public/music/tracks.json will play here.'));
    if (tab === 'Controls') this.controls(body, () => { save(); this.settings(back, 'Controls'); });
    if (tab === 'Data') {
      const file = h('input', { type: 'file', accept: '.json,application/json', class: 'gone', tabindex: -1 }) as HTMLInputElement, msg = h('p', { class: 'fine', role: 'status' }, 'A save file holds settings, scores, medals and outfits. Replays stay in this browser.');
      file.addEventListener('change', () => { const f = file.files?.[0]; if (!f) return; void f.text().then((t) => { try { g.store.import(t); g.applySettings(); g.redress(); msg.textContent = 'Save file loaded.'; } catch (e) { msg.textContent = `That file could not be loaded. ${(e as Error).message}`; } }); });
      let sure = false; const wipe = this.btn('Erase all progress', () => { if (!sure) { sure = true; wipe.textContent = 'Press again to erase everything'; return; } g.erase(); msg.textContent = 'Progress erased.'; wipe.textContent = 'Erase all progress'; sure = false; }, 'btn danger');
      body.append(this.btn('Export save file', () => g.download(new Blob([g.store.export()], { type: 'application/json' }), `peakline-save-${today()}.json`)), this.btn('Import save file', () => file.click()), wipe, file, msg);
    }
    const bar = h('div', { class: 'tabs', role: 'tablist' }, ...tabs.map((t) => this.btn(t, () => this.settings(back, t), t === tab ? 'on' : '', { role: 'tab', 'aria-selected': t === tab, 'data-first': t === tab })));
    this.show('sheet', h('div', {}, h('section', { class: 'paper wide' }, h('h2', {}, 'Settings'), bar, body, h('div', { class: 'actions' }, this.go('Done', back, 'btn main')))), back);
    this.onTab = (d) => this.settings(back, tabs[(tabs.indexOf(tab) + d + tabs.length) % tabs.length]);
  }
  private onTab: ((d: number) => void) | null = null;
  tab(d: number): void { if (this.current === 'sheet' && this.el.querySelector('.tabs')) this.onTab?.(d); }
  private controls(body: HTMLElement, redraw: () => void): void {
    const g = this.g, k = g.input.keys, bad = clashes(k), names = Object.fromEntries(ACTIONS) as Record<Action, string>;
    if (bad.size) body.append(h('p', { class: 'warn', role: 'alert' }, [...bad].map(([c, a]) => `${keyName(c)} is used for ${a.map((x) => names[x].toLowerCase()).join(' and ')}.`).join(' ')));
    body.append(h('div', { class: 'keys' }, ...ACTIONS.map(([a, n]) => { const b = this.btn(k[a].map(keyName).join(' or '), () => { b.textContent = 'Press a key'; b.classList.add('wait'); g.input.capture = (c) => { if (c !== 'Escape' || a === 'pause') k[a] = [c]; g.store.data.settings.keys = k; redraw(); this.el.querySelector<HTMLElement>(`[data-key="${a}"]`)?.focus(); }; }, `key ${k[a].some((c) => bad.has(c)) ? 'bad' : ''}`, { 'data-key': a, 'aria-label': `${n}: ${k[a].map(keyName).join(' or ')}` }); return h('div', {}, h('span', {}, n), b); })),
      this.btn('Reset to defaults', () => { g.input.keys = structuredClone(DEFAULT_KEYS); g.store.data.settings.keys = g.input.keys; redraw(); }), h('p', { class: 'fine' }, 'Gamepad: left stick steers and spins, right stick flips, A loads and pops, X Y B grab, triggers tuck and brake, LB butters, RB slows time, D-pad up hikes.'));
  }
}
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
