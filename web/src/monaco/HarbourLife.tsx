import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Surveyed in the clear basin between the pontoons and the spectator boats.
// Position and heading share a continuous derivative, including across the seam.
function route(a:number,out:T.Vector3){
  return out.set(185+50*Math.cos(a),0,-145+27*Math.sin(a))
}

function tender(){
  const parts:T.BufferGeometry[]=[]
  function add(raw:T.BufferGeometry,hex:number){
    const g=raw.index?raw.toNonIndexed():raw
    g.deleteAttribute('uv')
    const rgb=new Float32Array(g.attributes.position.count*3)
    const c=new T.Color(hex)
    for(let i=0;i<rgb.length;i+=3)c.toArray(rgb,i)
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    parts.push(g)
  }
  const white=0xfff6e4, navy=0x11283b
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,c:number)=>
    add(new T.BoxGeometry(w,h,d).translate(x,y,z),c)
  const shape=new T.Shape()
  shape.moveTo(-1.22,-4)
  shape.lineTo(1.22,-4)
  shape.lineTo(1.27,.9)
  shape.quadraticCurveTo(1.2,3.35,0,4.7)
  shape.quadraticCurveTo(-1.2,3.35,-1.27,.9)
  shape.closePath()
  for(const [y,h,scale,color] of [[.69,1.04,1,navy],[.81,.12,1.02,white],[.83,.02,.92,0xba895a]]){
    const g=new T.ExtrudeGeometry(shape,{bevelEnabled:false,depth:h,curveSegments:7})
    g.rotateX(Math.PI/2).scale(scale,1,scale).translate(0,y,0)
    add(g,color)
  }
  for(const s of [-1,1]){
    box(.44*s,.48,-4.2,.55,.91,.62,0x202126)
    box(1.11*s,1,-.4,.18,.4,6.3,white)
    for(const z of [-1.9,.58])box(.91*s,1.73,z,.047,1.83,.047,white)
  }
  box(0,2.68,-.65,2.28,.13,3.12,white)
  box(0,1.18,.5,1.83,.7,.55,white)
  add(new T.BoxGeometry(1.93,.65,.09).rotateX(-.35).translate(0,1.78,.64),0x315865)
  box(0,1.03,-2.91,1.91,.4,.77,white)
  box(0,1.06,2.11,1.64,.32,1.28,white)
  for(const x of [-.45,.45]){
    box(x,1.22,-.27,.34,.7,.27,navy)
    box(x,1.79,-.27,.44,.55,.31,x>0?white:0xe56831)
    add(new T.SphereGeometry(.158,8,6).translate(x,2.2,-.23),0xc38760)
    box(x,2.31,-.19,.32,.09,.43,navy)
  }
  const result=mergeGeometries(parts)
  parts.forEach(p=>p.dispose())
  return result
}

function wakeRibbon(){
  const g=new T.BufferGeometry()
  const vertices=new T.BufferAttribute(new Float32Array(33*4*3),3).setUsage(T.DynamicDrawUsage)
  const colors:number[]=[],indices:number[]=[]
  for(let j=0;j<=32;j++){
    for(let k=0;k<4;k++)colors.push(.83,.97,1,(1-j/32)**1.4*(k===1||k===2?.72:.21))
    if(j>0) for(const i of [4*j-4,4*j-2])indices.push(i,i+1,i+4,i+1,i+5,i+4)
  }
  g.setAttribute('position',vertices)
  g.setAttribute('color',new T.Float32BufferAttribute(colors,4))
  g.setIndex(indices)
  return g
}

// Broadcast helicopter, local nose along +Z. Bank into the harbour orbit.
export function airframe(){
  const parts:T.BufferGeometry[]=[]
  function add(raw:T.BufferGeometry,paint:number){
    const g=raw.index?raw.toNonIndexed():raw
    g.deleteAttribute('uv')
    const colour=new T.Color(paint),count=g.attributes.position.count
    const rgb=new Float32Array(count*3)
    for(let i=0;i<count;i++) colour.toArray(rgb,i*3)
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    parts.push(g)
  }
  const white=0xf1efdd, red=0xc63426, dark=0x192d3a
  add(new T.SphereGeometry(1,14,9).scale(1.12,1.17,2.33),white)
  add(new T.SphereGeometry(1,14,9).scale(1.11,.91,1.53).translate(0,.19,.95),dark)
  add(new T.SphereGeometry(1,10,6).scale(.72,.55,1.55).translate(0,.89,-.59),red)
  add(new T.CylinderGeometry(.14,.55,5.6,9).rotateX(-Math.PI/2).translate(0,.32,-4.11),white)
  add(new T.BoxGeometry(.16,1.92,.71).rotateX(-.32).translate(0,.88,-6.78),red)
  add(new T.BoxGeometry(2.21,.095,.46).translate(0,.42,-5.38),red)
  add(new T.CylinderGeometry(.085,.12,.75,8).translate(0,1.51,0),dark)
  add(new T.SphereGeometry(.39,9,7).translate(0,-.79,1.69),dark)
  for(const s of [-1,1]){
    add(new T.BoxGeometry(.108,.1,3.72).translate(s*.93,-1.53,.17),dark)
    for(const z of [-.83,.89])
      add(new T.BoxGeometry(.076,.85,.089).rotateZ(.36*s).translate(s*.79,-1.16,z),dark)
  }
  const merged=mergeGeometries(parts)
  parts.forEach(g=>g.dispose())
  return merged
}

