// Chirag GP: the real Monte Carlo street circuit rebuilt from OpenStreetMap, with the career stops on the lap.
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Environment, Sky, useProgress } from '@react-three/drei'
import * as THREE from 'three'
import { bindKeyboard, setInput } from '../game/input'
import { useGame } from '../game/store'
import { Intro, Podium, Progress, RESUME_HREF, Radio, StopCard, Toast } from '../game/Overlay'
// first: swaps in the height haze before any material compiles
import { Haze } from './atmosphere'
import { quality } from './quality'
import Post, { look } from './post'
import { night } from './textures'
import { placeStops, StopGantries, type PlacedStop } from './stops'
import { loadMonaco, type Monaco as MonacoData } from './data'
import CircuitArt from './CircuitArt'
import World from './World'
import Landmarks from './landmarks'
import Sound, { toggleSound, useSound } from './sound'
import Sparks from './sparks'
import Skids from './skids'
import Clouds from './clouds'
import { MusicButton, MusicPlayer } from './Music'
import Ghost from './ghost'
import { MOODS, SUN, cycleMood, dusk, moodNow, useMood } from './mood'
import Drive, { CAM_MODES, SUN_DIR, tele, type CamMode } from './Drive'
import './monaco.css'

const fmt = (ms: number) => {
  if (!ms) return '–:––.–––'
  const m = Math.floor(ms / 60000)
  const s = (ms % 60000) / 1000
  return `${m}:${s.toFixed(3).padStart(6, '0')}`
}

/** Flags the scene as ready once a few frames have actually been drawn (shaders compiled, HDR in). */
/**
 * Keeps the race smooth on weak GPUs: every second it checks the frame rate and steps the render
 * resolution down when it falls under ~50 fps, and back up when it holds 58+. The game is limited by
 * per-pixel work (post-processing), so resolution is the lever that actually moves the frame rate.
 */
function Governor({ min, max }: { min: number; max: number }) {
  const setDpr = useThree((s) => s.setDpr)
  const st = useRef({ dpr: max, t: 0, n: 0, good: 0, skip: 2 })
  const off = useMemo(() => new URLSearchParams(window.location.search).has('nogov'), []) // ?nogov: fixed resolution, for screenshots
  useFrame((_, dt) => {
    const g = st.current
    if (off) return
    g.t += Math.min(dt, 0.25)
    g.n++
    if (g.t < 1) return
    const fps = g.n / g.t
    g.t = 0
    g.n = 0
    if (g.skip > 0) {
      g.skip-- // ignore the first seconds (textures uploading, shaders finishing)
      return
    }
    if (fps <= 58) g.good = 0
    if (fps < 50 && g.dpr > min) {
      g.dpr = Math.max(min, g.dpr * (fps < 35 ? 0.8 : 0.9))
      g.good = 0
      setDpr(g.dpr)
    } else if (fps > 58 && g.dpr < max && ++g.good >= 3) {
      g.dpr = Math.min(max, g.dpr * 1.1)
      g.good = 0
      setDpr(g.dpr)
    }
    if (import.meta.env.DEV) (window as any).__mcPerf = { fps: Math.round(fps), dpr: +g.dpr.toFixed(2) }
  })
  return null
}

function Ready({ onReady }: { onReady: () => void }) {
  const frames = useRef(0)
  const { scene, gl } = useThree()
  useEffect(() => {
    // dev-only handle for performance checks from the browser console
    if (import.meta.env.DEV) Object.assign(window as any, { __mcDev: { scene, gl } })
  }, [scene, gl])
  useFrame(() => {
    if (++frames.current === 4) onReady()
  })
  return null
}

/**
 * Compiles every shader before the first frame is drawn. Drawing first would compile them one by one
 * on the main thread (a multi-second freeze on phones); compileAsync lets the GPU driver do it in the
 * background where the browser supports that. The canvas stays paused until this finishes.
 */
/**
 * Weak GPUs (quality.reflections off): take the sky reflection off the scene, where every pixel of the city
 * sampled it (about a quarter of the frame), and give it to the car alone, whose glossy paint needs it and
 * which covers a small part of the screen. Runs before the shaders are built and again whenever a new
 * lighting mood redraws the reflection, before that frame renders, so the city never compiles with it.
 */
