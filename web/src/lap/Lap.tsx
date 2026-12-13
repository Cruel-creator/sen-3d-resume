// The scroll lap: the default page. Pre-rendered frames of one lap of the Chirag GP circuit play on a canvas as
// the visitor scrolls, and the car stops at each career stop while its card shows. No 3D runs here, so it is
// light on any device; the real game is one click away ("Drive it yourself").
//
// Frames were captured from the game (window.__mc.pose, dev only) at evenly spaced points round the 1332-sample
// lap: 150 landscape frames for wide screens, 90 portrait frames for phones.
import { useEffect, useMemo, useRef, useState } from 'react'
import { STOPS, type Stop } from '../game/data'
import '../game/game.css'
import './lap.css'

const BASE = import.meta.env.BASE_URL
const CV_HREF = `${BASE}cv/Chirag-Golechha-CV.pdf`
const RESUME_HREF = '#resume'
const DRIVE_HREF = '#drive'

const SETS = {
  wide: { dir: 'lap/d', count: 150 },
  tall: { dir: 'lap/m', count: 90 },
}

// where each stop's corner sits on the lap (track sample / 1332), so the car halts at its gantry
const SAMPLES = 1332
const AT: Record<string, number> = { jain: 49 / SAMPLES, apclub: 676 / SAMPLES, mesa: 1268 / SAMPLES }

interface Seg {
  /** scroll length, in screen heights */
  len: number
  from: number
  to: number
  stop?: string
  kind?: 'hero' | 'end'
}

const J = AT.jain
const A = AT.apclub
const P = AT.mesa
const SEGS: Seg[] = [
  { len: 0.8, from: 0, to: 0, kind: 'hero' },
  { len: 0.5, from: 0, to: J },
  { len: 1.1, from: J, to: J, stop: 'jain' },
  { len: 1.8, from: J, to: A },
  { len: 1.1, from: A, to: A, stop: 'apclub' },
  { len: 1.8, from: A, to: P },
  { len: 1.5, from: P, to: P, stop: 'mesa' },
  { len: 0.6, from: P, to: 1 },
  { len: 0.9, from: 1, to: 1, kind: 'end' },
]
const TOTAL = SEGS.reduce((a, s) => a + s.len, 0)
const START = SEGS.map((_, i) => SEGS.slice(0, i).reduce((a, s) => a + s.len, 0))

const ease = (t: number) => t * t * (3 - 2 * t)

/** Scroll position (in screen heights) to the segment, how far through it, and the lap fraction. */
function locate(u: number) {
  let i = SEGS.length - 1
  for (let k = 0; k < SEGS.length; k++) {
    if (u < START[k] + SEGS[k].len) {
      i = k
      break
    }
  }
  const s = SEGS[i]
  const t = Math.min(1, Math.max(0, (u - START[i]) / s.len))
  return { i, t, lap: s.from + (s.to - s.from) * ease(t) }
}

/** Load order: a coarse pass first (every 8th frame), then finer passes, so scrolling works within a second. */
function loadOrder(count: number) {
  const out: number[] = []
  const seen = new Set<number>()
  for (const step of [8, 4, 2, 1])
    for (let k = 0; k < count; k += step)
      if (!seen.has(k)) {
        seen.add(k)
        out.push(k)
      }
  return out
}

function useFrames(set: { dir: string; count: number }) {
  return useMemo(() => {
    const imgs: (HTMLImageElement | null)[] = new Array(set.count).fill(null)
    const ready = new Array<boolean>(set.count).fill(false)
    for (const k of loadOrder(set.count)) {
      const img = new Image()
      img.decoding = 'async'
      img.onload = () => {
        ready[k] = true
      }
      img.src = `${BASE}${set.dir}/f${String(k).padStart(3, '0')}.webp`
      imgs[k] = img
    }
    return { imgs, ready }
  }, [set])
}

