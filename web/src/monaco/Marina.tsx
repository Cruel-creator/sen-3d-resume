import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Monaco } from './data'

// Surveyed clear berths on the short circuit. Local bow +Z, port promenade -X.
// Keep passengers, fittings and deck heights in metres regardless of hull length.
const berths = [
  [964,42,31,0x173447], [1079,37,16,0xe3e3db], [1107,49,16,0x1a3748],
  [1131,30,25,0x567477], [1173,38,18,0xf4eee0],
]
export function marina(m:Monaco){
  return berths.map(([i,length,offset,color],id)=>{
    const p=m.track.pts[i], t=m.track.tans[i]
    const x=p.x+t.z*offset, z=p.z-t.x*offset
    const yaw=Math.atan2(t.x,t.z)+(id===1||id===3?Math.PI:0)
    const mask=new T.Matrix4().makeRotationY(yaw).scale(new T.Vector3(length,length,length)).setPosition(x,0,z)
    return {id,x,z,yaw,length,color,mask}
  })
}
type Boat=ReturnType<typeof marina>[number]
const V=T.Vector3, up=new V(0,1,0)
const pearl=0xf9f6eb, glass=0x183443, chrome=0xbac9c8, teak=0xc08753, ink=0x142737
export function model({length:L,color,id}:Boat){
  const B=L*.105, H=L*.053, parts:T.BufferGeometry[]=[]
  let phase=0, motion=0, pivot=new V()
  function add(raw:T.BufferGeometry,c:number){
    const g=raw.index?raw.toNonIndexed():raw
    g.deleteAttribute('uv')
    const pos=g.getAttribute('position'), rgb=new Float32Array(pos.count*3)
    const anim=new Float32Array(pos.count*4), tint=new T.Color(c)
    for(let i=0;i<pos.count;i++){
      tint.toArray(rgb,i*3)
      anim.set([pivot.y,pivot.z,phase,motion],4*i)
    }
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    g.setAttribute('gesture',new T.BufferAttribute(anim,4))
    parts.push(g)
  }
  function box(x:number,y:number,z:number,w:number,h:number,d:number,c:number){
    add(new T.BoxGeometry(w,h,d).translate(x,y,z),c)
  }
  function rail(a:T.Vector3,b:T.Vector3,r:number,c:number,top=r,sides=6){
    const v=b.clone().sub(a), mid=a.clone().lerp(b,.5)
    add(new T.CylinderGeometry(top,r,v.length(),sides).applyQuaternion(new T.Quaternion().setFromUnitVectors(up,v.normalize())).translate(mid.x,mid.y,mid.z),c)
  }
  function oval(x:number,y:number,z:number,w:number,h:number,d:number,c:number){
    add(new T.SphereGeometry(1,8,5).scale(w,h,d).translate(x,y,z),c)
  }
  // Rounded transom, flared shoulders and a rising bow. Each band is a closed loft.
  function loft(y:number,h:number,width:number,back:number,front:number,taper:number,paint:number,hull=false){
    const rings:number[]=[]
    const profile=hull?[[0,.65],[.02,.88],[.09,.97],[.46,1],[.66,.96],[.8,.79],[.91,.49],[1,.018]]:
      [[0,.78],[.02,.93],[.08,1],[.66,1],[.87,.92],[.96,.69],[1,.31]]
    const plan=[...profile,...profile.slice().reverse().map(([u,w])=>[u,-w])]
    const n=plan.length, idx:number[]=[]
    for(let j=0;j<2;j++)for(const [u,w] of plan){
      const sheer=hull?Math.pow(u,5)*.83:0
      rings.push(width*w*(j?taper:1),y+j*h+sheer,back+(front-back)*u-(j&&!hull?(1-taper)*u*3:0))
    }
    for(let i=0;i<n;i++){
      const k=(i+1)%n
      idx.push(i,i+n,k,k,i+n,k+n)
      if(i>0&&i<n-1)idx.push(0,i,i+1,n,n+i+1,n+i)
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(rings,3))
    g.setIndex(idx)
    const flat=g.toNonIndexed()
    flat.computeVertexNormals()
    add(flat,paint)
  }
  loft(-1,H+1,B*.85,-L*.49,L*.5,1/.85,color,true)
  loft(.14,.11,B*.926,-L*.49,L*.5,1.01,0xb7c8c7,true)
  loft(H-.09,.19,B*1.01,-L*.49,L*.5,1,pearl,true)
  loft(H+.1,.04,B*.94,-L*.48,L*.48,1,teak,true)
  box(0,.4,-L*.51,B*1.34,.28,L*.065,pearl)
  box(0,.56,-L*.51,B*1.29,.06,L*.064,teak)
  const floors=L>=40?2:1
  const fabric=[0x39777e,0xca6542,0x30566c,0x7c8f71,0x2e7396][id]
  function lounge(y:number,z:number,width:number){
    // Low banquette and an inset table with a pair of glasses.
    box(0,y+.17,z,width,.33,.87,teak)
    box(0,y+.42,z,width,.17,.86,pearl)
    box(0,y+.67,z-.38,width,.62,.2,pearl)
    for(const sign of [-1,1]){
      box(sign*(width*.5-.11),y+.46,z,.22,.46,.88,pearl)
      box(sign*width*.31,y+.71,z-.12,.44,.43,.21,fabric)
    }
    box(0,y+.26,z+1.13,.65,.5,.33,chrome)
    box(0,y+.535,z+1.13,width*.61,.085,.68,teak)
    for(const x of [-.32,.4]){
      rail(new V(x,y+.58,z+1.1),new V(x,y+.8,z+1.1),.058,0xd7e5e8,.072)
    }
  }
  // A swim ladder folded over the aft platform, with grab rails above water.
  const ladderX=B*.36, ladderZ=-L*.54
  for(const shift of [-.25,.25]){
    const x=ladderX+shift
    rail(new V(x,-.31,ladderZ-.08),new V(x,1.12,ladderZ-.08),.03,chrome)
    rail(new V(x,1.12,ladderZ-.08),new V(x,.56,ladderZ+.33),.03,chrome)
  }
  for(let k=0;k<4;k++) box(ladderX,-.21+k*.246,ladderZ-.08,.5,.035,.1,teak)
  lounge(H+.14,-L*.436,B*1.1)
  if(floors===2)lounge(H+2.79,-L*.345,B*.88)
  // Teak caulking and aft safety rails on each exposed deck.
  for(let j=0;j<=floors;j++){
    const y=H+.14+j*2.65
    const z=L*[-.478,-.372,-.29][j]
    const width=B*[.77,.73,.61][j]
    for(let k=-6;k<=6;k++){
      box(k*width/6,y+.51,z,.035,1.02,.036,chrome)
      box(k*width/6,y+.004,z+L*.072,.014,.009,L*.139,0x7d5438)
    }
    for(const h of [.53,1.02])box(0,y+h,z,width*2,.04,.04,chrome)
    for(const side of [-1,1]){
      const end=L*[-.393,-.347,-.265][j]
      const tip=B*[.92,.79,.68][j]
      for(const h of [.53,1.02]) rail(new V(side*width,y+h,z),new V(side*tip,y+h,end),.024,chrome)
    }
  }
  for(let j=0;j<floors;j++){
    const y=H+.14+2.65*j, w=B*(.79-.11*j), a=L*(-.257+j*.082), b=L*(.237-j*.066)
    loft(y,.76,w,a,b,.995,pearl)
    loft(y+.75,1.49,w,a,b,.85,glass)
    loft(y+2.23,.17,w*.9,a,b-.49,1,ink)
    loft(y+2.4,.22,w*1.14,a-L*.122,b+.26,1,pearl)
    loft(y+2.62,.03,w*1.07,a-L*.116,b+.2,1,teak)
    for(const s of [-1,1]){
      for(let k=0;k<6;k++){
        const z=a+(b-a)*(.11+k*.111)
        rail(new V(s*w,y+.72,z),new V(s*w*.85,y+2.26,z-.25),.055,chrome)
      }
      rail(new V(s*w*.88,y,a-L*.077),new V(s*w*.86,y+2.4,a-L*.04),.14,pearl)
      const x=s*w*.99
      for(let k=0;k<=8;k++)box(x,y+3.13,a-L*.09+(b-a)*.09*k,.04,1,.04,chrome)
      box(x,y+3.64,a-L*.09+(b-a)*.36,.055,.06,(b-a)*.72,chrome)
    }
  }
  const roof=H+.14+2.65*floors
  const deck=B*(floors===2?.68:.79)
  const stern=L*(floors===2?-.26:-.34)
  const canopy=id%2?0x1e4050:pearl
  lounge(roof,-.056*L,deck*.98)
  for(let k=0;k<7;k++)box(0,roof+2.206,(k-3)*.018*L,1.16*deck,.033,.051,teak)
  for(const s of [-1,1]){
    for(let k=0;k<9;k++)box(s*B*.967,H*.64,-L*.315+k*L*.051,.122,.39,L*.031,glass)
    for(let k=0;k<5;k++){
      const z=(-.3+k*.115)*L
      rail(new V(s*B,H+.65,z),new V(s*(B+.12),H*.65,z),.026,chrome)
      oval(s*(B+.12),H*.56,z,.185,.52,.185,ink)
    }
    for(let k=0;k<=11;k++){
      box(s*B*.92,H+.64,(-.393+k*.048)*L,.045,1,.045,chrome)
    }
    box(s*B*.92,H+1.15,-.129*L,.05,.065,.528*L,chrome)
    rail(new V(s*deck*.7,roof,-.045*L),new V(s*deck*.54,roof+2.27,-.011*L),.13,pearl)
    rail(new V(s*deck*.68,roof,.065*L),new V(s*deck*.54,roof+2.27,.048*L),.095,pearl)
    box(s*B*.34,H+.37,.278*L,B*.54,.34,2.55,pearl)
    box(s*B*.34,H+.6,.241*L,B*.55,.25,.66,fabric)
    // Folded striped towels and a stitched seam on each foredeck sun pad.
    const px=s*B*.34
    box(px,H+.553,.278*L,B*.008,.014,2.39,0xc8bfb2)
    box(px,H+.586,.278*L+.73,B*.38,.07,.58,fabric)
    for(const off of [.55,.63,.86,.94]) box(px,H+.625,.278*L+off,B*.38,.012,.034,pearl)
    box(s*deck*.56,roof+.22,stern+1.15,deck*.52,.44,1.72,pearl)
    box(s*deck*.56,roof+.54,stern+.55,deck*.52,.29,.48,0x227685)
  }
  loft(roof+2.23,.17,deck*.86,-.088*L,.087*L,1,canopy)
  rail(new V(0,roof+2.38,0),new V(0,roof+4.68,-.65),.16,chrome,.058)
  box(0,roof+3.5,-.32,2.74,.09,.13,chrome)
  for(const s of [-1,1])oval(s*.99,roof+3.86,-.32,.34,.37,.34,pearl)
  rail(new V(0,roof+4.42,-.6),new V(0,roof+5.6,-.65),.028,ink)
  // Signal pennant. The cloth response is evaluated per vertex with a fixed hoist.
  motion=2;phase=id
  for(const sign of [0,1]){
    const flag=new T.PlaneGeometry(1.2,.31,12,1)
    flag.rotateY(Math.PI/2).translate(0,roof+5.33-sign*.31,-1.25)
    add(flag,sign?pearl:0xd02239)
  }
  motion=0
  // Adult guests in metre space. Articulated hands and forearms share one elbow pivot.
  function guest(x:number,y:number,z:number,k:number,side:number,wave:boolean){
    oval(x,y+.013,z,.205,.012,.282,0x705039)
    const skin=[0xd69a71,0x87543b,0xffc59a,0xbb7554][(id+k)%4]
    const shirt=[0xe76446,0xf6ebd9,0x348897,0xf1ae40,0xced8ee,0x17365d][(id+2*k)%6]
    const shorts=k%2?ink:0xe9e3cf
    const hair=[0x382720,0x201b19,0x855334,0x3e302c][k%4]
    const pt=(a:number,b:number,c:number)=>new V(x+side*a,y+b,z+c)
    for(const sign of [-1,1]){
      const foot=pt(.08*sign,.075,.15*sign), knee=pt(.06,.52,.119*sign), hip=pt(0,.91,.105*sign)
      rail(foot,knee,.052,skin,.082)
      rail(knee,hip,.09,shorts,.12)
      oval(foot.x+side*.06,foot.y,foot.z,.15,.065,.074,pearl)
    }
    rail(pt(0,.83,0),pt(.015,1.01,0),.198,shorts)
    rail(pt(.01,.97,0),pt(.03,1.43,0),.18,shirt,.226,9)
    oval(x+side*.031,y+1.414,z,.154,.115,.253,shirt)
    rail(pt(.045,1.43,0),pt(.065,1.59,0),.079,skin)
    oval(x+side*.068,y+1.685,z,.141,.176,.135,skin)
    oval(x+side*.023,y+1.768,z,.152,.122,.146,hair)
    if(k%3===1)oval(x-side*.08,y+1.64,z,.09,.215,.142,hair)
    if(k%3===0){
      oval(x+side*.09,y+1.823,z,.24,.027,.234,0xe9c788)
      oval(x+side*.057,y+1.85,z,.155,.083,.154,0xf5dbad)
    }
    oval(x+side*.195,y+1.664,z,.035,.037,.028,skin)
    box(x+side*.188,y+1.708,z,.019,.019,.085,ink)
    for(const s of [-1,1]){
      oval(x+side*.181,y+1.71,z+s*.062,.029,.041,.06,ink)
      box(x+side*.105,y+1.716,z+s*.117,.15,.018,.017,ink)
      const hello=wave&&s===1
      const shoulder=pt(.02,1.4,s*.21)
      const elbow=pt(hello?.21:.066,hello?1.56:1.105,s*(hello?.404:.272))
      const wrist=pt(hello?.24:.26,hello?1.9:1.01,s*(hello?.45:.172))
      rail(shoulder,elbow,.074,skin,.055)
      rail(shoulder,shoulder.clone().lerp(elbow,.48),.095,shirt,.082)
      pivot=elbow;phase=k*4.2+id;motion=hello?1:3
      rail(elbow,wrist,.062,skin,.041)
      oval(wrist.x,wrist.y+(hello?.06:-.035),wrist.z,.049,.088,.061,skin)
      motion=0
    }
  }
  const side=id===1||id===3?1:-1
  guest(side*(deck-.42),roof,-L*.122,0,side,true)
  guest(side*(deck-.55),roof,-L*.122+1.11,1,side,false)
  guest(side*(B*.91-.32),H+.14,-L*.363,2,side,id%2===0)
  guest(side*(B*.91-.305),H+.14,-L*.294,3,side,false)
  if(floors===2){
    guest(side*(B*.78-.31),H+2.79,-L*.34,4,side,false)
    guest(side*(B*.78-.34),H+2.79,-L*.296,5,side,true)
  }
  const merged=mergeGeometries(parts)
  merged.computeBoundingSphere()
  return merged
}

