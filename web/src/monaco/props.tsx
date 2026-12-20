// Street furniture that makes the lap read as a town and not a test track: zebra crossings painted across the
// circuit (Monaco keeps them on race weekend), marshal posts behind the Armco with their flag poles, rows of
// parked scooters, bins and round no-parking signs on the pavements behind the fans. Each kind is one
// instanced low-poly mesh with its colours in the vertices, so the whole set is a handful of draw calls.
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Building, Monaco } from './data'
import { streetSites } from './sites'
import { StreetLife } from './StreetLife'
import { placeProps } from './propSites'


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
export function marshalGeometry() {
  return mergeGeometries([
    // A helmeted marshal visible at the booth window.
    part(new THREE.BoxGeometry(.46,.33,.12),'#f87822',-.18,1.43,.7),
    part(new THREE.SphereGeometry(.139,10,6),'#f5efe4',-.18,1.688,.738),
    part(new THREE.BoxGeometry(.217,.071,.06),'#182e38',-.18,1.688,.844),
    part(new THREE.BoxGeometry(.45,.038,.025),'#f0e7c4',-.18,1.48,.77),
    // Track photographer operating a long lens beside the booth.
    ...[-1,1].flatMap(s=>[
      part(new THREE.CylinderGeometry(.084,.068,.87,6),'#263441',-1.19+s*.115,.44,0),
      part(new THREE.CylinderGeometry(.06,.063,.33,6),'#b17d5e',-1.19+s*.207,1.333,.164,0,-.69),
      part(new THREE.CylinderGeometry(.048,.055,.38,6),'#bb8866',-1.19+s*.152,1.409,.34,0,.72,s*.31),
    ]),
    part(new THREE.BoxGeometry(.41,.625,.26),'#e1d2ac',-1.19,1.16,0),
    part(new THREE.SphereGeometry(.141,9,6),'#b77b56',-1.19,1.578,.036),
    part(new THREE.CylinderGeometry(.134,.155,.094,9),'#233445',-1.19,1.692,.036),
    part(new THREE.BoxGeometry(.266,.173,.18),'#14191b',-1.19,1.59,.235),
    part(new THREE.CylinderGeometry(.102,.077,.433,10),'#deded2',-1.19,1.59,.528,0,Math.PI/2),
    part(new THREE.CylinderGeometry(.112,.11,.134,10),'#142330',-1.19,1.59,.77,0,Math.PI/2),
    part(new THREE.BoxGeometry(1.5, 2.2, 1.3), '#e9e7e1', 0, 1.1, 0),
    part(new THREE.BoxGeometry(1.25, 0.6, 0.02), '#2b3138', 0, 1.55, 0.66), // window towards the track
    part(new THREE.BoxGeometry(1.8, 0.12, 1.6), '#e2641c', 0, 2.26, 0),
    part(new THREE.BoxGeometry(1.52, 0.18, 1.32), '#e2641c', 0, 0.35, 0.002), // orange band
    part(new THREE.CylinderGeometry(0.03, 0.03, 3.4, 6), '#cfd2d6', 0.85, 1.7, 0.5),
    part(new THREE.BoxGeometry(0.02, 0.45, 0.65), '#f2c919', 0.85, 3.1, 0.18),
  ])!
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
