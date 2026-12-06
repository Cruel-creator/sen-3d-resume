// Sunset haze for the Monaco page. three's fog is flat: every object fades by distance alone, so a hillside
// 600 m up hazes as much as the harbour at sea level, and the haze has one colour all round. This swaps in
// height fog (thick over the water, thinning with altitude, so the hills and the Alps stand out of it) that
// glows warm when you look towards the sun. One formula in the shared fog chunk: every material with fog
// gets it, at a handful of instructions per pixel, so the low tier pays nothing measurable.
//
// The uniforms are plain {x,y,z,w} objects. three clones a material's uniforms when it compiles but keeps
// plain objects by reference, so every material reads these same four numbers and one write per frame
// updates them all. With `on` at 0 (any page but Monaco) the chunk falls back to three's own fog.
import { useEffect } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { moodNow, SUN } from './mood'

type V4 = { x: number; y: number; z: number; w: number }
/** xyz: direction towards the sun; w: 1 when the height haze is on. */
const hazeSun: V4 = { x: 0, y: 1, z: 0, w: 0 }
/** rgb: colour of the glow round the sun; w: how strong it is. */
const hazeSunCol: V4 = { x: 1, y: 0.6, z: 0.3, w: 0 }
/** x: density at sea level (per metre); y: falloff with height (per metre); z: sea level; w: most haze. */
const hazeParams: V4 = { x: 3.4e-4, y: 1 / 160, z: 0, w: 0.93 }

const PARS_V = `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vHazeWorld;
#endif`

const VERT = `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  // world position from the view-space one (the view matrix is a rotation and a move, so its inverse is cheap)
  vHazeWorld = transpose( mat3( viewMatrix ) ) * ( mvPosition.xyz - viewMatrix[ 3 ].xyz );
#endif`

const PARS_F = `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vHazeWorld;
  uniform vec4 hazeSun;
  uniform vec4 hazeSunCol;
  uniform vec4 hazeParams;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`

const FRAG = `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  vec3 fogTint = fogColor;
  if ( hazeSun.w > 0.5 ) {
    vec3 hRay = vHazeWorld - cameraPosition;
    float hDist = length( hRay );
    vec3 hDir = hRay / max( hDist, 0.001 );
    // haze integrated along the view ray through air that thins exponentially with height
    float hA = hazeParams.y;
    float hRise = hDir.y * hA * hDist;
    float hK = abs( hRise ) > 0.0001 ? ( 1.0 - exp( - hRise ) ) / hRise : 1.0;
    float hDepth = hazeParams.x * exp( - max( cameraPosition.y - hazeParams.z, 0.0 ) * hA ) * hDist * hK;
    // the far sea always closes into the haze, so the sun's glare on open water never shows past the horizon
    fogFactor = max( min( 1.0 - exp( - hDepth ), hazeParams.w ), smoothstep( 2600.0, 9000.0, hDist ) );
    // light scattered towards the eye: the haze glows warm round the sun and stays cool away from it
    float hSun = max( dot( hDir, hazeSun.xyz ), 0.0 );
    fogTint = mix( fogColor, hazeSunCol.rgb, hazeSunCol.w * ( 0.75 * pow( hSun, 7.0 ) + 0.25 * pow( hSun, 2.0 ) ) );
  }
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogTint, fogFactor );
#endif`

let installed = false
/** Swaps three's fog chunks for the height haze. Runs once, before the first Monaco material compiles. */
function install() {
  if (installed) return
  installed = true
  THREE.ShaderChunk.fog_pars_vertex = PARS_V
  THREE.ShaderChunk.fog_vertex = VERT
  THREE.ShaderChunk.fog_pars_fragment = PARS_F
  THREE.ShaderChunk.fog_fragment = FRAG
  for (const lib of Object.values(THREE.ShaderLib) as { uniforms: Record<string, { value: unknown }> }[]) {
    if (!lib.uniforms?.fogColor) continue
    lib.uniforms.hazeSun = { value: hazeSun }
    lib.uniforms.hazeSunCol = { value: hazeSunCol }
    lib.uniforms.hazeParams = { value: hazeParams }
  }
}
install()
// dev-only handle for tuning in the browser console
if (import.meta.env.DEV) (window as any).__haze = { hazeSun, hazeSunCol, hazeParams }

/** The sun's colour for glints and the haze glow (other modules read it each frame). */
export const sunGlow = { color: new THREE.Color(), intensity: 0 }

const c = new THREE.Color()
const fogC = new THREE.Color()
const WHITE = new THREE.Color(1, 1, 1)
/** Keeps the haze in step with the mood and the sunset; switches it off again when the page unmounts. */
export function Haze() {
  useEffect(() => {
    hazeSun.w = 1
    return () => {
      hazeSun.w = 0
    }
  }, [])
  useFrame(() => {
    const md = moodNow()
    hazeSun.x = SUN.x
    hazeSun.y = SUN.y
    hazeSun.z = SUN.z
    // the glow is the sun's colour lifted towards the haze's own, strongest when the sun is low
    c.set(md.sunColor).lerp(fogC.set(md.fog), 0.45).lerp(WHITE, 0.15).multiplyScalar(1.2)
    hazeSunCol.x = c.r
    hazeSunCol.y = c.g
    hazeSunCol.z = c.b
    hazeSunCol.w = THREE.MathUtils.lerp(0.6, 0.3, THREE.MathUtils.smoothstep(SUN.y, 0.05, 0.5))
    sunGlow.color.set(md.sunColor)
    sunGlow.intensity = md.sunIntensity
  })
  return null
}

/** Shader uniforms for materials that want the sun's direction and colour (water glints): the shared objects. */
export const hazeUniforms = { hazeSun: { value: hazeSun }, hazeSunCol: { value: hazeSunCol } }