function Vessel({boat}:{boat:Boat}){
  const ref=useRef<T.Mesh>(null)
  const geometry=useMemo(()=>model(boat),[boat])
  const time=useMemo(()=>({value:0}),[])
  const material=useMemo(()=>{
    const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.47,metalness:.1,side:T.DoubleSide})
    mat.onBeforeCompile=shader=>{
      shader.uniforms.harbourTime=time
      shader.vertexShader='attribute vec4 gesture; uniform float harbourTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        float t=harbourTime+gesture.z;
        if(gesture.w==2.0){
          float d=max(0.,-position.z-.66);
          transformed.x+=d*.17*sin(7.*d-4.5*t);
          transformed.y+=d*.06*cos(5.*d-3.*t);
        }else if(gesture.w>0.){
          float a=gesture.w==1.0 ? .57*sin(5.*t)*smoothstep(.0,.6,sin(1.27*t)) : .13*sin(1.7*t);
          vec2 q=position.yz-gesture.xy;
          transformed.yz=gesture.xy+mat2(cos(a),sin(a),-sin(a),cos(a))*q;
        }`)
    }
    mat.customProgramCacheKey=()=> 'marina-gestures-v1'
    return mat
  },[time])
  useEffect(()=>()=>{geometry.dispose();material.dispose()},[geometry,material])
  useFrame(({clock})=>{
    const mesh=ref.current
    if(!mesh?.visible)return
    const t=clock.elapsedTime+boat.id*1.3
    time.value=t
    mesh.position.y=.065*Math.sin(.85*t)
    mesh.rotation.z=.011*Math.sin(.79*t)
    mesh.rotation.x=.003*Math.cos(.61*t)
  })
  return <mesh ref={ref} name={'Marina '+boat.id} geometry={geometry} material={material}
    position={[boat.x,0,boat.z]} rotation={[0,boat.yaw,0,'YXZ']} userData={{far:340}} receiveShadow/>
}
export default function Marina({boats}:{boats:Boat[]}){
  return <>{boats.map(b=><Vessel key={b.id} boat={b}/>)}</>
}
