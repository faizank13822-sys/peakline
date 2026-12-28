/** Lines carved in the snow. A ring buffer keeps roughly the last 3 km and quietly drops the oldest. */
import * as THREE from 'three';
import { hook, inject, NOISE_GLSL } from './shared';

const STEP = 0.55;
export class Tracks {
  readonly mesh: THREE.Mesh;
  private pos: THREE.BufferAttribute; private uv: THREE.BufferAttribute; private side: THREE.BufferAttribute;
  private uniforms = { uRider: { value: new THREE.Vector3() }, uWarm: { value: 0 } };
  private head = [0, 0]; private last = [new THREE.Vector3(), new THREE.Vector3()]; private open = [false, false]; private run = [0, 0]; private half: number;
  constructor(length = 3000) {
    // Two ribbons, one per ski. Each segment is four vertices so gaps never stretch.
    this.half = Math.ceil(length / STEP);
    const n = this.half * 2, idx = new Uint32Array(n * 6);
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 12), 3); this.uv = new THREE.BufferAttribute(new Float32Array(n * 12), 3); this.side = new THREE.BufferAttribute(new Float32Array(n * 12), 3);
    for (const a of [this.pos, this.uv, this.side]) a.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < n; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', this.pos); g.setAttribute('aUv', this.uv); g.setAttribute('normal', this.side); g.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.MeshStandardMaterial({ color: '#dfe8f0', roughness: 0.7, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide, envMapIntensity: 0.55 });
    hook(m, 'track', (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = inject(s.vertexShader, 'fog_pars_vertex', 'attribute vec3 aUv; varying vec3 vT; varying vec3 vSide;');
      s.vertexShader = inject(s.vertexShader, 'fog_vertex', 'vT = aUv; vSide = normal;');
      s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);');
      s.fragmentShader = inject(s.fragmentShader, 'fog_pars_fragment', `varying vec3 vT; varying vec3 vSide; uniform vec3 uRider; uniform float uWarm;\n${NOISE_GLSL}`);
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
      s.fragmentShader = inject(s.fragmentShader, 'color_fragment', /* glsl */ `
        float x = vT.x + (pkNoise(vec2(vT.y * 9.0, 1.0)) - 0.5) * 0.12, ax = abs(x);
        float groove = 1.0 - smoothstep(0.42, 0.66, ax), berm = smoothstep(0.5, 0.72, ax) * (1.0 - smoothstep(0.78, 1.0, ax));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60, 0.74, 0.84), groove * 0.55);
        diffuseColor.a = (groove * 0.85 + berm * 0.8) * vT.z;`);
      // Good riding warms the line behind the rider.
      s.fragmentShader = inject(s.fragmentShader, 'emissivemap_fragment', 'totalEmissiveRadiance += vec3(1.0, 0.42, 0.12) * uWarm * (1.0 - smoothstep(0.1, 0.7, ax)) * exp(-length(vPkWorld - uRider) * 0.16) * 2.2;');
      // Bank the light across the groove so it reads as cut into the snow, not painted on.
      s.fragmentShader = inject(s.fragmentShader, 'normal_fragment_maps', `
        float slope = (smoothstep(0.36, 0.52, ax) - smoothstep(0.52, 0.68, ax)) * -1.5 + (smoothstep(0.7, 0.82, ax) - smoothstep(0.86, 1.0, ax)) * 0.9;
        normal = normalize(normal + (viewMatrix * vec4(normalize(vSide) * sign(x) * slope, 0.0)).xyz);`);
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.renderOrder = 3;
  }
  glow(p: THREE.Vector3, style: number): void { this.uniforms.uRider.value.copy(p); this.uniforms.uWarm.value = Math.pow(style, 1.5); }
  clear(): void { this.head = [0, 0]; this.open = [false, false]; (this.pos.array as Float32Array).fill(0); this.pos.clearUpdateRanges(); this.pos.needsUpdate = true; }
  lift(k: number): void { this.open[k] = false; }
  /** Extend ski k's line to a point on the snow. */
  add(k: 0 | 1, p: THREE.Vector3, n: THREE.Vector3, width: number, depth: number): void {
    const l = this.last[k];
    if (!this.open[k]) { l.copy(p); this.open[k] = true; return; }
    const dx = p.x - l.x, dy = p.y - l.y, dz = p.z - l.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < STEP) return;
    if (d > 6) { l.copy(p); return; }
    let sx = dy * n.z - dz * n.y, sy = dz * n.x - dx * n.z, sz = dx * n.y - dy * n.x; const m = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1; sx /= m; sy /= m; sz /= m;
    const i = k * this.half + this.head[k] % this.half, a = this.pos.array as Float32Array, u = this.uv.array as Float32Array, s = this.side.array as Float32Array, w = width, r0 = this.run[k], r1 = r0 + d;
    for (let v = 0; v < 4; v++) { const e = v & 1 ? 1 : -1, q = v < 2 ? l : p, o = (i * 4 + v) * 3; a[o] = q.x + sx * w * e + n.x * 0.012; a[o + 1] = q.y + sy * w * e + n.y * 0.012; a[o + 2] = q.z + sz * w * e + n.z * 0.012; u[o] = e; u[o + 1] = v < 2 ? r0 : r1; u[o + 2] = depth; s[o] = sx; s[o + 1] = sy; s[o + 2] = sz; }
    for (const q of [this.pos, this.uv, this.side]) { q.addUpdateRange(i * 12, 12); q.needsUpdate = true; }
    this.run[k] = r1; this.head[k]++; l.copy(p);
  }
  /** Drop upload ranges once the GPU has them. */
  flushed(): void { for (const q of [this.pos, this.uv, this.side]) q.clearUpdateRanges(); }
}
