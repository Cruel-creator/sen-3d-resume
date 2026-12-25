// Street furniture that makes the lap read as a town and not a test track: zebra crossings painted across the
// circuit (Monaco keeps them on race weekend), marshal posts behind the Armco with their flag poles, rows of
// parked scooters, bins and round no-parking signs on the pavements behind the fans. Each kind is one
// instanced low-poly mesh with its colours in the vertices, so the whole set is a handful of draw calls.
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { scooterGeometry, signGeometry, binGeometry, marshalGeometry } from './propGeometry'
import type { Building, Monaco } from './data'
import { streetSites } from './sites'
import { StreetLife } from './StreetLife'
import { placeProps } from './propSites'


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
