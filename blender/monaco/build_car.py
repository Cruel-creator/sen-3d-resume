# CG 27 single-seater, built for realism in Blender, after current (2024-era) F1 proportions:
# 2.0 m wide, ~5.6 m long, 3.6 m wheelbase, 18-inch wheels (0.72 m tyres), push-rod front and rear,
# downwash sidepods, flat-topped nose, spoon front wing, halo. Gloss black over carbon, silver nose,
# teal pinstripes. No real team, sponsor or series marks: only the "CG 27" identity.
#
# Usage (headless):
#   blender -b --python build_car.py -- [samples] [scale%] [render: 0/1]
# Writes out/car.blend, out/car_*.png (when render=1) and web/public/models/cg27.glb.
#
# Geometry is authored in three.js space (x right, y up, z forward, metres, ground at y=0) and mapped to
# Blender (x, -z, y), so the glTF export (+Y up) lands back in three.js space unchanged.
import bpy, bmesh, math, os, sys
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SAMPLES = int(argv[0]) if len(argv) > 0 else 128
SCALE = int(argv[1]) if len(argv) > 1 else 100
RENDER = int(argv[2]) if len(argv) > 2 else 1

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out')
WEB = os.path.normpath(os.path.join(HERE, '..', '..', 'web', 'public', 'models'))
os.makedirs(OUT, exist_ok=True)
os.makedirs(WEB, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
SCN = bpy.context.scene
CAR = bpy.data.collections.new('Car')
STUDIO = bpy.data.collections.new('Studio')
SCN.collection.children.link(CAR)
SCN.collection.children.link(STUDIO)


def V(x, y, z):
    return (x, -z, y)


# --------------------------------------------------------------------------- materials
def principled(name, color, rough=0.5, metal=0.0, coat=0.0, coat_rough=0.05, emit=None, emit_strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = coat_rough
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = emit_strength
    m.diffuse_color = (*color, 1)
    return m


def carbon_material():
    """Twill weave read through a fine checker under a clear coat."""
    m = principled('carbon', (0.012, 0.012, 0.014), rough=0.32, coat=0.9, coat_rough=0.04)
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    ch = nt.nodes.new('ShaderNodeTexChecker')
    ch.inputs['Scale'].default_value = 900.0
    ch.inputs['Color1'].default_value = (0.022, 0.022, 0.025, 1)
    ch.inputs['Color2'].default_value = (0.006, 0.006, 0.007, 1)
    nt.links.new(tc.outputs['Object'], ch.inputs['Vector'])
    nt.links.new(ch.outputs['Color'], b.inputs['Base Color'])
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.08
    nt.links.new(ch.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    return m


def rubber_material():
    m = principled('tyre', (0.018, 0.018, 0.02), rough=0.82)
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = 140.0
    r = nt.nodes.new('ShaderNodeMapRange')
    r.inputs['To Min'].default_value = 0.7
    r.inputs['To Max'].default_value = 0.92
    nt.links.new(n.outputs['Fac'], r.inputs['Value'])
    nt.links.new(r.outputs['Result'], b.inputs['Roughness'])
    return m


M = {
    'paint': principled('paint_black', (0.008, 0.008, 0.009), rough=0.3, coat=1.0, coat_rough=0.03),
    'silver': principled('silver', (0.62, 0.64, 0.67), rough=0.24, metal=1.0, coat=1.0, coat_rough=0.03),
    'teal': principled('teal', (0.0, 0.42, 0.36), rough=0.3, coat=1.0, coat_rough=0.03),
    'carbon': carbon_material(),
    'matte': principled('matte_black', (0.01, 0.01, 0.011), rough=0.75),
    'tyre': rubber_material(),
    'rim': principled('rim', (0.04, 0.042, 0.045), rough=0.35, metal=1.0),
    'lip': principled('rim_lip', (0.35, 0.36, 0.38), rough=0.25, metal=1.0),
    'band': principled('compound_band', (0.85, 0.55, 0.02), rough=0.5),
    'white': principled('decal_white', (0.86, 0.86, 0.85), rough=0.35, coat=1.0, coat_rough=0.03),
    'light': principled('rain_light', (0.6, 0.0, 0.0), rough=0.3, emit=(1, 0.05, 0.03), emit_strength=8.0),
    'helmet': principled('helmet', (0.8, 0.82, 0.84), rough=0.2, coat=1.0, coat_rough=0.02),
    'visor': principled('visor', (0.01, 0.01, 0.012), rough=0.05, metal=0.6),
}


# --------------------------------------------------------------------------- mesh helpers
def link(ob, col=CAR):
    col.objects.link(ob)
    return ob


def mesh_obj(name, verts, faces, mat, smooth=True, sub=0, bevel=0.0, parent=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([V(*v) for v in verts], [], faces)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = smooth
    ob = link(bpy.data.objects.new(name, me))
    ob.data.materials.append(mat)
    if bevel:
        bv = ob.modifiers.new('bevel', 'BEVEL')
        bv.width = bevel
        bv.segments = 2
        bv.limit_method = 'ANGLE'
    if sub:
        s = ob.modifiers.new('sub', 'SUBSURF')
        s.levels = 1
        s.render_levels = sub
    elif smooth:
        ob.modifiers.new('wnormals', 'WEIGHTED_NORMAL').keep_sharp = True
    if parent:
        ob.parent = parent
    return ob


def catmull(p0, p1, p2, p3, t):
    t2, t3 = t * t, t * t * t
    return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)


def full_sec(s):
    s = list(s)
    defaults = [None, None, None, None, 0.0, 3.0]
    while len(s) < 6:
        s.append(defaults[len(s)])
    return s


def densify(secs, sub=4):
    """Catmull-Rom through each section parameter so the loft flows instead of faceting."""
    full = [full_sec(s) for s in secs]
    out = []
    n = len(full)
    for i in range(n - 1):
        p0, p1, p2, p3 = full[max(i - 1, 0)], full[i], full[i + 1], full[min(i + 2, n - 1)]
        for k in range(sub):
            t = k / sub
            out.append([catmull(p0[j], p1[j], p2[j], p3[j], t) for j in range(6)])
    out.append(full[-1])
    return out


def loft(name, secs, mat, seg=48, sub=4, subsurf=2, parent=None):
    """Superellipse sections [z, half-width, bottom y, top y, centre x, squareness]."""
    rings = densify(secs, sub)
    verts, faces = [], []
    for z, w, y0, y1, x, n in rings:
        cy, h = (y0 + y1) / 2, (y1 - y0) / 2
        for k in range(seg):
            a = k / seg * math.tau
            c, s = math.cos(a), math.sin(a)
            verts.append((x + w * math.copysign(abs(c) ** (2 / n), c), cy + h * math.copysign(abs(s) ** (2 / n), s), z))
    R = len(rings)
    for i in range(R - 1):
        for k in range(seg):
            a, b = i * seg + k, i * seg + (k + 1) % seg
            faces.append((a, b, b + seg, a + seg))
    faces.append(tuple(range(seg))[::-1])
    faces.append(tuple((R - 1) * seg + k for k in range(seg)))
    return mesh_obj(name, verts, faces, mat, sub=subsurf, parent=parent)


def bez(p0, p1, p2, p3, t):
    u = 1 - t
    return tuple(u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * d for a, b, c, d in zip(p0, p1, p2, p3))


def airfoil(c, t, n=14):
    """Closed cambered section in (chord u, thickness v), LE at u=0."""
    top = [bez((0, 0), (c * 0.15, t * 1.1), (c * 0.55, t * 0.9), (c, t * 0.15), i / n) for i in range(n + 1)]
    bot = [bez((c, 0), (c * 0.6, t * 0.25), (c * 0.2, -t * 0.25), (0, 0), i / n) for i in range(1, n)]
    return top + [(c, 0.0)] + bot


def wing(name, c, t, span, mat, pos, aoa=0.0, rise=0.0, sweep=0.0, steps=40, parent=None):
    prof = airfoil(c, t)
    P = len(prof)
    verts, faces = [], []
    half = span / 2
    ca, sa = math.cos(aoa), math.sin(aoa)
    for i in range(steps + 1):
        x = -half + span * i / steps
        u = max(0.0, (abs(x) / half - 0.28) / 0.72)
        for (pu, pv) in prof:
            y, z = pv, -pu  # chord runs rearward (-z)
            y, z = y * ca - z * sa, y * sa + z * ca  # rotate about x (trailing edge up for aoa > 0)
            verts.append((x + pos[0], y + pos[1] + rise * u ** 2.2, z + pos[2] + sweep * u ** 2))
    for i in range(steps):
        for k in range(P):
            a, b = i * P + k, i * P + (k + 1) % P
            faces.append((a, b, b + P, a + P))
    faces.append(tuple(range(P)))
    faces.append(tuple(steps * P + k for k in range(P))[::-1])
    return mesh_obj(name, verts, faces, mat, bevel=0.002, parent=parent)


def plate(name, outline, thick, mat, x=0.0, parent=None):
    """Flat panel from a (z, y) outline, `thick` across x, centred on x."""
    n = len(outline)
    verts = [(x - thick / 2, y, z) for z, y in outline] + [(x + thick / 2, y, z) for z, y in outline]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    faces += [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)]
    return mesh_obj(name, verts, faces, mat, smooth=False, bevel=0.004, parent=parent)


def curve_mesh(ob, name, mat, smooth=True):
    """Bake a curve/text object to a plain mesh (exports cleanly, takes modifiers)."""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bpy.data.objects.remove(ob)
    for p in me.polygons:
        p.use_smooth = smooth
    o = link(bpy.data.objects.new(name, me))
    o.data.materials.clear()
    o.data.materials.append(mat)
    return o


def tube(name, pts, r, mat, res=4):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = res
    cu.use_fill_caps = True
    sp = cu.splines.new('BEZIER')
    sp.bezier_points.add(len(pts) - 1)
    for bp, p in zip(sp.bezier_points, pts):
        bp.co = V(*p)
        bp.handle_left_type = bp.handle_right_type = 'AUTO'
    return curve_mesh(link(bpy.data.objects.new(name, cu)), name, mat)


def rod(name, a, b, r, mat, aero=False):
    """Suspension member; aero=True gives a flattened, blade-like section lying in the airflow."""
    A, B = Vector(V(*a)), Vector(V(*b))
    d = B - A
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=12, radius1=r, radius2=r, depth=d.length)
    if aero:
        bmesh.ops.scale(bm, vec=(2.4, 0.55, 1), verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    ob = link(bpy.data.objects.new(name, me))
    ob.data.materials.append(mat)
    ob.location = (A + B) / 2
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    if aero:
        side = d.normalized().cross(Vector((0, 0, 1)))
        if side.length > 1e-4:
            q = (q @ Vector((1, 0, 0))).rotation_difference(side.normalized()) @ q
    ob.rotation_mode = 'QUATERNION'
    ob.rotation_quaternion = q
    return ob


def text(name, body, size, mat, loc, rot, depth=0.0015):
    """Blender text lies in its XY plane facing +Z; rot is a Blender XYZ euler."""
    cu = bpy.data.curves.new(name, 'FONT')
    cu.body = body
    cu.size = size
    cu.extrude = depth
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    o = curve_mesh(link(bpy.data.objects.new(name, cu)), name, mat, smooth=False)
    o.location = V(*loc)
    o.rotation_euler = rot
    return o


def lathe(name, prof, mat, seg=72, sub=0, parent=None):
    """Revolve (radius, axial) profile about the x axis."""
    verts, faces = [], []
    P = len(prof)
    for k in range(seg):
        a = k / seg * math.tau
        for r, ax in prof:
            verts.append((ax, r * math.cos(a), r * math.sin(a)))
    for k in range(seg):
        for i in range(P - 1):
            a, b = k * P + i, ((k + 1) % seg) * P + i
            faces.append((a, a + 1, b + 1, b))
    return mesh_obj(name, verts, faces, mat, sub=sub, parent=parent)


def disc(name, r, x, mat, seg=48, dish=0.0, parent=None):
    verts = [(x, 0, 0)] + [(x - dish, r * math.cos(k / seg * math.tau), r * math.sin(k / seg * math.tau)) for k in range(seg)]
    faces = [(0, 1 + k, 1 + (k + 1) % seg) for k in range(seg)]
    return mesh_obj(name, verts, faces, mat, parent=parent)


# --------------------------------------------------------------------------- body
NOSE = [  # z, half-width, top: long, broad, flat-topped nose running down to the front wing
    (3.0, 0.11, 0.25),
    (2.6, 0.13, 0.32),
    (2.1, 0.155, 0.42),
    (1.5, 0.2, 0.53),
    (1.0, 0.28, 0.63),
]
TUB = [(z, w, 0.15 if k < 2 else 0.17, top, 0.0, 5 - k * 0.4) for k, (z, w, top) in enumerate(NOSE)] + [
    (0.5, 0.37, 0.06, 0.68, 0, 3),
    (0.0, 0.41, 0.06, 0.70, 0, 3),
    (-0.35, 0.40, 0.06, 0.90, 0, 3),
    (-0.7, 0.30, 0.08, 1.03, 0, 2.6),  # roll hoop and airbox
    (-1.15, 0.26, 0.10, 0.88, 0, 3),
    (-1.8, 0.17, 0.13, 0.62, 0, 3),
    (-2.35, 0.10, 0.17, 0.42, 0, 3),
]
loft('tub', TUB, M['paint'])
loft('nose_panel', [(z, w * 0.74, top - 0.03, top + 0.007, 0, 6) for z, w, top in NOSE] + [(0.7, 0.3, 0.63, 0.665, 0, 6)], M['silver'])


def pod_secs(s):
    return [
        (0.74, 0.13, 0.22, 0.50, s * 0.55, 4),
        (0.62, 0.16, 0.18, 0.53, s * 0.56, 4),
        (0.3, 0.2, 0.14, 0.54, s * 0.56, 4),
        (-0.4, 0.2, 0.12, 0.46, s * 0.53, 3.5),
        (-1.1, 0.13, 0.1, 0.3, s * 0.42, 3),
        (-1.7, 0.06, 0.12, 0.2, s * 0.28, 2.5),
    ]


for s, side in ((-1, 'L'), (1, 'R')):
    loft('sidepod_' + side, pod_secs(s), M['paint'])
    # letterbox inlet: a dark mouth in the pod face over a protruding lower lip
    loft('inlet_' + side, [(0.765, 0.06, 0.26, 0.5, s * 0.55, 5), (0.7, 0.07, 0.25, 0.51, s * 0.55, 5)], M['matte'], seg=32, sub=1, subsurf=1)
    loft('inlet_lip_' + side, [(0.84, 0.1, 0.2, 0.23, s * 0.55, 3), (0.62, 0.15, 0.17, 0.22, s * 0.56, 3)], M['carbon'], seg=32, sub=2, subsurf=1)
    tube('pod_stripe_' + side, [(x + s * w * 0.55, top - 0.004, z) for z, w, _, top, x, _ in pod_secs(s)], 0.009, M['teal'])
    tube('nose_stripe_' + side, [(s * w * 0.8, top - 0.01, z) for z, w, top in NOSE] + [(s * 0.36, 0.66, 0.6), (s * 0.5, 0.56, 0.3)], 0.008, M['teal'])

# floor: flat tray with a curled edge wing and fences under the pod leading edge
FLOOR = [(0.3, 1.4), (0.62, 0.9), (0.76, 0.5), (0.76, -1.15), (0.55, -1.75), (0.5, -2.0), (-0.5, -2.0), (-0.55, -1.75), (-0.76, -1.15), (-0.76, 0.5), (-0.62, 0.9), (-0.3, 1.4)]
n = len(FLOOR)
mesh_obj('floor', [(x, 0.045, z) for x, z in FLOOR] + [(x, 0.075, z) for x, z in FLOOR],
         [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)],
         M['carbon'], smooth=False, bevel=0.006)
for s in (-1, 1):
    tube('floor_edge_' + ('L' if s < 0 else 'R'), [(s * 0.78, 0.09, 0.45), (s * 0.8, 0.11, -0.2), (s * 0.79, 0.1, -0.9), (s * 0.74, 0.08, -1.3)], 0.018, M['carbon'], res=2)
    for k, z in enumerate((1.05, 0.98, 0.91, 0.84)):
        plate(f'fence_{s}_{k}', [(z + 0.18, 0.075), (z + 0.12, 0.2 - k * 0.012), (z - 0.2, 0.17 - k * 0.012), (z - 0.25, 0.075)], 0.006, M['carbon'], x=s * (0.32 + k * 0.035))
mesh_obj('diffuser', [(-0.52, 0.075, -1.9), (0.52, 0.075, -1.9), (0.55, 0.36, -2.45), (-0.55, 0.36, -2.45)], [(0, 1, 2, 3)], M['carbon'], smooth=False)
for x in (-0.45, -0.25, 0.25, 0.45):
    plate(f'strake_{x}', [(-1.9, 0.075), (-2.45, 0.36), (-2.45, 0.075)], 0.006, M['carbon'], x=x)

# cockpit opening, headrest, airbox mouth, onboard-camera T, mirrors
loft('cockpit', [(0.62, 0.15, 0.62, 0.706, 0, 4), (0.4, 0.26, 0.63, 0.712, 0, 4), (-0.1, 0.27, 0.63, 0.712, 0, 4), (-0.28, 0.2, 0.66, 0.72, 0, 4)], M['matte'], seg=40)
for s in (-1, 1):
    loft(f'headrest_{s}', [(0.05, 0.05, 0.62, 0.74, s * 0.23, 4), (-0.3, 0.06, 0.62, 0.79, s * 0.21, 4)], M['matte'], seg=24, sub=2)
loft('airbox_mouth', [(-0.4, 0.14, 0.79, 1.0, 0, 2.2), (-0.46, 0.13, 0.8, 0.99, 0, 2.2)], M['matte'], seg=32, sub=1)
rod('tcam_post', (0, 1.0, -0.66), (0, 1.12, -0.66), 0.014, M['paint'])
loft('tcam', [(-0.62, 0.11, 1.115, 1.145, 0, 6), (-0.7, 0.11, 1.115, 1.145, 0, 6)], M['paint'], seg=24, sub=1)
for s in (-1, 1):
    loft(f'mirror_{s}', [(0.58, 0.075, 0.73, 0.79, s * 0.5, 3), (0.52, 0.08, 0.725, 0.795, s * 0.5, 3)], M['paint'], seg=24, sub=1)
    rod(f'mirror_arm_{s}', (s * 0.37, 0.66, 0.6), (s * 0.5, 0.74, 0.55), 0.01, M['paint'], aero=True)

# halo with front pillar
tube('halo', [(-0.36, 0.69, -0.32), (-0.345, 0.88, -0.08), (-0.25, 0.95, 0.24), (0, 0.975, 0.45), (0.25, 0.95, 0.24), (0.345, 0.88, -0.08), (0.36, 0.69, -0.32)], 0.032, M['paint'])
tube('halo_pillar', [(0, 0.66, 0.92), (0, 0.84, 0.66), (0, 0.97, 0.46)], 0.03, M['paint'])
tube('halo_stripe', [(-0.3, 0.925, 0.0), (-0.2, 0.968, 0.29), (0, 1.0, 0.45), (0.2, 0.968, 0.29), (0.3, 0.925, 0.0)], 0.006, M['teal'])

plate('fin', [(-0.75, 1.02), (-2.25, 0.86), (-2.3, 0.62), (-1.0, 0.8)], 0.012, M['paint'])
rod('rain_light', (0, 0.3, -2.37), (0, 0.3, -2.33), 0.04, M['light'])

# front wing: four elements stepping up and back, spooning up to the endplates
FW = [  # chord, thickness, span, rise, sweep, y, z, aoa
    (0.34, 0.03, 1.98, 0.06, 0.06, 0.05, 3.08, 0.04),
    (0.2, 0.02, 1.96, 0.1, 0.03, 0.085, 2.79, 0.25),
    (0.16, 0.016, 1.94, 0.14, 0.0, 0.15, 2.63, 0.4),
    (0.13, 0.014, 1.92, 0.17, -0.03, 0.225, 2.51, 0.55),
]
for k, (c, t, sp, rise, sw, y, z, aoa) in enumerate(FW):
    wing(f'fw_{k}', c, t, sp, M['paint'] if k == 3 else M['carbon'], (0, y, z), aoa, rise, sw)
for s in (-1, 1):
    plate(f'fw_endplate_{s}', [(3.1, 0.03), (3.08, 0.36), (2.92, 0.46), (2.5, 0.42), (2.44, 0.2), (2.5, 0.03)], 0.018, M['carbon'], x=s * 0.99)
    tube(f'fw_endplate_stripe_{s}', [(s * 1.0, 0.32, 3.08), (s * 1.0, 0.43, 2.92), (s * 1.0, 0.41, 2.6)], 0.006, M['teal'])
    rod(f'fw_pylon_{s}', (s * 0.1, 0.17, 2.85), (s * 0.1, 0.06, 2.95), 0.012, M['carbon'], aero=True)

# rear wing: mainplane + flap, beam wing, squared-top endplates, swan-neck pylons
wing('rw_main', 0.3, 0.05, 1.0, M['paint'], (0, 0.86, -2.55), 0.12, steps=20)
wing('rw_flap', 0.22, 0.035, 1.0, M['paint'], (0, 0.95, -2.8), 0.6, steps=20)
wing('beam_wing', 0.16, 0.025, 0.7, M['carbon'], (0, 0.4, -2.45), 0.2, steps=16)
for s in (-1, 1):
    plate(f'rw_endplate_{s}', [(-2.3, 0.32), (-2.28, 0.92), (-2.42, 1.08), (-3.0, 1.08), (-3.0, 0.64), (-2.7, 0.34)], 0.02, M['carbon'], x=s * 0.51)
    rod(f'rw_pylon_{s}', (s * 0.07, 0.84, -2.7), (s * 0.05, 0.44, -2.25), 0.018, M['carbon'], aero=True)
    tube(f'rw_stripe_{s}', [(s * 0.522, 0.36, -2.31), (s * 0.522, 0.94, -2.29), (s * 0.522, 1.07, -2.43)], 0.006, M['teal'])

# identity: number on the nose and fin, CG 27 on the endplates, flap and tail
text('num_nose', '27', 0.16, M['white'], (0, 0.512, 1.6), (-0.2, 0, math.pi))
for s in (-1, 1):
    text(f'num_fin_{s}', '27', 0.17, M['white'], (s * 0.0075, 0.85, -1.55), (math.pi / 2, 0, s * math.pi / 2))
    text(f'cg_endplate_{s}', 'CG 27', 0.075, M['white'], (s * 0.5215, 0.9, -2.62), (math.pi / 2, 0, s * math.pi / 2))
text('cg_flap', 'CG 27', 0.13, M['white'], (0, 1.07, -2.88), (0.62, 0, math.pi))
text('cg_tail', 'CG 27', 0.14, M['white'], (0, 0.96, -3.012), (math.pi / 2, 0, math.pi))

# --------------------------------------------------------------------------- suspension + wheels
FRONT_Z, REAR_Z, R = 1.8, -1.8, 0.36
CORNERS = [('FL', -0.8, FRONT_Z, True), ('FR', 0.8, FRONT_Z, True), ('RL', -0.78, REAR_Z, False), ('RR', 0.78, REAR_Z, False)]
for tag, x, z, front in CORNERS:
    s = math.copysign(1, x)
    cx = s * (0.2 if front else 0.16)
    hub = x - s * 0.12
    zo = 0.12 if front else -0.12
    for k, (a, b) in enumerate([
        ((cx, 0.5, z + 0.3), (hub, 0.52, z)),
        ((cx, 0.48, z - 0.3), (hub, 0.52, z)),
        ((cx, 0.24, z + 0.35), (hub, 0.2, z)),
        ((cx, 0.22, z - 0.35), (hub, 0.2, z)),
        ((hub, 0.22, z), (cx, 0.58, z - 0.1)),  # push-rod, front and rear
        ((cx, 0.36, z + zo), (hub, 0.36, z + zo)),
    ]):
        rod(f'susp_{tag}_{k}', a, b, 0.016, M['carbon'], aero=True)
    hw = (0.3 if front else 0.4) / 2
    duct = lathe(f'duct_{tag}', [(0.0, 0), (0.2, 0), (0.2, -0.12 * s), (0.0, -0.12 * s)], M['carbon'], seg=32)
    duct.location = V(x - s * hw, R, z)

for tag, x, z, front in CORNERS:
    s = math.copysign(1, x)
    hw = (0.3 if front else 0.4) / 2
    root = link(bpy.data.objects.new('wheel_' + tag, None))
    root.empty_display_size = 0.3
    root.location = V(x, R, z)
    prof = [  # (radius, axial): sidewall bulge, rounded shoulders, flat tread
        (0.229, -hw * 0.9), (0.245, -hw * 0.99), (0.29, -hw * 1.03), (R - 0.045, -hw * 1.0), (R - 0.012, -hw * 0.9), (R, -hw * 0.72),
        (R, hw * 0.72), (R - 0.012, hw * 0.9), (R - 0.045, hw * 1.0), (0.29, hw * 1.03), (0.245, hw * 0.99), (0.229, hw * 0.9),
    ]
    lathe(f'tyre_{tag}', prof, M['tyre'], seg=96, sub=2, parent=root)
    lathe(f'rim_{tag}', [(0.23, -hw * 0.9), (0.23, hw * 0.9)], M['rim'], seg=64, parent=root)
    lathe(f'lip_{tag}', [(0.215, s * hw * 0.92), (0.232, s * hw * 0.92), (0.232, s * hw * 0.86), (0.215, s * hw * 0.86)], M['lip'], seg=64, parent=root)
    disc(f'cover_{tag}', 0.216, s * hw * 0.9, M['rim'], dish=s * 0.012, parent=root)
    disc(f'hub_{tag}', 0.038, s * (hw * 0.9 + 0.004), M['teal'], seg=24, parent=root)
    lathe(f'band_{tag}', [(0.262, s * hw * 1.035), (0.288, s * hw * 1.03)], M['band'], seg=96, parent=root)
    # one radial mark so the spin reads at speed
    plate(f'spoke_{tag}', [(-0.19, -0.008), (0.19, -0.008), (0.19, 0.008), (-0.19, 0.008)], 0.002, M['lip'], x=s * (hw * 0.9 + 0.003), parent=root)

# --------------------------------------------------------------------------- export the web model (car only)
bpy.ops.object.select_all(action='DESELECT')
for o in CAR.all_objects:
    o.select_set(True)
glb = os.path.join(WEB, 'cg27.glb')
bpy.ops.export_scene.gltf(
    filepath=glb, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
    export_texcoords=False, export_normals=True, export_materials='EXPORT', export_cameras=False, export_lights=False,
    # Draco: 2.4 MB of geometry down to ~0.3 MB; the site decodes it with public/draco (see F1Model.tsx)
    export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
    export_draco_position_quantization=14, export_draco_normal_quantization=10,
)
print('GLB', glb, os.path.getsize(glb))


# --------------------------------------------------------------------------- studio (stills only)
def to_studio(ob):
    for c in ob.users_collection:
        c.objects.unlink(ob)
    STUDIO.objects.link(ob)
    return ob


bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=0.135, location=V(0, 0.83, -0.12))
h = to_studio(bpy.context.active_object)
h.scale = (1, 1.15, 1)
h.data.materials.append(M['helmet'])
for p in h.data.polygons:
    p.use_smooth = True
