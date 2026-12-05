// Sparks where the car meets the Armco: a burst on impact and a steady spray while it grinds along the rail.
// One small additive point cloud, simulated on the CPU (a few dozen particles, so it costs next to nothing).
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { tele } from './Drive'

const N = 96
const LIFE = 0.55 // seconds

export default function Sparks() {
  const pts = useRef<THREE.Points>(null)
  const sim = useMemo(
    () => ({
      pos: new Float32Array(N * 3),
      vel: new Float32Array(N * 3),
      age: new Float32Array(N).fill(LIFE),
      col: new Float32Array(N * 3),
      next: 0,
      carry: 0,
    }),
    [],
  )
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(sim.pos, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('color', new THREE.BufferAttribute(sim.col, 3).setUsage(THREE.DynamicDrawUsage))
    return g
  }, [sim])

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 1 / 30)
    const fx = Math.sin(tele.heading)
    const fz = Math.cos(tele.heading)
    const v = tele.kmh / 3.6
    // left of the car is (fz, -fx); tele.wall says which side the rail is on
    const sx = fz * tele.wall
    const sz = -fx * tele.wall
    const spawn = (k: number) => {
      for (let j = 0; j < k; j++) {
        const i = sim.next
        sim.next = (sim.next + 1) % N
        const along = -2.2 + Math.random() * 3.6
        sim.pos[i * 3] = tele.x + sx * 0.95 + fx * along
        sim.pos[i * 3 + 1] = tele.y + 0.15 + Math.random() * 0.35
        sim.pos[i * 3 + 2] = tele.z + sz * 0.95 + fz * along
        // thrown backwards off the rail, outwards and up
        const back = v * (0.25 + Math.random() * 0.35)
        const out = 1 + Math.random() * 3
        sim.vel[i * 3] = -fx * back + sx * out + (Math.random() - 0.5) * 2
        sim.vel[i * 3 + 1] = 1.5 + Math.random() * 3.5
        sim.vel[i * 3 + 2] = -fz * back + sz * out + (Math.random() - 0.5) * 2
        sim.age[i] = Math.random() * 0.15
      }
    }
    if (tele.hit > 0) spawn(Math.round(18 + 30 * tele.hit))
    if (tele.scrape > 0.1) {
      sim.carry += dt * 200 * tele.scrape
      const k = Math.floor(sim.carry)
      sim.carry -= k
      spawn(k)
    }
    let live = 0
    for (let i = 0; i < N; i++) {
      const a = (sim.age[i] += dt)
      const o = i * 3
      if (a >= LIFE) {
        sim.pos[o + 1] = -1e4 // parked out of sight
        continue
      }
      live++
      sim.vel[o + 1] -= 14 * dt
      sim.pos[o] += sim.vel[o] * dt
      sim.pos[o + 1] += sim.vel[o + 1] * dt
      sim.pos[o + 2] += sim.vel[o + 2] * dt
      // white-hot, cooling through yellow to a dull orange
      const h = 1 - a / LIFE
      sim.col[o] = 2.4 * h + 0.3
      sim.col[o + 1] = 1.6 * h * h + 0.08
      sim.col[o + 2] = 0.6 * h * h * h
    }
    if (pts.current) pts.current.visible = live > 0
    geo.attributes.position.needsUpdate = true
    geo.attributes.color.needsUpdate = true
  })

  return (
    <points ref={pts} geometry={geo} frustumCulled={false} visible={false}>
      <pointsMaterial
        size={0.16}
        vertexColors
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
      />
    </points>
  )
}