function moveReflectionsToCar(scene: THREE.Scene) {
  const env = scene.environment
  if (!env) return
  scene.environment = null
  scene.getObjectByName('player-car')?.traverse((o: any) => {
    for (const m of [].concat(o.material ?? [])) {
      const mat = m as THREE.MeshStandardMaterial
      if (!mat.isMeshStandardMaterial || mat.envMap === env) continue
      if (!mat.envMap) mat.needsUpdate = true
      mat.envMap = env
    }
  })
}

function CarOnlyReflections() {
  const scene = useThree((s) => s.scene)
  useFrame(() => moveReflectionsToCar(scene))
  return null
}

/**
 * Uploads every mesh's buffers and every texture to the GPU, and builds their shaders, before the race. three.js
 * does both the first time an object is drawn, so the city used to arrive in batches as the race camera swung
 * round and the draw distance let far pieces in: ~150 geometries and ~20 textures in the first seconds of a
 * lap, each batch a 100–400 ms freeze on integrated GPUs.
 *
 * revealLater shows, for one call, what is hidden now but will draw later: far pieces (draw distance, cull.ts)
 * and Chirag in or beside the car (game/Car.tsx), with frustum culling off. Not every hidden object: some are
 * never meant to draw, and drawing them all made loading 7× slower. It returns the undo.
 */
function revealLater(scene: THREE.Scene) {
  const saved: [THREE.Object3D, boolean, boolean][] = []
  scene.traverse((o) => {
    saved.push([o, o.visible, o.frustumCulled])
    o.frustumCulled = false
    if (o.userData.far || o.userData.prime) o.visible = true
  })
  return () => {
    for (const [o, visible, culled] of saved) {
      o.visible = visible
      o.frustumCulled = culled
    }
  }
}

/** Builds the shaders (in the background where the browser can), then draws everything once into a 1×1 target. */
function warmPass(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const target = new THREE.WebGLRenderTarget(1, 1)
  const prev = gl.getRenderTarget()
  // The scene is drawn into the post-processing buffer, not the screen, so every material really runs with
  // linear output. three picks the output variant from the bound render target, so compile with one bound:
  // compiling for the screen built sRGB variants that were then thrown away and rebuilt one by one on the
  // first frames (a ~9 s freeze on integrated GPUs). compileAsync collects its materials during the call.
  let undo = revealLater(scene)
  gl.setRenderTarget(target)
  const done = gl.compileAsync(scene, camera)
  gl.setRenderTarget(prev)
  undo()
  return done
    .catch(() => {})
    .then(() => {
      undo = revealLater(scene)
      gl.setRenderTarget(target)
      gl.render(scene, camera)
      gl.setRenderTarget(prev)
      undo()
      target.dispose()
    })
}

