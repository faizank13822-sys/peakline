/** Snow: the run, the kickers, the halfpipe, dyed lines, and the mountains all around. */
import * as THREE from 'three';
import type { Park } from '../parks/builder';
import { clamp, fbm, hash2, lerp, noise2, smooth } from '../sim/math';
import type { Course, Form } from '../sim/surface';
import { hook, inject, NOISE_GLSL, U } from './shared';
import { corduroyMap, grainMap, iceMap, noiseMap, powderMap, rockColor, rockNormal } from './textures';

/** The snow surface shader: corduroy, ripples, scraped ice, light passing through, and sparkle. */
export function snowMaterial(rocky = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, metalness: 0, envMapIntensity: 0.55 });
  m.defines = { PK_SUN_OUT: '' }; if (rocky) m.defines.PK_ROCKY = '';
  hook(m, 'snow', (s) => {
    Object.assign(s.uniforms, { uCord: { value: corduroyMap() }, uPow: { value: powderMap() }, uIceMap: { value: iceMap() }, uGrain: { value: grainMap() }, uNoise: { value: noiseMap() }, uRockC: { value: rockColor() }, uRockN: { value: rockNormal() } });
    s.vertexShader = inject(s.vertexShader, 'fog_pars_vertex', 'attribute vec3 aSnow; attribute vec2 aTrail; varying vec3 vSnow; varying vec2 vTrail;');
    s.vertexShader = inject(s.vertexShader, 'fog_vertex', 'vSnow = aSnow; vTrail = aTrail;');
    s.fragmentShader = inject(s.fragmentShader, 'fog_pars_fragment', /* glsl */ `
      varying vec3 vSnow; varying vec2 vTrail;
      uniform sampler2D uCord, uPow, uIceMap, uGrain, uNoise, uRockC, uRockN;
      uniform float uDetail, uSparkle, uRocky; uniform vec3 uSnowLift;
      vec3 pkSunLit; vec3 pkSky = vec3(0.0); float pkBareRock; vec4 pkCord, pkPow, pkPow2, pkIce; vec3 pkMix; float pkDist, pkSeam; vec3 pkFlatN;
      ${NOISE_GLSL}
      float pkGlint(vec2 p, float cell, vec3 h){
        vec4 g = texture2D(uGrain, p / (256.0 * cell));
        vec3 f = normalize(g.xyz * 2.0 - 1.0);
        return smoothstep(0.988, 1.0, abs(dot(f, h))) * step(0.72, g.w);
      }`);
    s.fragmentShader = inject(s.fragmentShader, 'color_fragment', /* glsl */ `
      pkDist = length(vViewPosition);
      vec2 P = vTrail;
      // Snowcats lay corduroy in passes, each slightly out of step with the last.
      float lane = floor(P.x / 5.4 + 0.5), laneU = P.x - lane * 5.4;
      float seamW = max(0.04, fwidth(P.x)); pkSeam = smoothstep(2.66 - seamW, 2.66 + seamW, abs(laneU) + 0.04) * min(1.0, 0.07 / seamW);
      vec2 cp = vec2(P.x / 1.4 + lane * 0.37 + 0.02 * sin(P.y * 0.09 + lane * 2.0), P.y / 2.8 + lane * 0.21);
      pkCord = texture2D(uCord, cp);
      pkPow = texture2D(uPow, P / 6.0);
      pkPow2 = texture2D(uPow, P.yx / 27.0 + 0.37);
      pkIce = texture2D(uIceMap, P / 5.0);
      float broad = texture2D(uNoise, P * 0.0028).r - 0.47, patchy = texture2D(uNoise, P * 0.0194 + 0.25).r;
      float chop = smoothstep(0.42, 0.72, patchy + broad) * vSnow.x * 0.75;
      pkMix = vec3(vSnow.x * (1.0 - chop), vSnow.y + chop, vSnow.z * smoothstep(0.1, 0.6, vSnow.z * 0.9 + patchy - 0.42));
      pkMix.xy *= 1.0 - pkMix.z;
      vec3 snowC = mix(vec3(0.84, 0.87, 0.91), vec3(0.91, 0.93, 0.96), pkMix.y);
      snowC *= 0.955 + 0.1 * broad + 0.07 * (pkPow.a - 0.45) * pkMix.y + 0.10 * (pkCord.a - 0.55) * pkMix.x;
      snowC = mix(snowC, vec3(0.50, 0.66, 0.74) * (0.85 + 0.35 * pkIce.a), pkMix.z * 0.8);
      // Wind strips the steepest faces down to rock.
      pkBareRock = 0.0;
      #ifdef PK_ROCKY
      { vec3 gx = normalize(cross(dFdx(vPkWorld), dFdy(vPkWorld))); float up = abs(gx.y);
        vec4 rk = texture2D(uRockN, vPkWorld.zy * 0.13 + vPkWorld.x * 0.07), rk2 = texture2D(uRockN, vPkWorld.yx * 0.034 + vPkWorld.z * 0.021);
        float face = up + (rk2.a - 0.4) * 0.34 + (rk.a - 0.4) * 0.2 + (patchy - 0.5) * 0.12;
        pkBareRock = uRocky * vSnow.y * (1.0 - smoothstep(0.700, 0.735, face)) * smoothstep(0.02, 0.12, 0.95 - up);
        snowC = mix(snowC, texture2D(uRockC, vPkWorld.zy * 0.13 + vPkWorld.x * 0.07).rgb * vec3(0.42, 0.45, 0.5) * (0.55 + 0.9 * rk.a), pkBareRock); }
      #endif
      diffuseColor.rgb = snowC;`);
    s.fragmentShader = inject(s.fragmentShader, 'roughnessmap_fragment', /* glsl */ `
      roughnessFactor = pkMix.x * (0.60 + 0.22 * pkCord.a) + pkMix.y * (0.74 + 0.2 * pkPow.a) + pkMix.z * (0.16 + 0.3 * pkIce.a);
      roughnessFactor = clamp(roughnessFactor + smoothstep(20.0, 120.0, pkDist) * 0.12 * (1.0 - pkMix.z), 0.12, 0.98);`);
    s.fragmentShader = inject(s.fragmentShader, 'normal_fragment_maps', /* glsl */ `
      pkFlatN = normal;
      vec2 dn = (pkCord.xy - 0.502) * 2.0 * pkMix.x * 0.85 + (pkPow.xy - 0.502) * 2.0 * (pkMix.y * 0.75 + pkMix.x * 0.16) + (pkPow2.xy - 0.502) * (0.55 * pkMix.y + 0.22 * pkMix.x) + (pkIce.xy - 0.502) * 1.3 * pkMix.z;
      dn.x += sign(laneU) * pkSeam * 0.35 * pkMix.x;
      dn *= uDetail * 0.85;
      #ifdef PK_ROCKY
      dn = mix(dn, (texture2D(uRockN, vPkWorld.zy * 0.13 + vPkWorld.x * 0.07).xy - 0.502) * 2.6, pkBareRock);
      #endif
      vec3 tu = (viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz, td = (viewMatrix * vec4(0.0, 0.0, -1.0, 0.0)).xyz;
      normal = normalize(normal + tu * dn.x + td * dn.y);`);
    // Rough snow sees the same soft sky from every angle, so only bare ice pays for a real reflection of it.
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );', `
      vec3 iblRadiance = iblIrradiance * RECIPROCAL_PI;
      if ( pkMix.z > 0.02 ) iblRadiance = mix( iblRadiance, getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ), smoothstep( 0.02, 0.3, pkMix.z ) );`)
      .replace('irradiance += getIBLIrradiance( geometryNormal );', 'pkSky = getIBLIrradiance( geometryNormal ); irradiance += pkSky;').replace('iblIrradiance * RECIPROCAL_PI', 'pkSky * RECIPROCAL_PI'));
    s.fragmentShader = inject(s.fragmentShader, 'lights_fragment_end', /* glsl */ `
      {
        vec3 L = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz), V = normalize(vViewPosition);
        float ndl = clamp(dot(normal, L), 0.0, 1.0), wrap = clamp((dot(pkFlatN, L) + 0.32) / 1.32, 0.0, 1.0);
        // Light travels a little way under the surface and comes back out warm.
        reflectedLight.directDiffuse += diffuseColor.rgb * pkSunLit * vec3(1.0, 0.60, 0.40) * max(wrap - ndl * 0.8, 0.0) * 0.16;
        float through = pow(clamp(dot(V, -L) * 0.5 + 0.5, 0.0, 1.0), 6.0);
        reflectedLight.directDiffuse += pkSunLit * vec3(1.0, 0.68, 0.45) * through * 0.035 * pkMix.y;
        // Crystals: a facet only flashes when it mirrors the sun into the lens.
        float near = 1.0 - smoothstep(16.0, 46.0, pkDist);
        if (uSparkle > 0.0 && near > 0.0) {
          vec3 h = normalize((vec4(normalize(L + V), 0.0) * viewMatrix).xyz);
          float lod = log2(max(pkDist, 1.0) * 0.0019 / 0.0035), k = max(floor(lod), 0.0), c = 0.0035 * exp2(k);
          float g = mix(pkGlint(P, c, h), pkGlint(P, c * 2.0, h), lod < 0.0 ? 0.0 : fract(lod)) * (0.4 + 0.6 * exp(-pkDist * 0.09));
          reflectedLight.directSpecular += (1.0 - pkBareRock) * pkSunLit * g * near * uSparkle * 1.5 * (0.35 + 0.65 * pkMix.y);
        }
      }`);
  });
  return m;
}

interface Built { geo: THREE.BufferGeometry }
function finish(pos: Float32Array, nor: Float32Array | null, snow: Uint8Array, trail: Float32Array, index: Uint16Array | Uint32Array): Built {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSnow', new THREE.BufferAttribute(snow, 3, true));
  geo.setAttribute('aTrail', new THREE.BufferAttribute(trail, 2));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  if (nor) geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); else geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return { geo };
}

const COLS: number[] = [];
{
  const add = (to: number, step: number) => { let u = COLS.length ? COLS[COLS.length - 1] : 0; while (u < to - 1e-6) { u = Math.min(to, u + step); COLS.push(u); } };
  COLS.push(0); add(21, 0.7); add(48, 1.5); add(120, 4); add(250, 10);
}
const ALL = [...COLS.slice(1).reverse().map((x) => -x), ...COLS];

function snowMix(c: Course, u: number, d: number, out: number[]): void {
  const hw = c.shape.half(d), a = Math.abs(u);
  let powder = c.shape.powderAll ? 1 : smooth(hw - 0.5, hw + 1.2, a + noise2(d * 0.3, u * 0.2, 4) * 0.5);
  let ice = c.shape.iceAll && a < hw ? 0.85 : 0;
  for (const p of c.ice) if (d > p.d0 && d < p.d1) ice = Math.max(ice, smooth(p.u0 - 1, p.u0 + 1.5, u) * (1 - smooth(p.u1 - 1.5, p.u1 + 1, u)) * smooth(p.d0, p.d0 + 4, d) * (1 - smooth(p.d1 - 4, p.d1, d)));
  // Lines of riders polish the snow in front of every lip.
  for (const f of c.forms) if (f.feature && f.style === 'park' && d > f.d0 - 26 && d < f.d1) ice = Math.max(ice, 0.75 * smooth(f.d0 - 26, f.d0, d) * (1 - smooth(0.6, 2.6, Math.abs(u - f.u))));
  powder = clamp(powder, 0, 1);
  out[0] = (1 - powder) * 255; out[1] = powder * 255; out[2] = ice * 255;
}

function runMeshes(park: Park, mat: THREE.Material, group: THREE.Group): void {
  const c = park.course, step = c.length > 1400 ? 1.5 : 1, from = -78, to = c.length + 188;
  const rows = Math.ceil((to - from) / step) + 1, cols = ALL.length, h = new Float32Array(rows * cols), px = new Float32Array(rows * cols);
  const pipe = c.pipes[0];
  for (let r = 0; r < rows; r++) {
    const d = from + r * step, cx = c.centre(d);
    for (let k = 0; k < cols; k++) {
      const u = ALL[k];
      let y = c.ground(u, d);
      if (pipe && d > pipe.d0 - 0.5 && d < pipe.d1 + 0.5 && Math.abs(u) < pipe.half + 0.35) y -= 3;
      h[r * cols + k] = y; px[r * cols + k] = cx + u;
    }
  }
  const block = 48, mix = [0, 0, 0];
  for (let r0 = 0; r0 < rows - 1; r0 += block) {
    const n = Math.min(block, rows - 1 - r0) + 1;
    const pos = new Float32Array(n * cols * 3), nor = new Float32Array(n * cols * 3), sn = new Uint8Array(n * cols * 3), tr = new Float32Array(n * cols * 2);
    for (let r = 0; r < n; r++) {
      const R = r0 + r, d = from + R * step, up = Math.max(0, R - 1), dn = Math.min(rows - 1, R + 1);
      for (let k = 0; k < cols; k++) {
        const i = r * cols + k, g = R * cols + k, kl = Math.max(0, k - 1), kr = Math.min(cols - 1, k + 1);
        const hx = (h[R * cols + kr] - h[R * cols + kl]) / (ALL[kr] - ALL[kl]);
        const bend = (px[dn * cols + k] - px[up * cols + k]) / ((dn - up) * step);
        const hd = (h[dn * cols + k] - h[up * cols + k]) / ((dn - up) * step) - bend * hx;
        const l = 1 / Math.sqrt(1 + hx * hx + hd * hd);
        pos[i * 3] = px[g]; pos[i * 3 + 1] = h[g]; pos[i * 3 + 2] = -d;
        nor[i * 3] = -hx * l; nor[i * 3 + 1] = l; nor[i * 3 + 2] = hd * l;
        snowMix(c, ALL[k], d, mix);
        sn[i * 3] = mix[0]; sn[i * 3 + 1] = mix[1]; sn[i * 3 + 2] = mix[2];
        tr[i * 2] = ALL[k]; tr[i * 2 + 1] = d;
      }
    }
    // Far blocks skip rows but keep every column, so neighbouring blocks always share the same edge.
    const index = (skip: number) => {
      const idx = new Uint16Array(Math.ceil((n - 1) / skip) * (cols - 1) * 6); let q = 0;
      for (let r = 0; r < n - 1; r += skip) for (let k = 0; k < cols - 1; k++) { const a = r * cols + k, b = a + 1, e = Math.min(n - 1, r + skip) * cols + k, f = e + 1; idx[q++] = a; idx[q++] = b; idx[q++] = e; idx[q++] = b; idx[q++] = f; idx[q++] = e; }
      return new THREE.BufferAttribute(idx, 1);
    };
    const full = finish(pos, nor, sn, tr, index(1).array as Uint16Array).geo;
    const levels = [full, ...[2, 4].map((skip) => { const g = new THREE.BufferGeometry(); for (const [name, at] of Object.entries(full.attributes)) g.setAttribute(name, at); g.setIndex(index(skip)); g.boundingSphere = full.boundingSphere; return g; })];
    const mesh = new THREE.Mesh(full, mat);
    mesh.receiveShadow = true; mesh.castShadow = true; mesh.userData.levels = levels;
    group.add(mesh);
  }
}

/** A ramp, cliff top or roof as a solid, cut where it meets the ground. */
export function formGeometry(c: Course, f: Form): THREE.BufferGeometry {
  const n = Math.ceil((f.d1 - f.d0) / 0.5), tall = Math.max(...Array.from(f.h, (y, i) => y - c.ground(f.u, f.d0 + i * 0.25)));
  const flank = f.style === 'natural' || f.style === 'cliff' ? f.lipHeight / f.side * 1.6 + 1.4 : Math.min(14, tall / Math.max(0.3, f.side) + 0.6), us: number[] = [];
  const m = Math.max(6, Math.ceil(f.hw * 2 / 0.6)), fl = Math.max(3, Math.ceil(flank / 0.5));
  for (let i = fl; i > 0; i--) us.push(-f.hw - flank * i / fl);
  for (let i = 0; i <= m; i++) us.push(-f.hw + 2 * f.hw * i / m);
  for (let i = 1; i <= fl; i++) us.push(f.hw + flank * i / fl);
  const w = us.length, pos: number[] = [], sn: number[] = [], tr: number[] = [], idx: number[] = [];
  const groom = f.style === 'park' || f.style === 'rail', put = (u: number, d: number, y: number, ice: number, g = groom) => {
    pos.push(c.centre(d) + u, y, -d); sn.push(g ? 255 : 0, g ? 0 : 255, ice); tr.push(u, d);
  };
  for (let i = 0; i <= n; i++) {
    const d = f.d0 + (f.d1 - f.d0) * i / n;
    for (const du of us) {
      const u = f.u + du, a = Math.abs(du), top = c.formTop(f, u, d), g = c.ground(u, d);
      const worn = groom && a < f.hw ? 230 * smooth(0.35, 1, i / n) * (1 - smooth(f.hw * 0.3, f.hw * 0.75, a)) : 0;
      put(u, d, top > g - 0.12 ? top + (a > f.hw - 0.05 ? 0 : 0.004) : g - 0.12, worn);
    }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < w - 1; k++) {
    const a = i * w + k; idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
  }
  // The back wall under the lip, with its own vertices for a hard edge.
  if (f.style !== 'cliff') {
    const base = pos.length / 3;
    for (const du of us) { const u = f.u + du, top = Math.max(c.formTop(f, u, f.d1), c.ground(u, f.d1) - 0.12); put(u, f.d1 + 0.001, top, 90, false); }
    for (const du of us) put(f.u + du, f.d1 + 0.12, c.ground(f.u + du, f.d1 + 0.2) - 0.15, 60, false);
    for (let k = 0; k < w - 1; k++) { const a = base + k; idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  }
  return finish(new Float32Array(pos), null, new Uint8Array(sn), new Float32Array(tr), new Uint32Array(idx)).geo;
}

/** Broken rock wall under a cliff lip. */
function cliffGeometry(c: Course, f: Form): THREE.BufferGeometry {
  const reach = f.hw + f.lipHeight / f.side * 1.6 + 1, n = Math.ceil(reach * 2 / 0.55), rows = Math.max(6, Math.ceil(f.lipHeight / 0.45));
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= n; i++) {
    const u = f.u - reach + 2 * reach * i / n, t = j / rows;
    const top = Math.max(c.formTop(f, u, f.d1), c.ground(u, f.d1)) + 0.02, bottom = c.ground(u, f.d1 + 1.4) - 0.6;
    const h = Math.max(0, top - bottom), y = top - h * t;
    const block = (hash2(Math.floor(u / 1.7), Math.floor(y / 1.1), 3) - 0.35) * 1.0 + fbm(u * 0.45, y * 0.5, 3, 7) * 1.4;
    const out = (0.1 + t * 1.0 + block * smooth(0, 0.18, t)) * Math.min(1, h / 2.5);
    pos.push(c.centre(f.d1) + u + noise2(u, y, 5) * 0.2 * Math.min(1, t * 4), y, -(f.d1 + Math.max(-0.05, out)));
    uv.push(u / 4, y / 4);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const flat = g.toNonIndexed(); flat.computeVertexNormals(); g.dispose();
  return flat;
}

function pipeGeometry(c: Course): THREE.BufferGeometry {
  const p = c.pipes[0], sec: [number, number, number][] = [];
  const arc = 26;
  for (let i = 0; i <= 8; i++) sec.push([p.flat * i / 8, 0, 0]);
  for (let i = 1; i <= arc; i++) { const a = p.max * i / arc; sec.push([p.flat + p.r * Math.sin(a), p.r * (1 - Math.cos(a)), a]); }
  const full = [...sec.slice(1).reverse().map(([a, b, t]): [number, number, number] => [-a, b, t]), ...sec];
  const n = Math.ceil((p.d1 - p.d0) / 1.2), w = full.length, pos: number[] = [], nor: number[] = [], sn: number[] = [], tr: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const d = p.d0 + (p.d1 - p.d0) * i / n, y0 = p.y0 - (d - p.d0) * Math.tan(p.slope);
    let run = 0;
    for (let k = 0; k < w; k++) {
      const [a, b, t] = full[k], s = Math.sign(a) || 1;
      pos.push(p.x + a, y0 + b / p.cos, -d);
      nor.push(-s * Math.sin(t), Math.cos(t) * p.cos, -Math.cos(t) * p.sin);
      sn.push(150, 40, 65 + 90 * smooth(0.5, 1.2, t));
      if (k > 0) run += Math.hypot(a - full[k - 1][0], b - full[k - 1][1]);
      tr.push(run, d);
    }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < w - 1; k++) { const a = i * w + k; idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  // Rounded coping and the first strip of deck.
  for (const s of [-1, 1]) {
    const base = pos.length / 3, deck = p.lip / p.cos;
    const strip: [number, number, number][] = [[p.half, 0, 0.25], [p.half + 0.12, 0.05, 0.75], [p.half + 0.4, 0.03, 1], [p.half + 1.4, 0.015, 1]];
    for (let i = 0; i <= n; i++) {
      const d = p.d0 + (p.d1 - p.d0) * i / n, y0 = p.y0 - (d - p.d0) * Math.tan(p.slope);
      for (const [a, b, up] of strip) { pos.push(p.x + s * a, y0 + deck + b, -d); nor.push(-s * (1 - up), up, 0); sn.push(120, 135, 0); tr.push(s * a, d); }
    }
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const a = base + i * 4 + k; if (s > 0) idx.push(a, a + 1, a + 4, a + 1, a + 5, a + 4); else idx.push(a, a + 4, a + 1, a + 1, a + 4, a + 5); }
  }
  return finish(new Float32Array(pos), new Float32Array(nor), new Uint8Array(sn), new Float32Array(tr), new Uint32Array(idx)).geo;
}

/** Dye sprayed on the snow: lips, knuckles and landing edges, as real parks mark them. */
function dyeLines(c: Course, color: string): THREE.Mesh | null {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const ribbon = (pts: [number, number][], width: number, lift: number) => {
    const b = pos.length / 3;
    let run = 0;
    for (let i = 0; i < pts.length; i++) {
      const [u, d] = pts[i], [ua, da] = pts[Math.max(0, i - 1)], [ub, db] = pts[Math.min(pts.length - 1, i + 1)];
      const l = Math.hypot(ub - ua, db - da) || 1, nu = (db - da) / l * width / 2, nd = -(ub - ua) / l * width / 2;
      if (i) run += Math.hypot(u - ua, d - da);
      for (const s of [-1, 1]) { const uu = u + nu * s, dd = d + nd * s, x = c.centre(dd) + uu; pos.push(x, c.height(x, -dd) + lift, -dd); uv.push(s, run); }
      if (i) { const k = b + (i - 1) * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
  };
  const line = (u0: number, d0: number, u1: number, d1: number, step = 0.5): [number, number][] => {
    const n = Math.max(1, Math.ceil(Math.hypot(u1 - u0, d1 - d0) / step));
    return Array.from({ length: n + 1 }, (_, i) => [lerp(u0, u1, i / n), lerp(d0, d1, i / n)]);
  };
  for (const f of c.forms) {
    if (!f.feature || (f.style !== 'park' && f.style !== 'natural')) continue;
    if (f.style === 'park') {
      ribbon(line(f.u - f.hw + 0.1, f.d1 - 0.2, f.u + f.hw - 0.1, f.d1 - 0.2), 0.24, 0.022);
      for (const s of [-1, 1]) ribbon(line(f.u + s * (f.hw - 0.12), f.d1 - Math.min(9, (f.d1 - f.d0) * 0.7), f.u + s * (f.hw - 0.12), f.d1 - 0.2), 0.16, 0.022);
    } else ribbon(line(f.u - f.hw, f.d1 - 0.25, f.u + f.hw, f.d1 - 0.25), 0.16, 0.025);
    if (f.gap > 0 && f.landing > 0) {
      const k = f.d1 + f.gap, w = f.hw + 5.5, run = f.landing * Math.cos(f.landAngle * Math.PI / 180);
      ribbon(line(f.u - w, k, f.u + w, k), 0.42, 0.03);
      for (const s of [-1, 1]) for (let q = 0; q < run - 3; q += 7) ribbon(line(f.u + s * w, k + q, f.u + s * w, k + q + 4), 0.3, 0.03);
      ribbon(line(f.u - w, k + run * 0.62, f.u + w, k + run * 0.62), 0.16, 0.03);
    }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.9, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide });
  hook(m, 'dye', (s) => {
    s.vertexShader = inject(s.vertexShader, 'fog_pars_vertex', 'varying vec2 vDye;'); s.vertexShader = inject(s.vertexShader, 'fog_vertex', 'vDye = uv;');
    s.vertexShader = s.vertexShader.replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\n#ifndef USE_UV\n#endif');
    s.fragmentShader = inject(s.fragmentShader, 'fog_pars_fragment', `varying vec2 vDye;\n${NOISE_GLSL}`);
    s.fragmentShader = inject(s.fragmentShader, 'color_fragment', 'diffuseColor.a *= (1.0 - smoothstep(0.45, 1.0, abs(vDye.x) + (pkNoise(vPkWorld.xz * 14.0) - 0.5) * 0.7)) * (0.72 + 0.28 * pkNoise(vPkWorld.xz * 5.0));');
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true; mesh.renderOrder = 1;
  return mesh;
}

/** Everything beyond the park: ridges, peaks and the valley, one continuous sheet. */
function mountains(park: Park): THREE.Mesh {
  const c = park.course, s = park.def.scenery.ridge, from = -78, to = c.length + 188, W = 250;
  const rings = 156, far = 9000, sea = park.def.scenery.cloudSea;
  // Walk the rectangle around the park, fanning out at the corners.
  const base: [number, number, number, number][] = [];
  const sides: [number, number, number, number, number, number][] = [
    [-W, from, W, from, 0, -1], [W, from, W, to, 1, 0], [W, to, -W, to, 0, 1], [-W, to, -W, from, -1, 0],
  ];
  // The two downhill corners fill most of the view, so they get the finest steps.
  const counts = [8, 0, 16, 0].map((v) => v || Math.min(170, Math.round((to - from) / 17))), fans = [34, 120, 120, 34];
  sides.forEach(([u0, d0, u1, d1, nu, nd], i) => {
    const n = counts[i], next = sides[(i + 1) % 4], fan = fans[i];
    for (let k = 0; k < n; k++) base.push([lerp(u0, u1, k / n), lerp(d0, d1, k / n), nu, nd]);
    for (let k = 0; k < fan; k++) { const t = k / fan * Math.PI / 2; base.push([u1, d1, nu * Math.cos(t) + next[4] * Math.sin(t), nd * Math.cos(t) + next[5] * Math.sin(t)]); }
  });
  const drop = c.profile(c.length), fall = -drop / c.length;
  const height = (x: number, d: number, r: number, edge: number): number => {
    const dd = clamp(d, -600, c.length + 900), valley = -dd * fall - 60 - 70 * smooth(200, 900, r);
    // Bend the grid before folding the noise, so ridges wander instead of standing in rows of teeth.
    const wx = x + 420 * noise2(x / 1300 + 3, d / 1300, s.seed + 71) + 130 * noise2(x / 420, d / 420 + 9, s.seed + 72), wd = d + 420 * noise2(x / 1300, d / 1300 + 5, s.seed + 73) + 130 * noise2(x / 420 + 7, d / 420, s.seed + 74);
    let ridge = 0, a = 1, f = 1 / 1750, prev = 1;
    const gap = 14 + r * 0.043;
    for (let o = 0; o < 6; o++) { const keep = smooth(1.3, 2.8, 1 / (f * gap)); if (keep <= 0) break; const v = noise2(wx * f + s.seed * 3.1, wd * f + s.seed * 1.7, s.seed + o * 7); let n = 1.1 - Math.sqrt(v * v + (o < 2 ? 0.022 : 0.006)); n *= n; ridge += lerp(0.42, n, keep) * a * prev; prev = Math.min(1, n); a *= 0.44; f *= 2.07; }
    const mass = 0.42 + 1.25 * Math.pow(noise2(x / 2300 + 9, d / 2300, s.seed + 60) * 0.5 + 0.5, 1.5);
    const env = smooth(s.near * 0.35, s.near * 1.7, r) * (0.55 + 0.45 * smooth(1500, 6000, r));
    const m = valley + (ridge - 0.62) * 560 * s.height * mass * env + 60 * env;
    return lerp(edge, m, smooth(30, 330, r));
  };
  const n = base.length, pos = new Float32Array((rings + 1) * n * 3), light = new Float32Array((rings + 1) * n), sun = U.uSunDir.value, tan = sun.y / Math.hypot(sun.x, sun.z);
  const sl = Math.hypot(sun.x, sun.z), sx = sun.x / sl, sd = -sun.z / sl;
  const rad = Array.from({ length: rings + 1 }, (_, i) => (i === 0 ? 0 : 14 * (Math.pow(far / 14 + 1, i / rings) - 1)));
  const edge = base.map(([u, d]) => c.nominal(u, d));
  const at = (x: number, d: number): number => {
    // Outward distance from the park rectangle, good enough for shadow marching.
    const u = x - c.centre(d), r = Math.hypot(Math.max(0, Math.abs(u) - W), Math.max(0, from - d, d - to));
    if (r <= 0) return -1e9;
    return height(x, d, r, c.profile(clamp(d, from, to)));
  };
  for (let j = 0; j <= rings; j++) for (let i = 0; i < n; i++) {
    const [u, d, nu, nd] = base[i], r = rad[j], x = c.centre(d) + u + nu * r, dd = d + nd * r, k = (j * n + i) * 3;
    const y = height(x, dd, r, edge[i]);
    pos[k] = x; pos[k + 1] = y; pos[k + 2] = -dd;
    let lit = 1;
    if (j > 3) for (let q = 1, l = 60; q < 13; q++, l *= 1.38) { const h = at(x + sx * l, dd + sd * l) - (y + tan * l); if (h > 0) lit = Math.min(lit, Math.max(0, 1 - h / (l * 0.045 + 6))); }
    light[j * n + i] = lit;
  }
  const idx: number[] = [];
  for (let j = 0; j < rings; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n; idx.push(a, a + n, b, b, a + n, b + n); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aLit', new THREE.BufferAttribute(light, 1));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, envMapIntensity: 0.55 });
  hook(m, `far-${park.def.id}`, (q) => {
    q.uniforms.uSea = { value: sea ?? -1e5 };
    q.uniforms.uRockN = { value: rockNormal() };
    q.vertexShader = inject(q.vertexShader, 'fog_pars_vertex', 'attribute float aLit; varying float vLit; varying vec3 vGeoN;');
    q.vertexShader = inject(q.vertexShader, 'fog_vertex', 'vLit = aLit; vGeoN = objectNormal;');
    q.fragmentShader = inject(q.fragmentShader, 'fog_pars_fragment', `varying float vLit; varying vec3 vGeoN; uniform sampler2D uRockN; float pkRock; vec4 pkRn;\n${NOISE_GLSL}`);
    q.fragmentShader = inject(q.fragmentShader, 'color_fragment', /* glsl */ `
      pkRn = texture2D(uRockN, vPkWorld.xz * 0.0042 + vPkWorld.y * 0.003);
      vec4 rn2 = texture2D(uRockN, vPkWorld.zx * 0.021 + vPkWorld.y * 0.017);
      float steep = 1.0 - normalize(vGeoN).y;
      float gully = pkFbm(vec2(dot(vPkWorld.xz, vec2(0.021, 0.017)), vPkWorld.y * 0.012));
      pkRock = smoothstep(${(0.03 + s.snow * 0.1).toFixed(3)}, ${(0.14 + s.snow * 0.12).toFixed(3)}, steep + (gully - 0.5) * 0.4 + (rn2.a - 0.5) * 0.24);
      vec3 rockC = mix(vec3(0.10, 0.105, 0.12), vec3(0.21, 0.20, 0.205), rn2.a);
      float wood = ${park.def.scenery.dark ? '1.0' : '0.65'} * smoothstep(0.42, 0.62, pkFbm(vPkWorld.xz * 0.006)) * (1.0 - smoothstep(-70.0, 60.0, vPkWorld.y - ${(drop * 0.45).toFixed(1)})) * (1.0 - smoothstep(0.35, 0.6, steep));
      wood *= smoothstep(0.35, 0.62, pkNoise(vPkWorld.xz * 0.16));
      diffuseColor.rgb = mix(mix(vec3(0.86, 0.89, 0.94), rockC, pkRock), vec3(0.045, 0.075, 0.08), wood * 0.85);`);
    q.fragmentShader = inject(q.fragmentShader, 'normal_fragment_maps', /* glsl */ `
      { vec2 dn = (pkRn.xy - 0.502) * 2.6 + (rn2.xy - 0.502) * (0.6 + pkRock * 1.8);
        normal = normalize(normal + (viewMatrix * vec4(dn.x, 0.0, dn.y, 0.0)).xyz * 0.8); }`);
    q.fragmentShader = q.fragmentShader.replace('#include <lights_fragment_begin>', '#define PK_FAR_LIT\n#include <lights_fragment_begin>')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= vLit; reflectedLight.directSpecular *= vLit;');
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false; mesh.receiveShadow = false; mesh.castShadow = false; mesh.renderOrder = 60;
  return mesh;
}

/** A sea of cloud filling the valley, lit along the crests by the low sun. */
function cloudSea(park: Park): THREE.Mesh {
  const c = park.course, level = c.profile(c.length) + park.def.scenery.cloudSea!;
  const g = new THREE.PlaneGeometry(24000, 24000, 220, 220);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    // Pack detail near the middle.
    const x = p.getX(i) / 12000, z = p.getZ(i) / 12000, k = Math.max(Math.abs(x), Math.abs(z)), e = Math.pow(k, 1.5) + 0.02;
    p.setX(i, x / (k || 1) * e * 12000); p.setZ(i, z / (k || 1) * e * 12000);
  }
  const m = new THREE.ShaderMaterial({
    fog: false, uniforms: { ...U },
    vertexShader: /* glsl */ `
      varying vec3 vW; varying float vH; uniform float uTime; ${NOISE_GLSL}
      float swell(vec2 q){ vec2 t = vec2(uTime * 1.4, uTime * 0.5); return pkFbm((q + t) * 0.0021) * 74.0 + pkFbm((q - t) * 0.0085) * 26.0; }
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vH = swell(w.xz); w.y += vH - 52.0; vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vW; varying float vH; uniform float uTime; uniform vec3 uSunDir, uSunColor, uZenith, uMid, uHorizon, uGlow; uniform float uFogDensity, uFogOn;
      ${NOISE_GLSL}
      float swell(vec2 q){ vec2 t = vec2(uTime * 1.4, uTime * 0.5); return pkFbm((q + t) * 0.0021) * 74.0 + pkFbm((q - t) * 0.0085) * 26.0 + pkFbm((q + t) * 0.034) * 6.0; }
      void main(){
        float e = 9.0, h = swell(vW.xz);
        vec3 n = normalize(vec3(h - swell(vW.xz + vec2(e, 0.0)), e, h - swell(vW.xz + vec2(0.0, e))));
        vec3 v = normalize(vW - cameraPosition);
        float ndl = clamp((dot(n, uSunDir) + 0.25) / 1.25, 0.0, 1.0), crest = smoothstep(34.0, 66.0, h);
        vec3 col = mix(uZenith * 0.55 + uMid * 0.25, uMid * 0.95, crest) + uSunColor * 0.13 * ndl * (0.35 + crest) + uSunColor * 0.05 * pow(max(dot(v, uSunDir), 0.0), 3.0) * crest;
        float s = max(dot(v, uSunDir), 0.0);
        vec3 haze = mix(uHorizon, uGlow, 0.72 * pow(s, 5.0) + 0.18 * pow(s, 1.5));
        float l = length(vW - cameraPosition);
        col = mix(col, haze, (1.0 - exp(-l * uFogDensity * 0.55)) * uFogOn);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(0, level, -c.length / 2); mesh.renderOrder = 80; // After the land, so hidden cloud costs nothing.
  mesh.frustumCulled = false;
  return mesh;
}

