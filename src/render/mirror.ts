/** Planar reflection for ice: a half-size second view, broken up by the surface and masked by settled snow. */
import * as THREE from 'three';
import type { Course } from '../sim/surface';
import { hook, inject, NOISE_GLSL } from './shared';
import { iceMap } from './textures';

export interface Sheet { d0: number; d1: number; u0: number; u1: number; amount: number; tint: string; cover: number }
export class Mirror {
  readonly mesh: THREE.Mesh;
  private rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
  private cam = new THREE.PerspectiveCamera();
  private mat4 = new THREE.Matrix4();
  private uniforms = { uMirror: { value: this.rt.texture as THREE.Texture | null }, uMirrorM: { value: this.mat4 }, uAmount: { value: 1 }, uOn: { value: 1 } };
  private n = new THREE.Vector3(0, 1, 0); private p = new THREE.Vector3();
  constructor(private course: Course, private sheet: Sheet, private flat: boolean) {
    const s = sheet, nd = Math.ceil((s.d1 - s.d0) / 1), nu = Math.ceil((s.u1 - s.u0) / 0.8), pos: number[] = [], tr: number[] = [], idx: number[] = [];
    const level = flat ? course.height(course.centre(s.d0 + 30), -(s.d0 + 30)) : 0;
    for (let i = 0; i <= nd; i++) for (let k = 0; k <= nu; k++) {
      const d = s.d0 + (s.d1 - s.d0) * i / nd, u = s.u0 + (s.u1 - s.u0) * k / nu, x = course.centre(d) + u;
      pos.push(x, (flat ? Math.min(level + 0.03, course.ground(u, d) + 0.03) : course.ground(u, d)) + 0.02, -d); tr.push(u, d);
    }
    for (let i = 0; i < nd; i++) for (let k = 0; k < nu; k++) { const a = i * (nu + 1) + k; idx.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(tr, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ color: s.tint, roughness: 0.13, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, envMapIntensity: 0.5 });
    this.uniforms.uAmount.value = s.amount;
    hook(m, `mirror-${s.cover}`, (q) => {
      Object.assign(q.uniforms, this.uniforms, { uIce: { value: iceMap() }, uSheet: { value: new THREE.Vector4(s.u0, s.u1, s.d0, s.d1) } });
      q.vertexShader = inject(q.vertexShader, 'fog_pars_vertex', 'uniform mat4 uMirrorM; varying vec4 vMir; varying vec2 vTr;');
      q.vertexShader = inject(q.vertexShader, 'fog_vertex', 'vMir = uMirrorM * vec4(vPkWorld, 1.0); vTr = uv;');
      q.fragmentShader = inject(q.fragmentShader, 'fog_pars_fragment', `varying vec4 vMir; varying vec2 vTr; uniform sampler2D uMirror, uIce; uniform float uAmount, uOn; uniform vec4 uSheet; vec4 pkI; float pkBare;\n${NOISE_GLSL}`);
      q.fragmentShader = inject(q.fragmentShader, 'color_fragment', /* glsl */ `
        pkI = texture2D(uIce, vTr / 5.0) * 0.6 + texture2D(uIce, vTr.yx / 13.0) * 0.4;
        // Drifted snow lies in soft tongues across the ice and stays dull.
        float drift = pkFbm(vTr * vec2(0.16, 0.07) + 3.0) + 0.35 * pkFbm(vTr * 0.6) - 0.17;
        pkBare = 1.0 - smoothstep(${(0.62 - s.cover * 0.3).toFixed(3)}, ${(0.8 - s.cover * 0.3).toFixed(3)}, drift);
        vec2 q = vec2(min(vTr.x - uSheet.x, uSheet.y - vTr.x), min(vTr.y - uSheet.z, uSheet.w - vTr.y));
        pkBare *= smoothstep(0.0, 1.6, q.x + pkFbm(vTr * 0.8) - 0.5) * smoothstep(0.0, 5.0, q.y);
        float crack = smoothstep(0.035, 0.0, abs(pkFbm(vTr * 0.33 + 20.0) - 0.48)) * 0.35;
        diffuseColor.rgb = diffuseColor.rgb * (0.7 + 0.6 * pkI.a) + crack;
        diffuseColor.a = pkBare * 0.93;`);
      q.fragmentShader = inject(q.fragmentShader, 'normal_fragment_maps', 'normal = normalize(normal + (viewMatrix * vec4(pkI.x - 0.502, 0.0, pkI.y - 0.502, 0.0)).xyz * 0.5);');
      q.fragmentShader = inject(q.fragmentShader, 'lights_fragment_end', /* glsl */ `
        { vec2 uvm = vMir.xy / vMir.w + (pkI.xy - 0.502) * 0.16 / (1.0 + length(vViewPosition) * 0.03);
          float f = 0.05 + 0.95 * pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.6);
          vec3 r = texture2D(uMirror, uvm).rgb * 0.5 + texture2D(uMirror, uvm + vec2(0.0, 0.006)).rgb * 0.25 + texture2D(uMirror, uvm - vec2(0.0, 0.006)).rgb * 0.25;
          reflectedLight.indirectSpecular += min(r, vec3(9.0)) * f * uAmount * uOn; }`);
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.receiveShadow = true; this.mesh.renderOrder = 2;
  }
  private size = new THREE.Vector2(); private was: boolean[] = [];
  private v = new THREE.Vector3(); private t = new THREE.Vector3(); private plane = new THREE.Plane(); private clip = new THREE.Vector4(); private q = new THREE.Vector4();
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, k: number, hide: THREE.Object3D[]): void {
    const s = this.sheet, d = Math.max(s.d0 + 4, Math.min(s.d1 - 4, -cam.position.z + 9)), u = (s.u0 + s.u1) / 2, x = this.course.centre(d) + u;
    if (-cam.position.z < s.d0 - 140 || -cam.position.z > s.d1 + 60) { this.uniforms.uOn.value = 0; return; }
    this.uniforms.uOn.value = 1;
    this.p.set(x, this.course.ground(u, d), -d);
    if (this.flat) this.n.set(0, 1, 0); else { const e = 5; this.n.set(0, 2 * e, -(this.course.ground(u, d - e) - this.course.ground(u, d + e))).normalize(); }
    const size = r.getDrawingBufferSize(this.size), w = Math.max(64, Math.round(size.x * k)), h = Math.max(64, Math.round(size.y * k));
    if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    const c = this.cam, mirror = (o: THREE.Vector3) => { const q = this.v.copy(o).sub(this.p).dot(this.n); return o.addScaledVector(this.n, -2 * q); };
    c.position.copy(cam.position); mirror(c.position);
    cam.getWorldDirection(this.t).add(cam.position); mirror(this.t);
    c.up.set(0, 1, 0).applyQuaternion(cam.quaternion).reflect(this.n);
    c.lookAt(this.t); c.near = cam.near; c.far = cam.far; c.updateMatrixWorld(); c.projectionMatrix.copy(cam.projectionMatrix);
    this.mat4.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // Clip everything below the ice.
    this.plane.setFromNormalAndCoplanarPoint(this.n, this.p).applyMatrix4(c.matrixWorldInverse);
    const pr = c.projectionMatrix, cl = this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant), q = this.q;
    q.x = (Math.sign(cl.x) + pr.elements[8]) / pr.elements[0]; q.y = (Math.sign(cl.y) + pr.elements[9]) / pr.elements[5]; q.z = -1; q.w = (1 + pr.elements[10]) / pr.elements[14];
    cl.multiplyScalar(2 / cl.dot(q)); pr.elements[2] = cl.x; pr.elements[6] = cl.y; pr.elements[10] = cl.z + 1 - 0.003; pr.elements[14] = cl.w;
    const was = this.was; for (let i = 0; i < hide.length; i++) { was[i] = hide[i].visible; hide[i].visible = false; } this.mesh.visible = false;
    const tex = this.uniforms.uMirror.value; this.uniforms.uMirror.value = null;
    r.setRenderTarget(this.rt); r.clear(); r.render(scene, c); r.setRenderTarget(null);
    this.uniforms.uMirror.value = tex;
    for (let i = 0; i < hide.length; i++) hide[i].visible = was[i]; this.mesh.visible = true;
  }
  off(): void { this.uniforms.uOn.value = 0; }
  dispose(): void { this.rt.dispose(); }
}
