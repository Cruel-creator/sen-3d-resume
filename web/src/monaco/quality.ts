// Render quality tier for the Monaco circuit, picked once from the GPU before the canvas mounts.
// "high" keeps every effect; "low" is for integrated and mobile GPUs, where real-time city shadows,
// the clearcoat sea and a high pixel ratio are what drop the frame rate.
// Override with ?q=high or ?q=low in the URL.

export type Tier = 'high' | 'low'

export interface Quality {
  tier: Tier
  /** Device-pixel-ratio range for the canvas. */
  dpr: [number, number]
  /** The governor may drop resolution this far when frames run slow (below 1 renders under native size). */
  minDpr: number
  shadowMap: number
  /** Buildings, stands, rails and palms cast real-time shadows (the car always does). */
  cityShadows: boolean
  /** Clearcoat + transparency on the sea (a full-screen physical material). */
  fancySea: boolean
  /** Sky reflections on every surface (image-based lighting). Off on weak GPUs, where sampling the reflection
   *  map on every pixel of the city cost about a quarter of the frame; a brighter sky light stands in for it. */
  reflections: boolean
  /** Real-time shadow maps. Off on weak GPUs: the shadow lookups on every lit pixel (the road alone covers much
   *  of the screen) cost about a fifth of the frame there; the car gets a soft painted shadow instead (Drive.tsx). */
  realShadows: boolean
}

const WEAK_GPU = /intel|uhd|iris|mali|adreno|powervr|apple gpu|swiftshader|llvmpipe|microsoft basic/i

function gpuName(): string {
  try {
    const gl = document.createElement('canvas').getContext('webgl2') ?? document.createElement('canvas').getContext('webgl')
    if (!gl) return ''
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER))
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return name
  } catch {
    return ''
  }
}

function pick(): Tier {
  const forced = new URLSearchParams(window.location.search).get('q')
  if (forced === 'high' || forced === 'low') return forced
  const touch = window.matchMedia?.('(pointer: coarse)').matches
  if (touch) return 'low'
  return WEAK_GPU.test(gpuName()) ? 'low' : 'high'
}

// phones are viewed close up, so the resolution floor is higher there (below ~0.75 the road turns to blocks)
const touchScreen = () => !!window.matchMedia?.('(pointer: coarse)').matches

let cached: Quality | null = null

export function quality(): Quality {
  if (cached) return cached
  const tier = pick()
  cached =
    tier === 'high'
      ? { tier, dpr: [1, 2], minDpr: 1, shadowMap: 2048, cityShadows: true, fancySea: true, reflections: true, realShadows: true }
      : // never below native resolution (1): dropping to 0.6 kept the frame rate up but made the whole
        // circuit visibly pixelated; sharp pixels matter more here than the last few fps
        { tier, dpr: [1, touchScreen() ? 1.5 : 2], minDpr: 1, shadowMap: 1024, cityShadows: false, fancySea: false, reflections: false, realShadows: false }
  if (import.meta.env.DEV) console.info(`[monaco] quality: ${tier} (${gpuName()})`)
  return cached
}
