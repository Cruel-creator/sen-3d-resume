// Hand-built Monaco landmarks on their real OSM footprints: the Hôtel de Paris and the Casino on Casino
// Square, the Fairmont over the tunnel, the Stade Nautique pool by Piscine, and both tunnel portals.
// Everything is procedural (canvas textures, merged geometry): about a dozen draw calls in all.
import { useMemo } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { TRACK_W, sideOf, type Monaco } from './data'
import { centroidOf, landmarkAt, type LandmarkId } from './geometry'

type V2 = [number, number]
type MatKey = 'hotel' | 'casino' | 'fairmont' | 'slate' | 'copper' | 'verdigris' | 'stone' | 'concrete' | 'deck' | 'white' | 'blue' | 'rope' | 'gold'

// ---------------------------------------------------------------- textures

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!] as const
}
function rand(seed: number) {
  let s = seed
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
}
function tex(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}
function plaster(g: CanvasRenderingContext2D, w: number, h: number, base: string, seed: number, n = 6000) {
  const r = rand(seed)
  g.fillStyle = base
  g.fillRect(0, 0, w, h)
  for (let k = 0; k < n; k++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(90,70,40,0.05)'
    g.fillRect(r() * w, r() * h, 2 + r() * 3, 2 + r() * 3)
  }
}
/** Window glass: sky reflection at the top fading to a dim interior, thin glazing bars. */
function glass(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, warm = false) {
  const grd = g.createLinearGradient(0, y, 0, y + h)
  grd.addColorStop(0, '#8ea3b4')
  grd.addColorStop(0.35, '#3d4a57')
  grd.addColorStop(1, warm ? '#4a3a28' : '#232a32')
  g.fillStyle = grd
  g.fillRect(x, y, w, h)
  g.fillStyle = 'rgba(240,236,226,0.85)'
  g.fillRect(x + w / 2 - 1.5, y, 3, h)
  for (let k = 1; k < 3; k++) g.fillRect(x, y + (h * k) / 3 - 1, w, 2)
}
function archTop(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  g.beginPath()
  g.moveTo(x, y + h)
  g.lineTo(x, y + w / 2)
  g.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0)
  g.lineTo(x + w, y + h)
  g.closePath()
}
/** Moulded band: light top edge, dark shadow below. */
function cornice(g: CanvasRenderingContext2D, y: number, h: number, w: number, light: string) {
  g.fillStyle = light
  g.fillRect(0, y, w, h)
  g.fillStyle = 'rgba(255,255,255,0.35)'
  g.fillRect(0, y, w, Math.max(2, h * 0.18))
  g.fillStyle = 'rgba(60,45,25,0.35)'
  g.fillRect(0, y + h, w, Math.max(3, h * 0.45))
}
function balustrade(g: CanvasRenderingContext2D, y: number, h: number, w: number, col: string) {
  g.fillStyle = col
  g.fillRect(0, y, w, h * 0.18)
  g.fillRect(0, y + h * 0.82, w, h * 0.18)
  for (let x = 6; x < w; x += 16) {
    g.beginPath()
    g.ellipse(x, y + h * 0.5, 4.5, h * 0.3, 0, 0, Math.PI * 2)
    g.fill()
  }
  g.fillStyle = 'rgba(40,30,15,0.25)'
  g.fillRect(0, y + h * 0.18, w, 2)
}

