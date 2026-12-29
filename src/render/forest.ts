/** Thousands of trees from five shapes, drawn in detail up close and as cut-outs far away. */
import * as THREE from 'three';
import type { Park, Tree } from '../parks/builder';
import { fbm, rng } from '../sim/math';
import { hook, inject, snowCap } from './shared';
import { boughMap, rockColor, rockNormal } from './textures';

interface Shape { r: number; rows: number; per: number; droop: number; power: number; bare: number; seed: number }
const SHAPES: Shape[] = [
  { r: 0.155, rows: 17, per: 7, droop: 0.42, power: 0.92, bare: 0.05, seed: 1 },
  { r: 0.22, rows: 15, per: 8, droop: 0.34, power: 0.8, bare: 0.03, seed: 2 },
  { r: 0.118, rows: 19, per: 6, droop: 0.6, power: 1.05, bare: 0.08, seed: 3 },
  { r: 0.185, rows: 14, per: 6, droop: 0.24, power: 0.72, bare: 0.12, seed: 4 },
  { r: 0.27, rows: 10, per: 7, droop: 0.3, power: 0.95, bare: 0.01, seed: 5 },
];

/** Unit-height conifer. detail 1 is the close-up version, below that drops rows and segments. */
function treeGeometry(s: Shape, detail: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], r = rng(s.seed * 97);
  const vert = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, ao: number) => {
    const l = Math.hypot(nx, ny, nz) || 1;
    pos.push(x, y, z); nor.push(nx / l, ny / l, nz / l); uv.push(u, v); col.push(ao, ao, ao); return pos.length / 3 - 1;
  };
  const sides = detail > 0.7 ? 7 : 4;
  for (let i = 0; i <= 3; i++) for (let k = 0; k <= sides; k++) {
    const a = k / sides * Math.PI * 2, w = 0.016 * (1 - i / 3 * 0.92);
    vert(Math.cos(a) * w, i / 3, Math.sin(a) * w, Math.cos(a), 0.1, Math.sin(a), 0.012, 0.25, 0.9);
    if (i && k) { const b = pos.length / 3 - 1, w1 = sides + 1; idx.push(b - 1 - w1, b - 1, b - w1, b - w1, b - 1, b); }
  }
  const rows = Math.max(6, Math.round(s.rows * (0.45 + 0.55 * detail))), per = Math.max(4, Math.round(s.per * Math.sqrt(detail))), segs = detail > 0.7 ? 3 : 1;
  for (let q = 0; q < rows; q++) {
    const t = q / (rows - 1), y = s.bare + 0.05 + (0.93 - s.bare) * Math.pow(t, 0.94);
    const reach = s.r * (Math.pow(1 - t, s.power) + 0.07) * (0.85 + r() * 0.3), wide = reach * (0.46 + 0.2 / Math.sqrt(detail)) + 0.012;
    const n = Math.max(4, Math.round(per * (1 - t * 0.35)));
    for (let k = 0; k < n; k++) {
      const a = (k + (q % 2) * 0.5 + (r() - 0.5) * 0.5) / n * Math.PI * 2, l = reach * (0.8 + r() * 0.4), cell = Math.floor(r() * 4);
      const cx = Math.cos(a), cz = Math.sin(a), u0 = (cell % 2) * 0.5, v0 = Math.floor(cell / 2) * 0.5, fall = s.droop * l * (0.7 + r() * 0.6), lift = 0.1 * l;
      for (const up of [false, true]) {
        if (up && detail < 0.4) continue;
        const half = up ? Math.max(wide * 0.42, 0.62 / rows * (1 - t * 0.6)) : wide, base = pos.length / 3;
        for (let g = 0; g <= segs; g++) {
          const f = g / segs, rr = l * f, yy = y + lift * f - (fall + lift) * f * f, hw = half * (g === segs && segs > 1 ? 0.9 : 1), ao = 0.34 + 0.66 * Math.pow(f, 0.8) * (0.72 + 0.28 * t);
          for (const e of [-1, 1]) {
            const px = cx * rr - (up ? 0 : cz * hw * e), pz = cz * rr + (up ? 0 : cx * hw * e), py = yy + (up ? hw * e : -Math.abs(hw) * 0.12);
            vert(px, py, pz, cx * 0.8 - (up ? 0 : cz * e * 0.35), 0.72, cz * 0.8 + (up ? 0 : cx * e * 0.35), u0 + 0.01 + f * 0.48, v0 + 0.25 + e * 0.243, ao);
          }
          if (g) { const b = base + (g - 1) * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

function treeMaterial(map: THREE.Texture, key: string, cut: number, far = false): THREE.MeshLambertMaterial {
  // Needles are matt, so they skip the shine calculations. With thousands of overlapping boughs that halves their cost.
  const m = new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: cut, side: THREE.DoubleSide });
  m.defines = { PK_SUN_OUT: '', PK_NO_RIDER: '' };
  hook(m, `tree-${key}`, (s) => {
    s.vertexShader = inject(s.vertexShader, 'begin_vertex', `
      #ifdef USE_INSTANCING
      { float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.9; float amt = transformed.y * transformed.y * 0.006;
        transformed.x += sin(uTime * 1.1 + ph) * amt; transformed.z += cos(uTime * 0.9 + ph * 1.3) * amt; }
      #endif`);
    s.vertexShader = inject(s.vertexShader, 'fog_pars_vertex', 'uniform float uTime;');
    s.fragmentShader = inject(s.fragmentShader, 'fog_pars_fragment', 'vec3 pkSunLit;');
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
    // One soft shadow sample is plenty on something this busy, and the rider never shades a tree.
    s.fragmentShader = s.fragmentShader.replace('#include <shadowmap_pars_fragment>', THREE.ShaderChunk.shadowmap_pars_fragment.replace(/shadow = \(\s*texture\([\s\S]*?\) \* 0\.2;/, 'shadow = texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 1, 5, phi ) * radius, shadowCoord.z ) );'));
    s.fragmentShader = inject(s.fragmentShader, 'lights_fragment_end', `
      { vec3 L = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz), V = normalize(vViewPosition);
        // Low sun shines through the needles and rims the snow on them.
        float back = pow(clamp(dot(V, -L), 0.0, 1.0), 3.0);
        reflectedLight.directDiffuse += diffuseColor.rgb * pkSunLit * back * ${far ? '0.10' : '0.16'} * vec3(1.0, 0.8, 0.55); }`);
  });
  return m;
}

export class Forest {
  readonly group = new THREE.Group();
  /** Every tree at once, shown only while the mountain's shadow is baked. */
  readonly casters = new THREE.Group();
  private near: THREE.InstancedMesh[] = [];
  private mid: THREE.InstancedMesh[] = [];
  private far: THREE.InstancedMesh[] = [];
  private mats: Float32Array;
  private cols: Float32Array;
  private lastX = 1e9; private lastZ = 1e9; private lastYaw = 9;
  private atlas: THREE.WebGLRenderTarget;
  private trees: Tree[];

  constructor(park: Park, renderer: THREE.WebGLRenderer, share: number, private reach: number) {
    const keep = rng(5);
    this.trees = park.trees.filter((t) => {
      const u = Math.abs(t.x - park.course.centre(-t.z));
      return u < park.course.shape.bound + 6 || keep() < share;
    }).sort((a, b) => b.z - a.z);
    const n = this.trees.length, m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    this.mats = new Float32Array(n * 16); this.cols = new Float32Array(n * 3);
    this.trees.forEach((t, i) => {
      e.set(t.lean, t.rot, t.lean * 0.6); q.setFromEuler(e);
      p.set(t.x, t.y, t.z); const w = t.h * (0.9 + t.snow * 0.3); sc.set(w, t.h, w);
      m.compose(p, q, sc).toArray(this.mats, i * 16);
      const v = 0.78 + t.snow * 0.34; this.cols.set([v * (0.97 + t.snow * 0.05), v, v * (1.03 - t.snow * 0.03)], i * 3);
    });
    const map = boughMap(), nearMat = treeMaterial(map, 'near', 0.36), midMat = treeMaterial(map, 'mid', 0.3);
    this.atlas = this.bakeCards(renderer, map);
    const farMat = treeMaterial(this.atlas.texture, 'far', 0.3, true);
    const make = (g: THREE.BufferGeometry, mat: THREE.Material, cap: number, order: number) => {
      const im = new THREE.InstancedMesh(g, mat, Math.max(1, cap));
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, cap) * 3), 3);
      im.instanceColor.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false; im.count = 0; im.receiveShadow = true;
      im.renderOrder = order; this.group.add(im);
      return im;
    };
    // Nearest first and before the ground, so whatever they cover is never painted.
    SHAPES.forEach((s, k) => {
      const count = this.trees.reduce((a, t) => a + (t.kind === k ? 1 : 0), 0), midGeo = treeGeometry(s, 0.45);
      this.near.push(make(treeGeometry(s, 1), nearMat, Math.min(count, 260), -3));
      this.mid.push(make(midGeo, midMat, Math.min(count, 700), -2));
      this.far.push(make(cardGeometry(k), farMat, count, -1));
      const all = new THREE.InstancedMesh(midGeo, midMat, Math.max(1, count));
      let c = 0;
      this.trees.forEach((t, i) => { if (t.kind === k) { m.fromArray(this.mats, i * 16); all.setMatrixAt(c++, m); } });
      all.count = c; all.castShadow = true; all.frustumCulled = false;
      this.casters.add(all);
    });
    this.casters.visible = false;
  }

  /** Photograph each tree shape from the side to make its distant cut-out. */
  private bakeCards(renderer: THREE.WebGLRenderer, map: THREE.Texture): THREE.WebGLRenderTarget {
    const rt = new THREE.WebGLRenderTarget(256 * 5, 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 });
    const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1.6, 1.6, 1.02, -0.02, -10, 10);
    const mat = new THREE.MeshBasicMaterial({ map, vertexColors: true, alphaTest: 0.36, side: THREE.DoubleSide, fog: false, toneMapped: false });
    SHAPES.forEach((s, k) => { const t = new THREE.Mesh(treeGeometry(s, 1), mat); t.position.x = -1.28 + k * 0.64; t.scale.set(0.3 / (s.r * 1.28), 1, 0.3 / (s.r * 1.28)); scene.add(t); });
    const old = renderer.getRenderTarget(), color = new THREE.Color(), alpha = renderer.getClearAlpha();
    renderer.getClearColor(color);
    renderer.setRenderTarget(rt); renderer.setClearColor('#26423f', 0); renderer.clear(); renderer.render(scene, cam);
    renderer.setRenderTarget(old); renderer.setClearColor(color, alpha);
    scene.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    mat.dispose();
    return rt;
  }

  /** Re-sort trees into detail bands. Cheap, and only done once the view has moved. */
  update(cam: THREE.Vector3, dir: THREE.Vector3, force = false): void {
    const yaw = Math.atan2(dir.x, dir.z);
    if (!force && Math.hypot(cam.x - this.lastX, cam.z - this.lastZ) < 5 && Math.abs(yaw - this.lastYaw) < 0.25) return;
    this.lastX = cam.x; this.lastZ = cam.z; this.lastYaw = yaw;
    const n1 = this.reach, n2 = this.reach * 2.6, dl = Math.hypot(dir.x, dir.z) || 1, dx = dir.x / dl, dz = dir.z / dl;
    for (let k = 0; k < 5; k++) { this.near[k].count = 0; this.mid[k].count = 0; this.far[k].count = 0; }
    for (let i = 0; i < this.trees.length; i++) {
      const t = this.trees[i], x = t.x - cam.x, z = t.z - cam.z, r = Math.sqrt(x * x + z * z);
      if (r > 30 && x * dx + z * dz < r * 0.1 - 15) continue;
      let mesh = r < n1 ? this.near[t.kind] : r < n2 ? this.mid[t.kind] : this.far[t.kind];
      if (mesh.count >= mesh.instanceMatrix.count) mesh = this.far[t.kind];
      const c = mesh.count++;
      const a = mesh.instanceMatrix.array as Float32Array, b = mesh.instanceColor!.array as Float32Array;
      for (let q = 0; q < 16; q++) a[c * 16 + q] = this.mats[i * 16 + q];
      b[c * 3] = this.cols[i * 3]; b[c * 3 + 1] = this.cols[i * 3 + 1]; b[c * 3 + 2] = this.cols[i * 3 + 2];
    }
    for (const list of [this.near, this.mid, this.far]) for (const m of list) {
      m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true;
      m.instanceColor!.clearUpdateRanges(); m.instanceColor!.addUpdateRange(0, m.count * 3); m.instanceColor!.needsUpdate = true;
      m.visible = m.count > 0;
    }
  }
  dispose(): void { this.atlas.dispose(); }
}

