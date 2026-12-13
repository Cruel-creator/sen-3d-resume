// A modern single-seater built to real proportions (metres, +z forward, ground at y = 0):
// 5.6 m long, 2.0 m wide, 3.6 m wheelbase, 18-inch wheels, halo, multi-element wings.
// Lofted superellipse sections give the tub, nose, engine cover and sidepods smooth curvature.
// Livery is the CG 27 palette; no real team, sponsor or series marks.
import { Component, Suspense, useMemo, useRef, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { PALETTE } from './data'
import { signTexture } from './textures'

/**
 * Joins every mesh that shares a material (and moves with the same part: the body or one wheel) into
 * one mesh. The exported car is 125 separate meshes; joined, it is about 30 draw calls instead of
 * 125, and the shadow pass halves the same way.
 */
function mergeByMaterial(root: THREE.Object3D) {
  root.updateMatrixWorld(true)
  const ownerOf = (o: THREE.Object3D): THREE.Object3D => {
    for (let p = o.parent; p; p = p.parent) if (p.name.startsWith('wheel_') || p === root) return p
    return root
  }
  const groups = new Map<string, { owner: THREE.Object3D; material: THREE.Material; geos: THREE.BufferGeometry[]; meshes: THREE.Mesh[] }>()
  const inv = new THREE.Matrix4()
  const local = new THREE.Matrix4()
  root.traverse((o: any) => {
    if (!o.isMesh || Array.isArray(o.material)) return
    const owner = ownerOf(o)
    const key = `${owner.uuid}|${o.material.uuid}`
    let g = groups.get(key)
    if (!g) groups.set(key, (g = { owner, material: o.material, geos: [], meshes: [] }))
    inv.copy(owner.matrixWorld).invert()
    local.multiplyMatrices(inv, o.matrixWorld)
    g.geos.push((o.geometry as THREE.BufferGeometry).clone().applyMatrix4(local))
    g.meshes.push(o)
  })
  for (const g of groups.values()) {
    if (g.geos.length < 2) continue
    // mergeGeometries needs identical attribute sets and all-indexed (or all not)
    const names = Object.keys(g.geos[0].attributes).filter((n) => g.geos.every((x) => x.getAttribute(n)))
    const indexed = g.geos.every((x) => x.index)
    const parts = g.geos.map((x) => {
      const y = indexed ? x : x.index ? x.toNonIndexed() : x
      for (const n of Object.keys(y.attributes)) if (!names.includes(n)) y.deleteAttribute(n)
      return y
    })
    const merged = mergeGeometries(parts)
    if (!merged) continue
    for (const m of g.meshes) m.removeFromParent()
    const mesh = new THREE.Mesh(merged, g.material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    g.owner.add(mesh)
  }
}

/** z, half-width, bottom y, top y, centre x, squareness (2 = ellipse, higher = boxier). */
type Sec = [z: number, w: number, y0: number, y1: number, x?: number, n?: number]

function loft(secs: Sec[], seg = 28) {
  const pos: number[] = []
  const idx: number[] = []
  for (const [z, w, y0, y1, x = 0, n = 3] of secs) {
    const cy = (y0 + y1) / 2, h = (y1 - y0) / 2
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2
      const c = Math.cos(a), s = Math.sin(a)
      pos.push(x + w * Math.sign(c) * Math.abs(c) ** (2 / n), cy + h * Math.sign(s) * Math.abs(s) ** (2 / n), z)
    }
  }
  for (let i = 0; i < secs.length - 1; i++)
    for (let k = 0; k < seg; k++) {
      const a = i * seg + k, b = i * seg + ((k + 1) % seg), c = a + seg, d = b + seg
      idx.push(a, c, b, b, c, d)
    }
  // end caps
  for (const [i, front] of [[0, true], [secs.length - 1, false]] as const) {
    const [z, , y0, y1, x = 0] = secs[i]
    const centre = pos.length / 3
    pos.push(x, (y0 + y1) / 2, z)
    for (let k = 0; k < seg; k++) {
      const a = i * seg + k, b = i * seg + ((k + 1) % seg)
      if (front) idx.push(centre, a, b)
      else idx.push(centre, b, a)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** Cambered wing section of chord c, extruded across `span`, leading edge at z = 0, trailing edge at -c. */
function wing(c: number, t: number, span: number, steps = 1) {
  const s = new THREE.Shape()
  s.moveTo(0, 0)
  s.bezierCurveTo(c * 0.15, t * 1.1, c * 0.55, t * 0.9, c, t * 0.15)
  s.lineTo(c, 0)
  s.bezierCurveTo(c * 0.6, t * 0.25, c * 0.2, -t * 0.25, 0, 0)
  const g = new THREE.ExtrudeGeometry(s, { depth: span, steps, bevelEnabled: false, curveSegments: 10 })
  g.translate(0, 0, -span / 2)
  g.rotateY(Math.PI / 2) // chord runs rearward (-z), span along x
  g.computeVertexNormals()
  return g
}

/**
 * Current-era front wing element: flat and low through the neutral centre section, sweeping up and
 * slightly forward toward the endplates (the "spoon" seen from the front).
 */
function spoonWing(c: number, t: number, span: number, rise: number, sweep: number) {
  const g = wing(c, t, span, 40)
  const p = g.getAttribute('position') as THREE.BufferAttribute
  const half = span / 2
  for (let i = 0; i < p.count; i++) {
    const u = Math.max(0, (Math.abs(p.getX(i)) / half - 0.28) / 0.72) // 0 inside the neutral section
    p.setY(i, p.getY(i) + rise * u ** 2.2)
    p.setZ(i, p.getZ(i) + sweep * u ** 2)
  }
  g.computeVertexNormals()
  return g
}

/** Flat plate from a (z, y) outline, `thick` across x. */
function plate(outline: [number, number][], thick: number) {
  const s = new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(-z, y)))
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false })
  g.translate(0, 0, -thick / 2)
  g.rotateY(Math.PI / 2)
  return g
}

