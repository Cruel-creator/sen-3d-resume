// Geometry builders for the Monaco scene. Everything is merged into a handful of meshes.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { TRACK_W, sideOf, type Monaco } from './data'
import { quality } from './quality'

const tmpC = new THREE.Color()

// Riviera palette: cream, ochre, salmon, pale yellow, white stucco, sand
const FACADES = ['#efe2c6', '#e7cf9f', '#f1e4d3', '#e6c1a0', '#d8b07f', '#f5f0e6', '#ead8b4', '#d9c3a2']
// sampled from street photos along the circuit (Boulevard Albert 1er, Avenue d'Ostende, Sainte Dévote)
const TRACKSIDE = ['#e9b28c', '#f0cd8c', '#e7a98c', '#f3e2c2', '#efc4a2', '#e6cf98', '#f6eee0', '#dca277', '#f2d6b8', '#e8bc9a']
const TERRACOTTA = ['#b4633f', '#a85a3c', '#bf6e47', '#9c5136', '#b8704e']
const tmpHsl = { h: 0, s: 0, l: 0 }
/** OSM colour tags can be loud ("yellow", "lime"): keep them in a sun-faded Riviera range. */
function tame(c: THREE.Color, maxS: number, minL: number, maxL: number) {
  c.getHSL(tmpHsl)
  return c.setHSL(tmpHsl.h, Math.min(tmpHsl.s, maxS), THREE.MathUtils.clamp(tmpHsl.l, minL, maxL))
}

const pairs = (flat: number[]) => {
  const out: [number, number][] = []
  for (let k = 0; k < flat.length; k += 2) out.push([flat[k], flat[k + 1]])
  return out
}
const signedArea = (poly: [number, number][]) => {
  let a = 0
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j][0] - poly[i][0]) * (poly[j][1] + poly[i][1])
  return a / 2
}

// ---------------------------------------------------------------- terrain
export function terrainGeometry(m: Monaco) {
  const { nx, nz, step, heights, seaMask, tunnelMask, bounds } = m
  const pos = new Float32Array(nx * nz * 3)
  const col = new Float32Array(nx * nz * 3)
  const pave = new THREE.Color('#beb6a6')
  // steep ground is Mediterranean scrub (olive, with trees from scenery.ts), not bare rock
  const rock = new THREE.Color('#7d7f55')
  const bed = new THREE.Color('#2c6170')
  // low ground by the water is quay paving, not beach
  const sand = new THREE.Color('#b1a895')
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i
      const h = heights[k]
      pos[k * 3] = bounds.minX + i * step
      pos[k * 3 + 1] = h
      pos[k * 3 + 2] = bounds.minZ + j * step
      if (seaMask[k]) tmpC.copy(bed).multiplyScalar(0.8 + Math.max(-0.4, h / 30))
      else {
        const hx = heights[Math.min(nx - 1, i + 1) + j * nx] - h
        const hz = heights[i + Math.min(nz - 1, j + 1) * nx] - h
        const slope = Math.min(1, Math.hypot(hx, hz) / step / 0.9)
        tmpC.copy(h < 1.2 ? sand : pave).lerp(rock, slope * 0.8)
        tmpC.multiplyScalar(0.92 + rnd() * 0.1)
      }
      col[k * 3] = tmpC.r
      col[k * 3 + 1] = tmpC.g
      col[k * 3 + 2] = tmpC.b
    }
  }
  const idx: number[] = []
  // under the opaque sea (weak GPUs) the deep seabed is never seen: a fifth of the terrain's triangles
  const hideBed = !quality().fancySea
  const deep = (k: number) => seaMask[k] && heights[k] < -3
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i
      if (hideBed && deep(a) && deep(a + 1) && deep(a + nx) && deep(a + nx + 1)) continue
      // skip the ramps that would drop from the tunnel roof across a portal (data.ts tunnelMask)
      const ramp = (...v: number[]) => v.some((k) => tunnelMask[k] === 2) && v.some((k) => tunnelMask[k] === 1)
      if (!ramp(a, a + nx, a + 1)) idx.push(a, a + nx, a + 1)
      if (!ramp(a + 1, a + nx, a + nx + 1)) idx.push(a + 1, a + nx, a + nx + 1)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

// ---------------------------------------------------------------- buildings
/**
 * Hand-built landmarks (landmarks.tsx) replace these OSM footprints, found by footprint centroid. The
 * generic block is kept in the mesh but sunk out of sight, so vertex counts (and the baked AO that is
 * matched to them) stay the same.
 */
export const LANDMARK_SITES = {
  hotelDeParis: { x: 483, z: -431 },
  casino: { x: 586, z: -467 },
  fairmont: { x: 691, z: -493 },
  hermitage: { x: 411, z: -358 },
  yachtClub: { x: 541, z: -273 },
  cafeDeParis: { x: 540, z: -540 },
  portPalace: { x: 230, z: -243 },
  // placed from OpenStreetMap (the chapel and the tower are named there; the hotel sits by its OSM node)
  sainteDevote: { x: -34.3, z: -280.9 },
  metropole: { x: 539.5, z: -627.8 },
  mirabeau: { x: 646.6, z: -699.6 },
  // One Monte-Carlo: seven rounded pavilions (blocks A-G) beside the Hôtel de Paris
  oneA: { x: 404, z: -444 },
  oneB: { x: 388, z: -455 },
  oneC: { x: 430, z: -478 },
  oneD: { x: 414, z: -489 },
  oneE: { x: 399, z: -501 },
  oneF: { x: 383, z: -513 },
  oneG: { x: 370, z: -475 },
} as const
export type LandmarkId = keyof typeof LANDMARK_SITES

export function centroidOf(flat: number[]): [number, number] {
  let x = 0, z = 0
  for (let k = 0; k < flat.length; k += 2) {
    x += flat[k]
    z += flat[k + 1]
  }
  return [x / (flat.length / 2), z / (flat.length / 2)]
}

