import { useMemo, type ReactNode } from 'react'
import type { ThreeElements } from '@react-three/fiber'
import { PALETTE } from './data'
import { useGame } from './store'
import { signTexture } from './textures'
import Mascot from './Mascot'
import F1Model, { DRIVER_SCALE } from './F1Model'

/** Chirag in the cockpit while racing. Always mounted and only shown while racing: mounting him at the start
 *  uploaded his ~40 meshes in the first frames of the race (a freeze on integrated GPUs). The loader
 *  uploads him while hidden (primeUploads in Monaco.tsx). */
function Driver() {
  const phase = useGame((s) => s.phase)
  return (
    <group visible={phase === 'racing'} userData={{ prime: true }}>
      <Mascot pose="drive" seated lookAtCamera={false} scale={DRIVER_SCALE} />
    </group>
  )
}

/** Out of the car: waving hello on the intro, cheering on a P1 podium at the flag. Place it beside the car. */
export function Paddock(props: ThreeElements['group']) {
  const phase = useGame((s) => s.phase)
  const one = useMemo(() => signTexture('P1', PALETTE.mint, PALETTE.ink, 256, 256, 150), [])
  const podium = phase === 'finished'
  // hidden rather than unmounted while racing, so the finish does not rebuild him (see Driver)
  return (
    <group {...props} visible={phase !== 'racing'} userData={{ prime: true }}>
      {podium && (
        <group>
          <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.8, 1, 1.6]} />
            <meshStandardMaterial color={PALETTE.lavender} />
          </mesh>
          {[0, Math.PI / 2, Math.PI, -Math.PI / 2].map((r) => (
            <mesh key={r} rotation-y={r} position={[Math.sin(r) * 0.91, 0.5, Math.cos(r) * 0.81]}>
              <planeGeometry args={[0.8, 0.8]} />
              <meshBasicMaterial map={one} toneMapped={false} />
            </mesh>
          ))}
        </group>
      )}
      <Mascot pose={podium ? 'cheer' : 'wave'} position-y={podium ? 1 : 0} scale={1} />
    </group>
  )
}

/**
 * The CG 27 car (model in F1Model.tsx) with its own speed source, driver and scale.
 * The driver slot sits at the seat, in the model's real-metre space; the default driver shows while racing.
 */
export function F1Car({
  kmh,
  driver,
  scale,
  gloss,
}: { kmh?: () => number; driver?: ReactNode; scale?: number; gloss?: boolean } = {}) {
  return (
    <F1Model
      kmh={kmh ?? (() => useGame.getState().speedKmh)}
      driver={driver === undefined ? <Driver /> : driver}
      scale={scale}
      gloss={gloss}
    />
  )
}
