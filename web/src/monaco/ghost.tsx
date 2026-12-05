// Best lap and its ghost. Drive.tsx records the car 10 times a second through each timed lap; the fastest
// lap is kept in localStorage, and on the next run a translucent car drives it alongside you.
// The ghost is the real car glb merged into a single mesh with one see-through material: one draw call.
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { DRACO, GLB_URL } from '../game/F1Model'
import { useGame } from '../game/store'
import { tele } from './Drive'

const KEY = 'cg-ghost-v1'
/** Values per sample: lap time (ms), x, y, z, heading. */
const STRIDE = 5

export interface GhostLap {
  ms: number
  s: number[]
}

function load(): GhostLap | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return v && typeof v.ms === 'number' && Array.isArray(v.s) && v.s.length >= STRIDE * 2 ? v : null
  } catch {
    return null
  }
}

/** The best lap on this device (survives reloads). */
export const ghost: { best: GhostLap | null } = { best: load() }

/** The lap being recorded right now. */
export const ghostRec = {
  s: [] as number[],
  at: -Infinity,
  reset() {
    this.s.length = 0
    this.at = -Infinity
  },
  /** Called every frame while the lap clock runs; keeps one sample per 100 ms. */
  push(t: number, x: number, y: number, z: number, h: number) {
    if (t - this.at < 100) return
    this.at = t
    const r = (v: number) => Math.round(v * 100) / 100
    this.s.push(Math.round(t), r(x), r(y), r(z), r(h))
  },
}

/** Keeps a finished lap if it beats the stored one. */
export function saveGhost(ms: number) {
  if (ghostRec.s.length < STRIDE * 2) return
  if (ghost.best && ghost.best.ms <= ms) return
  ghost.best = { ms, s: ghostRec.s.slice() }
  try {
    localStorage.setItem(KEY, JSON.stringify(ghost.best))
  } catch {
    /* storage full or private mode: the ghost lasts for this visit */
  }
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

export default function Ghost() {
  const phase = useGame((g) => g.phase)
  const { scene } = useGLTF(GLB_URL, DRACO)
  const ref = useRef<THREE.Mesh>(null)
  const geo = useMemo(() => {
    scene.updateMatrixWorld(true)
    const parts: THREE.BufferGeometry[] = []
    scene.traverse((o: any) => {
      if (!o.isMesh || o.name === 'cg_flap') return
      const g = (o.geometry as THREE.BufferGeometry).clone()
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k)
      g.applyMatrix4(o.matrixWorld)
      parts.push(g.index ? g.toNonIndexed() : g)
    })
    const merged = mergeGeometries(parts, false)
    parts.forEach((p) => p.dispose())
    return merged
  }, [scene])
  const mat = useMemo(
    () =>
      new THREE.MeshLambertMaterial({
        color: '#b8adf6',
        emissive: '#4a3f9c',
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    [],
  )

  useFrame(() => {
    const m = ref.current
    if (!m) return
    const lap = ghost.best
    if (phase !== 'racing' || !lap || !tele.timing) {
      m.visible = false
      return
    }
    const s = lap.s
    const t = tele.lapMs
    const last = s.length / STRIDE - 1
    if (t > s[last * STRIDE]) {
      m.visible = false // the ghost has already finished
      return
    }
    // samples are 100 ms apart and in time order: jump close, then step to the pair around t
    let i = Math.min(last - 1, Math.max(0, Math.floor(t / 100)))
    while (i > 0 && s[i * STRIDE] > t) i--
    while (i < last - 1 && s[(i + 1) * STRIDE] <= t) i++
    const a = i * STRIDE
    const b = a + STRIDE
    const k = THREE.MathUtils.clamp((t - s[a]) / Math.max(1, s[b] - s[a]), 0, 1)
    const x = s[a + 1] + (s[b + 1] - s[a + 1]) * k
    const z = s[a + 3] + (s[b + 3] - s[a + 3]) * k
    m.position.set(x, s[a + 2] + (s[b + 2] - s[a + 2]) * k + 0.06, z)
    m.rotation.set(0, s[a + 4] + wrap(s[b + 4] - s[a + 4]) * k, 0)
    // fade out as it overlaps your own car, so it never hides it
    const d = Math.hypot(x - tele.x, z - tele.z)
    mat.opacity = 0.32 * THREE.MathUtils.smoothstep(d, 3, 9)
    m.visible = mat.opacity > 0.01
  })

  return <mesh ref={ref} geometry={geo} material={mat} visible={false} frustumCulled={false} renderOrder={2} />
}
