import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame, type ThreeElements } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { PALETTE } from './data'
import { denimTexture, signTexture } from './textures'

/**
 * Chibi Chirag, built from the mirror selfie: fluffy dark quiff, black rectangular glasses,
 * oversized black tee with the teal Mesa pin, watch on the left wrist, light baggy jeans,
 * white sneakers with blue stripes. Faces +z, feet at y = 0, about 2.9 units tall.
 */
export type MascotPose = 'stand' | 'wave' | 'cheer' | 'drive'

const C = {
  skin: PALETTE.skin,
  hair: PALETTE.hair,
  tee: '#1a1a1f',
  denimDark: '#8fb0cc',
  shoe: '#f3f2ee',
  sole: '#e4ded2',
  stripe: '#2f5fd0',
  heel: '#d8403a',
  frame: '#0b0b0d',
  watch: '#5a3a22',
  gold: '#d8b25a',
}

/** Shared materials: soft-sheen skin, velvety cotton, twill denim, glossy acetate frames. */
function useMaterials() {
  return useMemo(() => {
    const denim = denimTexture()
    return {
      skin: new THREE.MeshPhysicalMaterial({
        color: C.skin,
        roughness: 0.52,
        sheen: 0.6,
        sheenColor: new THREE.Color('#ffb59a'),
        sheenRoughness: 0.5,
        clearcoat: 0.08,
        clearcoatRoughness: 0.6,
      }),
      lip: new THREE.MeshStandardMaterial({ color: '#7a3a2c', roughness: 0.5 }),
      blush: new THREE.MeshBasicMaterial({ color: '#ff8f7a', transparent: true, opacity: 0.22, depthWrite: false }),
      hair: new THREE.MeshPhysicalMaterial({
        color: C.hair,
        roughness: 0.62,
        sheen: 1,
        sheenColor: new THREE.Color('#6b4a33'),
        sheenRoughness: 0.35,
      }),
      tee: new THREE.MeshPhysicalMaterial({
        color: C.tee,
        roughness: 0.92,
        sheen: 1,
        sheenColor: new THREE.Color('#5a5a66'),
        sheenRoughness: 0.6,
      }),
      denim: new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: denim,
        roughness: 0.95,
        sheen: 0.5,
        sheenColor: new THREE.Color('#dbe8f5'),
      }),
      denimDark: new THREE.MeshStandardMaterial({ color: C.denimDark, roughness: 0.95 }),
      shoe: new THREE.MeshPhysicalMaterial({ color: C.shoe, roughness: 0.45, clearcoat: 0.3, clearcoatRoughness: 0.4 }),
      sole: new THREE.MeshStandardMaterial({ color: C.sole, roughness: 0.8 }),
      stripe: new THREE.MeshStandardMaterial({ color: C.stripe, roughness: 0.5 }),
      heel: new THREE.MeshStandardMaterial({ color: C.heel, roughness: 0.5 }),
      frame: new THREE.MeshPhysicalMaterial({ color: C.frame, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 }),
      lens: new THREE.MeshPhysicalMaterial({
        color: '#e8f0ff',
        roughness: 0.02,
        metalness: 0,
        transparent: true,
        opacity: 0.07,
        envMapIntensity: 0.8,
        depthWrite: false,
      }),
      eye: new THREE.MeshPhysicalMaterial({ color: '#140d09', roughness: 0.08, clearcoat: 1 }),
      glint: new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }),
      watch: new THREE.MeshStandardMaterial({ color: C.watch, roughness: 0.5 }),
      gold: new THREE.MeshStandardMaterial({ color: C.gold, metalness: 0.9, roughness: 0.25 }),
    }
  }, [])
}
type Mats = ReturnType<typeof useMaterials>