function cardGeometry(k: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], w = 0.32 * (SHAPES[k].r * 1.28) / 0.3;
  for (let q = 0; q < 3; q++) {
    const a = q * Math.PI / 3 + 0.2, cx = Math.cos(a), cz = Math.sin(a), b = pos.length / 3;
    for (const y of [0, 0.5, 1]) for (const s of [-1, 1]) {
      pos.push(cx * w * s, y * 1.04 - 0.02, cz * w * s);
      const nx = cx * s * 0.7, nz = cz * s * 0.7, l = Math.hypot(nx, 0.75, nz); nor.push(nx / l, 0.75 / l, nz / l);
      uv.push((k + 0.5 + s * 0.498) / 5, y); const v = 0.8 + y * 0.2; col.push(v, v, v);
    }
    idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4, b + 3, b + 5, b + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}

export function rockGeometry(seed: number, detail = 5): THREE.BufferGeometry {
  const src = new THREE.IcosahedronGeometry(1, detail), p = src.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(), r = rng(seed * 71 + 5);
  const cuts = Array.from({ length: 11 }, () => ({ n: new THREE.Vector3(r() * 2 - 1, r() * 1.6 - 0.6, r() * 2 - 1).normalize(), d: 0.52 + r() * 0.32 }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const c of cuts) { const over = v.dot(c.n) - c.d; if (over > 0) v.addScaledVector(c.n, -over * 0.92); }
    const f = 1 + fbm(v.x * 2.4 + seed * 9, v.y * 2.4 + v.z * 1.9, 4, seed) * 0.22;
    v.multiplyScalar(f); v.y = v.y * 0.72 - 0.05;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) * 0.5 + p.getZ(i) * 0.31; uv[i * 2 + 1] = p.getY(i) * 0.6 + p.getZ(i) * 0.4; }
  src.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  src.computeVertexNormals();
  return src;
}

