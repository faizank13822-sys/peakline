/** Sky dome, and the environment map everything shiny reflects. */
import * as THREE from 'three';
import type { Light } from '../parks/builder';
import { NOISE_GLSL, U } from './shared';

const vertex = /* glsl */ `
varying vec3 vDir;
void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`;

const fragment = /* glsl */ `
varying vec3 vDir;
uniform vec3 uSunDir, uZenith, uMid, uHorizon, uGlow, uSunColor, uSkyHorizon, uCloudTint;
uniform float uTime, uStars, uClouds, uMoon, uDisk;
${NOISE_GLSL}
void main(){
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0), s = max(dot(d, uSunDir), 0.0);
  vec2 flatDir = normalize(d.xz + 1e-5), flatSun = normalize(uSunDir.xz + 1e-5);
  float side = dot(flatDir, flatSun) * 0.5 + 0.5;
  vec3 low = mix(uHorizon, uSkyHorizon, pow(side, 1.6));
  vec3 col = mix(low, uMid, smoothstep(0.0, 0.2, h));
  col = mix(col, uZenith, smoothstep(0.1, 0.75, h));
  col = mix(col, uGlow, (0.72 * pow(s, 5.0) + 0.18 * pow(s, 1.5)) * exp(-h * 5.0) * (1.0 - uMoon * 0.6));
  // Thin, wind-drawn cloud lit from underneath.
  if (uClouds > 0.0 && d.y > 0.0) {
    vec2 p = d.xz / (d.y + 0.16);
    vec2 w = vec2(pkFbm(p * 0.7 + 3.0), pkFbm(p * 0.7 + 9.0));
    float n = pkFbm(vec2(p.x * 1.1 + p.y * 0.5, p.y * 2.6 - p.x * 0.8) + w * 1.6 + uTime * 0.004);
    float fine = pkFbm(p * 7.0 + w * 4.0);
    float c = smoothstep(1.02 - uClouds * 0.72, 1.2 - uClouds * 0.35, n + fine * 0.22) * smoothstep(0.015, 0.12, d.y);
    vec3 lit = mix(uMid * 0.75, uCloudTint, 0.25 + 0.75 * pow(side, 2.0)) * (0.8 + 0.7 * pow(s, 3.0));
    col = mix(col, lit, c * 0.8);
  }
  if (uStars > 0.0) {
    vec2 g = vec2(atan(d.z, d.x) * 90.0, asin(clamp(d.y, -1.0, 1.0)) * 90.0 * 1.6);
    vec2 cell = floor(g), f = fract(g) - 0.5;
    float r = pkHash(cell), size = pkHash(cell + 7.7);
    vec2 off = (vec2(pkHash(cell + 1.3), pkHash(cell + 2.9)) - 0.5) * 0.7;
    float star = step(0.955, r) * smoothstep(0.16 * (0.4 + size), 0.0, length(f - off));
    col += star * uStars * (0.6 + size * 2.4) * smoothstep(0.02, 0.35, d.y) * vec3(0.85, 0.92, 1.0);
  }
  // Sun or moon.
  float disk = smoothstep(uMoon > 0.5 ? 0.99978 : 0.99972, uMoon > 0.5 ? 0.99986 : 0.99986, dot(d, uSunDir));
  col += uSunColor * uDisk * (disk * (uMoon > 0.5 ? 3.0 : 9.0) + 0.06 * pow(s, 240.0) + 0.012 * pow(s, 30.0) * (1.0 - uMoon));
  gl_FragColor = vec4(col, 1.0);
}`;

export class Sky {
  readonly mesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  env: THREE.Texture | null = null;
  private target: THREE.WebGLRenderTarget | null = null;
  constructor() {
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
      uniforms: {
        ...U, uSkyHorizon: { value: new THREE.Color() }, uCloudTint: { value: new THREE.Color() },
        uStars: { value: 0 }, uClouds: { value: 0 }, uMoon: { value: 0 }, uDisk: { value: 1 },
      },
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 100; // Last, behind everything solid, so only the sky you can see is painted.
  }
  set(l: Light, renderer: THREE.WebGLRenderer): void {
    const u = this.mesh.material.uniforms;
    u.uSkyHorizon.value.set(l.horizon); u.uCloudTint.value.set(l.cloudTint);
    u.uStars.value = l.stars; u.uClouds.value = l.clouds; u.uMoon.value = l.elevation > 25 ? 1 : 0;
    // Environment map: the sky above and lit snow below.
    this.target?.dispose();
    const pm = new THREE.PMREMGenerator(renderer), scene = new THREE.Scene();
    const dome = this.mesh.clone();
    u.uDisk.value = 0.25;
    scene.add(dome);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(l.skyFill).lerp(new THREE.Color(l.groundFill), 0.5).multiplyScalar(0.75), fog: false }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.7;
    scene.add(floor);
    this.target = pm.fromScene(scene, 0.02, 0.1, 50);
    this.env = this.target.texture;
    u.uDisk.value = 1;
    pm.dispose(); floor.geometry.dispose(); floor.material.dispose();
  }
  dispose(): void { this.target?.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
