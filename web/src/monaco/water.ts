// Harbour water for the Monaco sea: turquoise over the shallows by the quays fading to deep blue offshore,
// and a band of moving foam where the water meets the quay walls, pontoons and moored hulls.
// Both come from one small "distance to the shore" map baked once on the CPU, read with a single texture
// lookup in a patched standard material, so the low tier pays almost nothing for it.
import * as THREE from 'three'
import type { Monaco } from './data'

/** Metres of open water over which the shore map runs from 0 (at the edge) to 1. */
const REACH = 40
/** Map resolution in metres per texel. */
const RES = 2
/** Water depth (metres) at which the shallows tint has fully given way to deep water. */
const DEPTH = 6

export interface Shore {
  map: THREE.DataTexture
  /** minX, minZ, width, depth of the area the map covers (world metres). */
  box: THREE.Vector4
}

function inPoly(x: number, z: number, p: number[]) {
  let inside = false
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

/** Bakes the distance from every water texel to the nearest land, pontoon or moored hull. */
export function shoreMap(m: Monaco, yachts: THREE.Matrix4[]): Shore {
  const { minX, minZ, maxX, maxZ } = m.bounds
  const W = Math.ceil((maxX - minX) / RES), H = Math.ceil((maxZ - minZ) / RES)
  const BIG = 1e6
  const d = new Float32Array(W * H)
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) d[j * W + i] = m.isSea(minX + (i + 0.5) * RES, minZ + (j + 0.5) * RES) ? BIG : 0
  // pontoons and piers stand in the water: they count as shore
  for (const p of m.piers.polys) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
    for (let k = 0; k < p.length; k += 2) {
      x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k])
      z0 = Math.min(z0, p[k + 1]); z1 = Math.max(z1, p[k + 1])
    }
    for (let j = Math.max(0, Math.floor((z0 - minZ) / RES)); j <= Math.min(H - 1, Math.ceil((z1 - minZ) / RES)); j++)
      for (let i = Math.max(0, Math.floor((x0 - minX) / RES)); i <= Math.min(W - 1, Math.ceil((x1 - minX) / RES)); i++)
        if (inPoly(minX + (i + 0.5) * RES, minZ + (j + 0.5) * RES, p)) d[j * W + i] = 0
  }
  // moored yachts: an ellipse per hull (the hull runs along the instance's local z, about len by len/5)
  const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), fw = new THREE.Vector3()
  for (const mt of yachts) {
    mt.decompose(pos, q, sc)
    fw.set(0, 0, 1).applyQuaternion(q)
    const a = sc.z * 0.5, b = sc.z * 0.11
    for (let j = Math.max(0, Math.floor((pos.z - a - minZ) / RES)); j <= Math.min(H - 1, Math.ceil((pos.z + a - minZ) / RES)); j++)
      for (let i = Math.max(0, Math.floor((pos.x - a - minX) / RES)); i <= Math.min(W - 1, Math.ceil((pos.x + a - minX) / RES)); i++) {
        const dx = minX + (i + 0.5) * RES - pos.x, dz = minZ + (j + 0.5) * RES - pos.z
        const u = dx * fw.x + dz * fw.z, v = -dx * fw.z + dz * fw.x
        if ((u / a) ** 2 + (v / b) ** 2 <= 1) d[j * W + i] = 0
      }
  }
  // two-pass chamfer distance (3-4 weights approximate Euclidean within a few percent)
  const S = RES, D = RES * Math.SQRT2
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i
      let v = d[k]
      if (i > 0) v = Math.min(v, d[k - 1] + S)
      if (j > 0) {
        v = Math.min(v, d[k - W] + S)
        if (i > 0) v = Math.min(v, d[k - W - 1] + D)
        if (i < W - 1) v = Math.min(v, d[k - W + 1] + D)
      }
      d[k] = v
    }
  for (let j = H - 1; j >= 0; j--)
    for (let i = W - 1; i >= 0; i--) {
      const k = j * W + i
      let v = d[k]
      if (i < W - 1) v = Math.min(v, d[k + 1] + S)
      if (j < H - 1) {
        v = Math.min(v, d[k + W] + S)
        if (i < W - 1) v = Math.min(v, d[k + W + 1] + D)
        if (i > 0) v = Math.min(v, d[k + W - 1] + D)
      }
      d[k] = v
    }
  // red: distance to the shore; green: water depth over the seabed (0 on land, 1 at DEPTH metres or more)
  const bytes = new Uint8Array(W * H * 2)
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i
      bytes[k * 2] = Math.round(Math.min(1, d[k] / REACH) * 255)
      const depth = d[k] > 0 ? -m.heightAt(minX + (i + 0.5) * RES, minZ + (j + 0.5) * RES) : 0
      bytes[k * 2 + 1] = Math.round(Math.min(1, Math.max(0, depth) / DEPTH) * 255)
    }
  const map = new THREE.DataTexture(bytes, W, H, THREE.RGFormat, THREE.UnsignedByteType)
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping
  map.needsUpdate = true
  return { map, box: new THREE.Vector4(minX, minZ, W * RES, H * RES) }
}

/** Shared uniforms; Sea advances time each frame. */
export const waterUniforms = {
  uTime: { value: 0 },
  uShore: { value: null as THREE.Texture | null },
  uShoreBox: { value: new THREE.Vector4() },
  uShallow: { value: new THREE.Color('#2f8f98') },
  uDeep: { value: new THREE.Color('#0d4a66') },
  uFoam: { value: new THREE.Color('#eef4f2') },
  /** the city mirrored in the harbour (high tier): a small render from below the water, and its projection */
  uReflect: { value: null as THREE.Texture | null },
  uReflMat: { value: new THREE.Matrix4() },
  uReflOn: { value: 0 },
}

