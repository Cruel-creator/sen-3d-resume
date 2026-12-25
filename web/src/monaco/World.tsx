// The static Monaco world: terrain, sea, city, circuit dressing, palms, yachts and the Alps behind.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { BakedAo, Monaco } from './data'
import { groves } from './groves'
import { leafMaterial, treeModels } from './treeModels'
import { GrandstandFans } from './standFans'
import { promenades } from './promenades'
import palmAtlas from './palmAtlas'
import HarbourLife from './HarbourLife'
import { limestone, palmBreeze } from './coastalLight'
import Marina, { marina } from './Marina'
import { buildWorld } from './build'
import { quality } from './quality'
import { FAN_RANGE, patchCrowdSeats, Spectators } from './crowd'
import { applyAo, splitIntoTiles } from './tiles'
import StreetProps from './props'
import { addDetailMap, addRoadWear, asphaltTexture, boardTexture, crowdTexture, facadeAtlas, fenceTexture, kerbTexture, night, patchFacade, patchTowerWindows, photoTexture, towerTexture, waterNormalTexture } from './textures'
import { patchWater, shoreMap, waterUniforms } from './water'
import { CELL, DrawDistance, bucket, matrixXZ } from './cull'
import { balconyGeometry, lampGeometry, lampLens, lampMatrices, lampPool, poolTexture, rooftopGeometry, treeGeometries, treeMatrices } from './scenery'

// harbour swell: moored yachts bob and roll gently, each on its own phase (in the vertex shader, so it
// costs nothing per boat on the CPU)
const swell = { uTime: { value: 0 } }
function patchSwell(mat: THREE.MeshStandardMaterial) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, swell)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = vec3(instanceMatrix[3]);
          float ph = ip.x * 0.13 + ip.z * 0.07;
          transformed.y += sin(uTime * 0.7 + ph) * 0.085 / max(1., length(instanceMatrix[1].xyz)) + transformed.x * sin(uTime * 0.9 + ph * 1.7) * 0.03;
        #endif`,
      )
  }
  mat.customProgramCacheKey = () => 'yacht-swell'
}

/** Trees with a per-instance tint, so a hillside of the same three models never reads as one green. */
type Fine = { geometry: THREE.BufferGeometry; material: THREE.Material } | null
function Trees({ geometry, matrices, colours, material, far, fine }: { geometry: THREE.BufferGeometry; matrices: THREE.Matrix4[]; colours: THREE.Color[]; material: THREE.Material; far: number; fine: Fine }) {
  const chunks = useMemo(() => bucket(matrices.map((_, i) => i), (i) => matrixXZ(matrices[i]), fine ? CELL / 2 : CELL), [matrices, fine])
  return (
    <>
      {chunks.map((ids, k) => (
        <TreeChunk key={k} geometry={geometry} matrices={ids.map((i) => matrices[i])} colours={ids.map((i) => colours[i])} material={material} far={far} fine={fine} />
      ))}
    </>
  )
}

/** Beyond this many metres a square of trees falls back to the light faceted models. */
const FINE_TREES = 75

function TreeChunk({ geometry, matrices, colours, material, far, fine }: { geometry: THREE.BufferGeometry; matrices: THREE.Matrix4[]; colours: THREE.Color[]; material: THREE.Material; far: number; fine: Fine }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  useEffect(() => {
    const m = ref.current
    if (!m) return
    matrices.forEach((x, i) => {
      m.setMatrixAt(i, x)
      m.setColorAt(i, colours[i])
    })
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingSphere()
  }, [matrices, colours])
  useFrame(({ camera }) => {
    const m = ref.current
    if (!fine || !m?.boundingSphere) return
    const near = camera.position.distanceTo(m.boundingSphere.center) - m.boundingSphere.radius < FINE_TREES + (m.material === fine.material ? 8 : 0)
    m.geometry = near ? fine.geometry : geometry
    m.material = near ? fine.material : material
  })
  if (!matrices.length) return null
  return <instancedMesh ref={ref} args={[geometry, material, matrices.length]} receiveShadow userData={{ far }} />
}

