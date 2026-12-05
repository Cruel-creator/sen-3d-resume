// Race audio with the Web Audio API. The engine is built from two real recordings, looped and re-pitched with
// the revs: a turbo V6 growl for low revs that hands over to an F1 scream up top, with a starter whir and a
// catch-and-blip when the race starts. Tyres, wind, kerbs, the tunnel echo and the crowd are synthesised.
// Starts on the first race (a user gesture), and can be muted with M or the HUD.
//
// Engine loops (public/monaco/audio), both CC0 / public domain from freesound.org:
//   engine_hi.mp3 - "F-1-race-cars-restart-1stLap-Turn11-DR081" by Ears68 (2012 Australian GP), freesound.org/s/150338
//   engine_lo.mp3 - "Long Beach Indy Car 2014-04-13" by Josh Herman, freesound.org/s/235261
// Each file is one seamless loop padded at both ends, so any window of loop length inside it repeats cleanly.
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGame } from '../game/store'
import { tele, type CamMode } from './Drive'
import { crowdState } from './crowd'

// ---------------------------------------------------------------- on/off, shared with the HUD

const KEY = 'cg-sound'
let on = (() => {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
})()
const listeners = new Set<() => void>()
export function toggleSound() {
  on = !on
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    /* private mode */
  }
  listeners.forEach((l) => l())
}
export function useSound() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => on,
  )
}

// ---------------------------------------------------------------- the audio graph

function noiseBuffer(ctx: AudioContext) {
  const len = ctx.sampleRate * 2
  const b = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = b.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  return b
}

function shaperCurve(k: number) {
  const c = new Float32Array(1024)
  for (let i = 0; i < c.length; i++) {
    const x = (i / (c.length - 1)) * 2 - 1
    c[i] = Math.tanh(k * x) / Math.tanh(k)
  }
  return c
}

