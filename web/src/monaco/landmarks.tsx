// Hand-built Monaco landmarks on their real OSM footprints: the Hôtel de Paris and the Casino on Casino
// Square, the Hôtel Hermitage above Massenet, the Fairmont over the tunnel, the Yacht Club on the harbour,
// the Stade Nautique pool by Piscine, the Tabac kiosk, both tunnel portals, the Chapelle Sainte-Dévote at
// the first corner, the Hôtel Métropole above the Casino gardens and the Le Mirabeau tower.
// Everything is procedural (canvas textures, merged geometry): about a dozen draw calls in all.
import { useMemo } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { TRACK_W, sideOf, type Monaco } from './data'
import { LANDMARK_SITES, centroidOf, landmarkAt, type LandmarkId } from './geometry'

type V2 = [number, number]
type MatKey = 'cafe' | 'awning' | 'parasol' | 'oneGlass' | 'portWall' | 'garden' | 'water' | 'spray' | 'hotel' | 'hermitage' | 'domeGlass' | 'yachtGlass' | 'kiosk' | 'tabacSign' | 'casino' | 'fairmont' | 'slate' | 'copper' | 'verdigris' | 'stone' | 'concrete' | 'deck' | 'white' | 'blue' | 'rope' | 'gold' | 'metropole' | 'chapel' | 'terracotta' | 'mirabeau'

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

/** Hôtel de Paris: cream Belle Époque stone, 3 bays per tile, whole facade height in v (0 = street).
 *  The Hermitage shares the vocabulary in its salmon-pink render. */
