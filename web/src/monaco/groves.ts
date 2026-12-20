import * as T from 'three'

// Sample the actual mountain triangles, so tree bases follow the displaced
// terrain. Groups of irregular crowns break up the near ridge silhouette.
export function groves(terrain:T.BufferGeometry, edge:number) {
  const p=terrain.attributes.position,n=terrain.attributes.normal,index=terrain.index!
  const pos:number[]=[], colours:number[]=[]
  let state=731
  const random=()=> (state=state*16807%2147483647)/2147483647
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
  const tint=new T.Color()
  for(let i=0;i<index.count && pos.length<1800*36;i+=3){
    const j=index.getX(i)
    const depth=edge-p.getZ(j)
    if(depth<90 || depth>1080 || Math.abs(p.getX(j)-240)>1750 || p.getY(j)<40 || n.getY(j)<.83) continue
    const patch=Math.sin(p.getX(j)*.018+depth*.012)+Math.sin(depth*.039-p.getX(j)*.008)
    if(random()>.22+.17*patch) continue
    a.fromBufferAttribute(p,j)
    b.fromBufferAttribute(p,index.getX(i+1))
    c.fromBufferAttribute(p,index.getX(i+2))
    const count=3+Math.floor(random()*5)
    for(let k=0;k<count;k++){
      const u=random(),v=random()*(1-u),w=1-u-v
      const x=u*a.x+v*b.x+w*c.x,z=u*a.z+v*b.z+w*c.z,y=u*a.y+v*b.y+w*c.y-3
      const h=9+random()*11,r=h*(.19+random()*.2),phase=random()*6.28
      tint.setHSL(.225+random()*.105,.21+random()*.17,.2+random()*.12)
      for(let q=0;q<4;q++){
        const t=phase+q*Math.PI/2
        pos.push(x+r*Math.cos(t),y,z+r*Math.sin(t),x+.12*r,y+h,z,x-r*Math.sin(t),y,z+r*Math.cos(t))
        for(const f of [.52,1.24,.52]) colours.push(tint.r*f,tint.g*f,tint.b*f)
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colours,3))
  g.computeVertexNormals()
  return g
}