export default function HarbourLife(){
  const helicopter=useRef<T.Group>(null)
  const rotor=useRef<T.Mesh>(null)
  const tail=useRef<T.Mesh>(null)
  const body=useMemo(airframe,[])
  const boat=useRef<T.Mesh>(null)
  const flock=useRef<T.InstancedMesh>(null)
  const hull=useMemo(tender,[])
  const wake=useMemo(wakeRibbon,[])
  const scratch=useMemo(()=>({pt:new T.Vector3(),wing:new T.Object3D()}),[])
  const feather=useMemo(()=>{
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute([0,0,.17,0,0,-.23,.43,.09,.08,.42,.08,-.15,.88,-.01,-.23],3))
    g.setIndex([0,1,2,2,1,3,2,3,4])
    return g
  },[])
  useFrame(({clock,camera})=>{
    const mesh=boat.current,birds=flock.current
    if(!mesh||!birds)return
    const t=clock.elapsedTime, a=t*.109+1.24
    const {pt,wing}=scratch
    const close=(camera.position.x-185)**2+(camera.position.z+145)**2<470**2
    if(mesh.parent)mesh.parent.visible=close
    if(!close)return
    if(helicopter.current && rotor.current && tail.current){
      const orbit=.115*t+.7
      helicopter.current.position.set(185+132*Math.cos(orbit),78+6*Math.sin(2*orbit),-145+96*Math.sin(orbit))
      helicopter.current.rotation.set(.046,Math.atan2(-132*Math.sin(orbit),96*Math.cos(orbit)),.15,'YXZ')
      rotor.current.rotation.y=30*t
      tail.current.rotation.x=93*t
    }
    route(a,mesh.position)
    mesh.position.y=.057*Math.sin(t*2.3)
    mesh.rotation.set(-.03+.009*Math.sin(t*2),Math.atan2(-50*Math.sin(a),27*Math.cos(a)),.044,'YXZ')
    // Trace the historical stern track instead of rotating a straight wake with the bow.
    const v=wake.attributes.position
    for(let j=0;j<=32;j++){
      const past=a-j*.017
      route(past,pt)
      const dx=-50*Math.sin(past), dz=27*Math.cos(past), inv=1/Math.hypot(dx,dz)
      for(let k=0;k<4;k++){
        const width=(k<2?-1:1)*(.76+j*.089+(k%2)*(.4+j*.026)+.11*Math.sin(2*j-7*t))
        v.setXYZ(j*4+k,pt.x+(-3.87*dx+width*dz)*inv,.074,pt.z+(-3.87*dz-width*dx)*inv)
      }
    }
    v.needsUpdate=true
    // Each gull banks through its own arc and alternates short flaps with glides.
    for(let j=0;j<8;j++){
      const phase=t*(.086+j*.003)+j*.31
      const flap=.49*Math.sin(t*7+j*4)*Math.max(0,Math.sin(t*.97+j))
      wing.position.set(179+84*Math.cos(phase),14+j*1.09+2*Math.sin(phase*3+j),-144+52*Math.sin(phase))
      for(let k=0;k<2;k++){
        const sign=k?1:-1
        wing.scale.set(sign,sign,1)
        wing.rotation.set(0,Math.atan2(-84*Math.sin(phase),52*Math.cos(phase)),.17+sign*(.15+flap),'YXZ')
        wing.updateMatrix()
        birds.setMatrixAt(2*j+k,wing.matrix)
      }
    }
    birds.instanceMatrix.needsUpdate=true
  })
  return <group>
    <group ref={helicopter}>
      <mesh geometry={body}><meshStandardMaterial vertexColors roughness={.44}/></mesh>
      <mesh ref={rotor} position={[0,1.9,0]}>
        <boxGeometry args={[11.8,.045,.26]}/><meshBasicMaterial color="#21303c" transparent opacity={.46} depthWrite={false}/>
      </mesh>
      <mesh ref={tail} position={[.19,.67,-6.82]}>
        <boxGeometry args={[.055,1.81,.134]}/><meshBasicMaterial color="#32353a" transparent opacity={.64} depthWrite={false}/>
      </mesh>
    </group>
    <mesh ref={boat} geometry={hull}><meshStandardMaterial vertexColors roughness={.43}/></mesh>
    <mesh geometry={wake} frustumCulled={false}>
      <meshBasicMaterial vertexColors transparent depthWrite={false} side={T.DoubleSide}/>
    </mesh>
    <instancedMesh ref={flock} args={[feather,undefined,16]} frustumCulled={false}>
      <meshBasicMaterial color="#fff9ea" side={T.DoubleSide}/>
    </instancedMesh>
  </group>
}
