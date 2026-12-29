/**
 * Shader pieces shared by every material: haze that takes the colour of the sky behind it, a baked
 * shadow for the whole mountain plus a live one for the rider, and helpers for painting snow.
 */
import * as THREE from 'three';
import type { Light } from '../parks/builder';

export const U = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunColor: { value: new THREE.Color() },
  uZenith: { value: new THREE.Color() },
  uMid: { value: new THREE.Color() },
  uHorizon: { value: new THREE.Color() },
  uGlow: { value: new THREE.Color() },
  uFogDensity: { value: 0.001 },
  uFogHeight: { value: 60 },
  uFogOn: { value: 1 },
  uCover: { value: 0 },
  uRocky: { value: 0 },
  uDetail: { value: 1 },
  uSparkle: { value: 1 },
  uSnowLift: { value: new THREE.Color() },
};

export const NOISE_GLSL = /* glsl */ `
float pkHash(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float pkNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(pkHash(i), pkHash(i+vec2(1,0)), f.x), mix(pkHash(i+vec2(0,1)), pkHash(i+vec2(1,1)), f.x), f.y); }
float pkFbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a*pkNoise(p); p = p*2.03+17.1; a *= 0.5; } return s; }
`;

const HAZE_GLSL = /* glsl */ `
uniform vec3 uSunDir, uHorizon, uGlow;
uniform float uFogDensity, uFogHeight, uFogOn;
uniform float uCover, uTime;
float pkCH(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float pkCN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(pkCH(i), pkCH(i+vec2(1,0)), f.x), mix(pkCH(i+vec2(0,1)), pkCH(i+vec2(1,1)), f.x), f.y); }
// Gaps in the cloud slide over the mountain and take the sunlight with them.
float pkCloudGap(vec3 w){ if (uCover <= 0.0) return 1.0; vec2 q = (w.xz - uSunDir.xz / max(uSunDir.y, 0.1) * (w.y + 900.0)) * 0.0042 + vec2(uTime * 0.018, uTime * 0.007); float n = pkCN(q) * 0.6 + pkCN(q * 2.3 + 4.0) * 0.3 + pkCN(q * 5.1) * 0.1; return 0.04 + 0.96 * smoothstep(uCover - 0.13, uCover + 0.02, n + 0.13); }
vec3 pkHazeColor(vec3 dir){
  float s = max(dot(normalize(dir), uSunDir), 0.0);
  return mix(uHorizon, uGlow, 0.72 * pow(s, 5.0) + 0.18 * pow(s, 1.5));
}
vec4 pkHaze(vec3 world, vec3 eye){
  vec3 d = world - eye; float l = length(d);
  float k = clamp(d.y / uFogHeight, -2.2, 6.0);
  float h = abs(k) < 0.01 ? 1.0 : (1.0 - exp(-k)) / k;
  float a = 1.0 - exp(-l * uFogDensity * h);
  return vec4(pkHazeColor(d), a * uFogOn);
}
`;

