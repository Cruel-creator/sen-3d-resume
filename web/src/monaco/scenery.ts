// Set dressing that makes the streets read like a game set rather than a block model: Mediterranean trees
// over the bare hillsides, street lamps along the circuit (they come on as the evening sun sets), and
// parapets and plant rooms on the flat roofs. Plain geometry and instance matrices, built once.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { TRACK_W, sideOf, type Building, type Monaco } from './data'
import { BELLE, landmarkAt } from './geometry'
import { occupancy } from './dressing'

const paint = (g: THREE.BufferGeometry, hex: string) => {
  const c = new THREE.Color(hex)
  const n = g.getAttribute('position').count
  const col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}
const merged = (parts: THREE.BufferGeometry[]) => {
  const g = mergeGeometries(
    parts.map((p) => {
      const q = p.index ? p.toNonIndexed() : p
      for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'color') q.deleteAttribute(k)
      return q
    }),
    false,
  )!
  g.computeVertexNormals()
  return g
}

// ---------------------------------------------------------------- trees
/** Umbrella pine, cypress and a round holm oak / bush: faceted low-poly (about 50 triangles each, so
 *  thousands stay cheap on integrated GPUs), coloured per vertex. */
export function treeGeometries() {
  const pineTrunk = new THREE.CylinderGeometry(0.16, 0.3, 6, 5).translate(0, 3, 0)
  const pineTop = new THREE.IcosahedronGeometry(3.4, 0).scale(1, 0.38, 1).translate(0, 6.6, 0)
  const pineTop2 = new THREE.IcosahedronGeometry(2.2, 0).scale(1, 0.42, 1).translate(1.2, 6.1, 0.6)
  const pine = merged([paint(pineTrunk, '#6e5640'), paint(pineTop, '#6a8c45'), paint(pineTop2, '#7a9c4e')])

  const cypTrunk = new THREE.CylinderGeometry(0.12, 0.18, 1.4, 5).translate(0, 0.7, 0)
  const cypTop = new THREE.IcosahedronGeometry(1, 0).scale(1.05, 4.2, 1.05).translate(0, 5, 0)
  const cypress = merged([paint(cypTrunk, '#5c4a38'), paint(cypTop, '#56783d')])

  const bushTop = new THREE.IcosahedronGeometry(2.1, 0).scale(1, 0.8, 1).translate(0, 1.9, 0)
  const bushTop2 = new THREE.IcosahedronGeometry(1.4, 0).translate(1.3, 1.5, -0.4)
  const bush = merged([paint(bushTop, '#7d9849'), paint(bushTop2, '#8aa556')])
  return { pine, cypress, bush }
}

/** Grid of cells (4 m) covered by city streets, so trees keep off the roads. */
function roadMask(m: Monaco) {
  const S = 4
  const { minX, minZ, maxX, maxZ } = m.bounds
  const w = Math.ceil((maxX - minX) / S), h = Math.ceil((maxZ - minZ) / S)
  const g = new Uint8Array(w * h)
  const mark = (x: number, z: number, r: number) => {
    for (let j = Math.floor((z - r - minZ) / S); j <= Math.floor((z + r - minZ) / S); j++)
      for (let i = Math.floor((x - r - minX) / S); i <= Math.floor((x + r - minX) / S); i++)
        if (i >= 0 && j >= 0 && i < w && j < h) g[j * w + i] = 1
  }
  for (const r of m.roads) {
    for (let k = 0; k + 3 < r.p.length; k += 2) {
      const ax = r.p[k], az = r.p[k + 1], bx = r.p[k + 2], bz = r.p[k + 3]
      const L = Math.hypot(bx - ax, bz - az)
      for (let d = 0; d <= L; d += 3) mark(ax + ((bx - ax) * d) / L, az + ((bz - az) * d) / L, r.w / 2 + 1.5)
    }
  }
  return (x: number, z: number) => {
    const i = Math.floor((x - minX) / S), j = Math.floor((z - minZ) / S)
    return i >= 0 && j >= 0 && i < w && j < h && g[j * w + i] === 1
  }
}