export function landmarkAt(flat: number[]): LandmarkId | null {
  const [x, z] = centroidOf(flat)
  for (const [id, c] of Object.entries(LANDMARK_SITES)) if (Math.hypot(x - c.x, z - c.z) < 6) return id as LandmarkId
  return null
}

/** Casino Square (around the Fontaine du Casino): Belle Époque cream stucco under verdigris mansards. */
export const BELLE = { x: 505, z: -482, r: 150 }

export function buildingGeometries(m: Monaco) {
  const wallPos: number[] = []
  const wallUv: number[] = []
  const wallCol: number[] = []
  const wallVar: number[] = [] // façade style per building (index into the 2x2 atlas)
  // 1970s-2000s towers get their own glass-and-balcony facade
  const modPos: number[] = []
  const modUv: number[] = []
  const modCol: number[] = []
  const roofPos: number[] = []
  const roofCol: number[] = []
  const BAY = 14.4 // metres per texture tile horizontally (4 bays)
  const FLOORS = 13.2 // metres per texture tile vertically (4 floors)
  for (const b of m.buildings) {
    let poly = pairs(b.p)
    if (poly.length < 3) continue
    const sunk = landmarkAt(b.p) !== null
    const start = [wallPos.length, modPos.length, roofPos.length]
    // walls should wind so the outward normal faces away from the footprint
    if (signedArea(poly) < 0) poly = poly.reverse()
    const y0 = b.b + (b.m ?? 0)
    const y1 = b.b + b.h
    if (y1 - y0 < 1) continue
    tmpC.set(b.c && /^#|^[a-z]+$/i.test(b.c) ? b.c : FACADES[b.k % FACADES.length])
    tame(tmpC, 0.42, 0.56, 0.88)
    const casino = !!b.n && /casino/i.test(b.n)
    if (casino) tmpC.set('#efe1c3')
    let bx = 0, bz = 0
    for (const [x, z] of poly) {
      bx += x
      bz += z
    }
    bx /= poly.length
    bz /= poly.length
    const belle = b.h < 30 && Math.hypot(bx - BELLE.x, bz - BELLE.z) < BELLE.r
    if (belle) tmpC.set(['#f1e3c4', '#ecd9b6', '#f4e9d2'][b.k % 3])
    // the blocks you actually drive past get Monaco's real street colours (salmon, ochre, peach, butter
    // yellow, cream, white stucco) instead of the paler background mix; real OSM colour tags still win
    else if (!casino && !b.c && b.h < 30 && m.track.nearest(bx, bz, 70) >= 0) tmpC.set(TRACKSIDE[(b.k * 7 + 3) % TRACKSIDE.length])
    const modern = !casino && !belle && b.h >= 30
    if (modern) tmpC.set(['#f2efe8', '#e9e4d8', '#dcd8d0', '#efe6d2'][b.k % 4])
    const { r, g, b: bl } = tmpC
    const P = modern ? modPos : wallPos, U = modern ? modUv : wallUv, C = modern ? modCol : wallCol
    // Belle Époque blocks get the stone or Italianate styles; the rest mix all four
    const style = belle ? (b.k % 3 === 0 ? 3 : 1) : [0, 2, 3, 0, 1, 2, 0][b.k % 7]
    let u = 0
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]
      const c = poly[(i + 1) % poly.length]
      const L = Math.hypot(c[0] - a[0], c[1] - a[1])
      const u0 = u / BAY
      const u1 = (u + L) / BAY
      const v0 = 0
      const v1 = (y1 - y0) / FLOORS
      // two triangles: (a,y0) (c,y0) (c,y1) / (a,y0) (c,y1) (a,y1)
      P.push(a[0], y0, a[1], c[0], y0, c[1], c[0], y1, c[1], a[0], y0, a[1], c[0], y1, c[1], a[0], y1, a[1])
      U.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1)
      for (let k = 0; k < 6; k++) C.push(r, g, bl)
      if (!modern) for (let k = 0; k < 6; k++) wallVar.push(style)
      u += L
    }
    // flat roof
    const contour = poly.map(([x, z]) => new THREE.Vector2(x, z))
    let tris: number[][]
    try {
      tris = THREE.ShapeUtils.triangulateShape(contour, [])
    } catch {
      tris = []
    }
    // older low-rise blocks: pitched-look terracotta tiles; taller ones: flat terraces in warm stone
    // (scenery.ts adds parapets and plant rooms to those); towers: pale grey membrane
    if (b.rc && /^#|^[a-z]+$/i.test(b.rc)) tame(tmpC.set(b.rc), 0.45, 0.32, 0.7)
    else if (b.h < 18) tmpC.set(TERRACOTTA[b.k % TERRACOTTA.length])
    else if (b.h < 30) tmpC.set(['#c4b8a3', '#b3a893', '#cbbfaa'][b.k % 3])
    else tmpC.set(['#b9b5ad', '#a8a49c', '#c2beb6'][b.k % 3])
    // Belle Époque: a sloped mansard (outer ring rising 3.2 m to an inset top) in weathered copper
    let top = poly
    let yTop = y1
    if (belle) {
      tmpC.set('#6f9a85')
      const inset = 2.2
      top = poly.map(([x, z]) => {
        const d = Math.hypot(x - bx, z - bz) || 1
        const k = Math.max(0.3, 1 - inset / d)
        return [bx + (x - bx) * k, bz + (z - bz) * k] as [number, number]
      })
      yTop = y1 + 3.2
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], c = poly[(i + 1) % poly.length], ta = top[i], tc = top[(i + 1) % poly.length]
        roofPos.push(a[0], y1, a[1], c[0], y1, c[1], tc[0], yTop, tc[1], a[0], y1, a[1], tc[0], yTop, tc[1], ta[0], yTop, ta[1])
        for (let k = 0; k < 6; k++) roofCol.push(tmpC.r, tmpC.g, tmpC.b)
      }
    }
    for (const t of tris) {
      // triangulateShape returns clockwise in xz; flip to face up (+y)
      for (const vi of [t[0], t[2], t[1]]) {
        roofPos.push(top[vi][0], yTop, top[vi][1])
        roofCol.push(tmpC.r, tmpC.g, tmpC.b)
      }
    }
    if (sunk) {
      // flatten this block far underground (same vertex count, nothing visible)
      ;[wallPos, modPos, roofPos].forEach((arr, k) => {
        for (let i = start[k] + 1; i < arr.length; i += 3) arr[i] = -400
      })
    }
  }
  const walls = new THREE.BufferGeometry()
  walls.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3))
  walls.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2))
  walls.setAttribute('color', new THREE.Float32BufferAttribute(wallCol, 3))
  walls.setAttribute('aVar', new THREE.Float32BufferAttribute(wallVar, 1))
  walls.computeVertexNormals()
  const modernWalls = new THREE.BufferGeometry()
  modernWalls.setAttribute('position', new THREE.Float32BufferAttribute(modPos, 3))
  modernWalls.setAttribute('uv', new THREE.Float32BufferAttribute(modUv, 2))
  modernWalls.setAttribute('color', new THREE.Float32BufferAttribute(modCol, 3))
  modernWalls.computeVertexNormals()
  const roofs = new THREE.BufferGeometry()
  roofs.setAttribute('position', new THREE.Float32BufferAttribute(roofPos, 3))
  roofs.setAttribute('color', new THREE.Float32BufferAttribute(roofCol, 3))
  roofs.computeVertexNormals()
  // make sure roofs face up
  const n = roofs.getAttribute('normal')
  if (n && n.count && n.getY(0) < 0) {
    const p = roofs.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < p.count; i += 3) {
      const x = p.getX(i + 1), y = p.getY(i + 1), z = p.getZ(i + 1)
      p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2))
      p.setXYZ(i + 2, x, y, z)
    }
    roofs.computeVertexNormals()
  }
  return { walls, modernWalls, roofs }
}