/** Rounded-rectangle ring, extruded with a bevel: one glasses rim. */
function rimGeometry(w: number, h: number, t: number, r: number) {
  const rect = (hw: number, hh: number, rr: number) => {
    const s = new THREE.Shape()
    s.moveTo(-hw + rr, -hh)
    s.lineTo(hw - rr, -hh)
    s.quadraticCurveTo(hw, -hh, hw, -hh + rr)
    s.lineTo(hw, hh - rr)
    s.quadraticCurveTo(hw, hh, hw - rr, hh)
    s.lineTo(-hw + rr, hh)
    s.quadraticCurveTo(-hw, hh, -hw, hh - rr)
    s.lineTo(-hw, -hh + rr)
    s.quadraticCurveTo(-hw, -hh, -hw + rr, -hh)
    return s
  }
  const outer = rect(w / 2 + t, h / 2 + t, r + t)
  const inner = rect(w / 2, h / 2, r)
  outer.holes.push(new THREE.Path(inner.getPoints(12)))
  const g = new THREE.ExtrudeGeometry(outer, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 10,
  })
  g.translate(0, 0, -0.009)
  return g
}

function Glasses({ m }: { m: Mats }) {
  const w = 0.24
  const h = 0.17
  const rim = useMemo(() => rimGeometry(w, h, 0.026, 0.045), [])
  return (
    <group position={[0, 0.02, 0.425]}>
      {[-0.16, 0.16].map((x) => (
        <group key={x} position-x={x}>
          <mesh geometry={rim} material={m.frame} castShadow />
          <mesh material={m.lens} position-z={0.002}>
            <planeGeometry args={[w, h]} />
          </mesh>
        </group>
      ))}
      {/* bridge */}
      <mesh position={[0, 0.035, 0]} rotation-z={Math.PI / 2} material={m.frame}>
        <capsuleGeometry args={[0.013, 0.05, 4, 8]} />
      </mesh>
      {/* temples running back to the ears */}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * 0.3, 0.05, -0.2]} rotation-y={s * 0.25}>
          <mesh rotation-x={Math.PI / 2} material={m.frame}>
            <capsuleGeometry args={[0.014, 0.4, 4, 8]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

/** Hair clumps: [x, y, z, radius]. A swept quiff up front, fuller on top, tapering at the sides. */
const HAIR: readonly (readonly [number, number, number, number])[] = [
  [0, 0.45, 0.17, 0.2],
  [-0.17, 0.4, 0.15, 0.17],
  [0.19, 0.42, 0.1, 0.18],
  [0.06, 0.53, -0.01, 0.21],
  [-0.13, 0.49, -0.1, 0.19],
  [0.17, 0.47, -0.13, 0.17],
  [0.0, 0.42, -0.26, 0.19],
  [0.13, 0.33, 0.28, 0.12],
  [-0.06, 0.35, 0.3, 0.12],
  [0.25, 0.37, 0.22, 0.1],
  [-0.24, 0.33, 0.2, 0.11],
  [-0.33, 0.21, 0.05, 0.14],
  [0.33, 0.23, 0.03, 0.14],
  [-0.3, 0.26, -0.15, 0.15],
  [0.3, 0.27, -0.16, 0.15],
  [0.02, 0.6, 0.1, 0.12],
  [-0.08, 0.58, 0.04, 0.11],
]

let hairGeo: THREE.BufferGeometry | null = null
/** All the hair clumps as one mesh (one draw call instead of seventeen), built once and shared. */
function hairGeometry() {
  if (hairGeo) return hairGeo
  const o = new THREE.Object3D()
  hairGeo = mergeGeometries(
    HAIR.map(([x, y, z, r], k) => {
      o.position.set(x, y, z)
      o.rotation.set(k * 0.7, k * 1.3, 0)
      o.scale.set(1, 0.82, 1)
      o.updateMatrix()
      return new THREE.IcosahedronGeometry(r, 3).applyMatrix4(o.matrix)
    }),
  )!
  return hairGeo
}

function Head({ blink, m }: { blink: RefObject<THREE.Group>; m: Mats }) {
  return (
    <group>
      <mesh castShadow scale={[0.95, 1.05, 0.95]} material={m.skin}>
        <sphereGeometry args={[0.42, 48, 36]} />
      </mesh>
      {/* ears */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.4, -0.02, 0]} scale={[0.55, 1, 0.8]} material={m.skin}>
          <sphereGeometry args={[0.09, 16, 12]} />
        </mesh>
      ))}
      {/* hair: back cap plus soft clumps */}
      <mesh position={[0, 0.16, -0.06]} scale={[1.02, 0.78, 1]} castShadow material={m.hair}>
        <sphereGeometry args={[0.44, 32, 24]} />
      </mesh>
      <mesh geometry={hairGeometry()} castShadow material={m.hair} />
      {/* brows */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.15, 0.16, 0.39]} rotation-z={Math.PI / 2 + s * 0.12} material={m.hair}>
          <capsuleGeometry args={[0.018, 0.11, 4, 8]} />
        </mesh>
      ))}
      {/* eyes with a catchlight; scaled on y to blink */}
      <group ref={blink} position={[0, 0.02, 0.37]}>
        {[-1, 1].map((s) => (
          <group key={s} position={[s * 0.15, 0, 0]}>
            <mesh material={m.eye} scale={[1, 1.15, 0.7]}>
              <sphereGeometry args={[0.048, 20, 16]} />
            </mesh>
            <mesh material={m.glint} position={[0.016, 0.02, 0.032]}>
              <sphereGeometry args={[0.011, 8, 6]} />
            </mesh>
          </group>
        ))}
      </group>
      <Glasses m={m} />
      {/* cheeks */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.24, -0.12, 0.35]} rotation-y={s * 0.55} material={m.blush}>
          <circleGeometry args={[0.065, 20]} />
        </mesh>
      ))}
      {/* nose */}
      <mesh position={[0, -0.07, 0.415]} scale={[1, 0.85, 0.9]} material={m.skin}>
        <sphereGeometry args={[0.05, 16, 12]} />
      </mesh>
      {/* smile */}
      <mesh position={[0, -0.19, 0.375]} rotation={[-0.25, 0, Math.PI]} material={m.lip}>
        <torusGeometry args={[0.068, 0.015, 10, 24, Math.PI]} />
      </mesh>
    </group>
  )
}