function hotelFacade(base = '#efe3c9', seed = 5) {
  const W = 512, H = 1024
  const [c, g] = canvas(W, H)
  plaster(g, W, H, base, seed)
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

/** Café de Paris: cream Belle Époque stucco over 12 m, three bays per tile. Tall arched brasserie windows
 *  on the ground floor (the 3D awnings sit just above them), dressed windows above, balustraded top. */
function cafeFacade() {
  const W = 512, H = 512
  const [c, g] = canvas(W, H)
  plaster(g, W, H, '#f2e5c9', 31)
  const Y = (v: number) => H * (1 - v)
  const bay = W / 3
  // ground floor: rusticated piers between arched glazed openings
  g.fillStyle = 'rgba(120,95,60,0.22)'
  for (let y = Y(0.33); y < H; y += 12) g.fillRect(0, y, W, 2)
  for (let b = 0; b < 3; b++) {
    const w = bay * 0.66
    const x = b * bay + (bay - w) / 2
    g.fillStyle = '#2f2a24'
    archTop(g, x - 4, Y(0.31), w + 8, Y(0) - Y(0.31))
    g.fill()
    archTop(g, x, Y(0.3), w, Y(0) - Y(0.3))
    g.save()
    g.clip()
    glass(g, x, Y(0.3), w, Y(0) - Y(0.3), true)
    // warm lit interior at table height
    g.fillStyle = 'rgba(255,190,110,0.28)'
    g.fillRect(x, Y(0.14), w, Y(0) - Y(0.14))
    g.restore()
  }
  cornice(g, Y(0.37), 14, W, '#eadcbd')
  // first floor
  for (let b = 0; b < 3; b++) {
    const w = bay * 0.38
    const x = b * bay + (bay - w) / 2
    const top = Y(0.7), bot = Y(0.44)
    g.fillStyle = '#faf3e3'
    g.fillRect(x - 9, top - 9, w + 18, bot - top + 14)
    glass(g, x, top, w, bot - top)
    g.fillStyle = '#e2d2b0'
    g.beginPath()
    g.moveTo(x - 14, top - 10)
    g.lineTo(x + w / 2, top - 30)
    g.lineTo(x + w + 14, top - 10)
    g.closePath()
    g.fill()
    // wrought-iron balconette
    g.strokeStyle = '#1d1d1d'
    g.lineWidth = 2
    g.strokeRect(x - 8, bot - 22, w + 16, 20)
    for (let k = x - 4; k < x + w + 8; k += 6) {
      g.beginPath()
      g.moveTo(k, bot - 22)
      g.lineTo(k, bot - 2)
      g.stroke()
    }
  }
  // pilasters between the bays
  g.fillStyle = 'rgba(255,255,255,0.22)'
  for (let b = 0; b <= 3; b++) g.fillRect(b * bay - 8, Y(0.8), 16, Y(0.38) - Y(0.8))
  cornice(g, Y(0.84), 18, W, '#e6d6b6')
  balustrade(g, Y(1), Y(0.87) - Y(1), W, '#efe3c7')
  return tex(c)
}

/** Café awning canvas: deep red with a cream pinstripe, u runs along the street (2 m per tile). */
function awningStripes() {
  const [c, g] = canvas(64, 16)
  g.fillStyle = '#9e1f24'
  g.fillRect(0, 0, 64, 16)
  g.fillStyle = '#b3282d'
  g.fillRect(0, 0, 32, 16)
  g.fillStyle = 'rgba(245,235,215,0.8)'
  g.fillRect(30, 0, 4, 16)
  g.fillRect(62, 0, 2, 16)
  return tex(c)
}

/** One Monte-Carlo: storey-height glazing behind slim white vertical fins (1.2 m pitch), u = 6 m. */
function oneGlass() {
  const W = 256, H = 128
  const [c, g] = canvas(W, H)
  const grd = g.createLinearGradient(0, 0, 0, H)
  grd.addColorStop(0, '#c4d3db')
  grd.addColorStop(0.5, '#7c8f9c')
  grd.addColorStop(1, '#46525d')
  g.fillStyle = grd
  g.fillRect(0, 0, W, H)
  g.fillStyle = 'rgba(255,240,215,0.18)'
  for (let k = 0; k < 4; k++) g.fillRect(17 + k * 61, 70, 22, 50)
  for (let x = 0; x < W; x += 51) {
    g.fillStyle = '#f7f6f2'
    g.fillRect(x, 0, 9, H)
    g.fillStyle = 'rgba(0,0,0,0.25)'
    g.fillRect(x + 9, 0, 4, H)
  }
  return tex(c)
}

/** Port Palace: pale stone piers framing full-height glass, one storey by 6 m per tile. */
function portWall() {
  const W = 256, H = 128
  const [c, g] = canvas(W, H)
  plaster(g, W, H, '#ece4d4', 41, 1500)
  for (let k = 0; k < 2; k++) {
    const x = 16 + k * 128
    const grd = g.createLinearGradient(0, 10, 0, H)
    grd.addColorStop(0, '#9db3c1')
    grd.addColorStop(0.5, '#4a5e6d')
    grd.addColorStop(1, '#2a3540')
    g.fillStyle = grd
    g.fillRect(x, 10, 96, H - 10)
    g.fillStyle = '#e9e6de'
    g.fillRect(x + 46, 10, 4, H - 10)
  }
  return tex(c)
}

/** Eiffel's winter-garden dome on the Hermitage: pale glass panes in a white iron lattice. */
function domeGlass() {
  const W = 256, H = 128
  const [c, g] = canvas(W, H)
  const grd = g.createLinearGradient(0, 0, 0, H)
  grd.addColorStop(0, '#c9dbe2')
  grd.addColorStop(1, '#7f98a6')
  g.fillStyle = grd
  g.fillRect(0, 0, W, H)
  g.fillStyle = '#f4f2ec'
  for (let x = 0; x < W; x += 16) g.fillRect(x, 0, 3, H)
  for (let y = 0; y < H; y += 16) g.fillRect(0, y, W, 2)
  return tex(c)
}

/** Yacht Club glazing: floor-to-ceiling blue-grey glass, slim white mullions every 1.6 m. */
function yachtGlass() {
  const W = 256, H = 128
  const [c, g] = canvas(W, H)
  const grd = g.createLinearGradient(0, 0, 0, H)
  grd.addColorStop(0, '#9fb6c4')
  grd.addColorStop(0.45, '#4f6676')
  grd.addColorStop(1, '#2b3946')
  g.fillStyle = grd
  g.fillRect(0, 0, W, H)
  g.fillStyle = 'rgba(255,255,255,0.12)'
  for (let k = 0; k < 6; k++) g.fillRect(k * 47, 0, 18, H)
  g.fillStyle = '#eef0ee'
  for (let x = 0; x < W; x += 32) g.fillRect(x, 0, 3, H)
  return tex(c)
}

/** The red tobacconist's diamond, lettered TABAC, on both faces. */
function tabacSign() {
  const W = 128, H = 128
  const [c, g] = canvas(W, H)
  g.fillStyle = '#c8202a'
  g.beginPath()
  g.moveTo(W / 2, 4)
  g.lineTo(W - 4, H / 2)
  g.lineTo(W / 2, H - 4)
  g.lineTo(4, H / 2)
  g.closePath()
  g.fill()
  g.fillStyle = '#ffffff'
  g.font = 'bold 26px sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText('TABAC', W / 2, H / 2 + 1)
  const t = tex(c)
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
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

/** Chapelle Sainte-Dévote: warm ochre render over a pale stone plinth, a narrow round-arched window with a
 *  stone surround. One tile is 6 m of wall over its full height. */
function chapelWall() {
  const W = 256, H = 256
  const [c, g] = canvas(W, H)
  plaster(g, W, H, '#e2c08c', 31, 3000)
  const Y = (v: number) => H * (1 - v)
  g.fillStyle = '#d9cfbb'
  g.fillRect(0, Y(0.14), W, Y(0) - Y(0.14))
  g.fillStyle = 'rgba(90,75,50,0.3)'
  for (let y = Y(0.14); y < H; y += 12) g.fillRect(0, y, W, 1.5)
  const x = W / 2 - 14, w = 28
  g.fillStyle = '#efe6d2'
  archTop(g, x - 7, Y(0.78), w + 14, Y(0.4) - Y(0.78))
  g.fill()
  archTop(g, x, Y(0.75), w, Y(0.42) - Y(0.75))
  g.save()
  g.clip()
  glass(g, x, Y(0.75), w, Y(0.42) - Y(0.75), true)
  g.restore()
  // eaves band with a shadow line under the roof
  g.fillStyle = '#efe6d2'
  g.fillRect(0, 0, W, 12)
  g.fillStyle = 'rgba(60,40,20,0.35)'
  g.fillRect(0, 12, W, 6)
  return tex(c)
}

/** Clay roof tiles in rows; 4 m per tile both ways. */
function terracottaTiles() {
  const W = 256, H = 256
  const [c, g] = canvas(W, H)
  const r = rand(41)
  g.fillStyle = '#a5502f'
  g.fillRect(0, 0, W, H)
  for (let x = 0; x < W; x += 16) {
    for (let y = 0; y < H; y += 24) {
      const k = r() * 0.25
      const grd = g.createLinearGradient(x, 0, x + 16, 0)
      grd.addColorStop(0, `rgba(60,25,10,${0.35 + k})`)
      grd.addColorStop(0.5, `rgba(255,190,150,${0.12 + k * 0.3})`)
      grd.addColorStop(1, `rgba(60,25,10,${0.35 + k})`)
      g.fillStyle = grd
      g.fillRect(x, y, 16, 23)
      g.fillStyle = 'rgba(40,15,5,0.4)'
      g.fillRect(x, y + 22, 16, 2)
    }
  }
  for (let k = 0; k < 2500; k++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,230,200,0.06)' : 'rgba(30,20,10,0.08)'
    g.fillRect(r() * W, r() * H, 2, 2)
  }
  return tex(c)
}

/** Le Mirabeau: dark glazing between thin mullions, blinds drawn in some bays; 6 m by one storey. */
function mirabeauGlass() {
  const W = 256, H = 128
  const [c, g] = canvas(W, H)
  const grd = g.createLinearGradient(0, 0, 0, H)
  grd.addColorStop(0, '#7f93a3')
  grd.addColorStop(0.5, '#3a4652')
  grd.addColorStop(1, '#262d35')
  g.fillStyle = grd
  g.fillRect(0, 0, W, H)
  g.fillStyle = '#d8d6cf'
  for (let x = 0; x < W; x += 64) g.fillRect(x, 0, 4, H)
  const r = rand(53)
  for (let x = 0; x < W; x += 64) {
    if (r() < 0.45) {
      g.fillStyle = 'rgba(225,215,195,0.75)'
      g.fillRect(x + 4, 0, 60, H * (0.2 + r() * 0.5))
    }
  }
  return tex(c)
}

function useMaterials() {
  return useMemo(() => {
    const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o })
    const mats: Record<MatKey, THREE.Material> = {
      hotel: std({ map: hotelFacade(), roughness: 0.8 }),
      cafe: std({ map: cafeFacade(), roughness: 0.8 }),
      awning: std({ map: awningStripes(), roughness: 0.9, side: THREE.DoubleSide }),
      parasol: std({ color: '#a8242a', roughness: 0.85, side: THREE.DoubleSide }),
      oneGlass: std({ map: oneGlass(), roughness: 0.15, metalness: 0.35 }),
      portWall: std({ map: portWall(), roughness: 0.4 }),
      garden: std({ color: '#5e7d43', roughness: 0.95 }),
      water: std({ color: '#4f8fa6', roughness: 0.06, metalness: 0.3 }),
      spray: std({ color: '#f4f8fa', roughness: 0.4, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }),
      hermitage: std({ map: hotelFacade('#efc8ae', 9), roughness: 0.8 }),
      domeGlass: std({ map: domeGlass(), roughness: 0.2, metalness: 0.05, side: THREE.DoubleSide }),
      yachtGlass: std({ map: yachtGlass(), roughness: 0.12, metalness: 0.4 }),
      kiosk: std({ color: '#2f5b45', roughness: 0.55 }),
      tabacSign: std({ map: tabacSign(), roughness: 0.5, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }),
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
      metropole: std({ map: hotelFacade('#f4eee3', 13), roughness: 0.8 }),
      chapel: std({ map: chapelWall(), roughness: 0.9 }),
      terracotta: std({ map: terracottaTiles(), roughness: 0.8, side: THREE.DoubleSide }),
      mirabeau: std({ map: mirabeauGlass(), roughness: 0.2, metalness: 0.3 }),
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
/** Footprint as points, wound so that walls() faces outward: walls() puts the front face on the left of
 *  each edge (+x edge gets a +z normal), so the footprint must run with negative signedArea. */
const toPoly = (flat: number[]): V2[] => {
  const out: V2[] = []
  for (let k = 0; k < flat.length; k += 2) out.push([flat[k], flat[k + 1]])
  if (out.length > 2 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop()
  return signedArea(out) > 0 ? out.reverse() : out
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

/** Move every edge inward by `d` metres (outward if negative), with mitred corners: unlike inset(), long
 *  thin footprints step back evenly on all sides. */
function offsetPoly(poly: V2[], d: number): V2[] {
  const s = signedArea(poly) >= 0 ? 1 : -1
  const n = poly.length
  const inward = (a: V2, c: V2): V2 => {
    const dx = c[0] - a[0], dz = c[1] - a[1]
    const L = Math.hypot(dx, dz) || 1
    return [(-dz / L) * s, (dx / L) * s]
  }
  return poly.map((p, i) => {
    const n1 = inward(poly[(i - 1 + n) % n], p)
    const n2 = inward(p, poly[(i + 1) % n])
    let mx = n1[0] + n2[0], mz = n1[1] + n2[1]
    const L = Math.hypot(mx, mz) || 1
    mx /= L
    mz /= L
    const k = d / Math.max(0.35, mx * n1[0] + mz * n1[1])
    return [p[0] + mx * k, p[1] + mz * k]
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
  // A raised cornice, a lighter string course and copper seams on the rotunda.
  for(const [level,width] of [[top+4,.34],[top+3.23,.16],[top-4,.21],[top-14,.16]]){
    const course=new THREE.TorusGeometry(r+.12,width,6,40)
    course.rotateX(Math.PI/2).translate(corner[0],level,corner[1])
    parts.add('stone',course)
  }
  for(let k=0;k<12;k++){
    const rib=new THREE.TorusGeometry(r+.64,.083,5,12,Math.PI/2)
    rib.scale(1,1.25,1).rotateY(k*Math.PI/6).translate(corner[0],top+4,corner[1])
    parts.add('copper',rib)
  }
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
  const clockY=top+1.5
  for(let k=0;k<12;k++){
    const mark=new THREE.BoxGeometry(.085,k%3===0?.36:.21,.06)
    mark.translate(0,1.59,0).rotateZ(k*Math.PI/6).translate(0,clockY,2.63)
    parts.add('blue',placed(mark,pc,along))
  }
  for(const [length,angle] of [[1.32,-Math.PI/3],[.89,.96]]){
    const hand=new THREE.BoxGeometry(.113,length,.065)
    hand.translate(0,length/2,0).rotateZ(angle).translate(0,clockY,2.72)
    parts.add('blue',placed(hand,pc,along))
  }
  // The three entrance bays share the pavilion's local basis.
  for(const x of [-7.5,-2.5,2.5,7.5]){
    const shaft=new THREE.CylinderGeometry(.32,.46,10,10).translate(x,top-12,2.98)
    parts.add('stone',placed(shaft,pc,along))
    for(const y of [top-17,top-7]){
      parts.add('white',placed(new THREE.BoxGeometry(1.17,.64,1.18).translate(x,y,2.98),pc,along))
    }
  }
  for(const x of [-5,0,5]){
    const arch=new THREE.TorusGeometry(2.5,.27,6,18,Math.PI).translate(x,top-7,2.99)
    parts.add('stone',placed(arch,pc,along))
    parts.add('gold',placed(new THREE.BoxGeometry(.55,.83,.59).translate(x,top-4.49,3.14),pc,along))
  }
}

function fairmont(parts: Parts, poly: V2[], base: number) {
  const top = base + 24
  parts.add('fairmont', walls(poly, base - 1, top, 16, 9.6))
  // roof: a white parapet and a pale terrace
  parts.add('white', walls(poly, top, top + 1.1, 16))
  parts.add('white', flatCap(poly, top + 0.2))
}

/** Hôtel Hermitage above Massenet: salmon Belle Époque fronts on a stone plinth, slate mansard, and
 *  Gustave Eiffel's glass winter-garden dome. */
function hermitage(parts: Parts, m: Monaco, poly: V2[], base: number) {
  const ax = axes(poly)
  const top = Math.max(base + 12, m.track.pts[nearestSample(m, ax.c.x, ax.c.z)].y + 17)
  const facadeFrom = top - 22
  if (facadeFrom > base) parts.add('stone', walls(poly, base - 2, facadeFrom, 8, 4))
  parts.add('hermitage', walls(poly, Math.min(Math.max(base - 2, facadeFrom), top - 4), top, 12))
  const { ring, cap } = mansardRoof(poly, top, 4, 2.6)
  parts.add('slate', ring)
  parts.add('slate', cap)
  // the winter garden: a shallow glass dome on an iron drum, set into the roof
  const r = Math.min(7, ax.a2 * 0.7)
  const drum = new THREE.CylinderGeometry(r, r, 2.2, 28, 1, true)
  drum.translate(ax.c.x, top + 4 + 1.1, ax.c.z)
  parts.add('white', drum)
  const dome = new THREE.SphereGeometry(r, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2)
  const uv = dome.getAttribute('uv') as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6, uv.getY(i) * 2)
  dome.scale(1, 0.7, 1)
  dome.translate(ax.c.x, top + 6.2, ax.c.z)
  parts.add('domeGlass', dome)
  const crown = new THREE.CylinderGeometry(0.6, 0.9, 1.4, 12)
  crown.translate(ax.c.x, top + 6.2 + r * 0.7 + 0.5, ax.c.z)
  parts.add('white', crown)
}

/** Yacht Club de Monaco on Quai Louis II: four decks stepping back like a liner, white slab edges with
 *  glass rails over full-height glazing, and a signal mast at the harbour end. */
function yachtClub(parts: Parts, poly: V2[], base: number) {
  const LV = 4.2
  const STEP = 2.6
  let roof = base
  for (let k = 0; k < 4; k++) {
    const y0 = base + k * LV
    const wallPoly = k ? offsetPoly(poly, k * STEP) : poly
    const deck = offsetPoly(poly, k * STEP - 1.4)
    parts.add('yachtGlass', walls(wallPoly, y0, y0 + LV - 0.55, 8))
    parts.add('white', walls(deck, y0 + LV - 0.55, y0 + LV, 4))
    parts.add('white', flatCap(deck, y0 + LV))
    parts.add('domeGlass', walls(offsetPoly(deck, 0.15), y0 + LV, y0 + LV + 1.05, 2))
    roof = y0 + LV
  }
  // the mast stands on the top deck at the end of the long axis that points out over the water
  const ax = axes(poly)
  const tip = ax.c.clone().addScaledVector(ax.e1, Math.max(0, ax.a1 - 3 * STEP - 4))
  const mast = new THREE.CylinderGeometry(0.16, 0.28, 16, 8)
  mast.translate(tip.x, roof + 8, tip.z)
  parts.add('white', mast)
  const yard = new THREE.CylinderGeometry(0.1, 0.1, 7, 6)
  yard.rotateZ(Math.PI / 2)
  placed(yard, tip, ax.e2)
  yard.translate(0, roof + 11, 0)
  parts.add('white', yard)
}

/** Flat ring between an outer and an inner outline at height y (slab tops seen from above). */
function ringTop(outer: V2[], inner: V2[], y: number) {
  const pos: number[] = []
  const uv: number[] = []
  const up = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i < outer.length; i++) {
    const j = (i + 1) % outer.length
    quad(
      pos,
      uv,
      [new THREE.Vector3(outer[i][0], y, outer[i][1]), new THREE.Vector3(outer[j][0], y, outer[j][1]), new THREE.Vector3(inner[j][0], y, inner[j][1]), new THREE.Vector3(inner[i][0], y, inner[i][1])],
      [[0, 0], [1, 0], [1, 1], [0, 1]],
      up,
    )
  }
  return geoOf(pos, uv)
}

/** A modern block storey by storey: glazing behind white slab edges that overhang by `out` metres, with a
 *  glass balustrade when the overhang is a usable balcony. */
function stacked(parts: Parts, poly: V2[], y0: number, y1: number, opts: { wall: MatKey; storey: number; tile: number; out: number; rail: boolean }) {
  const n = Math.max(2, Math.round((y1 - y0) / opts.storey))
  const st = (y1 - y0) / n
  const SLAB = 0.42
  const outer = offsetPoly(poly, -opts.out)
  const inner = offsetPoly(poly, 0.05)
  parts.add(opts.wall, walls(poly, y0, y1, opts.tile, st))
  for (let k = 1; k <= n; k++) {
    const y = y0 + k * st
    parts.add('white', walls(outer, y - SLAB, y, 3))
    parts.add('white', ringTop(outer, inner, y))
    parts.add('white', ringTop(outer, inner, y - SLAB))
    if (opts.rail && k < n) parts.add('domeGlass', walls(offsetPoly(outer, 0.12), y, y + 1.05, 2))
  }
  return y1
}

/** Café de Paris on Casino Square: two Belle Époque storeys, red awnings over the brasserie windows, a
 *  balustraded roof with a glass lantern, and the terrace of red parasols facing the Casino. */
function cafeDeParis(parts: Parts, m: Monaco, poly: V2[], base: number) {
  const ax = axes(poly)
  const ground = m.track.pts[nearestSample(m, ax.c.x, ax.c.z)].y
  const top = ground + 12
  if (base < ground - 1.5) parts.add('stone', walls(poly, base - 2, ground - 0.5, 8, 4))
  parts.add('cafe', walls(poly, ground - 0.5, top, 12))
  parts.add('stone', flatCap(poly, top - 0.4))
  // a glazed lantern over the central hall
  const lw = Math.min(14, ax.a1 * 0.5), ld = Math.min(8, ax.a2 * 0.5)
  const lantern: V2[] = [
    [-lw, -ld],
    [lw, -ld],
    [lw, ld],
    [-lw, ld],
  ].map(([u, v]) => [ax.c.x + ax.e1.x * u + ax.e2.x * v, ax.c.z + ax.e1.z * u + ax.e2.z * v] as V2)
  const ridge = new THREE.CylinderGeometry(ld, ld, 2 * lw, 4, 1, true, 0, Math.PI)
  ridge.rotateZ(Math.PI / 2)
  ridge.scale(1, 0.45, 1)
  ridge.translate(0, top + 2.4, 0)
  parts.add('domeGlass', walls(lantern, top - 0.4, top + 2.4, 3))
  parts.add('domeGlass', placed(ridge, ax.c, ax.e1))
  // awnings: a sloped canvas strip out from every street face, with a hanging valance
  const pos: number[] = [], uv: number[] = []
  const val: number[] = [], valUv: number[] = []
  const s = signedArea(poly) >= 0 ? 1 : -1
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], c = poly[(i + 1) % poly.length]
    const L = Math.hypot(c[0] - a[0], c[1] - a[1])
    if (L < 4) continue
    const nx = ((c[1] - a[1]) / L) * s, nz = (-(c[0] - a[0]) / L) * s // outward
    const ins = 0.6 / L
    const ax0 = a[0] + (c[0] - a[0]) * ins, az0 = a[1] + (c[1] - a[1]) * ins
    const cx0 = c[0] - (c[0] - a[0]) * ins, cz0 = c[1] - (c[1] - a[1]) * ins
    const yh = ground + 4.1, yl = ground + 3.2, D = 2.4
    const q = [
      new THREE.Vector3(ax0, yh, az0),
      new THREE.Vector3(cx0, yh, cz0),
      new THREE.Vector3(cx0 + nx * D, yl, cz0 + nz * D),
      new THREE.Vector3(ax0 + nx * D, yl, az0 + nz * D),
    ]
    quad(pos, uv, q, [[0, 0], [L / 2, 0], [L / 2, 1], [0, 1]], new THREE.Vector3(nx, 0.6, nz))
    quad(val, valUv, [q[3], q[2], q[2].clone().setY(yl - 0.35), q[3].clone().setY(yl - 0.35)], [[0, 0], [L / 2, 0], [L / 2, 0.3], [0, 0.3]], new THREE.Vector3(nx, 0, nz))
  }
  parts.add('awning', geoOf(pos, uv))
  parts.add('awning', geoOf(val, valUv))
  // the terrace: parasols in rows off the face that looks toward the Casino, clear of the road
  const casino = LANDMARK_SITES.casino
  const toC = new THREE.Vector3(casino.x - ax.c.x, 0, casino.z - ax.c.z).normalize()
  const onE1 = Math.abs(toC.dot(ax.e1)) > Math.abs(toC.dot(ax.e2))
  const dir = (onE1 ? ax.e1 : ax.e2).clone().multiplyScalar(Math.sign(toC.dot(onE1 ? ax.e1 : ax.e2)) || 1)
  const reach = onE1 ? ax.a1 : ax.a2
  const span = onE1 ? ax.a2 : ax.a1
  const along = new THREE.Vector3().crossVectors(dir, UP)
  for (let r = 0; r < 3; r++)
    for (let k = -6; k <= 6; k++) {
      if (Math.abs(k * 3.4) > span + 4) continue
      const o = ax.c.clone().addScaledVector(dir, reach + 4 + r * 3.6).addScaledVector(along, k * 3.4)
      if (m.track.nearest(o.x, o.z, TRACK_W / 2 + 3.5) >= 0 || m.isSea(o.x, o.z)) continue
      const y = m.heightAt(o.x, o.z)
      if (Math.abs(y - ground) > 2.5) continue
      const canopy = new THREE.ConeGeometry(1.5, 0.55, 8, 1, true)
      canopy.translate(o.x, y + 2.55, o.z)
      parts.add('parasol', canopy)
      const pole = new THREE.CylinderGeometry(0.035, 0.035, 2.4, 5)
      pole.translate(o.x, y + 1.2, o.z)
      parts.add('white', pole)
      const table = new THREE.CylinderGeometry(0.4, 0.4, 0.05, 10)
      table.translate(o.x, y + 0.75, o.z)
      parts.add('white', table)
    }
}

/** One Monte-Carlo's pavilions: rounded white blocks banded storey by storey, glazing behind fins, planted
 *  roof terraces. */
function oneMonteCarlo(parts: Parts, poly: V2[], base: number, top: number) {
  const y1 = stacked(parts, poly, base, top, { wall: 'oneGlass', storey: 3.6, tile: 6, out: 0.7, rail: false })
  parts.add('white', walls(offsetPoly(poly, -0.7), y1, y1 + 1.1, 3))
  parts.add('garden', flatCap(offsetPoly(poly, 1.2), y1 + 0.3))
  parts.add('white', flatCap(poly, y1 + 0.05))
}

/** Port Palace on the harbour: stone-and-glass front behind deep white balconies with glass rails. */
function portPalace(parts: Parts, poly: V2[], base: number, top: number) {
  const y1 = stacked(parts, poly, base, top, { wall: 'portWall', storey: 3.3, tile: 6, out: 1.6, rail: true })
  parts.add('white', flatCap(offsetPoly(poly, -1.6), y1))
  parts.add('concrete', walls(offsetPoly(poly, 3), y1, y1 + 2.6, 6))
  parts.add('concrete', flatCap(offsetPoly(poly, 3), y1 + 2.6))
}

/** Hôtel Métropole above the Casino gardens: a white Belle Époque palace of six storeys on a stone plinth
 *  where the ground falls away, under a grey slate mansard. */
function metropole(parts: Parts, m: Monaco, poly: V2[], base: number) {
  const ax = axes(poly)
  const ground = Math.max(base, m.heightAt(ax.c.x, ax.c.z))
  const top = ground + 24
  if (ground > base + 1) parts.add('stone', walls(poly, base - 2, ground, 8, 4))
  parts.add('metropole', walls(poly, Math.min(ground, base) - 0.5, top, 12))
  const { ring, cap } = mansardRoof(poly, top, 4.5, 3)
  parts.add('slate', ring)
  parts.add('slate', cap)
}

/** Chapelle Sainte-Dévote at the first corner: a small ochre Romanesque nave under a clay-tile gable, a
 *  round apse at one end and a square bell tower with a low tiled pyramid at the other. */
function sainteDevote(parts: Parts, poly: V2[], base: number) {
  const ax = axes(poly)
  const L = Math.max(8, ax.a1 * 2 - 2)
  const Wd = Math.max(6, Math.min(10, ax.a2 * 2 - 1))
  const eave = base + 8.5
  // local frame: x along the nave (e1), z across it
  const at = (g: THREE.BufferGeometry) => placed(g, ax.c, ax.e1)
  const scaleU = (g: THREE.BufferGeometry, sx: number, sy = 1) => {
    const uv = g.getAttribute('uv') as THREE.BufferAttribute
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy)
    return g
  }
  const nave = new THREE.BoxGeometry(L, eave - base + 2, Wd)
  const nrm = nave.getAttribute('normal') as THREE.BufferAttribute
  const nuv = nave.getAttribute('uv') as THREE.BufferAttribute
  for (let i = 0; i < nuv.count; i++) nuv.setX(i, (nuv.getX(i) * (Math.abs(nrm.getX(i)) > 0.5 ? Wd : L)) / 6)
  nave.translate(0, (eave + base - 2) / 2, 0)
  parts.add('chapel', at(nave))
  // gable roof: a triangular prism along the nave, overhanging a little
  const rise = Wd * 0.38
  const tri = new THREE.Shape([new THREE.Vector2(-Wd / 2 - 0.5, 0), new THREE.Vector2(Wd / 2 + 0.5, 0), new THREE.Vector2(0, rise)])
  const roof = scaleU(new THREE.ExtrudeGeometry(tri, { depth: L + 1, bevelEnabled: false }), 0.25, 0.25)
  roof.rotateY(Math.PI / 2) // the extrusion now runs along local x
  roof.translate(-(L + 1) / 2, eave, 0)
  parts.add('terracotta', at(roof))
  // rendered gable ends under the roof
  const gable = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-Wd / 2, 0), new THREE.Vector2(Wd / 2, 0), new THREE.Vector2(0, rise - 0.3)]))
  for (const s of [-1, 1]) {
    const g = gable.clone()
    g.rotateY((s * Math.PI) / 2)
    g.translate(s * (L / 2 + 0.01), eave, 0)
    parts.add('chapel', at(g))
  }
  // apse: a half drum on the +x end with a half cone of tiles (theta 0..PI is the +x half)
  const ar = Wd * 0.36
  const apse = scaleU(new THREE.CylinderGeometry(ar, ar, eave - base, 16, 1, true, 0, Math.PI), (Math.PI * ar) / 6)
  apse.translate(L / 2, (eave + base) / 2 - 1.2, 0)
  parts.add('chapel', at(apse))
  const apseRoof = scaleU(new THREE.ConeGeometry(ar + 0.4, rise * 0.8, 16, 1, true, 0, Math.PI), 1, 0.5)
  apseRoof.translate(L / 2, eave - 1.2 + rise * 0.4, 0)
  parts.add('terracotta', at(apseRoof))
  // bell tower over the -x end, on the +z side
  const tw = 4.2, th = 17
  const tx = -L / 2 + tw / 2 - 0.4, tz = Wd / 2 - tw / 2 + 0.6
  const tower = scaleU(new THREE.BoxGeometry(tw, th + 2, tw), tw / 6)
  tower.translate(tx, base - 2 + (th + 2) / 2, tz)
  parts.add('chapel', at(tower))
  const cap = new THREE.ConeGeometry(tw * 0.78, 2.6, 4, 1)
  cap.rotateY(Math.PI / 4)
  cap.translate(tx, base + th + 1.3, tz)
  parts.add('terracotta', at(cap))
  const cross = new THREE.BoxGeometry(0.12, 1.4, 0.12)
  cross.translate(tx, base + th + 3.3, tz)
  parts.add('white', at(cross))
  const bar = new THREE.BoxGeometry(0.7, 0.12, 0.12)
  bar.translate(tx, base + th + 3.5, tz)
  parts.add('white', at(bar))
}

