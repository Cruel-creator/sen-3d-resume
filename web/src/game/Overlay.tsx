// Career overlays for Chirag GP: intro, stop cards, toast, team radio, touch pedals and the podium.
// They read the zustand game store; the Monaco circuit (src/monaco) drives it.
import { useEffect, useState, type PointerEvent } from 'react'
import { PALETTE, PRODUCTS, RADIO, STOPS } from './data'
import { setInput } from './input'
import { useGame } from './store'
import './game.css'

export const RESUME_HREF = '#resume'

export function formatTime(s: number) {
  const m = Math.floor(s / 60)
  const r = s - m * 60
  return `${m}:${r.toFixed(1).padStart(4, '0')}`
}

export function Progress() {
  const visited = useGame((s) => s.visited)
  const active = useGame((s) => s.activeStop)
  const reopen = useGame((s) => s.reopen)
  return (
    <ol className="gp-progress">
      {STOPS.map((s) => {
        const done = visited.includes(s.id)
        return (
          <li key={s.id} className={done ? 'done' : ''} style={{ ['--accent' as string]: s.accent }}>
            {done ? (
              // a stop you've passed can be reopened here, so its card (and the pit's demo links) stays reachable
              <button
                type="button"
                aria-pressed={active === s.id}
                aria-label={`${active === s.id ? 'Close' : 'Reopen'} ${s.title}`}
                onClick={(e) => {
                  reopen(s.id)
                  e.currentTarget.blur() // Space and the arrow keys go back to driving
                }}
              >
                <b>{s.corner}</b>
                <span>{s.title}</span>
              </button>
            ) : (
              <>
                <b>{s.corner}</b>
                <span>{s.title}</span>
              </>
            )}
          </li>
        )
      })}
    </ol>
  )
}

export function StopCard() {
  const id = useGame((s) => s.activeStop)
  const close = useGame((s) => s.closeStop)
  const pinned = useGame((s) => s.pinned)
  const stop = STOPS.find((s) => s.id === id)
  // a card met on track closes itself after 9 s, long enough to read it through (3.5 s closed it
  // mid-sentence); hovering pauses it, and a card reopened from the progress list stays until it is closed
  const [hold, setHold] = useState(false)
  useEffect(() => setHold(false), [id])
  useEffect(() => {
    if (!stop || hold || pinned) return
    const t = window.setTimeout(close, 9000)
    return () => window.clearTimeout(t)
  }, [stop, close, hold, pinned])
  if (!stop) return null
  return (
    <aside
      className="gp-card"
      style={{ ['--accent' as string]: stop.accent }}
      key={stop.id}
      onPointerEnter={() => setHold(true)}
      onPointerLeave={() => setHold(false)}
    >
      <button className="gp-card-x" onClick={close} aria-label="Close">
        ×
      </button>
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
                <a href={a.link} target="_blank" rel="noopener noreferrer">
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

export function Toast() {
  const toast = useGame((s) => s.toast)
  const setToast = useGame((s) => s.setToast)
  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 3500)
    return () => window.clearTimeout(t)
  }, [toast, setToast])
  return toast ? <div className="gp-toast">{toast}</div> : null
}

/** Flat portrait of the mascot for the team radio: quiff, black glasses, black tee, Mesa pin. */
export function ChiragAvatar() {
  return (
    <svg className="gp-avatar" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="32" fill={PALETTE.lavender} />
      <clipPath id="gp-av-clip">
        <circle cx="32" cy="32" r="32" />
      </clipPath>
      <g clipPath="url(#gp-av-clip)">
        <path d="M8 66 C10 52 21 47 32 47 C43 47 54 52 56 66Z" fill="#16161a" />
        <circle cx="41" cy="56" r="2.6" fill="#1f5b58" stroke="#c9f1e8" strokeWidth="0.8" />
        <rect x="28" y="38" width="8" height="10" rx="3" fill={PALETTE.skin} />
        <ellipse cx="19.5" cy="31" rx="2.6" ry="3.4" fill={PALETTE.skin} />
        <ellipse cx="44.5" cy="31" rx="2.6" ry="3.4" fill={PALETTE.skin} />
        <ellipse cx="32" cy="30" rx="12.5" ry="14.5" fill={PALETTE.skin} />
        <path d="M19 27 C17 16 23 10 32 10 C41 10 47 16 45 27 C43 21 39 19 33 20 C28 18 23 20 20.5 24 Z" fill={PALETTE.hair} />
        <circle cx="25" cy="13" r="6" fill={PALETTE.hair} />
        <circle cx="33" cy="10.5" r="7" fill={PALETTE.hair} />
        <circle cx="40.5" cy="13.5" r="5.5" fill={PALETTE.hair} />
        <path d="M22.5 24.5 L29.5 24 M34.5 24 L41.5 24.5" stroke={PALETTE.hair} strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="26.3" cy="29.6" r="1.4" fill="#120c08" />
        <circle cx="37.7" cy="29.6" r="1.4" fill="#120c08" />
        <rect x="21.2" y="26.2" width="10" height="7" rx="1.6" fill="rgba(223,234,255,0.18)" stroke="#0b0b0d" strokeWidth="1.8" />
        <rect x="32.8" y="26.2" width="10" height="7" rx="1.6" fill="rgba(223,234,255,0.18)" stroke="#0b0b0d" strokeWidth="1.8" />
        <path d="M31.2 28 L32.8 28" stroke="#0b0b0d" strokeWidth="1.6" />
        <path d="M28.5 38 Q32 40.6 35.5 38" stroke="#6b3326" strokeWidth="1.5" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  )
}

