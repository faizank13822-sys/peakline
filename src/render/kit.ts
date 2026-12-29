/** Small parts bolted together into bigger things, merged per material so a village is a handful of draws. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { roundBox } from '../rider/gear';
import { rng } from '../sim/math';
import { snowCap } from './shared';
import { asTexture, canvas, metalRough, rockColor, rockNormal, woodMap } from './textures';

const geo = new Map<string, THREE.BufferGeometry>();
const once = (k: string, f: () => THREE.BufferGeometry) => { let g = geo.get(k); if (!g) { g = f(); geo.set(k, g); } return g; };
export const G = {
  box: () => once('box', () => new THREE.BoxGeometry(1, 1, 1)),
  soft: () => once('soft', () => roundBox(1, 1, 1, 0.14)),
  cyl: () => once('cyl', () => new THREE.CylinderGeometry(0.5, 0.5, 1, 12)),
  thin: () => once('thin', () => new THREE.CylinderGeometry(0.5, 0.5, 1, 6)),
  cone: () => once('cone', () => new THREE.CylinderGeometry(0.2, 0.5, 1, 12)),
  /** Icicles and other tiny points. */
  spike: () => once('spike', () => new THREE.CylinderGeometry(0.12, 0.5, 1, 5, 1, true)),
  ball: () => once('ball', () => new THREE.SphereGeometry(0.5, 14, 10)),
  /** Gable end, 1 wide and 1 tall, 1 deep. */
  gable: () => once('gable', () => { const s = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 1)]); return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5); }),
};

export type MatName = 'wood' | 'darkwood' | 'steel' | 'dark' | 'stone' | 'plasterA' | 'plasterB' | 'plasterC' | 'red' | 'amber' | 'snow' | 'window' | 'unlit' | 'cloth' | 'lamp';
let mats: Record<MatName, THREE.Material> | null = null;

function windowTexture(): THREE.Texture {
  const [c, g] = canvas(256, 256), r = rng(8);
  const e = g.createRadialGradient(128, 150, 10, 128, 140, 190); e.addColorStop(0, '#fff0cf'); e.addColorStop(0.5, '#ffc070'); e.addColorStop(1, '#c86a26');
  g.fillStyle = e; g.fillRect(0, 0, 256, 256);
  // Curtains, a shelf, something on the sill.
  g.fillStyle = 'rgba(120,42,16,.55)'; g.beginPath(); g.moveTo(0, 0); g.lineTo(70, 0); g.quadraticCurveTo(60, 120, 18, 256); g.lineTo(0, 256); g.fill();
  g.beginPath(); g.moveTo(256, 0); g.lineTo(186, 0); g.quadraticCurveTo(196, 120, 238, 256); g.lineTo(256, 256); g.fill();
  g.fillStyle = 'rgba(70,26,10,.7)'; for (let i = 0; i < 5; i++) g.fillRect(70 + i * 24, 214 - r() * 30, 12, 60);
  g.fillStyle = '#1c1410'; g.fillRect(122, 0, 12, 256); g.fillRect(0, 118, 256, 12); g.fillRect(0, 0, 256, 9); g.fillRect(0, 247, 256, 9); g.fillRect(0, 0, 9, 256); g.fillRect(247, 0, 9, 256);
  return asTexture(c, true, false);
}
export function materials(): Record<MatName, THREE.Material> {
  if (mats) return mats;
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o), cap = (m: THREE.MeshStandardMaterial, a: number, k: string) => { snowCap(m, a, k); return m; };
  const win = windowTexture();
  mats = {
    wood: cap(std({ map: woodMap(), roughness: 0.82 }), 0.24, 'wood'),
    darkwood: cap(std({ map: woodMap(), color: '#7a6a60', roughness: 0.88 }), 0.24, 'dw'),
    steel: cap(std({ color: '#8d989e', metalness: 0.85, roughness: 0.42, roughnessMap: metalRough() }), 0.16, 'st'),
    dark: cap(std({ color: '#22282c', roughness: 0.6, metalness: 0.2 }), 0.2, 'dk'),
    stone: cap(std({ map: rockColor(), normalMap: rockNormal(), roughness: 0.94, color: '#c9c2b6' }), 0.3, 'so'),
    plasterA: cap(std({ color: '#cfc3ad', roughness: 0.92 }), 0.2, 'pa'), plasterB: cap(std({ color: '#b9785a', roughness: 0.92 }), 0.2, 'pb'), plasterC: cap(std({ color: '#8c9a95', roughness: 0.92 }), 0.2, 'pc'),
    red: cap(std({ color: '#a4301c', roughness: 0.5 }), 0.22, 'rd'), amber: cap(std({ color: '#d98324', roughness: 0.6 }), 0.2, 'am'),
    snow: std({ color: '#e9eef4', roughness: 0.86, envMapIntensity: 0.6 }),
    window: std({ map: win, emissiveMap: win, emissive: '#ffb765', emissiveIntensity: 3.4, roughness: 0.25 }),
    unlit: std({ color: '#0d1418', roughness: 0.08, metalness: 0.35, envMapIntensity: 1.6 }),
    cloth: std({ color: '#e4572e', roughness: 0.85, side: THREE.DoubleSide }),
    lamp: std({ color: '#fff', emissive: '#ffc27a', emissiveIntensity: 9 }),
  };
  return mats;
}