bpy.ops.mesh.primitive_cube_add(size=1, location=V(0, 0.84, -0.01))
v = to_studio(bpy.context.active_object)
v.scale = (0.2, 0.02, 0.05)
v.data.materials.append(M['visor'])

world = bpy.data.worlds.new('studio')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.004, 0.0045, 0.005, 1)
SCN.world = world

bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
fl = to_studio(bpy.context.active_object)
fl.data.materials.append(principled('studio_floor', (0.006, 0.006, 0.007), rough=0.24))


def area(name, loc, rot, size, power, color=(1, 1, 1), sy=None):
    L = bpy.data.lights.new(name, 'AREA')
    L.shape = 'RECTANGLE'
    L.size = size
    L.size_y = sy or size
    L.energy = power
    L.color = color
    o = bpy.data.objects.new(name, L)
    o.location = loc
    o.rotation_euler = rot
    link(o, STUDIO)


area('softbox', (0, 0, 4.2), (0, 0, 0), 7.0, 700, sy=2.6)
area('strip_L', (-4.0, 0, 1.6), (0, math.radians(-70), 0), 7.0, 260, (0.92, 0.97, 1.0), sy=0.5)
area('strip_R', (4.0, 0, 1.6), (0, math.radians(70), 0), 7.0, 260, (0.92, 0.97, 1.0), sy=0.5)
area('rim_back', (0, 6.0, 1.4), (math.radians(-75), 0, 0), 4.0, 380, (0.8, 1.0, 0.96), sy=0.6)
area('rim_front', (0, -6.5, 1.0), (math.radians(80), 0, 0), 4.0, 160, sy=0.6)

