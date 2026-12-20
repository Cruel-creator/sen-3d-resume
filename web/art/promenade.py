"""Blender background exporter for Chirag GP. Units are metres, local Y up.
Run from web/art. The small indexed meshes are shared by every street instance.
"""
import bpy, bmesh, math, json
from pathlib import Path
from math import sin, cos, pi
bpy.ops.wm.read_factory_settings(use_empty=True)
out = Path(__file__).parent / '../src/monaco'
if not out.is_dir(): out=Path(__file__).parent
parts={}
def mesh(color,verts,faces):
    data=bpy.data.meshes.new(color)
    data.from_pydata([(x,-z,y) for x,y,z in verts],[],faces)
    bm=bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(data)
    bm.free()
    data.calc_loop_triangles()
    v,f=parts.setdefault(color,([],[]))
    offset=len(v)//3
    v.extend(round(x*1000) for p in verts for x in p)
    f.extend(offset+i for t in data.loop_triangles for i in t.vertices)
    bpy.data.meshes.remove(data)
def rings(c,rows):
    n=len(rows[0])
    v=sum(rows,[])
    faces=[list(range(n)),list(range(len(v)-n,len(v)))]
    for j in range(0,len(v)-n,n):
        for i in range(n):
            a=j+i;b=j+(i+1)%n
            faces.append([a,b,b+n,a+n])
    mesh(c,v,faces)
def box(c,x,y,z,w,h,d):
    rings(c,[[(x+a*w/2,y+u*h/2,z+b*d/2) for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]] for u in [-1,1]])
def lathe(c,x,z,profile,n=12):
    rings(c,[[(x+r*cos(i*2*pi/n),y,z+r*sin(i*2*pi/n)) for i in range(n)] for y,r in profile])
def save(name):
    for v,f in parts.values():
        assert min(f)>=0 and max(f)<len(v)//3
    print(name,sum(len(f)//3 for v,f in parts.values()),'triangles')
    (out/(name+'.json')).write_text(json.dumps(parts,separators=(',',':')))
    parts.clear()
iron='243236'
brass='bd9459'
cream='fff1ce'
wood='986240'
# Cast-iron pedestal, brass lip, stone table, demitasses and carafe
lathe(iron,0,0,[(0,.26),(.04,.24),(.12,.052),(.66,.042),(.71,.18)])
lathe(brass,0,0,[(.71,.397),(.74,.397)])
lathe(cream,0,0,[(.74,.396),(.763,.382)])
lathe('40837e',0,-.18,[(.763,.046),(.89,.046),(.93,.023),(.995,.023)],8)
for s in [-1,1]:
    lathe(cream,s*.234,.05,[(.763,.074),(.775,.074),(.779,.033),(.838,.044)],8)
    lathe('452419',s*.234,.05,[(.838,.036),(.84,.036)],8)
    # Two bentwood chairs with upholstered back panels
    for i in [-1,1]:
        for j in [-1,1]:
            box(wood,s*.74+i*.176,.23,j*.17,.036,.46,.036)
        box(wood,s*.916,.67,i*.17,.038,.49,.038)
    box(wood,s*.74,.45,0,.445,.045,.45)
    box('accent',s*.74,.487,0,.43,.045,.433)
    box('accent',s*.916,.779,0,.042,.195,.34)
    box(wood,s*.916,.903,0,.051,.051,.405)
    for y in [.72,.84]: box(cream,s*.916,y,0,.044,.014,.34)
# Scalloped sunshade with alternating sailcloth panels
lathe(wood,0,-.62,[(0,.18),(.1,.18),(.14,.032),(2.57,.032)],8)
def panel(a):
    return [(r*cos(a),y,r*sin(a)-.62) for r,y in [(.028,2.55),(.81,2.39),(1.23,2.19),(1.23,2.065)]]
for i in range(16):
    a,b=panel(i*pi/8),panel((i+1)*pi/8)
    v=a+b
    mesh(cream if i%2 else 'accent',v,[[j,j+1,j+5,j+4] for j in range(3)])
lathe(brass,0,-.62,[(2.54,.064),(2.62,.035)],8)
# Glazed terracotta pot and topiary
lathe('b76c4d',1.25,.58,[(0,.146),(.38,.21),(.4,.23),(.45,.23)],9)
lathe('295333',1.25,.58,[(.43,.16),(.58,.266),(.75,.21),(.815,.094)],9)
save('bistro')
# Original grand tourer. Elliptical shoulders over a flat sill.
def body(c,sections):
    rings(c,[[(x,y0+(y1-y0)*h,z*r) for h,r in
        [(0,-.85),(.25,-1),(.72,-1),(.94,-.88),(1,-.55),(1,.55),(.94,.88),(.72,1),(.25,1),(0,.85)]]
        for x,y0,y1,z in sections])
body('accent',[(-2.25,.27,.79,.8),(-2.07,.18,.93,.94),(-1.47,.15,.97,.965),(-.68,.14,.86,.904),(.67,.14,.82,.897),(1.37,.15,.86,.958),(1.93,.17,.706,.925),(2.25,.215,.53,.788)])
body('203544',[(-1.67,.88,.91,.71),(-.69,.84,1.281,.687),(-.36,.83,1.32,.699),(.28,.801,1.316,.694),(.975,.795,.833,.81)])
body('accent',[(-.86,1.211,1.23,.584),(-.48,1.276,1.343,.618),(.27,1.285,1.339,.622),(.42,1.21,1.239,.58)])
box('16232c',2.253,.349,0,.03,.19,1.03)
for y in [.298,.347,.396]:box('63696a',2.274,y,0,.017,.013,.92)
box(iron,-2.254,.346,0,.028,.154,1.41)
box('eadcc1',-2.27,.52,0,.018,.125,.46)
for s in [-1,1]:
    box('eb3936',-2.26,.68,s*.51,.025,.061,.54)
    box('edffff',2.218,.515,s*.63,.103,.036,.33)
    box('151d24',0,.193,s*.905,1.86,.096,.046)
    box('c5bdb2',-.533,.776,s*.922,.178,.029,.02)
    box('accent',.59,.94,s*.83,.163,.079,.273)
    box('142932',.505,.94,s*.889,.013,.061,.139)
    box(iron,-.49,1.059,s*.699,.051,.404,.044)
    for x in [-1.449,1.42]:
        def wheel(c,rows,n=20):
            rings(c,[[(x+r*cos(i*2*pi/n),.345+r*sin(i*2*pi/n),s*z) for i in range(n)] for z,r in rows])
        wheel('17191b',[(.78,.306),(.83,.345),(.974,.345),(.997,.316)])
        wheel('989ea1',[(.998,.254),(1.006,.251)])
        wheel('303339',[(1.007,.221),(1.01,.221)])
        wheel(brass,[(1.011,.061),(1.026,.046)],10)
        for j in range(8):
            a=j*pi/4
            rings('d7dad7',[[(x+r*cos(a+da),.345+r*sin(a+da),s*z) for r,da in
                [(.048,-.23),(.237,.07),(.237,.195),(.048,.23)]] for z in [1.011,1.02]])
save('coupe')