/** Boulders. The ones close by are carved finely, the rest get a simple version with the same outline. */
export class Rocks {
  readonly group = new THREE.Group();
  private kinds: { near: THREE.InstancedMesh; far: THREE.InstancedMesh; list: { m: Float32Array; x: number; z: number; s: number }[] }[] = [];
  private lastX = 1e9; private lastZ = 1e9;
  constructor(park: Park, private reach: number) {
    const mat = new THREE.MeshStandardMaterial({ map: rockColor(), normalMap: rockNormal(), normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.92 });
    snowCap(mat, 0.36, 'rock');
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let k = 0; k < 4; k++) {
      const list = park.rocks.filter((r) => r.kind === k).map((r) => { e.set(0, r.rot, 0); q.setFromEuler(e); return { m: new Float32Array(m.compose(new THREE.Vector3(r.x, r.y, r.z), q, new THREE.Vector3(r.s, r.s * 0.9, r.s * 1.1)).elements), x: r.x, z: r.z, s: r.s }; });
      if (!list.length) continue;
      const make = (detail: number) => { const im = new THREE.InstancedMesh(rockGeometry(k + 1, detail), mat, list.length); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; im.count = 0; this.group.add(im); return im; };
      const it = { near: make(5), far: make(2), list }; this.kinds.push(it);
      // Everything starts in the simple set, which is what the baked mountain shadow sees.
      list.forEach((r, i) => (it.far.instanceMatrix.array as Float32Array).set(r.m, i * 16)); it.far.count = list.length;
    }
  }
  update(cam: THREE.Vector3): void {
    if (Math.hypot(cam.x - this.lastX, cam.z - this.lastZ) < 6) return;
    this.lastX = cam.x; this.lastZ = cam.z;
    for (const k of this.kinds) {
      k.near.count = 0; k.far.count = 0;
      for (const r of k.list) { const im = Math.hypot(r.x - cam.x, r.z - cam.z) < this.reach + r.s * 9 ? k.near : k.far; (im.instanceMatrix.array as Float32Array).set(r.m, im.count++ * 16); }
      k.near.instanceMatrix.needsUpdate = k.far.instanceMatrix.needsUpdate = true; k.near.visible = k.near.count > 0; k.far.visible = k.far.count > 0;
    }
  }
}