// ---------------------------------------------------------------- ribbons (roads, pit lane)
function ribbon(points: [number, number][], width: number, yAt: (x: number, z: number) => number, lift: number, step = 3) {
  // resample
  const pts: [number, number][] = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i]
    const L = Math.hypot(b[0] - a[0], b[1] - a[1])
    const n = Math.max(1, Math.ceil(L / step))
    for (let k = 1; k <= n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n])
  }
  const pos: number[] = []
  const idx: number[] = []
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]
    let dx = b[0] - a[0], dz = b[1] - a[1]
    const L = Math.hypot(dx, dz) || 1
    dx /= L
    dz /= L
    const nx = dz * (width / 2), nz = -dx * (width / 2)
    const [x, z] = pts[i]
    pos.push(x + nx, yAt(x + nx, z + nz) + lift, z + nz, x - nx, yAt(x - nx, z - nz) + lift, z - nz)
    if (i > 0) {
      const o = (i - 1) * 2
      idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  return g
}

export function roadGeometry(m: Monaco) {
  const parts = m.roads.map((r) => ribbon(pairs(r.p), r.w, m.heightAt, 0.18))
  parts.push(ribbon(m.track.pit, 8, m.heightAt, 0.2))
  parts.push(ribbon(m.track.oldRoad, 10, m.heightAt, 0.16))
  const g = mergeGeometries(parts, false)!
  g.computeVertexNormals()
  return g
}

// ---------------------------------------------------------------- draped polygons
export function polygonGeometry(polys: number[][], yAt: (x: number, z: number) => number, lift: number) {
  const pos: number[] = []
  for (const flat of polys) {
    const poly = pairs(flat)
    if (poly.length < 3) continue
    let tris: number[][]
    try {
      tris = THREE.ShapeUtils.triangulateShape(poly.map(([x, z]) => new THREE.Vector2(x, z)), [])
    } catch {
      continue
    }
    for (const t of tris) for (const vi of [t[0], t[2], t[1]]) pos.push(poly[vi][0], yAt(poly[vi][0], poly[vi][1]) + lift, poly[vi][1])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  // force up-facing normals
  const n = g.getAttribute('normal') as THREE.BufferAttribute
  for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i))
  return g
}

/** Piers and pontoons: a deck plus skirt walls down into the water. */
export function pierGeometry(m: Monaco) {
  const deck = polygonGeometry(m.piers.polys, () => 1.4, 0)
  const pos: number[] = []
  for (const flat of m.piers.polys) {
    const poly = pairs(flat)
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], c = poly[(i + 1) % poly.length]
      pos.push(a[0], -1, a[1], c[0], -1, c[1], c[0], 1.4, c[1], a[0], -1, a[1], c[0], 1.4, c[1], a[0], 1.4, a[1])
    }
  }
  const skirt = new THREE.BufferGeometry()
  skirt.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  skirt.computeVertexNormals()
  return mergeGeometries([deck, skirt], false)!
}