/** Hôtel de Paris: cream Belle Époque stone, 3 bays per tile, whole facade height in v (0 = street). */
function hotelFacade() {
  const W = 512, H = 1024
  const [c, g] = canvas(W, H)
  plaster(g, W, H, '#efe3c9', 5)
  const bay = W / 3
  const Y = (v: number) => H * (1 - v)
  // rusticated ground floor with arched openings
  g.fillStyle = 'rgba(120,95,60,0.28)'
  for (let y = Y(0.17); y < H; y += 16) g.fillRect(0, y, W, 2)
  for (let b = 0; b < 3; b++) {
    const x = b * bay + bay * 0.2
    const w = bay * 0.6
    g.fillStyle = '#d8c9a8'
    archTop(g, x - 6, Y(0.15), w + 12, Y(0) - Y(0.15))
    g.fill()
    archTop(g, x, Y(0.14), w, Y(0) - Y(0.14))
    g.save()
    g.clip()
    glass(g, x, Y(0.14), w, Y(0) - Y(0.14), true)
    g.restore()
  }
  cornice(g, Y(0.19), 18, W, '#e9dbbd')
  // five upper floors
  for (let f = 0; f < 5; f++) {
    const v0 = 0.2 + f * 0.132
    const top = Y(v0 + 0.105)
    const bot = Y(v0 + 0.012)
    for (let b = 0; b < 3; b++) {
      const w = bay * 0.42
      const x = b * bay + (bay - w) / 2
      g.fillStyle = '#f6efdd'
      g.fillRect(x - 7, top - 7, w + 14, bot - top + 10)
      glass(g, x, top, w, bot - top)
      // window heads: pediments on the first floor, segmental arcs on the second, plain hoods above
      g.fillStyle = '#e4d5b4'
      if (f === 0) {
        g.beginPath()
        g.moveTo(x - 12, top - 9)
        g.lineTo(x + w / 2, top - 34)
        g.lineTo(x + w + 12, top - 9)
        g.closePath()
        g.fill()
      } else if (f === 1) {
        g.beginPath()
        g.ellipse(x + w / 2, top - 9, w / 2 + 12, 16, 0, Math.PI, 0)
        g.fill()
      } else g.fillRect(x - 10, top - 14, w + 20, 7)
      // wrought-iron balconies on the first and fourth floors
      if (f === 0 || f === 3) {
        g.fillStyle = '#d9caa8'
        g.fillRect(x - 16, bot - 2, w + 32, 7)
        g.strokeStyle = '#1e1e1e'
        g.lineWidth = 2
        g.strokeRect(x - 14, bot - 26, w + 28, 24)
        for (let k = x - 10; k < x + w + 14; k += 7) {
          g.beginPath()
          g.moveTo(k, bot - 26)
          g.lineTo(k, bot - 2)
          g.stroke()
        }
      }
    }
    g.fillStyle = 'rgba(120,95,60,0.18)'
    g.fillRect(0, Y(v0) - 2, W, 3)
  }
  // giant pilaster at the tile edge
  g.fillStyle = 'rgba(255,255,255,0.18)'
  g.fillRect(0, Y(0.86), 14, Y(0.19) - Y(0.86))
  g.fillStyle = 'rgba(90,70,40,0.12)'
  g.fillRect(14, Y(0.86), 4, Y(0.19) - Y(0.86))
  cornice(g, Y(0.9), 26, W, '#e6d6b6')
  balustrade(g, Y(1), Y(0.92) - Y(1), W, '#e9dcc0')
  return tex(c)
}

