// Draw distance for the Monaco world. Small trackside detail (kerbs, rails, fences, the crowd, lamps,
// palms) is invisible a few hundred metres away but still cost vertices and draw calls, so meshes tagged
// with `userData.far` (metres) are hidden once the camera is further than that from their bounds.
// Instanced sets are cut into map squares first (bucket), so frustum culling and draw distance can skip
// the squares that are behind the camera or far away instead of drawing every instance every frame.
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { quality } from './quality'

/** Groups items into square cells of `cell` metres by their ground position. */
export function bucket<T>(items: T[], pos: (t: T) => [number, number], cell: number): T[][] {
  const map = new Map<string, T[]>()
  for (const it of items) {
    const [x, z] = pos(it)
    const key = `${Math.floor(x / cell)},${Math.floor(z / cell)}`
    let list = map.get(key)
    if (!list) map.set(key, (list = []))
    list.push(it)
  }
  return [...map.values()]
}

/** Ground position of an instance matrix. */
export const matrixXZ = (m: THREE.Matrix4): [number, number] => [m.elements[12], m.elements[14]]

/** Square size for instanced sets: big enough to keep draw calls low, small enough to cull well. */
export const CELL = 160

const sphere = new THREE.Sphere()

/**
 * Hides tagged meshes beyond their draw distance. Checks every few frames (the camera moves a few metres
 * between checks, far less than any distance used) and re-collects the tagged meshes now and then, so
 * meshes that mount late are picked up.
 */
export function DrawDistance() {
  const st = useRef({ n: 0, list: [] as THREE.Mesh[] })
  // phones and integrated GPUs pull the horizon in a little
  const scale = quality().tier === 'high' ? 1 : 0.8
  useFrame(({ camera, scene }) => {
    const s = st.current
    s.n++
    if (s.n % 120 === 1) {
      s.list = []
      scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && o.userData.far) s.list.push(o as THREE.Mesh)
      })
    }
    if (s.n % 5) return
    const cam = camera.position
    for (const mesh of s.list) {
      const im = mesh as unknown as THREE.InstancedMesh
      const b = im.isInstancedMesh ? im.boundingSphere : mesh.geometry.boundingSphere
      if (!b) continue
      sphere.copy(b).applyMatrix4(mesh.matrixWorld)
      mesh.visible = cam.distanceTo(sphere.center) - sphere.radius < mesh.userData.far * scale
    }
  })
  return null
}