// ---------------------------------------------------------------- the circuit
export function trackGeometries(m: Monaco) {
  const { pts, tans } = m.track
  const n = pts.length
  const W = TRACK_W
  const side = new THREE.Vector3()
  // The road is several strips wide so it can carry painted-in wear as vertex colour: a darker
  // rubbered-in racing line that swings to the apex of each bend, resurfaced patches, and lighter dust
  // and marbles off-line toward the barriers.
  const COLS = 6
  const road: number[] = []
  const roadUv: number[] = []
  const roadCol: number[] = []
  const wear: number[] = []
  const idx: number[] = []
  // signed bend per sample (+ = turning toward +side), smoothed so the line flows into the apex
  const bend = new Float32Array(n)
  const tmp = new THREE.Vector3()
  for (let i = 0; i < n; i++) {
    sideOf(tans[i], side)
    tmp.copy(tans[(i + 6) % n]).sub(tans[(i - 6 + n) % n])
    bend[i] = tmp.dot(side)
  }
  const line = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let sum = 0
    for (let k = -18; k <= 18; k++) sum += bend[(i + k + n) % n]
    line[i] = THREE.MathUtils.clamp((sum / 37) * 2.6, -1, 1) * (W / 2 - 1.8)
  }
  const hash = (k: number) => {
    const x = Math.sin(k * 127.1 + 311.7) * 43758.5453
    return x - Math.floor(x)
  }
  // large-scale shade drift (old vs newer asphalt) blended between 40-sample blocks
  const drift = (i: number) => {
    const f = i / 40
    const k = Math.floor(f)
    const t = f - k
    const a = hash(k)
    const b = hash(k + 1)
    return 0.9 + 0.16 * (a + (b - a) * t * t * (3 - 2 * t))
  }
  // resurfaced patches: some blocks are fresh, darker tarmac, sometimes only one half of the road
  const patch = (i: number, u: number) => {
    const k = Math.floor(i / 23)
    const h = hash(k * 3.7 + 9)
    if (h < 0.78) return 1
    const half = hash(k * 5.1 + 2)
    if (half < 0.33 && u > 0.5) return 1
    if (half > 0.66 && u < 0.5) return 1
    return 0.8
  }
  // inside the tunnel no daylight reaches the road: bake it dark, easing in over the first few metres
  // from each portal and brighter in a pool under every light strip (same spacing as the ceiling strips)
  const tunnelShade = (i: number) => {
    for (const [a, b] of m.track.tunnel) {
      if (i < a || i > b) continue
      const depth = THREE.MathUtils.smoothstep(Math.min(i - a, b - i), 0, 10)
      const pool = .81 + .19 * Math.cos(((i - .5) / 3) * Math.PI * 2)
      return 1 - depth * (1 - 0.34 * pool)
    }
    return 1
  }
  let along = 0
  for (let i = 0; i <= n; i++) {
    const ii = i % n
    const p = pts[ii]
    sideOf(tans[ii], side)
    if (i > 0) along += p.distanceTo(pts[i - 1])
    const sh = drift(ii)
    // Read the bend ahead, tapering the rubber build-up before and after braking.
    let braking = 0
    for (let j=2;j<=32;j++) {
      const turn = Math.abs(bend[(ii+j)%n])
      const envelope = 1-Math.abs(j-17)/16
      braking = Math.max(braking, envelope*THREE.MathUtils.smoothstep(turn,.25,.96))
    }
    const shade = tunnelShade(ii)
    for (let c = 0; c <= COLS; c++) {
      const u = c / COLS
      const lat = W / 2 - u * W
      road.push(p.x + side.x * lat, p.y + 0.06, p.z + side.z * lat)
      roadUv.push(u, along / 20)
      wear.push(.5-line[ii]/W, braking)
      const off = (lat - line[ii]) / 1.4
      const rubber = 1 - 0.3 * Math.exp(-off * off)
      const edge = W / 2 - Math.abs(lat)
      const dust = 1 + 0.12 * (1 - THREE.MathUtils.smoothstep(edge, 0, 1.6))
      const k = sh * rubber * dust * patch(ii, u) * shade
      // under the sodium strips the tarmac picks up a warm cast
      const warm = (1-shade)*1.22
      roadCol.push(k * (1 + 0.1 * warm), k, k * (1.01 - 0.16 * warm))
    }
    if (i > 0) {
      const o = (i - 1) * (COLS + 1)
      const q = i * (COLS + 1)
      for (let c = 0; c < COLS; c++) idx.push(o + c, o + c + 1, q + c, o + c + 1, q + c + 1, q + c)
    }
  }
  const asphalt = new THREE.BufferGeometry()
  asphalt.setAttribute('position', new THREE.Float32BufferAttribute(road, 3))
  asphalt.setAttribute('uv', new THREE.Float32BufferAttribute(roadUv, 2))
  asphalt.setAttribute('color', new THREE.Float32BufferAttribute(roadCol, 3))
  asphalt.setAttribute('aRoadWear', new THREE.Float32BufferAttribute(wear, 2))
  asphalt.setIndex(idx)
  asphalt.computeVertexNormals()
  fixUp(asphalt)

  // curvature per sample -> kerbs at corners
  const curv = pts.map((_, i) => {
    const a = tans[(i - 3 + n) % n], b = tans[(i + 3) % n]
    return Math.abs(a.x * b.z - a.z * b.x) // sin of heading change over 12 m
  })
  const kerbPos: number[] = []
  const kerbUv: number[] = []
  const addStrip = (i0: number, i1: number, sgn: number, inner: number, outer: number) => {
    let len = 0
    for (let i = i0; i <= i1; i++) {
      const p = pts[i % n]
      sideOf(tans[i % n], side).multiplyScalar(sgn)
      if (i > i0) len += p.distanceTo(pts[(i - 1) % n])
      const q = pts[(i + 1) % n]
      const sideQ = sideOf(tans[(i + 1) % n], new THREE.Vector3()).multiplyScalar(sgn)
      const lenQ = len + q.distanceTo(p)
      if (i === i1) break
      const quad = [
        [p.x + side.x * inner, p.y + 0.09, p.z + side.z * inner, 0, len / 2],
        [p.x + side.x * outer, p.y + 0.12, p.z + side.z * outer, 1, len / 2],
        [q.x + sideQ.x * outer, q.y + 0.12, q.z + sideQ.z * outer, 1, lenQ / 2],
        [q.x + sideQ.x * inner, q.y + 0.09, q.z + sideQ.z * inner, 0, lenQ / 2],
      ]
      for (const k of [0, 1, 2, 0, 2, 3]) {
        kerbPos.push(quad[k][0], quad[k][1], quad[k][2])
        kerbUv.push(quad[k][3], quad[k][4])
      }
    }
  }
  let i = 0
  while (i < n) {
    if (curv[i] > 0.18 && !m.track.inTunnel(i)) {
      let j = i
      while (j < n && curv[j] > 0.12) j++
      // turning direction decides the inside; draw kerbs on both sides at slower corners
      const t0 = tans[i], t1 = tans[Math.min(n - 1, j)]
      const turn = Math.sign(t0.x * t1.z - t0.z * t1.x) || 1
      addStrip(Math.max(0, i - 4), Math.min(n - 1, j + 4), turn, W / 2 - 0.2, W / 2 + 1.1)
      addStrip(Math.max(0, i - 2), Math.min(n - 1, j + 2), -turn, W / 2 - 0.2, W / 2 + 0.8)
      i = j + 1
    } else i++
  }
  const kerbs = new THREE.BufferGeometry()
  kerbs.setAttribute('position', new THREE.Float32BufferAttribute(kerbPos, 3))
  kerbs.setAttribute('uv', new THREE.Float32BufferAttribute(kerbUv, 2))
  kerbs.computeVertexNormals()
  fixUp(kerbs)

  // Armco (two rails), sponsor-free boards and debris fence on both sides, skipping the tunnel
  const rails: number[] = []
  const fence: number[] = []
  const fenceUv: number[] = []
  const boards: number[] = []
  const boardUv: number[] = []
  const posts: THREE.Matrix4[] = []
  const OFF = W / 2 + 1.6
  for (const sgn of [1, -1]) {
    let run = 0
    for (let i = 0; i < n; i++) {
      if (m.track.inTunnel(i) || m.track.inTunnel((i + 1) % n)) continue
      const p = pts[i], q = pts[(i + 1) % n]
      const sp = sideOf(tans[i], new THREE.Vector3()).multiplyScalar(sgn * OFF)
      const sq = sideOf(tans[(i + 1) % n], new THREE.Vector3()).multiplyScalar(sgn * OFF)
      const ax = p.x + sp.x, az = p.z + sp.z, bx = q.x + sq.x, bz = q.z + sq.z
      const L = Math.hypot(bx - ax, bz - az)
      const ay = p.y, by = q.y
      // rails at 0.45-0.75 and 0.85-1.15
      for (const [lo, hi] of [
        [0.45, 0.75],
        [0.85, 1.15],
      ])
        rails.push(ax, ay + lo, az, bx, by + lo, bz, bx, by + hi, bz, ax, ay + lo, az, bx, by + hi, bz, ax, ay + hi, az)
      // boards (lower), facing the track
      boards.push(ax, ay + 0.02, az, bx, by + 0.02, bz, bx, by + 0.45, bz, ax, ay + 0.02, az, bx, by + 0.45, bz, ax, ay + 0.45, az)
      // lettering runs forward on the left wall; on the right wall (sgn -1) it runs backward so it reads from the car
      const u0 = (sgn * run) / 40, u1 = (sgn * (run + L)) / 40
      boardUv.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1)
      // fence 1.2 .. 4.4 m
      fence.push(ax, ay + 1.2, az, bx, by + 1.2, bz, bx, by + 4.4, bz, ax, ay + 1.2, az, bx, by + 4.4, bz, ax, ay + 4.4, az)
      fenceUv.push(run / 0.5, 0, (run + L) / 0.5, 0, (run + L) / 0.5, 6.4, run / 0.5, 0, (run + L) / 0.5, 6.4, run / 0.5, 6.4)
      if (i % 2 === 0) posts.push(new THREE.Matrix4().makeTranslation(ax, ay + 2.2, az))
      run += L
    }
  }
  const mk = (arr: number[], uv?: number[]) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3))
    if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.computeVertexNormals()
    return g
  }

  // tunnel: side walls in bands (grimy kerb-height base, pale tiled cladding, dark soffit) and a ceiling
  // with light strips. The lighting is baked into vertex colours (brighter under each strip, darker in
  // between) and drawn unlit, so daylight and sky reflections never wash out the inside.
  const tunnelWalls: number[] = []
  const tunnelCol: number[] = []
  const tunnelLights: number[] = []
  const TOFF = W / 2 + 1.2
  const H = 7
  const BANDS: [number, number, THREE.Color][] = [
    [0, 0.9, new THREE.Color('#221f1c')],
    [0.9, 1.68, new THREE.Color('#78746e')],
    [1.68, 1.86, new THREE.Color('#90382a')],
    [1.86, 1.95, new THREE.Color('#cf965a')],
    [1.95, 4.6, new THREE.Color('#81796d')],
    [4.6, H, new THREE.Color('#312d29')],
  ]
  const CEIL = new THREE.Color('#1b1917')
  const wallLights: number[] = []
  /** heights of the two lamp strips on each wall */
  const WALL_LAMPS = [1.25, 4.4]
  const KERB = new THREE.Color('#5a554c')
  const WALK = new THREE.Color('#2e2a26')
  const LIGHT_EVERY = 3
  // light pool: brightest right under a strip, falling off between strips
  const lit = (i: number) => .81 + .19 * Math.cos((i - .5) / LIGHT_EVERY * Math.PI * 2)
  for (const [a, b] of m.track.tunnel) {
    for (let i = Math.max(0, a - 2); i < Math.min(n - 1, b + 2); i++) {
      const p = pts[i], q = pts[i + 1]
      const sp = sideOf(tans[i], new THREE.Vector3())
      const sq = sideOf(tans[i + 1], new THREE.Vector3())
      const L = (s: THREE.Vector3, o: THREE.Vector3, k: number) => [o.x + s.x * k, o.z + s.z * k]
      const kp = lit(i)
      const kq = lit(i + 1)
      const cp = new THREE.Color()
      const cq = new THREE.Color()
      for (const side of [TOFF, -TOFF]) {
        const [px, pz] = L(sp, p, side), [qx, qz] = L(sq, q, side)
        for (const [h0, h1, col] of BANDS) {
          // upper bands catch more of the strip light than the base
          const up = 0.75 + 0.25 * (h1 / H)
          cp.copy(col).multiplyScalar(kp * up)
          cq.copy(col).multiplyScalar(kq * up)
          // Daylight from the harbour gradually cools the last 60 metres.
          const cool = THREE.MathUtils.smoothstep(i,b-30,b)
          if (cool > 0) {
            cp.b *= 1+cool*.72
            cq.b *= 1+cool*.72
            cp.g *= 1+cool*.34
            cq.g *= 1+cool*.34
          }
          // a = p bottom, b = p top, c = q bottom, d = q top; colour runs along the length (p -> q)
          tunnelWalls.push(px, p.y + h0, pz, qx, q.y + h0, qz, qx, q.y + h1, qz, px, p.y + h0, pz, qx, q.y + h1, qz, px, p.y + h1, pz)
          for (const c of [cp, cq, cq, cp, cq, cp]) tunnelCol.push(c.r, c.g, c.b)
        }
      }
      // raised service walkways close the gap between the road edge and each wall (without them the sea
      // shows through far below): a kerb face, then the walkway top
      for (const sg of [1, -1]) {
        const e = W / 2 - 0.05
        const [epx, epz] = L(sp, p, e * sg), [eqx, eqz] = L(sq, q, e * sg)
        const [wpx, wpz] = L(sp, p, (TOFF + 0.05) * sg), [wqx, wqz] = L(sq, q, (TOFF + 0.05) * sg)
        const y0p = p.y + 0.02, y0q = q.y + 0.02, y1p = p.y + 0.22, y1q = q.y + 0.22
        tunnelWalls.push(epx, y0p, epz, eqx, y0q, eqz, eqx, y1q, eqz, epx, y0p, epz, eqx, y1q, eqz, epx, y1p, epz)
        cp.copy(KERB).multiplyScalar(kp)
        cq.copy(KERB).multiplyScalar(kq)
        for (const c of [cp, cq, cq, cp, cq, cp]) tunnelCol.push(c.r, c.g, c.b)
        tunnelWalls.push(epx, y1p, epz, eqx, y1q, eqz, wqx, y1q, wqz, epx, y1p, epz, wqx, y1q, wqz, wpx, y1p, wpz)
        cp.copy(WALK).multiplyScalar(kp)
        cq.copy(WALK).multiplyScalar(kq)
        for (const c of [cp, cq, cq, cp, cq, cp]) tunnelCol.push(c.r, c.g, c.b)
      }
      const [lpx, lpz] = L(sp, p, TOFF), [lqx, lqz] = L(sq, q, TOFF)
      const [rpx, rpz] = L(sp, p, -TOFF), [rqx, rqz] = L(sq, q, -TOFF)
      cp.copy(CEIL).multiplyScalar(kp)
      cq.copy(CEIL).multiplyScalar(kq)
      tunnelWalls.push(lpx, p.y + H, lpz, rpx, p.y + H, rpz, rqx, q.y + H, rqz, lpx, p.y + H, lpz, rqx, q.y + H, rqz, lqx, q.y + H, lqz)
      for (const c of [cp, cp, cq, cp, cq, cq]) tunnelCol.push(c.r, c.g, c.b)
      // two lamp strips along each wall, in short dashes so they streak past at speed
      for (const sg of [1, -1]) {
        const o = (TOFF - 0.04) * sg
        const [apx, apz] = L(sp, p, o), [aqx, aqz] = L(sq, q, o)
        const f = 0.72 // dash length as a share of the sample spacing
        const bx = apx + (aqx - apx) * f, bz = apz + (aqz - apz) * f, by = p.y + (q.y - p.y) * f
        for (const h of WALL_LAMPS) {
          const y0 = p.y + h, y1 = by + h
          wallLights.push(apx, y0, apz, bx, y1, bz, bx, y1 + 0.13, bz, apx, y0, apz, bx, y1 + 0.13, bz, apx, y0 + 0.13, apz)
        }
      }
      // light strips under the ceiling
      if (i % LIGHT_EVERY === 0) {
        const [a1x, a1z] = L(sp, p, 1.6), [b1x, b1z] = L(sq, q, 1.6)
        const [a2x, a2z] = L(sp, p, -1.6), [b2x, b2z] = L(sq, q, -1.6)
        tunnelLights.push(a1x, p.y + H - 0.05, a1z, b1x, q.y + H - 0.05, b1z, b2x, q.y + H - 0.05, b2z, a1x, p.y + H - 0.05, a1z, b2x, q.y + H - 0.05, b2z, a2x, p.y + H - 0.05, a2z)
      }
    }
  }
  const tunnelGeo = mk(tunnelWalls)
  tunnelGeo.setAttribute('color', new THREE.Float32BufferAttribute(tunnelCol, 3))

  // start/finish line + grid slots
  const sfPos: number[] = []
  const quadAt = (i: number, along0: number, along1: number, a: number, b: number) => {
    const p = pts[(i + n) % n]
    const t = tans[(i + n) % n]
    const s = sideOf(t, new THREE.Vector3())
    const c = [
      [along0, a],
      [along0, b],
      [along1, b],
      [along1, a],
    ].map(([f, l]) => [p.x + t.x * f + s.x * l, p.y + 0.09, p.z + t.z * f + s.z * l])
    for (const k of [0, 2, 1, 0, 3, 2]) sfPos.push(...c[k])
  }
  quadAt(0, -0.6, 0.6, -W / 2, W / 2)
  for (let g = 0; g < 6; g++) {
    const back = 8 + g * 8
    const lane = g % 2 === 0 ? 1 : -1
    quadAt(-Math.round(back / 2), -0.25, 0.25, lane * 0.6, lane * 3.6)
  }
  return {
    asphalt,
    kerbs,
    rails: mk(rails),
    boards: mk(boards, boardUv),
    fence: mk(fence, fenceUv),
    posts,
    tunnelWalls: tunnelGeo,
    tunnelLights: mk(tunnelLights),
    tunnelWallLights: mk(wallLights),
    sfLine: fixUp(mk(sfPos)),
  }
}

