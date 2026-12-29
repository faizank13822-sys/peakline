/** Everything people built on the mountain: rails, gates, lift, lamps, the village, and the air around them. */
import * as THREE from 'three';
import { TITLE, type QUALITY } from '../config';
import type { At, Park } from '../parks/builder';
import { hash2, rng } from '../sim/math';
import type { Course, Form, Rail } from '../sim/surface';
import { fuse, G, Kit, materials } from './kit';
import { Mirror } from './mirror';
import { hook, inject, NOISE_GLSL, U } from './shared';
import { asTexture, canvas, metalRough, puffMap, softDot } from './textures';

interface Pool { x: number; z: number; w: number; l: number; color: THREE.Color }
export interface Lamp { p: THREE.Vector3; color: THREE.Color; power: number; reach: number }
const V = THREE.Vector3;

export class Props {
  readonly group = new THREE.Group();
  /** Repeated scenery (layer 1) and light in the air (layer 5) can be switched off for debugging. */
  readonly dressing = new THREE.Group();
  readonly air = new THREE.Group();
  readonly lamps: Lamp[] = [];
  private mirrors: Mirror[] = [];
  private movers: ((dt: number, t: number) => void)[] = [];
  private t = 0;
  private c: Course;
  private poolT = 0;
  hideInMirror: THREE.Object3D[] = []; private out: THREE.Object3D[] = [];
  /** Shutters, icicles and railings: left out beyond the distance where they are a pixel or two. */
  private trim = new THREE.Group(); private closeUps: { g: THREE.Group; whole: THREE.Group; at: THREE.Vector3; r: number }[] = [];

