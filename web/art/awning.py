"""Produce a 3.6 m bay awning with a curved fabric valance and folding support arms."""
import bpy,math,json
from pathlib import Path
bpy.ops.wm.read_factory_settings(use_empty=True)
root=Path(__file__).resolve().parents[1]
def piece(name,verts,faces,label):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    ob=bpy.data.objects.new(name,mesh)
    ob['paint']=label
    bpy.context.collection.objects.link(ob)
for k in range(13):
    lo=(k-6.5)*.25
    v=[]
    for i in range(5):
        x=lo+.0625*i
        for z,y in [(0,.02),(-.28,.58),(-.72,1.27),(-.9-.068*math.sin(math.pi*i/4),1.29)]:
            v.append((x,-y,z-.018*math.sin(math.pi*i/4)))
    piece('Canvas',v,[(i,i+1,i+5,i+4) for i in range(16) if i%4!=3],k%2)
def arm(a,b,r):
    from mathutils import Vector
    d=Vector(b)-Vector(a)
    bpy.ops.mesh.primitive_cylinder_add(vertices=6,radius=r,depth=d.length,location=(Vector(a)+Vector(b))*.5)
    ob=bpy.context.object
    ob.rotation_euler=d.to_track_quat('Z','Y').to_euler()
    ob['paint']=2
arm((-1.64,-1.25,-.73),(1.64,-1.25,-.73),.029)
for sign in [-1,1]:
    x=sign*1.53
    arm((x,0,-1.12),(x,-1.25,-.73),.024)
    arm((x,0,0),(x,-1.25,-.73),.024)
    arm((x,0,-1.12),(x,0,.04),.032)
bpy.context.view_layer.update()
out=[[],[],[]]
for ob in bpy.context.scene.objects:
    ob.data.calc_loop_triangles()
    for tri in ob.data.loop_triangles:
        for i in tri.vertices:
            v=ob.matrix_world@ob.data.vertices[i].co
            out[ob['paint']].extend(round(q,4) for q in (v.x,v.z,-v.y))
(root/'src/monaco/awning.json').write_text(json.dumps(out,separators=(',',':')))
bpy.ops.wm.save_as_mainfile(filepath=str(root/'art'/'awning.blend'))