export function Radio() {
  const open = useGame((s) => s.radioOpen)
  const setRadio = useGame((s) => s.setRadio)
  const [pick, setPick] = useState(0)
  if (!open) return null
  return (
    <div className="gp-radio" role="dialog" aria-label="Ask Chirag">
      <div className="gp-radio-head">
        <span className="gp-radio-dot" /> TEAM RADIO · ASK CHIRAG
        <button onClick={() => setRadio(false)} aria-label="Close radio">
          ×
        </button>
      </div>
      <div className="gp-radio-qs">
        {RADIO.map((r, k) => (
          <button key={r.q} className={k === pick ? 'on' : ''} onClick={() => setPick(k)}>
            {r.q}
          </button>
        ))}
      </div>
      <div className="gp-radio-body">
        <ChiragAvatar />
        <p className="gp-radio-a" key={pick}>
          <b>Chirag:</b> {RADIO[pick].a}
        </p>
      </div>
    </div>
  )
}

export function TouchPad() {
  const bind = (k: 'up' | 'down' | 'left' | 'right') => ({
    onPointerDown: (e: PointerEvent) => {
      ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
      setInput(k, true)
    },
    onPointerUp: () => setInput(k, false),
    onPointerCancel: () => setInput(k, false),
    onPointerLeave: () => setInput(k, false),
  })
  return (
    <div className="gp-touch" aria-hidden="true">
      <div className="gp-touch-steer">
        <button {...bind('left')}>◀</button>
        <button {...bind('right')}>▶</button>
      </div>
      <div className="gp-touch-pedals">
        <button className="brake" {...bind('down')}>
          BRAKE
        </button>
        <button className="gas" {...bind('up')}>
          GAS
        </button>
      </div>
    </div>
  )
}

export function Intro() {
  const startRace = useGame((s) => s.start)
  // on a phone, go full screen and sideways like a console game (Android; iOS ignores both, and that's fine)
  const start = () => {
    if (window.matchMedia?.('(pointer: coarse)').matches) {
      const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void }
      const fs = el.requestFullscreen?.({ navigationUI: 'hide' }) ?? el.webkitRequestFullscreen?.()
      Promise.resolve(fs)
        .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape'))
        .catch(() => {})
    }
    startRace()
  }
  return (
    <div className="gp-overlay gp-intro">
      <div className="gp-intro-card">
        <div className="gp-eyebrow">Mesa School of Business · PGP Batch 2027</div>
        <h1>
          CHIRAG <span>GP</span>
        </h1>
        <p className="gp-lead">
          Hey, I'm Chirag. An operator who learned business from the numbers up and now builds with AI.
          One lap of Monte Carlo, three stops: one for each chapter of my career. The pit garage at La Rascasse is where my AI agents live.
        </p>
        <div className="gp-keys gp-keys-touch">
          <span>
            Hold <kbd>Throttle</kbd>: the car steers itself
          </span>
          <span>
            <kbd>◀</kbd>
            <kbd>▶</kbd> steer yourself (optional)
          </span>
          <span>
            <kbd>Brake</kbd> slow down
          </span>
          <span>
            <kbd>↺</kbd> back on track
          </span>
          <span className="gp-rotate">Turn your phone sideways for the best view</span>
        </div>
        <div className="gp-keys gp-keys-kb">
          <span>
            Hold <kbd>W</kbd>
            <kbd>↑</kbd>: the car steers itself
          </span>
          <span>
            <kbd>S</kbd>
            <kbd>↓</kbd> brake
          </span>
          <span>
            <kbd>A</kbd>
            <kbd>D</kbd> steer yourself (optional)
          </span>
          <span>
            <kbd>R</kbd> back on track
          </span>
        </div>
        <div className="gp-actions">
          <button className="gp-btn primary" onClick={start} autoFocus>
            Start engine
          </button>
          <a className="gp-btn" href={RESUME_HREF}>
            Skip to résumé
          </a>
          <a className="gp-btn" href={`${import.meta.env.BASE_URL}cv/Chirag-Golechha-CV.pdf`} download="Chirag-Golechha-CV.pdf">
            Download CV
          </a>
        </div>
      </div>
    </div>
  )
}

// every agent with a live demo, offered again on the podium
const AGENTS = STOPS.flatMap((s) => s.agents ?? [])
const DEMOS = [...AGENTS, ...PRODUCTS].filter((a): a is typeof a & { link: string } => !!a.link)

export function Podium() {
  const lapTime = useGame((s) => s.lapTime)
  const again = useGame((s) => s.raceAgain)
  return (
    <div className="gp-overlay gp-podium">
      <div className="gp-intro-card">
        <div className="gp-eyebrow">Chequered flag</div>
        <h1>
          P1 · <span>CHIRAG</span>
        </h1>
        <p className="gp-lead">
          Lap complete{lapTime ? ` in ${formatTime(lapTime)}` : ''}. Jain → ApClub → Mesa. Finance foundations,
          ops results, and now AI agents that do real work.
        </p>
        <ul className="gp-podium-stats">
          <li>
            <b>₹7L → ₹26L</b>monthly revenue at ApClub
          </li>
          <li>
            <b>{AGENTS.length}</b>AI agents shipped at Mesa
          </li>
        </ul>
        {DEMOS.length > 0 && (
          <div className="gp-podium-demos">
            <span>Try them live</span>
            {DEMOS.map((a) => (
              <a key={a.name} href={a.link} target="_blank" rel="noopener noreferrer">
                {a.logo && <img src={a.logo} alt="" width={16} height={16} />}
                {a.name} ↗
              </a>
            ))}
          </div>
        )}
        <div className="gp-actions">
          <a className="gp-btn primary" href={RESUME_HREF}>
            Full résumé
          </a>
          <button className="gp-btn" onClick={again}>
            Race again
          </button>
        </div>
      </div>
    </div>
  )
}

