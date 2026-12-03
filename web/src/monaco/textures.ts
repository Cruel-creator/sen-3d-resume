// Procedural canvas textures for the Monaco scene (no external image assets).
import * as THREE from 'three'

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!] as const
}

function rand(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

/**
 * Riviera façade: 4 bays x 4 floors per tile. White wall (tinted per building by vertex colour),
 * tall windows with louvred shutters, wrought-iron balconies, cornice lines.
 */
export function facadeTexture() {
  const [c, g] = canvas(512, 512)
  const r = rand(11)
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, 512, 512)
  // subtle plaster noise
  for (let k = 0; k < 9000; k++) {
    const v = 225 + Math.floor(r() * 30)
    g.fillStyle = `rgb(${v},${v},${v})`
    g.fillRect(r() * 512, r() * 512, 2, 2)
  }
  const bay = 128
  const floor = 128
  for (let fy = 0; fy < 4; fy++) {
    // cornice / string course
    g.fillStyle = 'rgba(120,110,95,0.35)'
    g.fillRect(0, fy * floor + 2, 512, 5)
    for (let bx = 0; bx < 4; bx++) {
      const x = bx * bay + 34
      const y = fy * floor + 24
      const w = 60
      const h = 86
      const open = r() > 0.45
      // glass
      const grd = g.createLinearGradient(0, y, 0, y + h)
      grd.addColorStop(0, '#3a4e5c')
      grd.addColorStop(1, '#1c2830')
      g.fillStyle = grd
      g.fillRect(x, y, w, h)
      g.fillStyle = 'rgba(255,255,255,0.12)'
      g.fillRect(x + 4, y + 4, w * 0.35, h - 8)
      // frame
      g.strokeStyle = '#efeae0'
      g.lineWidth = 4
      g.strokeRect(x, y, w, h)
      g.beginPath()
      g.moveTo(x + w / 2, y)
      g.lineTo(x + w / 2, y + h)
      g.stroke()
      // louvred shutters (classic Riviera green or grey)
      const shutter = r() > 0.35 ? '#5d7a5a' : '#8b9098'
      const sw = open ? 22 : w / 2
      const drawShutter = (sx: number) => {
        g.fillStyle = shutter
        g.fillRect(sx, y, sw, h)
        g.strokeStyle = 'rgba(0,0,0,0.25)'
        g.lineWidth = 1
        for (let ly = y + 4; ly < y + h; ly += 5) {
          g.beginPath()
          g.moveTo(sx + 2, ly)
          g.lineTo(sx + sw - 2, ly)
          g.stroke()
        }
      }
      if (open) {
        drawShutter(x - sw - 2)
        drawShutter(x + w + 2)
      } else if (r() > 0.5) {
        drawShutter(x)
        drawShutter(x + w / 2)
      }
      // balcony
      if (fy < 3 && r() > 0.3) {
        g.fillStyle = 'rgba(90,85,78,0.55)'
        g.fillRect(x - 8, y + h - 2, w + 16, 6)
        g.strokeStyle = '#2b2b2b'
        g.lineWidth = 2
        g.beginPath()
        g.moveTo(x - 8, y + h - 24)
        g.lineTo(x + w + 8, y + h - 24)
        g.stroke()
        for (let bx2 = x - 6; bx2 <= x + w + 6; bx2 += 6) {
          g.beginPath()
          g.moveTo(bx2, y + h - 24)
          g.lineTo(bx2, y + h - 2)
          g.stroke()
        }
      }
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/**
 * Asphalt (u across the road, v along it): aggregate grain, sealed cracks, oil stains and painted
 * white edge lines. Returns the colour map and a matching normal map built from the same grain.
 */
export function asphaltTexture() {
  const W = 512
  const H = 1024
  const r = rand(3)
  // height field: stones of a few sizes pressed into a fine matrix
  const h = new Float32Array(W * H)
  for (let k = 0; k < W * H; k++) h[k] = r() * 0.25
  for (let k = 0; k < 16000; k++) {
    const x = Math.floor(r() * W)
    const y = Math.floor(r() * H)
    const rad = r() < 0.93 ? 1 : 2
    const v = 0.4 + r() * 0.6
    for (let dy = -rad; dy <= rad; dy++)
      for (let dx = -rad; dx <= rad; dx++) {
        if (dx * dx + dy * dy > rad * rad + 1) continue
        h[((y + dy + H) % H) * W + ((x + dx + W) % W)] = v
      }
  }
  const [c, g] = canvas(W, H)
  const img = g.createImageData(W, H)
  for (let k = 0; k < W * H; k++) {
    const v = 66 + h[k] * 24
    img.data[k * 4] = v
    img.data[k * 4 + 1] = v + 1
    img.data[k * 4 + 2] = v + 4
    img.data[k * 4 + 3] = 255
  }
  g.putImageData(img, 0, 0)
  // sealed cracks: thin glossy-black tar lines wandering along and across the lane
  g.strokeStyle = 'rgba(16,16,18,0.75)'
  g.lineCap = 'round'
  for (let k = 0; k < 7; k++) {
    g.lineWidth = 2 + r() * 2.5
    let x = 60 + r() * (W - 120)
    let y = r() * H
    g.beginPath()
    g.moveTo(x, y)
    const across = r() < 0.4
    for (let s = 0; s < 14; s++) {
      x += across ? 14 + r() * 10 : (r() - 0.5) * 16
      y += across ? (r() - 0.5) * 12 : 12 + r() * 14
      g.lineTo(x, y)
    }
    g.stroke()
  }
  // oil and rubber stains
  for (let k = 0; k < 9; k++) {
    const x = 80 + r() * (W - 160)
    const y = r() * H
    const rad = 14 + r() * 40
    const grd = g.createRadialGradient(x, y, 0, x, y, rad)
    grd.addColorStop(0, 'rgba(18,18,20,0.32)')
    grd.addColorStop(1, 'rgba(18,18,20,0)')
    g.fillStyle = grd
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2)
  }
  // painted edge lines, slightly worn
  for (const x0 of [10, W - 24]) {
    g.fillStyle = '#e9e8e2'
    g.fillRect(x0, 0, 14, H)
    g.fillStyle = 'rgba(70,72,76,0.5)'
    for (let k = 0; k < 900; k++) g.fillRect(x0 + r() * 14, r() * H, 1.5, 1.5)
  }
  const map = new THREE.CanvasTexture(c)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8

  // normal map from the height field (painted lines stay flat)
  const [nc, ng] = canvas(W, H)
  const nimg = ng.createImageData(W, H)
  const at = (x: number, y: number) => h[((y + H) % H) * W + ((x + W) % W)]
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const k = y * W + x
      const line = x >= 10 && x < 24 ? 0.2 : x >= W - 24 && x < W - 10 ? 0.2 : 1
      const dx = (at(x + 1, y) - at(x - 1, y)) * 1.6 * line
      const dy = (at(x, y + 1) - at(x, y - 1)) * 2.2 * line
      const len = Math.hypot(dx, dy, 1)
      nimg.data[k * 4] = (-dx / len) * 127 + 128
      nimg.data[k * 4 + 1] = (dy / len) * 127 + 128
      nimg.data[k * 4 + 2] = (1 / len) * 127 + 128
      nimg.data[k * 4 + 3] = 255
    }
  ng.putImageData(nimg, 0, 0)
  const normal = new THREE.CanvasTexture(nc)
  normal.wrapS = normal.wrapT = THREE.RepeatWrapping
  normal.anisotropy = 8
  return { map, normal }
}

/** Red/white kerb blocks along v, with worn paint, tyre rubber and ridge shading across u. */
export function kerbTexture() {
  const [c, g] = canvas(128, 256)
  const r = rand(17)
  g.fillStyle = '#c9231c'
  g.fillRect(0, 0, 128, 128)
  g.fillStyle = '#ecebe5'
  g.fillRect(0, 128, 128, 128)
  // ridges: light crest, dark trough, repeating across the kerb
  for (let x = 0; x < 128; x += 16) {
    const grd = g.createLinearGradient(x, 0, x + 16, 0)
    grd.addColorStop(0, 'rgba(0,0,0,0.16)')
    grd.addColorStop(0.45, 'rgba(255,255,255,0.1)')
    grd.addColorStop(1, 'rgba(0,0,0,0.16)')
    g.fillStyle = grd
    g.fillRect(x, 0, 16, 256)
  }
  // chipped paint
  for (let k = 0; k < 1400; k++) {
    g.fillStyle = `rgba(${60 + r() * 30},${60 + r() * 30},${64 + r() * 30},${0.25 + r() * 0.4})`
    g.fillRect(r() * 128, r() * 256, 1 + r() * 2.5, 1 + r() * 2.5)
  }
  // tyre rubber where cars ride the inner edge
  const grd = g.createLinearGradient(0, 0, 128, 0)
  grd.addColorStop(0, 'rgba(20,20,22,0.42)')
  grd.addColorStop(0.55, 'rgba(20,20,22,0.08)')
  grd.addColorStop(1, 'rgba(20,20,22,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 128, 256)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** Diamond wire mesh for debris fencing (alpha). */
export function fenceTexture() {
  const [c, g] = canvas(64, 64)
  g.clearRect(0, 0, 64, 64)
  g.strokeStyle = 'rgba(200,205,210,0.9)'
  g.lineWidth = 2
  g.beginPath()
  g.moveTo(0, 32)
  g.lineTo(32, 0)
  g.lineTo(64, 32)
  g.lineTo(32, 64)
  g.closePath()
  g.stroke()
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/** Generic sponsor-free barrier board: white with a mint band and the circuit name. */
export function boardTexture(text: string) {
  const [c, g] = canvas(1024, 64)
  g.fillStyle = '#f4f4f0'
  g.fillRect(0, 0, 1024, 64)
  g.fillStyle = '#111318'
  g.font = '900 38px Arial Black, Arial, sans-serif'
  g.textBaseline = 'middle'
  for (let x = 20; x < 1024; x += 512) g.fillText(text, x, 34)
  g.fillStyle = '#3ccf9a'
  g.fillRect(0, 56, 1024, 8)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Tileable ripple normal map for the sea (sum of integer-frequency waves so it wraps cleanly). */
export function waterNormalTexture() {
  const N = 256
  const [c, g] = canvas(N, N)
  const r = rand(5)
  const waves = Array.from({ length: 14 }, () => ({
    fx: Math.round((r() - 0.5) * 16),
    fz: Math.round((r() - 0.5) * 16) || 1,
    ph: r() * Math.PI * 2,
    a: 0.4 + r(),
  }))
  const h = new Float32Array(N * N)
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      let v = 0
      for (const w of waves) v += (w.a * Math.sin(((w.fx * i + w.fz * j) / N) * Math.PI * 2 + w.ph)) / Math.hypot(w.fx, w.fz)
      h[j * N + i] = v
    }
  const img = g.createImageData(N, N)
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const dx = h[j * N + ((i + 1) % N)] - h[j * N + ((i - 1 + N) % N)]
      const dz = h[((j + 1) % N) * N + i] - h[((j - 1 + N) % N) * N + i]
      const nx = -dx * 2.2, nz = -dz * 2.2, ny = 1
      const L = Math.hypot(nx, ny, nz)
      const k = (j * N + i) * 4
      img.data[k] = ((nx / L) * 0.5 + 0.5) * 255
      img.data[k + 1] = ((nz / L) * 0.5 + 0.5) * 255
      img.data[k + 2] = ((ny / L) * 0.5 + 0.5) * 255
      img.data[k + 3] = 255
    }
  g.putImageData(img, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/** Modern Monaco tower: 4 bays x 4 floors of glazing behind continuous balcony slabs and glass rails. */
export function towerTexture() {
  const [c, g] = canvas(512, 512)
  const r = rand(29)
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, 512, 512)
  for (let fy = 0; fy < 4; fy++) {
    const y = fy * 128
    // recessed glazing band
    const grd = g.createLinearGradient(0, y + 20, 0, y + 108)
    grd.addColorStop(0, '#5b7383')
    grd.addColorStop(1, '#2a3a45')
    g.fillStyle = grd
    g.fillRect(0, y + 22, 512, 86)
    // mullions and the odd drawn blind
    for (let bx = 0; bx < 16; bx++) {
      const x = bx * 32
      g.fillStyle = '#d9d6cf'
      g.fillRect(x, y + 22, 3, 86)
      if (r() > 0.7) {
        g.fillStyle = r() > 0.5 ? '#e9e2d0' : '#c9c2b2'
        g.fillRect(x + 3, y + 22, 29, 30 + r() * 50)
      }
    }
    // sky reflection
    g.fillStyle = 'rgba(255,255,255,0.10)'
    g.fillRect(0, y + 22, 512, 20)
    // balcony slab + glass balustrade
    g.fillStyle = '#ffffff'
    g.fillRect(0, y + 108, 512, 20)
    g.fillStyle = 'rgba(0,0,0,0.18)'
    g.fillRect(0, y + 108, 512, 3)
    g.fillStyle = 'rgba(150,185,195,0.45)'
    g.fillRect(0, y + 84, 512, 24)
    g.fillStyle = 'rgba(40,40,40,0.6)'
    g.fillRect(0, y + 84, 512, 2)
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** Grandstand seating packed with spectators (u along the stand, v up the rake). */
export function crowdTexture() {
  const [c, g] = canvas(512, 256)
  const r = rand(77)
  g.fillStyle = '#8b9096'
  g.fillRect(0, 0, 512, 256)
  const shirts = ['#f4f1ea', '#d7261e', '#1d2a44', '#3ccf9a', '#f2c230', '#a99bf2', '#2f6fb5', '#111318', '#e86a2c']
  for (let row = 0; row < 16; row++) {
    const y = row * 16
    g.fillStyle = 'rgba(0,0,0,0.25)'
    g.fillRect(0, y + 14, 512, 2)
    for (let x = 2; x < 512; x += 6 + r() * 2) {
      if (r() < 0.12) continue
      g.fillStyle = shirts[Math.floor(r() * shirts.length)]
      g.fillRect(x, y + 6, 5, 8)
      g.fillStyle = ['#e8c0a0', '#c98e6b', '#8a5a3c', '#f0d2b8'][Math.floor(r() * 4)]
      g.fillRect(x + 1, y + 2, 3, 4)
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}