/** Casino de Monte-Carlo: warm ochre, tall arched windows between paired columns, oculi above. */
function casinoFacade() {
  const W = 512, H = 1024
  const [c, g] = canvas(W, H)
  plaster(g, W, H, '#e4c993', 9)
  const Y = (v: number) => H * (1 - v)
  const bay = W / 2
  g.fillStyle = '#cdb07a'
  g.fillRect(0, Y(0.08), W, Y(0) - Y(0.08))
  for (let b = 0; b < 2; b++) {
    const cx = b * bay + bay / 2
    const w = bay * 0.42
    g.fillStyle = '#f1e2bf'
    archTop(g, cx - w / 2 - 12, Y(0.56), w + 24, Y(0.08) - Y(0.56))
    g.fill()
    archTop(g, cx - w / 2, Y(0.54), w, Y(0.09) - Y(0.54))
    g.save()
    g.clip()
    glass(g, cx - w / 2, Y(0.54), w, Y(0.09) - Y(0.54), true)
    g.restore()
    g.fillStyle = '#f6ead0'
    g.fillRect(cx - 9, Y(0.565), 18, 26)
    // paired columns at the bay edge
    for (const dx of [6, 34]) {
      const x = b * bay + dx - 20
      const grd = g.createLinearGradient(x, 0, x + 22, 0)
      grd.addColorStop(0, '#c4a56c')
      grd.addColorStop(0.4, '#f6e7c4')
      grd.addColorStop(1, '#b89660')
      g.fillStyle = grd
      g.fillRect(x, Y(0.55), 22, Y(0.08) - Y(0.55))
      g.fillStyle = '#efdcb4'
      g.fillRect(x - 4, Y(0.56), 30, 12)
    }
    // oculus with a garland above
    g.fillStyle = '#f2e3c2'
    g.beginPath()
    g.arc(cx, Y(0.7), 48, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#2b333c'
    g.beginPath()
    g.arc(cx, Y(0.7), 34, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = '#9fb59a'
    g.lineWidth = 6
    g.beginPath()
    g.arc(cx, Y(0.76), 70, 0.2 * Math.PI, 0.8 * Math.PI)
    g.stroke()
  }
  cornice(g, Y(0.6), 34, W, '#ead6aa')
  g.fillStyle = 'rgba(150,120,70,0.45)'
  for (let x = 8; x < W; x += 24) g.fillRect(x, Y(0.6) + 10, 10, 14)
  cornice(g, Y(0.87), 40, W, '#ecd8ae')
  balustrade(g, Y(1), Y(0.9) - Y(1), W, '#efdfbb')
  g.fillStyle = '#efdfbb'
  for (let b = 0; b < 2; b++) {
    g.beginPath()
    g.ellipse(b * bay + 4, Y(0.955), 14, 22, 0, 0, Math.PI * 2)
    g.fill()
  }
  return tex(c)
}

/** Fairmont: white balcony bands, dark recessed glass, planters. Three floors per tile. */
function fairmontFacade() {
  const W = 512, H = 512
  const [c, g] = canvas(W, H)
  const r = rand(21)
  g.fillStyle = '#2a323a'
  g.fillRect(0, 0, W, H)
  const fh = H / 3
  for (let f = 0; f < 3; f++) {
    const y = f * fh
    const grd = g.createLinearGradient(0, y, 0, y + fh)
    grd.addColorStop(0, '#5d7083')
    grd.addColorStop(0.6, '#2a333c')
    g.fillStyle = grd
    g.fillRect(0, y, W, fh - 44)
    g.fillStyle = '#c9ccc9'
    for (let x = 0; x < W; x += 64) g.fillRect(x, y, 3, fh - 44)
    g.fillStyle = 'rgba(190,210,220,0.35)'
    g.fillRect(0, y + fh - 74, W, 30)
    g.fillStyle = '#f3f1ea'
    g.fillRect(0, y + fh - 44, W, 34)
    g.fillStyle = 'rgba(0,0,0,0.35)'
    g.fillRect(0, y + fh - 10, W, 10)
    for (let k = 0; k < 7; k++) {
      const x = r() * W
      g.fillStyle = r() < 0.5 ? '#4f6b3a' : '#6d8a45'
      g.beginPath()
      g.ellipse(x, y + fh - 46, 18 + r() * 20, 10 + r() * 6, 0, Math.PI, 0)
      g.fill()
    }
  }
  return tex(c)
}

/** Mansard roof: shingle rows with one dormer per tile (4 m), v runs up the slope. */
function mansard(base: string, seed: number) {
  const W = 256, H = 256
  const [c, g] = canvas(W, H)
  const r = rand(seed)
  g.fillStyle = base
  g.fillRect(0, 0, W, H)
  for (let y = 0; y < H; y += 10) {
    const off = (y / 10) % 2 ? 8 : 0
    for (let x = -off; x < W; x += 16) {
      const k = r() * 0.3 - 0.15
      g.fillStyle = k > 0 ? `rgba(255,255,255,${k * 0.6})` : `rgba(0,0,0,${-k * 0.6})`
      g.fillRect(x, y, 15, 9)
    }
    g.fillStyle = 'rgba(0,0,0,0.25)'
    g.fillRect(0, y + 9, W, 1)
  }
  // dormer (canvas y=0 is the top of the slope, which is v=1)
  g.fillStyle = '#efe5cf'
  g.fillRect(W / 2 - 40, 70, 80, 140)
  g.beginPath()
  g.moveTo(W / 2 - 52, 76)
  g.lineTo(W / 2, 30)
  g.lineTo(W / 2 + 52, 76)
  g.fill()
  glass(g, W / 2 - 26, 90, 52, 104)
  return tex(c)
}

function stoneBlocks(seed: number) {
  const W = 256, H = 256
  const [c, g] = canvas(W, H)
  const r = rand(seed)
  g.fillStyle = '#9a9488'
  g.fillRect(0, 0, W, H)
  for (let y = 0; y < H; y += 32) {
    const off = (y / 32) % 2 ? 32 : 0
    for (let x = -off; x < W; x += 64) {
      const k = 210 + r() * 40
      g.fillStyle = `rgb(${k},${k},${k - 6})`
      g.fillRect(x + 2, y + 2, 60, 28)
    }
  }
  for (let k = 0; k < 3000; k++) {
    g.fillStyle = 'rgba(60,55,45,0.08)'
    g.fillRect(r() * W, r() * H, 2, 2)
  }
  return tex(c)
}

function concrete(seed: number) {
  const W = 256, H = 256
  const [c, g] = canvas(W, H)
  const r = rand(seed)
  g.fillStyle = '#b9b5ac'
  g.fillRect(0, 0, W, H)
  for (let k = 0; k < 7000; k++) {
    const v = 150 + r() * 70
    g.fillStyle = `rgba(${v},${v},${v - 5},0.35)`
    g.fillRect(r() * W, r() * H, 2, 2)
  }
  g.fillStyle = 'rgba(70,65,60,0.25)'
  for (let y = 0; y < H; y += 64) g.fillRect(0, y, W, 2)
  for (let k = 0; k < 14; k++) {
    const x = r() * W
    const grd = g.createLinearGradient(0, 0, 0, H)
    grd.addColorStop(0, 'rgba(60,55,50,0.25)')
    grd.addColorStop(1, 'rgba(60,55,50,0)')
    g.fillStyle = grd
    g.fillRect(x, 0, 3 + r() * 6, H * (0.3 + r() * 0.7))
  }
  return tex(c)
}

function tiles() {
  const [c, g] = canvas(128, 128)
  g.fillStyle = '#f4f4f1'
  g.fillRect(0, 0, 128, 128)
  g.fillStyle = '#cfd3d4'
  for (let k = 0; k <= 128; k += 16) {
    g.fillRect(k - 1, 0, 2, 128)
    g.fillRect(0, k - 1, 128, 2)
  }
  return tex(c)
}

function ropeStripes() {
  const [c, g] = canvas(64, 4)
  const cols = ['#d7262a', '#f4f4f0', '#1f63c4', '#f4f4f0']
  for (let k = 0; k < 8; k++) {
    g.fillStyle = cols[k % 4]
    g.fillRect(k * 8, 0, 8, 4)
  }
  return tex(c)
}

function useMaterials() {
  return useMemo(() => {
    const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o })
    const mats: Record<MatKey, THREE.Material> = {
      hotel: std({ map: hotelFacade(), roughness: 0.8 }),
      casino: std({ map: casinoFacade(), roughness: 0.75 }),
      fairmont: std({ map: fairmontFacade(), roughness: 0.45, metalness: 0.05 }),
      slate: std({ map: mansard('#4b535d', 3), roughness: 0.6, side: THREE.DoubleSide }),
      copper: std({ map: mansard('#6f9a85', 4), roughness: 0.55, side: THREE.DoubleSide }),
      verdigris: std({ color: '#6c9a86', roughness: 0.45, metalness: 0.25, side: THREE.DoubleSide }),
      stone: std({ map: stoneBlocks(8), color: '#e8dcc0' }),
      concrete: std({ map: concrete(12), roughness: 0.95 }),
      deck: std({ map: tiles(), roughness: 0.5 }),
      white: std({ color: '#f2f1ec', roughness: 0.6, side: THREE.DoubleSide }),
      blue: std({ color: '#1f5fae', roughness: 0.5 }),
      rope: std({ map: ropeStripes(), roughness: 0.5, side: THREE.DoubleSide }),
      gold: std({ color: '#d8b25a', roughness: 0.3, metalness: 0.8, side: THREE.DoubleSide }),
    }
    return mats
  }, [])
}

