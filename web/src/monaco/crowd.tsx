// Living crowds: the grandstand seating shimmers with fans bobbing in place, and fans on foot line the
// barriers (one instanced draw call). Both jump and wave harder as the car passes and at the flag.
import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { CELL, bucket } from './cull'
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

// muted, like a real crowd: whites, navy, black, greys, denim, with the odd bright top
const SHIRTS = ['#eeece6', '#f6f5f1', '#1f2633', '#14161a', '#5c6169', '#8a8f96', '#3d5573', '#4a6a8f', '#b9b2a2', '#7c2b2b', '#c8342c', '#2f5a46', '#d9b54a', '#2fb38b', '#e4e2dc', '#252a33']

/**
 * A person 1.75 m tall facing +z (~126 triangles): two legs, a torso that widens to the shoulders, neck,
 * head (hair is coloured in the shader from the head's top), a hanging left arm and a right arm hinged
 * at the shoulder so it can wave.
 */
function personGeometry() {
  const part = (g: THREE.BufferGeometry, id: number) => {
    const ng = g.index ? g.toNonIndexed() : g
    ng.deleteAttribute('uv')
    ng.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(ng.getAttribute('position').count).fill(id), 1))
    return ng
  }
  const leg = (x: number) => {
    const l = new THREE.CylinderGeometry(0.075, 0.06, 0.86, 5, 1, true)
    l.translate(x, 0.43, 0)
    return part(l, 3)
  }
  const torso = new THREE.CylinderGeometry(0.21, 0.16, 0.62, 7, 1)
  torso.scale(1, 1, 0.62)
  torso.translate(0, 1.16, 0)
  const neck = new THREE.CylinderGeometry(0.05, 0.055, 0.1, 5, 1, true)
  neck.translate(0, 1.5, 0)
  const head = new THREE.SphereGeometry(0.105, 6, 4)
  head.scale(0.92, 1.1, 1)
  head.translate(0, 1.62, 0.01)
  const armL = new THREE.CylinderGeometry(0.048, 0.04, 0.6, 4, 1)
  armL.translate(0, -0.3, 0)
  armL.rotateZ(-0.08)
  armL.translate(-0.235, 1.43, 0)
  const armR = new THREE.CylinderGeometry(0.048, 0.04, 0.6, 4, 1)
  armR.translate(0.235, 1.43 + 0.3, 0)
  return mergeGeometries([leg(-0.09), leg(0.09), part(torso, 0), part(neck, 1), part(head, 1), part(armL, 4), part(armR, 2)])!
}

function personMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.85 })
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms)
    sh.vertexShader =
      'attribute float aPart;\nattribute float aSeed;\nvarying float vPart;\nvarying float vSeed;\nvarying vec2 vLocal;\n' +
      CHEER +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        vPart = aPart;
        vSeed = aSeed;
        vLocal = position.xy;
        vec3 ip = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float ch = crowdCheer(ip.xz);
        float ph = aSeed * 43.0;
        if (aPart > 1.5 && aPart < 2.5) {
          // most arms hang down; wavers swing theirs overhead, and more join in as the car passes
          float waver = step(0.62 - 0.45 * ch, fract(aSeed * 7.31));
          float ang = mix(-2.9, sin(uTime * 9.0 + ph) * 0.55, waver);
          vec2 rel = transformed.xy - vec2(0.235, 1.43);
          float c = cos(ang), s = sin(ang);
          transformed.xy = vec2(0.235, 1.43) + vec2(c * rel.x - s * rel.y, s * rel.x + c * rel.y);
        }
        float hop = max(0.0, sin(uTime * (3.0 + 4.0 * ch) + ph));
        transformed.y += hop * hop * (0.015 + 0.2 * ch);`,
      )
    sh.fragmentShader =
      'varying float vPart;\nvarying float vSeed;\nvarying vec2 vLocal;\n' +
      sh.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        vec3 skin = mix(vec3(0.82, 0.58, 0.42), vec3(0.24, 0.13, 0.07), fract(vSeed * 3.7));
        vec3 hair = mix(vec3(0.02, 0.015, 0.01), vec3(0.42, 0.3, 0.18), pow(fract(vSeed * 9.1), 3.0));
        vec3 trousers = mix(vec3(0.03, 0.035, 0.05), mix(vec3(0.16, 0.22, 0.32), vec3(0.55, 0.5, 0.4), step(0.7, fract(vSeed * 2.3))), step(0.45, fract(vSeed * 5.3)));
        vec3 shirt = diffuseColor.rgb;
        if (vPart > 0.5 && vPart < 1.5) diffuseColor.rgb = (vLocal.y > 1.655 || (vLocal.y > 1.6 && abs(vLocal.x) > 0.08)) ? hair : skin;
        // arms: sleeve to just above the elbow, skin below (measured along the unbent arm)
        else if (vPart > 1.5 && vPart < 2.5) diffuseColor.rgb = vLocal.y < 1.6 ? shirt : skin; // modelled pointing up from the shoulder
        else if (vPart > 3.5) diffuseColor.rgb = vLocal.y > 1.26 ? shirt : skin;
        else if (vPart > 2.5) diffuseColor.rgb = trousers;`,
      )
  }
  mat.customProgramCacheKey = () => 'crowd-people'
  return mat
}

export function Spectators({ people, level, max }: { people: Float32Array; level: Float32Array; max: number }) {
  // one instanced mesh per map square, so the stands behind the camera or far away are skipped (cull.ts)
  const mesh = useMemo(() => {
    const total = people.length / 4
    const count = Math.min(total, max)
    const ids = Array.from({ length: count }, (_, j) => j)
    const at = (j: number) => Math.floor((j * total) / count) * 4
    const base = personGeometry()
    const mat = personMaterial()
    const group = new THREE.Group()
    const o = new THREE.Object3D()
    const col = new THREE.Color()
    for (const chunk of bucket(ids, (j) => [people[at(j)], people[at(j) + 2]], CELL)) {
      const geo = base.clone()
      const seeds = new Float32Array(chunk.length)
      const im = new THREE.InstancedMesh(geo, mat, chunk.length)
      chunk.forEach((j, n) => {
        const k = at(j)
        o.position.set(people[k], people[k + 1], people[k + 2])
        o.rotation.set(0, people[k + 3], 0)
        const s = 0.92 + ((j * 0.618) % 1) * 0.16
        o.scale.set(s, s, s)
        o.updateMatrix()
        im.setMatrixAt(n, o.matrix)
        im.setColorAt(n, col.set(SHIRTS[(j * 7 + (j >> 3)) % SHIRTS.length]))
        seeds[n] = (j * 0.754877666) % 1
      })
      geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1))
      im.computeBoundingSphere()
      im.receiveShadow = true
      im.userData.far = 350
      group.add(im)
    }
    base.dispose()
    return group
  }, [people, max])

  useEffect(() => {
    crowdState.level = level
    return () => {
      crowdState.level = null
    }
  }, [level])
  useEffect(
    () => () => {
      mesh.children.forEach((c) => (c as THREE.InstancedMesh).geometry.dispose())
      ;((mesh.children[0] as THREE.InstancedMesh | undefined)?.material as THREE.Material | undefined)?.dispose()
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