function tyre(r: number, rim: number, width: number) {
  const hw = width / 2, b = 0.05
  const pts: THREE.Vector2[] = []
  const arc = (cx: number, cy: number, from: number, to: number) => {
    for (let k = 0; k <= 6; k++) {
      const a = from + ((to - from) * k) / 6
      pts.push(new THREE.Vector2(cx + Math.cos(a) * b, cy + Math.sin(a) * b))
    }
  }
  pts.push(new THREE.Vector2(rim, -hw))
  arc(r - b, -hw + b, -Math.PI / 2, 0)
  arc(r - b, hw - b, 0, Math.PI / 2)
  pts.push(new THREE.Vector2(rim, hw))
  const g = new THREE.LatheGeometry(pts, 40)
  g.rotateZ(Math.PI / 2) // axle along x
  return g
}

function Rod({ a, b, r = 0.016, material }: { a: number[]; b: number[]; r?: number; material: THREE.Material }) {
  const { geo, quat, mid } = useMemo(() => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b)
    const d = B.clone().sub(A)
    const geo = new THREE.CylinderGeometry(r, r, d.length(), 6)
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())
    return { geo, quat, mid: A.add(B).multiplyScalar(0.5) }
  }, [a, b, r])
  return <mesh geometry={geo} material={material} position={mid} quaternion={quat} castShadow />
}

const FRONT_Z = 1.8, REAR_Z = -1.8, R = 0.36

