/** Twin-tip skis, a snowboard, bindings and poles, all drawn and modelled here. */
import * as THREE from 'three';
import { hook, inject } from '../render/shared';
import { asTexture, canvas, metalRough } from '../render/textures';
import { rng } from '../sim/math';

export interface Deck { base: string; mark: string; accent: string; pattern: number; edge?: string }
export const SKI = { half: 0.89, width: 0.052, ankle: 0.145 };
export const BOARD = { half: 0.78, width: 0.128, ankle: 0.115, stance: 0.27 };

/** Original topsheet art: ridgelines, contour rings, split colour, stripes or a night sky. */
function topsheet(d: Deck, wide: boolean): THREE.Texture {
  const W = wide ? 256 : 128, H = 1024, [c, g] = canvas(W, H), r = rng(d.pattern * 31 + (wide ? 5 : 1));
  g.fillStyle = d.base; g.fillRect(0, 0, W, H);
  if (d.pattern === 0) {
    for (let k = 0; k < 7; k++) {
      g.fillStyle = k % 2 ? d.mark : d.accent; g.globalAlpha = 0.9 - k * 0.09;
      const y0 = 90 + k * 135; g.beginPath(); g.moveTo(0, y0 + 90); let x = 0;
      while (x < W) { const s = 14 + r() * 26; g.lineTo(x + s * 0.5, y0 + r() * 46); g.lineTo(x + s, y0 + 56 + r() * 34); x += s; }
      g.lineTo(W, y0 + 90); g.closePath(); g.fill();
    }
  } else if (d.pattern === 1) {
    g.lineWidth = wide ? 3 : 2.4;
    for (let k = 0; k < 30; k++) { g.strokeStyle = k % 5 ? d.mark : d.accent; g.globalAlpha = k % 5 ? 0.6 : 1; g.beginPath(); for (let a = 0; a <= 6.4; a += 0.1) { const q = 12 + k * 17 + Math.sin(a * 3 + 1) * 9 + Math.sin(a * 5) * 5, x = W * 0.36 + Math.cos(a) * q * 0.75, y = H * 0.4 + Math.sin(a) * q * 1.35; if (a) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); }
  } else if (d.pattern === 2) {
    g.fillStyle = d.mark; g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, H * 0.36); g.lineTo(0, H * 0.5); g.fill();
    g.fillStyle = d.accent; g.beginPath(); g.moveTo(W, H * 0.36); g.lineTo(0, H * 0.5); g.lineTo(0, H * 0.535); g.lineTo(W, H * 0.395); g.fill();
  } else if (d.pattern === 3) {
    for (let k = 0; k < 26; k++) { g.fillStyle = k % 3 ? d.mark : d.accent; const y = k * 42; g.save(); g.translate(0, y); g.transform(1, -0.5, 0, 1, 0, 0); g.fillRect(-10, 40, W + 20, 9 + (k % 4) * 6); g.restore(); }
  } else {
    for (let k = 0; k < 240; k++) { g.globalAlpha = 0.3 + r() * 0.7; g.fillStyle = r() < 0.15 ? d.accent : d.mark; const s = r() * r() * 5 + 0.8; g.fillRect(r() * W, r() * H, s, s); }
  }
  g.globalAlpha = 0.16; g.strokeStyle = '#fff';
  for (let k = 0; k < 90; k++) { g.lineWidth = 0.4 + r() * 0.8; const x = r() * W, y = r() * H; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 24, y + (r() - 0.5) * 80); g.stroke(); }
  g.globalAlpha = 1;
  return asTexture(c, true, false);
}