/** Hillside trees, street lamps (lit with the dusk) and rooftop kit: see scenery.ts. */
function Scenery({ m, g, high }: { m: Monaco; g: ReturnType<typeof buildWorld>; high: boolean }) {
  const s = useMemo(() => {
    const trees = treeMatrices(m, g.buildings, high ? 4200 : 1400)
    const s0 = { geo: treeGeometries(), fine: high ? treeModels() : null, trees, lamps: lampMatrices(m), lamp: lampGeometry(), lens: lampLens(), pool: lampPool(), roofs: rooftopGeometry(g.buildings), balconies: balconyGeometry(g.buildings) }
    // the rooftop kit and balconies are one mesh each across the whole city: cut them into culled tiles
    return { ...s0, groves: high ? groves(g.mountains,m.bounds.minZ) : null, streetTiles: splitIntoTiles(promenades(m,g.buildings),120), roofTiles: splitIntoTiles(s0.roofs, TILE), slabTiles: splitIntoTiles(s0.balconies.slabs, TILE), railTiles: splitIntoTiles(s0.balconies.rails, TILE) }
  }, [m, g, high])
  const mats = useMemo(
    () => ({
      // a touch of self-light: leaves let light through, so backlit trees never go pure black
      tree: new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#1b2410' }),
      leaves: high ? leafMaterial(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? { value: 0 } : swell.uTime) : null,
      lamp: new THREE.MeshLambertMaterial({ vertexColors: true }),
      lens: new THREE.MeshBasicMaterial({ color: '#3a3329', toneMapped: false }),
      pool: new THREE.MeshBasicMaterial({ map: poolTexture(), color: '#ffb469', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -10 }),
      roof: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
      slab: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }),
      // tinted glass balustrades: see-through, glossy, catching the sunset
      rail: new THREE.MeshStandardMaterial({ color: '#9fbcc6', roughness: 0.12, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide }),
    }),
    [high],
  )
  const fine = useMemo(() => {
    const of = (geometry: THREE.BufferGeometry | undefined): Fine => (geometry && mats.leaves ? { geometry, material: mats.leaves } : null)
    return { pine: of(s.fine?.pine), cypress: of(s.fine?.cypress), bush: of(s.fine?.bush) }
  }, [s, mats])
  const off = useMemo(() => new THREE.Color('#3a3329'), [])
  const on = useMemo(() => new THREE.Color('#ffc27a').multiplyScalar(2.2), [])
  useFrame(() => {
    const k = night.value
    mats.lens.color.copy(off).lerp(on, k)
    // pools only show once it is properly dark (k squared), and stay subtle
    mats.pool.opacity = 0.32 * k * k
  })
  return (
    <>
      {s.groves && <mesh geometry={s.groves} material={mats.tree} />}
      <StreetProps m={m} buildings={g.buildings} cast={high} stands={g.stands} trees={s.trees.matrices} />
      <Trees geometry={s.geo.pine} matrices={s.trees.matrices.pine} colours={s.trees.colours.pine} material={mats.tree} far={1100} fine={fine.pine} />
      <Trees geometry={s.geo.cypress} matrices={s.trees.matrices.cypress} colours={s.trees.colours.cypress} material={mats.tree} far={900} fine={fine.cypress} />
      <Trees geometry={s.geo.bush} matrices={s.trees.matrices.bush} colours={s.trees.colours.bush} material={mats.tree} far={450} fine={fine.bush} />
      <Instances geometry={s.lamp} matrices={s.lamps.lamps} material={mats.lamp} cast={high} far={500} />
      <Instances geometry={s.lens} matrices={s.lamps.lamps} material={mats.lens} cast={false} far={500} />
      <Instances geometry={s.pool} matrices={s.lamps.pools} material={mats.pool} cast={false} far={400} />
      <Tiled tiles={s.streetTiles} material={mats.slab} cast={high} far={145} />
      <Tiled tiles={s.roofTiles} material={mats.roof} far={900} />
      <Tiled tiles={s.slabTiles} material={mats.slab} cast={high} far={700} />
      {/* see-through glass is the costly part: weak GPUs keep the slabs and skip the rails */}
      {high && <Tiled tiles={s.railTiles} material={mats.rail} receive={false} order={2} far={450} />}
    </>
  )
}

