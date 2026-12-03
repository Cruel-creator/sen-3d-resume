// Note: paths are relative to the bundled output in blender/monaco/out/.
// Exports the processed Monaco world (the exact geometry the web scene draws) for Blender.
// Run from web/:  npx esbuild ../blender/monaco/export_scene.ts --bundle --platform=node --format=esm
//                   --outfile=../blender/monaco/out/export.mjs && node ../blender/monaco/out/export.mjs
// Output: blender/monaco/out/scene.json. Coordinates stay three.js style (metres, x east, y up, z south);
// build_monaco.py converts to Blender Z-up.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as THREE from 'three'
import { decode } from '../../web/src/monaco/data'
import { buildWorld } from '../../web/src/monaco/build'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..', '..', '..')
const raw = JSON.parse(readFileSync(resolve(root, 'web/public/monaco/monaco.json'), 'utf8'))
const m = decode(raw)
const w = buildWorld(m)

const b64 = (a: ArrayBufferView) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64')
function geo(g: THREE.BufferGeometry) {
  const out: Record<string, string | number> = { count: g.getAttribute('position').count }
  out.pos = b64(new Float32Array(g.getAttribute('position').array))
  const uv = g.getAttribute('uv')
  if (uv) out.uv = b64(new Float32Array(uv.array))
  const col = g.getAttribute('color')
  if (col) out.col = b64(new Float32Array(col.array))
  const idx = g.getIndex()
  if (idx) out.idx = b64(new Uint32Array(idx.array))
  return out
}
const mats = (list: THREE.Matrix4[]) => b64(new Float32Array(list.flatMap((x) => x.elements)))

const meshes: Record<string, ReturnType<typeof geo>> = {
  terrain: geo(w.terrain),
  mountains: geo(w.mountains),
  green: geo(w.green),
  pools: geo(w.pools),
  roads: geo(w.roads),
  piers: geo(w.piers),
  walls: geo(w.city.walls),
  modernWalls: geo(w.city.modernWalls),
  roofs: geo(w.city.roofs),
  asphalt: geo(w.track.asphalt),
  kerbs: geo(w.track.kerbs),
  sfLine: geo(w.track.sfLine),
  rails: geo(w.track.rails),
  boards: geo(w.track.boards),
  fence: geo(w.track.fence),
  tunnelWalls: geo(w.track.tunnelWalls),
  tunnelLights: geo(w.track.tunnelLights),
  seats: geo(w.stands.seats),
  standShell: geo(w.stands.shell),
  canopy: geo(w.stands.roof),
}

const scene = {
  note: 'Generated from OpenStreetMap data (c) OpenStreetMap contributors, ODbL. Do not edit by hand.',
  bounds: m.bounds,
  lap: m.track.lap,
  track: { pts: b64(new Float32Array(m.track.pts.flatMap((p) => [p.x, p.y, p.z]))), corners: m.track.corners, tunnel: m.track.tunnel },
  meshes,
  instances: {
    posts: mats(w.track.posts),
    palms: mats(w.palms),
    yachts: mats(w.yachts),
    tyres: mats(w.tyres.map((t) => t.m)),
    tyreRed: w.tyres.map((t) => (t.red ? 1 : 0)),
  },
  protos: { palm: geo(w.palm), yacht: geo(w.yacht) },
}
mkdirSync(here, { recursive: true })
const file = resolve(here, 'scene.json')
writeFileSync(file, JSON.stringify(scene))
console.log(`wrote ${file}: ${Object.keys(meshes).length} meshes, ${w.palms.length} palms, ${w.yachts.length} yachts, lap ${m.track.lap.toFixed(0)} m`)