function fixUp(g: THREE.BufferGeometry) {
  const n = g.getAttribute('normal') as THREE.BufferAttribute | undefined
  if (!n) return g
  let neg = 0
  for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) neg++
  if (neg > n.count / 2) {
    const idx = g.getIndex()
    if (idx) {
      const a = idx.array as unknown as number[]
      for (let i = 0; i < a.length; i += 3) {
        const t = a[i + 1]
        a[i + 1] = a[i + 2]
        a[i + 2] = t
      }
      idx.needsUpdate = true
    } else {
      const p = g.getAttribute('position') as THREE.BufferAttribute
      const uv = g.getAttribute('uv') as THREE.BufferAttribute | undefined
      for (let i = 0; i < p.count; i += 3) {
        const x = p.getX(i + 1), y = p.getY(i + 1), z = p.getZ(i + 1)
        p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2))
        p.setXYZ(i + 2, x, y, z)
        if (uv) {
          const u = uv.getX(i + 1), v = uv.getY(i + 1)
          uv.setXY(i + 1, uv.getX(i + 2), uv.getY(i + 2))
          uv.setXY(i + 2, u, v)
        }
      }
    }
    g.computeVertexNormals()
  }
  return g
}

// ---------------------------------------------------------------- palms
export function palmGeometry() {
  const parts: THREE.BufferGeometry[] = []
  const trunk = new THREE.CylinderGeometry(0.18, 0.3, 9, 7, 6)
  // gentle lean
  const p = trunk.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) + 4.5
    p.setX(i, p.getX(i) + (y * y) / 90)
    p.setY(i, y)
  }
  // Sample the opaque stem for bark so crown and trunk stay in one batch.
  for(let i=0;i<p.count;i++)trunk.attributes.uv.setXY(i,.5,.022)
  paint(trunk, '#a98a69')
  parts.push(trunk)
  // Uneven crown tiers, folded along each spine with a serrated silhouette.
  // Two strips per leaf keep the shared instanced mesh affordable.
  for(let k=0;k<13;k++){
    const a=k*2.39996, crown=k/12, reach=4.15-1.8*crown+.28*Math.sin(k*7)
    const coords:number[]=[], idx:number[]=[], uv:number[]=[]
    for(let j=0;j<=8;j++){
      const t=j/8, width=.69-.12*crown
      const y=9+(.84+crown*3.4)*Math.sin(t*1.67)-3.4*t*t*(1-crown*.57)
      for(const side of [-1,0,1]){
        uv.push(.5+side*.5,t)
        coords.push(side*width+.19*Math.sin(t*3+k)*t,y-Math.abs(side)*width*.62,reach*t)
      }
      if(j) for(const n of [3*j-3,3*j-2])idx.push(n,n+3,n+1,n+1,n+3,n+4)
    }
    const leaf=new THREE.BufferGeometry()
    leaf.setAttribute('position',new THREE.Float32BufferAttribute(coords,3))
    leaf.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
    leaf.setIndex(idx)
    leaf.computeVertexNormals()
    leaf.rotateY(a).translate(.9,0,0)
    paint(leaf,['#3b693f','#5c873e','#799845','#9caa54'][Math.floor(crown*3.99)])
    parts.push(leaf)
  }
  const g = mergeGeometries(
    parts.map((x) => (x.index ? x.toNonIndexed() : x)),
    false,
  )!
  g.computeVertexNormals()
  return g
}