/** Le Mirabeau above the corner it names: a tall 1970s tower, white continuous balconies with glass rails
 *  on every floor, and a plant room on the roof. */
function mirabeau(parts: Parts, poly: V2[], base: number, top: number) {
  const y1 = stacked(parts, poly, base, top, { wall: 'mirabeau', storey: 3, tile: 6, out: 1.3, rail: true })
  parts.add('white', flatCap(offsetPoly(poly, -1.3), y1))
  const plant = offsetPoly(poly, Math.min(5, axes(poly).a2 * 0.45))
  parts.add('concrete', walls(plant, y1, y1 + 3.2, 6))
  parts.add('concrete', flatCap(plant, y1 + 3.2))
}

/** Fontaine du Casino: round stone basin with a two-tier fountain in the gardens above the square. */
function casinoFountain(parts: Parts, m: Monaco) {
  const x = 508, z = -482
  if (m.track.nearest(x, z, 12) >= 0) return
  const y = m.heightAt(x, z)
  const R = 7
  const rim = new THREE.CylinderGeometry(R + 0.5, R + 0.5, 0.75, 48, 1, true)
  rim.translate(x, y + 0.3, z)
  parts.add('stone', rim)
  const lip = new THREE.RingGeometry(R - 0.1, R + 0.5, 48)
  lip.rotateX(-Math.PI / 2)
  lip.translate(x, y + 0.68, z)
  parts.add('stone', lip)
  const water = new THREE.CircleGeometry(R, 48)
  water.rotateX(-Math.PI / 2)
  water.translate(x, y + 0.5, z)
  parts.add('water', water)
  const ped = new THREE.CylinderGeometry(0.6, 0.9, 1.8, 16)
  ped.translate(x, y + 1.4, z)
  parts.add('stone', ped)
  const bowl = new THREE.SphereGeometry(2.2, 24, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)
  bowl.scale(1, 0.35, 1)
  bowl.translate(x, y + 2.5, z)
  parts.add('stone', bowl)
  const col = new THREE.CylinderGeometry(0.25, 0.35, 1.4, 12)
  col.translate(x, y + 3.2, z)
  parts.add('stone', col)
  const jet = new THREE.ConeGeometry(0.35, 2.6, 10, 1, true)
  jet.rotateX(Math.PI)
  jet.translate(x, y + 5, z)
  parts.add('spray', jet)
  const curtain = new THREE.CylinderGeometry(2.2, 2.6, 1.9, 24, 1, true)
  curtain.translate(x, y + 1.5, z)
  parts.add('spray', curtain)
}