const M = new THREE.Matrix4(), P = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler();
export class Kit {
  private parts = new Map<MatName, THREE.BufferGeometry[]>();
  /** While this is on, parts go into a second set that is only drawn up close. */
  small = false; private trim = new Map<MatName, THREE.BufferGeometry[]>();
  readonly base = new THREE.Matrix4();
  at(x: number, y: number, z: number, yaw = 0): this { this.base.makeRotationY(yaw).setPosition(x, y, z); return this; }
  frame(m: THREE.Matrix4): this { this.base.copy(m); return this; }
  /** Add a part: size, position, rotation, all inside the current frame. uv scales the texture. */
  put(g: THREE.BufferGeometry, mat: MatName, sx: number, sy: number, sz: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): this {
    let c = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(c.attributes)) if (!['position', 'normal', 'uv'].includes(k)) c.deleteAttribute(k);
    c.clearGroups();
    if (mat === 'wood' || mat === 'darkwood' || mat === 'stone') {
      // World-sized texture on every face.
      const uv = c.attributes.uv as THREE.BufferAttribute, n = c.attributes.normal as THREE.BufferAttribute, k = mat === 'stone' ? 0.45 : 0.6;
      for (let i = 0; i < uv.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)); const w = ax > 0.6 ? sz : sx, h = ay > 0.6 ? sz : sy; uv.setXY(i, uv.getX(i) * w * k + x * 0.37, uv.getY(i) * h * k + z * 0.21); }
    }
    M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(sx, sy, sz)).premultiply(this.base);
    c = c.applyMatrix4(M);
    const into = this.small ? this.trim : this.parts; let list = into.get(mat); if (!list) into.set(mat, list = []);
    list.push(c);
    return this;
  }
  box(m: MatName, sx: number, sy: number, sz: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): this { return this.put(G.box(), m, sx, sy, sz, x, y, z, rx, ry, rz); }
  /** A bar between two points. */
  bar(m: MatName, a: THREE.Vector3Like, b: THREE.Vector3Like, r: number, round = true): this {
    const d = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z), l = d.length(); Q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); E.setFromQuaternion(Q);
    return this.put(round ? G.thin() : G.box(), m, r * 2, l, r * 2, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, E.x, E.y, E.z);
  }
  geometries(from = this.parts): [MatName, THREE.BufferGeometry][] {
    const out: [MatName, THREE.BufferGeometry][] = [];
    for (const [m, list] of from) { const g = mergeGeometries(list, false); if (g) out.push([m, g]); for (const q of list) q.dispose(); }
    from.clear();
    return out;
  }
  build(into: THREE.Object3D, trim = false): THREE.Group {
    const g = new THREE.Group(), m = materials();
    for (const [n, q] of this.geometries(trim ? this.trim : this.parts)) { const mesh = new THREE.Mesh(q, m[n]); mesh.castShadow = n !== 'window' && n !== 'lamp'; mesh.receiveShadow = true; g.add(mesh); }
    into.add(g);
    return g;
  }
  /** The same kit repeated many times. */
  instance(into: THREE.Object3D, at: THREE.Matrix4[], cull = true): void {
    if (!at.length) return;
    const m = materials();
    for (const [n, q] of this.geometries()) { const im = new THREE.InstancedMesh(q, m[n], at.length); at.forEach((t, i) => im.setMatrixAt(i, t)); im.castShadow = n !== 'window' && n !== 'lamp'; im.receiveShadow = true; im.computeBoundingSphere(); im.frustumCulled = cull; into.add(im); }
  }
}

/** Merge every mesh in a group that shares a material, so dozens of small pieces cost one draw each. */
export function fuse(g: THREE.Group): void {
  const by = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const o of [...g.children]) {
    if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) continue;
    o.updateMatrix(); const q = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrix); for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); q.clearGroups();
    const l = by.get(o.material as THREE.Material) ?? []; l.push(q); by.set(o.material as THREE.Material, l); o.geometry.dispose(); g.remove(o);
  }
  for (const [m, list] of by) { const q = mergeGeometries(list, false); for (const x of list) x.dispose(); if (!q) continue; const mesh = new THREE.Mesh(q, m); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh); }
}