function Instances({ geometry, matrices, material, cast = true, far = 0 }: { geometry: THREE.BufferGeometry; matrices: THREE.Matrix4[]; material: THREE.Material; cast?: boolean; far?: number }) {
  const chunks = useMemo(() => bucket(matrices, matrixXZ, CELL), [matrices])
  return (
    <>
      {chunks.map((c, k) => (
        <InstanceChunk key={k} geometry={geometry} matrices={c} material={material} cast={cast} far={far} />
      ))}
    </>
  )
}

function InstanceChunk({ geometry, matrices, material, cast, far }: { geometry: THREE.BufferGeometry; matrices: THREE.Matrix4[]; material: THREE.Material; cast: boolean; far: number }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  useEffect(() => {
    const m = ref.current
    if (!m) return
    matrices.forEach((x, i) => m.setMatrixAt(i, x))
    m.instanceMatrix.needsUpdate = true
    m.computeBoundingSphere()
  }, [matrices])
  if (!matrices.length) return null
  return <instancedMesh ref={ref} args={[geometry, material, matrices.length]} castShadow={cast} receiveShadow userData={far ? { far } : undefined} />
}

function TyreWall({ items, material, cast = true }: { items: { m: THREE.Matrix4; red: boolean }[]; material: THREE.Material; cast?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const geo = useMemo(() => new THREE.BoxGeometry(0.8, 0.48, 2.02), [])
  useEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const red = new THREE.Color('#a9252c'), blue = new THREE.Color('#284c8c')
    items.forEach((it, i) => {
      mesh.setMatrixAt(i, it.m)
      mesh.setColorAt(i, it.red ? red : blue)
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [items])
  if (!items.length) return null
  return <instancedMesh ref={ref} args={[geo, material, items.length]} castShadow={cast} receiveShadow />
}

function Sea({ fancy, m, yachts }: { fancy: boolean; m: Monaco; yachts: THREE.Matrix4[] }) {
  const tex = useMemo(() => {
    const t = waterNormalTexture()
    t.repeat.set(500, 500)
    return t
  }, [])
  const tex2 = useMemo(() => {
    const t = tex.clone()
    t.repeat.set(170, 170)
    return t
  }, [tex])
  const shore = useMemo(() => shoreMap(m, yachts), [m, yachts])
  const material = useMemo(() => {
    const mat = fancy
      ? new THREE.MeshPhysicalMaterial({
          roughness: 0.06,
          metalness: 0,
          normalMap: tex,
          normalScale: new THREE.Vector2(0.35, 0.35),
          clearcoat: 1,
          clearcoatRoughness: 0.15,
          clearcoatNormalMap: tex2,
          clearcoatNormalScale: new THREE.Vector2(0.25, 0.25),
          transparent: true,
          opacity: 0.9,
          envMapIntensity: 1.2,
        })
      : // one normal map, opaque, no clearcoat: about a third of the per-pixel cost
        new THREE.MeshStandardMaterial({ roughness: 0.12, metalness: 0, normalMap: tex, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 1.1 })
    patchWater(mat, shore)
    return mat
  }, [fancy, tex, tex2, shore])
  useEffect(() => () => material.dispose(), [material])
  useEffect(() => () => {tex.dispose();tex2.dispose()}, [tex,tex2])
  useEffect(() => () => shore.map.dispose(), [shore])
  // high tier: the city mirrored in the harbour. Every other frame the scene is drawn again, small, from a
  // camera mirrored below the water (clipped at the waterline, out to 1.5 km); the water samples it.
  const sea = useRef<THREE.Mesh>(null)
  const refl = useMemo(
    () =>
      fancy
        ? {
            rt: new THREE.WebGLRenderTarget(640, 360, { type: THREE.HalfFloatType }),
            cam: new THREE.PerspectiveCamera(),
            bias: new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1),
            clip: [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)],
            dir: new THREE.Vector3(),
            up: new THREE.Vector3(),
            frame: 0,
            meanFrame: 1/60,
            stride: 2,
          }
        : null,
    [fancy],
  )
  useEffect(() => {
    waterUniforms.uReflOn.value = 0
    if (!refl) return
    waterUniforms.uReflect.value = refl.rt.texture
    return () => {
      waterUniforms.uReflOn.value = 0
      waterUniforms.uReflect.value = null
      refl.rt.dispose()
    }
  }, [refl])
  useFrame(({ gl, scene, camera },dt) => {
    if (!refl || !sea.current) return
    const c = camera as THREE.PerspectiveCamera
    // Use the existing reflection for one more frame under sustained load.
    // Hysteresis prevents oscillation near the threshold.
    refl.meanFrame += .045*(Math.min(.065,dt)-refl.meanFrame)
    if(refl.meanFrame>1/45) refl.stride=3
    else if(refl.meanFrame<1/54) refl.stride=2
    if (++refl.frame < refl.stride || c.position.y < 0.5) return
    refl.frame=0
    const m = refl.cam
    m.fov = c.fov
    m.aspect = c.aspect
    m.near = 1
    m.far = 1500
    m.updateProjectionMatrix()
    c.getWorldDirection(refl.dir)
    refl.up.set(0, 1, 0).applyQuaternion(c.quaternion)
    m.position.set(c.position.x, -c.position.y, c.position.z)
    m.up.set(refl.up.x, -refl.up.y, refl.up.z)
    m.lookAt(m.position.x + refl.dir.x, m.position.y - refl.dir.y, m.position.z + refl.dir.z)
    m.updateMatrixWorld()
    const prev = gl.getRenderTarget()
    const auto = gl.shadowMap.autoUpdate
    const planes = gl.clippingPlanes
    sea.current.visible = false
    gl.shadowMap.autoUpdate = false
    gl.clippingPlanes = refl.clip
    gl.setRenderTarget(refl.rt)
    gl.clear()
    gl.render(scene, m)
    gl.setRenderTarget(prev)
    gl.clippingPlanes = planes
    gl.shadowMap.autoUpdate = auto
    sea.current.visible = true
    waterUniforms.uReflMat.value.multiplyMatrices(refl.bias, m.projectionMatrix).multiply(m.matrixWorldInverse)
    waterUniforms.uReflOn.value = 1
  })
  useFrame((_, dt) => {
    tex.offset.x += dt * 0.004
    tex.offset.y += dt * 0.0025
    tex2.offset.x -= dt * 0.0018
    tex2.offset.y += dt * 0.0011
    waterUniforms.uTime.value += dt
  })
  return (
    <mesh ref={sea} rotation-x={-Math.PI / 2} position-y={0} receiveShadow={fancy} material={material}>
      <planeGeometry args={[20000, 20000]} />
    </mesh>
  )
}