/** The Tabac corner's kiosk: a green tobacconist's booth at the bend, with the red sign. */
function tabac(parts: Parts, m: Monaco) {
  const corner = m.track.corners.find((c) => c.name === 'Tabac')
  if (!corner) return
  const P = m.track.pts
  const i = corner.i
  const p = P[i]
  // outside of the bend: away from the chord midpoint of the samples either side
  const a = P[Math.max(0, i - 18)], b = P[Math.min(P.length - 1, i + 18)]
  const out = new THREE.Vector3(p.x - (a.x + b.x) / 2, 0, p.z - (a.z + b.z) / 2).normalize()
  let at: THREE.Vector3 | null = null
  // the outside is usually the harbour here, so fall back to the pavement on the inside; skip ground that
  // is water or well off the road's level
  for (const d of [TRACK_W / 2 + 7, TRACK_W / 2 + 10, -(TRACK_W / 2 + 3), -(TRACK_W / 2 + 5)]) {
    const q = p.clone().addScaledVector(out, d)
    if (!m.isSea(q.x, q.z) && Math.abs(m.heightAt(q.x, q.z) - p.y) < 1.5) {
      at = q
      break
    }
  }
  if (!at) return
  const y = m.heightAt(at.x, at.z)
  const t = m.track.tans[i]
  const booth = new THREE.BoxGeometry(3.4, 2.7, 2.4)
  booth.translate(0, y + 1.35, 0)
  parts.add('kiosk', placed(booth, at, t))
  const lid = new THREE.BoxGeometry(4, 0.25, 3)
  lid.translate(0, y + 2.85, 0)
  parts.add('white', placed(lid, at, t))
  const pole = new THREE.CylinderGeometry(0.06, 0.06, 1.6, 6)
  pole.translate(1.5, y + 3.7, 0)
  parts.add('white', placed(pole, at, t))
  // the diamond faces the cars coming into the corner
  const sign = new THREE.PlaneGeometry(1.4, 1.4)
  sign.rotateY(-Math.PI / 2)
  sign.translate(1.5, y + 4.4, 0)
  parts.add('tabacSign', placed(sign, at, t))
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

export function buildLandmarks(m: Monaco) {
  const parts = new Parts()
  const found: Partial<Record<LandmarkId, { poly: V2[]; base: number; top: number }>> = {}
  for (const b of m.buildings) {
    const id = landmarkAt(b.p)
    if (id && !found[id]) found[id] = { poly: toPoly(b.p), base: b.b, top: b.b + b.h }
  }
  if (found.hotelDeParis) hotelDeParis(parts, m, found.hotelDeParis.poly, found.hotelDeParis.base)
  if (found.casino) casino(parts, m, found.casino.poly, found.casino.base)
  if (found.fairmont) fairmont(parts, found.fairmont.poly, found.fairmont.base)
  if (found.hermitage) hermitage(parts, m, found.hermitage.poly, found.hermitage.base)
  if (found.yachtClub) yachtClub(parts, found.yachtClub.poly, found.yachtClub.base)
  tabac(parts, m)
  if (found.cafeDeParis) cafeDeParis(parts, m, found.cafeDeParis.poly, found.cafeDeParis.base)
  if (found.portPalace) portPalace(parts, found.portPalace.poly, found.portPalace.base, found.portPalace.top)
  if (found.metropole) metropole(parts, m, found.metropole.poly, found.metropole.base)
  if (found.sainteDevote) sainteDevote(parts, found.sainteDevote.poly, found.sainteDevote.base)
  if (found.mirabeau) mirabeau(parts, found.mirabeau.poly, found.mirabeau.base, found.mirabeau.top)
  for (const id of ['oneA', 'oneB', 'oneC', 'oneD', 'oneE', 'oneF', 'oneG'] as const) {
    const f = found[id]
    if (f) oneMonteCarlo(parts, f.poly, f.base, f.top)
  }
  casinoFountain(parts, m)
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