function build() {
  const ctx = new AudioContext()
  const now = ctx.currentTime
  const master = ctx.createGain()
  master.gain.value = 0
  const comp = ctx.createDynamicsCompressor()
  comp.threshold.value = -14
  comp.ratio.value = 4
  master.connect(comp).connect(ctx.destination)
  const buf = noiseBuffer(ctx)

  const osc = (type: OscillatorType, f: number) => {
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.value = f
    o.start(now)
    return o
  }
  const gain = (v: number) => {
    const g = ctx.createGain()
    g.gain.value = v
    return g
  }
  const filter = (type: BiquadFilterType, f: number, q = 0.7) => {
    const b = ctx.createBiquadFilter()
    b.type = type
    b.frequency.value = f
    b.Q.value = q
    return b
  }
  const noise = () => {
    const s = ctx.createBufferSource()
    s.buffer = buf
    s.loop = true
    s.start(now, Math.random() * 1.5)
    return s
  }

  // fallback engine (used only until the recordings load, or if they fail): firing order, crank order and a
  // harmonic, driven hard into a soft clipper
  const fire = osc('sawtooth', 300)
  const crank = osc('sawtooth', 150)
  const harm = osc('triangle', 600)
  const mix = gain(1)
  fire.connect(gain(0.5)).connect(mix)
  crank.connect(gain(0.55)).connect(mix)
  harm.connect(gain(0.15)).connect(mix)
  const shaper = ctx.createWaveShaper()
  shaper.curve = shaperCurve(2.6)
  shaper.oversample = '2x'
  const tone = filter('lowpass', 1500, 1.4)
  const synth = gain(1)
  const engine = gain(0)
  mix.connect(shaper).connect(synth).connect(tone).connect(engine).connect(master)

  // recorded engine: two loops, re-pitched with the revs and cross-faded (low revs -> V6, high revs -> F1)
  const lo = gain(0)
  const hi = gain(0)
  lo.connect(tone)
  hi.connect(tone)
  const rec: { lo: AudioBufferSourceNode | null; hi: AudioBufferSourceNode | null } = { lo: null, hi: null }
  const loop = (file: string, out: GainNode, key: 'lo' | 'hi') =>
    fetch(`${import.meta.env.BASE_URL}monaco/audio/${file}`)
      .then((r) => r.arrayBuffer())
      .then((b) => ctx.decodeAudioData(b))
      .then((buf) => {
        const src = ctx.createBufferSource()
        src.buffer = buf
        src.loop = true
        src.loopStart = 0.25
        src.loopEnd = buf.duration - 0.25
        src.connect(out)
        src.start(ctx.currentTime, 0.25)
        rec[key] = src
      })
  Promise.all([loop('engine_lo.mp3', lo, 'lo'), loop('engine_hi.mp3', hi, 'hi')]).catch(() => {
    rec.lo = rec.hi = null // keep the synth
  })

  // starter motor: a geared whir with a chug, for the first second of the race
  const sm = osc('sawtooth', 70)
  sm.frequency.setValueAtTime(70, now)
  sm.frequency.linearRampToValueAtTime(125, now + 0.9)
  const starter = gain(0.65)
  osc('sine', 18).connect(gain(0.35)).connect(starter.gain)
  const sEnv = gain(0)
  sm.connect(filter('lowpass', 900, 1.2)).connect(starter).connect(sEnv).connect(master)
  sEnv.gain.setValueAtTime(0, now)
  sEnv.gain.linearRampToValueAtTime(0.5, now + 0.08)
  sEnv.gain.setValueAtTime(0.5, now + 0.85)
  sEnv.gain.linearRampToValueAtTime(0, now + 1.05)
  sm.stop(now + 1.2)
  // turbo / energy-recovery whine
  const whine = osc('sine', 3000)
  const whineG = gain(0)
  whine.connect(whineG).connect(master)

  // tunnel: short slap-back echo off the walls
  const send = gain(0)
  const delay = ctx.createDelay(0.5)
  delay.delayTime.value = 0.055
  const fb = gain(0.45)
  const dark = filter('lowpass', 2400)
  engine.connect(send).connect(delay).connect(dark).connect(fb).connect(delay)
  dark.connect(master)

  // tyres on the road, wind over the car
  const road = gain(0)
  noise().connect(filter('bandpass', 320, 0.8)).connect(road).connect(master)
  const wind = gain(0)
  noise().connect(filter('highpass', 1400)).connect(wind).connect(master)
  // kerbs: low rumble chopped by the ridges
  const kerb = gain(0)
  const kerbDepth = gain(0)
  osc('square', 26).connect(kerbDepth).connect(kerb.gain)
  noise().connect(filter('lowpass', 170, 1.2)).connect(kerb).connect(master)
  // crowd: two voice bands of noise
  const crowd = gain(0)
  const c1 = noise()
  c1.connect(filter('bandpass', 850, 0.9)).connect(crowd)
  c1.connect(filter('bandpass', 2300, 1.4)).connect(gain(0.5)).connect(crowd)
  crowd.connect(master)

  return { ctx, master, fire, crank, harm, tone, engine, synth, lo, hi, rec, born: now, whine, whineG, send, road, wind, kerbDepth, crowd }
}

type Graph = ReturnType<typeof build>

/** How loud the car is from each camera (a heli shot hears far less engine than the cockpit). */
const CAM_GAIN: Record<CamMode, number> = { chase: 1, onboard: 1.15, tv: 0.55, heli: 0.35 }