/**
 * Ambient occlusion baked in Blender Cycles (blender/monaco/bake_ao.py): one byte per vertex for each
 * listed mesh, multiplied into vertex colours before the meshes are tiled. `lo` is the floor, so a
 * fully occluded vertex keeps some light. Skipped for a mesh whose vertex count does not match.
 */
const AO_FLOOR: Record<string, number> = {
  terrain: 0.35, roads: 0.4, green: 0.4, piers: 0.4, kerbs: 0.45,
  walls: 0.5, modernWalls: 0.5, roofs: 0.55, seats: 0.45, standShell: 0.45,
}

/** Tile edge in metres: small enough that most of the city is culled, big enough to keep draw calls low. */
const TILE = 240

/** One big static mesh, drawn as frustum-culled tiles. */
function Tiled({ tiles, material, cast = false, receive = true, far = 0, order }: { tiles: THREE.BufferGeometry[]; material: THREE.Material; cast?: boolean; receive?: boolean; far?: number; order?: number }) {
  return (
    <>
      {tiles.map((t, k) => (
        <mesh key={k} geometry={t} material={material} castShadow={cast} receiveShadow={receive} renderOrder={order} userData={far ? { far } : undefined} />
      ))}
    </>
  )
}

// road UVs run 0..1 across the 10 m track and 1 per 20 m along it; this makes each photo tile ~4 m square
const ROAD_TILE: [number, number] = [2.5, 5]