function Arm({ side, pivot, m }: { side: -1 | 1; pivot: RefObject<THREE.Group>; m: Mats }) {
  return (
    <group ref={pivot} position={[side * 0.43, 1.66, 0]}>
      {/* boxy short sleeve with a rolled hem */}
      <mesh position={[side * 0.06, -0.12, 0]} castShadow material={m.tee}>
        <cylinderGeometry args={[0.15, 0.175, 0.3, 24]} />
      </mesh>
      <mesh position={[side * 0.06, -0.27, 0]} rotation-x={Math.PI / 2} material={m.tee}>
        <torusGeometry args={[0.172, 0.02, 8, 24]} />
      </mesh>
      <mesh position={[side * 0.06, -0.48, 0]} castShadow material={m.skin}>
        <capsuleGeometry args={[0.072, 0.4, 8, 16]} />
      </mesh>
      {/* hand: palm plus thumb */}
      <group position={[side * 0.06, -0.79, 0.01]}>
        <mesh castShadow scale={[0.85, 1.05, 0.7]} material={m.skin}>
          <sphereGeometry args={[0.1, 20, 16]} />
        </mesh>
        <mesh position={[-side * 0.06, 0.02, 0.05]} rotation={[0.4, 0, side * 0.6]} material={m.skin}>
          <capsuleGeometry args={[0.028, 0.06, 4, 8]} />
        </mesh>
      </group>
      {side === 1 && (
        <group position={[0.06, -0.64, 0]}>
          <mesh material={m.watch}>
            <cylinderGeometry args={[0.084, 0.084, 0.06, 24]} />
          </mesh>
          <mesh position={[0.075, 0, 0]} rotation-z={Math.PI / 2} material={m.gold}>
            <cylinderGeometry args={[0.048, 0.048, 0.03, 24]} />
          </mesh>
          <mesh position={[0.091, 0, 0]} rotation-z={Math.PI / 2} material={m.lens}>
            <circleGeometry args={[0.04, 20]} />
          </mesh>
        </group>
      )}
    </group>
  )
}