// ---------------------------------------------------------------- geometry helpers

/** Collects geometries per material and merges each group into one draw call. */
class Parts {
  byMat = new Map<MatKey, THREE.BufferGeometry[]>()
  add(mat: MatKey, g: THREE.BufferGeometry) {
    const geo = g.index ? g.toNonIndexed() : g.clone()
    if (!geo.getAttribute('normal')) geo.computeVertexNormals()
    if (!geo.getAttribute('uv')) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.getAttribute('position').count * 2), 2))
    for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name)
    geo.morphAttributes = {}
    geo.clearGroups()
    let list = this.byMat.get(mat)
    if (!list) this.byMat.set(mat, (list = []))
    list.push(geo)
  }
  merged() {
    const out: [MatKey, THREE.BufferGeometry][] = []
    for (const [k, list] of this.byMat) {
      const g = mergeGeometries(list, false)
      if (g) {
        g.computeBoundingSphere()
        out.push([k, g])
      }
    }
    return out
  }
}

const signedArea = (p: V2[]) => {
  let a = 0
  for (let i = 0; i < p.length; i++) {
    const [x1, z1] = p[i]
    const [x2, z2] = p[(i + 1) % p.length]
    a += x1 * z2 - x2 * z1
  }
  return a / 2
}
/** Footprint as points, wound the same way buildingGeometries winds them (outward-facing walls). */
const toPoly = (flat: number[]): V2[] => {
  const out: V2[] = []
  for (let k = 0; k < flat.length; k += 2) out.push([flat[k], flat[k + 1]])
  if (out.length > 2 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop()
  return signedArea(out) < 0 ? out.reverse() : out
}

/** Vertical walls around a footprint; u = metres / tileW, v runs 0..1 from y0 to y1 (or metres / tileH). */
function walls(poly: V2[], y0: number, y1: number, tileW: number, tileH?: number) {
  const pos: number[] = []
  const uv: number[] = []
  let u = 0
  const v1 = tileH ? (y1 - y0) / tileH : 1
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const c = poly[(i + 1) % poly.length]
    const L = Math.hypot(c[0] - a[0], c[1] - a[1])
    const u0 = u / tileW
    const u1 = (u + L) / tileW
    pos.push(a[0], y0, a[1], c[0], y0, c[1], c[0], y1, c[1], a[0], y0, a[1], c[0], y1, c[1], a[0], y1, a[1])
    uv.push(u0, 0, u1, 0, u1, v1, u0, 0, u1, v1, u0, v1)
    u += L
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  return g
}

/** Shrink a footprint toward its centroid by about `d` metres (fine for the near-convex landmarks). */
function inset(poly: V2[], d: number): V2[] {
  const [bx, bz] = centroidOf(poly.flat())
  return poly.map(([x, z]) => {
    const L = Math.hypot(x - bx, z - bz) || 1
    const k = Math.max(0.2, 1 - d / L)
    return [bx + (x - bx) * k, bz + (z - bz) * k]
  })
}

function flatCap(poly: V2[], y: number) {
  const tris = THREE.ShapeUtils.triangulateShape(poly.map(([x, z]) => new THREE.Vector2(x, z)), [])
  const pos: number[] = []
  for (const t of tris) {
    // keep the normal pointing up whatever the winding
    const [a, b, c] = t.map((i) => poly[i])
    const up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0
    for (const p of up ? [a, b, c] : [a, c, b]) pos.push(p[0], y, p[1])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

/** Mansard: sloped ring from the wall top up to an inset flat roof, plus the flat cap. */
function mansardRoof(poly: V2[], y1: number, rise: number, d: number) {
  const top = inset(poly, d)
  const pos: number[] = []
  const uv: number[] = []
  let u = 0
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length
    const a = poly[i], c = poly[j], ta = top[i], tc = top[j]
    const L = Math.hypot(c[0] - a[0], c[1] - a[1])
    pos.push(a[0], y1, a[1], c[0], y1, c[1], tc[0], y1 + rise, tc[1], a[0], y1, a[1], tc[0], y1 + rise, tc[1], ta[0], y1 + rise, ta[1])
    uv.push(u / 4, 0, (u + L) / 4, 0, (u + L) / 4, 1, u / 4, 0, (u + L) / 4, 1, u / 4, 1)
    u += L
  }
  const ring = new THREE.BufferGeometry()
  ring.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  ring.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  ring.computeVertexNormals()
  return { ring, cap: flatCap(top, y1 + rise) }
}

/** Principal axes of a footprint: centre, long axis e1, e2 = e1 x up, and half extents along each. */
function axes(poly: V2[]) {
  const [cx, cz] = centroidOf(poly.flat())
  let xx = 0, xz = 0, zz = 0
  for (const [x, z] of poly) {
    xx += (x - cx) ** 2
    xz += (x - cx) * (z - cz)
    zz += (z - cz) ** 2
  }
  const ang = 0.5 * Math.atan2(2 * xz, xx - zz)
  const e1 = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang))
  const e2 = new THREE.Vector3().crossVectors(e1, new THREE.Vector3(0, 1, 0))
  let a1 = 0, a2 = 0
  for (const [x, z] of poly) {
    a1 = Math.max(a1, Math.abs((x - cx) * e1.x + (z - cz) * e1.z))
    a2 = Math.max(a2, Math.abs((x - cx) * e2.x + (z - cz) * e2.z))
  }
  return { c: new THREE.Vector3(cx, 0, cz), e1, e2, a1, a2 }
}