let patched = false;
/** Must run once before any material compiles. */
export function patchThree(): void {
  if (patched) return;
  patched = true;
  const C = THREE.ShaderChunk as unknown as Record<string, string>;
  C.fog_pars_vertex = `#ifdef USE_FOG\n varying vec3 vPkWorld;\n#endif`;
  C.fog_vertex = `#ifdef USE_FOG
  { vec4 pkW = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    pkW = instanceMatrix * pkW;
  #endif
  vPkWorld = ( modelMatrix * pkW ).xyz; }
#endif`;
  C.fog_pars_fragment = `#ifdef USE_FOG\n varying vec3 vPkWorld;\n${HAZE_GLSL}\n#endif`;
  C.fog_fragment = `#ifdef USE_FOG
  { vec4 pkF = pkHaze( vPkWorld, cameraPosition );
  #ifdef PK_ADDITIVE
    gl_FragColor.rgb *= 1.0 - pkF.a;
  #else
    gl_FragColor.rgb = mix( gl_FragColor.rgb, pkF.rgb, pkF.a );
  #endif
  }
#endif`;
  // Light 0 is the sun with a baked shadow of the mountain. Light 1 is dark and only carries the rider's shadow.
  const from = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )';
  const [head, tail] = C.lights_fragment_begin.split(from);
  C.lights_fragment_begin = head + from + tail
    .replace('RE_Direct( directLight, geometryPosition', `
    #if ( UNROLLED_LOOP_INDEX == 0 ) && defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 1 ) && ! defined( PK_NO_RIDER )
      directLight.color *= receiveShadow ? getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowIntensity, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] ) : 1.0;
    #endif
    #ifdef USE_FOG
    if ( UNROLLED_LOOP_INDEX == 0 ) directLight.color *= pkCloudGap( vPkWorld );
    #endif
    #ifdef PK_SUN_OUT
    if ( UNROLLED_LOOP_INDEX == 0 ) pkSunLit = directLight.color;
    #endif
    if ( UNROLLED_LOOP_INDEX == 0 ) RE_Direct( directLight, geometryPosition`);
  THREE.Material.prototype.onBeforeCompile = function (shader) { Object.assign(shader.uniforms, U); };
}

type Shader = THREE.WebGLProgramParametersWithUniforms;
/** Attach a shader edit to a material while keeping the shared uniforms. */
export function hook(m: THREE.Material, key: string, edit: (s: Shader) => void): void {
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); edit(s); };
  m.customProgramCacheKey = () => key;
}
export function inject(src: string, at: string, code: string, before = false): string {
  const tag = `#include <${at}>`;
  if (!src.includes(tag)) throw new Error(`shader chunk ${at} not found`);
  return src.replace(tag, before ? `${code}\n${tag}` : `${tag}\n${code}`);
}

/** Settled snow on anything that faces the sky: rocks, roofs, tower arms, fences. */
export function snowCap(m: THREE.MeshStandardMaterial, amount: number, key: string): void {
  hook(m, `cap-${key}-${amount}`, (s) => {
    s.vertexShader = inject(s.vertexShader, 'fog_pars_vertex', 'varying vec3 vCapN;');
    s.vertexShader = inject(s.vertexShader, 'fog_vertex', `
      vec3 capN = objectNormal;
      #ifdef USE_INSTANCING
        capN = mat3( instanceMatrix ) * capN;
      #endif
      vCapN = normalize( mat3( modelMatrix ) * capN );`);
    s.fragmentShader = inject(s.fragmentShader, 'fog_pars_fragment', `varying vec3 vCapN;\nfloat pkCap;\n${NOISE_GLSL}`);
    s.fragmentShader = inject(s.fragmentShader, 'color_fragment', `
      pkCap = smoothstep( ${(0.82 - amount).toFixed(3)}, ${(1.0 - amount).toFixed(3)}, vCapN.y + ( pkFbm( vPkWorld.xz * 1.7 + vPkWorld.y ) - 0.5 ) * 0.55 );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.86, 0.9, 0.95 ), pkCap );`);
    s.fragmentShader = inject(s.fragmentShader, 'roughnessmap_fragment', 'roughnessFactor = mix( roughnessFactor, 0.85, pkCap );');
    s.fragmentShader = inject(s.fragmentShader, 'metalnessmap_fragment', 'metalnessFactor *= 1.0 - pkCap;');
  });
}

const c = new THREE.Color();
export function applyLight(l: Light): void {
  const e = l.elevation * Math.PI / 180, a = l.azimuth * Math.PI / 180;
  U.uSunDir.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
  U.uSunColor.value.set(l.sun).multiplyScalar(l.sunPower);
  U.uZenith.value.set(l.zenith); U.uMid.value.set(l.mid); U.uHorizon.value.set(l.fog); U.uGlow.value.set(l.glow);
  U.uCover.value = l.cover ?? 0; U.uFogDensity.value = l.fogDensity; U.uFogHeight.value = l.fogHeight;
  U.uSnowLift.value.set(l.skyFill).lerp(c.set(l.sun), 0.35);
}
