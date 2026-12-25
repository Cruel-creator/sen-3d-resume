// Race-weekend dressing for the short lap: grandstands wherever there is open ground beside the
// barrier, and red/blue tyre walls on the outside of the big braking zones.
import * as THREE from 'three'
import { TRACK_W, sideOf, type Building, type Monaco } from './data'

const OFF = TRACK_W / 2 + 1.6 // Armco line
const FRONT = OFF + 2.2 // stand front, behind the debris fence
const DEPTH = 13
const RAKE = 8

/** Coarse occupancy of building footprints (bounding boxes), so stands never clip into the city. */
export function occupancy(m: Monaco, buildings: Building[]) {
  const S = 4
  const { minX, minZ, maxX, maxZ } = m.bounds
  const w = Math.ceil((maxX - minX) / S), h = Math.ceil((maxZ - minZ) / S)
  const g = new Uint8Array(w * h)
  for (const b of buildings) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
    for (let k = 0; k < b.p.length; k += 2) {
      x0 = Math.min(x0, b.p[k]); x1 = Math.max(x1, b.p[k])
      z0 = Math.min(z0, b.p[k + 1]); z1 = Math.max(z1, b.p[k + 1])
    }
    for (let j = Math.floor((z0 - minZ) / S); j <= Math.floor((z1 - minZ) / S); j++)
      for (let i = Math.floor((x0 - minX) / S); i <= Math.floor((x1 - minX) / S); i++)
        if (i >= 0 && j >= 0 && i < w && j < h) g[j * w + i] = 1
  }
  return (x: number, z: number) => {
    const i = Math.floor((x - minX) / S), j = Math.floor((z - minZ) / S)
    return i < 0 || j < 0 || i >= w || j >= h || g[j * w + i] === 1
  }
}

export function grandstandGeometries(m: Monaco, buildings: Building[]) {
  const { pts, tans } = m.track
  const n = pts.length
  const blocked = occupancy(m, buildings)
  const side = new THREE.Vector3()
  const ok = (i: number, sgn: number) => {
    if (m.track.inTunnel(i)) return false
    const p = pts[i]
    sideOf(tans[i], side).multiplyScalar(sgn)
    for (let d = FRONT; d <= FRONT + DEPTH + 2; d += 3) {
      const x = p.x + side.x * d, z = p.z + side.z * d
      if (blocked(x, z) || m.isSea(x, z)) return false
      if (Math.abs(m.heightAt(x, z) - p.y) > 2.5) return false
      const k = m.track.nearest(x, z, TRACK_W / 2 + 3)
      if (k >= 0 && Math.min(Math.abs(k - i), n - Math.abs(k - i)) > 25) return false // another part of the lap
    }
    return true
  }
  // find runs of free ground on each side
  const runs: { sgn: number; a: number; b: number }[] = []
  for (const sgn of [1, -1]) {
    let start = -1
    for (let i = 0; i <= n; i += 2) {
      const good = i < n && ok(i, sgn)
      if (good && start < 0) start = i
      if (!good && start >= 0) {
        if (i - start >= 16) runs.push({ sgn, a: start, b: Math.min(i - 2, start + 45) })
        start = -1
      }
    }
  }
  runs.sort((x, y) => y.b - y.a - (x.b - x.a))
  const chosen = runs.slice(0, 9)

  const seat: number[] = [], seatUv: number[] = []
  const shell: number[] = []
  const roof: number[] = []
  const quad = (arr: number[], a: number[], b: number[], c: number[], d: number[]) => arr.push(...a, ...b, ...c, ...a, ...c, ...d)
  for (const r of chosen) {
    let run = 0
    for (let i = r.a; i < r.b; i++) {
      const p = pts[i], q = pts[i + 1]
      const sp = sideOf(tans[i], new THREE.Vector3()).multiplyScalar(r.sgn)
      const sq = sideOf(tans[i + 1], new THREE.Vector3()).multiplyScalar(r.sgn)
      const at = (o: THREE.Vector3, s: THREE.Vector3, d: number, y: number) => [o.x + s.x * d, o.y + y, o.z + s.z * d]
      const L = p.distanceTo(q)
      // seating rake, facing the track
      quad(seat, at(p, sp, FRONT, 1.4), at(q, sq, FRONT, 1.4), at(q, sq, FRONT + DEPTH, RAKE), at(p, sp, FRONT + DEPTH, RAKE))
      seatUv.push(run / 24, 0, (run + L) / 24, 0, (run + L) / 24, 1, run / 24, 0, (run + L) / 24, 1, run / 24, 1)
      // front wall, back wall
      quad(shell, at(p, sp, FRONT, -0.5), at(q, sq, FRONT, -0.5), at(q, sq, FRONT, 1.4), at(p, sp, FRONT, 1.4))
      quad(shell, at(p, sp, FRONT + DEPTH, -3), at(q, sq, FRONT + DEPTH, -3), at(q, sq, FRONT + DEPTH, RAKE + 3.6), at(p, sp, FRONT + DEPTH, RAKE + 3.6))
      // canopy
      quad(roof, at(p, sp, FRONT + 3, RAKE + 3.2), at(q, sq, FRONT + 3, RAKE + 3.2), at(q, sq, FRONT + DEPTH + 0.5, RAKE + 3.6), at(p, sp, FRONT + DEPTH + 0.5, RAKE + 3.6))
      run += L
    }
    // end walls
    for (const i of [r.a, r.b]) {
      const p = pts[i]
      const sp = sideOf(tans[i], new THREE.Vector3()).multiplyScalar(r.sgn)
      quad(
        shell,
        [p.x + sp.x * FRONT, p.y - 0.5, p.z + sp.z * FRONT],
        [p.x + sp.x * (FRONT + DEPTH), p.y - 3, p.z + sp.z * (FRONT + DEPTH)],
        [p.x + sp.x * (FRONT + DEPTH), p.y + RAKE + 3.6, p.z + sp.z * (FRONT + DEPTH)],
        [p.x + sp.x * FRONT, p.y + 1.4, p.z + sp.z * FRONT],
      )
    }
  }
  const mk = (arr: number[], uv?: number[]) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3))
    if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.computeVertexNormals()
    return g
  }
  const { people, level } = spectators(m, blocked, chosen)
  const { fans, steps } = terraces(m, chosen)
  return { chosen, seats: mk(seat, seatUv), shell: mk(shell), roof: mk(roof), count: chosen.length, people, level, fans, steps }
}