if (import.meta.env.DEV) (window as any).__water = waterUniforms

/** Patches a standard or physical material into the harbour water. */
export function patchWater(mat: THREE.MeshStandardMaterial, shore: Shore) {
  waterUniforms.uShore.value = shore.map
  waterUniforms.uShoreBox.value.copy(shore.box)
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, waterUniforms)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWXZ;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWXZ = (modelMatrix * vec4(transformed, 1.0)).xz;')
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vWXZ;
uniform float uTime;
uniform sampler2D uShore;
uniform vec4 uShoreBox;
uniform vec3 uShallow, uDeep, uFoam;
uniform sampler2D uReflect;
uniform mat4 uReflMat;
uniform float uReflOn;
float waterFoam;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec2 suv = (vWXZ - uShoreBox.xy) / uShoreBox.zw;
  float inside = step(0.0, suv.x) * step(suv.x, 1.0) * step(0.0, suv.y) * step(suv.y, 1.0);
  vec2 sd = mix(vec2(1.0), texture2D(uShore, clamp(suv, 0.0, 1.0)).rg, inside);
  float s = sd.r; // 0 at the shore (quay, pontoon, hull), 1 at 40 m or more
  float depth = sd.g; // 0 at the waterline, 1 at 6 m deep or more
  // shallow beaches and the water right by the quays go turquoise; open water deep blue
  diffuseColor.rgb = mix(uShallow, uDeep, 0.5 * smoothstep(0.0, 0.7, s) + 0.5 * smoothstep(0.0, 0.6, depth));
  // foam: a few metres off quays and hulls, and where the water is under a metre deep on the beaches,
  // broken up by drifting interference and by lines lapping in toward the edge
  float edge = max(1.0 - smoothstep(0.0, 0.09, s), 1.0 - smoothstep(0.02, 0.18, depth));
  float n = sin(vWXZ.x * 0.71 + uTime * 0.6) * sin(vWXZ.y * 0.63 - uTime * 0.45)
          + 0.6 * sin((vWXZ.x + vWXZ.y) * 1.9 + uTime * 1.1);
  float lap = 0.5 + 0.5 * sin(min(s * 95.0, depth * 40.0) + uTime * 1.6);
  waterFoam = edge * smoothstep(0.15, 0.85, edge * 0.9 + n * 0.22 + lap * 0.35 - 0.25);
  diffuseColor.rgb = mix(diffuseColor.rgb, uFoam, waterFoam * 0.85);
  diffuseColor.a = mix(diffuseColor.a, 1.0, waterFoam);
}`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.85, waterFoam);')
      // the glitter path: tiny ripples catching the low sun (sharp sparkles) inside a broader warm streak
      // that runs across the harbour towards it. The sun's direction and colour come from atmosphere.ts.
      .replace(
        '#include <opaque_fragment>',
        `if ( uReflOn > 0.5 ) {
  // the quays, hulls and hills mirrored in the water, broken up by the ripples, strongest at a glancing angle
  vec4 rc = uReflMat * vec4( vWXZ.x, 0.0, vWXZ.y, 1.0 );
  // Use horizontal world-space ripples rather than the camera-space normal:
  // looking down used to shift the whole reflected skyline up the screen.
  vec2 flatUV = rc.xy / max(rc.w, 0.0001);
  vec2 ripple = (vec4(normal, 0.0) * viewMatrix).xz;
  vec2 ruv = flatUV + vec2(dot(ripple, vec2(viewMatrix[0].x,viewMatrix[2].x)),
                          dot(ripple, vec2(viewMatrix[0].z,viewMatrix[2].z))) * vec2(.019,.033);
  vec2 margin = min(ruv,vec2(1.)-ruv);
  float validReflection = step(.0001,rc.w)*smoothstep(.0,.04,min(margin.x,margin.y));
  // scaled like the sky reflection it replaces (the environment light runs at about half strength)
  vec3 refl = texture2D( uReflect, clamp( ruv, 0.001, 0.999 ) ).rgb * 0.55;
  float fres = 0.04 + 0.96 * pow( 1.0 - clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 ), 5.0 );
  outgoingLight = mix( outgoingLight, refl, clamp( fres, 0.0, 1.0 ) * 0.7 * validReflection * ( 1.0 - waterFoam ) );
}
#ifdef USE_FOG
{
  vec3 gSun = normalize( ( viewMatrix * vec4( hazeSun.xyz, 0.0 ) ).xyz );
  vec3 gR = reflect( - normalize( vViewPosition ), normal );
  float gD = max( dot( gR, gSun ), 0.0 );
  float gUp = smoothstep( -0.03, 0.05, hazeSun.y ) * hazeSun.w;
  outgoingLight += hazeSunCol.rgb * ( pow( gD, mix(1400.0, 320.0, smoothstep(50., 250., length(vViewPosition))) ) * mix(10., 2.4, smoothstep(50., 250., length(vViewPosition))) + pow( gD, 80.0 ) * 0.3 ) * gUp * ( 1.0 - waterFoam );
}
#endif
#include <opaque_fragment>`,
      )
  }
  mat.customProgramCacheKey = () => 'harbour-water-v2'
  mat.needsUpdate = true
}