function paint(g: THREE.BufferGeometry, hex: string) {
  tmpC.set(hex)
  const n = g.getAttribute('position').count
  const c = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    c[i * 3] = tmpC.r
    c[i * 3 + 1] = tmpC.g
    c[i * 3 + 2] = tmpC.b
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3))
}

// ---------------------------------------------------------------- yachts
/** A unit motor yacht 1 m long (bow at +z), to be scaled per instance. */
export function yachtGeometry() {
  const hullShape = new THREE.Shape()
  hullShape.moveTo(-0.11, -0.5)
  hullShape.lineTo(0.11, -0.5)
  hullShape.lineTo(0.12, 0.15)
  hullShape.quadraticCurveTo(0.1, 0.42, 0, 0.5)
  hullShape.quadraticCurveTo(-0.1, 0.42, -0.12, 0.15)
  hullShape.closePath()
  const hull = new THREE.ExtrudeGeometry(hullShape, { depth: 0.09, bevelEnabled: false })
  hull.rotateX(Math.PI / 2)
  hull.translate(0, 0.07, 0)
  paint(hull, '#f7f7f4')
  const stripe = new THREE.ExtrudeGeometry(hullShape, { depth: 0.012, bevelEnabled: false })
  stripe.rotateX(Math.PI / 2)
  stripe.scale(1.01, 1, 1.01)
  stripe.translate(0, 0.0, 0)
  paint(stripe, '#1d2a44')
  // White overhangs, recessed tinted bands and aft teak decks. All boats
  // still share one geometry; no transparent surfaces or extra material passes.
  const parts: THREE.BufferGeometry[] = [hull,stripe]
  function cabin(w:number,h:number,d:number,y:number,z:number,color:string,taper=0) {
    const geo=new THREE.BoxGeometry(w,h,d)
    const v=geo.getAttribute('position')
    for(let i=0;i<v.count;i++){
      if(v.getY(i)>0) v.setXYZ(i,v.getX(i)*(1-taper),v.getY(i),v.getZ(i)*(1-taper))
    }
    geo.translate(0,y,z)
    paint(geo,color)
    parts.push(geo)
  }
  cabin(.196,.005,.26,.072,-.35,'#b78b62')
  cabin(.162,.009,.045,.024,-.52,'#e2d7c8')
  for(let level=0;level<2;level++){
    const y=.07+level*.056, w=.187-level*.04, d=.54-level*.18
    cabin(w,.014,d,y+.007,-.067,'#e2e6e6')
    cabin(w,.035,d,y+.031,-.067,'#193746',.135)
    cabin(w+.013,.009,d+.024,y+.052,-.087,'#fffaf0')
  }
  cabin(.073,.036,.048,.196,-.14,'#fafaf6',.32)
  cabin(.105,.009,.014,.221,-.14,'#172f46')
  cabin(.006,.069,.006,.232,-.14,'#f4efe4')
  cabin(.043,.023,.004,.251,-.14,'#c32738')
  const g = mergeGeometries(parts.map(x=>x.index?x.toNonIndexed():x),false)!
  g.computeVertexNormals()
  return g
}

