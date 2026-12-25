"""Model the near-camera trees in Blender: a leaf-cluster atlas (Cycles) and three trees built from it.

Run:  blender -b --factory-startup -P art/trees.py -- <folder for the raw atlas render>
Writes src/monaco/trees.json. art/trees_atlas.py turns the raw render into public/monaco/tex/tree_leaves_512.webp.
Atlas quadrants (u right, v up): oak 0,0 / pine 1,0 / cypress 0,1 / solid bark and inner shade 1,1.
"""
import bpy, json, math, random, sys
from pathlib import Path
from mathutils import Vector, Matrix, noise

root = Path(__file__).resolve().parents[1]
out = Path(sys.argv[sys.argv.index('--') + 1])
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(41)
R = rng.uniform

# ---------------------------------------------------------------- leaf clusters
verts, faces, shade = [], [], []

def blade(p, d, length, width, s, fold=.3):
    """One pointed leaf from p along d, folded on its spine so the light catches one half."""
    side = Vector((-d.y, d.x, R(-.5, .5))).normalized()
    i = len(verts)
    mid = p + d * length * .45
    verts.extend([p, mid + side * width + Vector((0, 0, fold * width)), p + d * length, mid - side * width + Vector((0, 0, fold * width)), mid])
    faces.extend([(i, i + 1, i + 4), (i + 1, i + 2, i + 4), (i + 2, i + 3, i + 4), (i + 3, i, i + 4)])
    shade.extend([s] * 4)

def cluster(cx, cy, count, length, width, spread, stretch=1.0, up=0.0):
    for n in range(count):
        a, r = R(0, math.tau), math.sqrt(rng.random()) * spread
        x, y = math.cos(a) * r, math.sin(a) * r * stretch
        if max(abs(x), abs(y)) > .43: continue
        t = a + R(-.9, .9)
        d = Vector((math.cos(t), math.sin(t) + up, 0)).normalized()
        l = length * R(.7, 1.2)
        tip = Vector((x, y, 0)) + d * l
        if max(abs(tip.x), abs(tip.y)) > .485: continue
        z = n / count * .35
        blade(Vector((cx + x, cy + y, z)), d, l, width * R(.8, 1.2), rng.randrange(6))

cluster(.5, .5, 330, .125, .031, .43)
for k in range(26):                                   # pine: tufts of needles fanned round a twig tip
    a, r = k * 2.39996 + R(-.2, .2), math.sqrt((k + .5) / 26) * .35
    c = Vector((1.5 + math.cos(a) * r, .5 + math.sin(a) * r, k / 26 * .3))
    for n in range(34):
        t = R(0, math.tau)
        d = Vector((math.cos(t), math.sin(t), 0))
        blade(c, d, R(.1, .15), .0062, rng.randrange(6))
cluster(.5, 1.5, 620, .085, .016, .43, 1.0, 1.6)       # cypress: upright scales

mesh = bpy.data.meshes.new('Leaves')
mesh.from_pydata(verts, [], faces)
obj = bpy.data.objects.new('Leaves', mesh)
bpy.context.collection.objects.link(obj)
for v in [.38, .46, .54, .62, .72, .84]:
    mat = bpy.data.materials.new('Leaf')
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (v, v, v, 1)
    bsdf.inputs['Roughness'].default_value = .8
    mesh.materials.append(mat)
for poly, s in zip(mesh.polygons, shade): poly.material_index = s
sc = bpy.context.scene
sc.world = bpy.data.worlds.new('Sky')
sc.world.color = (.9, .9, .9)
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
sc.collection.objects.link(cam)
cam.location = (1, 1, 5)
cam.data.type = 'ORTHO'
cam.data.ortho_scale = 2
sc.camera = cam
sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))
sun.rotation_euler = (-.6, .5, 0)
sun.data.energy = 1.1
sc.collection.objects.link(sun)
sc.render.engine = 'CYCLES'
sc.cycles.samples = 24
sc.cycles.use_denoising = False
sc.view_settings.view_transform = 'Standard'
sc.render.film_transparent = True
sc.render.resolution_x = sc.render.resolution_y = 1024
sc.render.filepath = str(out / 'tree_leaves_raw.png')
bpy.ops.render.render(write_still=True)

