// Seated 3D fans on stepped rows, drawn only near the camera on strong GPUs. Past FAN_RANGE each one folds
// away and the painted crowd (patchCrowdSeats) takes over at the same distance. Modelled in art/seated_fan.py.
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import model from './seatedFan.json'
import { CHEER, FAN_RANGE, SHIRTS, crowdUniforms } from './crowd'
import { bucket } from './cull'
import { splitIntoTiles } from './tiles'

const SQUARE = 40

function fanGeometry() {
  const parts = model.map(([id, positions, indices]) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions as number[], 3))
    g.setIndex(indices as number[])
    g.computeVertexNormals()
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(positions as number[]).slice(0, (positions as number[]).length / 3).fill(id as number), 1))
    return g
  })
  const g = mergeGeometries(parts)!
  parts.forEach((p) => p.dispose())
  return g
}

function fanMaterial() {
  const mat = new THREE.MeshLambertMaterial()
  mat.customProgramCacheKey = () => 'stand-fans-2'
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, crowdUniforms)
    sh.vertexShader = CHEER + `
      attribute float aPart;
      attribute float aSeed;
      varying vec3 vFan;
      varying float vArm;
      ` + sh.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec3 seat = instanceMatrix[3].xyz;
      float ph = aSeed * 43.;
      float cheer = crowdCheer(seat.xz);
      vec3 skin = mix(vec3(.82, .53, .37), vec3(.2, .09, .045), fract(aSeed * 3.7));
      vFan = skin;
      vArm = 0.;
      if (aPart == 0. || aPart == 2. || aPart == 4.) vFan = instanceColor.rgb;
      if (aPart == 3.) vFan = mix(vec3(.02, .03, .055), vec3(.3, .28, .23), step(.7, fract(aSeed * 3.1)));
      if (aPart == 6.) vFan = mix(vec3(.03), vec3(.7), step(.5, aSeed));
      if (aPart == 7.) vFan = fract(aSeed * 5.7) < .3 ? mix(instanceColor.rgb, vec3(.85), .4) : mix(vec3(.02, .012, .008), vec3(.38, .22, .1), pow(fract(aSeed * 9.1), 3.));
      if (aPart == 2. || aPart == 4.) {
        // sleeve to the elbow, skin below; arms rest on the knees and swing up as the car goes by
        vArm = 1. - smoothstep(.64, .7, position.y);
        vFan = mix(vFan, skin, vArm);
        float side = aPart == 2. ? 1. : -1.;
        float up = smoothstep(.1, .75, cheer) * step(side > 0. ? .66 : .86, fract(aSeed * 9.23));
        float a = mix(-.75, -2.75 + .2 * sin(uTime * 6. + ph), up);
        vec2 r = transformed.yz - vec2(.92, 0.);
        transformed.yz = vec2(.92, 0.) + vec2(cos(a) * r.x + sin(a) * r.y, sin(a) * r.x + cos(a) * r.y);
        transformed.x += side * up * .1 * sin(uTime * 5. + ph) * step(1., transformed.y);
      }
      // upper body sways, and leans to follow the car
      float body = smoothstep(.45, 1., position.y);
      transformed.x += body * .03 * sin(uTime * 1.2 + ph);
      transformed.z += body * cheer * .08;
      transformed.y += body * cheer * .07 * pow(max(0., sin(uTime * 5.5 + ph)), 2.);
      transformed *= step(distance(seat, cameraPosition), ${FAN_RANGE.toFixed(1)});
    `)
    sh.fragmentShader = 'varying vec3 vFan;\n' + sh.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb = vFan;')
      // light bounced around under the canopy, which the direct lights cannot reach
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vFan * .22;')
  }
  return mat
}

export function GrandstandFans({ seats, steps }: { seats: Float32Array; steps: THREE.BufferGeometry }) {
  const data = useMemo(() => {
    const group = new THREE.Group()
    const base = fanGeometry()
    const mat = fanMaterial()
    const stepMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })
    const meshes: THREE.InstancedMesh[] = []
    const o = new THREE.Object3D()
    const col = new THREE.Color()
    const ids = Array.from({ length: seats.length / 4 }, (_, i) => i)
    for (const list of bucket(ids, (i) => [seats[i * 4], seats[i * 4 + 2]], SQUARE)) {
      const geo = new THREE.BufferGeometry()
      geo.setIndex(base.index)
      for (const [k, a] of Object.entries(base.attributes)) geo.setAttribute(k, a)
      const im = new THREE.InstancedMesh(geo, mat, list.length)
      const seeds = new Float32Array(list.length)
      list.forEach((i, n) => {
        const k = i * 4, s = 0.94 + ((i * 0.618) % 1) * 0.12
        o.position.set(seats[k], seats[k + 1], seats[k + 2])
        o.rotation.y = seats[k + 3]
        o.scale.setScalar(s)
        o.updateMatrix()
        im.setMatrixAt(n, o.matrix)
        im.setColorAt(n, col.set(SHIRTS[(i * 7 + (i >> 3)) % SHIRTS.length]))
        seeds[n] = (i * 0.754877666) % 1
      })
      geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1))
      im.computeBoundingSphere()
      im.userData.far = FAN_RANGE
      im.receiveShadow = true
      meshes.push(im)
      group.add(im)
    }
    const tiles = splitIntoTiles(steps, SQUARE)
    for (const t of tiles) {
      const mesh = new THREE.Mesh(t, stepMat)
      t.computeBoundingSphere()
      mesh.userData.far = FAN_RANGE
      group.add(mesh)
    }
    return { group, meshes, tiles, mat, stepMat, base }
  }, [seats, steps])
  useEffect(() => () => {
    for (const im of data.meshes) { im.dispose(); im.geometry.dispose() }
    data.tiles.forEach((t) => t.dispose())
    data.base.dispose()
    data.mat.dispose()
    data.stepMat.dispose()
  }, [data])
  return <primitive object={data.group} />
}
