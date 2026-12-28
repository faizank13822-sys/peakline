/** Depth cues: a soft shadow straight below the rider and a faint ring where they will land. */
import * as THREE from 'three';

const quad = () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
export class Marks {
  readonly group = new THREE.Group();
  private blob = new THREE.Mesh(quad(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5, fog: false, uniforms: { uA: { value: 0 } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vU; uniform float uA; void main(){ float r = length(vU); gl_FragColor = vec4(0.02, 0.07, 0.12, pow(max(1.0 - r, 0.0), 1.4) * uA); }' }));
  private ring = new THREE.Mesh(quad(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: true, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, fog: false, uniforms: { uA: { value: 0 }, uT: { value: 0 }, uC: { value: new THREE.Color('#E4572E') } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vU; uniform float uA, uT; uniform vec3 uC; float b(float r, float a, float w){ return smoothstep(a - w, a, r) * (1.0 - smoothstep(a, a + w, r)); } void main(){ float r = length(vU); float in2 = 0.25 + 0.6 * uT; float a = b(r, 0.86, 0.05) * 0.85 + b(r, in2, 0.05) * 0.6 + (1.0 - smoothstep(0.0, 0.07, r)) * 0.8; float t = step(0.12, abs(vU.x)) + step(0.12, abs(vU.y)); a *= t > 0.5 ? 1.0 : 0.25; gl_FragColor = vec4(uC, a * uA); }' }));
  private up = new THREE.Vector3(0, 1, 0);
  constructor() { this.blob.renderOrder = 4; this.ring.renderOrder = 4; this.group.add(this.blob, this.ring); this.ring.visible = false; }
  /** Shadow straight below. clearance is the drop to the snow in metres. */
  shadow(x: number, y: number, z: number, n: THREE.Vector3, clearance: number): void {
    this.blob.position.set(x, y + 0.03, z); this.blob.quaternion.setFromUnitVectors(this.up, n);
    const s = 1.35 + Math.min(2.2, clearance * 0.12); this.blob.scale.set(s, 1, s * 1.25);
    (this.blob.material as THREE.ShaderMaterial).uniforms.uA.value = 0.62 - Math.min(0.24, clearance * 0.018);
  }
  landing(show: number, x = 0, y = 0, z = 0, n: THREE.Vector3 = this.up, t = 1): void {
    this.ring.visible = show > 0.01; if (!this.ring.visible) return;
    this.ring.position.set(x, y + 0.05, z); this.ring.quaternion.setFromUnitVectors(this.up, n); this.ring.scale.set(2.6, 1, 2.6);
    const u = (this.ring.material as THREE.ShaderMaterial).uniforms; u.uA.value = show * 0.6; u.uT.value = Math.min(1, t / 1.6);
  }
}
