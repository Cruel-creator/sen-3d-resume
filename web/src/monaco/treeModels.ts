// Near-camera trees modelled in Blender (art/trees.py): leaf-cluster cards around a dark core. The faceted
// trees in scenery.ts still draw everything further away and the whole hillside on weak GPUs.
import * as THREE from 'three'
import models from './trees.json'
import { photoTexture } from './textures'

type Model = { p: number[]; n: number[]; c: number[]; uv: number[]; i: number[] }

export function treeModels() {
  const build = (d: Model) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(d.p, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(d.n, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(d.c, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(d.uv, 2))
    g.setIndex(d.i)
    return g
  }
  return { pine: build(models.pine), cypress: build(models.cypress), bush: build(models.bush) }
}

export function leafMaterial(clock: { value: number }) {
  const map = photoTexture('tree_leaves_512.webp', [1, 1])
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping
  map.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide, emissive: '#1b2410' })
  mat.color.setScalar(1.45) // the leaf scan averages about two thirds grey
  mat.customProgramCacheKey = () => 'tree-leaves-1'
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uBreeze = clock
    sh.vertexShader = 'uniform float uBreeze;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        float gust = uBreeze * 1.3 + dot(instanceMatrix[3].xz, vec2(.07, .05));
        float flex = smoothstep(1., 6., position.y);
        transformed.xz += flex * vec2(.05 * sin(gust), .035 * cos(gust * 1.3)) + smoothstep(.8, 2., position.y) * .018 * sin(gust * 3.1 + position.zx * 3.);
      #endif`)
    sh.fragmentShader = sh.fragmentShader
      // cards carry the normals of the whole crown, so both faces are lit the same way
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      // small leaves mip away with distance: relax the cut-out so crowns do not thin out
      .replace('#include <alphatest_fragment>', 'if (diffuseColor.a < mix(.42, .2, smoothstep(15., 90., length(vViewPosition)))) discard;')
  }
  return mat
}
