// Everything static in the Monaco world, as plain three.js geometry and instance matrices.
// Shared by the live scene (World.tsx) and the Blender export (blender/monaco/export_scene.ts).
import * as THREE from 'three'
import type { Monaco } from './data'
import {
  buildingGeometries,
  mountainGeometry,
  palmGeometry,
  pierGeometry,
  polygonGeometry,
  roadGeometry,
  terrainGeometry,
  trackGeometries,
  yachtGeometry,
  yachtMatrices,
} from './geometry'
import { grandstandGeometries, tyreWallMatrices } from './dressing'

export function buildWorld(m: Monaco) {
  const t0 = performance.now()
  const terrain = terrainGeometry(m)
  // nothing may stand on the racing surface (matters most on the new harbour hairpin)
  const onTrack = (x: number, z: number, r: number, y = -Infinity) => {
    const i = m.track.nearest(x, z, r)
    return i >= 0 && y < m.track.pts[i].y + 5
  }
  const buildings = m.buildings.filter((b) => {
    let cx = 0, cz = 0
    for (let k = 0; k < b.p.length; k += 2) {
      if (onTrack(b.p[k], b.p[k + 1], 6.5, b.b + (b.m ?? 0))) return false
      cx += b.p[k]
      cz += b.p[k + 1]
    }
    return !onTrack(cx / (b.p.length / 2), cz / (b.p.length / 2), 9, b.b + (b.m ?? 0))
  })
  const city = buildingGeometries({ ...m, buildings })
  const stands = grandstandGeometries(m, buildings)
  const tyres = tyreWallMatrices(m)
  const roads = roadGeometry(m)
  // lawns and pools draped across the tunnel would slice through it; leave those out
  const tunnelPts = m.track.tunnel.flatMap(([a, b]) => m.track.pts.slice(a, b + 1).filter((_, k) => k % 3 === 0))
  const clearOfTunnel = (flat: number[]) => {
    for (let i = 0; i < flat.length; i += 2) if (onTrack(flat[i], flat[i + 1], 5.5)) return false
    for (const p of tunnelPts) {
      let inside = false
      for (let i = 0, j = flat.length - 2; i < flat.length; j = i, i += 2) {
        const xi = flat[i], zi = flat[i + 1], xj = flat[j], zj = flat[j + 1]
        if (zi > p.z !== zj > p.z && p.x < ((xj - xi) * (p.z - zi)) / (zj - zi) + xi) inside = !inside
        if (Math.hypot(xi - p.x, zi - p.z) < 10) return false
      }
      if (inside) return false
    }
    return true
  }
  const green = polygonGeometry(m.green.filter(clearOfTunnel), m.heightAt, 0.12)
  const pools = polygonGeometry(m.pools.filter(clearOfTunnel), m.heightAt, 0.3)
  const piers = pierGeometry(m)
  const track = trackGeometries(m)
  const mountains = mountainGeometry(m)
  const palm = palmGeometry()
  const yacht = yachtGeometry()
  const yachts = yachtMatrices(m)
  let seed = 3
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const palms = m.trees
    .filter(([x, z]) => !m.isSea(x, z) && !onTrack(x, z, 7.5))
    .map(([x, z]) => {
      const s = 0.75 + rnd() * 0.5
      return new THREE.Matrix4().compose(
        new THREE.Vector3(x, m.heightAt(x, z) - 0.2, z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI * 2),
        new THREE.Vector3(s, s, s),
      )
    })
  console.info(`[monaco] world built in ${Math.round(performance.now() - t0)} ms`)
  return { buildings, stands, tyres, terrain, city, roads, green, pools, piers, track, mountains, palm, palms, yacht, yachts }
}

export type WorldGeometry = ReturnType<typeof buildWorld>