export function treeMatrices(m: Monaco, buildings: Building[], max: number) {
  const built = occupancy(m, buildings)
  const road = roadMask(m)
  let seed = 11
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const { minX, minZ, maxX, maxZ } = m.bounds
  const out = { pine: [] as THREE.Matrix4[], cypress: [] as THREE.Matrix4[], bush: [] as THREE.Matrix4[] }
  const colours = { pine: [] as THREE.Color[], cypress: [] as THREE.Color[], bush: [] as THREE.Color[] }
  const STEP = 7
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const cands: [number, number, number][] = []
  for (let z = minZ + 20; z < maxZ - 20; z += STEP)
    for (let x = minX + 20; x < maxX - 20; x += STEP) {
      const px = x + (rnd() - 0.5) * STEP * 0.9, pz = z + (rnd() - 0.5) * STEP * 0.9
      if (m.isSea(px, pz) || built(px, pz) || road(px, pz)) continue
      const y = m.heightAt(px, pz)
      if (y < 2) continue
      if (m.track.nearest(px, pz, 10) >= 0) continue
      const slope = Math.hypot(m.heightAt(px + 3, pz) - y, m.heightAt(px, pz + 3) - y) / 3
      // the hillsides get the most; flat ground only a scatter (parks, gardens)
      const keep = slope > 0.22 ? 0.85 : slope > 0.1 ? 0.35 : 0.06
      if (rnd() > keep) continue
      cands.push([px, y, pz])
    }
  // thin evenly if over budget
  const every = Math.max(1, cands.length / max)
  const tint = new THREE.Color()
  for (let k = 0; k < cands.length; k += every) {
    const [x, y, z] = cands[Math.floor(k)]
    const r = rnd()
    const kind = r < 0.42 ? 'pine' : r < 0.62 ? 'cypress' : 'bush'
    const s = kind === 'pine' ? 0.8 + rnd() * 0.6 : kind === 'cypress' ? 0.75 + rnd() * 0.5 : 0.7 + rnd() * 0.7
    q.setFromAxisAngle(up, rnd() * Math.PI * 2)
    out[kind].push(new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.3, z), q, new THREE.Vector3(s, s * (0.9 + rnd() * 0.25), s)))
    // a little colour drift so a hillside is not one flat green
    tint.setHSL(0.22 + (rnd() - 0.5) * 0.06, 0.25 + rnd() * 0.2, 0.42 + rnd() * 0.18)
    colours[kind].push(new THREE.Color(1, 1, 1).lerp(tint.clone().multiplyScalar(2.1), 0.35))
  }
  return { matrices: out, colours }
}

// ---------------------------------------------------------------- street lamps
/** Pole, swan-neck arm and lamp housing (the glowing lens is a separate mesh, see lampLens). */
export function lampGeometry() {
  const pole = new THREE.CylinderGeometry(0.07, 0.12, 8, 6).translate(0, 4, 0)
  const base = new THREE.CylinderGeometry(0.22, 0.26, 0.9, 6).translate(0, 0.45, 0)
  const arm = new THREE.CylinderGeometry(0.05, 0.05, 1.9, 5).rotateZ(Math.PI / 2).translate(-0.9, 7.85, 0)
  const housing = new THREE.BoxGeometry(0.75, 0.2, 0.36).translate(-1.75, 7.8, 0)
  return merged([paint(pole, '#2f3337'), paint(base, '#2a2d31'), paint(arm, '#2f3337'), paint(housing, '#24272b')])
}
export const lampLens = () => new THREE.BoxGeometry(0.62, 0.06, 0.28).translate(-1.75, 7.68, 0)
/** Warm pool of light on the road under each lamp (additive, faded in with the dusk). */
export const lampPool = () => new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2)
/** Soft round falloff for the light pools (white; the material tints it warm). */
export function poolTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grd.addColorStop(0, 'rgba(255,255,255,1)')
  grd.addColorStop(0.35, 'rgba(255,255,255,0.55)')
  grd.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 64, 64)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export function lampMatrices(m: Monaco) {
  const { pts, tans } = m.track
  const n = pts.length
  const lamps: THREE.Matrix4[] = []
  const pools: THREE.Matrix4[] = []
  const side = new THREE.Vector3()
  const q = new THREE.Quaternion()
  const off = TRACK_W / 2 + 2.4
  let k = 0
  for (let i = 0; i < n; i += 11) {
    if (m.track.inTunnel(i) || m.track.inTunnel((i + 6) % n) || m.track.inTunnel((i + n - 6) % n)) continue
    const s = k++ % 2 ? 1 : -1
    sideOf(tans[i], side)
    const p = pts[i]
    const x = p.x + side.x * off * s, z = p.z + side.z * off * s
    // the arm (local -x) reaches out over the road
    const toRoad = new THREE.Vector3(-side.x * s, 0, -side.z * s)
    q.setFromUnitVectors(new THREE.Vector3(-1, 0, 0), toRoad)
    lamps.push(new THREE.Matrix4().compose(new THREE.Vector3(x, p.y, z), q, new THREE.Vector3(1, 1, 1)))
    const hx = x + toRoad.x * 1.75, hz = z + toRoad.z * 1.75
    pools.push(new THREE.Matrix4().makeTranslation(hx + toRoad.x * 1.2, p.y + 0.09, hz + toRoad.z * 1.2))
  }
  return { lamps, pools }
}