/** Stepped rows under the painted seating, and a place [x, y, z, yaw] for every seated fan (standFans.tsx). */
const ROWS = 14
function terraces(m: Monaco, runs: { sgn: number; a: number; b: number }[]) {
  const { pts, tans } = m.track
  const pitch = DEPTH / ROWS, rise = (RAKE - 1.4) / ROWS
  const fans: number[] = [], pos: number[] = [], col: number[] = []
  let seed = 907
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const tread = new THREE.Color('#8f8d88'), riser = new THREE.Color('#6f6e6b'), bench = new THREE.Color('#22705a')
  const s0 = new THREE.Vector3(), s1 = new THREE.Vector3()
  for (const r of runs) {
    let next = 0.3
    for (let i = r.a; i < r.b; i++) {
      const p = pts[i], q = pts[i + 1]
      sideOf(tans[i], s0).multiplyScalar(r.sgn)
      sideOf(tans[i + 1], s1).multiplyScalar(r.sgn)
      // f runs along the segment, d away from the track, y up from the road
      const at = (f: number, d: number, y: number) => [p.x + s0.x * d + (q.x + s1.x * d - p.x - s0.x * d) * f, p.y + (q.y - p.y) * f + y, p.z + s0.z * d + (q.z + s1.z * d - p.z - s0.z * d) * f]
      const quad = (d0: number, y0: number, d1: number, y1: number, c: THREE.Color) => {
        const A = at(0, d0, y0), B = at(1, d0, y0), C = at(1, d1, y1), D = at(0, d1, y1)
        pos.push(...A, ...B, ...C, ...A, ...C, ...D)
        for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b)
      }
      const L = p.distanceTo(q)
      for (let k = 0; k < ROWS; k++) {
        const d = FRONT + k * pitch, y = 1.36 + k * rise
        quad(d, y, d + pitch, y, tread)
        quad(d + pitch, y, d + pitch, y + rise, riser)
        quad(d + 0.42, y + 0.3, d + 0.42, y + 0.42, bench)
        quad(d + 0.42, y + 0.42, d + 0.8, y + 0.42, bench)
        for (let x = next; x < L; x += 0.56) {
          if (rnd() > 0.88) continue
          const f = Math.min(1, x / L)
          const [fx, fy, fz] = at(f, d + 0.6 + (rnd() - 0.5) * 0.06, y)
          fans.push(fx, fy, fz, Math.atan2(-s0.x, -s0.z) + (rnd() - 0.5) * 0.35)
        }
      }
      next = (((next - L) % 0.56) + 0.56) % 0.56
    }
  }
  const steps = new THREE.BufferGeometry()
  steps.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  steps.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  steps.computeVertexNormals()
  return { fans: new Float32Array(fans), steps }
}

