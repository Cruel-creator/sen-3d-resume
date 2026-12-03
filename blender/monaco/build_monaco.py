"""Build the Monaco short-lap scene in Blender from blender/monaco/out/scene.json.

Run:  blender -b --factory-startup --python blender/monaco/build_monaco.py
Saves blender/monaco/out/monaco.blend. Geometry is exactly what the web scene draws (exported by
export_scene.ts); this script adds Cycles materials, a physical sky and sun, sea, instanced props and
camera shots. Map data (c) OpenStreetMap contributors, ODbL.
"""
import base64
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
SCENE_JSON = os.path.join(OUT, "scene.json")

# three.js (x east, y up, z south) -> Blender (x east, y north, z up)
AXIS = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
SUN_DIR_THREE = Vector((-0.55, 0.62, 0.56)).normalized()


def f32(s):
    return np.frombuffer(base64.b64decode(s), dtype=np.float32)


def u32(s):
    return np.frombuffer(base64.b64decode(s), dtype=np.uint32)


def to_blender(pos):
    p = pos.reshape(-1, 3)
    return np.stack([p[:, 0], -p[:, 2], p[:, 1]], axis=1)


def srgb(hexstr):
    h = hexstr.lstrip("#")
    c = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return (*lin, 1.0)


# ------------------------------------------------------------------ meshes
def make_mesh(name, data, merge=True):
    verts = to_blender(f32(data["pos"]))
    n = len(verts)
    tris = u32(data["idx"]).reshape(-1, 3) if "idx" in data else np.arange(n, dtype=np.uint32).reshape(-1, 3)
    me = bpy.data.meshes.new(name)
    me.vertices.add(n)
    me.vertices.foreach_set("co", verts.astype(np.float32).ravel())
    t = len(tris)
    me.loops.add(t * 3)
    me.loops.foreach_set("vertex_index", tris.astype(np.int32).ravel())
    me.polygons.add(t)
    me.polygons.foreach_set("loop_start", np.arange(0, t * 3, 3, dtype=np.int32))
    me.polygons.foreach_set("loop_total", np.full(t, 3, dtype=np.int32))
    loop_vert = tris.ravel()
    if "uv" in data:
        uv = f32(data["uv"]).reshape(-1, 2)[loop_vert]
        layer = me.uv_layers.new(name="UVMap")
        layer.data.foreach_set("uv", uv.astype(np.float32).ravel())
    if "col" in data:
        col = f32(data["col"]).reshape(-1, 3)[loop_vert]
        rgba = np.concatenate([col, np.ones((len(col), 1), np.float32)], axis=1)
        attr = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
        attr.data.foreach_set("color", rgba.astype(np.float32).ravel())
    me.validate(clean_customdata=False)
    me.update()
    if merge:
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.002)
        bm.to_mesh(me)
        bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def set_smooth(ob, on):
    me = ob.data
    me.polygons.foreach_set("use_smooth", [on] * len(me.polygons))
    me.update()


