"""Generate Casino approach clock in metres. Run with Blender --background --factory-startup --python."""
import bpy as b, math as m, json
from pathlib import Path
from mathutils import Vector
root=Path(__file__).resolve().parents[1]
b.ops.wm.read_factory_settings(use_empty=True)
colors=['#102a36','#e2ab53','#fff0c8','#28706d','#b33239']
mats=[]
for color in colors:
 mat=b.data.materials.new(color)
 mat.diffuse_color=tuple((v/255)**2.2 for v in bytes.fromhex(color[1:]))+(1,)
 mat.use_nodes=True
 bs=mat.node_tree.nodes.get('Principled BSDF')
 bs.inputs['Base Color'].default_value=mat.diffuse_color
 bs.inputs['Metallic'].default_value=.6 if color=='#e2ab53' else .12
 mats.append(mat)
def finish(name,k):
 o=b.context.object
 o.name=name
 o.data.materials.append(mats[k])
def disc(name,r,y,d,k,z=0,n=48):
 b.ops.mesh.primitive_cylinder_add(vertices=n,radius=r,depth=d,location=(0,y,z),rotation=(m.pi/2,0,0))
 finish(name,k)
def bar(name,x,y,z,w,h,a,k):
 b.ops.mesh.primitive_cube_add(size=1,location=(x,y,z),rotation=(0,a,0))
 b.context.object.scale=(w,.036,h)
 finish(name,k)
disc('Patinated housing',1.24,0,.4,3)
disc('Brass bezel',1.2,-.21,.08,1)
disc('Enamel rim',1.12,-.26,.04,0)
disc('Dial',1,-.29,.04,2)
for i in range(12):
 a=i*m.pi/6
 bar('Hour %02d'%i,.83*m.sin(a),-.33,.83*m.cos(a),.08 if i%3 else .115,.18 if i%3 else .26,a,0)
for a,l,w,y in [(m.radians(-55),.54,.088,-.37),(m.radians(60),.73,.058,-.42)]:
 bar('Hand',m.sin(a)*l*.42,y,m.cos(a)*l*.42,w,l*1.16,a,0)
disc('Pivot',.088,-.47,.055,4,n=12)
disc('Crown',.19,0,.19,1,1.32,12)
for s in [-1,1]:
 for i in range(3):
  bar('Wing',s*(1.7-.12*i),0,.22-.18*i,1.2-.22*i,.085,0,1)
b.context.view_layer.update()
parts=[]
for o in b.context.scene.objects:
 mesh=o.data
 mesh.calc_loop_triangles()
 verts=[round(v,4) for pt in mesh.vertices for v in (lambda p:(-p.x,p.z,p.y))(o.matrix_world@pt.co)]
 parts.append([o.data.materials[0].name,verts,[v for t in mesh.loop_triangles for v in t.vertices]])
(root/'src/monaco/casinoClock.json').write_text(json.dumps(parts,separators=(',',':')))
print('TRIANGLES',sum(len(p[2])//3 for p in parts))
sc=b.context.scene
b.ops.object.camera_add(location=(.9,-7,1.1))
cam=b.context.object
cam.rotation_euler=(-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.type='ORTHO'
cam.data.ortho_scale=5.5
sc.camera=cam
sc.world=b.data.worlds.new('Studio')
sc.world.color=(.24,.25,.28)
b.ops.object.light_add(type='AREA', location=(-2,-4,4))
light=b.context.object
light.rotation_euler=(-light.location).to_track_quat('-Z','Y').to_euler()
light.data.energy=550
light.data.size=4
sc.render.engine='CYCLES'
sc.cycles.samples=4
sc.render.resolution_x=660
sc.render.resolution_y=400
sc.render.resolution_percentage=100
sc.render.filepath=str(root.parent/'outputs/CasinoClock.png')
b.ops.wm.save_as_mainfile(filepath=str(root.parent/'outputs/CasinoClock.blend'))
b.ops.render.render(write_still=True)