/**
 * Fans on foot along the barriers wherever there is pavement and no grandstand: [x, y, z, yaw] per
 * person, facing the track. Also returns how much crowd each track sample has around it (0..1), which
 * the sound uses to swell the cheering as the car goes past.
 */
function spectators(m: Monaco, blocked: (x: number, z: number) => boolean, stands: { sgn: number; a: number; b: number }[]) {
  const { pts, tans } = m.track
  const n = pts.length
  let seed = 4242
  const r = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const inStand = (i: number, sgn: number) => stands.some((s) => s.sgn === sgn && i >= s.a - 2 && i <= s.b + 2)
  const raw = new Float32Array(n)
  const out: number[] = []
  const side = new THREE.Vector3()
  for (const sgn of [1, -1]) {
    for (let i = 0; i < n; i++) {
      if (inStand(i, sgn)) {
        raw[i] += 1
        continue
      }
      if (m.track.inTunnel(i) || r() > 0.55) continue
      const p = pts[i]
      sideOf(tans[i], side).multiplyScalar(sgn)
      const count = 1 + (r() < 0.45 ? 1 : 0) + (r() < 0.15 ? 1 : 0)
      for (let c = 0; c < count; c++) {
        const d = OFF + 1.3 + r() * 4.2
        const along = (r() - 0.5) * 2
        const x = p.x + side.x * d + tans[i].x * along
        const z = p.z + side.z * d + tans[i].z * along
        if (blocked(x, z) || m.isSea(x, z)) continue
        const ground = m.heightAt(x, z)
        if (Math.abs(ground - p.y) > 2) continue
        const k = m.track.nearest(x, z, TRACK_W / 2 + 2.5)
        if (k >= 0) continue // another part of the lap, or the road itself
        out.push(x, Math.max(ground, p.y) + 0.02, z, Math.atan2(-side.x, -side.z) + (r() - 0.5) * 0.6)
        raw[i] += 0.3
      }
    }
  }
  // spread over ~40 m either side and normalise
  const level = new Float32Array(n)
  let max = 0
  for (let i = 0; i < n; i++) {
    let sum = 0
    for (let j = -20; j <= 20; j++) sum += raw[(i + j + n) % n]
    level[i] = sum
    max = Math.max(max, sum)
  }
  if (max > 0) for (let i = 0; i < n; i++) level[i] /= max
  return { people: new Float32Array(out), level }
}

/** Tyre walls on the outside of the heavy braking zones. */
export function tyreWallMatrices(m: Monaco) {
  const NAMES = /Sainte Dévote|Mirabeau|Hairpin|Portier|Chicane|Rascasse|Massenet/
  const { pts, tans, corners } = m.track
  const n = pts.length
  const out: { m: THREE.Matrix4; red: boolean }[] = []
  const side = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  for (const c of corners) {
    if (!NAMES.test(c.name)) continue
    const t0 = tans[(c.i - 8 + n) % n], t1 = tans[(c.i + 8) % n]
    const outer = Math.sign(t0.x * t1.z - t0.z * t1.x) || 1
    let k = 0
    for (let i = c.i - 14; i <= c.i + 10; i++) {
      const j = (i + n) % n
      if (m.track.inTunnel(j)) continue
      const p = pts[j]
      sideOf(tans[j], side).multiplyScalar(outer * (OFF - 0.55))
      const q = new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(tans[j].x, tans[j].z))
      for (const lift of [0.26, 0.76]) {
        out.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(p.x + side.x, p.y + lift, p.z + side.z), q, new THREE.Vector3(1, 1, 1)), red: k % 2 === 0 })
      }
      k++
    }
  }
  return out
}