/** Plank with sidecut, camber and turned-up ends. z runs nose (-) to tail (+). */
function plank(half: number, waist: number, tip: number, rise: number, thick: number, sharp: number): THREE.BufferGeometry {
  const n = 64, pos: number[] = [], uv: number[] = [], idx: number[] = [], grp: [number, number][] = [], rings: { z: number; y: number; w: number; t: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const s = -Math.cos(i / n * Math.PI), a = Math.abs(s), z = s * half;
    const cut = waist + (tip - waist) * Math.pow(Math.min(1, a / 0.82), 2);
    const round = a > 0.82 ? Math.pow(Math.max(0, 1 - Math.pow((a - 0.82) / 0.18, sharp)), 1 / sharp) : 1;
    const y = rise * Math.pow(Math.max(0, (a - 0.72) / 0.28), 1.8) + 0.004 * (1 - Math.min(1, a / 0.7) ** 2);
    rings.push({ z, y, w: Math.max(0.0012, cut * round), t: thick * (0.45 + 0.55 * (1 - a * a)) });
  }
  // Faces: top, bottom, then side walls. Separate vertices keep hard edges.
  const face = (row: (r: (typeof rings)[0]) => [number, number, number, number][], flip: boolean) => {
    const start = idx.length, base = pos.length / 3; let w = 0;
    for (const r of rings) { const vs = row(r); w = vs.length; for (const [x, y, u, v] of vs) { pos.push(x, y, r.z); uv.push(u, v); } }
    for (let i = 0; i < n; i++) for (let k = 0; k < w - 1; k++) { const a = base + i * w + k; if (flip) idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); else idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
    grp.push([start, idx.length - start]);
  };
  const v = (z: number) => 0.5 - z / half * 0.5;
  face((r) => [-1, -0.92, 0, 0.92, 1].map((s) => [s * r.w, r.y + r.t - (Math.abs(s) === 1 ? r.t * 0.22 : 0), 0.5 + s * 0.5 * r.w / tip, v(r.z)]), false);
  face((r) => [-1, 0, 1].map((s) => [s * r.w, r.y, 0.5 + s * 0.5 * r.w / tip, v(r.z)]), true);
  for (const s of [-1, 1]) face((r) => [[s * r.w, r.y, 0, v(r.z)], [s * r.w, r.y + r.t * 0.78, 1, v(r.z)]], s > 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.addGroup(grp[0][0], grp[0][1], 0); g.addGroup(grp[1][0], grp[1][1], 1); g.addGroup(grp[2][0], grp[2][1] + grp[3][1], 2);
  g.computeVertexNormals();
  return g;
}

export const flex = { value: new THREE.Vector2() };
/** Lets planks bend: x lifts the nose, y lifts the tail. */
function bendy(m: THREE.MeshStandardMaterial, f: { value: THREE.Vector2 }): THREE.MeshStandardMaterial {
  hook(m, 'bendy', (s) => {
    s.uniforms.uFlex = f;
    s.vertexShader = inject(s.vertexShader, 'fog_pars_vertex', 'uniform vec2 uFlex;');
    s.vertexShader = inject(s.vertexShader, 'begin_vertex', 'transformed.y += uFlex.x * pow(max(-position.z - 0.12, 0.0), 2.0) + uFlex.y * pow(max(position.z - 0.12, 0.0), 2.0);');
  });
  return m;
}

export interface Plank { root: THREE.Group; paint: (d: Deck) => void; flex: { value: THREE.Vector2 }; materials: THREE.MeshStandardMaterial[] }
const geoCache = new Map<string, THREE.BufferGeometry>();
const cached = (k: string, f: () => THREE.BufferGeometry) => { let g = geoCache.get(k); if (!g) geoCache.set(k, g = f()); return g; };

function part(root: THREE.Object3D, m: THREE.Material, w: number, h: number, l: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Mesh {
  const g = cached(`rb${w}|${h}|${l}`, () => roundBox(w, h, l, Math.min(w, h, l) * 0.28)), b = new THREE.Mesh(g, m);
  b.position.set(x, y, z); b.rotation.set(rx, ry, rz); b.castShadow = b.receiveShadow = true; root.add(b); return b;
}
export function roundBox(w: number, h: number, l: number, r: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, l, 4, 4, 4), p = g.attributes.position as THREE.BufferAttribute, nn = g.attributes.normal as THREE.BufferAttribute, v = new THREE.Vector3(), q = new THREE.Vector3();
  const hx = w / 2 - r, hy = h / 2 - r, hz = l / 2 - r, snap = (a: number, half: number, inner: number) => (Math.abs(a) > half - 1e-6 ? a : Math.sign(a) * Math.min(Math.abs(a) * 1.96, inner + r * 0.4));
  for (let i = 0; i < p.count; i++) {
    v.set(snap(p.getX(i), w / 2, hx), snap(p.getY(i), h / 2, hy), snap(p.getZ(i), l / 2, hz));
    q.set(Math.max(-hx, Math.min(hx, v.x)), Math.max(-hy, Math.min(hy, v.y)), Math.max(-hz, Math.min(hz, v.z)));
    v.sub(q); if (v.lengthSq() > 1e-12) v.normalize(); else v.fromBufferAttribute(nn, i);
    nn.setXYZ(i, v.x, v.y, v.z); p.setXYZ(i, q.x + v.x * r, q.y + v.y * r, q.z + v.z * r);
  }
  return g;
}

function plankMaterials(wide: boolean, f: { value: THREE.Vector2 }) {
  const top = bendy(new THREE.MeshPhysicalMaterial({ roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.18, envMapIntensity: 1.1 }), f);
  const base = bendy(new THREE.MeshStandardMaterial({ roughness: 0.35, color: '#15181c' }), f);
  const side = bendy(new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.95, color: '#aab4bb', roughnessMap: metalRough() }), f);
  const paint = (d: Deck) => { top.map?.dispose(); top.map = topsheet(d, wide); top.needsUpdate = true; base.color.set(d.accent).lerp(new THREE.Color('#101418'), 0.35); };
  return { list: [top, base, side], paint };
}