export default function Sound({ cam }: { cam: CamMode }) {
  const phase = useGame((g) => g.phase)
  const enabled = useSound()
  const g = useRef<Graph | null>(null)
  const st = useRef({ load: 0, rpm: 0.3, swell: 0, cheer: 0, t: 0 })

  // the race start is a user gesture, so the context may start then
  useEffect(() => {
    if (phase === 'racing' && !g.current && enabled) {
      try {
        g.current = build()
        if (import.meta.env.DEV) (window as any).__snd = g.current
      } catch {
        g.current = null
      }
    }
    if (phase === 'finished') st.current.cheer = 1
    g.current?.ctx.resume()
  }, [phase, enabled])

  // pause the audio thread while the tab is hidden
  useEffect(() => {
    const vis = () => {
      const c = g.current?.ctx
      if (!c) return
      if (document.hidden) c.suspend()
      else c.resume()
    }
    document.addEventListener('visibilitychange', vis)
    return () => document.removeEventListener('visibilitychange', vis)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target
      if (e.code === 'KeyM' && !(t instanceof HTMLInputElement) && !(t instanceof HTMLTextAreaElement)) toggleSound()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(
    () => () => {
      g.current?.ctx.close()
      g.current = null
    },
    [],
  )

  useFrame((_, dtRaw) => {
    const a = g.current
    if (!a) return
    const dt = Math.min(dtRaw, 0.1)
    const s = st.current
    s.t += dt
    const T = a.ctx.currentTime
    const set = (p: AudioParam, v: number, tc = 0.05) => p.setTargetAtTime(v, T, tc)
    set(a.master.gain, enabled ? 0.55 : 0, 0.08)
    if (!enabled) return
    const sp = Math.min(1, tele.kmh / 130)

    // start-up: silent while the starter turns, then the engine catches with a blip and settles to idle
    const age = T - a.born
    const caught = age > 0.95
    const blip = age > 0.95 && age < 1.35 ? 0.3 : 0
    // revs: idle at a standstill, otherwise the gearbox rpm (0.35..1 across each gear)
    const rpmTarget = (tele.kmh < 3 ? 0.28 + tele.throttle * 0.1 : tele.rpm) + blip
    s.rpm += ((caught ? rpmTarget : 0.12) - s.rpm) * Math.min(1, dt * 14)
    s.load += (Math.max(tele.throttle, blip ? 1 : 0) - s.load) * Math.min(1, dt * 8)
    const f = ((4000 + s.rpm * 8000) / 60) * 3 // V6 firing frequency (fallback synth)
    set(a.fire.frequency, f, 0.02)
    set(a.crank.frequency, f / 2, 0.02)
    set(a.harm.frequency, f * 2.01, 0.02)
    const camG = CAM_GAIN[cam]
    const tun = tele.tunnel
    const on = caught ? 1 : 0
    const { lo, hi } = a.rec
    if (lo && hi) {
      // pitch of the firing note: ~260 Hz at idle up to ~1150 Hz at the limiter; each loop's own note is 695 / 930 Hz
      const note = 260 + Math.max(-0.4, Math.min(1, (s.rpm - 0.28) / 0.72)) * 890
      set(lo.playbackRate, note / 695, 0.02)
      set(hi.playbackRate, note / 930, 0.02)
      let w = Math.max(0, Math.min(1, (s.rpm - 0.3) / 0.25)) // V6 only at idle and crawling, F1 from mid revs up
      w = w * w * (3 - 2 * w)
      set(a.lo.gain, Math.cos((w * Math.PI) / 2), 0.03)
      set(a.hi.gain, Math.sin((w * Math.PI) / 2), 0.03)
      set(a.synth.gain, 0, 0.1)
      // open throttle is bright and loud; lifting muffles it
      set(a.tone.frequency, 700 + s.load * 7000 + s.rpm * 1500, 0.04)
      set(a.engine.gain, (0.35 + 0.65 * s.load) * 0.42 * camG * (1 + 0.35 * tun) * on, 0.04)
    } else {
      set(a.tone.frequency, 500 + s.load * 3200 + s.rpm * 1400, 0.04)
      set(a.engine.gain, (0.12 + 0.3 * s.load + 0.06 * s.rpm) * camG * (1 + 0.35 * tun) * on, 0.04)
    }
    set(a.whine.frequency, 1800 + s.rpm * 3400, 0.05)
    set(a.whineG.gain, 0.012 * s.load * s.rpm * camG, 0.1)
    set(a.send.gain, tun * 0.7, 0.15)

    set(a.road.gain, 0.07 * sp * camG, 0.1)
    set(a.wind.gain, 0.05 * sp * sp * (cam === 'onboard' ? 1.4 : 0.8) * (1 - 0.6 * tun), 0.1)
    set(a.kerbDepth.gain, 0.35 * tele.kerb * camG, 0.03)

    // crowd: a murmur everywhere, swelling past the stands as the car goes by, a roar at the flag
    const lv = crowdState.level
    const near = lv ? (lv[tele.idx % lv.length] ?? 0) : 0
    s.swell += (near * (0.4 + 0.6 * sp) - s.swell) * Math.min(1, dt * 1.5)
    s.cheer = Math.max(0, s.cheer - dt * 0.09)
    const wobble = 0.85 + 0.15 * Math.sin(s.t * 0.7) * Math.sin(s.t * 1.9 + 1)
    set(a.crowd.gain, (0.015 + 0.16 * s.swell + 0.3 * s.cheer) * wobble * (1 - 0.8 * tun), 0.25)
  })

  return null
}
