import * as THREE from 'three'
import { TRACK_W, sideOf, type Building, type Monaco } from './data'
import { occupancy } from './dressing'

const OFF = TRACK_W / 2 + 1.6
interface PropSet {
  scooters: THREE.Matrix4[]
  scooterColors: THREE.Color[]
  bins: THREE.Matrix4[]
  signs: THREE.Matrix4[]
  marshals: THREE.Matrix4[]
  zebra: THREE.BufferGeometry
}

const SCOOTER_PAINT = ['#e6e3dc', '#16181b', '#9a1f24', '#2e5f8a', '#c9c3b6', '#6f7479', '#b9b2a2', '#1f3d2f']

/** Places every prop along the lap: deterministic, so the town looks the same on every visit. */
export function placeProps(m: Monaco, buildings: Building[]): PropSet {
  const { pts, tans } = m.track
  const n = pts.length
  const perSample = m.track.lap / n
  const every = (metres: number) => Math.max(1, Math.round(metres / perSample))
  const blocked = occupancy(m, buildings)
  let seed = 97531
  const r = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const side = new THREE.Vector3()
  const o = new THREE.Object3D()
  /** ground height if the spot is free pavement level with the track, or null */
  const free = (x: number, z: number, y: number) => {
    if (blocked(x, z) || m.isSea(x, z)) return null
    const ground = m.heightAt(x, z)
    if (Math.abs(ground - y) > 1.8) return null
    if (m.track.nearest(x, z, TRACK_W / 2 + 2.2) >= 0) return null // the road itself, or another part of the lap
    return Math.max(ground, y)
  }
  const mat = (x: number, y: number, z: number, yaw: number, s = 1) => {
    o.position.set(x, y, z)
    o.rotation.set(0, yaw, 0)
    o.scale.setScalar(s)
    o.updateMatrix()
    return o.matrix.clone()
  }
  const out: PropSet = { scooters: [], scooterColors: [], bins: [], signs: [], marshals: [], zebra: new THREE.BufferGeometry() }

  for (const sgn of [1, -1]) {
    // marshal posts: one every ~140 m, alternating sides, right behind the barrier and facing the road
    for (let i = sgn > 0 ? 0 : every(70); i < n; i += every(140)) {
      if (m.track.inTunnel(i)) continue
      const p = pts[i]
      sideOf(tans[i], side).multiplyScalar(sgn)
      const d = OFF + 1.1
      const x = p.x + side.x * d, z = p.z + side.z * d
      const y = free(x, z, p.y)
      if (y === null) continue
      out.marshals.push(mat(x, y, z, Math.atan2(-side.x, -side.z)))
    }
    for (let i = 0; i < n; i++) {
      if (m.track.inTunnel(i)) continue
      const p = pts[i]
      sideOf(tans[i], side).multiplyScalar(sgn)
      const face = Math.atan2(-side.x, -side.z)
      // a row of scooters parked nose-out on the pavement behind the fans, now and then
      if (i % every(9) === 0 && r() < 0.16) {
        const d = OFF + 6.6 + r() * 1.5
        const count = 3 + Math.floor(r() * 5)
        for (let k = 0; k < count; k++) {
          const along = (k - count / 2) * 0.9
          const x = p.x + side.x * d + tans[i].x * along
          const z = p.z + side.z * d + tans[i].z * along
          const y = free(x, z, p.y)
          if (y === null) continue
          // nose towards the road, each one a little askew
          out.scooters.push(mat(x, y, z, face + Math.PI / 2 + (r() - 0.5) * 0.35))
          out.scooterColors.push(new THREE.Color(SCOOTER_PAINT[Math.floor(r() * SCOOTER_PAINT.length)]))
        }
      }
      // bins and no-parking signs at the kerb of the pavement
      if (i % every(55) === Math.floor(every(55) / 2)) {
        const d = OFF + 5.6
        const x = p.x + side.x * d, z = p.z + side.z * d
        const y = free(x, z, p.y)
        if (y !== null) out.bins.push(mat(x, y, z, r() * 6.28))
      }
      if (i % every(95) === 0 && r() < 0.7) {
        const d = OFF + 5.9
        const x = p.x + side.x * d + tans[i].x * 2, z = p.z + side.z * d + tans[i].z * 2
        const y = free(x, z, p.y)
        if (y !== null) out.signs.push(mat(x, y, z, face))
      }
    }
  }

  // zebra crossings: white bars running with the traffic, 0.5 m wide every metre across the road, 3 m long
  const bars: number[] = []
  const CROSSINGS = 8
  for (let c = 0; c < CROSSINGS; c++) {
    let i = Math.floor(((c + 0.37) / CROSSINGS) * n)
    while (m.track.inTunnel(i)) i = (i + every(40)) % n
    const p = pts[i]
    const t = tans[i]
    sideOf(t, side)
    const y = p.y + 0.12 // the asphalt surface sits a few centimetres above the centre line's height
    for (let u = -TRACK_W / 2 + 0.9; u <= TRACK_W / 2 - 1.2; u += 1) {
      const cx = p.x + side.x * u, cz = p.z + side.z * u
      const ax = side.x * 0.25, az = side.z * 0.25 // half bar width, across
      const lx = t.x * 1.5, lz = t.z * 1.5 // half bar length, along
      const P = [
        [cx - ax - lx, cz - az - lz],
        [cx + ax - lx, cz + az - lz],
        [cx + ax + lx, cz + az + lz],
        [cx - ax + lx, cz - az + lz],
      ]
      for (const k of [0, 2, 1, 0, 3, 2]) bars.push(P[k][0], y, P[k][1])
    }
  }
  out.zebra.setAttribute('position', new THREE.Float32BufferAttribute(bars, 3))
  out.zebra.computeVertexNormals()
  // make sure the faces point up whatever the winding came out as
  const nrm = out.zebra.getAttribute('normal') as THREE.BufferAttribute
  for (let k = 0; k < nrm.count; k++) nrm.setXYZ(k, 0, 1, 0)
  return out
}

