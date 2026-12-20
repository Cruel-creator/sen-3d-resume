import * as T from 'three'
import type { Building, Monaco } from './data'
import { landmarkAt } from './geometry'
import awning from './awning.json'

// Place real fabric and brackets only on near, street-facing elevations.
// The 3.6 m bay and 3.3 m storey follow the facade atlas in geometry.ts.
export function promenades(m:Monaco, buildings:Building[]){
  const positions:number[]=[], colours:number[]=[]
  const tint=new T.Color()
  const palette=[0x255d55,0x8a3434,0x244868,0xa36c3e,0x4a6e77]
  const box=new T.BoxGeometry().toNonIndexed().attributes.position
  for(const b of buildings){
    if(b.h<5 || b.p.length<6 || landmarkAt(b.p) || /casino/i.test(b.n??''))continue
    const poly:T.Vector2[]=[]
    for(let i=0;i<b.p.length;i+=2)poly.push(new T.Vector2(b.p[i],b.p[i+1]))
    if(T.ShapeUtils.area(poly)<0)poly.reverse()
    let distance=0
    const seed=Math.abs(Math.floor(poly[0].x*19+poly[0].y*73))
    const accent=palette[seed%palette.length]
    const highRise=b.h>=30
    for(let j=0;j<poly.length;j++){
      const a=poly[j],z=poly[(j+1)%poly.length], length=a.distanceTo(z)
      const start=distance
      distance+=length
      if(length<4.2)continue
      const dx=(z.x-a.x)/length,dz=(z.y-a.y)/length
      for(let u=1.8+3.6*Math.ceil((start+.15)/3.6)-start;u<length-1.74;u+=3.6){
        if(u<1.74)continue
        const x=a.x+dx*u, y=a.y+dz*u
        const index=m.track.nearest(x,y,highRise?48:36)
        if(index<0 || m.track.inTunnel(index))continue
        const road=m.track.pts[index]
        if((road.x-x)*dz-(road.z-y)*dx<6)continue
        if([-1.7,0,1.7].some(s=>m.track.nearest(x+s*dx+dz*1.35,y+s*dz-dx*1.35,7.2)>=0))continue
        const base=b.b+(b.m??0)
        function vertex(along:number,h:number,out:number){
          positions.push(x+along*dx+out*dz,h,y+along*dz-out*dx)
          colours.push(tint.r,tint.g,tint.b)
        }
        function block(cx:number,cy:number,cz:number,w:number,h:number,d:number,c:number){
          tint.setHex(c)
          for(let i=0;i<box.count;i++)vertex(cx+w*box.getX(i),cy+h*box.getY(i),cz+d*box.getZ(i))
        }
        for(let floor=0;floor<(highRise?5:3);floor++){
          const deck=base+floor*3.3, height=deck+3.08
          if(height> b.b+b.h-.12 || height<road.y+2.65 || height>road.y+16)continue
          const code=(seed+Math.floor((start+u)/3.6)*41+floor*67)%17
          if(floor>0 && code<5){
            const depth=highRise?.81:.22
            const sill=deck+(highRise?.42:.95)
            block(0,sill,depth,1.7,.24,.35,0xab6649)
            block(0,sill+.18,depth,1.77,.21,.39,0x305337)
            for(let k=-2;k<=2;k++)block(.32*k,sill+.29+.045*Math.sin(k*8+seed),depth+.14,.21,.15,.17,k%2?0xe86162:0xc53255)
          }
          if(floor>0 && code>3 || floor===0 && seed%5===0)continue
          for(let i=0;i<3;i++){
            tint.setHex([accent,0xfff3d8,0x3e484a][i])
            const verts=awning[i]
            for(let k=0;k<verts.length;k+=3)vertex(verts[k],height+verts[k+1],verts[k+2]+.035)
          }
        }
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colours,3))
  g.computeVertexNormals()
  return g
}