function Sneaker({ s, m }: { s: number; m: Mats }) {
  return (
    <group position={[0, 0, 0.07]}>
      <RoundedBox args={[0.3, 0.17, 0.56]} radius={0.07} smoothness={4} position-y={0.1} castShadow material={m.shoe} />
      {/* toe cap */}
      <mesh position={[0, 0.08, 0.2]} scale={[1, 0.55, 0.9]} material={m.shoe}>
        <sphereGeometry args={[0.15, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <RoundedBox args={[0.32, 0.05, 0.6]} radius={0.02} smoothness={2} position-y={0.025} material={m.sole} />
      {/* side stripe and heel tab */}
      <mesh position={[s * 0.152, 0.1, -0.01]} rotation-y={s * (Math.PI / 2)} material={m.stripe}>
        <planeGeometry args={[0.34, 0.055]} />
      </mesh>
      <RoundedBox args={[0.14, 0.12, 0.03]} radius={0.012} smoothness={2} position={[0, 0.13, -0.28]} material={m.heel} />
      {/* laces */}
      {[0, 1, 2].map((k) => (
        <mesh key={k} position={[0, 0.19, 0.02 + k * 0.07]} rotation-z={Math.PI / 2} material={m.sole}>
          <capsuleGeometry args={[0.01, 0.12, 2, 6]} />
        </mesh>
      ))}
    </group>
  )
}

function Legs({ m }: { m: Mats }) {
  return (
    <group>
      {[-1, 1].map((s) => (
        <group key={s} position={[s * 0.19, 0, 0]}>
          {/* baggy straight-leg jeans with a stacked cuff */}
          <mesh position={[0, 0.62, 0]} castShadow material={m.denim}>
            <cylinderGeometry args={[0.17, 0.2, 0.8, 24]} />
          </mesh>
          <mesh position={[0, 0.23, 0]} rotation-x={Math.PI / 2} material={m.denimDark}>
            <torusGeometry args={[0.198, 0.03, 10, 24]} />
          </mesh>
          <Sneaker s={s} m={m} />
        </group>
      ))}
      <RoundedBox args={[0.62, 0.22, 0.38]} radius={0.08} smoothness={3} position={[0, 1.02, 0]} castShadow material={m.denim} />
    </group>
  )
}

type Props = ThreeElements['group'] & {
  pose?: MascotPose
  /** Seated in the cockpit: skip the legs. */
  seated?: boolean
  /** Turn the head (and a little of the body) toward the camera. */
  lookAtCamera?: boolean
}

export default function Mascot({ pose = 'stand', seated = false, lookAtCamera = true, ...rest }: Props) {
  const m = useMaterials()
  const root = useRef<THREE.Group>(null)
  // seated in the cockpit he is hidden by the car's own shadow: skip the shadow pass for every part
  useLayoutEffect(() => {
    if (!seated) return
    root.current?.traverse((o) => {
      o.castShadow = false
    })
  }, [seated])
  const body = useRef<THREE.Group>(null)
  const head = useRef<THREE.Group>(null)
  const eyes = useRef<THREE.Group>(null)
  const armR = useRef<THREE.Group>(null) // his right = -x
  const armL = useRef<THREE.Group>(null) // his left = +x (watch)
  const badge = useMemo(() => signTexture('m', '#1f5b58', '#c9f1e8', 128, 128, 100), [])
  const tmp = useMemo(() => new THREE.Vector3(), [])
  const seed = useMemo(() => Math.random() * 10, [])

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime + seed
    const k = Math.min(1, dt * 8)
    const b = body.current
    if (b) {
      const hop = pose === 'cheer' ? Math.abs(Math.sin(t * 5)) * 0.12 : Math.sin(t * 2) * 0.025
      b.position.y = seated ? 0 : hop
      // a little weight shift while standing
      b.rotation.z = seated ? 0 : Math.sin(t * 1.1) * 0.015
    }
    let rz: number
    let rx = 0
    let lz: number
    let lx = 0
    if (pose === 'wave') {
      rz = -2.6 + Math.sin(t * 9) * 0.28
      lz = 0.1
    } else if (pose === 'cheer') {
      rz = -2.7 + Math.sin(t * 5) * 0.2
      lz = 2.7 - Math.sin(t * 5) * 0.2
    } else if (pose === 'drive') {
      rx = -1.25 + Math.sin(t * 3) * 0.04
      lx = -1.25 - Math.sin(t * 3) * 0.04
      rz = 0.25
      lz = -0.25
    } else {
      rz = -0.1 - Math.sin(t * 2) * 0.03
      lz = 0.1 + Math.sin(t * 2) * 0.03
    }
    if (armR.current) {
      armR.current.rotation.z += (rz - armR.current.rotation.z) * k
      armR.current.rotation.x += (rx - armR.current.rotation.x) * k
    }
    if (armL.current) {
      armL.current.rotation.z += (lz - armL.current.rotation.z) * k
      armL.current.rotation.x += (lx - armL.current.rotation.x) * k
    }
    // blink every ~3.5s, eased rather than snapping
    if (eyes.current) {
      const phase = t % 3.5
      const close = phase < 0.16 ? Math.sin((phase / 0.16) * Math.PI) : 0
      eyes.current.scale.y = 1 - close * 0.88
    }
    const h = head.current
    if (h && h.parent) {
      let yaw = Math.sin(t * 0.7) * 0.15
      let pitch = 0
      if (lookAtCamera) {
        h.parent.worldToLocal(tmp.copy(state.camera.position))
        tmp.sub(h.position)
        yaw = THREE.MathUtils.clamp(Math.atan2(tmp.x, tmp.z), -0.9, 0.9)
        pitch = THREE.MathUtils.clamp(-Math.atan2(tmp.y, Math.hypot(tmp.x, tmp.z)), -0.35, 0.35)
      }
      h.rotation.y += (yaw - h.rotation.y) * k * 0.6
      h.rotation.x += (pitch - h.rotation.x) * k * 0.6
      h.rotation.z = Math.sin(t * 0.9) * 0.04
    }
  })

  return (
    <group ref={root} {...rest}>
      <group ref={body}>
        {!seated && <Legs m={m} />}
        {/* oversized black tee, soft-cornered */}
        <RoundedBox args={[0.82, 0.76, 0.46]} radius={0.16} smoothness={5} position={[0, 1.4, 0]} castShadow material={m.tee} />
        <mesh position={[0, 1.765, 0]} material={m.tee}>
          <cylinderGeometry args={[0.32, 0.4, 0.08, 32]} />
        </mesh>
        {/* ribbed collar */}
        <mesh position={[0, 1.8, 0]} rotation-x={Math.PI / 2} material={m.tee}>
          <torusGeometry args={[0.12, 0.022, 10, 28]} />
        </mesh>
        {/* Mesa pin on the left chest */}
        <group position={[0.18, 1.56, 0.233]}>
          <mesh material={m.gold} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.072, 0.072, 0.012, 28]} />
          </mesh>
          <mesh position-z={0.007}>
            <circleGeometry args={[0.064, 28]} />
            <meshStandardMaterial map={badge} roughness={0.3} emissive="#ffffff" emissiveMap={badge} emissiveIntensity={0.2} />
          </mesh>
        </group>
        <mesh position={[0, 1.86, 0]} material={m.skin}>
          <cylinderGeometry args={[0.1, 0.11, 0.16, 20]} />
        </mesh>
        <Arm side={-1} pivot={armR} m={m} />
        <Arm side={1} pivot={armL} m={m} />
        <group ref={head} position={[0, 2.26, 0]}>
          <Head blink={eyes} m={m} />
        </group>
      </group>
    </group>
  )
}
