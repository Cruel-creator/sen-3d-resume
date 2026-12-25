import { useEffect, useMemo } from 'react'
import * as T from 'three'
import { block } from './streetGeometry'
import { bucket } from './cull'
import { Walkers } from './crowd'
import type { Site } from './sites'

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
  useEffect(()=>()=>{blocks.forEach(g=>g.dispose())},[blocks])
  useEffect(()=>()=>mat.dispose(),[mat])
  return <>
    {blocks.map((geo,i)=><mesh key={i} geometry={geo} material={mat} receiveShadow castShadow={high} userData={{far:high?155:115}} />)}
    <Walkers sites={walks} />
  </>
}
