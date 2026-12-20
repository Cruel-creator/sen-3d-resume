// From web/ run node scripts/check-streets.mjs. No browser or WebGL required.
import { createServer } from 'vite'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const server=await createServer({ configFile:false, server:{middlewareMode:true,hmr:false},appType:'custom',mode:'production' })
globalThis.window={location:{search:'?q=high'},matchMedia:()=>({matches:false})}
globalThis.document={createElement:()=>({getContext:()=>null})}
try {
  const load=name=>server.ssrLoadModule('/src/monaco/'+name+'.ts')
  const { decode }=await load('data')
  const { buildWorld }=await load('build')
  const { treeMatrices,treeGeometries }=await load('scenery')
  const { placeProps }=await load('propSites')
  const { streetSites }=await load('sites')
  const { block }=await load('streetGeometry')
  const { groves }=await load('groves')
  const m=decode(JSON.parse(readFileSync('public/monaco/monaco.json','utf8')))
  const world=buildWorld(m)
  const { buildings,stands,mountains }=world
  const props=placeProps(m,buildings)
  function validate(geo){
    const n=geo.attributes.position.count
    assert(n>0 && n%3===0)
    for(const a of Object.values(geo.attributes)){
      assert.equal(a.count,n)
      assert(a.array.every(Number.isFinite))
    }
    return n/3
  }
  const surface=world.track.asphalt
  const wear=surface.attributes.aRoadWear
  assert.equal(wear.count,surface.attributes.position.count)
  assert(wear.array.every(v=>Number.isFinite(v)&&v>=0&&v<=1))
  assert.equal(wear.getX(0),wear.getX(wear.count-1))
  assert.equal(wear.getY(0),wear.getY(wear.count-1))
  let braking=0,straight=0
  for(let i=0;i<wear.count;i+=7){
    if(wear.getY(i)>.5) braking++
    if(wear.getY(i)<.02) straight++
  }
  assert(braking>0 && straight>0)
  const component=name=>server.ssrLoadModule('/src/monaco/'+name+'.tsx')
  const {buildLandmarks}=await component('landmarks')
  const landmarks=buildLandmarks(m)
  for(const name of ['casino','hotel','gold']) assert(landmarks.some(([key])=>key===name))
  const {marina,model}=await component('Marina')
  const yachts=marina(m).map(boat=>validate(model(boat)))
  const air=validate((await component('HarbourLife')).airframe())
  const booth=validate((await load('propGeometry')).marshalGeometry())
  const trees=Object.values(treeGeometries()).map(validate)
  console.log('PHASE_TWO',JSON.stringify({braking,straight,air,booth,trees,yachts,landmarks:landmarks.map(([,geo])=>validate(geo)).length}))
  const vegetation=validate(groves(mountains,m.bounds.minZ))
  assert(vegetation<=7300)
  for(const budget of [1400,4200]){
    const trees=treeMatrices(m,buildings,budget).matrices
    const obstacles=[...props.scooters,...props.bins,...props.signs,...props.marshals,...trees.pine,...trees.cypress,...trees.bush]
    const sites=streetSites(m,buildings,stands,obstacles)
    assert.deepEqual(sites,streetSites(m,buildings,stands,obstacles))
    const counts={cafe:0,coupe:0,walk:0}
    let min=Infinity
    for(const s of sites){
      counts[s.kind]++
      const w=s.kind==='walk'?3.55:s.kind==='coupe'?2.65:1.95
      const d=s.kind==='walk'?.68:s.kind==='coupe'?1.2:1.91
      for(let i=-16;i<=16;i++)for(let j=-8;j<=8;j++){
        const u=w*i/16,v=d*j/8
        const x=s.x+Math.cos(s.yaw)*u+Math.sin(s.yaw)*v,z=s.z-Math.sin(s.yaw)*u+Math.cos(s.yaw)*v
        const k=m.track.nearest(x,z,32)
        assert(k>=0 && !m.track.inTunnel(k) && !m.isSea(x,z))
        const p=m.track.pts[k]
        min=Math.min(min,Math.hypot(p.x-x,p.z-z))
      }
    }
    assert(min>=8.6 && Object.values(counts).every(n=>n>0))
    const triangles=validate(block(sites))
    console.log('STREET_CHECK',JSON.stringify({budget,counts,min,triangles,vegetation}))
  }
} finally {
  await server.close()
}
