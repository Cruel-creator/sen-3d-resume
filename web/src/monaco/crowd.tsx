// Living crowds: the grandstand seating shimmers with fans bobbing in place, and fans on foot line the
// barriers (one instanced draw call). Both jump and wave harder as the car passes and at the flag.
import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { useGame } from '../game/store'
import { tele } from './Drive'

/** Per-track-sample crowd density (0..1), read by the sound. */
export const crowdState: { level: Float32Array | null } = { level: null }

const uniforms = {
  uTime: { value: 0 },
  uCar: { value: new THREE.Vector3() },
  uCheer: { value: 0 },
}

const CHEER = /* glsl */ `
uniform float uTime;
uniform vec3 uCar;
uniform float uCheer;
float crowdCheer(vec2 p) { return clamp(smoothstep(65.0, 12.0, distance(p, uCar.xz)) + uCheer, 0.0, 1.0); }
`

/** Grandstand seats: each painted fan hops a few texels, more as the car goes by. */
export function patchCrowdSeats(mat: THREE.MeshStandardMaterial) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms)
    sh.vertexShader = 'varying vec3 vCrowdW;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvCrowdW = (modelMatrix * vec4(transformed, 1.0)).xyz;',
    )
    sh.fragmentShader = 'varying vec3 vCrowdW;\n' + CHEER + sh.fragmentShader.replace(
      '#include <map_fragment>',
      /* glsl */ `#ifdef USE_MAP
        vec2 cuv = vMapUv;
        vec2 cell = floor(vec2(cuv.x * 73.0, cuv.y * 16.0));
        float hs = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
        float ch = crowdCheer(vCrowdW.xz);
        float hop = max(0.0, sin(uTime * (2.5 + 4.5 * ch) + hs * 40.0));
        cuv.y -= hop * hop * (0.5 + 3.0 * ch) / 256.0;
        diffuseColor *= texture2D(map, cuv);
      #endif`,
    )
  }
  mat.customProgramCacheKey = () => 'crowd-seats'
  mat.needsUpdate = true
}

// ---------------------------------------------------------------- fans on foot

const SHIRTS = ['#f4f1ea', '#d7261e', '#1d2a44', '#3ccf9a', '#f2c230', '#a99bf2', '#2f6fb5', '#111318', '#e86a2c', '#ffffff']

/** A person 1.75 m tall facing +z: trousers, shirt, head, and a right arm hinged at the shoulder. */
function personGeometry() {
  const part = (g: THREE.BufferGeometry, id: number) => {
    const ng = g.index ? g.toNonIndexed() : g
    ng.deleteAttribute('uv')
    ng.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(ng.getAttribute('position').count).fill(id), 1))
    return ng
  }
  const legs = new THREE.CylinderGeometry(0.17, 0.14, 0.86, 5, 1, true)
  legs.translate(0, 0.43, 0)
  const torso = new THREE.CylinderGeometry(0.2, 0.23, 0.62, 6)
  torso.translate(0, 1.16, 0)
  const head = new THREE.SphereGeometry(0.12, 5, 3)
  head.translate(0, 1.6, 0)
  const arm = new THREE.BoxGeometry(0.09, 0.6, 0.09)
  arm.translate(0.26, 1.42 + 0.3, 0)
  return mergeGeometries([part(legs, 3), part(torso, 0), part(head, 1), part(arm, 2)])!
}

function personMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.85 })
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms)
    sh.vertexShader =
      'attribute float aPart;\nattribute float aSeed;\nvarying float vPart;\nvarying float vSeed;\n' +
      CHEER +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        vPart = aPart;
        vSeed = aSeed;
        vec3 ip = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float ch = crowdCheer(ip.xz);
        float ph = aSeed * 43.0;
        if (aPart > 1.5 && aPart < 2.5) {
          // most arms hang down; wavers swing theirs overhead, and more join in as the car passes
          float waver = step(0.62 - 0.45 * ch, fract(aSeed * 7.31));
          float ang = mix(-2.9, sin(uTime * 9.0 + ph) * 0.55, waver);
          vec2 rel = transformed.xy - vec2(0.26, 1.42);
          float c = cos(ang), s = sin(ang);
          transformed.xy = vec2(0.26, 1.42) + vec2(c * rel.x - s * rel.y, s * rel.x + c * rel.y);
        }
        float hop = max(0.0, sin(uTime * (3.0 + 4.0 * ch) + ph));
        transformed.y += hop * hop * (0.015 + 0.2 * ch);`,
      )
    sh.fragmentShader =
      'varying float vPart;\nvarying float vSeed;\n' +
      sh.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        vec3 skin = mix(vec3(0.82, 0.55, 0.38), vec3(0.2, 0.1, 0.05), fract(vSeed * 3.7));
        vec3 trousers = mix(vec3(0.01, 0.012, 0.02), vec3(0.14, 0.12, 0.1), fract(vSeed * 5.3));
        if (vPart > 0.5 && vPart < 2.5) diffuseColor.rgb = skin;
        else if (vPart > 2.5) diffuseColor.rgb = trousers;`,
      )
  }
  mat.customProgramCacheKey = () => 'crowd-people'
  return mat
}

export function Spectators({ people, level, max }: { people: Float32Array; level: Float32Array; max: number }) {
  const mesh = useMemo(() => {
    const total = people.length / 4
    const count = Math.min(total, max)
    const geo = personGeometry()
    const seeds = new Float32Array(count)
    const im = new THREE.InstancedMesh(geo, personMaterial(), count)
    const o = new THREE.Object3D()
    const col = new THREE.Color()
    for (let j = 0; j < count; j++) {
      const k = Math.floor((j * total) / count) * 4
      o.position.set(people[k], people[k + 1], people[k + 2])
      o.rotation.set(0, people[k + 3], 0)
      const s = 0.92 + ((j * 0.618) % 1) * 0.16
      o.scale.set(s, s, s)
      o.updateMatrix()
      im.setMatrixAt(j, o.matrix)
      im.setColorAt(j, col.set(SHIRTS[(j * 7 + (j >> 3)) % SHIRTS.length]))
      seeds[j] = (j * 0.754877666) % 1
    }
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1))
    im.computeBoundingSphere()
    im.receiveShadow = true
    return im
  }, [people, max])

  useEffect(() => {
    crowdState.level = level
    return () => {
      crowdState.level = null
    }
  }, [level])
  useEffect(
    () => () => {
      mesh.geometry.dispose()
      ;(mesh.material as THREE.Material).dispose()
    },
    [mesh],
  )

  useFrame((_, dt) => {
    uniforms.uTime.value += Math.min(dt, 0.1)
    uniforms.uCar.value.set(tele.x, 0, tele.z)
    const target = useGame.getState().phase === 'finished' ? 1 : 0
    uniforms.uCheer.value += (target - uniforms.uCheer.value) * Math.min(1, dt * 1.5)
  })

  return <primitive object={mesh} />
}
