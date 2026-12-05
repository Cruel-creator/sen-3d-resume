// Monaco street circuit data, built from OpenStreetMap (© OpenStreetMap contributors, ODbL)
// by an offline script into public/monaco/monaco.json. Units are metres; x = east, z = south, y = up.
import * as THREE from 'three'

export interface Building {
  p: number[] // flat [x, z, x, z, ...] footprint
  b: number // base height
  h: number // height above base
  m?: number // min height (raised parts)
  c?: string // building colour tag
  rc?: string // roof colour tag
  n?: string // name
  k: number // palette index 0..7
}

interface Raw {
  attribution: string
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  grid: { nx: number; nz: number; step: number; h: string; sea: string }
  track: { pts: number[]; lap: number; tunnel: [number, number][]; corners: { name: string; i: number }[]; pit: number[] }
  buildings: Building[]
  roads: { w: number; p: number[] }[]
  green: number[][]
  pools: number[][]
  trees: number[][]
  piers: { polys: number[][]; lines: number[][] }
}

export interface Monaco extends Omit<Raw, 'grid' | 'track'> {
  heights: Float32Array
  seaMask: Uint8Array
  /** Ground cells in front of a tunnel mouth (1) and lifted over the tunnel roof (2): the terrain skips
   *  triangles that join the two, which would otherwise ramp down across the opening. */
  tunnelMask: Uint8Array
  nx: number
  nz: number
  step: number
  heightAt: (x: number, z: number) => number
  isSea: (x: number, z: number) => boolean
  track: {
    pts: THREE.Vector3[]
    tans: THREE.Vector3[]
    lap: number
    tunnel: [number, number][]
    corners: { name: string; i: number }[]
    pit: [number, number][]
    inTunnel: (i: number) => boolean
    /** Index of the nearest lap sample within r metres, or -1. */
    nearest: (x: number, z: number, r: number) => number
    /** Streets of the full circuit that the short lap skips. */
    oldRoad: [number, number][]
  }
}

const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

let cache: Promise<Monaco> | null = null

/** Baked ambient occlusion (blender/monaco/bake_ao.py): per-mesh [offset, vertexCount] into one byte buffer. */
export interface BakedAo {
  index: Record<string, [number, number]>
  bytes: Uint8Array
}

/** AO is an enhancement: a missing or broken file just means no baked shading. */
function loadAo(base: string): Promise<BakedAo | null> {
  return Promise.all([fetch(base + 'ao.json').then((r) => r.json()), fetch(base + 'ao.bin').then((r) => r.arrayBuffer())])
    .then(([index, buf]) => ({ index, bytes: new Uint8Array(buf) }))
    .catch(() => null)
}

export function loadMonaco(): Promise<Monaco & { ao: BakedAo | null }> {
  if (cache) return cache as Promise<Monaco & { ao: BakedAo | null }>
  const base = `${import.meta.env.BASE_URL}monaco/`
  const p = Promise.all([
    fetch(base + 'monaco.json').then((r) => {
      if (!r.ok) throw new Error(`monaco.json ${r.status}`)
      return r.json() as Promise<Raw>
    }),
    loadAo(base),
  ]).then(([raw, ao]) => Object.assign(decode(raw), { ao }))
  cache = p
  return p
}