const UP = new THREE.Vector3(0, 1, 0)
/** Place a geometry in a local frame: local x along `ex`, y up, local z along ex x up; origin `o`. */
function placed(g: THREE.BufferGeometry, o: THREE.Vector3, ex: THREE.Vector3) {
  const x = ex.clone().setY(0).normalize()
  const z = new THREE.Vector3().crossVectors(x, UP)
  return g.applyMatrix4(new THREE.Matrix4().makeBasis(x, UP, z).setPosition(o.x, 0, o.z))
}

function nearestSample(m: Monaco, x: number, z: number) {
  let best = 0, bd = Infinity
  const P = m.track.pts
  for (let i = 0; i < P.length; i++) {
    const d = (P[i].x - x) ** 2 + (P[i].z - z) ** 2
    if (d < bd) {
      bd = d
      best = i
    }
  }
  return best
}

// ---------------------------------------------------------------- the landmarks

function hotelDeParis(parts: Parts, m: Monaco, poly: V2[], base: number) {
  const [cx, cz] = centroidOf(poly.flat())
  const top = m.track.pts[nearestSample(m, cx, cz)].y + 26
  const facadeFrom = top - 30
  // rusticated plinth where the hill drops away, then the 30 m Belle Époque facade
  if (facadeFrom > base) parts.add('stone', walls(poly, base - 2, facadeFrom, 8, 4))
  parts.add('hotel', walls(poly, Math.min(Math.max(base - 2, facadeFrom), top - 4), top, 12))
  const { ring, cap } = mansardRoof(poly, top, 5, 3.5)
  parts.add('slate', ring)
  parts.add('slate', cap)
  // the rotunda on the corner facing Casino Square, under a verdigris dome
  const sq = { x: 545, z: -470 }
  let corner = poly[0]
  for (const p of poly) if (Math.hypot(p[0] - sq.x, p[1] - sq.z) < Math.hypot(corner[0] - sq.x, corner[1] - sq.z)) corner = p
  const r = 8
  const drumH = top + 4 - facadeFrom
  const drum = new THREE.CylinderGeometry(r, r, drumH, 28, 1, true)
  const uv = drum.getAttribute('uv') as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 4)
  drum.translate(corner[0], facadeFrom + drumH / 2, corner[1])
  parts.add('hotel', drum)
  const dome = new THREE.SphereGeometry(r + 0.6, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2)
  dome.scale(1, 1.25, 1)
  dome.translate(corner[0], top + 4, corner[1])
  parts.add('verdigris', dome)
  const domeTop = top + 4 + (r + 0.6) * 1.25
  const lantern = new THREE.CylinderGeometry(1.4, 1.6, 3.2, 12)
  lantern.translate(corner[0], domeTop + 1.4, corner[1])
  parts.add('white', lantern)
  const spire = new THREE.ConeGeometry(1.6, 3, 12)
  spire.translate(corner[0], domeTop + 4.5, corner[1])
  parts.add('verdigris', spire)
}

