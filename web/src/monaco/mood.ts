// Lighting moods for the Monaco circuit: a sunset that deepens into dusk over the lap (the default), late
// afternoon, golden hour or early morning. Each mood moves the sun and retunes sky, haze, ambient light and
// exposure. Cycled with the HUD's Mood button or L, and remembered on this device.
import { useSyncExternalStore } from 'react'
import * as THREE from 'three'

export type MoodId = 'evening' | 'afternoon' | 'golden' | 'morning'

export interface Mood {
  label: string
  /** direction towards the sun */
  sun: [number, number, number]
  sunColor: string
  sunIntensity: number
  hemiSky: string
  hemiGround: string
  hemiIntensity: number
  fog: string
  turbidity: number
  rayleigh: number
  mie: number
  exposure: number
  /** Where the mood ends up by the finish line: the race drives `dusk.t` from 0 (start) to 1 (finish). */
  end?: Partial<Omit<Mood, 'label' | 'end'>>
}

export const MOODS: Record<MoodId, Mood> = {
  evening: {
    label: 'Sunset',
    // a sunset for the whole lap: the sun already low and orange over the sea at the start, warm haze and a
    // pink sky; by the flag it sits on the horizon in a red-violet dusk with the city lights coming on
    sun: [-0.76, 0.05, 0.64],
    sunColor: '#ff9752',
    sunIntensity: 2.2,
    hemiSky: '#c7a8a6',
    hemiGround: '#7d5c4a',
    hemiIntensity: 0.68,
    fog: '#d6a98c',
    turbidity: 12,
    rayleigh: 3.6,
    mie: 0.02,
    exposure: 1.15,
    end: {
      sun: [-0.8, 0.008, 0.6],
      sunColor: '#ff4d2b',
      sunIntensity: 1.15,
      hemiSky: '#7c6f9e',
      hemiGround: '#4f3b3a',
      hemiIntensity: 0.62,
      fog: '#a97c86',
      turbidity: 13,
      rayleigh: 3.8,
      mie: 0.024,
      exposure: 1.4,
    },
  },
  afternoon: {
    label: 'Afternoon',
    sun: [-0.6, 0.42, 0.62],
    sunColor: '#ffd6a3',
    sunIntensity: 3.3,
    hemiSky: '#d6e4ef',
    hemiGround: '#c9b38a',
    hemiIntensity: 0.7,
    fog: '#c4cfd6',
    turbidity: 8,
    rayleigh: 1.5,
    mie: 0.008,
    exposure: 0.95,
  },
  golden: {
    label: 'Golden hour',
    // low over the sea to the west: long shadows down the streets, warm faces on the buildings
    sun: [-0.78, 0.15, 0.6],
    sunColor: '#ffad66',
    sunIntensity: 3.0,
    hemiSky: '#e6cdb4',
    hemiGround: '#8f6f50',
    hemiIntensity: 0.55,
    fog: '#dcbfa0',
    turbidity: 10,
    rayleigh: 2.6,
    mie: 0.012,
    exposure: 1.02,
  },
  morning: {
    label: 'Morning',
    // up behind the Alps to the east: cool, clean light and a crisp blue sky
    sun: [0.62, 0.36, -0.7],
    sunColor: '#fff1dc',
    sunIntensity: 3.0,
    hemiSky: '#dbe8f4',
    hemiGround: '#b4ad98',
    hemiIntensity: 0.78,
    fog: '#d2dde6',
    turbidity: 4.5,
    rayleigh: 1.1,
    mie: 0.006,
    exposure: 0.95,
  },
}

const ORDER: MoodId[] = ['evening', 'afternoon', 'golden', 'morning']
const KEY = 'cg-mood'

let id: MoodId = (() => {
  try {
    const v = localStorage.getItem(KEY) as MoodId | null
    return v && v in MOODS ? v : 'evening'
  } catch {
    return 'evening'
  }
})()

/** Direction towards the sun for the current mood (mutated in place, so per-frame readers stay current). */
export const SUN = new THREE.Vector3()
const apply = () => SUN.set(...MOODS[id].sun).normalize()
apply()

/** How far the sunset has gone: 0 at the start of the race, 1 at the finish (driven from Monaco.tsx). */
export const dusk = { t: 0 }

const live = { ...MOODS.evening }
const ca = new THREE.Color()
const cb = new THREE.Color()
const lerp = (a: number, b: number, k: number) => a + (b - a) * k

/** The current mood, with an evolving mood (one with `end`) blended to where the race is; keeps SUN in step. */
export function moodNow(): Mood {
  const base = MOODS[id]
  const e = base.end
  if (!e) return base
  const k = dusk.t
  const out = live as unknown as Record<string, unknown>
  for (const key of Object.keys(base) as (keyof Mood)[]) {
    if (key === 'end' || key === 'label') continue
    const a = base[key] as unknown
    const b = (e as Record<string, unknown>)[key] ?? a
    if (typeof a === 'number') out[key] = lerp(a, b as number, k)
    else if (Array.isArray(a)) out[key] = a.map((v, j) => lerp(v, (b as number[])[j], k))
    else if (typeof a === 'string') out[key] = '#' + ca.set(a).lerp(cb.set(b as string), k).getHexString()
  }
  live.label = base.label
  SUN.set(...live.sun).normalize()
  return live
}

const listeners = new Set<() => void>()
export function cycleMood() {
  id = ORDER[(ORDER.indexOf(id) + 1) % ORDER.length]
  apply()
  try {
    localStorage.setItem(KEY, id)
  } catch {
    /* private mode */
  }
  listeners.forEach((l) => l())
}

export function useMood(): MoodId {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => id,
  )
}
