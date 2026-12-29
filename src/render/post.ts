/**
 * The film stage: scene to HDR, then light shafts, bloom, tone mapping, grade, vignette and grain.
 * Colour is converted for the screen once, in the last pass.
 */
import * as THREE from 'three';
import type { Light } from '../parks/builder';
import { U } from './shared';

const quad = new THREE.BufferGeometry();
quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const VERT = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, fog: false, toneMapped: false });

export interface PostSettings { bloom: boolean; shafts: boolean; grade: boolean; samples: number; bloomScale: number }

export class Post {
  main!: THREE.WebGLRenderTarget;
  private levels: THREE.WebGLRenderTarget[] = [];
  private ups: THREE.WebGLRenderTarget[] = [];
  private mask!: THREE.WebGLRenderTarget; private shaft!: THREE.WebGLRenderTarget;
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private tri = new THREE.Mesh(quad);
  settings: PostSettings = { bloom: true, shafts: true, grade: true, samples: 4, bloomScale: 0.5 };
  private w = 0; private h = 0;
  shaftPower = 1;
  /** Set when a setting that needs new buffers has changed. */
  dirty = false;
  flash = 0; fade = 0;

  private bright = pass(/* glsl */ `varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx; uniform float uThr;
    void main(){ vec3 c = vec3(0.0); float w = 0.0;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 s = min(texture2D(tSrc, vUv + vec2(float(x), float(y)) * uPx).rgb, vec3(40.0)); float k = 1.0 / (1.0 + max(s.r, max(s.g, s.b))); c += s * k; w += k; }
      c /= w; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(uThr, uThr * 1.7, l), 1.0); }`,
    { tSrc: { value: null }, uPx: { value: new THREE.Vector2() }, uThr: { value: 2.2 } });
  private down = pass(/* glsl */ `varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx;
    void main(){ vec4 c = texture2D(tSrc, vUv) * 4.0; c += texture2D(tSrc, vUv + uPx) + texture2D(tSrc, vUv - uPx) + texture2D(tSrc, vUv + vec2(uPx.x, -uPx.y)) + texture2D(tSrc, vUv + vec2(-uPx.x, uPx.y)); gl_FragColor = c / 8.0; }`,
    { tSrc: { value: null }, uPx: { value: new THREE.Vector2() } });
  private up = pass(/* glsl */ `varying vec2 vUv; uniform sampler2D tSrc, tAdd; uniform vec2 uPx; uniform float uK;
    void main(){ vec4 c = texture2D(tSrc, vUv + vec2(-uPx.x * 2.0, 0.0)) + texture2D(tSrc, vUv + vec2(uPx.x * 2.0, 0.0)) + texture2D(tSrc, vUv + vec2(0.0, uPx.y * 2.0)) + texture2D(tSrc, vUv + vec2(0.0, -uPx.y * 2.0));
      c += 2.0 * (texture2D(tSrc, vUv + uPx) + texture2D(tSrc, vUv - uPx) + texture2D(tSrc, vUv + vec2(uPx.x, -uPx.y)) + texture2D(tSrc, vUv + vec2(-uPx.x, uPx.y)));
      gl_FragColor = c / 12.0 * uK + texture2D(tAdd, vUv); }`,
    { tSrc: { value: null }, tAdd: { value: null }, uPx: { value: new THREE.Vector2() }, uK: { value: 0.85 } });
  /** Only open sky near the sun feeds the shafts, so trees and ridges cut them into beams. */
  private sunMask = pass(/* glsl */ `varying vec2 vUv; uniform sampler2D tSrc, tDepth; uniform vec2 uSun; uniform float uAspect;
    void main(){ float d = texture2D(tDepth, vUv).x; vec2 q = (vUv - uSun) * vec2(uAspect, 1.0); float r = length(q);
      vec3 c = min(texture2D(tSrc, vUv).rgb, vec3(6.0)); float sky = step(0.99999, d);
      gl_FragColor = vec4(c * sky * exp(-r * 2.6), 1.0); }`,
    { tSrc: { value: null }, tDepth: { value: null }, uSun: { value: new THREE.Vector2() }, uAspect: { value: 1 } });
  private shafts = pass(/* glsl */ `varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uSun; uniform float uSeed;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uSeed) * 43758.5453); }
    void main(){ vec2 stepv = (uSun - vUv) / 40.0 * 0.92; vec2 p = vUv + stepv * h(gl_FragCoord.xy); vec3 c = vec3(0.0); float k = 1.0, w = 0.0;
      for (int i = 0; i < 40; i++) { vec2 q = clamp(p, 0.0, 1.0); c += texture2D(tSrc, q).rgb * k * step(abs(p.x - 0.5), 0.75) * step(abs(p.y - 0.5), 0.75); w += k; k *= 0.965; p += stepv; }
      gl_FragColor = vec4(c / w, 1.0); }`,
    { tSrc: { value: null }, uSun: { value: new THREE.Vector2() }, uSeed: { value: 0 } });
  private final = pass(/* glsl */ `varying vec2 vUv; uniform sampler2D tSrc, tBloom, tShaft; uniform float uBloom, uShaft, uExposure, uGrade, uContrast, uSat, uTime, uFade, uVig; uniform vec3 uShadow, uHigh, uFadeColor;
    vec3 agxContrast(vec3 x){ vec3 x2 = x*x, x4 = x2*x2; return 15.5*x4*x2 - 40.14*x4*x + 31.96*x4 - 6.868*x2*x + 0.4298*x2 + 0.1191*x - 0.00232; }
    vec3 agx(vec3 c){
      const mat3 IN = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
      const mat3 OUT = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
      c = IN * max(c, 1e-6); c = clamp((log2(c) + 12.47393) / 16.5, 0.0, 1.0); c = agxContrast(c);
      return c; }
    vec3 agxOut(vec3 c){ const mat3 OUT = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116); return OUT * c; }
    float rand(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tSrc, vUv).rgb;
      c += texture2D(tBloom, vUv).rgb * uBloom + texture2D(tShaft, vUv).rgb * uShaft;
      c *= uExposure;
      c = agx(c);
      if (uGrade > 0.5) {
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, 1.22 * uSat);
        // Teal into the shadows, amber into the highlights, and a gentle S through the middle.
        c = mix(c, c * (0.62 + uShadow * 1.35), (1.0 - smoothstep(0.02, 0.52, l)) * 0.62);
        c = mix(c, c * (0.74 + uHigh * 0.42), smoothstep(0.42, 0.95, l) * 0.3);
        c = clamp(c, 0.0, 1.0);
        c = mix(c, c * c * (3.0 - 2.0 * c), (uContrast - 1.0) * 4.0 + 0.36);
      }
      c = agxOut(c);
      vec2 q = vUv - 0.5; c *= mix(1.0, 1.0 - smoothstep(0.32, 0.95, length(q * vec2(1.05, 1.15))) * 0.5, uVig);
      c += (rand(gl_FragCoord.xy + fract(uTime) * 91.7) - 0.5) * 0.022 * uGrade;
      c = mix(c, uFadeColor, uFade);
      // AgX already ends in display-referred values close to sRGB, so this is the single output conversion.
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
    { tSrc: { value: null }, tBloom: { value: null }, tShaft: { value: null }, uBloom: { value: 0.1 }, uShaft: { value: 0 }, uExposure: { value: 1 }, uGrade: { value: 1 }, uContrast: { value: 1.05 }, uSat: { value: 1 }, uTime: U.uTime, uFade: { value: 0 }, uVig: { value: 1 }, uShadow: { value: new THREE.Color() }, uHigh: { value: new THREE.Color() }, uFadeColor: { value: new THREE.Color('#dfeaee') } });

  constructor() { this.tri.frustumCulled = false; this.scene.add(this.tri); }

  light(l: Light): void {
    const u = this.final.uniforms;
    u.uExposure.value = l.exposure; u.uContrast.value = l.contrast; u.uSat.value = l.saturation;
    (u.uShadow.value as THREE.Color).set(l.gradeShadow); (u.uHigh.value as THREE.Color).set(l.gradeHigh);
    // Keep the grade colours as pure tints of equal weight.
    for (const k of ['uShadow', 'uHigh'] as const) { const c = u[k].value as THREE.Color, m = Math.max(c.r, c.g, c.b); c.multiplyScalar(0.62 / m); }
    this.shaftPower = l.elevation > 25 ? 0.05 : 0.3;
  }

  resize(w: number, h: number): void {
    if (w === this.w && h === this.h && !this.dirty && this.main && this.main.samples === this.settings.samples) return;
    this.dirty = false;
    this.w = w; this.h = h;
    this.free();
    const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false } as const;
    this.main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.settings.samples, depthBuffer: true, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    // Only the light shafts read depth back, and copying it costs a millisecond.
    this.main.resolveDepthBuffer = this.settings.shafts;
    let bw = Math.max(8, Math.round(w * this.settings.bloomScale)), bh = Math.max(8, Math.round(h * this.settings.bloomScale));
    this.mask = new THREE.WebGLRenderTarget(Math.round(w / 4), Math.round(h / 4), o); this.shaft = new THREE.WebGLRenderTarget(Math.round(w / 4), Math.round(h / 4), o);
    for (let i = 0; i < 6 && bw > 6 && bh > 6; i++) {
      this.levels.push(new THREE.WebGLRenderTarget(bw, bh, o)); this.ups.push(new THREE.WebGLRenderTarget(bw, bh, o));
      bw = Math.ceil(bw / 2); bh = Math.ceil(bh / 2);
    }
  }
  private free(): void {
    this.main?.depthTexture?.dispose(); this.main?.dispose(); this.mask?.dispose(); this.shaft?.dispose();
    for (const t of [...this.levels, ...this.ups]) t.dispose();
    this.levels = []; this.ups = [];
  }
  private draw(r: THREE.WebGLRenderer, m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.tri.material = m; r.setRenderTarget(to); r.render(this.scene, this.cam);
  }

  private sun = new THREE.Vector3(); private look = new THREE.Vector3();
  finish(r: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void {
    const f = this.final.uniforms, L = this.levels, V = this.ups;
    const auto = r.autoClear; r.autoClear = false;
    f.tSrc.value = this.main.texture;
    if (this.settings.bloom) {
      this.bright.uniforms.tSrc.value = this.main.texture; this.bright.uniforms.uPx.value.set(1 / this.w, 1 / this.h);
      this.draw(r, this.bright, L[0]);
      for (let i = 1; i < L.length; i++) { this.down.uniforms.tSrc.value = L[i - 1].texture; this.down.uniforms.uPx.value.set(1 / L[i - 1].width, 1 / L[i - 1].height); this.draw(r, this.down, L[i]); }
      let src = L[L.length - 1];
      for (let i = L.length - 2; i >= 0; i--) { const u = this.up.uniforms; u.tSrc.value = src.texture; u.tAdd.value = L[i].texture; u.uPx.value.set(0.5 / src.width, 0.5 / src.height); this.draw(r, this.up, V[i]); src = V[i]; }
      f.tBloom.value = src.texture; f.uBloom.value = 0.16;
    } else { f.tBloom.value = null; f.uBloom.value = 0; }
    // Shafts fade out as the sun leaves the frame.
    this.sun.copy(U.uSunDir.value).multiplyScalar(500).add(camera.position).project(camera);
    const ahead = U.uSunDir.value.dot(camera.getWorldDirection(this.look)) > 0.05;
    const sx = this.sun.x * 0.5 + 0.5, sy = this.sun.y * 0.5 + 0.5, edge = Math.max(0, Math.max(Math.abs(sx - 0.5), Math.abs(sy - 0.5)) - 0.5);
    const k = this.settings.shafts && ahead ? Math.max(0, 1 - edge / 0.75) * this.shaftPower : 0;
    if (k > 0.002) {
      const m = this.sunMask.uniforms; m.tSrc.value = this.main.texture; m.tDepth.value = this.main.depthTexture; m.uSun.value.set(sx, sy); m.uAspect.value = this.w / this.h;
      this.draw(r, this.sunMask, this.mask);
      this.shafts.uniforms.tSrc.value = this.mask.texture; this.shafts.uniforms.uSun.value.set(sx, sy); this.shafts.uniforms.uSeed.value = U.uTime.value % 7;
      this.draw(r, this.shafts, this.shaft);
      f.tShaft.value = this.shaft.texture;
    } else f.tShaft.value = null;
    f.uShaft.value = k; f.uGrade.value = this.settings.grade ? 1 : 0; f.uFade.value = this.fade; f.uVig.value = this.settings.grade ? 1 : 0;
    this.draw(r, this.final, null);
    r.autoClear = auto;
  }
  dispose(): void { this.free(); }
}