/** Decode raw monaco.json (exported for the Blender export script). */
export function decode(raw: any): Monaco {
  const { nx, nz, step } = raw.grid
  const hBytes = b64(raw.grid.h)
  const h16 = new Int16Array(hBytes.buffer, hBytes.byteOffset, nx * nz)
  const heights = new Float32Array(nx * nz)
  for (let k = 0; k < heights.length; k++) heights[k] = h16[k] / 10
  const seaMask = b64(raw.grid.sea)
  const { minX, minZ } = raw.bounds

  const heightAt = (x: number, z: number) => {
    const fx = (x - minX) / step
    const fz = (z - minZ) / step
    const i = Math.max(0, Math.min(nx - 2, Math.floor(fx)))
    const j = Math.max(0, Math.min(nz - 2, Math.floor(fz)))
    const u = Math.min(1, Math.max(0, fx - i))
    const v = Math.min(1, Math.max(0, fz - j))
    const h = (a: number, b: number) => heights[b * nx + a]
    return h(i, j) * (1 - u) * (1 - v) + h(i + 1, j) * u * (1 - v) + h(i, j + 1) * (1 - u) * v + h(i + 1, j + 1) * u * v
  }
  const isSea = (x: number, z: number) => {
    const i = Math.round((x - minX) / step)
    const j = Math.round((z - minZ) / step)
    if (i < 0 || j < 0 || i >= nx || j >= nz) return true
    return seaMask[j * nx + i] === 1
  }

  const full: THREE.Vector3[] = []
  for (let k = 0; k < raw.track.pts.length; k += 3) full.push(new THREE.Vector3(raw.track.pts[k], raw.track.pts[k + 1], raw.track.pts[k + 2]))
  const { pts, corners, tunnel, oldRoad, link } = shortLap(full, raw.track.corners, raw.track.tunnel)
  // light smoothing of the elevation so the road never steps
  for (let pass = 0; pass < 4; pass++) {
    const ys = pts.map((p) => p.y)
    pts.forEach((p, i) => (p.y = (ys[(i - 1 + ys.length) % ys.length] + ys[i] * 2 + ys[(i + 1) % ys.length]) / 4))
  }
  const n = pts.length
  const tans = pts.map((_, i) => pts[(i + 1) % n].clone().sub(pts[(i - 1 + n) % n]).setY(0).normalize())
  const lap = pts.reduce((s, p, i) => s + p.distanceTo(pts[(i + 1) % n]), 0)
  const pit: [number, number][] = []
  for (let k = 0; k < raw.track.pit.length; k += 2) pit.push([raw.track.pit[k], raw.track.pit[k + 1]])
  const inTunnel = (i: number) => tunnel.some(([a, b]) => i >= a && i <= b)

  // spatial hash of the lap for "is this near the racing surface?" queries
  const CELL = 16
  const hash = new Map<string, number[]>()
  pts.forEach((p, i) => {
    const key = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`
    const arr = hash.get(key)
    if (arr) arr.push(i)
    else hash.set(key, [i])
  })
  const nearest = (x: number, z: number, r: number) => {
    let best = -1, bd = r * r
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), span = Math.ceil(r / CELL)
    for (let a = -span; a <= span; a++)
      for (let b = -span; b <= span; b++)
        for (const i of hash.get(`${cx + a},${cz + b}`) ?? []) {
          const d = (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2
          if (d < bd) { bd = d; best = i }
        }
    return best
  }

  // the new link road sits on flattened ground (and never on water); each cell follows its nearest lap sample
  {
    const R = 22
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
    for (const p of link) {
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x)
      z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z)
    }
    const i0 = Math.max(0, Math.floor((x0 - R - minX) / step)), i1 = Math.min(nx - 1, Math.ceil((x1 + R - minX) / step))
    const j0 = Math.max(0, Math.floor((z0 - R - minZ) / step)), j1 = Math.min(nz - 1, Math.ceil((z1 + R - minZ) / step))
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = minX + i * step, z = minZ + j * step
        const k = nearest(x, z, R)
        if (k < 0) continue
        const d = Math.hypot(pts[k].x - x, pts[k].z - z)
        const c = j * nx + i
        const w = 1 - THREE.MathUtils.smoothstep(d, 9, R)
        heights[c] = heights[c] * (1 - w) + (pts[k].y - 0.05) * w
        if (d < 12) seaMask[c] = 0
      }
  }

  // The ground over the tunnel is the hotel's roof, not the road: lift it above the ceiling so
  // palms, lawns and terrain never poke into the tunnel. Portals stay open (nearest sample test).
  const tunnelMask = new Uint8Array(nx * nz)
  for (const [a, b] of tunnel) {
    const lo = Math.max(0, a - 20), hi = Math.min(n - 1, b + 20)
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
    for (let i = a; i <= b; i++) {
      x0 = Math.min(x0, pts[i].x); x1 = Math.max(x1, pts[i].x)
      z0 = Math.min(z0, pts[i].z); z1 = Math.max(z1, pts[i].z)
    }
    const R = 12
    const i0 = Math.max(0, Math.floor((x0 - R - minX) / step)), i1 = Math.min(nx - 1, Math.ceil((x1 + R - minX) / step))
    const j0 = Math.max(0, Math.floor((z0 - R - minZ) / step)), j1 = Math.min(nz - 1, Math.ceil((z1 + R - minZ) / step))
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = minX + i * step, z = minZ + j * step
        let best = -1, bd = Infinity
        for (let k = lo; k <= hi; k++) {
          const d = (pts[k].x - x) ** 2 + (pts[k].z - z) ** 2
          if (d < bd) { bd = d; best = k }
        }
        if (bd >= R * R) continue
        const c = j * nx + i
        if (best >= a + 2 && best <= b - 2) {
          heights[c] = Math.max(heights[c], pts[best].y + 7.6)
          seaMask[c] = 0
          tunnelMask[c] = 2
        } else if (tunnelMask[c] === 0) tunnelMask[c] = 1
      }
  }

  return {
    ...raw,
    heights,
    seaMask,
    tunnelMask,
    nx,
    nz,
    step,
    heightAt,
    isSea,
    track: { pts, tans, lap, tunnel, corners, pit, inTunnel, nearest, oldRoad },
  }
}

// ---------------------------------------------------------------- the short lap
// The full circuit is 3.3 km. The short lap keeps every famous section from Sainte Dévote, up past
// the Casino, the Grand Hotel hairpin, Portier, the tunnel, the chicane, Tabac and the swimming
// pool, then turns back onto the start straight through a new harbour hairpin instead of the long
// Rascasse loop. Indices refer to the full 2 m-sampled lap in monaco.json.
const CUT_FROM = 1285 // just after the swimming-pool chicane
const CUT_TO = 10 // rejoin the start straight
const NEW_START = 46 // start/finish line, up the straight from the new hairpin
const SPACING = 2

function shortLap(full: THREE.Vector3[], corners: { name: string; i: number }[], tunnel: [number, number][]) {
  const N = full.length
  const tanAt = (i: number) => full[(i + 1) % N].clone().sub(full[(i - 1 + N) % N]).setY(0).normalize()
  const a = full[CUT_FROM], b = full[CUT_TO]
  const L = 40
  const curve = new THREE.CubicBezierCurve3(a.clone(), a.clone().addScaledVector(tanAt(CUT_FROM), L), b.clone().addScaledVector(tanAt(CUT_TO), -L), b.clone())
  const link = curve.getSpacedPoints(Math.ceil(curve.getLength() / SPACING))

  // dense loop starting at the new line, remembering where each original sample lands
  const path: THREE.Vector3[] = []
  const origAt = new Map<number, number>() // original index -> position in path
  for (let i = NEW_START; i <= CUT_FROM; i++) {
    origAt.set(i, path.length)
    path.push(full[i])
  }
  const linkStart = path.length
  path.push(...link.slice(1, -1))
  const linkEnd = path.length
  for (let i = CUT_TO; i < NEW_START; i++) {
    origAt.set(i, path.length)
    path.push(full[i])
  }
  // resample at even spacing
  const cum = [0]
  for (let i = 1; i <= path.length; i++) cum.push(cum[i - 1] + path[i - 1].distanceTo(path[i % path.length]))
  const total = cum[path.length]
  const count = Math.round(total / SPACING)
  const ds = total / count
  const pts: THREE.Vector3[] = []
  let k = 0
  for (let s = 0; s < count; s++) {
    const d = s * ds
    while (cum[k + 1] < d) k++
    const t = (d - cum[k]) / (cum[k + 1] - cum[k] || 1)
    pts.push(path[k].clone().lerp(path[(k + 1) % path.length], t))
  }
  const toNew = (pathIdx: number) => Math.round(cum[pathIdx] / ds) % count

  const kept = corners
    .filter((c) => origAt.has(c.i) && c.i <= CUT_FROM && c.i >= NEW_START)
    .map((c) => ({ name: c.name, i: toNew(origAt.get(c.i)!) }))
  kept.push({ name: 'La Rascasse', i: toNew(Math.round((linkStart + linkEnd) / 2)) })
  kept.push({ name: 'Start / Finish', i: count - 1 })
  kept.sort((x, y) => x.i - y.i)
  const tun = tunnel
    .filter(([s, e]) => origAt.has(s) && origAt.has(e))
    .map(([s, e]) => [toNew(origAt.get(s)!), toNew(origAt.get(e)!)] as [number, number])

  // the cut-off streets stay in the city as ordinary roads
  const oldRoad: [number, number][] = []
  for (let i = CUT_FROM - 2; i < N + CUT_TO + 3; i++) oldRoad.push([full[i % N].x, full[i % N].z])
  return { pts, corners: kept, tunnel: tun, oldRoad, link }
}

/** Left-hand normal (in the ground plane) of a track tangent. */
export function sideOf(t: THREE.Vector3, out = new THREE.Vector3()) {
  return out.set(t.z, 0, -t.x)
}

export const TRACK_W = 10