function StopCard({ stop, show }: { stop: Stop; show: number }) {
  return (
    <aside
      className="gp-card lap-card"
      style={{ ['--accent' as string]: stop.accent, opacity: show, transform: `translateY(${(1 - show) * 16}px)` }}
      aria-hidden={show < 0.5}
    >
      <div className="gp-card-corner">{stop.corner}</div>
      <h2>{stop.title}</h2>
      <p className="gp-card-sub">{stop.sub}</p>
      <div className="gp-card-stat">{stop.stat}</div>
      <ul>
        {stop.points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      {stop.agents && (
        <div className="gp-agents">
          {stop.agents.map((a) => (
            <div key={a.name} className="gp-agent">
              {a.logo && <img className="gp-agent-logo" src={a.logo} alt="" width={28} height={28} />}
              <div>
                <b>{a.name}</b>
                <span>{a.what}</span>
              </div>
              {a.link ? (
                <a href={a.link} target="_blank" rel="noopener noreferrer" tabIndex={show < 0.5 ? -1 : 0}>
                  Live demo ↗
                </a>
              ) : (
                <em>Demo soon</em>
              )}
            </div>
          ))}
        </div>
      )}
    </aside>
  )
}

function Actions({ big }: { big?: boolean }) {
  const cls = big ? 'gp-btn' : 'gp-btn small'
  return (
    <>
      <a className={`${cls} primary`} href={CV_HREF} download="Chirag-Golechha-CV.pdf">
        Download CV
      </a>
      <a className={cls} href={RESUME_HREF}>
        Full résumé
      </a>
      <a className={cls} href={DRIVE_HREF}>
        Drive it yourself
      </a>
    </>
  )
}

export default function Lap() {
  const [tall, setTall] = useState(() => window.innerHeight > window.innerWidth * 1.1)
  const set = tall ? SETS.tall : SETS.wide
  const frames = useFrames(set)
  const canvas = useRef<HTMLCanvasElement>(null)
  const fill = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(() => locate(0))
  const reduce = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])

  useEffect(() => {
    document.title = 'Chirag Golechha · Chirag GP'
    const onResize = () => setTall(window.innerHeight > window.innerWidth * 1.1)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // scroll -> lap position; the drawn frame eases toward it so a flick of the wheel still looks like driving
  useEffect(() => {
    const cv = canvas.current
    if (!cv) return
    const ctx = cv.getContext('2d')
    if (!ctx) return
    let raf = 0
    let shown = -1
    let lastKey = ''
    let lastSeg = -1
    let lastT = -1
    const { imgs, ready } = frames
    const n = set.count

    const nearest = (k: number) => {
      for (let d = 0; d < n; d++) {
        if (ready[(k + d) % n]) return (k + d) % n
        if (ready[(k - d + n) % n]) return (k - d + n) % n
      }
      return -1
    }
    const draw = (img: HTMLImageElement) => {
      const W = cv.width
      const H = cv.height
      const s = Math.max(W / img.naturalWidth, H / img.naturalHeight)
      const w = img.naturalWidth * s
      const h = img.naturalHeight * s
      ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h)
    }
    const tick = () => {
      raf = requestAnimationFrame(tick)
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const W = Math.round(window.innerWidth * dpr)
      const H = Math.round(window.innerHeight * dpr)
      if (cv.width !== W || cv.height !== H) {
        cv.width = W
        cv.height = H
        lastKey = ''
      }
      const max = document.documentElement.scrollHeight - window.innerHeight
      const u = max > 0 ? (window.scrollY / max) * TOTAL : 0
      const at = locate(Math.min(TOTAL - 1e-6, u))
      if (at.i !== lastSeg || Math.abs(at.t - lastT) > 0.004) {
        lastSeg = at.i
        lastT = at.t
        setPos(at)
      }
      if (fill.current) fill.current.style.transform = `scaleX(${at.lap})`
      shown = shown < 0 || reduce ? at.lap : shown + (at.lap - shown) * 0.18
      if (Math.abs(at.lap - shown) < 1e-4) shown = at.lap
      // the nearest single frame: blending two frames 17 m apart showed a double image
      const b0 = nearest(Math.round((shown % 1) * n) % n)
      if (b0 < 0) return
      const key = String(b0)
      if (key === lastKey) return
      lastKey = key
      draw(imgs[b0]!)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [frames, set, reduce])

  const seg = SEGS[pos.i]
  // cards and overlays fade over the first and last 18% of their stretch of scroll
  const fade = (t: number) => Math.min(1, t / 0.18, (1 - t) / 0.18)
  const heroShow = seg.kind === 'hero' ? Math.min(1, (1 - pos.t) / 0.4) : 0
  const endShow = seg.kind === 'end' ? Math.min(1, pos.t / 0.3) : 0
  const next = STOPS.find((s) => AT[s.id] > pos.lap + 1e-3)

  const goTo = (id: string) => {
    const k = SEGS.findIndex((s) => s.stop === id)
    const max = document.documentElement.scrollHeight - window.innerHeight
    window.scrollTo({ top: ((START[k] + SEGS[k].len / 2) / TOTAL) * max, behavior: reduce ? 'auto' : 'smooth' })
  }

  return (
    <div className="lap-root">
      <canvas ref={canvas} className="lap-canvas" aria-label="A lap of the Chirag GP street circuit in Monte Carlo" />
      <div className="lap-shade" aria-hidden />

      <header className="lap-top">
        <span className="lap-brand">
          CHIRAG <b>GP</b>
        </span>
        <nav className="lap-top-actions" aria-label="Quick links">
          <Actions />
        </nav>
      </header>

      <section className="lap-hero" style={{ opacity: heroShow, visibility: heroShow > 0.02 ? 'visible' : 'hidden' }}>
        <div className="gp-eyebrow">Mesa School of Business · PGP Batch 2027</div>
        <h1>
          CHIRAG <span>GP</span>
        </h1>
        <p className="gp-lead">
          Hey, I'm Chirag. An operator who learned business from the numbers up and now builds with AI. Scroll to ride
          one lap of Monte Carlo: three stops, one for each chapter of my career.
        </p>
        <div className="lap-hero-actions">
          <Actions big />
        </div>
        <p className="lap-hint" aria-hidden>
          Scroll to ride the lap <span>↓</span>
        </p>
      </section>

      {STOPS.map((s) => {
        const show = seg.stop === s.id ? (reduce ? 1 : fade(pos.t)) : 0
        return show > 0.01 ? <StopCard key={s.id} stop={s} show={show} /> : null
      })}

      <section className="lap-end" style={{ opacity: endShow, visibility: endShow > 0.02 ? 'visible' : 'hidden' }}>
        <div className="gp-eyebrow">Lap complete</div>
        <h2>Thanks for riding along.</h2>
        <p className="gp-lead">Grab the PDF for your records, read the full résumé, or take the wheel yourself.</p>
        <div className="lap-hero-actions">
          <Actions big />
        </div>
      </section>

      <footer className="lap-rail" aria-label="Lap progress">
        <div className="lap-next">
          {seg.stop ? (
            <>
              <span>Stop</span> {STOPS.find((x) => x.id === seg.stop)?.title}
            </>
          ) : next ? (
            <>
              <span>Next</span> {next.title}
            </>
          ) : (
            <>
              <span>Finish</span> Start / Finish
            </>
          )}
        </div>
        <div className="lap-bar">
          <div className="lap-fill" ref={fill} />
          {STOPS.map((s) => (
            <button
              key={s.id}
              className={`lap-mark${pos.lap >= AT[s.id] - 1e-3 ? ' done' : ''}`}
              style={{ left: `${AT[s.id] * 100}%`, ['--accent' as string]: s.accent }}
              onClick={() => goTo(s.id)}
              aria-label={`${s.corner}: ${s.title}`}
            >
              {s.corner}
            </button>
          ))}
        </div>
      </footer>

      {/* the scroll track: its height is what the lap is played against */}
      <div className="lap-track" style={{ height: `${TOTAL * 100}vh` }} aria-hidden />
    </div>
  )
}