function casino(parts: Parts, m: Monaco, poly: V2[], base: number) {
  const ax = axes(poly)
  const ti = nearestSample(m, ax.c.x, ax.c.z)
  const top = m.track.pts[ti].y + 19
  const facadeFrom = top - 22
  if (facadeFrom > base) parts.add('stone', walls(poly, base - 2, facadeFrom, 8, 4))
  parts.add('casino', walls(poly, Math.min(Math.max(base - 2, facadeFrom), top - 4), top, 10))
  const { ring, cap } = mansardRoof(poly, top, 4.5, 3)
  parts.add('copper', ring)
  parts.add('copper', cap)

  // the square-facing front: the long side nearest the track
  const P = m.track.pts
  const toTrack = new THREE.Vector3(P[ti].x - ax.c.x, 0, P[ti].z - ax.c.z)
  const out = ax.e2.clone().multiplyScalar(Math.sign(toTrack.dot(ax.e2)) || 1)
  const front = ax.c.clone().addScaledVector(out, ax.a2 - 3)
  // local frame for front features: x along the facade, z pointing out to the square
  const along = new THREE.Vector3().crossVectors(UP, out) // so that along x up = out
  for (const s of [-1, 1]) {
    const o = front.clone().addScaledVector(ax.e1, s * 19)
    const tH = top + 15 - facadeFrom
    const body = new THREE.BoxGeometry(10, tH, 10)
    body.translate(0, facadeFrom + tH / 2, 0)
    parts.add('casino', placed(body, o, along))
    const ledge = new THREE.BoxGeometry(11.4, 1.2, 11.4)
    ledge.translate(0, top + 15, 0)
    parts.add('stone', placed(ledge, o, along))
    const roof = new THREE.ConeGeometry(7.6, 9, 4, 1)
    roof.rotateY(Math.PI / 4)
    roof.translate(0, top + 15.6 + 4.5, 0)
    parts.add('verdigris', placed(roof, o, along))
    const finial = new THREE.CylinderGeometry(0.25, 0.6, 4, 8)
    finial.translate(0, top + 15.6 + 11, 0)
    parts.add('gold', placed(finial, o, along))
  }
  // central pavilion, stepped forward, with pediment and clock
  const pc = front.clone().addScaledVector(out, 2)
  const pavH = top + 5 - facadeFrom
  const pav = new THREE.BoxGeometry(18, pavH, 5)
  pav.translate(0, facadeFrom + pavH / 2, 0)
  parts.add('casino', placed(pav, pc, along))
  const tri = new THREE.Shape([new THREE.Vector2(-10, 0), new THREE.Vector2(10, 0), new THREE.Vector2(0, 4.5)])
  const ped = new THREE.ExtrudeGeometry(tri, { depth: 5.4, bevelEnabled: false })
  ped.translate(0, top + 5, -2.7)
  parts.add('stone', placed(ped, pc, along))
  const face = new THREE.CircleGeometry(1.9, 32)
  face.translate(0, top + 1.5, 2.56)
  parts.add('white', placed(face, pc, along))
  const bezel = new THREE.RingGeometry(1.9, 2.4, 32)
  bezel.translate(0, top + 1.5, 2.57)
  parts.add('gold', placed(bezel, pc, along))
}

function fairmont(parts: Parts, poly: V2[], base: number) {
  const top = base + 24
  parts.add('fairmont', walls(poly, base - 1, top, 16, 9.6))
  // roof: a white parapet and a pale terrace
  parts.add('white', walls(poly, top, top + 1.1, 16))
  parts.add('white', flatCap(poly, top + 0.2))
}

