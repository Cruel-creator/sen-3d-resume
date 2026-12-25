// Living crowds: the grandstand seating shimmers with fans bobbing in place, and fans on foot line the
// barriers (one instanced draw call). Both jump and wave harder as the car passes and at the flag.
import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { Site } from './sites'
import spectator from './spectator.json'
import { CELL, bucket } from './cull'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { useGame } from '../game/store'
import { tele } from './Drive'

/** Per-track-sample crowd density (0..1), read by the sound. */
export const crowdState: { level: Float32Array | null } = { level: null }

export const crowdUniforms = {
  uTime: { value: 0 },
  uCar: { value: new THREE.Vector3() },
  uCheer: { value: 0 },
}

export const CHEER = /* glsl */ `
uniform float uTime;
uniform vec3 uCar;
uniform float uCheer;
float crowdCheer(vec2 p) { return clamp((1.0 - smoothstep(12.0, 65.0, distance(p, uCar.xz))) + uCheer, 0.0, 1.0); }
`

/** Grandstand seats: each painted fan hops a few texels, more as the car goes by. */
/** Within this many metres strong GPUs draw seated 3D fans (standFans.tsx) in place of the painted ones. */
export const FAN_RANGE = 85

export function patchCrowdSeats(mat: THREE.MeshStandardMaterial, hideWithin = 0) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, crowdUniforms)
    sh.vertexShader = 'varying vec3 vCrowdW;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvCrowdW = (modelMatrix * vec4(transformed, 1.0)).xyz;',
    )
    sh.fragmentShader = 'varying vec3 vCrowdW;\n' + CHEER + sh.fragmentShader.replace(
      '#include <map_fragment>',
      /* glsl */ `${hideWithin ? `if (distance(vCrowdW, cameraPosition) < ${hideWithin.toFixed(1)}) discard;` : ''}
      #ifdef USE_MAP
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
  mat.customProgramCacheKey = () => 'crowd-seats' + hideWithin
  mat.needsUpdate = true
}

// ---------------------------------------------------------------- fans on foot

// muted, like a real crowd: whites, navy, black, greys, denim, with the odd bright top
export const SHIRTS = ['#eeece6', '#f6f5f1', '#1f2633', '#14161a', '#5c6169', '#8a8f96', '#3d5573', '#4a6a8f', '#b9b2a2', '#7c2b2b', '#c8342c', '#2f5a46', '#d9b54a', '#2fb38b', '#e4e2dc', '#252a33']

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

// Blender groups carry joint IDs. Each map cell shares its matrices, colours and
// seeds across both levels of detail. No per-person frame updates.
function detailedFan(walking=false) {
  const pieces = spectator.map(([id, positions, indices]) => {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions as number[], 3))
    geo.setIndex(indices as number[])
    geo.computeVertexNormals()
    const count=geo.attributes.position.count
    geo.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(count).fill(id as number), 1))
    if(walking){
      // Upper thighs cross the centre line. Bind each complete mesh to one hip.
      let sum=0
      for(let i=0;i<count;i++) sum+=geo.attributes.position.getX(i)
      geo.setAttribute('aLeg',new THREE.Float32BufferAttribute(new Float32Array(count).fill(Math.sign(sum)),1))
    }
    return geo
  })
  const merged = mergeGeometries(pieces)
  pieces.forEach(p => p.dispose())
  return merged
}

function detailedMaterial(walking=false) {
  const mat = new THREE.MeshStandardMaterial({ roughness: .82 })
  mat.customProgramCacheKey = () => walking ? 'promenade-walk-1' : 'quay-fans-1'
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, crowdUniforms)
    sh.vertexShader = (walking ? '#define PROMENADE_WALK 1\n' : '') + CHEER + `
      attribute float aPart;
      attribute float aSeed;
      #ifdef PROMENADE_WALK
        attribute float aLeg;
      #endif
      varying vec3 fanTint;
      vec2 fanTurn(vec2 p,float a) {
        return mat2(cos(a),sin(a),-sin(a),cos(a))*p;
      }
    ` + sh.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec3 toCar=uCar-instanceMatrix[3].xyz;
      float ph=43.0*aSeed;
      float cheer=crowdCheer(instanceMatrix[3].xz);
      float response=smoothstep(.05,.85,cheer)*step(.34,fract(aSeed*9.23));
      #ifdef PROMENADE_WALK
        response=0.;
        cheer=0.;
        float route=uTime*(.42+.084*aSeed)+ph;
        float speed=sin(route);
        float stride=-sign(speed)*sin(13.4*cos(route))*smoothstep(.02,.42,abs(speed));
        float facing=1.5707963*smoothstep(-.2,.2,speed)*2.-1.5707963;
      #endif
      float hair=pow(fract(aSeed*9.1),3.);
      vec3 skin=mix(vec3(.82,.51,.35),vec3(.19,.085,.039),fract(aSeed*3.7));
      vec3 shirt=instanceColor.rgb;
      fanTint=skin;
      if(aPart==0. || aPart==2. || aPart==4.) fanTint=shirt;
      if(aPart==3.) fanTint=mix(vec3(.018,.029,.054),vec3(.34,.31,.25),pow(fract(aSeed*3.1),4.));
      if(aPart==6.) fanTint=mix(vec3(.026),vec3(.82),step(.43,aSeed));
      if(aPart==7.) fanTint=mix(vec3(.02,.012,.008),vec3(.4,.22,.1),hair);
      if(aPart==8.) fanTint=mix(shirt,vec3(.88,.83,.71),step(.56,aSeed));
      if(aPart==10.) fanTint=vec3(.049,.024,.018);
      if(aPart==9.) fanTint=vec3(.012,.028,.04);
      if(aPart==2. || aPart==4. || aPart>11.){
        float side=mod(aPart,10.)==2.?1.:-1.;
        float wave=response*(side>0.?1.:step(.78,aSeed));
        #ifdef PROMENADE_WALK
          transformed.yz=vec2(1.41,0.)+fanTurn(transformed.yz-vec2(1.41,0.),side*.34*stride);
        #endif
        float elbow=-.16-.43*fract(7.0*aSeed)-wave*.27;
        if(aPart>20.) transformed.yz=vec2(1.14,0.)+fanTurn(transformed.yz-vec2(1.14,0.),elbow);
        transformed.yz=vec2(1.41,0.)+fanTurn(transformed.yz-vec2(1.41,0.),-.08-wave*2.83);
        vec2 shoulder=vec2(side*.205,1.41);
        transformed.xy=shoulder+fanTurn(transformed.xy-shoulder,-side*wave*(.36+.24*sin(ph+uTime*5.1)));
      }
      if(aPart==5. || (aPart>=7. && aPart<=11.)){
        float turn=dot(toCar,normalize(instanceMatrix[0].xyz));
        float angle=.14*sin(.94*uTime+ph)+cheer*.88*clamp(turn*.115,-1.,1.);
        transformed.xz=fanTurn(transformed.xz,-angle);
        if((aPart==8. && fract(aSeed*4.3)<.55)||(aPart==9. && fract(aSeed*7.1)<.35)) transformed=vec3(0.,1.62,0.);
      }
      transformed.x+=smoothstep(.85,1.5,position.y)*.032*sin(uTime*1.32+ph);
      #ifdef PROMENADE_WALK
        if(aPart==3. || aPart==6.) {
          float stepAngle=aLeg*.37*stride;
          transformed.yz=vec2(.865,0.)+fanTurn(transformed.yz-vec2(.865,0.),-stepAngle);
          transformed.y+=.05*max(0.,-aLeg*cos(13.4*cos(route)))*(1.-smoothstep(.08,.48,position.y))*abs(speed);
        }
        transformed.y-=.044*stride*stride;
        transformed.xz=fanTurn(transformed.xz,facing);
        transformed.x+=2.83*cos(route);
      #endif
      transformed.y+=response*.075*pow(max(0.,sin(uTime*5.7+ph)),2.);
    `)
    if(walking) sh.vertexShader=sh.vertexShader.replace('#include <beginnormal_vertex>', `
      #include <beginnormal_vertex>
      float turnPhase=uTime*(.42+.084*aSeed)+43.*aSeed;
      objectNormal.xz=fanTurn(objectNormal.xz,3.1415926*smoothstep(-.2,.2,sin(turnPhase))-1.5707963);
    `)
    sh.fragmentShader='varying vec3 fanTint;\n'+sh.fragmentShader.replace('#include <color_fragment>','diffuseColor.rgb=fanTint;')
  }
  return mat
}

function personMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.85 })
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, crowdUniforms)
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

// All cells in a group unmount together. Share immutable vertex and index
// buffers, while keeping the per-instance seed attribute local to its cell.
function sharedGeometry(src:THREE.BufferGeometry){
  const geo=new THREE.BufferGeometry()
  geo.setIndex(src.index)
  for(const [key,a] of Object.entries(src.attributes)) geo.setAttribute(key,a)
  return geo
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
    const fine = detailedFan()
    const nearMat = detailedMaterial()
    const cells: { im: THREE.InstancedMesh; near: THREE.BufferGeometry; far: THREE.BufferGeometry }[] = []
    const group = new THREE.Group()
    const o = new THREE.Object3D()
    const col = new THREE.Color()
    for (const chunk of bucket(ids, (j) => [people[at(j)], people[at(j) + 2]], CELL)) {
      const geo = sharedGeometry(base)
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
      const near = sharedGeometry(fine)
      near.setAttribute('aSeed', geo.getAttribute('aSeed') as THREE.InstancedBufferAttribute)
      cells.push({ im, near, far: geo })
      im.computeBoundingSphere()
      if (im.boundingSphere) im.boundingSphere.radius += 1
      im.receiveShadow = true
      im.userData.far = 350
      group.add(im)
    }
    base.dispose()
    fine.dispose()
    return { group, cells, mat, nearMat }
  }, [people, max])

  useEffect(() => {
    crowdState.level = level
    return () => {
      crowdState.level = null
    }
  }, [level])
  useEffect(
    () => () => {
      for(const {im,near,far} of mesh.cells){ im.dispose();near.dispose();far.dispose() }
      mesh.mat.dispose()
      mesh.nearMat.dispose()
    },
    [mesh],
  )

  useFrame(({camera}, dt) => {
    for(const {im,near,far} of mesh.cells){
      if(!im.visible || !im.boundingSphere) continue
      const sphere=im.boundingSphere
      const close=camera.position.distanceTo(sphere.center)-sphere.radius < (im.geometry===near?42:32)
      im.geometry=close?near:far
      im.material=close?mesh.nearMat:mesh.mat
    }
    crowdUniforms.uTime.value += Math.min(dt, 0.1)
    crowdUniforms.uCar.value.set(tele.x, 0, tele.z)
    const target = useGame.getState().phase === 'finished' ? 1 : 0
    crowdUniforms.uCheer.value += (target - crowdUniforms.uCheer.value) * Math.min(1, dt * 1.5)
  })

  return <primitive object={mesh.group} />
}

