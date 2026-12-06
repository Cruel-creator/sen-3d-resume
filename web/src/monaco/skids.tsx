// Rubber and smoke. Locking the brakes at speed lays two black stripes from the front tyres and puffs grey
// smoke; leaning hard on the rear tyres through a bend leaves fainter arcs. The marks stay on the road for
// the rest of the visit (a ring buffer of a few thousand short quads in one mesh), and the smoke is a small
// cloud of soft sprites simulated on the CPU, so both cost next to nothing.
import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { tele } from './Drive'

const SEGS = 2400 // quads in the ring
const STEP = 0.45 // metres between mark points
const WIDTH = 0.42 // one tyre's footprint, a little wider than the tread so the mark reads from the chase cam
// wheel positions in the car's frame (x right, z forward), F1Car is built in real metres
const WHEELS = [
  { x: -0.78, z: 1.75, front: true },
  { x: 0.78, z: 1.75, front: true },
  { x: -0.8, z: -1.85, front: false },
  { x: 0.8, z: -1.85, front: false },
]
const PUFFS = 140

const SMOKE_V = `
attribute float aSize;
attribute float aAlpha;
uniform float uScale;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale / max(0.5, -mv.z);
  vA = aAlpha;
}`
const SMOKE_F = `
uniform vec3 uTint;
varying float vA;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  float a = vA * smoothstep(1.0, 0.15, d);
  if (a < 0.004) discard;
  gl_FragColor = vec4(uTint, a);
}`