export default function World({ m }: { m: Monaco }) {
  const g = useMemo(() => buildWorld(m), [m])
  const boats = useMemo(() => marina(m), [m])
  const shadows = useMemo(() => [...g.yachts, ...boats.map(b=>b.mask)], [g,boats])

  const mats = useMemo(() => {
    // strong GPUs get the 1024-per-tile atlas; phones and integrated GPUs keep 512 (a quarter of the memory)
    const fine = quality().tier === 'high'
    const facade = facadeAtlas(fine ? 2 : 1)
    const tower = towerTexture()
    const crowd = crowdTexture()
    const asphalt = asphaltTexture()
    const kerb = kerbTexture()
    const fence = fenceTexture()
    const board = boardTexture('CHIRAG GP   ·   MONTE CARLO   ·')
    const out = {
      terrain: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
      walls: new THREE.MeshStandardMaterial({ map: facade.map, roughnessMap: facade.gloss, roughness: 1, normalMap: facade.normal, normalScale: new THREE.Vector2(1, 1), vertexColors: true }),
      tower: new THREE.MeshStandardMaterial({ map: tower.map, roughnessMap: tower.gloss, vertexColors: true, roughness: 1, metalness: 0.05 }),
      roofs: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
      crowd: new THREE.MeshStandardMaterial({ map: crowd, roughness: 0.9, side: THREE.DoubleSide }),
      standShell: new THREE.MeshStandardMaterial({ color: '#d9d6cf', roughness: 0.8, side: THREE.DoubleSide }),
      canopy: new THREE.MeshStandardMaterial({ color: '#f6f6f2', roughness: 0.5, side: THREE.DoubleSide }),
      tyre: new THREE.MeshStandardMaterial({ roughness: 0.7 }),
      roads: new THREE.MeshStandardMaterial({ color: '#6a6862', roughness: 0.92, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      green: new THREE.MeshStandardMaterial({ color: '#6c8c45', roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      pools: new THREE.MeshStandardMaterial({ color: '#3fc2dc', roughness: 0.1, emissive: '#0d4f5c', polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
      piers: new THREE.MeshStandardMaterial({ color: '#cdc4b2', roughness: 0.9 }),
      // no roughness map: its glossy specks caught the low sun as lumps of hammered metal; asphalt is evenly matte,
      // with the polished racing line coming from addRoadWear
      asphalt: new THREE.MeshStandardMaterial({ map: asphalt.map, normalMap: asphalt.normal, normalScale: new THREE.Vector2(0.2, 0.2), vertexColors: true, color: '#dedcd8', roughness: 0.72, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
      kerb: new THREE.MeshStandardMaterial({ map: kerb, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }),
      rail: new THREE.MeshStandardMaterial({ color: '#c3c6cb', metalness: 0.85, roughness: 0.42, normalMap: photoTexture(fine ? 'painted_metal_shutter_nor_gl_1k.webp' : 'painted_metal_shutter_nor_gl_512.jpg', [6, 1]), normalScale: new THREE.Vector2(0.35, 0.35), side: THREE.DoubleSide }),
      board: new THREE.MeshStandardMaterial({ map: board, roughness: 0.6, side: THREE.DoubleSide }),
      fence: new THREE.MeshStandardMaterial({ map: fence, alphaTest: 0.4, transparent: false, side: THREE.DoubleSide, metalness: 0.5, roughness: 0.5 }),
      post: new THREE.MeshStandardMaterial({ color: '#8d9198', metalness: 0.6, roughness: 0.4 }),
      // lighting is baked into the tunnel's vertex colours (geometry.ts), so it draws unlit
      tunnel: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
      tunnelLight: new THREE.MeshBasicMaterial({ color: '#ffe2b0', toneMapped: false, side: THREE.DoubleSide }),
      // amber lamps along the walls: brighter than white so they bloom into a warm streak
      tunnelWallLight: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffa64a').multiplyScalar(1.6), toneMapped: false, side: THREE.DoubleSide }),
      line: new THREE.MeshStandardMaterial({ color: '#f4f4f0', roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }),
      palm: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }),
      yacht: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.1 }),
      mountains: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: false }),
    }
    if (!quality().reflections) {
      // without sky reflections (weak GPUs) metal has nothing to mirror and renders near black, so the
      // fences, rails and posts turn to painted steel; the asphalt's relief and warm tint, which the
      // reflected sky used to cool down, are toned back so the road reads grey rather than orange
      for (const mat of Object.values(out)) if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) (mat as THREE.MeshStandardMaterial).metalness = 0
      out.asphalt.normalScale.set(0.08, 0.08)
      out.asphalt.color.set('#c9ccd2')
    }
    // real aggregate under the painted lines: the canvas map keeps the markings, the photo adds the stone
    const leafMap=new THREE.TextureLoader().load(palmAtlas)
    leafMap.anisotropy=4
    out.palm.map=leafMap
    out.palm.alphaTest=.29
    out.palm.emissive.setHex(0x070c04)
    if(quality().tier==='high') limestone(out.mountains)
    palmBreeze(out.palm,window.matchMedia('(prefers-reduced-motion: reduce)').matches ? { value: 0 } : swell.uTime)
    if (quality().tier === 'high') {
      for (const mat of [out.walls, out.tower]) mat.defines = { ...mat.defines, COASTAL_GLASS: 1 }
    }
    patchFacade(out.walls, fine ? photoTexture('plastered_wall_02_nor_gl_1k.webp', [1, 1]) : undefined)
    patchTowerWindows(out.tower)
    if (fine) {
      // strong GPUs: a 2k scan (2 mm per pixel on the road) with the relief scanned from the same asphalt,
      // in place of the drawn relief, which was coarse enough to look like lumps under a low sun
      const stone = photoTexture('asphalt_track_lum_2k.webp', ROAD_TILE)
      const relief = photoTexture('asphalt_track_nor_gl_1k.webp', ROAD_TILE)
      stone.anisotropy = relief.anisotropy = 16 // the road is seen at a grazing angle, where 8 blurs it
      out.asphalt.normalMap = relief
      out.asphalt.normalScale.set(1, 1)
      addDetailMap(out.asphalt, stone, 8.506)
    } else addDetailMap(out.asphalt, photoTexture('asphalt_track_diff_512.jpg', ROAD_TILE), 8.4)
    addRoadWear(out.asphalt)
    return out
  }, [])

  useEffect(()=>()=>mats.palm.map?.dispose(),[mats])
  const postGeo = useMemo(() => new THREE.CylinderGeometry(0.05, 0.05, 4.4, 5), [])
  useMemo(() => patchSwell(mats.yacht as THREE.MeshStandardMaterial), [mats])
  useFrame((st) => {
    swell.uTime.value = st.clock.elapsedTime
  })

  const q = quality()
  const city = q.cityShadows
  useMemo(() => patchCrowdSeats(mats.crowd as THREE.MeshStandardMaterial, q.tier === 'high' ? FAN_RANGE : 0), [mats, q])

  // bake AO into vertex colours, then cut the big static meshes into culled tiles
  const t = useMemo(() => {
    const ao: BakedAo | null | undefined = (m as Monaco & { ao?: BakedAo | null }).ao
    const targets: Record<string, [THREE.BufferGeometry, THREE.MeshStandardMaterial]> = {
      terrain: [g.terrain, mats.terrain],
      roads: [g.roads, mats.roads],
      green: [g.green, mats.green],
      piers: [g.piers, mats.piers],
      walls: [g.city.walls, mats.walls],
      modernWalls: [g.city.modernWalls, mats.tower],
      roofs: [g.city.roofs, mats.roofs],
      kerbs: [g.track.kerbs, mats.kerb],
      seats: [g.stands.seats, mats.crowd],
      standShell: [g.stands.shell, mats.standShell],
    }
    if (ao) {
      for (const [name, [offset, count]] of Object.entries(ao.index)) {
        const target = targets[name]
        if (!target || target[0].userData.ao) continue
        if (applyAo(target[0], ao.bytes, offset, count, AO_FLOOR[name] ?? 0.5)) {
          target[0].userData.ao = true
          target[1].vertexColors = true
          target[1].needsUpdate = true
        }
      }
    }
    const tile = (geo: THREE.BufferGeometry) => splitIntoTiles(geo, TILE)
    return {
      terrain: tile(g.terrain),
      roads: tile(g.roads),
      green: tile(g.green),
      walls: tile(g.city.walls),
      modernWalls: tile(g.city.modernWalls),
      roofs: tile(g.city.roofs),
      asphalt: tile(g.track.asphalt),
      kerbs: tile(g.track.kerbs),
      rails: tile(g.track.rails),
      boards: tile(g.track.boards),
      fence: tile(g.track.fence),
    }
  }, [g, mats, m])

  return (
    <group>
      <Sea fancy={q.fancySea} m={m} yachts={shadows} />
      <Marina boats={boats} />
      <HarbourLife />
      <Tiled tiles={t.terrain} material={mats.terrain} />
      <mesh geometry={g.mountains} material={mats.mountains} />
      <Tiled tiles={t.green} material={mats.green} />
      <Tiled tiles={t.roads} material={mats.roads} />
      <mesh geometry={g.pools} material={mats.pools} />
      <mesh geometry={g.piers} material={mats.piers} receiveShadow castShadow={city} />
      <Tiled tiles={t.walls} material={mats.walls} cast={city} />
      <Tiled tiles={t.modernWalls} material={mats.tower} cast={city} />
      <Tiled tiles={t.roofs} material={mats.roofs} />
      <mesh geometry={g.stands.seats} material={mats.crowd} castShadow={city} receiveShadow />
      {q.tier === 'high' && <GrandstandFans seats={g.stands.fans} steps={g.stands.steps} />}
      <Spectators people={g.stands.people} level={g.stands.level} max={q.tier === 'high' ? 2400 : 800} />
      <mesh geometry={g.stands.shell} material={mats.standShell} castShadow={city} receiveShadow />
      <mesh geometry={g.stands.roof} material={mats.canopy} castShadow={city} receiveShadow />
      <TyreWall items={g.tyres} material={mats.tyre} cast={city} />
      {/* circuit */}
      <Tiled tiles={t.asphalt} material={mats.asphalt} />
      <Tiled tiles={t.kerbs} material={mats.kerb} far={500} />
      <mesh geometry={g.track.sfLine} material={mats.line} />
      <Tiled tiles={t.rails} material={mats.rail} cast={city} far={550} />
      <Tiled tiles={t.boards} material={mats.board} far={450} />
      <Tiled tiles={t.fence} material={mats.fence} receive={false} far={350} />
      <mesh geometry={g.track.tunnelWalls} material={mats.tunnel} castShadow />
      <mesh geometry={g.track.tunnelLights} material={mats.tunnelLight} />
      <mesh geometry={g.track.tunnelWallLights} material={mats.tunnelWallLight} />
      <Instances geometry={postGeo} matrices={g.track.posts} material={mats.post} cast={false} far={350} />
      <Instances geometry={g.palm} matrices={g.palms} material={mats.palm} cast={city} far={800} />
      <Scenery m={m} g={g} high={q.tier === 'high'} />

      <Instances geometry={g.yacht} matrices={g.yachts} material={mats.yacht} cast={city} far={1400} />
      <DrawDistance />
    </group>
  )
}