/** Stade Nautique Rainier III: tiled deck, lane ropes, diving platform, starting blocks, pool house. */
function pool(parts: Parts, m: Monaco) {
  const piscine = m.track.corners.find((c) => c.name === 'Piscine')
  if (!piscine) return
  const pc = m.track.pts[piscine.i]
  let best: V2[] | null = null
  let bd = Infinity
  for (const p of m.pools) {
    const poly = toPoly(p)
    const [x, z] = centroidOf(p)
    const d = Math.hypot(x - pc.x, z - pc.z)
    if (d < bd && axes(poly).a1 > 15) {
      bd = d
      best = poly
    }
  }
  if (!best || bd > 160) return
  const poly = best
  const ax = axes(poly)
  const water = m.heightAt(ax.c.x, ax.c.z)
  const deckY = water + 0.35
  const o = ax.c
  // deck: a tiled slab around the pool with the pool cut out
  const half1 = ax.a1 + 6
  const half2 = ax.a2 + 6
  const shape = new THREE.Shape()
  ;[
    [-half1, -half2],
    [half1, -half2],
    [half1, half2],
    [-half1, half2],
  ].forEach(([a, b], k) => {
    const x = o.x + ax.e1.x * a + ax.e2.x * b
    const z = o.z + ax.e1.z * a + ax.e2.z * b
    if (k) shape.lineTo(x, -z)
    else shape.moveTo(x, -z)
  })
  shape.holes.push(new THREE.Path(poly.map(([x, z]) => new THREE.Vector2(x, -z))))
  const deck = new THREE.ShapeGeometry(shape)
  deck.rotateX(-Math.PI / 2) // shape y (= -z) maps back to world z
  deck.translate(0, deckY, 0)
  const p = deck.getAttribute('position') as THREE.BufferAttribute
  const uv = deck.getAttribute('uv') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 8, p.getZ(i) / 8)
  parts.add('deck', deck)
  // coping: the pool's inner wall down to the water
  parts.add('white', walls([...poly].reverse(), water - 0.4, deckY, 4))

  // lane ropes along the long axis
  const lanes = 8
  for (let k = 1; k < lanes; k++) {
    const off = -ax.a2 + (2 * ax.a2 * k) / lanes
    const rope = new THREE.PlaneGeometry(2 * ax.a1 - 1.5, 0.18)
    rope.rotateX(-Math.PI / 2)
    const u = rope.getAttribute('uv') as THREE.BufferAttribute
    for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * ax.a1)
    rope.translate(0, water + 0.12, off)
    parts.add('rope', placed(rope, o, ax.e1))
  }
  // starting blocks at one end
  for (let k = 0; k < lanes; k++) {
    const off = -ax.a2 + (2 * ax.a2 * (k + 0.5)) / lanes
    const blk = new THREE.BoxGeometry(0.6, 0.7, 0.6)
    blk.translate(-ax.a1 - 0.8, deckY + 0.35, off)
    parts.add('white', placed(blk, o, ax.e1))
  }
  // diving tower beyond the other end
  const col = new THREE.BoxGeometry(1.4, 10.5, 3)
  col.translate(ax.a1 + 4.6, deckY + 5.25, 0)
  parts.add('concrete', placed(col, o, ax.e1))
  for (const [h, reach, w] of [
    [3, 4, 2.4],
    [5, 5, 2.4],
    [7.5, 6, 2.6],
    [10, 7, 3],
  ]) {
    const slab = new THREE.BoxGeometry(reach, 0.4, w)
    slab.translate(ax.a1 + 5.3 - reach / 2, deckY + h, 0)
    parts.add('concrete', placed(slab, o, ax.e1))
  }
  // pool house along one long side: white with a blue band
  const house = new THREE.BoxGeometry(2 * ax.a1 + 4, 6, 7)
  house.translate(0, deckY + 3, ax.a2 + 6 + 3.5)
  parts.add('white', placed(house, o, ax.e1))
  const band = new THREE.BoxGeometry(2 * ax.a1 + 4.2, 0.9, 7.2)
  band.translate(0, deckY + 5, ax.a2 + 6 + 3.5)
  parts.add('blue', placed(band, o, ax.e1))
}

// tunnel structure: ceiling height (matches geometry.ts), roof slab depth, half-width to the piers' outer faces
const TUN_H = 7
const TUN_DECK = 1.6
const TUN_PIER_W = 8
const tunOff = () => TRACK_W / 2 + 1.2
const tunHalf = () => tunOff() + TUN_PIER_W

/** One quad (a b c d, in order round its edge), wound so its normal points along `want`. */
function quad(pos: number[], uv: number[], q: THREE.Vector3[], uvs: number[][], want: THREE.Vector3) {
  const n = new THREE.Vector3().subVectors(q[1], q[0]).cross(new THREE.Vector3().subVectors(q[2], q[0]))
  const order = n.dot(want) >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]
  for (const k of order) {
    pos.push(q[k].x, q[k].y, q[k].z)
    uv.push(uvs[k][0], uvs[k][1])
  }
}
const geoOf = (pos: number[], uv: number[]) => {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  return g
}

/** The roof over the tunnel: a paved terrace between stone retaining walls with a white parapet, so the
 *  ground lifted over the tunnel (data.ts) reads as a built deck instead of a bare grey hump. */
