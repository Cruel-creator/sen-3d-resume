import clock from './casinoClock.json'
import { useMemo } from 'react'
import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Monaco } from './data'

// Track-relative metres. Local +Z follows the road. Batch each corner independently
// so Three can frustum-cull it and the added structures never enter the shadow pass.
function build(m: Monaco, name: string, apex: number) {
  const { pts, tans } = m.track
  const pieces: T.BufferGeometry[] = []
  const origin = pts[apex]
  let frame = new T.Matrix4()
  function at(metres: number) {
    const i = (apex + Math.round(metres * pts.length / m.track.lap) + pts.length) % pts.length
    const t = tans[i]
    frame = new T.Matrix4().makeRotationY(Math.atan2(t.x,t.z)).setPosition(pts[i].clone().sub(origin))
  }
  function part(g: T.BufferGeometry, x:number,y:number,z:number,c:string,a=0) {
    g.rotateZ(a).translate(x,y,z).applyMatrix4(frame)
    const col = new T.Color(c)
    const rgb = new Float32Array(g.getAttribute('position').count*3)
    for(let j=0;j<rgb.length;j+=3) col.toArray(rgb,j)
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    pieces.push(g)
  }
  const box = (x:number,y:number,z:number,w:number,h:number,d:number,c:string,a=0) =>
    part(new T.BoxGeometry(w,h,d),x,y,z,c,a)
  const ivory='#fff1d2', red='#e42538', navy='#152642', gold='#f3b24f', jade='#258b82', blue='#20b6db'
  const pole = (x:number,h:number) => box(x,h/2,0,.11,h,.11,navy)
  const arch = (h:number,c:string) => {
    for(const side of [-1,1]) box(side*6.18,h/2,0,.35,h,.45,c)
    box(0,h,0,12.7,.35,.48,c)
  }
  function flag(x:number,h:number,c:string) {
    pole(x,h)
    box(x,h-.46,.72,.055,.9,1.5,c)
    box(x,h-1.28,.72,.055,.76,1.5,ivory)
  }
  at(0)
  switch(name) {
    case 'Start / Finish':
      arch(6.5,navy)
      for(let j=0;j<32;j++) for(let k=0;k<2;k++)
        box((j-15.5)*.39,6.7+k*.39,0,.39,.39,.52,(j+k)%2?navy:ivory)
      box(0,5.95,0,3.7,.85,.5,navy)
      for(let j=-2;j<=2;j++) part(new T.CylinderGeometry(.24,.24,.13,12).rotateX(Math.PI/2),j*.69,5.95,-.29,'#29ff90')
      break
    case 'Sainte Dévote':
      for(let j=0;j<3;j++){
        at(-60+j*20)
        pole(6,4.5)
        box(6,3.6,0,1.2,1.6,.18,ivory)
        for(let k=0;k<3-j;k++) box(6+(k-(2-j)/2)*.32,3.6,-.11,.17,1,.04,red,-.17)
      }
      for(let j=-3;j<=4;j++){at(j*4); flag(6,6.6,red)}
      break
    case 'Beau Rivage':
      for(let j=-7;j<=5;j++){
        at(j*9)
        for(const s of [-1,1]) flag(s*6.15,5.5+(j+7)*.22,j%2?red:navy)
      }
      break
    case 'Massenet':
      for(let j=-6;j<=6;j++){
        at(j*5)
        box(-6.15,2.4,0,.5,4.8,.55,ivory)
        box(-6.15,4.9,0,.8,.26,1,gold)
        part(new T.CylinderGeometry(.18,.68,3.6,7),-6.15,6.8,0,'#205845')
      }
      break
    case 'Casino':
      at(-8)
      arch(7,ivory)
      for(const s of [-1,1]){
        const x=s*6.1
        box(x,4.7,0,1.2,9.4,1.7,ivory)
        for(const y of [1,5.6,8.3,9.5]) box(x,y,0,1.6,.28,2,gold)
        box(x,7,0,.64,1.85,1.78,navy)
        part(new T.SphereGeometry(1.05,12,7,0,Math.PI*2,0,Math.PI/2).scale(1,1.55,1),x,9.65,0,jade)
        part(new T.ConeGeometry(.21,1.4,8),x,11.6,0,gold)
      }
      box(0,7.45,0,11,.85,.75,navy)
      for(let j=-8;j<=8;j++) box(j*.61,7.45,-.4,.26,.26,.12,gold,Math.PI/4)
      // Blender export, local forward +Z. Keep the whole arch in one draw.
      for(const [paint, xyz, indices] of clock as [string, number[], number[]][]){
        const mesh = new T.BufferGeometry()
        mesh.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
        mesh.setIndex(indices)
        mesh.computeVertexNormals()
        mesh.setAttribute('uv',new T.BufferAttribute(new Float32Array(xyz.length/3*2),2))
        part(mesh,0,8,-.66,paint)
      }
      break
    case 'Mirabeau':
      for(let j=-4;j<=4;j++){at(j*5);pole(6,5);box(6,4.9,0,.25,.15,5.1,ivory);box(6,4.25,0,.22,1.25,2.5,j%2?gold:red)}
      break
    case 'Grand Hotel Hairpin':
      for(let j=-6;j<=6;j++){
        at(j*3)
        box(-6,1.12,0,.76,2.24,3.05,'#194832')
        for(let k=0;k<5;k++) part(new T.SphereGeometry(.42,6,4),-5.9,2.26,k*.6-1.2,k%2?'#ee446a':'#ffa4ae')
        if(j%3===0){pole(6,4);box(6,3.2,0,1.3,1.4,.12,red)
          for(const s of [-1,1]) box(6,3.2+s*.25,-.09,.24,.83,.08,ivory,-s*.8)}
      }
      break
    case 'Portier':
    case 'Tabac':
      for(let j=-4;j<=4;j++){
        at(j*8)
        const h=7+(j+4)%3
        pole(-6,h)
        const sail=new T.BufferGeometry()
        sail.setAttribute('position',new T.Float32BufferAttribute([-6,2,0,-6,h,0,-6,2,4],3))
        sail.setIndex([0,1,2]);sail.computeVertexNormals()
        sail.setAttribute('uv',new T.Float32BufferAttribute([0,0,0,1,1,0],2))
        part(sail,0,0,0,j%2?ivory:name==='Portier'?blue:red)
        if(name==='Tabac') flag(6,6,j%2?navy:gold)
      }
      break
    case 'Tunnel':
      for(const [lo,hi] of m.track.tunnel) for(let i=lo+3;i<hi-2;i+=9){
        at((i-apex)*m.track.lap/pts.length)
        for(const s of [-1,1]) box(s*3.5,6.8,0,2.8,.13,.45,i>hi-30?blue:gold)
      }
      break
    case 'Nouvelle Chicane':
      for(let j=-5;j<=5;j++){
        at(j*5)
        const x=j<0?-6:6
        pole(x,4.5)
        box(x,3.45,0,1.34,1.8,.14,navy)
        for(const s of [-1,1]) box(x,3.45+s*.31,-.1,.25,1,.12,gold,s*Math.sign(x)*.79)
      }
      break
    case 'Piscine':
      for(let j=-3;j<=2;j++){
        at(j*9)
        arch(6.5,j%2?blue:ivory)
        for(let k=-6;k<=6;k++) box(k*.84,6.12,0,.42,.42,.12,k%2?blue:navy,Math.PI/4)
      }
      break
    case 'La Rascasse':
      for(let j=-4;j<=3;j++){
        at(j*4)
        box(6,2.65,0,.3,5.3,.35,navy)
        box(6,5.3,0,1.8,.35,4.1,'#935efe')
        box(5.2,5.04,0,.12,.16,3.75,ivory)
        box(6,3,0,.34,2.7,3.9,navy)
        for(let k=0;k<5;k++) box(5.8,2+k*.37,0,.08,.12,1+(j+k+5)%4*.52,k%2?jade:'#cbacff')
      }
      break
  }
  if (!pieces.length) return null
  const geometry = mergeGeometries(pieces)
  pieces.forEach(g=>g.dispose())
  return geometry
}

export default function Landmarks({m}:{m:Monaco}) {
  const groups=useMemo(()=>m.track.corners.map(c=>({...c,geometry:build(m,c.name,c.i)})),[m])
  return <>{groups.map(({name,i,geometry})=>geometry &&
    <mesh key={name} name={name} position={m.track.pts[i]} geometry={geometry}>
      <meshStandardMaterial vertexColors side={T.DoubleSide} roughness={.76}/>
    </mesh>)}</>
}
