import { useMemo } from 'react'
import * as T from 'three'
import bistro from './bistro.json'
import coupe from './coupe.json'
import { bucket } from './cull'
import { Walkers } from './crowd'
import type { Site } from './sites'

const shades = [0x176156,0x902737,0x244369,0xcf743d]
const paints = [0xa91b25,0xf1eade,0x1b4551,0x223249,0xb7b6b1]

// Combine each block into a single draw. Colour and surface finish are baked
// per vertex. The platform extends down into the ground to absorb small slopes.
function block(sites:Site[]) {
  const pos:number[]=[], rgb:number[]=[], finish:number[]=[]
  const colour=new T.Color()
  const cube=new T.BoxGeometry().toNonIndexed()
  const p=cube.attributes.position
  for(const {kind,x,y,z,yaw,seed} of sites){
    const co=Math.cos(yaw),si=Math.sin(yaw)
    function vertex(u:number,h:number,v:number,rough:number,shade=1){
      pos.push(x+co*u+si*v,y+h,z-si*u+co*v)
      rgb.push(colour.r*shade,colour.g*shade,colour.b*shade)
      finish.push(rough)
    }
    const car=kind==='coupe'
    const w=car?5.3:kind==='walk'?7.1:3.55
    const d=car?2.4:kind==='walk'?1.36:3.32
    colour.setHex(car?0x777777:0xcebea6)
    for(let j=0;j<p.count;j++) vertex(w*p.getX(j),.65*(p.getY(j)-.5),d*p.getZ(j),.91,p.getY(j)>0?1:.4)
    if(kind==='walk') continue
    // Soft radial occlusion remains visible when shadow maps are disabled.
    const accent=car?paints[Math.floor(seed/5)%paints.length]:shades[Math.floor(seed/7)%shades.length]
    for(let i=0;i<24;i++){
      vertex(0,.004,0,.91,car?.13:.47)
      for(const j of [i,i+1]) vertex(w*.493*Math.cos(j*Math.PI/12),.004,d*.49*Math.sin(j*Math.PI/12),.91)
    }
    const model=car?coupe:bistro
    for(const [key,[v,f]] of Object.entries(model)){
      colour.setHex(key==='accent'?accent:parseInt(key,16))
      const rough=car?(key==='17191b'?.83:key==='203544'?.12:.28):.78
      for(const i of f) vertex(v[i*3]*.001,v[i*3+1]*.001,v[i*3+2]*.001,rough)
    }
  }
  cube.dispose()
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geo.setAttribute('finish',new T.Float32BufferAttribute(finish,1))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}

function finishMaterial(){
  const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide})
  mat.onBeforeCompile=sh=>{
    sh.vertexShader='attribute float finish; varying float vFinish;\n'+sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish=finish;')
    sh.fragmentShader='varying float vFinish;\n'+sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=vFinish;')
  }
  mat.customProgramCacheKey=()=> 'promenade-finish-1'
  return mat
}

export function StreetLife({sites,high}:{sites:Site[]; high:boolean}){
  const blocks=useMemo(()=>bucket(sites,s=>[s.x,s.z],110).map(block),[sites])
  const walks=useMemo(()=>sites.filter(s=>s.kind==='walk'),[sites])
  const mat=useMemo(finishMaterial,[])
  return <>
    {blocks.map((geo,i)=><mesh key={i} geometry={geo} material={mat} receiveShadow castShadow={high} userData={{far:high?155:115}} />)}
    <Walkers sites={walks} />
  </>
}