function tunnelDeck(parts: Parts, m: Monaco) {
  const W = tunHalf()
  const top: number[] = [], topUv: number[] = []
  const wall: number[] = [], wallUv: number[] = []
  const rail: number[] = [], railUv: number[] = []
  const side = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  const STEP = 2
  for (const [a, b] of m.track.tunnel) {
    const rows: { l: THREE.Vector3; r: THREE.Vector3; y: number; lb: number; rb: number; s: THREE.Vector3; u: number }[] = []
    let u = 0
    for (let i = a; i <= b; i += STEP) {
      const k = Math.min(i, b)
      const p = m.track.pts[k]
      sideOf(m.track.tans[k], side)
      const y = p.y + TUN_H + TUN_DECK
      const l = p.clone().addScaledVector(side, -W)
      const r = p.clone().addScaledVector(side, W)
      const lb = Math.min(p.y - 1.5, m.heightAt(l.x, l.z) - 1)
      const rb = Math.min(p.y - 1.5, m.heightAt(r.x, r.z) - 1)
      if (rows.length) u += p.distanceTo(m.track.pts[Math.max(a, k - STEP)])
      rows.push({ l: l.setY(y), r: r.setY(y), y, lb, rb, s: side.clone(), u })
      if (k === b) break
    }
    for (let j = 0; j + 1 < rows.length; j++) {
      const A = rows[j], B = rows[j + 1]
      // terrace paving (stone slabs ~1.2 m)
      quad(top, topUv, [A.l, A.r, B.r, B.l], [[0, A.u / 5], [(2 * W) / 5, A.u / 5], [(2 * W) / 5, B.u / 5], [0, B.u / 5]], up)
      for (const [s, pa, pb, ba, bb] of [
        [-1, A.l, B.l, A.lb, B.lb],
        [1, A.r, B.r, A.rb, B.rb],
      ] as [number, THREE.Vector3, THREE.Vector3, number, number][]) {
        const out = A.s.clone().multiplyScalar(s)
        // retaining wall from below ground up to the terrace
        quad(
          wall,
          wallUv,
          [new THREE.Vector3(pa.x, ba, pa.z), new THREE.Vector3(pb.x, bb, pb.z), pb.clone(), pa.clone()],
          [[A.u / 6, ba / 3], [B.u / 6, bb / 3], [B.u / 6, B.y / 3], [A.u / 6, A.y / 3]],
          out,
        )
        // parapet, set just inside the wall
        const ia = pa.clone().addScaledVector(A.s, -s * 0.15)
        const ib = pb.clone().addScaledVector(B.s, -s * 0.15)
        quad(
          rail,
          railUv,
          [ia, ib, ib.clone().setY(ib.y + 1.05), ia.clone().setY(ia.y + 1.05)],
          [[0, 0], [1, 0], [1, 1], [0, 1]],
          out,
        )
      }
    }
  }
  parts.add('stone', geoOf(top, topUv))
  parts.add('stone', geoOf(wall, wallUv))
  parts.add('white', geoOf(rail, railUv))
}

/** Tunnel mouths: concrete piers and a lintel flush with the terrace above; a canopy over the exit. */
function portals(parts: Parts, m: Monaco) {
  const TOFF = tunOff()
  const H = TUN_H
  const side = new THREE.Vector3()
  for (const [a, b] of m.track.tunnel) {
    for (const [i, entry] of [
      [a, true],
      [b, false],
    ] as [number, boolean][]) {
      const p = m.track.pts[i]
      const t = m.track.tans[i]
      sideOf(t, side)
      const lintel = TUN_DECK
      const pierW = TUN_PIER_W
      const pierH = H + lintel + 1.5
      for (const s of [-1, 1]) {
        const pier = new THREE.BoxGeometry(pierW, pierH, 2.4)
        pier.translate(s * (TOFF + pierW / 2), p.y - 1.5 + pierH / 2, 0)
        parts.add('concrete', placed(pier, p, side))
      }
      const beam = new THREE.BoxGeometry(2 * TOFF + 0.2, lintel, 2.4)
      beam.translate(0, p.y + H + lintel / 2, 0)
      parts.add('concrete', placed(beam, p, side))
      if (!entry) {
        // the exit's slab reaching out over the road toward the harbour
        const canopy = new THREE.BoxGeometry(2 * TOFF + 2 * pierW, 0.9, 7)
        canopy.translate(0, p.y + H + lintel - 0.45, 0)
        parts.add('concrete', placed(canopy, p.clone().addScaledVector(t, 4.5), side))
      }
    }
  }
}

function buildLandmarks(m: Monaco) {
  const parts = new Parts()
  const found: Partial<Record<LandmarkId, { poly: V2[]; base: number }>> = {}
  for (const b of m.buildings) {
    const id = landmarkAt(b.p)
    if (id && !found[id]) found[id] = { poly: toPoly(b.p), base: b.b }
  }
  if (found.hotelDeParis) hotelDeParis(parts, m, found.hotelDeParis.poly, found.hotelDeParis.base)
  if (found.casino) casino(parts, m, found.casino.poly, found.casino.base)
  if (found.fairmont) fairmont(parts, found.fairmont.poly, found.fairmont.base)
  pool(parts, m)
  tunnelDeck(parts, m)
  portals(parts, m)
  return parts.merged()
}

export default function Landmarks({ m, cast }: { m: Monaco; cast: boolean }) {
  const mats = useMaterials()
  const meshes = useMemo(() => buildLandmarks(m), [m])
  return (
    <>
      {meshes.map(([k, g]) => (
        <mesh key={k} geometry={g} material={mats[k]} castShadow={cast} receiveShadow />
      ))}
    </>
  )
}
