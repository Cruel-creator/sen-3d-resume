"""Bake Cycles ambient occlusion for the web scene.

Run:  blender -b blender/monaco/out/monaco.blend --python blender/monaco/bake_ao.py -- [samples]
Bakes AO into a corner colour attribute on each world mesh, folds it back to one value per three.js
vertex (meshes were imported unmerged, so loop k is vertex k, or index k for indexed geometry) and
writes web/public/monaco/ao.bin (Uint8, 0..255) plus ao.json ({name: [offset, count]}).
World.tsx multiplies these into vertex colours, so the drivable scene gets Blender's contact shadows
and street-canyon darkening for ~1 MB instead of a full baked GLB.
"""
import json
import os
import sys

import bmesh
import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
WEB = os.path.join(ROOT, "web", "public", "monaco")
argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SAMPLES = int(argv[0]) if argv else 96

BAKE = ["terrain", "roads", "green", "piers", "walls", "modernWalls", "roofs", "asphalt", "kerbs", "seats", "standShell", "tunnelWalls"]

with open(os.path.join(HERE, "out", "scene.json"), "r", encoding="utf8") as fh:
    meshes = json.load(fh)["meshes"]

scene = bpy.context.scene
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "OPTIX"
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == "OPTIX"
scene.cycles.device = "GPU"
scene.cycles.samples = SAMPLES
scene.world.light_settings.distance = 14.0  # metres: street-scale occlusion, not whole-city darkening
scene.render.bake.target = "VERTEX_COLORS"
scene.render.bake.use_selected_to_active = False
haze = bpy.data.objects.get("Haze")
if haze:
    haze.hide_render = True
sea = bpy.data.objects.get("Sea")
if sea:
    sea.hide_render = True  # open water must not occlude the quay from below

out = bytearray()
index = {}
for name in BAKE:
    ob = bpy.data.objects.get(name)
    if ob is None or name not in meshes:
        print("skip", name)
        continue
    me = ob.data
    if name in ("roads", "seats"):
        # wound downward in the source (the web draws them double-sided); bake the upper face
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.normal_update()
        bmesh.ops.reverse_faces(bm, faces=[f for f in bm.faces if f.normal.z < 0])
        bm.to_mesh(me)
        bm.free()
        me.update()
    if name != "terrain":
        # Ribbons sit flush on (or a hair under) the terrain and walls start at street level, so a bake
        # at the raw vertices sees itself buried. Bake from a copy pushed off its faces and up a little;
        # the shading is the same, the self-burial is gone. (Unmerged, so vertex k belongs to tri k//3.)
        n = len(me.vertices)
        co = np.empty(n * 3, np.float32)
        me.vertices.foreach_get("co", co)
        fn = np.empty(len(me.polygons) * 3, np.float32)
        me.polygons.foreach_get("normal", fn)
        fn = fn.reshape(-1, 3)
        lv = np.empty(len(me.loops), np.int32)
        me.loops.foreach_get("vertex_index", lv)
        per_vert = np.zeros((n, 3), np.float32)
        per_vert[lv] = np.repeat(fn, 3, axis=0)
        lift = per_vert * 0.3 + np.array([0, 0, 0.6], np.float32)
        me.vertices.foreach_set("co", (co.reshape(-1, 3) + lift).ravel())
        me.update()
    attr = me.color_attributes.new("AO", "BYTE_COLOR", "CORNER")
    me.color_attributes.active_color = attr
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type="AO")
    rgba = np.empty(len(me.loops) * 4, np.float32)
    attr.data.foreach_get("color", rgba)
    ao = rgba.reshape(-1, 4)[:, 0]
    count = meshes[name]["count"]
    if len(me.vertices) != count:  # Blender vertex v is three.js vertex v (imported unmerged, in order)
        print("vertex mismatch", name, count, len(me.vertices))
        continue
    lv = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get("vertex_index", lv)
    sums = np.bincount(lv, weights=ao, minlength=count)
    hits = np.bincount(lv, minlength=count)
    per = np.where(hits > 0, sums / np.maximum(hits, 1), 1.0)
    q = np.clip(np.round(per * 255), 0, 255).astype(np.uint8)
    index[name] = [len(out), count]
    out += q.tobytes()
    print(f"baked {name}: {count} verts, mean AO {per.mean():.2f}")

os.makedirs(WEB, exist_ok=True)
with open(os.path.join(WEB, "ao.bin"), "wb") as fh:
    fh.write(bytes(out))
with open(os.path.join(WEB, "ao.json"), "w", encoding="utf8") as fh:
    json.dump(index, fh)
print("wrote", len(out), "bytes")  # the .blend is not saved: the lifted bake copies stay out of it
