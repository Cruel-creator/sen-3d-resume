"""Run in Blender background mode. Export indexed spectator parts in local Y-up metres."""
import bpy as b,math as m,json
from pathlib import Path
from mathutils import Vector
b.ops.wm.read_factory_settings(use_empty=True)
out=Path(__file__).resolve().parent
parts=[]
def loft(name,group,rows,n=8):
    verts=[];faces=[]
    for x,y,z,w,d in rows:
        for j in range(n):
            a=j*2*m.pi/n
            verts.append((x+w*m.cos(a),y,z+d*m.sin(a)))
    for k in range(len(rows)-1):
        for i in range(n):
            a=k*n+i;c=k*n+(i+1)%n
            faces.append((a,a+n,c+n,c))
    faces.extend([tuple(range(n)),tuple(reversed(range(len(verts)-n,len(verts))))])
    mesh=b.data.meshes.new(name)
    mesh.from_pydata([(x,-z,y) for x,y,z in verts],[],faces)
    mesh.calc_loop_triangles()
    parts.append([group,[round(q,4) for v in verts for q in v],[i for t in mesh.loop_triangles for i in t.vertices]])
    obj=b.data.objects.new(name,mesh)
    b.context.collection.objects.link(obj)
    obj['part']=group
for s in [-1,1]:
    loft('Trainers',6,[(s*.117,.005,.05,.065,.137),(s*.117,.064,.05,.066,.136),(s*.117,.106,.006,.052,.073)],6)
    loft('Trousers',3,[(s*.117,.08,0,.06,.08),(s*.091,.46,.026,.073,.09),(s*.09,.84,0,.103,.123),(s*.085,.912,0,.085,.092)],6)
    tag=2 if s==1 else 4
    loft('Sleeve',tag,[(s*.234,1.223,0,.068,.082),(s*.205,1.405,0,.081,.091),(s*.185,1.449,0,.053,.07)],6)
    loft('Upper arm',tag+10,[(s*.235,1.125,.003,.051,.053),(s*.234,1.25,0,.058,.063)],6)
    loft('Forearm',tag+20,[(s*.235,.865,.012,.033,.039),(s*.235,1.06,.006,.052,.056),(s*.235,1.16,0,.05,.051)],6)
    loft('Hand',tag+20,[(s*.235,.764,.02,.022,.036),(s*.235,.83,.016,.04,.053),(s*.235,.88,.012,.033,.038)],6)
loft('Polo',0,[(0,.858,0,.221,.16),(0,1.06,0,.161,.109),(0,1.31,.006,.212,.136),(0,1.437,0,.22,.113),(0,1.48,0,.08,.088)])
loft('Neck',1,[(0,1.45,0,.07,.069),(0,1.58,.019,.065,.066)],6)
loft('Head',5,[(0,1.516,.052,.057,.067),(0,1.58,.022,.098,.105),(0,1.678,.012,.103,.117),(0,1.738,.005,.072,.079)])
loft('Hair',7,[(0,1.667,.001,.107,.117),(0,1.723,0,.102,.113),(0,1.769,0,.056,.059)])
loft('Visor',8,[(0,1.676,.098,.107,.096),(0,1.696,.098,.107,.096)])
loft('Glasses',9,[(0,1.607,.102,.091,.026),(0,1.65,.105,.097,.03)],8)
for side in [-1,1]:
    loft('Eye',10,[(side*.041,1.62,.122,.013,.009),(side*.041,1.644,.121,.013,.009)],5)
    loft('Ear',11,[(side*.096,1.585,.013,.014,.017),(side*.096,1.65,.013,.014,.017)],5)
loft('Nose',11,[(0,1.587,.124,.018,.023),(0,1.64,.117,.009,.012)],5)
loft('Mouth',10,[(0,1.559,.122,.018,.006),(0,1.566,.123,.022,.006)],5)
assert all(max(i)<len(v)//3 for _,v,i in parts)
print('TRIANGLES',sum(len(i)//3 for _,v,i in parts))
(out/'spectator.json').write_text(json.dumps(parts,separators=(',',':')))