/** Suspension for one corner: two wishbones, a push/pull rod and a track rod. */
function Corner({ x, z, front, material }: { x: number; z: number; front: boolean; material: THREE.Material }) {
  const s = Math.sign(x)
  const cx = s * (front ? 0.2 : 0.16)
  const hub = x - s * 0.12
  const legs = useMemo(
    () => [
      [[cx, 0.5, z + 0.3], [hub, 0.52, z]],
      [[cx, 0.48, z - 0.3], [hub, 0.52, z]],
      [[cx, 0.24, z + 0.35], [hub, 0.2, z]],
      [[cx, 0.22, z - 0.35], [hub, 0.2, z]],
      front ? [[hub, 0.22, z], [cx, 0.58, z - 0.1]] : [[hub, 0.5, z], [cx, 0.28, z + 0.05]],
      [[cx, 0.36, z + (front ? 0.12 : -0.12)], [hub, 0.36, z + (front ? 0.12 : -0.12)]],
    ],
    [cx, hub, z, front],
  )
  return (
    <>
      {legs.map(([a, b], k) => (
        <Rod key={k} a={a} b={b} material={material} />
      ))}
    </>
  )
}

export const CAR_SCALE = 1.35 // the cartoon track and mascot were sized for a slightly larger car
/** Mascot scale for the seated driver, in the model's real-metre space. */
export const DRIVER_SCALE = 0.4