# ---------------------------------------------------------------- trees (metres, z up here, y up on export)
QUAD = {'oak': (0, 0), 'pine': (.5, 0), 'cypress': (0, .5), 'solid': (.5, .5)}
lin = lambda h: Vector([((c / 255 + .055) / 1.055) ** 2.4 if c > 10 else c / 255 / 12.92 for c in (int(h[i:i + 2], 16) for i in (1, 3, 5))])

class Tree:
    def __init__(s): s.p, s.n, s.c, s.uv, s.i = [], [], [], [], []
    def vert(s, p, n, c, uv):
        s.p.append(p); s.n.append(n.normalized()); s.c.append(c); s.uv.append(uv)
        return len(s.p) - 1

    def limb(s, pts, radii, colour, sides=6):
        """Tapered, slightly gnarled branch through pts."""
        rings = []
        for k, (p, r) in enumerate(zip(pts, radii)):
            d = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized()
            x = d.orthogonal().normalized(); y = d.cross(x)
            ring = []
            for j in range(sides + 1):
                a = math.tau * j / sides
                n = x * math.cos(a) + y * math.sin(a)
                rr = r * (1 + .16 * math.sin(3 * a + k * 1.7))
                ring.append(s.vert(p + n * rr, n, colour * (.82 + .3 * abs(math.sin(j * 2.1 + k))), (.55 + .4 * j / sides, .55 + .4 * (k % 2))))
            rings.append(ring)
        for a, b in zip(rings, rings[1:]):
            for j in range(sides): s.i += [a[j], a[j + 1], b[j + 1], a[j], b[j + 1], b[j]]

    def clump(s, centre, size, cards, card, kind, colour, crown, reach, upright=False):
        """A leafy mass: a dark lumpy core so no sky shows through the middle, inside a shell of leaf cards."""
        bm_dirs = ico()
        base = []
        for d in bm_dirs[0]:
            q = Vector((d.x * size.x, d.y * size.y, d.z * size.z)) * (.74 + .2 * noise.noise(d * 1.7 + centre))
            base.append(s.vert(centre + q, d, colour * (.3 + .16 * max(d.z, 0)), (.75 + d.x * .2, .75 + d.y * .2)))
        for f in bm_dirs[1]: s.i += [base[k] for k in f]
        u0, v0 = QUAD[kind]
        for n in range(cards):
            z = 1 - 2 * (n + .5) / cards
            a = n * 2.39996 + R(-.25, .25)
            r = math.sqrt(1 - z * z)
            d = Vector((math.cos(a) * r, math.sin(a) * r, z))
            p = centre + Vector((d.x * size.x, d.y * size.y, d.z * size.z)) * R(.8, 1.02)
            face = (d + Vector((R(-.55, .55), R(-.55, .55), R(-.2, .55)))).normalized()
            if upright: face = Vector((face.x, face.y, face.z * .25)).normalized()
            x = Vector((0, 0, 1)).cross(face)
            x = x.normalized() if x.length > .1 else Vector((1, 0, 0))
            y = face.cross(x)
            if not upright:
                t = R(0, math.tau)
                x, y = x * math.cos(t) + y * math.sin(t), y * math.cos(t) - x * math.sin(t)
            w = card * R(.8, 1.2); h = w * (1.45 if upright else 1)
            light = .62 + .38 * max(0, min(1, (p.z - crown.z) / reach + .5)) + R(-.07, .07)
            # lit as part of the whole crown, not as a flat card
            nn = ((p - crown).normalized() * .65 + d * .45 + Vector((0, 0, .25))).normalized()
            q = [s.vert(p + x * w * sx + y * h * sy, nn + (x * sx + y * sy) * .35, colour * light, (u0 + .25 + sx * .245, v0 + .25 + sy * .245)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            s.i += [q[0], q[1], q[2], q[0], q[2], q[3]]

    def data(s):
        flat = lambda vs, k: [round(q, k) for v in vs for q in (v.x, v.z, -v.y)]
        return {'p': flat(s.p, 3), 'n': flat(s.n, 2), 'c': [round(q, 3) for c in s.c for q in c], 'uv': [round(q, 3) for t in s.uv for q in t], 'i': s.i}

def ico():
    t = (1 + 5 ** .5) / 2
    v = [Vector(p).normalized() for p in [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    return v, f

V = Vector
bark, bark2 = lin('#7a6048'), lin('#66533f')

pine = Tree()                                          # umbrella pine: bare leaning stem, flat layered crown
pine.limb([V((0, 0, -.4)), V((.1, .03, 1.6)), V((.02, .12, 3.4)), V((.22, .1, 5.2))], [.36, .25, .21, .17], bark, 7)
crown = V((.2, 0, 5.6))
for k, (a, r, z, sz, cards) in enumerate([(.4, 1.95, 6.25, 1.35, 21), (1.7, 1.85, 6.0, 1.3, 20), (2.95, 2.0, 6.35, 1.3, 20), (4.2, 1.9, 5.95, 1.35, 21), (5.4, 2.05, 6.15, 1.25, 20), (0, .15, 6.95, 1.6, 25)]):
    c = V((.2 + math.cos(a) * r, math.sin(a) * r, z))
    pine.clump(c, V((sz, sz, sz * .52)), cards, .78, 'pine', lin(['#6d9048', '#64873f', '#74964c', '#5f8240', '#6a8d45', '#7c9d52'][k]), crown, 2.2)
    if r > 1: pine.limb([V((.1, .1, 4.2 + .2 * (k % 3))), V((.15 + math.cos(a) * r * .55, math.sin(a) * r * .55, 5.15)), c - V((0, 0, .25))], [.11, .08, .045], bark, 4)

cypress = Tree()                                       # flame-shaped column
cypress.limb([V((0, 0, -.4)), V((0, 0, 1.3))], [.2, .15], bark2, 6)
for z, w, h, cards in [(1.75, .82, 1.0, 17), (3.2, .95, 1.2, 20), (4.9, .86, 1.3, 19), (6.6, .64, 1.3, 15), (8.2, .36, 1.15, 10)]:
    cypress.clump(V((R(-.05, .05), R(-.05, .05), z)), V((w, w, h)), cards, .5, 'cypress', lin('#567a3e'), V((0, 0, 4)), 8, True)

oak = Tree()                                           # holm oak / tall shrub: stems fork low into rounded masses
for a in (.6, 2.6, 4.6): oak.limb([V((0, 0, -.4)), V((math.cos(a) * .35, math.sin(a) * .35, .75)), V((math.cos(a) * .8, math.sin(a) * .8, 1.7))], [.15, .11, .06], bark2, 5)
for x, y, z, sz, cards, h in [(-.55, .1, 2.15, 1.45, 34, '#7b9648'), (1.15, .5, 1.75, 1.15, 24, '#86a152'), (.45, -1.0, 1.6, 1.1, 22, '#6f8b41'), (-.2, .95, 1.55, 1.0, 19, '#7d984b')]:
    oak.clump(V((x, y, z)), V((sz, sz, sz * .82)), cards, .62, 'oak', lin(h), V((0, 0, 1.6)), 3)

data = {'pine': pine.data(), 'cypress': cypress.data(), 'bush': oak.data()}
for k, d in data.items(): print('TRIANGLES', k, len(d['i']) // 3)
(root / 'src/monaco/trees.json').write_text(json.dumps(data, separators=(',', ':')))
