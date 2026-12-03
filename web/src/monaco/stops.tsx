// Career stops on the Monaco lap: each stop is pinned to a named corner (falling back to its lap fraction)
// and marked by a gantry over the road that the car drives under to open the stop card.
import { useMemo } from 'react'
import * as THREE from 'three'
import { STOPS, type Stop } from '../game/data'
import { billboardTexture } from '../game/textures'
import { useGame } from '../game/store'
import { TRACK_W, type Monaco } from './data'

export interface PlacedStop {
  stop: Stop
  /** Track sample the gantry stands on; crossing it opens the card. */
  i: number
}

/** Gantries stand this many samples before the corner apex, so the card opens on the approach. */
const LEAD = 30

export function placeStops(m: Monaco): PlacedStop[] {
  const { corners, pts } = m.track
  const n = pts.length
  return STOPS.map((stop) => {
    const c = corners.find((k) => k.name === stop.place)
    const apex = c ? c.i : Math.round(stop.t * n)
    return { stop, i: (apex - LEAD + n) % n }
  })
}

const POST = new THREE.BoxGeometry(0.5, 1, 0.5)
const BEAM = new THREE.BoxGeometry(1, 0.6, 0.6)
const PANEL = new THREE.PlaneGeometry(1, 0.5)

function Gantry({ m, p }: { m: Monaco; p: PlacedStop }) {
  const visited = useGame((s) => s.visited.includes(p.stop.id))
  const { pos, rot, span } = useMemo(() => {
    const at = m.track.pts[p.i]
    const t = m.track.tans[p.i]
    return { pos: at.clone(), rot: Math.atan2(t.x, t.z), span: TRACK_W + 2 }
  }, [m, p.i])
  const mats = useMemo(() => {
    const tex = billboardTexture({
      corner: p.stop.corner,
      stat: p.stop.stat,
      title: p.stop.title,
      sub: p.stop.sub,
      accent: p.stop.accent,
    })
    tex.anisotropy = 8
    return {
      panel: new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0.35 }),
      steel: new THREE.MeshStandardMaterial({ color: '#2a2d33', roughness: 0.45, metalness: 0.7 }),
      glow: new THREE.MeshStandardMaterial({ color: p.stop.accent, emissive: p.stop.accent, emissiveIntensity: 0.4 }),
    }
  }, [p.stop])
  mats.glow.emissiveIntensity = visited ? 2.2 : 0.4
  const h = 7.2
  const w = 7
  return (
    <group position={pos} rotation={[0, rot, 0]}>
      {[-1, 1].map((k) => (
        <mesh key={k} geometry={POST} material={mats.steel} position={[(k * span) / 2, h / 2, 0]} scale={[1, h, 1]} castShadow />
      ))}
      <mesh geometry={BEAM} material={mats.steel} position={[0, h, 0]} scale={[span + 0.5, 1, 1]} castShadow />
      <mesh geometry={BEAM} material={mats.glow} position={[0, h - 0.4, 0]} scale={[span + 0.5, 0.2, 1.05]} />
      {/* panel faces the oncoming car (track direction is +z in this frame) */}
      <mesh geometry={PANEL} material={mats.panel} position={[0, h + 1.6, -0.32]} rotation={[0, Math.PI, 0]} scale={[w, w, 1]} />
      <mesh geometry={PANEL} material={mats.steel} position={[0, h + 1.6, -0.3]} scale={[w, w, 1]} />
    </group>
  )
}

export function StopGantries({ m, stops }: { m: Monaco; stops: PlacedStop[] }) {
  return (
    <>
      {stops.map((p) => (
        <Gantry key={p.stop.id} m={m} p={p} />
      ))}
    </>
  )
}