/** Procedural fallback, shown while the Blender-built GLB loads (or if it fails to). */
function ProceduralModel({ kmh, driver, scale = 1 }: { kmh: () => number; driver?: ReactNode; scale?: number }) {
  const m = useMemo(() => {
    // low metalness: a gloss-black car must stay black under a bright Riviera sky, not turn silver
    const paint = (color: string) =>
      new THREE.MeshPhysicalMaterial({ color, metalness: 0, roughness: 0.5, clearcoat: 0.45, clearcoatRoughness: 0.2, envMapIntensity: 0.3 })
    // Livery: lavender over exposed carbon, a silver nose panel and teal (mint) pinstripes, in the
    // spirit of the reference cars but with the CG 27 palette and no team or sponsor marks.
    return {
      body: paint(LIVERY),
      silver: new THREE.MeshPhysicalMaterial({ color: '#b8bdc4', metalness: 0.75, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06 }),
      mint: paint(PALETTE.mint),
      carbon: new THREE.MeshStandardMaterial({ color: '#0f1012', roughness: 0.5, metalness: 0.1, envMapIntensity: 0.5 }),
      black: new THREE.MeshStandardMaterial({ color: '#050506', roughness: 0.8 }),
      tyre: new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.88, side: THREE.DoubleSide }),
      rim: new THREE.MeshStandardMaterial({ color: '#0e0f11', metalness: 0.6, roughness: 0.35 }),
      band: new THREE.MeshStandardMaterial({ color: '#f2c230', roughness: 0.55, side: THREE.DoubleSide }),
      light: new THREE.MeshStandardMaterial({ color: '#ff2a2a', emissive: '#ff1a1a', emissiveIntensity: 2.5 }),
      num: new THREE.MeshBasicMaterial({ map: signTexture('27', PALETTE.ink, '#f4f4f2', 256, 160, 120), toneMapped: false }),
      rear: new THREE.MeshBasicMaterial({ map: signTexture('CG 27', PALETTE.ink, '#f4f4f2', 512, 160, 110), toneMapped: false }),
    }
  }, [])

  const g = useMemo(() => {
    // long, broad, flat-topped nose that runs right down to the front wing
    const nose: [number, number, number][] = [ // z, half-width, top
      [3.0, 0.11, 0.25],
      [2.6, 0.13, 0.32],
      [2.1, 0.155, 0.42],
      [1.5, 0.2, 0.53],
      [1.0, 0.28, 0.63],
    ]
    const tub = loft([
      ...nose.map(([z, w, top], k) => [z, w, k < 2 ? 0.15 : 0.17, top, 0, 5 - k * 0.4] as Sec),
      [0.5, 0.37, 0.06, 0.68],
      [0.0, 0.41, 0.06, 0.7],
      [-0.35, 0.4, 0.06, 0.9],
      [-0.7, 0.3, 0.08, 1.03, 0, 2.6], // roll hoop and airbox
      [-1.15, 0.26, 0.1, 0.88],
      [-1.8, 0.17, 0.13, 0.62],
      [-2.35, 0.1, 0.17, 0.42],
    ])
    const nosePanel = loft(nose.map(([z, w, top]) => [z, w * 0.72, top - 0.03, top + 0.008, 0, 6] as Sec))
    const stripe = (pts: number[][]) =>
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 40, 0.011, 6, false)
    const noseStripes = [-1, 1].map((s) => stripe(nose.map(([z, w, top]) => [s * w * 0.8, top - 0.012, z]).concat([[s * 0.36, 0.66, 0.6]])))
    // slim, undercut sidepods with a downwash ramp toward the floor
    const podSecs = (s: number): Sec[] => [
      [0.72, 0.15, 0.2, 0.52, s * 0.54, 4],
      [0.3, 0.2, 0.14, 0.54, s * 0.56, 4],
      [-0.4, 0.2, 0.12, 0.46, s * 0.53, 3.5],
      [-1.1, 0.13, 0.1, 0.3, s * 0.42, 3],
      [-1.7, 0.06, 0.12, 0.2, s * 0.28, 2.5],
    ]
    const pod = (s: number) => loft(podSecs(s))
    const podStripes = [-1, 1].map((s) => stripe(podSecs(s).map(([z, w, , top, x = 0]) => [x + s * w * 0.55, top - 0.006, z])))
    const floorShape = new THREE.Shape(
      [[0.3, 1.4], [0.62, 0.9], [0.76, 0.5], [0.76, -1.15], [0.55, -1.75], [0.5, -2.0], [-0.5, -2.0], [-0.55, -1.75], [-0.76, -1.15], [-0.76, 0.5], [-0.62, 0.9], [-0.3, 1.4]].map(
        ([x, z]) => new THREE.Vector2(x, -z),
      ),
    )
    const floor = new THREE.ExtrudeGeometry(floorShape, { depth: 0.03, bevelEnabled: false })
    floor.rotateX(-Math.PI / 2)
    floor.translate(0, 0.045, 0)
    const halo = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.36, 0.7, -0.32),
        new THREE.Vector3(-0.34, 0.9, -0.05),
        new THREE.Vector3(-0.2, 0.96, 0.32),
        new THREE.Vector3(0, 0.97, 0.45),
        new THREE.Vector3(0.2, 0.96, 0.32),
        new THREE.Vector3(0.34, 0.9, -0.05),
        new THREE.Vector3(0.36, 0.7, -0.32),
      ]),
      48, 0.032, 8, false,
    )
    const pillar = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.66, 0.9), new THREE.Vector3(0, 0.84, 0.66), new THREE.Vector3(0, 0.97, 0.45)]),
      16, 0.03, 8, false,
    )
    const fin = plate([[-0.75, 1.02], [-2.25, 0.86], [-2.3, 0.62], [-1.0, 0.8]], 0.012)
    const endplate = plate([[-2.3, 0.32], [-2.28, 0.92], [-2.42, 1.08], [-3.0, 1.08], [-3.0, 0.64], [-2.7, 0.34]], 0.02)
    const fEndplate = plate([[3.1, 0.03], [3.08, 0.36], [2.92, 0.46], [2.5, 0.42], [2.44, 0.2], [2.5, 0.03]], 0.018)
    const diffuser = new THREE.PlaneGeometry(1.0, 0.95)
    diffuser.rotateX(-Math.PI / 2 + 0.32)
    diffuser.translate(0, 0.2, -2.3)
    return {
      tub, podL: pod(-1), podR: pod(1), nosePanel, noseStripes, podStripes, floor, halo, pillar, fin, endplate, fEndplate, diffuser,
      fw: [
        spoonWing(0.34, 0.03, 1.98, 0.06, 0.06),
        spoonWing(0.2, 0.02, 1.96, 0.1, 0.03),
        spoonWing(0.16, 0.016, 1.94, 0.14, 0.0),
        spoonWing(0.13, 0.014, 1.92, 0.17, -0.03),
      ],
      rwMain: wing(0.3, 0.05, 1.0), rwFlap: wing(0.22, 0.035, 1.0), beam: wing(0.16, 0.025, 0.7),
      tyreF: tyre(R, 0.23, 0.3), tyreR: tyre(R, 0.23, 0.4),
    }
  }, [])

  const wheels = useRef<THREE.Group>(null)
  useFrame((_, dt) => {
    const w = wheels.current
    if (!w) return
    const spin = ((kmh() / 3.6) * Math.min(dt, 0.05)) / R
    w.children.forEach((c) => (c.children[0].rotation.x += spin))
  })

  const corners: [number, number, boolean][] = [[-0.8, FRONT_Z, true], [0.8, FRONT_Z, true], [-0.78, REAR_Z, false], [0.78, REAR_Z, false]]

  return (
    <group scale={scale}>
      <mesh geometry={g.tub} material={m.body} castShadow receiveShadow />
      <mesh geometry={g.podL} material={m.body} castShadow />
      <mesh geometry={g.podR} material={m.body} castShadow />
      <mesh geometry={g.nosePanel} material={m.silver} castShadow />
      {[...g.noseStripes, ...g.podStripes].map((geo, k) => (
        <mesh key={k} geometry={geo} material={m.mint} />
      ))}
      {/* narrow, tall sidepod inlets beside the cockpit */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.47, 0.37, 0.725]} material={m.black}>
          <boxGeometry args={[0.11, 0.3, 0.02]} />
        </mesh>
      ))}
      <mesh geometry={g.floor} material={m.carbon} castShadow />
      <mesh geometry={g.diffuser} material={m.carbon} />
      {/* cockpit opening, airbox, mirrors */}
      <mesh position={[0, 0.705, 0.18]} rotation-x={-Math.PI / 2} scale={[0.3, 0.55, 1]} material={m.black}>
        <circleGeometry args={[1, 24]} />
      </mesh>
      {/* airbox opening over the driver's head, onboard-camera "T" on top of the roll hoop */}
      <mesh position={[0, 0.9, -0.36]} rotation-x={-0.35} scale={[0.14, 0.11, 1]} material={m.black}>
        <circleGeometry args={[1, 24]} />
      </mesh>
      <Rod a={[0, 1.02, -0.66]} b={[0, 1.12, -0.66]} r={0.014} material={m.body} />
      <mesh position={[0, 1.13, -0.66]} material={m.body}>
        <boxGeometry args={[0.22, 0.035, 0.06]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.1, 1.13, -0.63]} material={m.black}>
          <boxGeometry args={[0.025, 0.03, 0.02]} />
        </mesh>
      ))}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * 0.5, 0.76, 0.55]}>
          <mesh material={m.body} castShadow>
            <boxGeometry args={[0.15, 0.065, 0.05]} />
          </mesh>
          <Rod a={[-s * 0.13, -0.08, 0]} b={[0, 0, 0]} r={0.01} material={m.body} />
        </group>
      ))}
      <mesh geometry={g.halo} material={m.body} castShadow />
      <mesh geometry={g.pillar} material={m.body} castShadow />
      <mesh geometry={g.fin} material={m.body} castShadow />
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.008, 0.82, -1.55]} rotation-y={(s * Math.PI) / 2} scale={0.34} material={m.num}>
          <planeGeometry args={[1, 0.62]} />
        </mesh>
      ))}
      <mesh position={[0, 0.505, 1.6]} rotation-x={-Math.PI / 2 + 0.2} scale={0.22} material={m.num}>
        <planeGeometry args={[1, 0.62]} />
      </mesh>

      {/* front wing: full-width, four elements stepping up and back, curling up into tall endplates */}
      {/* each element's leading edge tucks just above the one ahead's trailing edge, slot-gap style */}
      {[[0.05, 3.08, 0.04], [0.085, 2.79, 0.25], [0.15, 2.63, 0.4], [0.225, 2.51, 0.55]].map(([y, z, aoa], k) => (
        <mesh key={k} geometry={g.fw[k]} material={k === 3 ? m.body : m.carbon} position={[0, y, z]} rotation-x={aoa} castShadow />
      ))}
      {[-1, 1].map((s) => (
        <group key={s} position-x={s * 0.99}>
          <mesh geometry={g.fEndplate} material={m.carbon} castShadow />
          <mesh position={[0, 0.4, 2.98]} rotation-x={-0.5} material={m.mint}>
            <boxGeometry args={[0.022, 0.012, 0.22]} />
          </mesh>
        </group>
      ))}
      <Rod a={[-0.1, 0.17, 2.85]} b={[-0.1, 0.06, 2.95]} r={0.012} material={m.carbon} />
      <Rod a={[0.1, 0.17, 2.85]} b={[0.1, 0.06, 2.95]} r={0.012} material={m.carbon} />

      {/* rear wing: mainplane + DRS flap, beam wing, endplates, swan-neck pylons, rain light */}
      <mesh geometry={g.rwMain} material={m.body} position={[0, 0.86, -2.55]} rotation-x={0.12} castShadow />
      <mesh geometry={g.rwFlap} material={m.body} position={[0, 0.95, -2.8]} rotation-x={0.6} castShadow />
      <mesh geometry={g.beam} material={m.carbon} position={[0, 0.4, -2.45]} rotation-x={0.2} />
      {[-1, 1].map((s) => (
        <group key={s} position-x={s * 0.51}>
          <mesh geometry={g.endplate} material={m.carbon} castShadow />
          <mesh position={[s * 0.012, 0.9, -2.62]} rotation-y={(s * Math.PI) / 2} scale={[0.3, 0.09, 1]} material={m.rear}>
            <planeGeometry args={[1, 1]} />
          </mesh>
        </group>
      ))}
      {[-1, 1].map((s) => (
        <Rod key={s} a={[s * 0.07, 0.84, -2.7]} b={[s * 0.05, 0.44, -2.25]} r={0.018} material={m.carbon} />
      ))}
      {/* "CG 27" across the top of the upper flap, readable from the chase camera */}
      <mesh position={[0, 1.065, -2.88]} rotation-x={-Math.PI / 2 + 0.95} scale={[0.86, 0.15, 1]} material={m.rear}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      <mesh position={[0, 0.96, -3.0]} rotation-y={Math.PI} scale={[0.86, 0.2, 1]} material={m.rear}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      <mesh position={[0, 0.3, -2.36]} material={m.light}>
        <boxGeometry args={[0.1, 0.06, 0.03]} />
      </mesh>

      {corners.map(([x, z, front], k) => (
        <Corner key={k} x={x} z={z} front={front} material={m.carbon} />
      ))}
      <group ref={wheels}>
        {corners.map(([x, z, front], k) => {
          const w = front ? 0.3 : 0.4
          const s = Math.sign(x)
          return (
            <group key={k} position={[x, R, z]}>
              <group>
                <mesh geometry={front ? g.tyreF : g.tyreR} material={m.tyre} castShadow />
                <mesh rotation-z={Math.PI / 2} material={m.rim}>
                  <cylinderGeometry args={[0.23, 0.23, w * 0.92, 24]} />
                </mesh>
                {/* black wheel cover, teal hub, a faint spoke so the spin reads, yellow sidewall band */}
                <mesh position-x={s * (w / 2 + 0.003)} rotation-y={(s * Math.PI) / 2} material={m.rim}>
                  <circleGeometry args={[0.232, 32]} />
                </mesh>
                <mesh position-x={s * (w / 2 + 0.005)} rotation-y={(s * Math.PI) / 2} material={m.carbon}>
                  <planeGeometry args={[0.4, 0.02]} />
                </mesh>
                <mesh position-x={s * (w / 2 + 0.007)} rotation-y={(s * Math.PI) / 2} material={m.mint}>
                  <circleGeometry args={[0.035, 16]} />
                </mesh>
                <mesh position-x={s * (w / 2 + 0.004)} rotation-y={(s * Math.PI) / 2} material={m.band}>
                  <ringGeometry args={[0.262, 0.288, 48]} />
                </mesh>
              </group>
            </group>
          )
        })}
      </group>
      {/* seat is low in the tub: only helmet and shoulders clear the cockpit rim, under the halo */}
      {driver && <group position={[0, -0.12, 0.08]}>{driver}</group>}
    </group>
  )
}