function Warmup({ onDone }: { onDone: () => void }) {
  const { gl, scene, camera } = useThree()
  useEffect(() => {
    let live = true
    if (import.meta.env.DEV) Object.assign(window as any, { __mcGl: gl, __mcScene: scene })
    if (!quality().reflections) moveReflectionsToCar(scene)
    warmPass(gl, scene, camera).then(() => live && onDone())
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // A second pass once the opening screen has drawn a few frames: the sky reflection and lighting are only
  // final by then, and on full settings every shader depends on them, so pieces first seen mid-race (the stop
  // gantries, the tunnel lights) were still building their shaders at the start line (200–450 ms freezes).
  const frames = useRef(0)
  useFrame(() => {
    if (++frames.current === 30) warmPass(gl, scene, camera)
  })
  return null
}

/**
 * The loading screen, in the boot screen's look (index.html), with real stages: the circuit data, then the
 * car and textures (three's loading manager), then the shader warm-up. It fades out once frames are drawing.
 */
function Loader({ m, warm, ready, err }: { m: boolean; warm: boolean; ready: boolean; err: string }) {
  const { active, progress } = useProgress()
  const [gone, setGone] = useState(false)
  // three's loader adds files as it discovers them, so its percentage can step back; the bar never does
  const shown = useRef(0)
  useEffect(() => {
    if (!ready) return
    const t = window.setTimeout(() => setGone(true), 600)
    return () => window.clearTimeout(t)
  }, [ready])
  if (gone) return null
  const [line, target] = err
    ? [`Could not load the circuit. Try a refresh.`, 0]
    : !m
      ? ['Surveying Monte Carlo…', 0.15]
      : active || progress < 100
        ? ['Rolling the car out of the garage…', 0.3 + (0.45 * progress) / 100]
        : !warm
          ? ['Warming the tyres…', 0.85]
          : ['Lights out…', 1]
  const p = (shown.current = Math.max(shown.current, target))
  return (
    <div className={`cg-boot${ready ? ' out' : ''}`} role="status" aria-live="polite">
      <div className="cg-boot-in">
        <div className="cg-boot-eyebrow">Chirag GP · Monte Carlo</div>
        <p className="cg-boot-line">{line}</p>
        {!err && (
          <div className="cg-boot-bar">
            <i style={{ transform: `scaleX(${p})` }} />
          </div>
        )}
      </div>
    </div>
  )
}

const CAM_LABEL: Record<CamMode, string> = { chase: 'Chase', onboard: 'Onboard', tv: 'TV', heli: 'Heli' }

function Minimap({ m, stops }: { m: MonacoData; stops: PlacedStop[] }) {
  const visited = useGame((g) => g.visited)
  const dot = useRef<SVGCircleElement>(null)
  const { d, vb } = useMemo(() => {
    const pts = m.track.pts
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
    for (const p of pts) {
      minX = Math.min(minX, p.x)
      maxX = Math.max(maxX, p.x)
      minZ = Math.min(minZ, p.z)
      maxZ = Math.max(maxZ, p.z)
    }
    const pad = 40
    const path = pts.filter((_, i) => i % 6 === 0).map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(0)} ${p.z.toFixed(0)}`).join(' ') + 'Z'
    return { d: path, vb: `${minX - pad} ${minZ - pad} ${maxX - minX + pad * 2} ${maxZ - minZ + pad * 2}` }
  }, [m])
  useEffect(() => {
    let raf = 0
    const tick = () => {
      dot.current?.setAttribute('cx', tele.x.toFixed(1))
      dot.current?.setAttribute('cy', tele.z.toFixed(1))
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [])
  const sf = m.track.pts[0]
  return (
    <svg className="mc-map" viewBox={vb} aria-label="Circuit map">
      <path d={d} className="mc-map-track" />
      <path d={d} className="mc-map-line" />
      <rect x={sf.x - 4} y={sf.z - 14} width={8} height={28} className="mc-map-sf" />
      {stops.map(({ stop, i }) => (
        <circle
          key={stop.id}
          cx={m.track.pts[i].x}
          cy={m.track.pts[i].z}
          r={26}
          fill={visited.includes(stop.id) ? stop.accent : 'transparent'}
          stroke={stop.accent}
          strokeWidth={12}
        />
      ))}
      <circle ref={dot} r={22} className="mc-map-car" />
    </svg>
  )
}

function Hud({ m, stops, cam, onCam }: { m: MonacoData; stops: PlacedStop[]; cam: CamMode; onCam: () => void }) {
  const radioOpen = useGame((g) => g.radioOpen)
  const setRadio = useGame((g) => g.setRadio)
  const sound = useSound()
  const mood = useMood()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyL' && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) cycleMood()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const r = {
    kmh: useRef<HTMLSpanElement>(null),
    gear: useRef<HTMLSpanElement>(null),
    rpm: useRef<HTMLDivElement>(null),
    lap: useRef<HTMLSpanElement>(null),
    cur: useRef<HTMLSpanElement>(null),
    last: useRef<HTMLSpanElement>(null),
    best: useRef<HTMLSpanElement>(null),
    next: useRef<HTMLSpanElement>(null),
    nextM: useRef<HTMLSpanElement>(null),
    say: useRef<HTMLParagraphElement>(null),
  }
  useEffect(() => {
    let raf = 0
    const tick = () => {
      const set = (k: keyof typeof r, v: string) => {
        const el = r[k].current
        if (el && el.textContent !== v) el.textContent = v
      }
      set('kmh', String(Math.round(tele.kmh)))
      set('gear', tele.gear < 0 ? 'R' : tele.kmh < 2 ? 'N' : String(tele.gear))
      set('lap', String(tele.lap))
      set('cur', fmt(tele.lapMs))
      set('last', fmt(tele.lastMs))
      set('best', fmt(tele.bestMs))
      set('next', tele.next)
      set('nextM', `${tele.nextM < 50 ? Math.round(tele.nextM) : Math.round(tele.nextM / 10) * 10} m`)
      // screen readers hear each finished lap once, not a clock ticking every frame
      if (tele.lastMs) set('say', `Lap complete in ${fmt(tele.lastMs)}. Best ${fmt(tele.bestMs)}.`)
      if (r.rpm.current) r.rpm.current.style.transform = `scaleX(${tele.rpm.toFixed(3)})`
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <>
      <p className="mc-sr" aria-live="polite" ref={r.say} />
      <div className="mc-timing" role="group" aria-label="Lap timing">
        <div className="mc-lap">
          LAP <span ref={r.lap}>1</span>
        </div>
        <div className="mc-time">
          <span ref={r.cur}>0:00.000</span>
        </div>
        <dl className="mc-splits">
          <dt>Last</dt>
          <dd ref={r.last} />
          <dt>Best</dt>
          <dd ref={r.best} />
        </dl>
      </div>
      <div className="mc-next">
        <span className="mc-next-k">Next</span>
        <span className="mc-next-n" ref={r.next} />
        <span className="mc-next-m" ref={r.nextM} />
      </div>
      <div className="mc-speed">
        <div className="mc-rpm">
          <div ref={r.rpm} />
        </div>
        <span className="mc-kmh" ref={r.kmh}>
          0
        </span>
        <span className="mc-unit">km/h</span>
        <span className="mc-gear" ref={r.gear}>
          N
        </span>
      </div>
      <Minimap m={m} stops={stops} />
      <button className="mc-cam" onClick={onCam} aria-label="Change camera (C)">
        Cam · {CAM_LABEL[cam]} <kbd>C</kbd>
      </button>
      <div className="mc-actions">
        <button className="gp-btn small" onClick={() => setRadio(!radioOpen)} aria-pressed={radioOpen}>
          Ask Chirag
        </button>
        <button className="gp-btn small" onClick={cycleMood} aria-label={`Light: ${MOODS[mood].label}. Change (L)`}>
          {MOODS[mood].label}
        </button>
        <button className="gp-btn small" onClick={toggleSound} aria-pressed={sound} aria-label={`Sound ${sound ? 'on' : 'off'} (M)`}>
          {sound ? 'Sound on' : 'Sound off'}
        </button>
        <MusicButton />
        <a className="gp-btn small" href={RESUME_HREF}>
          Résumé
        </a>
        {/* the PDF is what goes on record: one click from anywhere in the lap */}
        <a className="gp-btn small" href={`${import.meta.env.BASE_URL}cv/Chirag-Golechha-CV.pdf`} download="Chirag-Golechha-CV.pdf">
          CV (PDF)
        </a>
        {/* touch only: the keyboard has R for this */}
        <button className="gp-btn small mc-reset" onClick={() => setInput('reset', true)} aria-label="Back on track">
          ↺ Back on track
        </button>
      </div>
      <MusicPlayer />
      <Progress />
      <StopCard />
      <Toast />
      <Radio />
    </>
  )
}

function Touch() {
  const bind = (k: 'up' | 'down' | 'left' | 'right') => ({
    onPointerDown: (e: React.PointerEvent) => {
      setInput(k, true)
      try {
        // keep the press while the thumb slides a little off the button
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      } catch {
        /* pointer already gone */
      }
    },
    onPointerUp: () => setInput(k, false),
    onPointerCancel: () => setInput(k, false),
  })
  return (
    <div className="mc-touch" aria-hidden onContextMenu={(e) => e.preventDefault()}>
      <div className="mc-touch-l">
        <button {...bind('left')}>◀</button>
        <button {...bind('right')}>▶</button>
      </div>
      <div className="mc-touch-r">
        <button {...bind('down')}>Brake</button>
        <button className="mc-go" {...bind('up')}>
          Throttle
        </button>
      </div>
    </div>
  )
}

export default function Monaco() {
  const [m, setM] = useState<MonacoData | null>(null)
  const [err, setErr] = useState('')
  const [ready, setReady] = useState(false)
  const [warm, setWarm] = useState(false)
  const [cam, setCam] = useState<CamMode>('chase')
  const phase = useGame((g) => g.phase)
  const start = useGame((g) => g.start)
  const driving = phase === 'racing'
  const q = quality()
  const stops = useMemo(() => (m ? placeStops(m) : []), [m])
  const cycle = () => setCam((c) => CAM_MODES[(CAM_MODES.indexOf(c) + 1) % CAM_MODES.length])

  useEffect(() => {
    loadMonaco().then(setM, (e) => setErr(String(e)))
    document.title = 'Chirag GP · Monte Carlo'
  }, [])
  useEffect(() => bindKeyboard(), [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyC' && driving) cycle()
      // Enter on the focused Start button already clicks it; Space starts from anywhere else
      if (ready && phase === 'intro' && e.code === 'Space') start()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [driving, ready, phase, start])

  const moodId = useMood()
  const md = MOODS[moodId]
  // the evening's sunset moves with the race (DuskDriver)
  const skyRef = useRef<any>(null)
  const lv = moodNow()
  const sun = SUN_DIR.clone().multiplyScalar(1000)
  const sky = { turbidity: lv.turbidity, rayleigh: lv.rayleigh, mieCoefficient: lv.mie, mieDirectionalG: 0.88 }
  const box = q.tier === 'high' ? 140 : 90

  return (
    <div className="mc-root">
      {m && (
        <Canvas
          frameloop={warm ? 'always' : 'never'}
          shadows={q.realShadows}
          dpr={q.dpr}
          // canvas-level antialias is off: post-processing draws into its own (multisampled on high) target
          gl={{ antialias: false, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.95 }}
          // three asks the driver for every shader's error log the first time it is used, which waits for the
          // shader to finish building: a 450 ms stall at the start line on integrated GPUs. Dev builds keep it.
          onCreated={({ gl }) => {
            gl.debug.checkShaderErrors = import.meta.env.DEV
          }}
          camera={{ fov: 42, near: 0.5, far: 24000, position: [600, 300, 600] }}
        >
          {/* sea haze: distant hills and towers fade into a warm blue-grey */}
          <fog attach="fog" args={[md.fog, 260, 5200]} />
          <Haze />
          <Clouds tier={q.tier} />
          <Sky ref={skyRef} sunPosition={[sun.x, sun.y, sun.z]} {...sky} distance={20000} />
          {m && <DuskDriver track={m.track} sky={skyRef} />}
          <Suspense fallback={null}>
            {/* reflections come from the same sky, so the sea mirrors what you see (no HDR download) */}
            {/* keyed by mood: the reflection cube is drawn once, so a new mood redraws it (the evening's
                sunset dims it from Drive.tsx instead: redrawing it during the race cost ~40% of the frame rate) */}
            {/* weak GPUs keep these reflections on the car only (CarOnlyReflections); Drive.tsx brightens the
                sky light for the rest of the city instead */}
            <Environment key={moodId} resolution={q.tier === 'high' ? 128 : 64} environmentIntensity={0.6}>
              <Sky sunPosition={[sun.x, sun.y, sun.z]} {...sky} distance={1000} />
            </Environment>
            <Ready onReady={() => setReady(true)} />
          </Suspense>
          <hemisphereLight name="sky" args={[md.hemiSky, md.hemiGround, md.hemiIntensity]} />
          <directionalLight
            name="sun"
            color={md.sunColor}
            intensity={md.sunIntensity}
            castShadow
            shadow-mapSize={[q.shadowMap, q.shadowMap]}
            shadow-bias={-0.0004}
            shadow-normalBias={0.04}
            shadow-camera-left={-box}
            shadow-camera-right={box}
            shadow-camera-top={box}
            shadow-camera-bottom={-box}
            shadow-camera-near={10}
            shadow-camera-far={1200}
          />
          <World m={m} />
          <CircuitArt m={m} />
          <Landmarks m={m} cast={q.cityShadows} />
          <StopGantries m={m} stops={stops} />
          <Drive m={m} cam={cam} stops={stops} />
          <Sound cam={cam} />
          <Sparks />
          <Skids />
          <Suspense fallback={null}>
            <Ghost />
          </Suspense>
          <Post tier={q.tier} />
          <Governor min={q.minDpr} max={Math.min(q.dpr[1], window.devicePixelRatio || 1)} />
          {!q.reflections && <CarOnlyReflections />}
          {/* last, so everything above is in the scene when it compiles */}
          <Warmup onDone={() => setWarm(true)} />
        </Canvas>
      )}

      <Loader m={!!m} warm={warm} ready={ready} err={err} />

      {m && ready && phase === 'intro' && <Intro />}
      {m && ready && phase === 'finished' && <Podium />}
      {m && driving && <Hud m={m} stops={stops} cam={cam} onCam={cycle} />}
      {m && driving && <Touch />}

      <p className="mc-osm">
        Map data ©{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          OpenStreetMap contributors
        </a>
      </p>
    </div>
  )
}

// The physical sky stays blue away from the sun even at sunset. For the sunset mood, recolour the dome by
// height: amber and rose at the horizon, fading to a soft violet overhead (the sun's glow is kept).
const SKY_LINE = 'gl_FragColor = vec4( retColor, 1.0 );'
function tintSky(mat: any, k: number) {
  if (!mat?.fragmentShader) return
  if (!mat.userData.sunsetTint) {
    if (!mat.fragmentShader.includes(SKY_LINE)) return
    mat.uniforms.uSunset = { value: 0 }
    mat.fragmentShader = mat.fragmentShader
      .replace('void main() {', 'uniform float uSunset;\nvoid main() {')
      .replace(
        SKY_LINE,
        `float sH = clamp( direction.y, 0.0, 1.0 );
        vec3 sWarm = mix( vec3( 1.32, 0.74, 0.55 ), vec3( 1.0, 0.72, 0.86 ), smoothstep( 0.02, 0.22, sH ) );
        sWarm = mix( sWarm, vec3( 0.72, 0.66, 0.98 ), smoothstep( 0.25, 0.75, sH ) );
        float sL = dot( retColor, vec3( 0.2126, 0.7152, 0.0722 ) );
        retColor = mix( retColor, sL * sWarm, uSunset * 0.75 );
        ${SKY_LINE}`,
      )
    mat.needsUpdate = true
    mat.userData.sunsetTint = true
  }
  mat.uniforms.uSunset.value = k
}

/** Moves the evening's sunset with the race (start of the lap to the flag) and pushes the blended mood into
 *  the sky dome, haze and sun every frame. Other moods have no `end`, so for them this only holds still. */
function DuskDriver({ track, sky }: { track: MonacoData['track']; sky: { current: any } }) {
  const phase = useGame((g) => g.phase)
  useFrame((st, dt) => {
    const n=track.pts.length
    // Adapt slowly in darkness, recover faster in daylight. Avoid a flash
    // when the car is reset, or when switching from the grid to the intro.
    let shade=0
    if(phase!=='intro' && phase!=='finished'){
      for(const [start,end] of track.tunnel){
        shade=Math.max(shade,THREE.MathUtils.smoothstep(Math.min(tele.idx-start,end-tele.idx),0,12))
      }
    }
    const exposure=.95+.23*shade
    const rate=exposure>st.gl.toneMappingExposure?1.8:4.5
    st.gl.toneMappingExposure+=(exposure-st.gl.toneMappingExposure)*(1-Math.exp(-rate*dt))
    // the grid sits just behind the line (high idx): count it as the start until the lap clock runs
    const onGrid = !tele.timing && tele.idx > n * 0.97
    const target = phase === 'intro' ? 0 : phase === 'finished' ? 1 : onGrid ? 0 : tele.idx / n
    dusk.t += (target - dusk.t) * Math.min(1, dt * 0.6)
    const md = moodNow()
    look.sunset = md.end ? 1 : 0
    tintSky(sky.current?.material, look.sunset)
    // a few windows glow from the start; the rest and the street lamps come on over the second half of the lap
    night.value = md.end ? 0.18 + 0.82 * THREE.MathUtils.smoothstep(dusk.t, 0.3, 0.9) : 0
    if (st.scene.fog) (st.scene.fog as THREE.Fog).color.set(md.fog)
    const sun = st.scene.getObjectByName('sun') as THREE.DirectionalLight | undefined
    if (sun) {
      sun.color.set(md.sunColor)
      sun.intensity = md.sunIntensity
    }
    const u = sky.current?.material?.uniforms
    if (u) {
      u.sunPosition.value.copy(SUN).multiplyScalar(1000)
      u.turbidity.value = md.turbidity
      u.rayleigh.value = md.rayleigh
      u.mieCoefficient.value = md.mie
    }
  })
  return null
}
