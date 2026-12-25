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
 * Façade atlas: four street styles in a 2x2 atlas, each tile 4 bays x 4 floors with the ground floor at
 * the bottom (shops, cafés, arcades). Walls are white plaster so each building's vertex colour tints
 * them. Alongside the colour it paints a roughness atlas (glass glossy, plaster matte) and a height
 * atlas that becomes a normal map, so windows sit in real reveals and sills, cornices, shutters and
 * balconies stand proud and catch the low sun.
 * Styles: 0 Riviera shutters, 1 Belle Époque stone, 2 post-war blinds and slab balconies, 3 pastel
 * Italianate with pilasters. World.tsx samples it with `facadeUv` (upper floors cycle the top three rows).
 * Everything is drawn in 512-per-tile units; `res` 2 renders at 1024 per tile for strong GPUs.
 */
export function facadeAtlas(res: 1 | 2 = 1) {
  const S = 512
  const P = S * 2 * res
  const [c, g] = canvas(P, P)
  const [gc, k] = canvas(P, P)
  const [hc, h] = canvas(P, P)
  for (const ctx of [g, k, h]) ctx.setTransform(res, 0, 0, res, 0, 0)
  const r = rand(11)
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]
  const ro = (v: number) => {
    const n = Math.round(v * 255)
    return `rgb(${n},${n},${n})`
  }
  const ht = (v: number) => `rgb(${v},${v},${v})`
  /** colour + roughness (+ height, 128 = wall plane) rectangle */
  const box = (x: number, y: number, w: number, hh: number, col: string | CanvasGradient, rough: number, height?: number) => {
    g.fillStyle = col
    g.fillRect(x, y, w, hh)
    k.fillStyle = ro(rough)
    k.fillRect(x, y, w, hh)
    if (height !== undefined) {
      h.fillStyle = ht(height)
      h.fillRect(x, y, w, hh)
    }
  }
  /** height-only rectangle */
  const lift = (x: number, y: number, w: number, hh: number, height: number) => {
    h.fillStyle = ht(height)
    h.fillRect(x, y, w, hh)
  }
  /** colour-only shadow (depth cue) */
  const shade = (x: number, y: number, w: number, hh: number, a: number) => {
    g.fillStyle = `rgba(48,38,30,${a})`
    g.fillRect(x, y, w, hh)
  }
  const line = (x1: number, y1: number, x2: number, y2: number, col: string, rough: number, w = 2, height?: number) => {
    const ctxs: [CanvasRenderingContext2D, string][] = [[g, col], [k, ro(rough)]]
    if (height !== undefined) ctxs.push([h, ht(height)])
    for (const [ctx, s] of ctxs) {
      ctx.strokeStyle = s
      ctx.lineWidth = w
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.stroke()
    }
  }
  const path = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, hh: number, arch: boolean) => {
    ctx.beginPath()
    if (arch) {
      ctx.moveTo(x, y + hh)
      ctx.lineTo(x, y + w / 2)
      ctx.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0)
      ctx.lineTo(x + w, y + hh)
      ctx.closePath()
    } else ctx.rect(x, y, w, hh)
  }
  const glass = (x: number, y: number, w: number, hh: number, arch = false) => {
    // the reveal: a lit jamb on one side, a shadowed one on the other, recessed in height
    for (const [ctx, s] of [[g, '#d9d1c2'], [h, ht(96)]] as const) {
      ctx.fillStyle = s
      path(ctx, x - 3, y - 3, w + 6, hh + 3, arch)
      ctx.fill()
    }
    const grd = g.createLinearGradient(0, y, 0, y + hh)
    grd.addColorStop(0, '#4a5d6a')
    grd.addColorStop(0.45, '#25313a')
    grd.addColorStop(1, '#10161b')
    for (const [ctx, s] of [[g, grd], [k, ro(0.08)], [h, ht(52)]] as const) {
      ctx.fillStyle = s
      path(ctx, x, y, w, hh, arch)
      ctx.fill()
    }
    // Keep curtains, blind masks and jamb shadows inside the masonry arch.
    if (arch) for (const ctx of [g, k]) {
      ctx.save()
      path(ctx, x, y, w, hh, true)
      ctx.clip()
    }
    // a faint sky reflection streak across the pane
    g.fillStyle = 'rgba(190,205,215,0.10)'
    g.beginPath()
    g.moveTo(x, y + hh * 0.55)
    g.lineTo(x + w * 0.55, y)
    g.lineTo(x + w * 0.8, y)
    g.lineTo(x, y + hh * 0.85)
    g.closePath()
    g.fill()
    // what's behind the glass: a curtain, a half-drawn blind, or a plant on the sill
    const room = r()
    if (room < 0.35) box(x + (r() < 0.5 ? 0 : w * 0.62), y + hh * 0.15, w * 0.38, hh * 0.85, 'rgba(226,216,198,0.85)', 0.85)
    else if (room < 0.5) box(x, y + (arch ? w / 2 : 0), w, hh * (0.2 + r() * 0.5), 'rgba(214,206,190,0.9)', 0.8)
    else if (room < 0.58) {
      g.fillStyle = 'rgba(70,96,58,0.85)'
      g.beginPath()
      g.ellipse(x + w * 0.5, y + hh - 10, w * 0.3, 10, 0, Math.PI, 0)
      g.fill()
    }
    // soffit shadow inside the reveal and the shadowed jamb
    shade(x, y + (arch ? w / 2 : 0), w, 7, 0.45)
    shade(x, y, 4, hh, 0.3)
    if (arch) for (const ctx of [g, k]) ctx.restore()
  }
  const frame = (x: number, y: number, w: number, hh: number) => {
    line(x + w / 2, y + 4, x + w / 2, y + hh, '#ece7dc', 0.7, 3, 88)
    line(x, y + hh * 0.32, x + w, y + hh * 0.32, '#ece7dc', 0.7, 2, 88)
    line(x + 1, y, x + 1, y + hh, '#ece7dc', 0.7, 2, 88)
    line(x + w - 1, y, x + w - 1, y + hh, '#ece7dc', 0.7, 2, 88)
  }
  const sill = (x: number, y: number, w: number) => {
    box(x - 7, y, w + 14, 5, '#f4f0e8', 0.85, 214)
    box(x - 7, y, w + 14, 1.5, '#fffdf8', 0.85)
    shade(x - 7, y + 5, w + 14, 6, 0.26)
    g.fillStyle = 'rgba(90,80,66,0.07)' // rain streaks under the sill
    for (let s = 0; s < 4; s++) g.fillRect(x + r() * w, y + 11, 2 + r() * 3, 30 + r() * 60)
  }
  const shutters = (x: number, y: number, w: number, hh: number, col: string, open: boolean) => {
    const sw = open ? w * 0.48 : w / 2
    const at = open ? [x - sw - 3, x + w + 3] : [x, x + w / 2]
    for (const sx of at) {
      box(sx, y, sw, hh, col, 0.6, 172)
      // stile and rails, then louvres: each slat has a lit top edge and a dark underside
      box(sx, y, sw, 3, col, 0.6, 180)
      box(sx, y + hh - 3, sw, 3, col, 0.6, 180)
      box(sx, y + hh * 0.5 - 1.5, sw, 3, col, 0.6, 180)
      for (let ly = y + 5; ly < y + hh - 4; ly += 4.5) {
        g.fillStyle = 'rgba(255,255,255,0.13)'
        g.fillRect(sx + 2, ly, sw - 4, 1)
        g.fillStyle = 'rgba(0,0,0,0.26)'
        g.fillRect(sx + 2, ly + 2, sw - 4, 1.5)
        lift(sx + 2, ly + 2, sw - 4, 1.5, 150)
      }
      shade(sx + sw - 2, y, 2, hh, 0.25)
      // hinges and a stay on open shutters
      if (open) for (const hy of [y + hh * 0.15, y + hh * 0.82]) box(sx + (sx < x ? sw - 3 : 0), hy, 3, 3, '#2a2a26', 0.4, 190)
    }
  }
  const ironRail = (x: number, y: number, w: number, hh: number) => {
    line(x, y, x + w, y, '#24241f', 0.45, 3, 205)
    for (let bx = x + 3; bx < x + w; bx += 6) line(bx, y, bx, y + hh, '#2d2d28', 0.45, 1.5, 200)
    line(x, y + hh * 0.5, x + w, y + hh * 0.5, '#2d2d28', 0.45, 1.2, 200)
    // scrolls along the bottom rail
    g.strokeStyle = '#2d2d28'
    g.lineWidth = 1.2
    for (let bx = x + 6; bx < x + w - 6; bx += 12) {
      g.beginPath()
      g.arc(bx, y + hh * 0.75, 3, 0, Math.PI * 2)
      g.stroke()
    }
  }
  /** Stone console under a balcony slab. */
  const bracket = (x: number, y: number) => {
    for (const [ctx, s] of [[g, '#eee9de'], [h, ht(196)]] as const) {
      ctx.fillStyle = s
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + 7, y)
      ctx.lineTo(x + 5, y + 12)
      ctx.lineTo(x + 2, y + 12)
      ctx.closePath()
      ctx.fill()
    }
    shade(x + 5, y, 3, 13, 0.25)
  }
  /** Terracotta pots of geraniums along a balcony. */
  const flowers = (x: number, y: number, w: number) => {
    for (let px = x + 4; px < x + w - 6; px += 10 + r() * 6) {
      box(px, y - 7, 7, 7, '#a65a3a', 0.85, 200)
      const red = pick(['#c8312d', '#d9484a', '#e06a7a', '#b8262f'])
      for (let n = 0; n < 6; n++) {
        g.fillStyle = n < 3 ? '#4f7340' : red
        g.beginPath()
        g.arc(px + 3.5 + (r() - 0.5) * 9, y - 9 - r() * 6, 2 + r() * 1.5, 0, Math.PI * 2)
        g.fill()
      }
      lift(px - 1, y - 16, 9, 9, 190)
    }
  }
  /** A cornice with dentils: a projecting band, a row of small blocks and the shadow it throws. */
  const cornice = (x: number, y: number, w: number, deep: boolean) => {
    box(x, y, w, deep ? 9 : 6, '#f6f1e6', 0.9, 225)
    box(x, y, w, 1.5, '#fffdf8', 0.9)
    if (deep) for (let dx = x + 2; dx < x + w; dx += 7) box(dx, y + 9, 4, 4, '#efe9dc', 0.9, 205)
    shade(x, y + (deep ? 13 : 6), w, deep ? 7 : 5, 0.22)
  }
  const AWNINGS = ['#b8322a', '#2f5d3a', '#22324f', '#c08a2e', '#6b2d3d', '#3e6b78']
  // plaster grain tiles: warm grey specks on white for colour, a faint matching bump for height
  const grain = (() => {
    const N = 256
    const [col, cg] = canvas(N, N)
    const [hgt, hg] = canvas(N, N)
    const ci = cg.createImageData(N, N), hi = hg.createImageData(N, N)
    const blob = res === 2 ? 2 : 1 // keep the specks about the same size in metres
    for (let y = 0; y < N; y += blob)
      for (let x = 0; x < N; x += blob) {
        const speck = r() < 0.14
        const t = speck ? 226 + Math.floor(r() * 29) : 255
        const hv = speck ? 125 + Math.floor(r() * 7) : 128
        for (let yy = y; yy < y + blob; yy++)
          for (let xx = x; xx < x + blob; xx++) {
            const i = (yy * N + xx) * 4
            ci.data[i] = ci.data[i + 1] = t
            ci.data[i + 2] = t - (speck ? 2 : 0)
            ci.data[i + 3] = 255
            hi.data[i] = hi.data[i + 1] = hi.data[i + 2] = hv
            hi.data[i + 3] = 255
          }
      }
    cg.putImageData(ci, 0, 0)
    hg.putImageData(hi, 0, 0)
    return { col, hgt }
  })()

  for (let v = 0; v < 4; v++) {
    const ox = (v % 2) * S
    const oy = Math.floor(v / 2) * S
    // plaster with grain, soft mottling and a little height noise (trowel marks)
    box(ox, oy, S, S, '#ffffff', 0.92, 128)
    // grain: one pre-made noise tile repeated in device pixels (far cheaper than thousands of dots)
    for (const [ctx, pat] of [[g, grain.col], [h, grain.hgt]] as const) {
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.fillStyle = ctx.createPattern(pat, 'repeat')!
      ctx.fillRect(ox * res, oy * res, S * res, S * res)
      ctx.restore()
    }
    for (let n = 0; n < 18; n++) {
      const x = ox + r() * S
      const y = oy + r() * S
      const rad = 30 + r() * 70
      const grd = g.createRadialGradient(x, y, 0, x, y, rad)
      grd.addColorStop(0, 'rgba(120,105,85,0.07)')
      grd.addColorStop(1, 'rgba(120,105,85,0)')
      g.fillStyle = grd
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2)
    }
    const shutterCol = v === 0 ? pick(['#56785a', '#5d7a5a', '#4f6d55']) : v === 1 ? '#8c939b' : v === 3 ? pick(['#6d8794', '#7d97a0']) : '#9a9a92'

    // upper floors: canvas rows 0..2 (row 2 sits right above the ground floor)
    for (let fl = 0; fl < 3; fl++) {
      const y = oy + fl * 128
      // string course / cornice at the floor line, with the shadow it throws
      if (v === 1) cornice(ox, y + 115, S, true)
      else if (v === 3) cornice(ox, y + 121, S, false)
      else shade(ox, y + 124, S, 3, 0.12)
      for (let b = 0; b < 4; b++) {
        const bx = ox + b * 128
        if (v === 3) {
          // pilasters between bays
          box(bx, y, 12, 128, '#f8f5ee', 0.9, 168)
          shade(bx + 12, y, 4, 128, 0.16)
        }
        if (v === 2) {
          // wide window with a roller blind, slab balcony with a steel rail, now and then an AC unit
          const x = bx + 18
          const wy = y + 24
          const w = 92
          const hh = 74
          shade(x - 3, wy - 3, w + 6, hh + 6, 0.3)
          glass(x, wy, w, hh)
          const blind = hh * (0.15 + r() * 0.6)
          box(x, wy, w, blind, r() < 0.5 ? '#d9d3c4' : '#c7bfae', 0.75, 70)
          for (let ly = wy + 4; ly < wy + blind; ly += 4) shade(x, ly, w, 1, 0.12)
          line(x + w / 2, wy, x + w / 2, wy + hh, '#e4e0d6', 0.6, 3, 88)
          box(bx, y + 98, 128, 8, '#f2efe8', 0.85, 232)
          shade(bx, y + 106, 128, 7, 0.28)
          line(bx, y + 76, bx + 128, y + 76, '#5c6166', 0.4, 2, 210)
          for (let px = bx + 4; px < bx + 128; px += 16) line(px, y + 76, px, y + 98, '#5c6166', 0.4, 1.5, 205)
          if (r() < 0.3) {
            box(bx + 104, y + 85, 14, 11, '#b9b8b0', 0.7, 210)
            for (let gy = y + 87; gy < y + 95; gy += 2.5) shade(bx + 106, gy, 10, 1, 0.35)
          }
          if (r() < 0.25) flowers(bx + 8, y + 98, 60)
          continue
        }
        const w = v === 1 ? 46 : 50
        const hh = v === 1 ? 88 : 84
        const x = bx + (128 - w) / 2 + (v === 3 ? 6 : 0)
        const wy = y + 22
        // moulded surround
        shade(x - 6, wy - 6, w + 12, hh + 10, 0.12)
        box(x - 6, wy - 6, w + 12, 5, '#f7f4ec', 0.8, 190)
        lift(x - 6, wy - 6, 3, hh + 6, 176)
        lift(x + w + 3, wy - 6, 3, hh + 6, 176)
        glass(x, wy, w, hh, v === 1)
        frame(x, wy + (v === 1 ? w / 2 : 0), w, hh - (v === 1 ? w / 2 : 0))
        if (v === 1) {
          // keystone over the arch
          box(x + w / 2 - 5, wy - 10, 10, 13, '#f6f1e6', 0.9, 222)
          shade(x + w / 2 - 5, wy + 3, 10, 3, 0.25)
        }
        if (v === 3) {
          // pediment over the window
          for (const [ctx, s] of [[g, '#f8f5ee'], [k, ro(0.9)], [h, ht(215)]] as const) {
            ctx.fillStyle = s
            ctx.beginPath()
            ctx.moveTo(x - 10, wy - 6)
            ctx.lineTo(x + w / 2, wy - 20)
            ctx.lineTo(x + w + 10, wy - 6)
            ctx.closePath()
            ctx.fill()
          }
          shade(x - 10, wy - 6, w + 20, 4, 0.24)
        }
        if (v !== 1 || r() < 0.6) shutters(x, wy, w, hh, shutterCol, r() < 0.6)
        sill(x, wy + hh, w)
        const balcony = v === 0 ? r() < 0.7 : v === 1 ? false : r() < 0.25
        if (balcony) {
          box(x - 12, wy + hh - 2, w + 24, 6, '#ece8df', 0.85, 226)
          shade(x - 12, wy + hh + 4, w + 24, 6, 0.32)
          bracket(x - 9, wy + hh + 4)
          bracket(x + w + 2, wy + hh + 4)
          ironRail(x - 10, wy + hh - 26, w + 20, 24)
          if (r() < 0.45) flowers(x - 10, wy + hh - 2, w + 20)
        }
      }
      if (v === 1 && fl === 2) {
        // piano nobile: one continuous wrought-iron balcony on consoles
        box(ox, y + 104, S, 7, '#efebe2', 0.85, 228)
        shade(ox, y + 111, S, 7, 0.32)
        for (let bx = ox + 10; bx < ox + S; bx += 64) bracket(bx, y + 111)
        ironRail(ox, y + 80, S, 24)
      }
    }
    // a drainpipe down one edge of the Riviera and Italianate tiles
    if (v === 0 || v === 3) {
      const px = ox + (v === 0 ? 4 : 506)
      line(px, oy, px, oy + 498, '#b9ab98', 0.6, 4, 196)
      for (let cy = oy + 20; cy < oy + 498; cy += 64) box(px - 3, cy, 6, 3, '#9d907e', 0.6, 205)
      shade(px + 2, oy, 2, 498, 0.18)
    }

    // ground floor: canvas row 3
    const y = oy + 384
    box(ox, y + 114, S, 14, '#cbc3b5', 0.92, 150) // stone plinth
    shade(ox, y + 112, S, 2, 0.2)
    if (v === 1)
      for (let gy = y + 8; gy < y + 112; gy += 16) {
        shade(ox, gy, S, 2, 0.18) // rusticated stone
        lift(ox, gy, S, 2, 92)
        for (let jx = ox + ((gy / 16) % 2 ? 0 : 32); jx < ox + S; jx += 64) {
          shade(jx, gy, 2, 16, 0.12)
          lift(jx, gy, 2, 16, 100)
        }
      }
    if (v === 0 || v === 3) {
      // two shops / cafés, each with a striped scalloped awning
      for (let s = 0; s < 2; s++) {
        const sx = ox + s * 256 + (v === 3 ? 30 : 18)
        const sw = v === 3 ? 196 : 220
        const post = v === 3 ? '#2f4a3a' : '#e8e2d6'
        shade(sx - 4, y + 36, sw + 8, 80, 0.3)
        glass(sx, y + 40, sw, 74)
        box(sx + sw * 0.42, y + 46, sw * 0.16, 68, '#20282d', 0.3, 60) // door
        box(sx + sw * 0.42 + sw * 0.13, y + 78, 2, 8, '#c9b37a', 0.3, 120) // handle
        // Paired pendant lamps and a counter behind each shop window.
        for (const side of [.21, .79]) {
          const mid = sx + sw * side
          line(mid, y + 40, mid, y + 57, '#332c24', .72, 1)
          box(mid - 7, y + 56, 14, 4, '#bc9559', .65)
          box(mid - 5, y + 60, 10, 2, '#ffe4af', .72)
          box(mid - sw * .19, y + 101, sw * .38, 13, '#5c4130', .82)
          box(mid - sw * .19, y + 100, sw * .38, 2, '#dfc59b', .68)
        }
        // window display: shelves of goods
        for (let p = 0; p < 9; p++)
          box(sx + 8 + r() * (sw * 0.4 - 16), y + 84 + r() * 5, 6 + r() * 12, 12 + r() * 4, pick(['#d9c9a8', '#a8463a', '#e8e2d4', '#5b6c74', '#c9a24a', '#7d8a5a']), 0.7)
        for (let p = 0; p < 9; p++)
          box(sx + sw * 0.6 + r() * (sw * 0.4 - 16), y + 84 + r() * 5, 6 + r() * 12, 12 + r() * 4, pick(['#d9c9a8', '#a8463a', '#e8e2d4', '#5b6c74', '#c9a24a', '#7d8a5a']), 0.7)
        line(sx, y + 40, sx, y + 114, post, 0.6, 5, 170)
        line(sx + sw, y + 40, sx + sw, y + 114, post, 0.6, 5, 170)
        const col = pick(AWNINGS)
        for (let st = 0; st < sw + 16; st += 16) box(sx - 8 + st, y + 14, 8, 26, col, 0.85, 236)
        for (let st = 8; st < sw + 16; st += 16) box(sx - 8 + st, y + 14, 8, 26, '#f1ece2', 0.85, 236)
        // the awning slopes down toward the street: lighter at the top fold
        g.fillStyle = 'rgba(255,255,255,0.12)'
        g.fillRect(sx - 8, y + 14, sw + 16, 5)
        g.fillStyle = col
        for (let st = 0; st < sw + 16; st += 12) {
          g.beginPath()
          g.arc(sx - 2 + st, y + 40, 6, 0, Math.PI)
          g.fill()
          lift(sx - 8 + st, y + 40, 12, 6, 220)
        }
        shade(sx - 8, y + 46, sw + 16, 12, 0.34) // awning shadow
      }
    } else if (v === 1) {
      // four arched openings with keystones
      for (let b = 0; b < 4; b++) {
        const x = ox + b * 128 + 22
        shade(x - 5, y + 18, 94, 96, 0.3)
        glass(x, y + 22, 84, 92, true)
        // Bronze fanlight above a pair of glazed doors.
        for (let spoke = 1; spoke <= 5; spoke++) {
          const angle = spoke * Math.PI / 6
          line(x + 42, y + 64, x + 42 + 41 * Math.cos(angle), y + 64 - 41 * Math.sin(angle), '#a68b61', .73, 2, 94)
        }
        box(x, y + 63, 84, 3, '#776147', .72, 106)
        for (const post of [9, 41, 73]) box(x + post, y + 66, 2, 48, '#776147', .72, 106)
        for (const handle of [37, 45]) box(x + handle, y + 83, 1.5, 12, '#e8c386', .7, 116)
        box(x + 36, y + 12, 12, 16, '#f6f1e6', 0.9, 222)
        // lantern bracket between arches
        if (b > 0) {
          box(x - 23, y + 30, 6, 14, '#26261f', 0.4, 200)
          box(x - 25, y + 26, 10, 5, '#26261f', 0.4, 205)
          box(x - 23, y + 31, 6, 9, 'rgba(255,214,150,0.85)', 0.3)
        }
      }
    } else {
      // Keep the seeded sequence stable for the remaining atlas tiles.
      box(ox, y + 16, S, 22, '#233834', .82, 200)
      for (let s = 0; s < 3; s++) {
        r()
        r()
        g.save()
        g.fillStyle = '#f1d6a2'
        g.font = 'bold 13px Georgia, serif'
        g.textAlign = 'center'
        g.fillText(['GALERIE', 'CAFÉ DU PORT', 'ATELIER'][s], ox + (s + .5) * S / 3, y + 32)
        g.restore()
      }
      box(ox, y + 37, S, 1, '#c8a875', .7)
      shade(ox, y + 38, S, 6, 0.3)
      glass(ox + 6, y + 44, S - 12, 70)
      for (let m = 0; m <= 4; m++) line(ox + 6 + m * 125, y + 44, ox + 6 + m * 125, y + 114, '#9aa1a6', 0.35, 4, 170)
    }
  }
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  const gloss = new THREE.CanvasTexture(gc)
  gloss.anisotropy = 8
  const normal = new THREE.CanvasTexture(heightToNormal(hc, 3.2 / res))
  normal.anisotropy = 8
  return { map, gloss, normal }
}