// ---------------------------------------------------------------------------------------------
// The Blender-built car (blender/monaco/build_car.py -> public/models/cg27.glb), same metre space.
export const GLB_URL = `${import.meta.env.BASE_URL}models/cg27.glb`
// the glb is Draco-compressed (2.4 MB -> 0.3 MB); the decoder ships from public/draco, not a CDN
export const DRACO = `${import.meta.env.BASE_URL}draco/`
useGLTF.preload(GLB_URL, DRACO)

/**
 * 2x2 twill carbon weave, drawn in the shader from object-space position (the glb's carbon parts have no
 * UVs). Each tow changes roughness and tone with its direction, the way real weave flickers as it turns;
 * it fades out with distance so it never shimmers on screen.
 */
function carbonWeave(mat: THREE.MeshStandardMaterial) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vWeaveP;
varying vec3 vWeaveN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vWeaveP = position;
vWeaveN = normal;`)
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vWeaveP;
varying vec3 vWeaveN;
float weave() {
  vec3 an = abs(normalize(vWeaveN));
  vec2 q = (an.x > an.y && an.x > an.z ? vWeaveP.yz : an.y > an.z ? vWeaveP.xz : vWeaveP.xy) * 140.0;
  vec2 c = floor(q);
  vec2 f = fract(q);
  bool warp = mod(c.x + c.y, 4.0) < 2.0;
  float across = warp ? f.y : f.x;
  float tow = 0.55 + 0.45 * sin(across * 3.14159);
  float fade = 1.0 - clamp(length(fwidth(q)) * 1.5, 0.0, 1.0);
  return mix(0.5, warp ? tow : 1.0 - tow * 0.8, fade);
}`,
      )
      .replace('#include <map_fragment>', `#include <map_fragment>
float wv = weave();
diffuseColor.rgb *= 0.75 + 0.5 * wv;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor *= 0.7 + 0.6 * (1.0 - wv);`)
  }
  mat.customProgramCacheKey = () => 'carbonWeave'
}