// Walk in local X along the reserved pavement. A fixed instance matrix and
// expanded bounds let the existing distance culler handle the full route.
export function Walkers({sites}:{sites:Site[]}){
  const data=useMemo(()=>{
    const group=new THREE.Group()
    const mat=detailedMaterial(true)
    const base=detailedFan(true)
    const meshes:THREE.InstancedMesh[]=[]
    const o=new THREE.Object3D()
    for(const list of bucket(sites,s=>[s.x,s.z],105)){
      const geo=sharedGeometry(base)
      const seeds=new Float32Array(list.length)
      const mesh=new THREE.InstancedMesh(geo,mat,list.length)
      list.forEach(({x,y,z,yaw,seed},i)=>{
        o.position.set(x,y,z)
        o.rotation.y=yaw
        o.updateMatrix()
        mesh.setMatrixAt(i,o.matrix)
        mesh.setColorAt(i,new THREE.Color(SHIRTS[seed%SHIRTS.length]))
        seeds[i]=(seed*.618034)%1
      })
      geo.setAttribute('aSeed',new THREE.InstancedBufferAttribute(seeds,1))
      mesh.computeBoundingSphere()
      if(mesh.boundingSphere) mesh.boundingSphere.radius+=3.6
      mesh.userData.far=108
      mesh.receiveShadow=true
      meshes.push(mesh)
      group.add(mesh)
    }
    base.dispose()
    return {group,mat,meshes}
  },[sites])
  useEffect(()=>()=>{for(const mesh of data.meshes){mesh.dispose();mesh.geometry.dispose()}data.mat.dispose()},[data])
  return <primitive object={data.group} />
}