  constructor(readonly park: Park, readonly q: (typeof QUALITY)['low']) {
    this.c = park.course;
    this.group.add(this.dressing, this.air);
    const s = park.def.scenery;
    this.rails(); this.gate(); this.finish(); this.markers();
    if (s.lift !== undefined) this.lift(s.lift);
    if (s.lamps) for (const l of s.lamps) this.lampRow(l);
    if (s.village) this.village();
    if (s.startTower) this.tower();
    for (const g of s.snowGuns ?? []) this.snowGun(g);
    if (s.lake) this.lake();
    this.parkFences();
    this.lampParts();
    if (s.crystals > 0) this.motes(Math.round(q.snowfall * 0.7 * s.crystals), true);
    if (s.snowfall > 0) this.motes(Math.round(q.snowfall * s.snowfall), false);
  }
  private y(u: number, d: number): number { return this.c.height(this.c.centre(d) + u, -d); }
  private on(u: number, d: number, lift = 0): THREE.Vector3 { return new V(this.c.centre(d) + u, this.y(u, d) + lift, -d); }
  /** Placement for an upright prop facing down the run. */
  private place(u: number, d: number, yaw = 0, s = 1, sink = 0): THREE.Matrix4 {
    return new THREE.Matrix4().compose(this.on(u, d, -sink), new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), yaw), new V(s, s, s));
  }

  // ---- rails ----
  private rails(): void {
    const k = new Kit(), m = materials(), g = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: '#c3cbd0', metalness: 1, roughness: 0.34, roughnessMap: metalRough(), envMapIntensity: 1.5 });
    const paint = ['#d8452a', '#2f7f8c', '#e3a637', '#51437a'];
    this.c.rails.forEach((r, i) => {
      const curve = (dy: number, dx = 0) => new THREE.CurvePath<THREE.Vector3>() && r.pts.map((p) => new V(p.x + dx, p.y + dy, p.z));
      const tube = (pts: THREE.Vector3[], rad: number, mat: THREE.Material) => { for (let q = 1; q < pts.length; q++) { const a = pts[q - 1], b = pts[q], l = a.distanceTo(b), c = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, l + rad, 14), mat); c.position.copy(a).add(b).multiplyScalar(0.5); c.quaternion.setFromUnitVectors(new V(0, 1, 0), b.clone().sub(a).normalize()); c.castShadow = c.receiveShadow = true; g.add(c); } };
      if (r.look === 'box') this.boxRail(r, g, steel, paint[i % 4]);
      else if (r.look === 'log') {
        const bark = m.darkwood; tube(curve(-0.14), 0.15, bark);
        for (const p of [r.pts[0], r.pts[r.pts.length - 1]]) k.at(p.x, p.y, p.z).put(G.cyl(), 'wood', 0.5, 0.5, 0.5, 0, -0.42, 0, Math.PI / 2);
      } else {
        tube(curve(-0.035), 0.036, steel);
        if (r.look === 'rail') tube(curve(-0.2), 0.022, new THREE.MeshStandardMaterial({ color: paint[i % 4], roughness: 0.45, metalness: 0.3 }));
        if (r.look === 'balcony') tube(curve(-0.62), 0.03, m.darkwood);
      }
      const n = Math.max(2, Math.round(r.total / (r.look === 'balcony' ? 0.55 : 3.4)));
      for (let q = 0; q <= n; q++) {
        const at = r.total * Math.min(0.995, Math.max(0.005, q / n)); let j = 1; while (j < r.cum.length - 1 && r.cum[j] < at) j++;
        const t = (at - r.cum[j - 1]) / (r.cum[j] - r.cum[j - 1]), a = r.pts[j - 1], b = r.pts[j], x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t;
        if (r.look === 'balcony') k.at(0, 0, 0).bar('darkwood', { x, y: y - 0.05, z }, { x, y: y - 0.66, z }, 0.018);
        else if (r.look === 'rail') { const gy = this.c.height(x, z) - 0.25; k.at(0, 0, 0).bar('dark', { x, y: y - 0.05, z }, { x, y: gy, z }, 0.032); k.box('dark', 0.34, 0.03, 0.2, x, gy + 0.27, z); }
      }
    });
    fuse(g); k.build(g); this.group.add(g);
  }
  private boxRail(r: Rail, g: THREE.Group, steel: THREE.Material, color: string): void {
    const top = new THREE.MeshStandardMaterial({ color, roughness: 0.42, roughnessMap: metalRough() });
    for (let q = 1; q < r.pts.length; q++) {
      const a = new V(r.pts[q - 1].x, r.pts[q - 1].y, r.pts[q - 1].z), b = new V(r.pts[q].x, r.pts[q].y, r.pts[q].z), l = a.distanceTo(b), quat = new THREE.Quaternion().setFromUnitVectors(new V(0, 0, -1), b.clone().sub(a).normalize()), mid = a.add(b).multiplyScalar(0.5);
      const add = (w: number, h: number, x: number, y: number, m: THREE.Material) => { const c = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m); c.quaternion.copy(quat); c.position.copy(mid).add(new V(x, y, 0).applyQuaternion(quat)); c.castShadow = c.receiveShadow = true; g.add(c); };
      add(r.half * 2, 0.05, 0, -0.025, top); add(0.05, 0.06, -r.half, -0.022, steel); add(0.05, 0.06, r.half, -0.022, steel); add(r.half * 1.8, 0.62, 0, -0.36, materials().darkwood);
    }
  }

  // ---- start and finish ----
  private sign(text: string, w: number, h: number, sub = '', dark = false): THREE.Mesh {
    const [c, g] = canvas(1024, Math.round(1024 * h / w)), H = c.height;
    g.fillStyle = dark ? '#0E2A33' : '#E4572E'; g.fillRect(0, 0, 1024, H);
    g.globalAlpha = 0.28; g.strokeStyle = '#FFE9D2'; g.lineWidth = 2;
    for (let k = 0; k < 14; k++) { g.beginPath(); for (let x = 0; x <= 1024; x += 16) g.lineTo(x, H * (0.15 + k * 0.09) - Math.max(0, 1 - Math.abs(x - 720) / 300) * (90 - k * 5) - Math.max(0, 1 - Math.abs(x - 330) / 220) * (52 - k * 3)); g.stroke(); }
    g.globalAlpha = 1; g.fillStyle = '#FFE9D2'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `600 ${H * (sub ? 0.5 : 0.62)}px "Barlow Condensed", sans-serif`; (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${H * 0.09}px`; g.fillText(text, 512, H * (sub ? 0.42 : 0.54));
    if (sub) { g.font = `500 ${H * 0.17}px "Barlow Condensed", sans-serif`; g.fillText(sub, 512, H * 0.8); }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: asTexture(c, true, false), roughness: 0.75 }));
    m.castShadow = true; return m;
  }
  private gate(): void {
    const d = this.c.startD, k = new Kit(), p = this.on(0, d + 0.6); k.at(p.x, p.y, p.z);
    if (this.c.steep(d + 4) > 0.33) {
      // Steep starts get an open gate, so the drop is in full view.
      for (const s of [-1, 1]) k.put(G.cyl(), 'red', 0.09, 1.15, 0.09, s * 0.62, 0.45, 0.1).put(G.ball(), 'amber', 0.13, 0.13, 0.13, s * 0.62, 1.06, 0.1).box('darkwood', 0.16, 1.5, 0.16, s * 2.6, 0.4, 0.3).box('wood', 0.06, 0.62, 1.5, s * 2.6, 0.75, 1.05);
      k.build(this.dressing);
      this.flags([2.9, 5.4, 7.9].flatMap((u) => [this.place(u, d, 0), this.place(-u, d, Math.PI)]), '#E4572E');
      return;
    }
    for (const s of [-1, 1]) {
      k.box('darkwood', 0.24, 3.7, 0.24, s * 2.3, 1.6, 0.6).box('darkwood', 0.24, 3.7, 0.24, s * 2.3, 1.6, 3.4).box('wood', 0.09, 1.0, 2.9, s * 2.3, 0.55, 2).box('darkwood', 0.16, 0.16, 3.1, s * 2.3, 1.1, 2);
      k.put(G.cyl(), 'red', 0.09, 1.15, 0.09, s * 0.62, 0.45, 0.1); k.put(G.ball(), 'amber', 0.13, 0.13, 0.13, s * 0.62, 1.06, 0.1);
    }
    k.box('darkwood', 5.2, 0.24, 0.26, 0, 3.38, 0.6).box('darkwood', 5.2, 0.24, 0.26, 0, 3.38, 3.4);
    for (const s of [-1, 1]) k.box('wood', 3.05, 0.1, 3.9, s * 1.36, 3.95, 2, 0, 0, -s * 0.4).box('snow', 3.0, 0.26, 3.8, s * 1.38, 4.11, 2, 0, 0, -s * 0.4);
    k.put(G.gable(), 'wood', 4.9, 1.05, 0.08, 0, 3.42, 3.5);
    k.box('lamp', 0.16, 0.1, 0.16, -1.9, 3.2, 0.9).box('lamp', 0.16, 0.1, 0.16, 1.9, 3.2, 0.9);
    k.build(this.dressing);
    this.lamp(new V(p.x, p.y + 3, p.z + 1), '#ffbe78', 5, 9, false);
    const s = this.sign(TITLE, 3.6, 0.62); s.position.set(p.x, p.y + 3.42, p.z + 0.46); s.rotation.y = Math.PI; this.dressing.add(s);
    const s2 = s.clone(); s2.position.z = p.z + 3.55; s2.rotation.y = 0; this.dressing.add(s2);
  }
  private finish(): void {
    const c = this.c, d = c.finish, w = Math.min(8.5, c.shape.half(d) * 0.75), k = new Kit(), L = this.on(-w, d), R = this.on(w, d), top = Math.max(L.y, R.y) + 5.6;
    const truss = (a: THREE.Vector3, b: THREE.Vector3) => {
      const dir = b.clone().sub(a), l = dir.length(), n = Math.round(l / 0.7); dir.normalize();
      const s1 = Math.abs(dir.y) > 0.7 ? new V(1, 0, 0) : new V(0, 1, 0), s2 = new V().crossVectors(dir, s1), o = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => s1.clone().multiplyScalar(i * 0.17).addScaledVector(s2, j * 0.17));
      k.at(0, 0, 0); for (const q of o) k.bar('steel', a.clone().add(q), b.clone().add(q), 0.024);
      for (let i = 0; i < n; i++) { const p = a.clone().addScaledVector(dir, l * i / n), e = a.clone().addScaledVector(dir, l * (i + 1) / n); for (let q = 0; q < 4; q++) k.bar('steel', p.clone().add(o[q]), e.clone().add(o[(q + 1) % 4]), 0.012); }
    };
    truss(new V(L.x, L.y - 0.6, L.z), new V(L.x, top, L.z)); truss(new V(R.x, R.y - 0.6, R.z), new V(R.x, top, R.z)); truss(new V(L.x, top, L.z), new V(R.x, top, R.z));
    for (const p of [L, R]) k.at(p.x, p.y, p.z).put(G.soft(), 'snow', 1.7, 0.9, 1.7, 0, 0.1, 0);
    k.build(this.dressing);
    const s = this.sign('FINISH', w * 1.35, w * 0.19, this.park.def.name.toUpperCase(), true); s.position.set((L.x + R.x) / 2, top - 0.95, L.z); this.dressing.add(s); const s2 = s.clone(); s2.rotation.y = Math.PI; this.dressing.add(s2);
    this.lamp(new V(L.x + 0.5, top - 0.2, L.z + 0.3), '#ffd9a8', 8, 16); this.lamp(new V(R.x - 0.5, top - 0.2, R.z + 0.3), '#ffd9a8', 8, 16);
    // The line itself runs the whole width of the course, so nobody can ski around it.
    const b = c.shape.bound, pos: number[] = [], idx: number[] = [], uv: number[] = [], n = Math.ceil(b * 2);
    for (let i = 0; i <= n; i++) { const u = -b + 2 * b * i / n; for (const e of [0, 0.7]) { const p = this.on(u, d + e, 0.035); pos.push(p.x, p.y, p.z); uv.push(u, e); } if (i) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const line = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#c93a1d', roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide })); line.receiveShadow = true; this.group.add(line);
    const f: THREE.Matrix4[] = []; for (let u = w + 4; u < b; u += 5) f.push(this.place(u, d, 0), this.place(-u, d, 0));
    this.flags(f, '#E4572E');
  }

  // ---- edges of the run ----
  private markers(): void {
    const c = this.c, a: THREE.Matrix4[] = [], b: THREE.Matrix4[] = [], ends = c.finish;
    if (this.park.def.scenery.village) return;
    for (let d = 14, i = 0; d < ends; d += 16, i++) for (const s of [-1, 1]) {
      const u = s * (c.shape.half(d) + 0.7);
      if (c.pipes.some((p) => d > p.d0 - 20 && d < p.d1 + 10)) continue;
      if (c.obstacles.some((o) => Math.abs(-o.z - d) < 2 && Math.abs(o.x - c.centre(d) - u) < 1.6)) continue;
      const m = this.place(u, d, 0, 1, 0.2).multiply(new THREE.Matrix4().makeRotationZ((hash2(i, s, 3) - 0.5) * 0.14)); (s < 0 ? a : b).push(m);
    }
    new Kit().at(0, 0, 0).put(G.thin(), 'red', 0.045, 2.1, 0.045, 0, 1.05, 0).put(G.cyl(), 'red', 0.3, 0.035, 0.3, 0, 1.86, 0, Math.PI / 2).put(G.cyl(), 'snow', 0.18, 0.04, 0.18, 0, 1.86, 0, Math.PI / 2).instance(this.dressing, a, false);
    new Kit().at(0, 0, 0).put(G.thin(), 'dark', 0.045, 2.1, 0.045, 0, 1.05, 0).put(G.cyl(), 'amber', 0.3, 0.035, 0.3, 0, 1.86, 0, Math.PI / 2).put(G.cyl(), 'snow', 0.18, 0.04, 0.18, 0, 1.86, 0, Math.PI / 2).instance(this.dressing, b, false);
  }
  /** Tall cloth flags that ripple in the wind. */
  private flags(at: THREE.Matrix4[], color: string): void {
    if (!at.length) return;
    new Kit().at(0, 0, 0).put(G.thin(), 'dark', 0.04, 3.4, 0.04, 0, 1.6, 0).instance(this.dressing, at, false);
    const g = new THREE.PlaneGeometry(0.62, 2.3, 8, 10).translate(0.33, 2.1, 0), p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const t = (p.getY(i) - 0.95) / 2.3; p.setX(i, 0.02 + (p.getX(i) - 0.02) * (0.72 + 0.28 * Math.sin(t * Math.PI))); }
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.8, side: THREE.DoubleSide });
    hook(m, 'flag', (s) => { s.vertexShader = inject(s.vertexShader, 'fog_pars_vertex', 'uniform float uTime;'); s.vertexShader = inject(s.vertexShader, 'begin_vertex', '{ float ph = instanceMatrix[3].x + instanceMatrix[3].z; transformed.z += sin(uTime * 5.0 + transformed.x * 7.0 + transformed.y * 2.0 + ph) * 0.11 * transformed.x / 0.6; }'); });
    const im = new THREE.InstancedMesh(g, m, at.length); at.forEach((t, i) => im.setMatrixAt(i, t)); im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; this.dressing.add(im);
  }
  private parkFences(): void {
    const c = this.c, fl: THREE.Matrix4[] = [], net: [number, number, number][] = [];
    for (const f of c.forms) {
      if (!f.feature || f.style !== 'park') continue;
      for (const s of [-1, 1]) { fl.push(this.place(f.u + s * (f.hw + 1.9), f.d1 - 0.6, s > 0 ? 0 : Math.PI)); if (f.gap) { fl.push(this.place(f.u + s * (f.hw + 6.4), f.d1 + f.gap, s > 0 ? 0 : Math.PI)); net.push([s * (c.shape.half(f.d1) + 1.6), f.d1 + f.gap - 6, 26 + f.gap * 0.5]); } }
    }
    this.flags(fl, '#e4572e');
    if (!net.length || this.park.def.scenery.village) return;
    // Safety netting beside the landings.
    const [cv, g] = canvas(128, 128); g.strokeStyle = '#d8452a'; g.lineWidth = 5; for (let i = -1; i < 5; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + 128, 128); g.moveTo(i * 32 + 128, 0); g.lineTo(i * 32, 128); g.stroke(); } g.fillStyle = '#d8452a'; g.fillRect(0, 0, 128, 9); g.fillRect(0, 119, 128, 9);
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], posts: THREE.Matrix4[] = [];
    for (const [u, d0, l] of net) {
      const n = Math.ceil(l / 2.5), base = pos.length / 3;
      for (let i = 0; i <= n; i++) { const d = d0 + l * i / n, p = this.on(u, d); pos.push(p.x, p.y + 0.12, p.z, p.x, p.y + 1.45, p.z); uv.push(i * 2, 0, i * 2, 1); posts.push(this.place(u, d)); if (i) { const a = base + (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    }
    const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); b.setIndex(idx); b.computeVertexNormals();
    const mesh = new THREE.Mesh(b, new THREE.MeshStandardMaterial({ map: asTexture(cv, true), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8 })); mesh.castShadow = true; this.dressing.add(mesh);
    new Kit().at(0, 0, 0).put(G.thin(), 'dark', 0.05, 1.7, 0.05, 0, 0.75, 0).instance(this.dressing, posts, false);
  }

  // ---- lift and gondola ----
  private lift(u: number): void {
    const c = this.c, posts: THREE.Vector3[] = [], step = 105, k = new Kit(), side = Math.sign(u);
    for (let d = -30; d < c.length + 60; d += step) posts.push(this.on(u, d, 0));
    const top = posts.map((p) => p.clone().add(new V(0, 12.5, 0)));
    for (const [i, p] of posts.entries()) {
      k.at(p.x, p.y, p.z).put(G.cone(), 'steel', 1.0, 13.4, 1.0, 0, 5.8, 0).put(G.soft(), 'stone', 1.9, 1.2, 1.9, 0, 0.1, 0).box('steel', 6.4, 0.34, 0.42, 0, 12.5, 0);
      for (const s of [-1, 1]) { k.box('dark', 0.18, 0.24, 2.6, s * 2.9, 12.72, 0); for (let q = -2; q <= 2; q++) k.put(G.cyl(), 'dark', 0.34, 0.09, 0.34, s * 2.9, 12.86, q * 0.55, 0, 0, Math.PI / 2); }
      for (let q = 0; q < 9; q++) k.box('steel', 0.34, 0.03, 0.03, 0.42, 1.4 + q * 1.1, 0);
      if (i % 2 === 0) k.box('lamp', 0.22, 0.1, 0.22, 0, 12.2, 0.4);
    }
    k.build(this.dressing);
    // Two sagging cables with cabins gliding along them.
    const lines = [-1, 1].map((s) => { const pts: THREE.Vector3[] = []; for (let i = 0; i < top.length - 1; i++) for (let q = 0; q < 10; q++) { const t = q / 10, p = top[i].clone().lerp(top[i + 1], t); p.x += s * 2.9; p.y += 0.45 - 3.4 * t * (1 - t) * 4 * 0.5; pts.push(p); } return pts; });
    for (const pts of lines) { const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, 0.035, 5), m = new THREE.Mesh(g, materials().dark); m.frustumCulled = false; this.dressing.add(m); }
    const cab = new Kit().at(0, 0, 0); this.cabinParts(cab);
    const parts = cab.geometries(), n = Math.min(26, Math.ceil(c.length / 60)), meshes = parts.map(([mn, g]) => { const im = new THREE.InstancedMesh(g, materials()[mn], n * 2); im.frustumCulled = false; this.dressing.add(im); return im; });
    const len = lines[0].length, m = new THREE.Matrix4(), p = new V(), Q = new THREE.Quaternion(), up = new V(0, 1, 0), one = new V(1, 1, 1);
    const run = (_: number, t: number) => { for (let s = 0; s < 2; s++) for (let i = 0; i < n; i++) { let f = ((i / n + (s ? 1 : -1) * t * 0.0028) % 1 + 1) % 1; f *= len - 1.01; const j = Math.floor(f); p.copy(lines[s][j]).lerp(lines[s][j + 1], f - j); Q.setFromAxisAngle(up, Math.sin(t * 0.8 + i) * 0.03 + (side > 0 ? 0 : Math.PI)); m.compose(p, Q, one); for (const q of meshes) q.setMatrixAt(s * n + i, m); } for (const q of meshes) q.instanceMatrix.needsUpdate = true; };
    run(0, 0); this.movers.push(run);
  }
  /** One small gondola cabin, hung from the cable at the origin. */
  private cabinParts(k: Kit): void {
    k.box('dark', 0.1, 1.5, 0.1, 0, -0.75, 0).box('dark', 0.5, 0.12, 0.5, 0, -1.5, 0).put(G.soft(), 'red', 1.75, 0.9, 1.9, 0, -3.25, 0).put(G.soft(), 'red', 1.7, 0.3, 1.85, 0, -1.72, 0);
    k.box('window', 1.5, 1.06, 0.03, 0, -2.36, 0.88).box('window', 1.5, 1.06, 0.03, 0, -2.36, -0.88).box('unlit', 0.03, 1.06, 1.6, 0.82, -2.36, 0).box('unlit', 0.03, 1.06, 1.6, -0.82, -2.36, 0);
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.box('dark', 0.09, 1.3, 0.09, x * 0.8, -2.36, z * 0.88);
    k.box('snow', 1.5, 0.14, 1.6, 0, -1.54, 0);
  }

  // ---- lamps ----
  private lamp(p: THREE.Vector3, color: string, power: number, reach: number, pole = true): void { this.lamps.push({ p, color: new THREE.Color(color), power, reach }); if (pole) this.heads.push(p); }
  private heads: THREE.Vector3[] = [];
  private lampRow(l: { every: number; side: number; from: number; to: number; warm: string; both?: boolean }): void {
    const at: THREE.Matrix4[] = [], flip: THREE.Matrix4[] = [];
    for (let d = l.from, i = 0; d < Math.min(l.to, this.c.length + 20); d += l.every, i++) for (const s of l.both ? [-1, 1] : [i % 2 ? 1 : -1]) {
      const u = s * l.side, h = 5.4, p = this.on(u, d);
      if (this.c.obstacles.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 1.3)) continue;
      (s < 0 ? at : flip).push(this.place(u, d, s < 0 ? 0 : Math.PI, 1, 0.3));
      this.lamp(new V(p.x - s * 1.25, p.y + h - 0.55, p.z), l.warm, 11, 15);
    }
    const kit = () => new Kit().at(0, 0, 0).put(G.thin(), 'dark', 0.13, 5.6, 0.13, 0, 2.8, 0).bar('dark', { x: 0, y: 5.5, z: 0 }, { x: 1.25, y: 5.32, z: 0 }, 0.035).put(G.cone(), 'dark', 0.62, 0.26, 0.62, 1.25, 5.2, 0).put(G.ball(), 'lamp', 0.24, 0.16, 0.24, 1.25, 5.05, 0).box('snow', 0.5, 0.07, 0.5, 1.25, 5.35, 0);
    kit().instance(this.dressing, at, false); kit().instance(this.dressing, flip, false);
  }
  /** Soft cones under lamps and painted light on the snow beneath them. */
  private lampParts(): void {
    if (!this.heads.length) return;
    const n = this.heads.length, cone = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 2.9, 5, 28, 6, true).translate(0, -2.5, 0), coneMaterial(), n);
    const star = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.5, 1.5), haloMaterial(), n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pools: Pool[] = [];
    this.lamps.filter((l) => this.heads.includes(l.p)).forEach((l, i) => {
      const s = (l.p.y - this.c.height(l.p.x, l.p.z)) / 5; cone.setMatrixAt(i, m.compose(l.p, q.identity(), new V(s, s, s))); cone.setColorAt(i, l.color);
      pools.push({ x: l.p.x, z: l.p.z, w: l.reach, l: l.reach, color: l.color });
      star.setMatrixAt(i, m.compose(l.p, q.identity(), new V(1, 1, 1))); star.setColorAt(i, l.color);
    });
    for (const i of [cone, star]) { i.frustumCulled = false; i.renderOrder = 6; }
    this.air.add(cone, star); this.glowPools(pools);
  }
  /** Painted light that follows the shape of the snow under each lamp. */
  private glowPools(list: Pool[]): void {
    const n = 9, pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
    for (const p of list) {
      const b = pos.length / 3;
      for (let i = 0; i <= n; i++) for (let k = 0; k <= n; k++) { const u = i / n * 2 - 1, v = k / n * 2 - 1, x = p.x + u * p.w / 2, z = p.z + v * p.l / 2; pos.push(x, this.c.height(x, z) + 0.05, z); uv.push(u, v); col.push(p.color.r, p.color.g, p.color.b); if (i && k) { const a = b + i * (n + 1) + k; idx.push(a - n - 2, a - 1, a - n - 1, a - n - 1, a - 1, a); } }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    const mesh = new THREE.Mesh(g, glowMaterial()); mesh.frustumCulled = false; mesh.renderOrder = 5; this.group.add(mesh);
  }

  // ---- snow gun ----
  private snowGun(at: At): void {
    const d = this.park.at(at), u = -(this.c.shape.half(d) + 3.2), p = this.on(u, d), k = new Kit();
    k.at(p.x, p.y, p.z, -0.7).put(G.cyl(), 'amber', 0.95, 1.25, 0.95, 0, 2.2, 0, 1.15).put(G.cyl(), 'dark', 1.02, 0.14, 1.02, 0, 2.45, -0.56, 1.15).put(G.cyl(), 'dark', 0.4, 0.5, 0.4, 0, 2.0, 0.4, 1.15).bar('dark', { x: 0, y: 1.8, z: 0 }, { x: 0, y: 0, z: 0 }, 0.09);
    for (const a of [0, 2.1, 4.2]) k.bar('dark', { x: 0, y: 1.1, z: 0 }, { x: Math.sin(a) * 1.1, y: 0, z: Math.cos(a) * 1.1 }, 0.045);
    k.build(this.dressing);
    const n = 46, g = new THREE.InstancedBufferGeometry(); const b = new THREE.PlaneGeometry(1, 1); g.index = b.index; g.setAttribute('position', b.attributes.position); g.setAttribute('uv', b.attributes.uv);
    const seed = new Float32Array(n); for (let i = 0; i < n; i++) seed[i] = i / n; g.setAttribute('aS', new THREE.InstancedBufferAttribute(seed, 1)); g.instanceCount = n;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { ...U, uMap: { value: puffMap() }, uFrom: { value: new V(p.x + 0.5, p.y + 2.8, p.z - 0.5) } },
      vertexShader: 'attribute float aS; uniform float uTime; uniform vec3 uFrom; varying vec2 vUv; varying float vA; void main(){ float t = fract(uTime * 0.16 + aS); float r = aS * 61.0; vec3 p = uFrom + vec3(5.5, 2.2, -8.5) * t * (0.8 + 0.4 * fract(r)) + vec3(sin(r * 3.0), sin(r * 5.0), cos(r * 4.0)) * t * 1.7 + vec3(0.0, -4.6, 0.0) * t * t; float s = 0.5 + 4.2 * t; vA = smoothstep(0.0, 0.08, t) * pow(1.0 - t, 1.5); vUv = uv; vec4 mv = viewMatrix * vec4(p, 1.0); float a = r + t; mv.xy += mat2(cos(a), -sin(a), sin(a), cos(a)) * position.xy * s; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D uMap; uniform vec3 uSunColor, uMid; varying vec2 vUv; varying float vA; void main(){ float a = texture2D(uMap, vUv).a * vA * 0.3; gl_FragColor = vec4(uSunColor * 0.16 + uMid * 0.75, a); }' });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 7; this.air.add(mesh);
  }

  /** Scaffold drop-in tower on the bare ridge. */
  private tower(): void {
    const k = new Kit(), p = this.on(0, -7), h = 12; k.at(p.x, p.y - 1, p.z);
    const pts = [[-3.2, -3], [3.2, -3], [3.2, 3], [-3.2, 3]];
    for (let f = 0; f < 5; f++) { const y = f * h / 5, y2 = (f + 1) * h / 5; pts.forEach(([x, z], i) => { const [a, b] = pts[(i + 1) % 4]; k.bar('steel', { x, y, z }, { x, y: y2, z }, 0.06); k.bar('steel', { x, y: y2, z }, { x: a, y: y2, z: b }, 0.04); k.bar('steel', { x, y, z }, { x: a, y: y2, z: b }, 0.028); }); }
    k.put(G.soft(), 'darkwood', 7.4, 0.3, 7, 0, h + 0.1, 0).put(G.soft(), 'dark', 4.6, 2.5, 4, 0, h + 1.5, 1.1).box('window', 3.8, 1.15, 0.04, 0, h + 1.8, -0.92).box('snow', 5.2, 0.35, 4.7, 0, h + 2.9, 1.1);
    for (const x of [-3.6, 3.6]) k.box('steel', 0.05, 0.05, 6.8, x, h + 1.2, 0); k.box('steel', 7.2, 0.05, 0.05, 0, h + 1.2, -3.4);
    k.put(G.thin(), 'steel', 0.08, 6, 0.08, 2.2, h + 5.6, 1.6).box('lamp', 0.16, 0.16, 0.16, 2.2, h + 8.6, 1.6);
    k.build(this.dressing);
    const s = this.sign(TITLE, 6.4, 1.5, 'BIG AIR'); s.position.set(p.x, p.y + h - 2.6, p.z - 3.2); s.rotation.y = Math.PI; this.dressing.add(s);
    this.lamp(new V(p.x, p.y + h + 0.6, p.z - 1), '#ffc27a', 8, 14, false);
  }

  // ---- the village ----
  private village(): void {
    const c = this.c, r = rng(this.park.def.seed + 5), kits: Kit[] = [], street: { p: THREE.Vector3; n: number }[] = [];
    let kit = new Kit(), count = 0;
    for (const s of [-1, 1]) for (let d = -30; d < c.length + 30;) {
      const w = 8 + r() * 5, dep = 8 + r() * 4, floors = 2 + Math.floor(r() * 2.2), gap = 1.4 + r() * 3.4, dd = d + w / 2, u = s * (c.shape.half(dd) + 1.6 + dep / 2 + r() * 0.8);
      const p = this.on(s * (c.shape.half(dd) + 0.8), dd); const x = c.centre(dd) + u;
      this.house(kit, x, p.y, -dd, s > 0 ? Math.PI / 2 : -Math.PI / 2, w, dep, floors, r);
      if (++count % 9 === 0) { kits.push(kit); kit = new Kit(); }
      // A second row steps up the hillside behind.
      if (r() < 0.75) { const u2 = u + s * (dep + 6 + r() * 5); this.house(kit, c.centre(dd) + u2, c.nominal(u2, dd) - 0.6, -dd, s > 0 ? Math.PI / 2 : -Math.PI / 2, w * 0.95, 8, 2 + Math.floor(r() * 2), r); }
      d += w + gap;
    }
    kits.push(kit);
    for (const k of kits) { const whole = k.build(this.dressing), g = k.build(this.trim, true), box = new THREE.Box3().setFromObject(g); this.closeUps.push({ g, whole, at: box.getCenter(new V()), r: box.getSize(new V()).length() / 2 }); }
    this.dressing.add(this.trim); this.hideInMirror.push(this.trim);
    for (const f of c.forms) if (f.style === 'roof') this.roofForm(f);
    // Lantern strings from eave to eave.
    const wire = new Kit().at(0, 0, 0), lan: THREE.Matrix4[] = [];
    for (let d = 16; d < c.finish; d += 13) {
      const w = c.shape.half(d) + 2.2, a = this.on(-w, d, 5.6 + r() * 1.2), b = this.on(w, d + (r() - 0.5) * 5, 5.6 + r() * 1.2), n = 9; let prev = a;
      if (c.forms.some((f) => f.style === 'roof' && d > f.d0 - 14 && d < f.d1 + 26)) continue;
      for (let i = 1; i <= n; i++) { const t = i / n, q = a.clone().lerp(b, t); q.y -= 4 * 1.25 * t * (1 - t); wire.bar('dark', prev, q, 0.012); prev = q; if (i < n) { lan.push(new THREE.Matrix4().compose(q.clone().add(new V(0, -0.24, 0)), new THREE.Quaternion(), new V(1, 1, 1).multiplyScalar(0.85 + r() * 0.4))); if (i === 5) { this.lamps.push({ p: q.clone(), color: new THREE.Color('#ffae5c'), power: 9, reach: 12 }); street.push({ p: q, n: i }); } } }
    }
    wire.build(this.dressing);
    const lg = new THREE.SphereGeometry(0.19, 12, 10).scale(1, 1.25, 1), cols = ['#ff9a3c', '#ffb765', '#e4572e', '#ffd08a'];
    const lm = new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff', emissiveIntensity: 1, roughness: 0.7 });
    hook(lm, 'lantern', (q) => { q.fragmentShader = inject(q.fragmentShader, 'emissivemap_fragment', 'totalEmissiveRadiance = diffuseColor.rgb * (2.6 + 2.0 * pow(abs(dot(normal, normalize(vViewPosition))), 2.0)); diffuseColor.rgb *= 0.3;'); });
    const im = new THREE.InstancedMesh(lg, lm, lan.length); lan.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, new THREE.Color(cols[Math.floor(hash2(i, 4, 1) * 4)])); }); im.frustumCulled = false; this.dressing.add(im);
    // Warm pools of light under each string.
    this.glowPools(street.map(({ p }) => ({ x: p.x, z: p.z, w: 13, l: 11, color: new THREE.Color('#ffae5c').multiplyScalar(0.8) })));
    for (const ice of c.ice) if (ice.d1 - ice.d0 > 30) this.mirrors.push(new Mirror(c, { ...ice, amount: 1.25, tint: '#26343c', cover: 0.36 }, false));
    for (const x of this.mirrors) this.group.add(x.mesh);
  }
  private house(k: Kit, x: number, y: number, z: number, yaw: number, w: number, dep: number, floors: number, r: () => number): void {
    // Local frame: the front faces -Z toward the street.
    k.at(x, y - 0.4, z, yaw);
    const fh = 2.75, base = 1.0, h = base + floors * fh, roof = w * (0.34 + r() * 0.1), wall = (['wood', 'plasterA', 'plasterB', 'plasterC', 'darkwood'] as const)[Math.floor(r() * 5)], front = -dep / 2;
    k.box('stone', w + 0.3, base + 2.2, dep + 0.3, 0, base / 2 - 1.1, 0).box(wall, w, floors * fh, dep, 0, base + floors * fh / 2, 0).put(G.gable(), wall === 'wood' ? 'darkwood' : 'wood', w, roof, dep - 0.06, 0, h, 0);
    for (const s of [-1, 1]) for (const e of [-1, 1]) k.box('darkwood', 0.2, floors * fh, 0.2, s * (w / 2 - 0.05), base + floors * fh / 2, e * (dep / 2 - 0.05));
    const a = Math.atan2(roof, w / 2), l = Math.hypot(roof, w / 2) + 0.75;
    for (const s of [-1, 1]) {
      const cx = s * (w / 4 + 0.28), cy = h + roof / 2 - 0.24;
      k.box('darkwood', l, 0.16, dep + 1.5, cx, cy, 0, 0, 0, -s * a).put(G.soft(), 'snow', l * 0.985, 0.5 + r() * 0.24, dep + 1.36, cx + s * Math.sin(a) * 0.3, cy + Math.cos(a) * 0.3, 0, 0, 0, -s * a);
      k.box('darkwood', l, 0.26, 0.09, cx, cy - 0.05, front - 0.76, 0, 0, -s * a);
    }
    // Icicles, chimney, dormant smoke.
    k.small = true; for (let i = 0; i < 9; i++) { const s = r() < 0.5 ? -1 : 1, li = 0.2 + r() * 0.5; k.put(G.spike(), 'snow', 0.07, li, 0.07, s * (w / 2 + 0.55), h - 0.42 - li / 2, (r() - 0.5) * dep, Math.PI); }
    k.small = false;
    k.box('stone', 0.7, 2.1, 0.7, w * 0.2, h + roof * 0.62, dep * 0.16).put(G.soft(), 'snow', 0.86, 0.26, 0.86, w * 0.2, h + roof * 0.62 + 1.12, dep * 0.16);
    const cols = Math.max(2, Math.floor(w / 2.7));
    for (let f = 0; f < floors; f++) for (let i = 0; i < cols; i++) {
      const wx = (i + 0.5) / cols * w - w / 2, wy = base + f * fh + 1.5;
      if (f === 0 && i === 0) { k.box('darkwood', 1.15, 2.2, 0.12, wx, base + 1.05, front - 0.05).box('window', 0.5, 0.5, 0.03, wx, base + 1.65, front - 0.13).box('stone', 1.6, 0.3, 0.8, wx, base - 0.1, front - 0.4); continue; }
      const lit = r() < 0.62; k.box(lit ? 'window' : 'unlit', 1.02, 1.22, 0.05, wx, wy, front - 0.03); k.small = true; k.box('darkwood', 1.28, 0.1, 0.16, wx, wy - 0.67, front - 0.07).box('snow', 1.2, 0.09, 0.15, wx, wy - 0.59, front - 0.08);
      for (const s of [-1, 1]) k.box(r() < 0.5 ? 'red' : 'darkwood', 0.36, 1.26, 0.06, wx + s * 0.73, wy, front - 0.05);
      k.small = false;
      if (f < 2) for (const side of [-1, 1]) if (i < 2 && r() < 0.6) k.box(r() < 0.5 ? 'window' : 'unlit', 0.05, 1.1, 0.9, side * (w / 2 + 0.03), wy, (i - 0.5) * dep * 0.45);
    }
    if (floors > 1 && r() < 0.55) {
      const by = base + fh * (floors - 1) + 0.1; k.box('darkwood', w * 0.92, 0.14, 1.15, 0, by, front - 0.62).box('snow', w * 0.9, 0.08, 1.1, 0, by + 0.1, front - 0.62).box('darkwood', w * 0.92, 0.09, 0.08, 0, by + 0.98, front - 1.16);
      k.small = true; for (let i = 0; i <= Math.floor(w * 2.4); i++) k.box('darkwood', 0.05, 0.9, 0.04, -w * 0.46 + i / Math.floor(w * 2.4) * w * 0.92, by + 0.5, front - 1.16);
      k.small = false;
    }
    k.box('window', 0.8, 0.8, 0.04, 0, h + roof * 0.36, front + 0.0 - 0.02);
  }
  /** Houses whose roofs can be ridden: a snow slab on walls with lit windows. */
  private roofForm(f: Form): void {
    const c = this.c, k = new Kit(), n = Math.max(4, Math.ceil((f.d1 - f.d0) / 1.2)), pos: number[] = [], sn: number[] = [], tr: number[] = [], idx: number[] = [], hw = f.hw + 0.25;
    const row = [[-hw, -0.5], [-hw, -0.06], [-hw + 0.25, 0], [0, 0], [hw - 0.25, 0], [hw, -0.06], [hw, -0.5]];
    for (let i = 0; i <= n; i++) { const d = f.d0 + (f.d1 - f.d0) * i / n, y = c.formTop(f, f.u, d); for (const [u, dy] of row) { pos.push(c.centre(d) + f.u + u, y + dy, -d); sn.push(40, 215, 0); tr.push(f.u + u, d); } if (i) for (let q = 0; q < row.length - 1; q++) { const a = (i - 1) * row.length + q, b = a + row.length; idx.push(a, a + 1, b, a + 1, b + 1, b); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const roof = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#e3e9f0', roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.6 })); roof.castShadow = roof.receiveShadow = true; this.group.add(roof);
    const mid = (f.d0 + f.d1) / 2, L = f.d1 - f.d0, x = c.centre(mid) + f.u, low = Math.min(c.ground(f.u, f.d0), c.ground(f.u, f.d1)) - 1.2, slope = Math.atan2(c.formTop(f, f.u, f.d0) - c.formTop(f, f.u, f.d1), L), top = c.formTop(f, f.u, mid);
    k.at(x, 0, -mid); const hgt = Math.max(0.4, top - low - 0.5), wall = f.u < 0 ? 'wood' : 'plasterA';
    if (hgt > 0.7) {
      k.box(wall, f.hw * 1.86, hgt - 0.2, L * 0.94, 0, low + hgt / 2 - 0.3 - Math.tan(slope) * L * 0.24, 0).box('darkwood', f.hw * 2.06, 0.22, L * 1.0 / Math.cos(slope), 0, top - 0.55, 0, -slope);
      for (const s of [-1, 1]) for (let z = -L / 2 + 1.4; z < L / 2 - 0.8; z += 2.4) { const gy = c.ground(f.u, mid - z), roofY = c.formTop(f, f.u, mid - z), wy = Math.min(gy + 1.7, roofY - 1.15); if (roofY - gy > 1.9) k.box(hash2(Math.floor(z * 3), s, 2) < 0.7 ? 'window' : 'unlit', 0.05, 1.05, 0.95, s * (f.hw * 0.93 + 0.03), wy, z).box('darkwood', 0.12, 0.09, 1.2, s * (f.hw * 0.93 + 0.05), wy - 0.6, z); }
      const gu = c.ground(f.u, f.d0), tu = c.formTop(f, f.u, f.d0); if (tu - gu > 1.8) for (const u of [-1, 1]) k.box('window', 1, 1.1, 0.05, u * f.hw * 0.45, Math.min(gu + 1.5, tu - 1.1), L * 0.47 + 0.03).box('darkwood', 1.25, 0.1, 0.12, u * f.hw * 0.45, Math.min(gu + 1.5, tu - 1.1) - 0.62, L * 0.47 + 0.05);
      for (const e of [-1, 1]) for (const u of [-1, 1]) { const dd = mid - e * L * 0.49, ty = c.formTop(f, f.u, dd); if (ty - c.ground(f.u, dd) > 1.2) k.box('lamp', 0.12, 0.16, 0.12, u * f.hw * 0.98, ty - 0.42, e * L * 0.5); }
      const gy = c.ground(f.u, f.d1); if (c.formTop(f, f.u, f.d1) - gy > 1.8) for (const u of [-1, 1]) k.box('window', 1, 1.1, 0.05, u * f.hw * 0.45, Math.min(gy + 1.5, c.formTop(f, f.u, f.d1) - 1.1), -L * 0.47 - 0.03);
    }
    k.build(this.group);
  }

  private lake(): void {
    const c = this.c, d0 = this.park.at('lake'), b = c.shape.bound;
    const m = new Mirror(c, { d0: d0 + 4, d1: c.length + 170, u0: -b - 40, u1: b + 40, amount: 1.15, tint: '#1f3d4a', cover: 0.55 }, true);
    this.mirrors.push(m); this.group.add(m.mesh);
  }

  /** Falling snow or drifting ice crystals in a box that travels with the camera. */
  private motes(n: number, crystal: boolean): void {
    const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), r = rng(77); for (let i = 0; i < n * 3; i++) p[i] = r();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: crystal ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { ...U, uMap: { value: softDot() }, uScale: { value: 600 }, uLamp: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, uLampC: { value: Array.from({ length: 4 }, () => new THREE.Color()) }, uDark: { value: this.park.def.light.elevation > 25 ? 1 : 0 } },
      vertexShader: `uniform float uTime, uScale; uniform vec3 uSunDir, uSunColor, uMid; uniform vec4 uLamp[4]; uniform vec3 uLampC[4]; varying vec3 vC; varying float vA;
        void main(){ vec3 box = vec3(${crystal ? '26.0, 14.0, 26.0' : '44.0, 26.0, 44.0'}); vec3 h = position; float id = h.x * 91.0 + h.y * 37.0;
          vec3 w = h * box + vec3(${crystal ? '0.35, -0.22, 0.2' : '1.6, -2.1, 0.9'}) * uTime * (0.7 + 0.6 * fract(id)) + vec3(sin(uTime * 0.9 + id * 6.0), 0.0, cos(uTime * 0.7 + id * 5.0)) * ${crystal ? '0.3' : '0.45'};
          w = mod(w - cameraPosition, box) - box * 0.5 + cameraPosition; vec4 mv = viewMatrix * vec4(w, 1.0); gl_Position = projectionMatrix * mv; float z = max(-mv.z, 0.1);
          float glint = ${crystal ? 'pow(0.5 + 0.5 * sin(uTime * (3.0 + 5.0 * fract(id * 3.7)) + id * 40.0), 10.0)' : '1.0'};
          float back = pow(max(dot(normalize(w - cameraPosition), uSunDir), 0.0), 4.0);
          vC = ${crystal ? 'uSunColor * (0.10 + 0.5 * back) * glint' : 'uMid * 0.85 + uSunColor * (0.06 + 0.25 * back)'};
          for (int i = 0; i < 4; i++) { float l = length(w - uLamp[i].xyz); vC += uLampC[i] * uLamp[i].w / (1.0 + l * l * 0.35) * ${crystal ? 'glint * 0.5' : '0.4'}; }
          vA = smoothstep(${crystal ? '13.0' : '22.0'}, 4.0, z) * smoothstep(0.35, 1.3, z); gl_PointSize = clamp(${crystal ? '0.012' : '0.021'} * (0.6 + 0.8 * fract(id * 7.0)) * uScale / z, 1.0, 14.0); }`,
      fragmentShader: 'uniform sampler2D uMap; varying vec3 vC; varying float vA; void main(){ float a = texture2D(uMap, gl_PointCoord).r * vA; gl_FragColor = vec4(vC, a * 0.85); }' });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 9; this.air.add(pts);
    this.movers.push(() => { this.pool.forEach((l, i) => { const k = m.uniforms.uLamp.value[i] as THREE.Vector4; if (l) { k.set(l.p.x, l.p.y, l.p.z, 1); m.uniforms.uLampC.value[i].copy(l.color); } else k.w = 0; }); });
    this.sized.push(m);
  }
  private sized: THREE.ShaderMaterial[] = [];
  private pool: (Lamp | null)[] = [null, null, null, null];

  update(dt: number, cam: THREE.PerspectiveCamera, lights: THREE.PointLight[], focus: THREE.Vector3): void {
    this.t += dt; this.poolT -= dt;
    if (this.poolT <= 0 && lights.length) {
      // Real lights are expensive, so only the few lamps nearest the rider get them.
      this.poolT = 0.12;
      const near = this.lamps.map((l) => ({ l, d: l.p.distanceToSquared(focus) + (l.p.z > focus.z + 4 ? 90 : 0) })).sort((a, b) => a.d - b.d).slice(0, lights.length).filter((q) => q.d < 3600).map((q) => q.l);
      for (let i = 0; i < lights.length; i++) if (this.pool[i] && !near.includes(this.pool[i]!)) this.pool[i] = null;
      for (const l of near) if (!this.pool.includes(l)) { const i = this.pool.indexOf(null); if (i >= 0 && i < lights.length) { this.pool[i] = l; lights[i].position.copy(l.p).y -= 0.25; lights[i].color.copy(l.color); lights[i].intensity = 0; } }
    }
    for (let i = 0; i < lights.length; i++) { const l = this.pool[i], want = l ? l.power * 5.5 : 0; lights[i].intensity += (want - lights[i].intensity) * Math.min(1, dt * 6); lights[i].distance = 26; }
    for (const m of this.movers) m(dt, this.t);
    for (const x of this.closeUps) x.g.visible = x.at.distanceTo(cam.position) < x.r + this.q.trim;
    for (const m of this.sized) m.uniforms.uScale.value = cam.projectionMatrix.elements[5] * 0.5 * 720;
  }
  reflect(r: THREE.WebGLRenderer, s: THREE.Scene, c: THREE.PerspectiveCamera, k: number): void {
    if (!this.mirrors.length) return;
    // Ice only shows the nearest houses clearly, so the far ones sit out the second view.
    const out = this.out; out.length = 0; for (const x of this.hideInMirror) out.push(x); out.push(this.air);
    for (const x of this.closeUps) if (x.at.distanceTo(c.position) > x.r + 170) out.push(x.whole);
    for (const m of this.mirrors) m.render(r, s, c, k, out);
  }
  mirrorsOff(): void { for (const m of this.mirrors) m.off(); }
  dispose(): void { for (const m of this.mirrors) m.dispose(); }
}

function coneMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, uniforms: { ...U },
    vertexShader: 'varying float vY; varying vec3 vN, vV, vC, vW; void main(){ vC = instanceColor; vY = -position.y / 5.0; vec4 w = instanceMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vN = normalize((viewMatrix * vec4(normal, 0.0)).xyz); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `varying float vY; varying vec3 vN, vV, vC, vW; uniform float uTime; ${NOISE_GLSL} void main(){ float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.8); float d = pkNoise(vW.xy * 1.3 + vec2(uTime * 0.25, vW.z)) * 0.5 + 0.6; float near = smoothstep(0.6, 3.0, length(vV)); gl_FragColor = vec4(vC * f * d * pow(1.0 - vY, 1.7) * 0.5 * near, 1.0); }` });
}
function glowMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { ...U },
    side: THREE.DoubleSide,
    vertexShader: 'attribute vec3 aCol; varying vec2 vU; varying vec3 vC, vW; void main(){ vC = aCol; vU = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec2 vU; varying vec3 vC, vW; uniform float uFogDensity; ${NOISE_GLSL} void main(){ float r = length(vU); float a = pow(max(1.0 - r, 0.0), 2.1); a *= 0.85 + 0.3 * pkNoise(vW.xz * 2.3); gl_FragColor = vec4(vC * a * 0.5 * exp(-length(vW - cameraPosition) * uFogDensity), 1.0); }` });
}
function haloMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, uniforms: {},
    vertexShader: 'varying vec2 vU; varying vec3 vC; void main(){ vC = instanceColor; vU = uv * 2.0 - 1.0; vec4 mv = viewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying vec2 vU; varying vec3 vC; void main(){ float r = length(vU); gl_FragColor = vec4(vC * (pow(max(1.0 - r, 0.0), 3.5) * 1.5), 1.0); }' });
}

