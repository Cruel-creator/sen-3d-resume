// Street furniture that makes the lap read as a town and not a test track: zebra crossings painted across the
// circuit (Monaco keeps them on race weekend), marshal posts behind the Armco with their flag poles, rows of
// parked scooters, bins and round no-parking signs on the pavements behind the fans. Each kind is one
// instanced low-poly mesh with its colours in the vertices, so the whole set is a handful of draw calls.
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { TRACK_W, sideOf, type Building, type Monaco } from './data'
import { streetSites } from './sites'
import { StreetLife } from './StreetLife'
import { occupancy } from './dressing'

const OFF = TRACK_W / 2 + 1.6 // the Armco line

/** One coloured, placed part of a prop. */
function part(g: THREE.BufferGeometry, color: string, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) {
  const geo = g.index ? g.toNonIndexed() : g
  geo.rotateX(rx)
  geo.rotateZ(rz)
  geo.rotateY(ry)
  geo.translate(x, y, z)
  const c = new THREE.Color(color)
  const n = geo.getAttribute('position').count
  const col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3)
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  geo.deleteAttribute('uv')
  return geo
}

/** A scooter, about 1.8 m long along local x. The body is white so the instance colour paints it. */
function scooterGeometry() {
  const wheel = (x: number) => part(new THREE.CylinderGeometry(0.23, 0.23, 0.11, 12), '#1d1d1f', x, 0.23, 0, 0, Math.PI / 2)
  return mergeGeometries([
    wheel(-0.62),
    wheel(0.62),
    part(new THREE.BoxGeometry(1.15, 0.32, 0.36), '#ffffff', -0.12, 0.5, 0), // body over the rear wheel
    part(new THREE.BoxGeometry(0.55, 0.06, 0.34), '#ffffff', 0.32, 0.3, 0), // footboard
    part(new THREE.BoxGeometry(0.62, 0.11, 0.31), '#2a2624', -0.22, 0.71, 0), // seat
    part(new THREE.BoxGeometry(0.13, 0.72, 0.4), '#ffffff', 0.62, 0.64, 0, 0, 0, -0.25), // leg shield
    part(new THREE.CylinderGeometry(0.035, 0.035, 0.62, 6), '#3a3a3c', 0.72, 1.05, 0, 0, Math.PI / 2), // bars
    part(new THREE.BoxGeometry(0.1, 0.1, 0.14), '#f3f0d8', 0.76, 0.92, 0), // headlamp
    part(new THREE.BoxGeometry(0.34, 0.24, 0.34), '#232325', -0.62, 0.82, 0), // top box
  ])!
}

/** Dark green street bin on a post. */
function binGeometry() {
  return mergeGeometries([
    part(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 6), '#3d4240', 0, 0.25, 0),
    part(new THREE.CylinderGeometry(0.27, 0.24, 0.62, 12), '#2f4a3a', 0, 0.78, 0),
    part(new THREE.CylinderGeometry(0.29, 0.29, 0.06, 12), '#25392d', 0, 1.1, 0),
  ])!
}

/** Round no-parking sign on a pole, facing along local +z. */
function signGeometry() {
  return mergeGeometries([
    part(new THREE.CylinderGeometry(0.035, 0.035, 2.5, 6), '#8a8e93', 0, 1.25, 0),
    part(new THREE.CylinderGeometry(0.3, 0.3, 0.025, 16), '#c62828', 0, 2.3, 0, 0, Math.PI / 2),
    part(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 16), '#1f4fa3', 0, 2.3, 0.004, 0, Math.PI / 2),
    part(new THREE.BoxGeometry(0.42, 0.05, 0.035), '#c62828', 0, 2.3, 0.02, 0, 0, Math.PI / 4),
  ])!
}

/** Marshal post: a small white cabin with an orange roof, a flag pole and a yellow flag (faces local +z). */
function marshalGeometry() {
  return mergeGeometries([
    part(new THREE.BoxGeometry(1.5, 2.2, 1.3), '#e9e7e1', 0, 1.1, 0),
    part(new THREE.BoxGeometry(1.25, 0.6, 0.02), '#2b3138', 0, 1.55, 0.66), // window towards the track
    part(new THREE.BoxGeometry(1.8, 0.12, 1.6), '#e2641c', 0, 2.26, 0),
    part(new THREE.BoxGeometry(1.52, 0.18, 1.32), '#e2641c', 0, 0.35, 0.002), // orange band
    part(new THREE.CylinderGeometry(0.03, 0.03, 3.4, 6), '#cfd2d6', 0.85, 1.7, 0.5),
    part(new THREE.BoxGeometry(0.02, 0.45, 0.65), '#f2c919', 0.85, 3.1, 0.18),
  ])!
}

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
function placeProps(m: Monaco, buildings: Building[]): PropSet {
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

function Instanced({ geometry, matrices, colors, material, cast }: { geometry: THREE.BufferGeometry; matrices: THREE.Matrix4[]; colors?: THREE.Color[]; material: THREE.Material; cast: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  useEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    matrices.forEach((x, i) => {
      mesh.setMatrixAt(i, x)
      if (colors) mesh.setColorAt(i, colors[i])
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [matrices, colors])
  if (!matrices.length) return null
  return <instancedMesh ref={ref} args={[geometry, material, matrices.length]} castShadow={cast} receiveShadow />
}

export default function StreetProps({ m, buildings, cast, stands, trees }: {
  m: Monaco; buildings: Building[]; cast: boolean
  stands: Parameters<typeof streetSites>[2]
  trees: Record<'pine'|'cypress'|'bush', THREE.Matrix4[]>
}) {
  const set = useMemo(() => placeProps(m, buildings), [m, buildings])
  const sites = useMemo(() => streetSites(m, buildings, stands, [
    ...set.scooters, ...set.bins, ...set.signs, ...set.marshals, ...trees.pine, ...trees.cypress, ...trees.bush,
  ]), [m, buildings, stands, set, trees])
  const geo = useMemo(() => ({ scooter: scooterGeometry(), bin: binGeometry(), sign: signGeometry(), marshal: marshalGeometry() }), [])
  const mats = useMemo(
    () => ({
      props: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1 }),
      // worn road paint: not quite white, and flat on the asphalt
      zebra: new THREE.MeshStandardMaterial({ color: '#dcdad2', roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }),
    }),
    [],
  )
  useEffect(
    () => () => {
      Object.values(geo).forEach((g) => g.dispose())
      set.zebra.dispose()
      mats.props.dispose()
      mats.zebra.dispose()
    },
    [geo, set, mats],
  )
  return (
    <>
      <StreetLife sites={sites} high={cast} />
      <mesh geometry={set.zebra} material={mats.zebra} receiveShadow />
      <Instanced geometry={geo.scooter} matrices={set.scooters} colors={set.scooterColors} material={mats.props} cast={cast} />
      <Instanced geometry={geo.bin} matrices={set.bins} material={mats.props} cast={cast} />
      <Instanced geometry={geo.sign} matrices={set.signs} material={mats.props} cast={cast} />
      <Instanced geometry={geo.marshal} matrices={set.marshals} material={mats.props} cast={cast} />
    </>
  )
}
