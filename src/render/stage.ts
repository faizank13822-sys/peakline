/** Owns the renderer and everything static in a park. Nothing here can change a score. */
import * as THREE from 'three';
import { QUALITY, type Quality } from '../config';
import type { Park } from '../parks/builder';
import { Forest, Rocks } from './forest';
import { Post } from './post';
import { Props } from './props';
import { applyLight, patchThree, U } from './shared';
import { Sky } from './sky';
import { buildTerrain, thinRun } from './terrain';

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.12, 24000);
  readonly post = new Post();
  readonly sky = new Sky();
  /** Rider, ghost, spray and other moving things. */
  readonly actors = new THREE.Group();
  props: Props | null = null;
  quality: Quality = 'medium';
  scale = 1;
  /** Debug switches for the six layers. */
  layers = [true, true, true, true, true, true];
  /** What Auto quality has given up so far. */
  limits = { shafts: true, reflection: 1, bloom: 1, shadow: 1, ratio: 1 };
  private world: THREE.Group | null = null;
  private forest: Forest | null = null;
  private rocks: Rocks | null = null; private run: THREE.Group | null = null;
  private sun = new THREE.DirectionalLight('#fff', 1);
  private follow = new THREE.DirectionalLight('#fff', 1);
  private fill = new THREE.HemisphereLight('#fff', '#fff', 1);
  private lamps: THREE.PointLight[] = [];
  private envMap: THREE.Texture | null = null;
  private dir = new THREE.Vector3();
  private tmp = new THREE.Vector3(); private ax = new THREE.Vector3(); private ay = new THREE.Vector3();
  park: Park | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    patchThree();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.scene.fog = new THREE.FogExp2('#fff', 0.001);
    this.scene.add(this.sky.mesh, this.sun, this.sun.target, this.follow, this.follow.target, this.fill, this.actors);
    this.sun.castShadow = this.follow.castShadow = true;
    this.follow.intensity = 1; this.follow.color.set(0, 0, 0);
    this.renderer.debug.checkShaderErrors = import.meta.env.MODE !== 'production';
  }

  setQuality(q: Quality, scale = 1): void {
    this.quality = q; this.scale = scale;
    const k = QUALITY[q];
    this.post.settings.samples = k.msaa; this.post.settings.bloomScale = k.bloom; this.post.settings.shafts = k.shafts;
  }

  applyLimits(): void {
    const k = QUALITY[this.quality], l = this.limits, s = this.follow.shadow, size = Math.round(k.shadow * l.shadow);
    this.post.settings.shafts = k.shafts && l.shafts; this.post.settings.bloomScale = k.bloom * l.bloom; this.post.dirty = true;
    if (s.mapSize.x !== size) { s.mapSize.set(size, size); s.map?.dispose(); s.map = null; }
  }

  setPark(park: Park): void {
    this.clear();
    this.park = park;
    const k = QUALITY[this.quality], def = park.def, l = def.light;
    applyLight(l);
    this.sky.set(l, this.renderer);
    this.post.light(l);
    this.envMap = this.sky.env;
    this.scene.environment = this.envMap; this.scene.environmentIntensity = l.fill;
    this.sun.color.set(l.sun); this.sun.intensity = l.sunPower;
    this.fill.color.set(l.skyFill); this.fill.groundColor.set(l.groundFill); this.fill.intensity = l.fill * 1.1;
    // Every real lamp is paid for by every pixel, so parks in daylight have none.
    const lit = def.scenery.lamps || def.scenery.village ? k.lamps : 0;
    while (this.lamps.length > lit) { const p = this.lamps.pop()!; this.scene.remove(p); p.dispose(); }
    while (this.lamps.length < lit) { const p = new THREE.PointLight('#ffb366', 0, 26, 1.7); this.lamps.push(p); this.scene.add(p); }
    const w = this.world = new THREE.Group();
    const land = buildTerrain(park); w.add(land.group); this.run = land.run;
    this.rocks = new Rocks(park, QUALITY[this.quality].treeNear * 0.8); w.add(this.rocks.group);
    this.forest = new Forest(park, this.renderer, k.trees, k.treeNear); w.add(this.forest.group, this.forest.casters);
    this.props = new Props(park, k); w.add(this.props.group);
    this.props.hideInMirror.push(land.run, this.actors);
    this.scene.add(w);
    this.bakeShadow(park, k.staticShadow);
    const s = this.follow.shadow;
    s.mapSize.set(k.shadow, k.shadow); s.radius = 1.6; s.bias = -0.0006; s.normalBias = 0.012;
    const c = s.camera; c.left = c.bottom = -3.4; c.right = c.top = 3.4; c.near = 1; c.far = 700; c.updateProjectionMatrix();
    s.map?.dispose(); s.map = null;
    this.forest.update(this.camera.position, this.dir.set(0, 0, -1), true);
  }

  /** Match the drawing size to the window. */
  private fit(): void {
    const w = Math.max(2, Math.round(this.canvas.clientWidth * this.ratio())), h = Math.max(2, Math.round(this.canvas.clientHeight * this.ratio()));
    if (this.canvas.width !== w || this.canvas.height !== h) this.renderer.setSize(w, h, false);
    this.post.resize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  /** Let the graphics driver prepare every shader at once while the loading screen is up. */
  async warm(): Promise<void> {
    const r = this.renderer; this.fit(); if (!r.extensions.has('KHR_parallel_shader_compile')) return;
    r.setRenderTarget(this.post.main);
    try { await r.compileAsync(this.scene, this.camera); } catch { /* they will be prepared on first use instead */ }
    r.setRenderTarget(null);
  }

  /** One long, thin shadow map covers the entire run, drawn once. Nothing shimmers because nothing moves. */
  private bakeShadow(park: Park, size: number): void {
    const c = park.course, L = U.uSunDir.value, sh = this.sun.shadow, cam = sh.camera;
    const a = new THREE.Vector3(c.centre(-20), c.profile(-20), 20), b = new THREE.Vector3(c.centre(c.length + 40), c.profile(c.length + 40), -(c.length + 40));
    const mid = a.clone().add(b).multiplyScalar(0.5), along = b.clone().sub(a).normalize();
    this.sun.target.position.copy(mid); this.sun.position.copy(mid).addScaledVector(L, 2600);
    this.sun.updateMatrixWorld(); this.sun.target.updateMatrixWorld();
    cam.up.copy(along);
    const back = L.clone(), right = new THREE.Vector3().crossVectors(along, back).normalize(), up = new THREE.Vector3().crossVectors(back, right);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    const edge = Math.min(c.shape.bound + 40, 110), p = new THREE.Vector3();
    for (let d = -20; d <= c.length + 40; d += 12) for (const u of [-edge, -edge / 2, 0, edge / 2, edge]) {
      p.set(c.centre(d) + u, c.nominal(u, d), -d).sub(mid);
      const x = p.dot(right), y = p.dot(up), z = p.dot(back);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    cam.left = x0 - 4; cam.right = x1 + 6; cam.bottom = y0 - 4; cam.top = y1 + 4; cam.near = Math.max(1, 2600 - z1 - 900); cam.far = 2600 - z0 + 60; cam.updateProjectionMatrix();
    const max = this.renderer.capabilities.maxTextureSize, long = Math.min(size, max), wide = Math.min(long / 2, 2048, Math.max(512, long * Math.min(1, (x1 - x0) / (y1 - y0) * 1.6)));
    sh.map?.dispose(); sh.map = null;
    sh.mapSize.set(2 ** Math.round(Math.log2(wide)), long);
    sh.radius = 1.3; sh.bias = -0.0007; sh.normalBias = 0.06;
    const light = this.world!;
    this.forest!.casters.visible = true;
    this.actors.visible = false;
    sh.autoUpdate = false; sh.needsUpdate = true;
    // A tiny render is enough to make the shadow pass run.
    const rt = new THREE.WebGLRenderTarget(4, 4), v = new THREE.PerspectiveCamera(1, 1, 0.1, 0.2);
    this.follow.castShadow = false;
    this.renderer.setRenderTarget(rt); this.renderer.render(this.scene, v); this.renderer.setRenderTarget(null);
    rt.dispose();
    this.follow.castShadow = true;
    this.forest!.casters.visible = false;
    this.actors.visible = true;
    light.traverse((o) => { o.castShadow = false; });
  }

  /** Draw one frame. focus is the rider, whose shadow is live. */
  render(dt: number, focus: THREE.Vector3): void {
    const r = this.renderer, L = this.layers;
    U.uTime.value += dt;
    this.fit(); this.camera.updateMatrixWorld();
    this.camera.getWorldDirection(this.dir);
    this.forest?.update(this.camera.position, this.dir); this.rocks?.update(this.camera.position); if (this.run) thinRun(this.run, this.camera.position);
    this.props?.update(dt, this.camera, this.lamps, focus);

    U.uDetail.value = L[1] ? 1 : 0; U.uSparkle.value = L[1] ? 1 : 0; U.uFogOn.value = L[4] ? 1 : 0;
    if (this.forest) this.forest.group.visible = L[0];
    if (this.rocks) this.rocks.group.visible = L[0];
    if (this.props) { this.props.dressing.visible = L[0]; this.props.air.visible = L[4]; }
    this.scene.environment = L[2] ? this.envMap : null;
    this.post.settings.bloom = L[3]; this.post.settings.grade = L[5];
    const shafts = this.post.settings.shafts; if (!L[4]) this.post.settings.shafts = false;

    // Follow the rider with a small shadow box that moves in whole texels.
    const s = this.follow.shadow, sun = U.uSunDir.value, texel = 6.8 / s.mapSize.x;
    this.ax.set(0, 1, 0).cross(sun).normalize(); this.ay.crossVectors(sun, this.ax);
    const u = Math.round(focus.dot(this.ax) / texel) * texel, v = Math.round((focus.y * this.ay.y + focus.x * this.ay.x + focus.z * this.ay.z) / texel) * texel, d = focus.dot(sun);
    this.tmp.copy(this.ax).multiplyScalar(u).addScaledVector(this.ay, v).addScaledVector(sun, d);
    this.follow.target.position.copy(this.tmp); this.follow.position.copy(this.tmp).addScaledVector(sun, 60);
    this.follow.target.updateMatrixWorld();

    r.info.reset();
    if (L[2]) this.props?.reflect(r, this.scene, this.camera, QUALITY[this.quality].reflection * this.limits.reflection); else this.props?.mirrorsOff();
    r.setRenderTarget(this.post.main);
    r.clear();
    r.render(this.scene, this.camera);
    this.post.finish(r, this.camera);
    this.post.settings.shafts = shafts;
  }
  /** Dense screens are capped by total pixels, so a small sharp laptop does not work harder than a big plain monitor. */
  ratio(): number { const q = QUALITY[this.quality], area = Math.max(1, this.canvas.clientWidth * this.canvas.clientHeight) / 1e6; return Math.min(window.devicePixelRatio || 1, q.pixelRatio, Math.sqrt(q.pixels / area)) * this.scale * this.limits.ratio; }

  /** Free GPU memory before the next park loads. */
  clear(): void {
    if (!this.world) return;
    this.scene.remove(this.world);
    const mats = new Set<THREE.Material>();
    this.world.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose(); (m.userData.levels as THREE.BufferGeometry[] | undefined)?.forEach((g) => g.dispose());
      if (m.material) for (const q of Array.isArray(m.material) ? m.material : [m.material]) mats.add(q);
      if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
    });
    for (const m of mats) m.dispose();
    this.forest?.dispose(); this.props?.dispose();
    this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    this.world = null; this.forest = null; this.props = null; this.rocks = null; this.run = null;
  }
}