/** Swap far blocks of the run for lighter ones. */
export function thinRun(run: THREE.Group, cam: THREE.Vector3): void {
  for (const m of run.children as THREE.Mesh[]) { const g = m.userData.levels as THREE.BufferGeometry[], b = g[0].boundingSphere!, d = cam.distanceTo(b.center) - b.radius; m.geometry = g[d < 60 ? 0 : d < 260 ? 1 : 2]; }
}
export interface TerrainParts { group: THREE.Group; run: THREE.Group }
export function buildTerrain(park: Park): TerrainParts {
  U.uRocky.value = park.def.shape.powderAll ? 1 : 0;
  const group = new THREE.Group(), run = new THREE.Group(), c = park.course;
  group.add(run);
  const rocky = !!park.def.shape.powderAll;
  runMeshes(park, snowMaterial(rocky), run);
  const twoSided = snowMaterial(rocky); twoSided.side = THREE.DoubleSide;
  const rock = new THREE.MeshStandardMaterial({ map: rockColor(), normalMap: rockNormal(), normalScale: new THREE.Vector2(1.6, 1.6), roughness: 0.93 });
  for (const f of c.forms) {
    if (f.style === 'roof') continue;
    const mesh = new THREE.Mesh(formGeometry(c, f), twoSided);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    if (f.style === 'cliff') {
      const wall = new THREE.Mesh(cliffGeometry(c, f), rock);
      wall.castShadow = wall.receiveShadow = true;
      group.add(wall);
    }
  }
  if (c.pipes.length) { const mesh = new THREE.Mesh(pipeGeometry(c), twoSided); mesh.receiveShadow = true; mesh.castShadow = true; group.add(mesh); }
  const dye = dyeLines(c, park.def.light.elevation > 25 ? '#1a7fb4' : '#0b5aa6');
  if (dye) group.add(dye);
  group.add(mountains(park));
  if (park.def.scenery.cloudSea !== undefined) group.add(cloudSea(park));
  return { group, run };
}
