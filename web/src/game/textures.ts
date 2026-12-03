import * as THREE from 'three'

const FONT = '"Arial Black", "Helvetica Neue", Arial, sans-serif'

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number, size: number, weight = '900') {
  let s = size
  ctx.font = `${weight} ${s}px ${FONT}`
  while (ctx.measureText(text).width > maxW && s > 10) {
    s -= 2
    ctx.font = `${weight} ${s}px ${FONT}`
  }
}

function toTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/** Trackside billboard: corner tag, big stat, title and subtitle. */
export function billboardTexture(opts: {
  corner: string
  stat: string
  title: string
  sub: string
  accent: string
}): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 512
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#111318'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.fillStyle = opts.accent
  ctx.fillRect(0, 0, 28, c.height)
  ctx.fillRect(0, c.height - 18, c.width, 18)

  ctx.fillStyle = opts.accent
  ctx.font = `900 54px ${FONT}`
  ctx.fillText(opts.corner, 70, 96)

  ctx.fillStyle = '#f4f1ea'
  fitText(ctx, opts.stat, c.width - 140, 118)
  ctx.fillText(opts.stat, 70, 250)

  ctx.fillStyle = '#ffffff'
  fitText(ctx, opts.title.toUpperCase(), c.width - 140, 62)
  ctx.fillText(opts.title.toUpperCase(), 70, 360)

  ctx.fillStyle = 'rgba(244,241,234,0.7)'
  ctx.font = `600 30px Arial, sans-serif`
  fitText(ctx, opts.sub, c.width - 140, 30, '600')
  ctx.fillText(opts.sub, 70, 430)
  return toTexture(c)
}

/** Simple centred sign, e.g. the gantry banner or garage door labels. */
export function signTexture(text: string, bg: string, fg: string, w = 1024, h = 256, size = 120): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = fg
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  fitText(ctx, text, w * 0.9, size)
  ctx.fillText(text, w / 2, h / 2 + 4)
  return toTexture(c)
}

/** Deterministic PRNG so every texture looks the same on each load. */
function rng(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

function speckle(ctx: CanvasRenderingContext2D, w: number, h: number, n: number, seed: number, colors: string[], size: [number, number]) {
  const r = rng(seed)
  for (let k = 0; k < n; k++) {
    ctx.fillStyle = colors[Math.floor(r() * colors.length)]
    const s = size[0] + r() * (size[1] - size[0])
    ctx.fillRect(r() * w, r() * h, s, s)
  }
}

function tiled(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = toTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.anisotropy = 8
  return tex
}

/**
 * Asphalt for the road ribbon (u = across the 16 m road, v = 10 m along it): aggregate speckle,
 * a darker rubbered racing line, painted white edge lines.
 */
export function asphaltTexture(): THREE.CanvasTexture {
  const w = 512
  const h = 512
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#3b3e47'
  ctx.fillRect(0, 0, w, h)
  speckle(ctx, w, h, 26000, 7, ['#2f323a', '#454953', '#4d515c', '#34373f', '#555a66'], [1, 2.4])
  // rubbered-in racing line, soft-edged
  const g = ctx.createLinearGradient(0, 0, w, 0)
  g.addColorStop(0.2, 'rgba(20,21,26,0)')
  g.addColorStop(0.42, 'rgba(20,21,26,0.32)')
  g.addColorStop(0.58, 'rgba(20,21,26,0.32)')
  g.addColorStop(0.8, 'rgba(20,21,26,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  // painted edge lines with a little wear
  const r = rng(11)
  for (const x of [0.025, 0.975]) {
    ctx.fillStyle = '#eceae3'
    ctx.fillRect(x * w - 6, 0, 12, h)
    ctx.fillStyle = 'rgba(59,62,71,0.55)'
    for (let k = 0; k < 220; k++) ctx.fillRect(x * w - 6 + r() * 12, r() * h, 1.5, 1.5)
  }
  return tiled(c)
}

/** Mottled lawn grass with faint mowing stripes, tiled over the ground plane. */
export function grassTexture(repeat = 220): THREE.CanvasTexture {
  const w = 256
  const c = document.createElement('canvas')
  c.width = w
  c.height = w
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#6fa95a'
  ctx.fillRect(0, 0, w, w)
  ctx.fillStyle = 'rgba(255,255,255,0.04)'
  ctx.fillRect(0, 0, w / 2, w)
  speckle(ctx, w, w, 9000, 3, ['#67a052', '#78b261', '#5f964c', '#82bb69', '#58893f'], [1, 3])
  return tiled(c, repeat, repeat)
}

/** Light run-off concrete. */
export function concreteTexture(): THREE.CanvasTexture {
  const w = 256
  const c = document.createElement('canvas')
  c.width = w
  c.height = w
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#c9ccd2'
  ctx.fillRect(0, 0, w, w)
  speckle(ctx, w, w, 6000, 5, ['#bfc2c9', '#d3d6db', '#b7bac1', '#dadce0'], [1, 2.5])
  ctx.fillStyle = 'rgba(160,165,175,0.35)'
  ctx.fillRect(0, 0, w, 2)
  return tiled(c)
}

/** Diagonal twill weave for the jeans. */
export function denimTexture(): THREE.CanvasTexture {
  const w = 128
  const c = document.createElement('canvas')
  c.width = w
  c.height = w
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#a9c4dd'
  ctx.fillRect(0, 0, w, w)
  ctx.strokeStyle = 'rgba(70,100,140,0.28)'
  ctx.lineWidth = 1.4
  for (let k = -w; k < w * 2; k += 4) {
    ctx.beginPath()
    ctx.moveTo(k, 0)
    ctx.lineTo(k + w, w)
    ctx.stroke()
  }
  speckle(ctx, w, w, 900, 9, ['rgba(255,255,255,0.35)', 'rgba(60,90,130,0.25)'], [1, 1.6])
  return tiled(c, 3, 3)
}

/** Chequered strip for the start/finish line. */
export function checkerTexture(cols = 16, rows = 2): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = cols * 32
  c.height = rows * 32
  const ctx = c.getContext('2d')!
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      ctx.fillStyle = (x + y) % 2 ? '#111318' : '#f4f1ea'
      ctx.fillRect(x * 32, y * 32, 32, 32)
    }
  }
  const tex = toTexture(c)
  tex.magFilter = THREE.NearestFilter
  return tex
}