/** Tangent-space normal map (OpenGL convention, +y up the canvas) from a greyscale height canvas. */
function heightToNormal(src: HTMLCanvasElement, strength: number) {
  const w = src.width, hgt = src.height
  const sd = src.getContext('2d')!.getImageData(0, 0, w, hgt).data
  // red channel only, as one byte per pixel
  const hm = new Uint8Array(w * hgt)
  for (let i = 0, j = 0; i < hm.length; i++, j += 4) hm[i] = sd[j]
  const [out, o] = canvas(w, hgt)
  const img = o.createImageData(w, hgt)
  const d = img.data
  const k = (strength * 4) / 255
  for (let y = 0; y < hgt; y++) {
    const up = (y > 0 ? y - 1 : y) * w, dn = (y < hgt - 1 ? y + 1 : y) * w, row = y * w
    for (let x = 0; x < w; x++) {
      const l = x > 0 ? x - 1 : x, r = x < w - 1 ? x + 1 : x
      const dx = (hm[row + r] - hm[row + l]) * k
      const dy = (hm[up + x] - hm[dn + x]) * k
      const inv = 127.5 / Math.sqrt(dx * dx + dy * dy + 1)
      const i = (row + x) << 2
      d[i] = 127.5 - dx * inv
      d[i + 1] = 127.5 - dy * inv
      d[i + 2] = 127.5 + inv
      d[i + 3] = 255
    }
  }
  o.putImageData(img, 0, 0)
  return out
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
  g.strokeStyle = 'rgba(16,16,18,0.43)'
  g.lineCap = 'round'
  for (let k = 0; k < 7; k++) {
    g.lineWidth = 1 + r() * 1.8
    let x = 60 + r() * (W - 120)
    let y = 58 + r() * (H - 440)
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
  // Fine rubber debris accumulates outside the swept lane. Bake it once so
  // the tiny flecks are filtered by the same mipmaps as the stone aggregate.
  const grit = rand(571)
  for(let i=0;i<1550;i++){
    const offset=26+grit()**2*64
    const x=grit()<.5?offset:W-offset, y=grit()*H
    const size=.5+grit()**3*1.9
    g.fillStyle='rgba(20,19,22,.61)'
    g.fillRect(x,y,size,size*1.4)
    if(size>1.55){
      g.fillStyle='rgba(184,180,172,.29)'
      g.fillRect(x,y,size,.64)
    }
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
  const [gc, k] = canvas(512, 512) // roughness: glass glossy, slabs matte
  const r = rand(29)
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, 512, 512)
  k.fillStyle = 'rgb(220,220,220)'
  k.fillRect(0, 0, 512, 512)
  for (let fy = 0; fy < 4; fy++) {
    const y = fy * 128
    // recessed glazing band
    const grd = g.createLinearGradient(0, y + 20, 0, y + 108)
    grd.addColorStop(0, '#5b7383')
    grd.addColorStop(1, '#2a3a45')
    g.fillStyle = grd
    g.fillRect(0, y + 22, 512, 86)
    k.fillStyle = 'rgb(22,22,22)'
    k.fillRect(0, y + 22, 512, 86)
    // mullions and the odd drawn blind
    for (let bx = 0; bx < 16; bx++) {
      const x = bx * 32
      g.fillStyle = '#d9d6cf'
      g.fillRect(x, y + 22, 3, 86)
      k.fillStyle = 'rgb(200,200,200)'
      k.fillRect(x, y + 22, 3, 86)
      g.fillStyle = 'rgba(12,23,31,.32)'
      g.fillRect(x + 3, y + 22, 2, 86)
      if (r() > 0.7) {
        g.fillStyle = r() > 0.5 ? '#e9e2d0' : '#c9c2b2'
        const bh = 30 + r() * 50
        g.fillRect(x + 3, y + 22, 29, bh)
        k.fillStyle = 'rgb(190,190,190)'
        k.fillRect(x + 3, y + 22, 29, bh)
      }
    }
    // Recess under the balcony above, with a narrow bronze transom.
    const lip = g.createLinearGradient(0, y + 22, 0, y + 43)
    lip.addColorStop(0, 'rgba(15,20,26,.52)')
    lip.addColorStop(1, 'rgba(15,20,26,0)')
    g.fillStyle = lip
    g.fillRect(0, y + 22, 512, 21)
    g.fillStyle = '#786f61'
    g.fillRect(0, y + 41, 512, 2)
    k.fillStyle = '#bbb'
    k.fillRect(0, y + 41, 512, 2)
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
    k.fillStyle = 'rgb(40,40,40)'
    k.fillRect(0, y + 84, 512, 24)
    g.fillStyle = 'rgba(40,40,40,0.6)'
    g.fillRect(0, y + 84, 512, 2)
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  const gloss = new THREE.CanvasTexture(gc)
  gloss.wrapS = gloss.wrapT = THREE.RepeatWrapping
  gloss.anisotropy = 8
  return { map: t, gloss }
}

/** Grandstand seating packed with spectators (u along the stand, v up the rake). */
export function crowdTexture() {
  // 16 rows of seats, 73 seats per row: one fan per cell, so the hop shader (patchCrowdSeats) moves whole people
  const W = 1024, H = 512, ROW = H / 16, CELL = W / 73
  const [c, g] = canvas(W, H)
  const r = rand(77)
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]
  // what a real grandstand wears: mostly whites, navy, black, grey and denim, with a few brighter tops
  const shirts = ['#eeece6', '#e4e2dc', '#f6f5f1', '#ffffff', '#d9d6cf', '#1f2633', '#252a33', '#14161a', '#1a1d22', '#5c6169', '#8a8f96', '#6f747b', '#3d5573', '#4a6a8f', '#2c3e57', '#b9b2a2', '#9c8f78', '#7c2b2b', '#c8342c', '#2f5a46', '#d9b54a', '#2fb38b']
  const skins = ['#e9c4a6', '#d7a684', '#b9805e', '#8d5a3e', '#5e3b29', '#f1d3bb']
  const hairs = ['#1a1410', '#2b1d14', '#4a3222', '#6e5233', '#a68457', '#cfc3b0', '#121212']
  const caps = ['#f2f2ee', '#1d2433', '#c8342c', '#2fb38b', '#111']
  g.fillStyle = '#2b3138'
  g.fillRect(0, 0, W, H)
  for (let row = 0; row < 16; row++) {
    const y = row * ROW
    // concrete riser + seat back
    g.fillStyle = '#6d7277'
    g.fillRect(0, y + ROW - 5, W, 5)
    g.fillStyle = 'rgba(0,0,0,0.35)'
    g.fillRect(0, y + ROW - 6, W, 1)
    for (let i = 0; i < 73; i++) {
      const x = i * CELL
      // empty seat: a blue-grey plastic back
      g.fillStyle = '#3f5f86'
      g.fillRect(x + 2, y + ROW - 13, CELL - 4, 8)
      g.fillStyle = '#4f72a0'
      g.fillRect(x + 2, y + ROW - 13, CELL - 4, 2)
      if (r() < 0.14) continue
      const cx = x + CELL / 2 + (r() - 0.5) * 1.5
      const shirt = pick(shirts)
      const skin = pick(skins)
      const lean = (r() - 0.5) * 1.6
      // torso: shoulders narrow to the waist, with a shaded side so it reads as round
      const top = y + 13
      g.fillStyle = shirt
      g.beginPath()
      g.moveTo(cx - 5.2 + lean, top + 1.5)
      g.quadraticCurveTo(cx + lean, top - 1.2, cx + 5.2 + lean, top + 1.5)
      g.lineTo(cx + 4.2, y + ROW - 5)
      g.lineTo(cx - 4.2, y + ROW - 5)
      g.closePath()
      g.fill()
      g.fillStyle = 'rgba(0,0,0,0.22)'
      g.fillRect(cx + 1.8 + lean * 0.5, top + 1, 3, ROW - 19)
      // an arm in the air now and then (flag-wavers, people filming)
      if (r() < 0.12) {
        g.strokeStyle = skin
        g.lineWidth = 1.6
        g.beginPath()
        g.moveTo(cx + 4 + lean, top + 2)
        g.lineTo(cx + 5.5 + lean, y + 2)
        g.stroke()
      }
      // neck, head, hair (or a cap)
      const hx = cx + lean * 1.2
      g.fillStyle = skin
      g.fillRect(hx - 1, top - 2.5, 2, 3)
      g.beginPath()
      g.ellipse(hx, top - 5.5, 3, 3.6, 0, 0, Math.PI * 2)
      g.fill()
      if (r() < 0.22) {
        g.fillStyle = pick(caps)
        g.beginPath()
        g.ellipse(hx, top - 7.4, 3.3, 2.2, 0, Math.PI, Math.PI * 2)
        g.fill()
        g.fillRect(hx - 3.3, top - 7.6, 6.6, 1.4)
      } else {
        g.fillStyle = pick(hairs)
        const long = r() < 0.35
        g.beginPath()
        g.ellipse(hx, top - 6.6, 3.2, 2.8, 0, Math.PI * 1.02, Math.PI * 1.98)
        g.fill()
        if (long) {
          g.fillRect(hx - 3.2, top - 7, 1.4, 6)
          g.fillRect(hx + 1.8, top - 7, 1.4, 6)
        }
      }
      // sunglasses on some
      if (r() < 0.25) {
        g.fillStyle = 'rgba(10,10,12,0.85)'
        g.fillRect(hx - 2.4, top - 6, 4.8, 1.2)
      }
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

// ---- photo-scanned surfaces (CC0, Poly Haven; files in public/monaco/tex) ----
const photoCache = new Map<string, THREE.Texture>()
/** Loads a tiling photo texture once; colour maps are sRGB, data maps (normal, roughness) stay linear. */
export function photoTexture(file: string, repeat: [number, number], color = false) {
  const key = `${file}|${repeat}`
  let t = photoCache.get(key)
  if (!t) {
    t = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}monaco/tex/${file}`)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(repeat[0], repeat[1])
    t.anisotropy = 8
    if (color) t.colorSpace = THREE.SRGBColorSpace
    photoCache.set(key, t)
  }
  return t
}

/**
 * Multiplies a material's colour by a photo detail map on its own tiling, so a canvas map can keep the
 * painted lines and cracks while the photo supplies real aggregate. Only the photo's luminance is used
 * (its tint is dropped). Pass the detail as a non-colour texture: `gain` is 1 / its mean raw luminance,
 * which keeps the average multiplier at 1 so the overall tone does not shift.
 */
export function addDetailMap(mat: THREE.MeshStandardMaterial, detail: THREE.Texture, gain: number) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.detailMap = { value: detail }
    s.uniforms.detailXf = { value: new THREE.Vector2(detail.repeat.x, detail.repeat.y) }
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vDetailUv;\nuniform vec2 detailXf;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvDetailUv = uv * detailXf;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vDetailUv;\nuniform sampler2D detailMap;')
      // at 60% strength: full strength turned the low sun's light on the road into a blotchy hammered-metal look
      .replace('#include <map_fragment>', `#include <map_fragment>\ndiffuseColor.rgb *= mix(1.0, clamp(dot(texture2D(detailMap, vDetailUv).rgb, vec3(0.2126, 0.7152, 0.0722)) * ${gain.toFixed(3)}, 0.35, 2.2), 0.6);`)
  }
  mat.customProgramCacheKey = () => `detail${gain}`
}

/**
 * Points a wall material at its building's style in the façade atlas. Wall UVs count tiles (1 per
 * 14.4 m across, 1 per 4 floors up); the ground floor is the tile's bottom row and higher floors cycle
 * its top three, so shopfronts appear once at street level. Gradients come from the continuous UVs, so
 * mip selection doesn't break at tile seams.
 */
/** 0 by day, 1 when the evening has fallen: windows light up and street lamps come on (Monaco.tsx drives it). */
/**
 * Wear on the circuit asphalt (u across the road, v one per 20 m along it): a rubbered, slightly polished
 * band where the cars run, drifting from side to side as the line does through the bends, two darker tyre
 * tracks and a longitudinal paving seam. Chains onto the material's
 * existing shader patch.
 */
export function addRoadWear(mat: THREE.MeshStandardMaterial) {
  const prev = mat.onBeforeCompile
  const prevKey = mat.customProgramCacheKey()
  mat.onBeforeCompile = (s, r) => {
    prev.call(mat, s, r)
    s.vertexShader='attribute vec2 aRoadWear; varying vec2 vRoadWear;\n'+s.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvRoadWear=aRoadWear;')
    s.fragmentShader='varying vec2 vRoadWear;\n'+s.fragmentShader
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float roadPolish = 0.0;
{
  float u = vMapUv.x;
  float c = vRoadWear.x, braking = vRoadWear.y;
  float d = abs(u - c);
  float band = 1.0 - smoothstep(.055,.245,d);
  float widthAA = min(.018, fwidth(u));
  float wheels = 1.0-smoothstep(.008,.023+widthAA,abs(d-.084));
  float skid = 1.0-smoothstep(.003,.015+widthAA,abs(abs(u-c+.019)-.081));
  float fade = 1.0-smoothstep(.008,.036,widthAA);
  float rubber = fade*(wheels*(.055+.15*braking)+skid*.18*braking*braking);
  float seam = (1.0-smoothstep(.0007,.003+widthAA,abs(u-.5)))*fade;
  diffuseColor.rgb *= 1.0-.035*band-rubber-.087*seam;
  roadPolish = .058*band+.31*rubber+.035*seam;
}`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = max(0.05, roughnessFactor - roadPolish);')
  }
  mat.customProgramCacheKey = () => prevKey + '-apex-wear-2'
}

export const night = { value: 0 }

// a share of windows lights up warm as it gets dark, each window on its own (hashed per window cell)
const WINDOW_GLSL = `
uniform float uNight;
float winHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// Approximate a reflected coastal skyline in world space. No scene capture.
vec3 coastalGlass(vec3 eye, vec3 n, float glass) {
  #ifdef COASTAL_GLASS
    float weight = glass * (1.0 - smoothstep(60.0, 155.0, length(eye))) * (1.0 - .95*uNight);
    if (weight < .005) return vec3(0.0);
    vec3 viewDir = normalize(eye);
    vec3 ray = reflect(-viewDir, n) * mat3(viewMatrix);
    float grazing = 1.0 - clamp(dot(n, viewDir), 0.0, 1.0);
    float ridge = .105 + .058*sin(ray.x*11.0+ray.z*6.0) + .026*sin(ray.z*29.0-ray.x*17.0);
    float sky = smoothstep(ridge-.018, ridge+.018, ray.y);
    vec3 blue = mix(vec3(.74,.81,.85),vec3(.21,.46,.74),smoothstep(.08,.72,ray.y));
    vec3 coast = mix(vec3(.065,.10,.13),vec3(.23,.29,.33),smoothstep(-.1,.1,ray.y));
    return mix(coast,blue,sky) * weight * (.085 + .34*grazing*grazing);
  #else
    return vec3(0.0);
  #endif
}
vec3 windowGlow(vec2 uv, vec2 cells, float glass, float salt) {
  // by day (uNight 0, the same for every pixel) skip the whole thing: the branch is free
  if (uNight < 0.001 || glass < 0.01) return vec3(0.0);
  vec2 cell = floor(uv * cells);
  float h = winHash(cell + salt);
  float on = step(h, 0.5) * smoothstep(h * 0.9, h * 0.9 + 0.12, uNight);
  vec3 warm = mix(vec3(1.0, 0.62, 0.3), vec3(1.0, 0.82, 0.55), winHash(cell + 7.3));
  // Recessed lighting and irregular blind heights, softened at distance.
  vec2 pane = fract(uv*cells);
  float shade = winHash(cell+salt+12.3);
  float blind = 1.0-.64*smoothstep(.91-shade*.53,.945-shade*.53,pane.y);
  float drape = .42+.58*smoothstep(.025,.17,min(pane.x,1.-pane.x));
  return warm * glass * on * blind * drape * (.65+1.25*winHash(cell+3.1));
}`

/** Lit windows for the tower facade (its glass is where the roughness map is low). */
export function patchTowerWindows(mat: THREE.MeshStandardMaterial) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = night
    sh.vertexShader='varying float vBlock;\n'+sh.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vBlock = dot(normal.xz, position.xz)*.18;
    `)
    sh.fragmentShader='varying float vBlock;\n'+sh.fragmentShader
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>' + WINDOW_GLSL)
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
float glassK = 1.0;
#ifdef USE_ROUGHNESSMAP
  glassK = 1.0 - smoothstep(0.3, 0.65, texture2D(roughnessMap, vRoughnessMapUv).g);
#endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
#ifdef USE_ROUGHNESSMAP
  totalEmissiveRadiance += coastalGlass(vViewPosition, normal, glassK);
  totalEmissiveRadiance += windowGlow(vRoughnessMapUv, vec2(16.0, 4.0), glassK, floor(vBlock+.5));
#endif`,
      )
  }
  mat.customProgramCacheKey = () => 'tower-windows'
}

/**
 * `plaster` (strong GPUs only) is a scanned plaster normal map: it gives walls near the camera real grain and
 * trowel marks that the atlas is too coarse to hold. It fades out by 90 m, skips the glass, and beyond that
 * distance isn't sampled at all.
 */
export function patchFacade(mat: THREE.MeshStandardMaterial, plaster?: THREE.Texture) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = night
    if (plaster) sh.uniforms.plasterMap = { value: plaster }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aVar;\nvarying float vVar;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvVar = aVar;')
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>${WINDOW_GLSL}
varying float vVar;
${plaster ? 'uniform sampler2D plasterMap;' : ''}
vec2 facadeUv(vec2 uv) {
  float ty = uv.y < 0.25 ? uv.y : 0.25 + mod(uv.y - 0.25, 0.75);
  vec2 l = clamp(vec2(fract(uv.x), ty), vec2(0.003), vec2(0.997));
  float v = floor(vVar + 0.5);
  return vec2(mod(v, 2.0) * 0.5, 0.5 - 0.5 * floor(v / 2.0)) + l * 0.5;
}`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
  diffuseColor *= textureGrad(map, facadeUv(vMapUv), dFdx(vMapUv) * 0.5, dFdy(vMapUv) * 0.5);
#endif
{
  // weathering: street dirt splashed up the first metre of wall, faint rain streaks running down from the
  // sills, and a broad patchiness so no two stretches of the same facade are equally clean
  float gy = vMapUv.y; // one per four floors
  float splash = 1.0 - smoothstep(0.0, 0.085, gy);
  float sx = floor(vMapUv.x * 36.0);
  float streak = smoothstep(0.72, 1.0, winHash(vec2(sx, floor(gy * 1.5) + vVar))) * (0.55 + 0.45 * sin(gy * 23.0 + sx * 1.7));
  float blotch = winHash(floor(vMapUv * vec2(1.7, 1.2)) + vVar * 3.1);
  diffuseColor.rgb *= (1.0 - 0.3 * splash) * (1.0 - 0.09 * streak) * (0.92 + 0.08 * blotch);
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = roughness;
float glassK = 0.0;
#ifdef USE_ROUGHNESSMAP
  float roughTex = textureGrad(roughnessMap, facadeUv(vRoughnessMapUv), dFdx(vRoughnessMapUv) * 0.5, dFdy(vRoughnessMapUv) * 0.5).g;
  roughnessFactor *= roughTex;
  glassK = 1.0 - smoothstep(0.3, 0.65, roughTex);
#endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
#ifdef USE_ROUGHNESSMAP
  totalEmissiveRadiance += coastalGlass(vViewPosition, normal, glassK);
  totalEmissiveRadiance += windowGlow(vRoughnessMapUv, vec2(4.0, 4.0), glassK, vVar * 13.0);
#endif`,
      )
      // the relief normal map lives in the same atlas, so it is read through facadeUv too
      .replace(
        '#include <normal_fragment_maps>',
        `#ifdef USE_NORMALMAP_TANGENTSPACE
  vec3 mapN = textureGrad(normalMap, facadeUv(vNormalMapUv), dFdx(vNormalMapUv) * 0.5, dFdy(vNormalMapUv) * 0.5).xyz * 2.0 - 1.0;
  mapN.xy *= normalScale;
  ${
    plaster
      ? `// one tile per 3 m; gradients are taken outside the branch, where they are well defined
  vec2 pUv = vNormalMapUv * vec2(4.8, 4.4);
  vec2 pDx = dFdx(pUv), pDy = dFdy(pUv);
  float pK = (1.0 - smoothstep(30.0, 90.0, length(vViewPosition))) * (1.0 - glassK);
  if (pK > 0.01) {
    vec2 grain = textureGrad(plasterMap, pUv, pDx, pDy).xy * 2.0 - 1.0;
    mapN.xy += grain * pK * 1.2;
    // hollows hold a little dirt, so the grain still reads on walls in the shade
    diffuseColor.rgb *= 1.0 - pK * clamp(length(grain) * 0.7, 0.0, 0.18);
  }`
      : ''
  }
  normal = normalize(tbn * mapN);
#endif`,
      )
  }
  mat.customProgramCacheKey = () => (plaster ? 'facade-atlas-plaster' : 'facade-atlas')
}
