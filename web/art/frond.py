"""Bake a date-palm leaflet atlas from folded geometry using Blender Cycles."""
import bpy, random, math
from pathlib import Path
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
root=Path(__file__).resolve().parents[1]
rng=random.Random(27)
verts=[];faces=[];colors=[]
def strip(samples,shade):
    i=len(verts)
    for x,y,z,w,dx,dy in samples:
        verts.extend([(x-dx*w,y-dy*w,z),(x,y,z+w*.48),(x+dx*w,y+dy*w,z)])
        if len(verts)>i+3:
            a=len(verts)-6
            faces.extend([(a,a+1,a+4,a+3),(a+1,a+2,a+5,a+4)])
            colors.extend([shade,shade])
for side in (-1,1):
    for n in range(58):
        q=(n+.35+rng.random()*.5)/58
        base=.16+q*3.68
        reach=(.17+.435*math.sin(q*math.pi)**.46)*rng.uniform(.74,1.05)
        sweep=(.53-.32*q)*rng.uniform(.73,1.12)
        z=rng.uniform(-.036,.036)
        rows=[]
        for j in range(7):
            t=j/6
            rows.append((side*reach*t,base+sweep*(t*.65+t*t*.35),z+.095*math.sin(t*math.pi)-.13*t*t,
                         .002+.043*math.sin(math.pi*(.04+.96*t))**.64,.38,-side*.92))
        strip(rows,rng.randrange(5))
strip([(0,4*t/40,.075,.045-.037*t/40,1,0) for t in range(41)],5)
mesh=bpy.data.meshes.new('Pinne • folded leaflets')
mesh.from_pydata(verts,[],faces)
obj=bpy.data.objects.new('Phoenix canariensis',mesh)
bpy.context.collection.objects.link(obj)
for value in [.35,.46,.55,.64,.78,.93]:
    mat=bpy.data.materials.new('Blade')
    mat.use_nodes=True
    shader=mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=(value,value,value,1)
    mesh.materials.append(mat)
for poly,c in zip(mesh.polygons,colors):poly.material_index=c
sc=bpy.context.scene
sc.world=bpy.data.worlds.new('Overcast')
sc.world.color=(.55,.55,.55)
bpy.ops.object.camera_add(location=(0,2,6))
sc.camera=bpy.context.object
sc.camera.data.type='ORTHO'
sc.camera.data.ortho_scale=4
bpy.ops.object.light_add(type='SUN',location=(1,0,2))
bpy.context.object.rotation_euler=(.54,-.72,0)
bpy.context.object.data.energy=2.3
sc.render.engine='CYCLES'
sc.cycles.samples=5
sc.cycles.use_denoising=False
sc.render.film_transparent=True
sc.render.resolution_percentage=100
sc.render.resolution_x=384
sc.render.resolution_y=1024
sc.render.filepath=str(root/'art'/'frond.png')
bpy.ops.wm.save_as_mainfile(filepath=str(root/'art'/'frond.blend'))
bpy.ops.render.render(write_still=True)