# ------------------------------------------------------------------ material helpers
class M:
    """Tiny node-graph helper."""

    def __init__(self, name):
        self.mat = bpy.data.materials.new(name)
        self.mat.use_nodes = True
        self.nt = self.mat.node_tree
        self.nt.nodes.clear()
        self.out = self.node("ShaderNodeOutputMaterial", loc=(900, 0))
        self.bsdf = self.node("ShaderNodeBsdfPrincipled", loc=(600, 0))
        self.link(self.bsdf.outputs["BSDF"], self.out.inputs["Surface"])

    def node(self, kind, loc=(0, 0), **props):
        n = self.nt.nodes.new(kind)
        n.location = loc
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def link(self, a, b):
        self.nt.links.new(a, b)

    def val(self, v):
        n = self.node("ShaderNodeValue")
        n.outputs[0].default_value = v
        return n.outputs[0]

    def math(self, op, a, b=None, clamp=False):
        n = self.node("ShaderNodeMath", operation=op, use_clamp=clamp)
        for i, x in enumerate((a, b)):
            if x is None:
                continue
            if isinstance(x, (int, float)):
                n.inputs[i].default_value = x
            else:
                self.link(x, n.inputs[i])
        return n.outputs[0]

    def band(self, x, lo, hi):
        """1 where lo < x < hi."""
        return self.math("MULTIPLY", self.math("GREATER_THAN", x, lo), self.math("LESS_THAN", x, hi))

    def mix(self, fac, a, b):
        n = self.node("ShaderNodeMix", data_type="RGBA")
        n.blend_type = "MIX"
        for sock, v in ((n.inputs[0], fac), (n.inputs[6], a), (n.inputs[7], b)):
            if isinstance(v, (int, float)):
                sock.default_value = v
            elif isinstance(v, tuple):
                sock.default_value = v
            else:
                self.link(v, sock)
        return n.outputs[2]

    def mixf(self, fac, a, b):
        n = self.node("ShaderNodeMix", data_type="FLOAT")
        for sock, v in ((n.inputs[0], fac), (n.inputs[2], a), (n.inputs[3], b)):
            if isinstance(v, (int, float)):
                sock.default_value = v
            else:
                self.link(v, sock)
        return n.outputs[0]

    def uv(self):
        tc = self.node("ShaderNodeUVMap")
        tc.uv_map = "UVMap"
        sep = self.node("ShaderNodeSeparateXYZ")
        self.link(tc.outputs["UV"], sep.inputs[0])
        return sep.outputs[0], sep.outputs[1]

    def vcol(self):
        n = self.node("ShaderNodeVertexColor")
        n.layer_name = "Col"
        return n.outputs["Color"]

    def noise(self, scale, detail=6.0, space="Object"):
        tc = self.node("ShaderNodeTexCoord")
        n = self.node("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail
        self.link(tc.outputs[space], n.inputs["Vector"])
        return n.outputs["Fac"]

    def white(self, a, b):
        """Per-cell random 0..1 from two cell ids."""
        comb = self.node("ShaderNodeCombineXYZ")
        self.link(a, comb.inputs[0])
        self.link(b, comb.inputs[1])
        w = self.node("ShaderNodeTexWhiteNoise", noise_dimensions="3D")
        self.link(comb.outputs[0], w.inputs["Vector"])
        return w.outputs["Value"]

    def bump(self, height, strength=0.5, distance=0.1):
        n = self.node("ShaderNodeBump")
        n.inputs["Strength"].default_value = strength
        n.inputs["Distance"].default_value = distance
        self.link(height, n.inputs["Height"])
        self.link(n.outputs["Normal"], self.bsdf.inputs["Normal"])

    def set(self, name, v):
        sock = self.bsdf.inputs[name]
        if isinstance(v, (int, float, tuple)):
            sock.default_value = v
        else:
            self.link(v, sock)
        return self


def simple(name, color, rough=0.8, metal=0.0, vcol=False, noise_amt=0.0):
    m = M(name)
    col = m.vcol() if vcol else color
    if noise_amt:
        col = m.mix(m.math("MULTIPLY", m.noise(0.8), noise_amt), col, (0.1, 0.1, 0.1, 1))
    m.set("Base Color", col).set("Roughness", rough).set("Metallic", metal)
    return m.mat


def facade_classic():
    """Riviera stucco: 4 bays x 4 floors per UV tile, recessed glass, louvred shutters, balconies."""
    m = M("Facade Riviera")
    u, v = m.uv()
    U = m.math("MULTIPLY", u, 4.0)
    V = m.math("MULTIPLY", v, 4.0)
    fu = m.math("FRACT", U)
    fv = m.math("FRACT", V)
    cu = m.math("FLOOR", U)
    cv = m.math("FLOOR", V)
    rnd = m.white(cu, cv)
    rnd2 = m.white(cv, m.math("ADD", cu, 17.0))
    ground = m.math("LESS_THAN", v, 0.25)
    win = m.math("MULTIPLY", m.band(fu, 0.27, 0.73), m.band(fv, 0.19, 0.86))
    shop = m.math("MULTIPLY", m.band(fu, 0.08, 0.92), m.band(fv, 0.04, 0.78))
    win = m.mixf(ground, win, shop)
    sh_side = m.math("ADD", m.band(fu, 0.09, 0.26), m.band(fu, 0.74, 0.91))
    shutters = m.math("MULTIPLY", m.math("MULTIPLY", sh_side, m.band(fv, 0.19, 0.86)), m.math("GREATER_THAN", rnd, 0.35))
    shutters = m.math("MULTIPLY", shutters, m.math("SUBTRACT", 1.0, ground))
    balcony = m.math("MULTIPLY", m.math("MULTIPLY", m.band(fv, 0.13, 0.19), m.band(fu, 0.2, 0.8)), m.math("GREATER_THAN", rnd2, 0.45))
    balcony = m.math("MULTIPLY", balcony, m.math("SUBTRACT", 1.0, ground))
    cornice = m.band(fv, -0.01, 0.025)
    wall = m.vcol()
    grime = m.noise(0.35, 8)
    wall = m.mix(m.math("MULTIPLY", grime, 0.25), wall, (0.45, 0.42, 0.38, 1))
    wall = m.mix(m.math("MULTIPLY", cornice, 0.35), wall, (0.3, 0.28, 0.25, 1))
    glass = m.mix(m.math("MULTIPLY", rnd2, 0.6), (0.012, 0.02, 0.028, 1), (0.05, 0.045, 0.035, 1))
    shutter_col = m.mix(m.math("GREATER_THAN", rnd2, 0.4), srgb("#8b9098"), srgb("#4f6d4d"))
    col = m.mix(win, wall, glass)
    col = m.mix(shutters, col, shutter_col)
    col = m.mix(balcony, col, (0.12, 0.11, 0.1, 1))
    m.set("Base Color", col)
    m.set("Roughness", m.mixf(win, 0.82, 0.06))
    m.set("Specular IOR Level", m.mixf(win, 0.35, 0.9))
    height = m.math("SUBTRACT", m.math("ADD", 1.0, m.math("MULTIPLY", balcony, 0.6)), m.math("MULTIPLY", win, 1.0))
    m.bump(height, 0.65, 0.12)
    return m.mat


def facade_tower():
    """1970s-2000s Monaco tower: full-width glazing behind white balcony slabs and glass rails."""
    m = M("Facade Tower")
    u, v = m.uv()
    fv = m.math("FRACT", m.math("MULTIPLY", v, 4.0))
    fm = m.math("FRACT", m.math("MULTIPLY", u, 16.0))
    cu = m.math("FLOOR", m.math("MULTIPLY", u, 16.0))
    cv = m.math("FLOOR", m.math("MULTIPLY", v, 4.0))
    rnd = m.white(cu, cv)
    slab = m.band(fv, -0.01, 0.16)
    rail = m.band(fv, 0.16, 0.34)
    mull = m.math("LESS_THAN", fm, 0.06)
    blind = m.math("MULTIPLY", m.math("GREATER_THAN", rnd, 0.72), m.band(fv, 0.55, 0.97))
    wall = m.vcol()
    glass = (0.015, 0.025, 0.035, 1)
    col = m.mix(slab, glass, wall)
    col = m.mix(m.math("MULTIPLY", mull, m.math("SUBTRACT", 1.0, slab)), col, (0.55, 0.55, 0.53, 1))
    col = m.mix(m.math("MULTIPLY", blind, m.math("SUBTRACT", 1.0, slab)), col, (0.55, 0.5, 0.42, 1))
    col = m.mix(m.math("MULTIPLY", rail, 0.35), col, (0.35, 0.45, 0.48, 1))
    m.set("Base Color", col)
    m.set("Roughness", m.mixf(slab, 0.04, 0.7))
    m.set("Specular IOR Level", m.mixf(slab, 1.0, 0.4))
    m.bump(m.math("ADD", slab, m.math("MULTIPLY", rail, 0.3)), 0.5, 0.25)
    return m.mat


def asphalt():
    m = M("Asphalt")
    u, v = m.uv()
    n = m.noise(40, 12)
    patch = m.noise(0.15, 4)
    base = m.mix(m.math("MULTIPLY", n, 0.7), srgb("#3a3937"), srgb("#5a5853"))
    base = m.mix(m.math("MULTIPLY", patch, 0.4), base, srgb("#2a2a29"))
    line = m.math("ADD", m.band(u, 0.02, 0.05), m.band(u, 0.95, 0.98))
    racing = m.math("MULTIPLY", m.math("SUBTRACT", 1.0, m.math("ABSOLUTE", m.math("MULTIPLY", m.math("SUBTRACT", u, 0.5), 3.0))), 0.45)
    base = m.mix(m.math("MAXIMUM", racing, 0.0), base, srgb("#1c1c1c"))
    col = m.mix(line, base, srgb("#e8e8e2"))
    m.set("Base Color", col).set("Roughness", m.mixf(line, m.mixf(m.math("MAXIMUM", racing, 0.0), 0.78, 0.6), 0.45))
    m.bump(n, 0.35, 0.01)
    return m.mat


def kerb():
    m = M("Kerb")
    u, v = m.uv()
    stripe = m.math("GREATER_THAN", m.math("FRACT", v), 0.5)
    m.set("Base Color", m.mix(stripe, srgb("#c41e1a"), srgb("#f0efe9"))).set("Roughness", 0.45)
    return m.mat


def fence():
    m = M("Debris Fence")
    u, v = m.uv()
    u = m.math("MULTIPLY", u, 6.0)  # uv unit is 0.5 m; mesh cells ~8 cm
    v = m.math("MULTIPLY", v, 6.0)
    a = m.math("FRACT", m.math("ADD", u, v))
    b = m.math("FRACT", m.math("SUBTRACT", u, v))
    wire = m.math("MAXIMUM", m.math("LESS_THAN", a, 0.09), m.math("LESS_THAN", b, 0.09))
    m.set("Base Color", (0.6, 0.62, 0.65, 1)).set("Metallic", 0.8).set("Roughness", 0.4).set("Alpha", wire)
    return m.mat


def boards():
    m = M("Barrier Boards")
    u, v = m.uv()
    band = m.math("GREATER_THAN", v, 0.84)
    m.set("Base Color", m.mix(band, (0.88, 0.88, 0.86, 1), srgb("#3ccf9a"))).set("Roughness", 0.5)
    return m.mat


def crowd():
    m = M("Crowd")
    tc = m.node("ShaderNodeTexCoord")
    vor = m.node("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = 2.2
    m.link(tc.outputs["Object"], vor.inputs["Vector"])
    hsv = m.node("ShaderNodeHueSaturation")
    hsv.inputs["Saturation"].default_value = 0.45
    hsv.inputs["Value"].default_value = 0.55
    m.link(vor.outputs["Color"], hsv.inputs["Color"])
    seats = srgb("#6d7176")
    col = m.mix(m.math("GREATER_THAN", vor.outputs["Distance"], 0.42), hsv.outputs["Color"], seats)
    m.set("Base Color", col).set("Roughness", 0.85)
    return m.mat


def ramp_pick(m, fac, colors):
    """Constant colour ramp: fac 0..1 picks one of `colors` evenly."""
    r = m.node("ShaderNodeValToRGB")
    cr = r.color_ramp
    cr.interpolation = "CONSTANT"
    while len(cr.elements) < len(colors):
        cr.elements.new(0.5)
    for k, c in enumerate(colors):
        cr.elements[k].position = k / len(colors)
        cr.elements[k].color = c
    m.link(fac, r.inputs["Fac"])
    return r.outputs["Color"]


def cell_random(m, scale):
    """Random 0..1 per ~1/scale metre Voronoi cell in object space (one value per roof/patch)."""
    tc = m.node("ShaderNodeTexCoord")
    vor = m.node("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = scale
    m.link(tc.outputs["Object"], vor.inputs["Vector"])
    sep = m.node("ShaderNodeSeparateColor")
    m.link(vor.outputs["Color"], sep.inputs["Color"])
    return sep.outputs[0]


def roofs():
    """Monaco roofscape: terracotta tiles, grey gravel decks, dark membranes, the odd pale terrace."""
    m = M("Roofs")
    pick = ramp_pick(m, cell_random(m, 0.045), [srgb("#a8573a"), srgb("#8c8a84"), srgb("#5d5f60"), srgb("#b86a48"), srgb("#c9c2b4"), srgb("#787a76")])
    n = m.noise(1.5, 8)
    col = m.mix(m.math("MULTIPLY", n, 0.35), pick, (0.08, 0.08, 0.08, 1))
    col = m.mix(0.25, col, m.vcol())
    m.set("Base Color", col).set("Roughness", 0.8)
    m.bump(n, 0.3, 0.05)
    return m.mat


def slope(m):
    """1 on steep ground, 0 on flat."""
    geo = m.node("ShaderNodeNewGeometry")
    sep = m.node("ShaderNodeSeparateXYZ")
    m.link(geo.outputs["Normal"], sep.inputs[0])
    return m.math("MULTIPLY", m.math("SUBTRACT", 0.93, sep.outputs[2]), 8.0, clamp=True)


def ground():
    """City ground: weathered paving on the flat, Mediterranean scrub and rock on the slopes."""
    m = M("Ground")
    n = m.noise(0.12, 8)
    fine = m.noise(3.0, 6)
    pave = m.mix(m.math("MULTIPLY", n, 0.5), m.vcol(), srgb("#8f877a"))
    pave = m.mix(m.math("MULTIPLY", fine, 0.25), pave, (0.1, 0.1, 0.1, 1))
    scrub = m.mix(m.noise(0.08, 6), srgb("#3d4a26"), srgb("#5c6436"))
    rock = m.mix(fine, srgb("#7a6d5a"), srgb("#a08f75"))
    hill = m.mix(m.math("GREATER_THAN", m.noise(0.05, 4), 0.66), scrub, rock)
    s = slope(m)
    col = m.mix(s, pave, hill)
    m.set("Base Color", col).set("Roughness", 0.92)
    m.bump(fine, 0.2, 0.05)
    return m.mat


def hills():
    m = M("Hills")
    n = m.noise(0.012, 8)
    pine = m.mix(m.noise(0.02, 6), srgb("#2f3b22"), srgb("#4a5530"))
    s = slope(m)
    rockmask = m.math("MULTIPLY", s, m.math("GREATER_THAN", n, 0.62))
    col = m.mix(0.55, m.vcol(), pine)
    col = m.mix(rockmask, col, srgb("#9a8c76"))
    m.set("Base Color", col).set("Roughness", 1.0)
    return m.mat


def water():
    m = M("Sea")
    tc = m.node("ShaderNodeTexCoord")
    w1 = m.node("ShaderNodeTexNoise")
    w1.inputs["Scale"].default_value = 0.35
    w1.inputs["Detail"].default_value = 12
    m.link(tc.outputs["Object"], w1.inputs["Vector"])
    w2 = m.node("ShaderNodeTexWave")
    w2.inputs["Scale"].default_value = 0.08
    w2.inputs["Distortion"].default_value = 6
    m.link(tc.outputs["Object"], w2.inputs["Vector"])
    h = m.math("ADD", w1.outputs["Fac"], m.math("MULTIPLY", w2.outputs["Fac"], 0.35))
    m.set("Base Color", srgb("#0b3d52")).set("Roughness", 0.03).set("Specular IOR Level", 0.6).set("IOR", 1.333)
    m.bump(h, 0.25, 0.08)
    return m.mat


def emissive(name, color, strength):
    m = M(name)
    em = m.node("ShaderNodeEmission")
    em.inputs["Color"].default_value = color
    em.inputs["Strength"].default_value = strength
    m.link(em.outputs[0], m.out.inputs["Surface"])
    return m.mat


def assign(ob, mat):
    ob.data.materials.clear()
    ob.data.materials.append(mat)


# ------------------------------------------------------------------ world
def setup_world(scene):
    world = bpy.data.worlds.new("Riviera Sky")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    sky = nt.nodes.new("ShaderNodeTexSky")
    for t in ("MULTIPLE_SCATTERING", "SINGLE_SCATTERING", "HOSEK_WILKIE"):
        try:
            sky.sky_type = t
            break
        except TypeError:
            continue
    d = SUN_DIR_THREE
    elev = math.asin(d.y)
    az = math.atan2(d.x, -d.z)  # angle from north toward east, in Blender's xy
    sun_vec = Vector((d.x, -d.z, d.y))
    for attr, val in (("sun_elevation", elev), ("sun_rotation", math.atan2(sun_vec.x, sun_vec.y) * -1 + math.pi / 2), ("altitude", 100.0), ("air_density", 1.0), ("aerosol_density", 1.6)):
        if hasattr(sky, attr):
            try:
                setattr(sky, attr, val)
            except Exception:
                pass
    if hasattr(sky, "sun_disc"):
        sky.sun_disc = False  # the sun lamp provides the disc lighting
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 0.22
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(sky.outputs[0], bg.inputs[0])
    nt.links.new(bg.outputs[0], out.inputs[0])
    # coastal haze in a finite box (a world volume would swallow the sun lamp entirely)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 700))
    box = bpy.context.active_object
    box.name = "Haze"
    box.scale = (9000, 9000, 1500)
    hm = bpy.data.materials.new("Haze")
    hm.use_nodes = True
    hn = hm.node_tree
    hn.nodes.clear()
    haze = hn.nodes.new("ShaderNodeVolumeScatter")
    haze.inputs["Color"].default_value = (0.78, 0.87, 1.0, 1)
    haze.inputs["Density"].default_value = 0.00022
    haze.inputs["Anisotropy"].default_value = 0.55
    hout = hn.nodes.new("ShaderNodeOutputMaterial")
    hn.links.new(haze.outputs[0], hout.inputs["Volume"])
    box.data.materials.append(hm)
    if hasattr(hm.cycles, "homogeneous_volume"):
        hm.cycles.homogeneous_volume = True
    box.visible_shadow = False

    sun = bpy.data.lights.new("Sun", "SUN")
    sun.energy = 4.2
    sun.angle = math.radians(0.6)
    sun.color = (1.0, 0.93, 0.83)
    ob = bpy.data.objects.new("Sun", sun)
    scene.collection.objects.link(ob)
    ob.rotation_euler = sun_vec.to_track_quat("Z", "Y").to_euler()
    print("sun azimuth", math.degrees(az), "elevation", math.degrees(elev))


# ------------------------------------------------------------------ instances
def proto_object(name, data, mat, collection):
    ob = make_mesh(name, data, merge=True)
    assign(ob, mat)
    bpy.context.scene.collection.objects.unlink(ob)
    collection.objects.link(ob)
    return ob


def scatter(name, proto_mesh, mats_b64, collection, materials=None):
    arr = f32(mats_b64).reshape(-1, 16)
    objs = []
    for k, e in enumerate(arr):
        mt = Matrix([[e[0], e[4], e[8], e[12]], [e[1], e[5], e[9], e[13]], [e[2], e[6], e[10], e[14]], [e[3], e[7], e[11], e[15]]])
        ob = bpy.data.objects.new(f"{name}.{k:04d}", proto_mesh if materials is None else materials[k])
        ob.matrix_world = AXIS @ mt @ AXIS.inverted()
        collection.objects.link(ob)
        objs.append(ob)
    return objs


# ------------------------------------------------------------------ main
def main():
    with open(SCENE_JSON, "r", encoding="utf8") as fh:
        data = json.load(fh)
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"

    mats = {
        "terrain": ground(),
        "mountains": hills(),
        "green": simple("Lawn", srgb("#4f7034"), 0.95),
        "pools": simple("Pool", srgb("#2aa7c4"), 0.05),
        "roads": simple("Street", srgb("#484745"), 0.85, noise_amt=0.5),
        "piers": simple("Quay Stone", srgb("#b8ae9a"), 0.85, noise_amt=0.4),
        "walls": facade_classic(),
        "modernWalls": facade_tower(),
        "roofs": roofs(),
        "asphalt": asphalt(),
        "kerbs": kerb(),
        "sfLine": simple("Line Paint", srgb("#f2f2ee"), 0.5),
        "rails": simple("Armco", srgb("#c9ccd1"), 0.32, metal=1.0),
        "boards": boards(),
        "fence": fence(),
        "tunnelWalls": simple("Tunnel Concrete", srgb("#b3a993"), 0.9),
        "tunnelLights": emissive("Tunnel Lights", (1.0, 0.78, 0.5, 1), 14.0),
        "seats": crowd(),
        "standShell": simple("Stand Concrete", srgb("#d6d3cc"), 0.8),
        "canopy": simple("Canopy", srgb("#f4f4f1"), 0.45),
    }
    smooth = {"terrain", "mountains"}
    world_col = bpy.data.collections.new("Monaco")
    scene.collection.children.link(world_col)
    for name, mesh in data["meshes"].items():
        # unmerged: loop k stays three.js vertex k (or index k), so bake_ao.py can map results back
        ob = make_mesh(name, mesh, merge=False)
        assign(ob, mats[name])
        set_smooth(ob, name in smooth)
        scene.collection.objects.unlink(ob)
        world_col.objects.link(ob)
        print(f"  {name}: {len(ob.data.polygons)} faces")

    # sea
    bpy.ops.mesh.primitive_plane_add(size=24000, location=(0, 0, 0))
    sea = bpy.context.active_object
    sea.name = "Sea"
    assign(sea, water())
    for c in sea.users_collection:
        c.objects.unlink(sea)
    world_col.objects.link(sea)

    # props
    props = bpy.data.collections.new("Props")
    scene.collection.children.link(props)
    protos = bpy.data.collections.new("Prototypes")
    scene.collection.children.link(protos)
    protos.hide_render = True
    protos.hide_viewport = True
    palm = proto_object("Palm", data["protos"]["palm"], simple("Palm", None, 0.8, vcol=True), protos)
    yacht = proto_object("Yacht", data["protos"]["yacht"], simple("Yacht", None, 0.25, vcol=True), protos)
    set_smooth(yacht, False)
    scatter("Palm", palm.data, data["instances"]["palms"], props)
    scatter("Yacht", yacht.data, data["instances"]["yachts"], props)
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.05, depth=4.4)
    post = bpy.context.active_object
    post.data.materials.append(mats["rails"])
    for c in post.users_collection:
        c.objects.unlink(post)
    protos.objects.link(post)
    scatter("Post", post.data, data["instances"]["posts"], props)
    tyre_meshes = {}
    for red in (0, 1):
        bpy.ops.mesh.primitive_cube_add(size=1)
        cube = bpy.context.active_object
        cube.scale = (0.8, 2.02, 0.48)  # three (x, y, z)=(0.8,0.48,2.02) -> blender (x, z, y)
        bpy.ops.object.transform_apply(scale=True)
        bpy.ops.object.modifier_add(type="BEVEL")
        cube.modifiers["Bevel"].width = 0.08
        cube.modifiers["Bevel"].segments = 2
        bpy.ops.object.modifier_apply(modifier="Bevel")
        cube.data.materials.append(simple("Tyre Red" if red else "Tyre Blue", srgb("#a9252c" if red else "#284c8c"), 0.55))
        for c in cube.users_collection:
            c.objects.unlink(cube)
        protos.objects.link(cube)
        tyre_meshes[red] = cube.data
    reds = data["instances"]["tyreRed"]
    scatter("Tyre", None, data["instances"]["tyres"], props, materials=[tyre_meshes[r] for r in reds])

    setup_world(scene)
    setup_render(scene)
    setup_cameras(scene, data)
    path = os.path.join(OUT, "monaco.blend")
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)
    print("saved", path)


def setup_render(scene):
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for backend in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = backend
            prefs.get_devices()
            if any(d.type == backend for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == backend
                scene.cycles.device = "GPU"
                print("render device", backend)
                break
        except TypeError:
            continue
    scene.cycles.samples = 160
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080
    scene.render.film_transparent = False
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Medium High Contrast"
    except TypeError:
        pass
    scene.view_settings.exposure = -0.2
    print("view", scene.view_settings.view_transform, scene.view_settings.look)


# ------------------------------------------------------------------ cameras
def track_point(pts, i):
    p = pts[i % len(pts)]
    return Vector((p[0], -p[2], p[1]))


def look_cam(scene, name, loc, target, lens=35):
    cam = bpy.data.cameras.new(name)
    cam.lens = lens
    cam.clip_start = 0.5
    cam.clip_end = 20000
    ob = bpy.data.objects.new(name, cam)
    scene.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (target - loc).to_track_quat("-Z", "Y").to_euler()
    return ob


def setup_cameras(scene, data):
    pts = f32(data["track"]["pts"]).reshape(-1, 3)
    corners = {c["name"]: c["i"] for c in data["track"]["corners"]}
    center = Vector((float(pts[:, 0].mean()), float(-pts[:, 2].mean()), 0))
    cams = []
    # 1. golden-hour aerial over the harbour, from the sea to the south-east
    cams.append(look_cam(scene, "Cam Harbour", center + Vector((520, -620, 260)), center + Vector((-40, 60, 20)), 40))
    # 2. Casino Square at track level
    c = track_point(pts, corners.get("Casino", 396))
    a = track_point(pts, corners.get("Casino", 396) - 40)
    cams.append(look_cam(scene, "Cam Casino", a + Vector((0, 0, 2.2)), c + Vector((0, 0, 1.5)), 28))
    # 3. Grand Hotel hairpin from above
    h = track_point(pts, corners.get("Grand Hotel Hairpin", 516))
    cams.append(look_cam(scene, "Cam Hairpin", h + Vector((-35, -50, 45)), h, 32))
    # 4. Sainte Dévote with the grandstand
    s = track_point(pts, corners.get("Sainte Dévote", 49))
    b = track_point(pts, 5)
    cams.append(look_cam(scene, "Cam Sainte Devote", b + Vector((0, 0, 4.5)), s + Vector((0, 0, 1.5)), 30))
    # 5. Tunnel exit towards the chicane and harbour
    tun = data["track"]["tunnel"][0]
    e = track_point(pts, tun[1] + 8)
    f = track_point(pts, tun[1] + 70)
    cams.append(look_cam(scene, "Cam Tunnel Exit", e + Vector((0, 0, 2.0)), f + Vector((0, 0, 1.0)), 30))
    scene.camera = cams[0]


if __name__ == "__main__":
    main()