export function buildSki(): Plank {
  const f = { value: new THREE.Vector2() }, root = new THREE.Group(), m = plankMaterials(false, f);
  const mesh = new THREE.Mesh(cached('ski', () => plank(SKI.half, 0.045, 0.061, 0.085, 0.017, 2.1)), m.list); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; root.add(mesh);
  const dark = new THREE.MeshStandardMaterial({ color: '#1b1f24', roughness: 0.5 }), steel = new THREE.MeshStandardMaterial({ color: '#8f999f', roughness: 0.3, metalness: 0.9, roughnessMap: metalRough() });
  const y = 0.02;
  part(root, dark, 0.07, 0.014, 0.42, 0, y + 0.006, 0.0);
  part(root, dark, 0.066, 0.036, 0.075, 0, y + 0.028, -0.19); part(root, steel, 0.05, 0.016, 0.05, 0, y + 0.052, -0.165); part(root, dark, 0.04, 0.02, 0.055, 0, y + 0.036, -0.232, 0.2);
  part(root, dark, 0.064, 0.05, 0.07, 0, y + 0.034, 0.17); part(root, steel, 0.036, 0.018, 0.08, 0, y + 0.068, 0.178, -0.5); part(root, dark, 0.046, 0.012, 0.075, 0, y + 0.052, 0.225, -0.35);
  for (const s of [-1, 1]) part(root, steel, 0.005, 0.005, 0.11, s * 0.043, y + 0.012, 0.12, 0.12);
  return { root, paint: m.paint, flex: f, materials: m.list as THREE.MeshStandardMaterial[] };
}

export function buildBoard(): Plank {
  const f = { value: new THREE.Vector2() }, root = new THREE.Group(), m = plankMaterials(true, f);
  const mesh = new THREE.Mesh(cached('board', () => plank(BOARD.half, 0.124, 0.148, 0.075, 0.013, 2.4)), m.list); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; root.add(mesh);
  const dark = new THREE.MeshStandardMaterial({ color: '#17191d', roughness: 0.55 }), strap = new THREE.MeshStandardMaterial({ color: '#2a2e34', roughness: 0.7 }), steel = new THREE.MeshStandardMaterial({ color: '#99a3a9', roughness: 0.3, metalness: 0.9 });
  for (const s of [-1, 1]) {
    const b = new THREE.Group(); b.position.set(0, 0.014, s * BOARD.stance); b.rotation.y = s < 0 ? -0.26 : 0.16; root.add(b);
    // Toes point to +x for a regular rider; the rig mirrors the board for goofy.
    part(b, dark, 0.27, 0.016, 0.1, 0, 0.008, 0); part(b, steel, 0.07, 0.008, 0.07, 0, 0.018, 0);
    for (const e of [-1, 1]) part(b, dark, 0.22, 0.045, 0.012, -0.01, 0.03, e * 0.056);
    part(b, dark, 0.018, 0.2, 0.1, -0.128, 0.115, 0, 0, 0, 0.16); part(b, dark, 0.02, 0.05, 0.13, -0.122, 0.035, 0);
    part(b, strap, 0.05, 0.02, 0.135, -0.022, 0.115, 0, 0, 0, -0.55); part(b, strap, 0.036, 0.016, 0.122, 0.085, 0.066, 0, 0, 0, -0.35);
    part(b, steel, 0.026, 0.02, 0.012, -0.02, 0.09, 0.066);
  }
  return { root, paint: m.paint, flex: f, materials: m.list as THREE.MeshStandardMaterial[] };
}

export interface Pole { root: THREE.Group; shaft: THREE.MeshStandardMaterial }
/** Grip at the origin, shaft pointing down -Y. */
export function buildPole(): Pole {
  const root = new THREE.Group(), dark = new THREE.MeshStandardMaterial({ color: '#15181b', roughness: 0.7 });
  const shaft = new THREE.MeshStandardMaterial({ color: '#c8d0d4', roughness: 0.32, metalness: 0.75 });
  const s = new THREE.Mesh(cached('shaft', () => new THREE.CylinderGeometry(0.0085, 0.0055, 0.98, 10).translate(0, -0.52, 0)), shaft);
  const g = new THREE.Mesh(cached('grip', () => new THREE.CapsuleGeometry(0.0165, 0.105, 4, 12)), dark), k = new THREE.Mesh(cached('basket', () => new THREE.CylinderGeometry(0.026, 0.03, 0.007, 14).translate(0, -0.945, 0)), dark);
  const t = new THREE.Mesh(cached('strapT', () => new THREE.TorusGeometry(0.045, 0.004, 5, 18).scale(0.7, 1.3, 1).translate(0, 0.02, 0.02)), dark);
  for (const m of [s, g, k, t]) { m.castShadow = true; root.add(m); }
  return { root, shaft };
}