export default function Skids() {
  const size = useThree((st) => st.size)
  const dpr = useThree((st) => st.viewport.dpr)
  const marks = useMemo(() => {
    const geo = new THREE.BufferGeometry()
    const pos = new Float32Array(SEGS * 6 * 3)
    const col = new Float32Array(SEGS * 6 * 4)
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage))
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage))
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -9,
      polygonOffsetUnits: -9,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.frustumCulled = false
    mesh.renderOrder = 1
    return { mesh, geo, pos, col, next: 0, last: WHEELS.map(() => null as THREE.Vector3 | null) }
  }, [])
  const smoke = useMemo(() => {
    const geo = new THREE.BufferGeometry()
    const pos = new Float32Array(PUFFS * 3)
    const sizeA = new Float32Array(PUFFS)
    const alpha = new Float32Array(PUFFS)
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage))
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizeA, 1).setUsage(THREE.DynamicDrawUsage))
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage))
    const mat = new THREE.ShaderMaterial({
      vertexShader: SMOKE_V,
      fragmentShader: SMOKE_F,
      uniforms: { uScale: { value: 400 }, uTint: { value: new THREE.Color('#c9c3bd') } },
      transparent: true,
      depthWrite: false,
    })
    const points = new THREE.Points(geo, mat)
    points.frustumCulled = false
    points.renderOrder = 3
    const vel = new Float32Array(PUFFS * 3)
    const life = new Float32Array(PUFFS) // seconds left, 0 = free
    return { points, geo, mat, pos, sizeA, alpha, vel, life, next: 0, carry: 0 }
  }, [])
  useEffect(
    () => () => {
      marks.geo.dispose()
      ;(marks.mesh.material as THREE.Material).dispose()
      smoke.geo.dispose()
      smoke.mat.dispose()
    },
    [marks, smoke],
  )

  const tmp = useMemo(() => ({ p: new THREE.Vector3(), d: new THREE.Vector3(), prevX: 0, prevZ: 0 }), [])
  useFrame((st, rawDt) => {
    const dt = Math.min(rawDt, 1 / 30)
    const h = tele.heading
    const fx = Math.sin(h), fz = Math.cos(h) // forward
    const rx = Math.cos(h), rz = -Math.sin(h) // right
    // the asphalt surface sits a few centimetres above the centre line's height
    const y = tele.y + 0.12
    const speed = tele.kmh / 3.6
    // how hard each axle is marking the road
    const front = tele.lock
    const rear = speed > 8 ? THREE.MathUtils.smoothstep(tele.slip, 0.68, 0.95) : 0
    let wrote = false
    WHEELS.forEach((w, k) => {
      const amt = w.front ? front : rear
      const wx = tele.x + rx * w.x + fx * w.z
      const wz = tele.z + rz * w.x + fz * w.z
      if (amt < 0.05) {
        marks.last[k] = null
        return
      }
      const last = marks.last[k]
      if (!last) {
        marks.last[k] = new THREE.Vector3(wx, y, wz)
        return
      }
      tmp.d.set(wx - last.x, 0, wz - last.z)
      const len = tmp.d.length()
      if (len < STEP) return
      if (len > 6) {
        // a reset or a teleport: start a new stripe
        last.set(wx, y, wz)
        return
      }
      tmp.d.divideScalar(len)
      const sx = -tmp.d.z * WIDTH * 0.5, sz = tmp.d.x * WIDTH * 0.5
      const i = marks.next
      marks.next = (marks.next + 1) % SEGS
      const P = [
        [last.x - sx, last.y, last.z - sz],
        [last.x + sx, last.y, last.z + sz],
        [wx + sx, y, wz + sz],
        [wx - sx, y, wz - sz],
      ]
      const a = (w.front ? 0.9 : 0.6) * amt
      ;[0, 2, 1, 0, 3, 2].forEach((c, j) => {
        marks.pos.set(P[c], (i * 6 + j) * 3)
        marks.col.set([0.012, 0.011, 0.01, a], (i * 6 + j) * 4)
      })
      last.set(wx, y, wz)
      wrote = true
    })
    if (wrote) {
      ;(marks.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
      ;(marks.geo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true
    }

    // smoke: puffs from the locked fronts or the sliding rears, drifting up and back and spreading out
    const rate = 70 * front + 45 * Math.max(0, rear - 0.35)
    smoke.carry += rate * dt
    while (smoke.carry >= 1) {
      smoke.carry -= 1
      const w = WHEELS[front > 0.05 ? Math.floor(Math.random() * 2) : 2 + Math.floor(Math.random() * 2)]
      const k = smoke.next
      smoke.next = (smoke.next + 1) % PUFFS
      smoke.pos[k * 3] = tele.x + rx * w.x + fx * w.z
      smoke.pos[k * 3 + 1] = tele.y + 0.3
      smoke.pos[k * 3 + 2] = tele.z + rz * w.x + fz * w.z
      // the smoke is left behind the car: it keeps a fifth of the car's speed, plus some puff
      smoke.vel[k * 3] = fx * speed * 0.2 + (Math.random() - 0.5) * 1.2
      smoke.vel[k * 3 + 1] = 0.5 + Math.random() * 0.6
      smoke.vel[k * 3 + 2] = fz * speed * 0.2 + (Math.random() - 0.5) * 1.2
      smoke.life[k] = 2.4
    }
    for (let k = 0; k < PUFFS; k++) {
      if (smoke.life[k] <= 0) {
        smoke.alpha[k] = 0
        continue
      }
      smoke.life[k] -= dt
      const age = 2.4 - smoke.life[k]
      const drag = Math.exp(-dt * 1.8)
      smoke.vel[k * 3] *= drag
      smoke.vel[k * 3 + 2] *= drag
      smoke.pos[k * 3] += smoke.vel[k * 3] * dt
      smoke.pos[k * 3 + 1] += smoke.vel[k * 3 + 1] * dt
      smoke.pos[k * 3 + 2] += smoke.vel[k * 3 + 2] * dt
      smoke.sizeA[k] = 1 + age * 1.8
      smoke.alpha[k] = 0.32 * Math.min(1, age * 6) * Math.max(0, smoke.life[k] / 2.4)
    }
    ;(smoke.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
    ;(smoke.geo.getAttribute('aSize') as THREE.BufferAttribute).needsUpdate = true
    ;(smoke.geo.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true
    const cam = st.camera as THREE.PerspectiveCamera
    smoke.mat.uniforms.uScale.value = size.height * dpr * 0.5 * cam.projectionMatrix.elements[5]
  })

  return (
    <>
      <primitive object={marks.mesh} />
      <primitive object={smoke.points} />
    </>
  )
}
