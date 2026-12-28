/** Snow thrown by edges, brakes, landings and falls. Backlit by the sun, so it glows when you ride past it. */
import * as THREE from 'three';
import { U } from './shared';
import { puffMap } from './textures';

export class Spray {
  readonly mesh: THREE.Mesh;
  private n: number; private p: Float32Array; private v: Float32Array; private life: Float32Array; private max: Float32Array; private size: Float32Array; private grit: Float32Array;
  private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private next = 0; private seed = 1;
  constructor(n: number) {
    this.n = n; this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n).fill(1); this.size = new Float32Array(n); this.grit = new Float32Array(n);
    const q = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aP', this.a); g.setAttribute('aL', this.b); g.instanceCount = n;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { ...U, uMap: { value: puffMap() } },
      vertexShader: `attribute vec4 aP; attribute vec2 aL; varying vec2 vUv; varying vec3 vC; varying float vA, vG; uniform vec3 uSunDir, uSunColor, uMid;
        void main(){ if (aL.x <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float t = 1.0 - aL.x; vG = aL.y; vec4 mv = viewMatrix * vec4(aP.xyz, 1.0); float r = float(gl_InstanceID) * 2.4 + t * 2.0; mat2 m = mat2(cos(r), -sin(r), sin(r), cos(r));
          mv.xy += m * position.xy * aP.w; gl_Position = projectionMatrix * mv; vUv = uv;
          float back = pow(max(dot(normalize(aP.xyz - cameraPosition), uSunDir), 0.0), 3.0);
          vC = uMid * 0.62 + vec3(0.16) + uSunColor * (0.11 + 0.34 * back); vA = smoothstep(0.0, 0.06, t) * pow(aL.x, 1.3) * smoothstep(0.35, 1.4, -mv.z); }`,
      fragmentShader: 'uniform sampler2D uMap; varying vec2 vUv; varying vec3 vC; varying float vA, vG; void main(){ float a = mix(texture2D(uMap, vUv).a * 0.55, smoothstep(0.5, 0.2, length(vUv - 0.5)), vG) * vA; if (a < 0.004) discard; gl_FragColor = vec4(vC, a); }' });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 8;
  }
  private r(): number { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
  /** One particle. grit 0 is a soft puff, 1 a hard fleck. */
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, spread: number, size: number, life: number, grit: number): void {
    const i = this.next; this.next = (this.next + 1) % this.n;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx + (this.r() - 0.5) * spread; this.v[i * 3 + 1] = vy + (this.r() - 0.35) * spread; this.v[i * 3 + 2] = vz + (this.r() - 0.5) * spread;
    this.life[i] = this.max[i] = life * (0.6 + this.r() * 0.8); this.size[i] = size * (0.6 + this.r() * 0.8); this.grit[i] = grit;
  }
  update(dt: number): void {
    const a = this.a.array as Float32Array, b = this.b.array as Float32Array;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { b[i * 2] = 0; continue; }
      this.life[i] -= dt; const g = this.grit[i], drag = Math.exp(-dt * (g ? 0.7 : 2.6)), k = i * 3;
      this.v[k] *= drag; this.v[k + 1] = this.v[k + 1] * drag - (g ? 9 : 2.6) * dt; this.v[k + 2] *= drag;
      this.p[k] += this.v[k] * dt; this.p[k + 1] += this.v[k + 1] * dt; this.p[k + 2] += this.v[k + 2] * dt;
      const t = Math.max(0, this.life[i] / this.max[i]);
      a[i * 4] = this.p[k]; a[i * 4 + 1] = this.p[k + 1]; a[i * 4 + 2] = this.p[k + 2]; a[i * 4 + 3] = this.size[i] * (g ? 1 : 1 + (1 - t) * 2.6); b[i * 2] = t; b[i * 2 + 1] = g;
    }
    this.a.needsUpdate = true; this.b.needsUpdate = true;
  }
  clear(): void { this.life.fill(0); }
}