/** Shiny metal parts keep a strong environment reflection; everything else stays dark under bright skies. */
const BRIGHT = new Set(['silver', 'rim_lip'])
/** Body colour: a deeper cut of PALETTE.lavender, so low sun does not wash it out to white. */
const LIVERY = '#8a78ee'

/**
 * `gloss`: the scene has soft studio reflections (Chirag GP), so the paint can keep a real
 * lacquer. Without it (Monaco's open sky), the clearcoat is toned down so black stays black.
 */
function GlbModel({ kmh, gloss = false }: { kmh: () => number; gloss?: boolean }) {
  const { scene } = useGLTF(GLB_URL, DRACO)
  const { root, wheels } = useMemo(() => {
    const root = scene.clone(true)
    const wheels: THREE.Object3D[] = []
    // materials are cloned per instance so the game and Monaco can tune the cached glb differently
    const clones = new Map<THREE.Material, THREE.Material>()
    // two "CG 27" plates (flap top and tail) stack into a doubled label from the chase camera; keep the tail one
    root.getObjectByName('cg_flap')?.removeFromParent()
    root.traverse((o: any) => {
      if (o.name.startsWith('wheel_')) wheels.push(o)
      if (!o.isMesh) return
      o.castShadow = true
      o.receiveShadow = true
      const src = o.material as THREE.Material
      if (clones.has(src)) {
        o.material = clones.get(src)
        return
      }
      const mat = src.clone() as THREE.MeshStandardMaterial & { clearcoat?: number }
      clones.set(src, mat)
      o.material = mat
      if (mat.name === 'carbon') {
        // the weave is procedural in Blender and does not export; keep the dark lacquered carbon read
        mat.color.set('#0f1012')
        mat.roughness = 0.45
        mat.metalness = 0.1
      }
      if (mat.name === 'tyre') mat.roughness = 0.88
      // body in the site's lavender (the "GP" of the title) rather than gloss black: black vanished against
      // the dark road and shaded streets, and read as another team's livery
      if (mat.name === 'paint_black') mat.color.set(LIVERY)
      // Studio clearcoat (1.0) mirrors the whole Riviera sky and turns gloss black grey; soften it to
      // the values the procedural car was tuned to.
      const phys = mat as THREE.MeshPhysicalMaterial
      if (gloss) {
        if (mat.name === 'paint_black') {
          // lacquer: mirror-like coat over the lavender base that picks up the studio strips
          mat.roughness = 0.42
          mat.metalness = 0
          if (phys.isMeshPhysicalMaterial) {
            phys.clearcoat = 1
            phys.clearcoatRoughness = 0.06
          }
        }
        if (mat.name === 'carbon' && phys.isMeshPhysicalMaterial) {
          phys.clearcoat = 0.6
          phys.clearcoatRoughness = 0.18
        }
        if (mat.name === 'carbon') carbonWeave(mat)
        if (mat.name === 'silver') {
          mat.metalness = 1
          mat.roughness = 0.22
        }
        if (mat.name === 'teal') {
          mat.roughness = 0.35
          if (phys.isMeshPhysicalMaterial) phys.clearcoat = 0.8
        }
        if (mat.name === 'tyre') {
          // used slick: charcoal rubber with a faint satin scuff, not plastic black
          mat.color.set('#1c1c1e')
          mat.roughness = 0.82
        }
        mat.envMapIntensity = BRIGHT.has(mat.name) ? 1.2 : mat.name === 'tyre' ? 0.25 : 0.55
      } else {
        if (phys.isMeshPhysicalMaterial && !BRIGHT.has(mat.name)) {
          phys.clearcoat = Math.min(phys.clearcoat, 0.45)
          phys.clearcoatRoughness = Math.max(phys.clearcoatRoughness, 0.2)
          mat.roughness = Math.max(mat.roughness, 0.45)
        }
        mat.envMapIntensity = BRIGHT.has(mat.name) ? 0.9 : 0.3
      }
    })
    mergeByMaterial(root)
    return { root, wheels }
  }, [scene, gloss])

  useFrame((_, dt) => {
    const spin = ((kmh() / 3.6) * Math.min(dt, 0.05)) / R
    for (const w of wheels) w.rotation.x += spin
  })
  return <primitive object={root} />
}

class GlbBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

export default function F1Model({
  kmh,
  driver,
  scale = CAR_SCALE,
  gloss = false,
}: {
  kmh: () => number
  driver?: ReactNode
  scale?: number
  gloss?: boolean
}) {
  const fallback = <ProceduralModel kmh={kmh} />
  return (
    <group scale={scale}>
      <GlbBoundary fallback={fallback}>
        <Suspense fallback={fallback}>
          <GlbModel kmh={kmh} gloss={gloss} />
        </Suspense>
      </GlbBoundary>
      {/* seat is low in the tub: only helmet and shoulders clear the cockpit rim, under the halo */}
      {driver && <group position={[0, -0.12, 0.08]}>{driver}</group>}
    </group>
  )
}
