import type { Monaco, Building } from './data'
import { occupancy } from './dressing'

export type Site = { x:number; y:number; z:number; yaw:number; kind:'cafe'|'coupe'|'walk'; seed:number }
type Obstacle = { elements: ArrayLike<number> }
type Stands = { chosen:{a:number;b:number;sgn:number}[]; people:Float32Array }

// Reserve the whole footprint, including the pedestrian's turnaround space.
// This runs once per map. The spatial hash keeps each clearance test local.
export function streetSites(m: Monaco, buildings: Building[], stands: Stands, props: Obstacle[]) {
  const { pts, tans, nearest, inTunnel } = m.track
  const built = occupancy(m, buildings)
  const cells = new Map<number, number[]>()
  const key = (x:number,z:number) => Math.floor(x/8)*10000 + Math.floor(z/8)
  function reserve(x:number,z:number,r:number) {
    const k=key(x,z)
    let list=cells.get(k)
    if(!list) cells.set(k,list=[])
    list.push(x,z,r)
  }
  function taken(x:number,z:number,r:number) {
    const k=key(x,z)
    for(let a=-1;a<=1;a++) for(let b=-1;b<=1;b++) {
      const list=cells.get(k+a*10000+b)
      if(!list) continue
      for(let i=0;i<list.length;i+=3)
        if((list[i]-x)**2+(list[i+1]-z)**2<(r+list[i+2])**2) return true
    }
    return false
  }
  for(const mat of props) reserve(mat.elements[12],mat.elements[14],1.2)
  for(const [x,z] of m.trees) reserve(x,z,1)
  for(let i=0;i<stands.people.length;i+=4) reserve(stands.people[i],stands.people[i+2],.55)
  for(const run of stands.chosen) for(let i=run.a;i<=run.b;i++) {
    for(let d=9;d<24;d+=2) reserve(pts[i].x+tans[i].z*d*run.sgn,pts[i].z-tans[i].x*d*run.sgn,1.8)
  }
  for(const path of [m.track.pit,m.track.oldRoad]) for(let i=1;i<path.length;i++){
    const [x,z]=path[i-1], dx=path[i][0]-x,dz=path[i][1]-z
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/2))
    for(let k=0;k<=steps;k++) {
      const u=x+dx*k/steps,v=z+dz*k/steps
      reserve(u,v,5)
    }
  }
  const pools=m.pools.map(poly=>{
    let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
    for(let j=0;j<poly.length;j+=2) {
      left=Math.min(left,poly[j]);right=Math.max(right,poly[j])
      top=Math.min(top,poly[j+1]);bottom=Math.max(bottom,poly[j+1])
    }
    return {left,right,top,bottom}
  })
  const sites:Site[]=[]
  for(let i=0;i<pts.length;i+=2) {
    const p=pts[i], t=tans[i]
    if(inTunnel(i)) continue
    for(const sign of [-1,1]){
      const seed=i*73+sign+2
      const kind=([ 'cafe','coupe','walk','cafe','walk' ] as const)[seed%5]
      const w=kind==='walk'?3.55:kind==='coupe'?2.65:1.95
      const d=kind==='walk'?.68:kind==='coupe'?1.2:1.91
      for(const offset of [15,18,12,21]){
        const x=p.x+sign*t.z*offset,z=p.z-sign*t.x*offset
        if(built(x,z)||m.isSea(x,z)||Math.abs(m.heightAt(x,z)-p.y)>2.4||taken(x,z,d)) continue
        if(pools.some(b=>x>b.left-4&&x<b.right+4&&z>b.top-4&&z<b.bottom+4)) continue
        if(sites.some(s=>(s.x-x)**2+(s.z-z)**2<225)) continue
        let lo=Infinity,hi=-Infinity,ok=true
        const steps=Math.ceil(2*w)
        for(let j=0;j<=steps && ok;j++) {
          const u=w*(2*j/steps-1)
          for(const v of [-d,0,d]) {
            const a=x+t.x*u+t.z*v,b=z+t.z*u-t.x*v
            if(built(a,b)||m.isSea(a,b)||nearest(a,b,9)>=0||taken(a,b,.59)){ok=false;break}
            const h=m.heightAt(a,b)
            hi=Math.max(h,hi)
            lo=Math.min(h,lo)
          }
        }
        if(!ok||hi-lo>.32) continue
        sites.push({x,y:hi+.23,z,yaw:Math.atan2(-sign*t.z,sign*t.x),kind,seed})
        break
      }
    }
  }
  return sites
}
