// Camera "film" for the Monaco page: eye-adapting exposure (tunnel glare), bloom, filmic tone mapping,
// a warm Riviera grade and a vignette. Ambient occlusion only on the high tier.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Bloom, EffectComposer, FXAA, N8AO, ToneMapping, Vignette } from '@react-three/postprocessing'
import { BlendFunction, Effect, ToneMappingMode, type EffectComposer as ComposerImpl } from 'postprocessing'
import * as THREE from 'three'
import type { Tier } from './quality'

/** Exposure the eye is adapted to; Drive.tsx raises it in the tunnel and lets it fall back after the exit. */
export const look = { exposure: 1, sunset: 0 }

class ExposureEffect extends Effect {
  constructor() {
    super(
      'ExposureEffect',
      /* glsl */ `uniform float exposure;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        outputColor = vec4(inputColor.rgb * exposure, inputColor.a);
      }`,
      { blendFunction: BlendFunction.SRC, uniforms: new Map([['exposure', new THREE.Uniform(1)]]) },
    )
  }
}

/** Late-afternoon grade: warm highlights, slightly cool shadows, a touch more saturation and contrast. */
class GradeEffect extends Effect {
  constructor() {
    super(
      'GradeEffect',
      /* glsl */ `uniform float sunset;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 c = inputColor.rgb;
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        // sunset mood: a gentle warm balance over the whole frame (the sky dome carries the colour itself)
        c *= mix(vec3(1.0), vec3(1.05, 0.985, 0.92), sunset);
        l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, 1.08);
        // highlights warm up; shadows cool by a ratio, not an offset, so near-black stays neutral (an
        // added blue turned the dark tunnel navy)
        c += vec3(0.035, 0.012, -0.03) * smoothstep(0.35, 1.0, l);
        c *= 1.0 + vec3(-0.05, 0.0, 0.07) * (1.0 - smoothstep(0.0, 0.35, l));
        c = mix(c, c * c * (3.0 - 2.0 * c), 0.18);
        outputColor = vec4(clamp(c, 0.0, 1.0), inputColor.a);
      }`,
      { blendFunction: BlendFunction.SRC, uniforms: new Map([['sunset', new THREE.Uniform(0)]]) },
    )
  }
}

export default function Post({ tier }: { tier: Tier }) {
  const exposure = useMemo(() => new ExposureEffect(), [])
  const grade = useMemo(() => new GradeEffect(), [])
  useFrame(() => {
    ;(exposure.uniforms.get('exposure') as THREE.Uniform).value = look.exposure
    ;(grade.uniforms.get('sunset') as THREE.Uniform).value = look.sunset
  })
  const high = tier === 'high'
  // the composer only resizes on window size; follow the governor's resolution changes too, or its passes
  // keep running at the old (larger) size and lowering the resolution saves nothing
  const composer = useRef<ComposerImpl>(null)
  const dpr = useThree((st) => st.viewport.dpr)
  const size = useThree((st) => st.size)
  useEffect(() => composer.current?.setSize(size.width, size.height), [dpr, size])
  // MSAA on the composer target is the costliest per-pixel step; weak GPUs skip it and lean on the resolution governor
  return (
    <EffectComposer ref={composer} multisampling={high ? 4 : 0} enableNormalPass={false}>
      {high ? <N8AO aoRadius={1.6} distanceFalloff={1} intensity={1.6} halfRes quality="performance" /> : <></>}
      <primitive object={exposure} />
      {/* weak GPUs: a shorter, lower-resolution glow chain (it cost as much as the whole scene on an Intel UHD) */}
      <Bloom mipmapBlur luminanceThreshold={0.82} luminanceSmoothing={0.25} intensity={high ? 0.55 : 0.4} levels={high ? 8 : 4} resolutionScale={high ? 0.5 : 0.35} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <primitive object={grade} />
      <Vignette offset={0.32} darkness={0.42} />
      {/* weak GPUs have no MSAA and often run below native resolution, so every rail, kerb and roof edge was a
          hard staircase: one FXAA pass at the end smooths them for a fraction of the cost of multisampling */}
      {high ? <></> : <FXAA />}
    </EffectComposer>
  )
}