target = link(bpy.data.objects.new('target', None), STUDIO)
target.location = (0, 0.1, 0.42)
SHOTS = {
    'front34': ((5.2, -6.6, 1.55), 50),
    'side': ((-11.5, 0.1, 0.62), 45),
    'rear34': ((-4.6, 6.6, 1.9), 50),
    'low_front': ((1.4, -6.8, 0.32), 40),
    'top': ((4.0, -3.6, 5.2), 40),
}
for name, (loc, lens) in SHOTS.items():
    cam = bpy.data.cameras.new('cam_' + name)
    cam.lens = lens
    cam.dof.use_dof = True
    cam.dof.focus_object = target
    cam.dof.aperture_fstop = 5.6
    o = link(bpy.data.objects.new('cam_' + name, cam), STUDIO)
    o.location = loc
    tc = o.constraints.new('TRACK_TO')
    tc.target = target
    tc.track_axis = 'TRACK_NEGATIVE_Z'
    tc.up_axis = 'UP_Y'

SCN.render.engine = 'CYCLES'
SCN.cycles.samples = SAMPLES
SCN.cycles.use_denoising = True
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    SCN.cycles.device = 'GPU'
except Exception as e:
    print('GPU setup failed, CPU render', e)
SCN.view_settings.view_transform = 'AgX'
SCN.view_settings.look = 'AgX - Medium High Contrast'
SCN.view_settings.exposure = -0.4
SCN.render.resolution_x = 1920
SCN.render.resolution_y = 1080
SCN.render.resolution_percentage = SCALE
SCN.render.image_settings.file_format = 'PNG'

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'car.blend'))

if RENDER:
    for name in SHOTS:
        SCN.camera = bpy.data.objects['cam_' + name]
        SCN.render.filepath = os.path.join(OUT, f'car_{name}.png')
        bpy.ops.render.render(write_still=True)
        print('rendered', name, flush=True)