/** Moor yachts along pier and quay edges where there is open water beside them. */
export function yachtMatrices(m: Monaco) {
  const out: THREE.Matrix4[] = []
  let seed = 41
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const taken: [number, number, number][] = []
  const free = (x: number, z: number, r: number) => taken.every(([a, b, rr]) => Math.hypot(a - x, b - z) > r + rr)
  for (const flat of m.piers.polys) {
    const poly = pairs(flat)
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], c = poly[(i + 1) % poly.length]
      const L = Math.hypot(c[0] - a[0], c[1] - a[1])
      if (L < 10) continue
      const tx = (c[0] - a[0]) / L, tz = (c[1] - a[1]) / L
      for (const sgn of [1, -1]) {
        const nx = -tz * sgn, nz = tx * sgn
        for (let s = 4; s < L - 4; s += 7 + rnd() * 5) {
          const len = 14 + rnd() * rnd() * 30
          const cx = a[0] + tx * s + nx * (len / 2 + 1.5)
          const cz = a[1] + tz * s + nz * (len / 2 + 1.5)
          if (!m.isSea(cx, cz) || !m.isSea(a[0] + tx * s + nx * (len + 4), a[1] + tz * s + nz * (len + 4))) continue
          const r = Math.max(len * 0.12, 3)
          if (!free(cx, cz, r)) continue
          taken.push([cx, cz, r])
          // stern-to mooring: bow points away from the quay
          q.setFromAxisAngle(up, Math.atan2(nx, nz))
          out.push(new THREE.Matrix4().compose(new THREE.Vector3(cx, 0, cz), q, new THREE.Vector3(len, len, len)))
          s += len * 0.22
        }
      }
    }
  }
  return out
}