// ---------------------------------------------------------------- rooftops
/** Parapets round the flat roofs and a plant room or two on the bigger ones: flat slabs become roofs. */
export function rooftopGeometry(buildings: Building[]) {
  const pos: number[] = []
  const col: number[] = []
  let seed = 5
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const c = new THREE.Color()
  const quad = (a: number[], b: number[], cc: number[], d: number[]) => {
    pos.push(...a, ...b, ...cc, ...a, ...cc, ...d)
    for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b)
  }
  const box = (x: number, z: number, y: number, w: number, d: number, h: number, ang: number) => {
    const ca = Math.cos(ang), sa = Math.sin(ang)
    const P = (u: number, v: number, yy: number) => [x + u * ca - v * sa, yy, z + u * sa + v * ca]
    const hw = w / 2, hd = d / 2
    const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]
    for (let i = 0; i < 4; i++) {
      const [u0, v0] = corners[i], [u1, v1] = corners[(i + 1) % 4]
      quad(P(u0, v0, y), P(u1, v1, y), P(u1, v1, y + h), P(u0, v0, y + h))
    }
    quad(P(-hw, -hd, y + h), P(-hw, hd, y + h), P(hw, hd, y + h), P(hw, -hd, y + h))
  }
  for (const b of buildings) {
    if (b.p.length < 6 || landmarkAt(b.p)) continue
    let cx = 0, cz = 0
    const N = b.p.length / 2
    for (let k = 0; k < b.p.length; k += 2) {
      cx += b.p[k]
      cz += b.p[k + 1]
    }
    cx /= N
    cz /= N
    // Belle Époque blocks wear mansards (geometry.ts); low terracotta roofs stay plain
    if (b.h < 30 && Math.hypot(cx - BELLE.x, cz - BELLE.z) < BELLE.r) continue
    // low-rise blocks keep pitched terracotta (geometry.ts); flat roofs from 18 m up get the kit
    if (b.h < 18) continue
    const y = b.b + b.h
    // parapet: a 0.9 m upstand round the edge (drawn double-sided)
    c.set(b.k % 2 ? '#d9d0bf' : '#cfc6b4')
    for (let k = 0; k < N; k++) {
      const ax = b.p[k * 2], az = b.p[k * 2 + 1]
      const bx = b.p[((k + 1) % N) * 2], bz = b.p[((k + 1) % N) * 2 + 1]
      quad([ax, y, az], [bx, y, bz], [bx, y + 0.9, bz], [ax, y + 0.9, az])
    }
    // plant rooms / lift overruns near the middle of bigger roofs
    let area = 0
    for (let k = 0; k < N; k++) {
      const ax = b.p[k * 2], az = b.p[k * 2 + 1], bx = b.p[((k + 1) % N) * 2], bz = b.p[((k + 1) % N) * 2 + 1]
      area += ax * bz - bx * az
    }
    area = Math.abs(area) / 2
    if (area < 180) continue
    const ex = b.p[2] - b.p[0], ez = b.p[3] - b.p[1]
    const ang = Math.atan2(ez, ex)
    const units = area > 900 ? 3 : area > 400 ? 2 : 1
    const span = Math.sqrt(area) * 0.25
    for (let u = 0; u < units; u++) {
      c.set(['#c9c4ba', '#b9b4aa', '#d4cfc5'][u % 3])
      const w = 3 + rnd() * 4, d = 3 + rnd() * 3, h = 2.2 + rnd() * 1.6
      box(cx + (rnd() - 0.5) * span, cz + (rnd() - 0.5) * span, y, w, d, h, ang)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.computeVertexNormals()
  return g
}
