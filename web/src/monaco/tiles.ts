// Splits one big merged mesh (the whole city's walls, say) into square tiles that share its vertex
// buffers. Each tile gets its own index and bounding volume, so three.js frustum culling can skip
// the tiles behind the camera, and the shadow camera only draws the tiles inside its box.
import * as THREE from 'three'

export function splitIntoTiles(geo: THREE.BufferGeometry, cell: number): THREE.BufferGeometry[] {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  const index = geo.getIndex()
  const triCount = index ? index.count / 3 : pos.count / 3
  const vert = (t: number, k: number) => (index ? index.getX(t * 3 + k) : t * 3 + k)

  const buckets = new Map<string, number[]>()
  for (let t = 0; t < triCount; t++) {
    const a = vert(t, 0)
    const b = vert(t, 1)
    const c = vert(t, 2)
    const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3
    const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3
    const key = `${Math.floor(cx / cell)},${Math.floor(cz / cell)}`
    let list = buckets.get(key)
    if (!list) buckets.set(key, (list = []))
    list.push(a, b, c)
  }

  const tiles: THREE.BufferGeometry[] = []
  const v = new THREE.Vector3()
  for (const list of buckets.values()) {
    const tile = new THREE.BufferGeometry()
    for (const [name, attr] of Object.entries(geo.attributes)) tile.setAttribute(name, attr)
    const max = list.reduce((m, i) => (i > m ? i : m), 0)
    tile.setIndex(max > 65535 ? new THREE.Uint32BufferAttribute(list, 1) : new THREE.Uint16BufferAttribute(list, 1))
    // bounds from this tile's own vertices (the shared buffer spans the whole city)
    const box = new THREE.Box3()
    for (const i of list) box.expandByPoint(v.fromBufferAttribute(pos, i))
    tile.boundingBox = box
    tile.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
    tiles.push(tile)
  }
  return tiles
}

/** Multiplies baked AO bytes into a geometry's vertex colours (adding white colours first if needed). */
export function applyAo(geo: THREE.BufferGeometry, bytes: Uint8Array, offset: number, count: number, floor: number): boolean {
  if (geo.getAttribute('position').count !== count) return false
  let col = geo.getAttribute('color') as THREE.BufferAttribute | undefined
  if (!col) {
    col = new THREE.Float32BufferAttribute(new Float32Array(count * 3).fill(1), 3)
    geo.setAttribute('color', col)
  }
  for (let i = 0; i < count; i++) {
    const k = floor + (1 - floor) * (bytes[offset + i] / 255)
    col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k)
  }
  col.needsUpdate = true
  return true
}