// ---------------------------------------------------------------- backdrop
/** Maritime Alps behind Monaco: scrub-covered limestone ridges rising north of the city. */
export function mountainGeometry(m: Monaco) {
  const W = 9000, D = 3400, sx = 220, sz = 90
  const g = new THREE.PlaneGeometry(W, D, sx, sz)
  g.rotateX(-Math.PI / 2)
  const p = g.getAttribute('position') as THREE.BufferAttribute
  const scrub = new THREE.Color('#5d6b45')
  const scrub2 = new THREE.Color('#77804f')
  const rock = new THREE.Color('#b3ad9c')
  // value noise, ridged
  const hash = (i: number, j: number) => {
    const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453
    return s - Math.floor(s)
  }
  const vnoise = (x: number, z: number) => {
    const i = Math.floor(x), j = Math.floor(z)
    const u = x - i, v = z - j
    const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v)
    const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1)
    return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv
  }
  const fbm = (x: number, z: number) => {
    let s = 0, amp = 0.5, f = 1
    for (let o = 0; o < 5; o++) {
      s += amp * (1 - Math.abs(vnoise(x * f, z * f) * 2 - 1))
      f *= 2.03
      amp *= 0.5
    }
    return s
  }
  const zEdge = m.bounds.minZ
  const H = new Float32Array(p.count)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + 300
    const z = p.getZ(i) - D / 2 + zEdge + 60
    const depth = Math.max(0, (zEdge + 60 - z) / D) // 0 at the city edge, 1 far
    const edgeH = m.heightAt(THREE.MathUtils.clamp(x, m.bounds.minX, m.bounds.maxX), zEdge + 4)
    const ridge = fbm(x / 900 + .19 * vnoise(x/350,z/400), z / 700) + .052 * (fbm(x/170,z/210)-.5)
    // Eroded gullies split the near foothills without shifting the city seam.
    const channel = Math.abs(vnoise(x/265+ridge*.36,z/530)-.5)
    const ravine = (1-THREE.MathUtils.smoothstep(channel,.015,.13))*THREE.MathUtils.smoothstep(depth,.01,.18)
    const h = edgeH - 8 - ravine*43 + Math.pow(depth, 0.7) * (380 + 820 * ridge) + ridge * 40 * Math.min(1, depth * 8)
    // drop to the sea far east and west so the coast reads as a curve, not a wall
    const fall = THREE.MathUtils.smoothstep(Math.abs(x - 300), 2600, 4400)
    H[i] = h * (1 - fall) - 30 * fall
    p.setXYZ(i, x, H[i], z)
  }
  g.computeVertexNormals()
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute
  const col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const slope = 1 - nrm.getY(i)
    const t = vnoise(p.getX(i) / 60, p.getZ(i) / 60)
    const band = fbm(p.getX(i)/240, p.getZ(i)/130+H[i]/105)
    const bare = THREE.MathUtils.smoothstep(slope+.26*band+Math.max(0,H[i]-580)/1200,.19,.52)
    tmpC.copy(scrub).lerp(scrub2,t).lerp(rock,bare).multiplyScalar(.56+.45*t+.36*band)
    col[i * 3] = tmpC.r
    col[i * 3 + 1] = tmpC.g
    col[i * 3 + 2] = tmpC.b
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}
